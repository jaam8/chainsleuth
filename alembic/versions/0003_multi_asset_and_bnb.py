import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None

ENTITIES = [
    ("Binance", "exchange", "Largest cryptocurrency exchange."),
    ("PancakeSwap", "contract", "Largest decentralised exchange on BNB Chain."),
    ("Wrapped BNB", "contract", "WBNB token contract."),
]

WALLETS = [
    ("bnb", "0x8894e0a0c962cb723c1976a4421c95949be2d4e3", "Hot wallet", "Binance"),
    ("bnb", "0x10ed43c718714eb63d5aa57b78b54704e256024e", "Router v2", "PancakeSwap"),
    ("bnb", "0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c", "WBNB", "Wrapped BNB"),
]


def upgrade() -> None:
    op.create_table(
        "wallet_balances",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("wallet_id", sa.Integer(), nullable=False),
        sa.Column("asset", sa.String(length=20), nullable=False),
        sa.Column("balance", sa.Numeric(precision=38, scale=18), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["wallet_id"], ["wallets.id"], name=op.f("fk_wallet_balances_wallet_id_wallets"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_wallet_balances")),
        sa.UniqueConstraint("wallet_id", "asset", name=op.f("uq_wallet_balances_wallet_id")),
    )
    op.create_index(op.f("ix_wallet_balances_wallet_id"), "wallet_balances", ["wallet_id"], unique=False)

    for table, owner_column in (("balance_snapshots", "wallet_id"), ("watches", "wallet_id")):
        op.add_column(table, sa.Column("asset", sa.String(length=20), nullable=False, server_default=""))
        op.execute(
            f"UPDATE {table} SET asset = CASE w.chain WHEN 'btc' THEN 'BTC' WHEN 'eth' THEN 'ETH' ELSE 'BNB' END "
            f"FROM wallets w WHERE {table}.{owner_column} = w.id"
        )
        op.alter_column(table, "asset", server_default=None)

    op.drop_constraint("uq_watches_user_id", "watches", type_="unique")
    op.create_unique_constraint(op.f("uq_watches_user_id"), "watches", ["user_id", "wallet_id", "asset"])

    connection = op.get_bind()
    for name, category, description in ENTITIES:
        connection.execute(
            sa.text("INSERT INTO entities (name, category, description) VALUES (:name, :category, :description)"),
            {"name": name, "category": category, "description": description},
        )
    for chain, address, label, entity_name in WALLETS:
        entity_id = connection.execute(
            sa.text("SELECT id FROM entities WHERE name = :name"), {"name": entity_name}
        ).scalar_one()
        connection.execute(
            sa.text(
                "INSERT INTO wallets (chain, address, label, entity_id, balance, tx_count, created_at) "
                "VALUES (:chain, :address, :label, :entity_id, 0, 0, now())"
            ),
            {"chain": chain, "address": address, "label": label, "entity_id": entity_id},
        )


def downgrade() -> None:
    connection = op.get_bind()
    for chain, address, _, _ in WALLETS:
        connection.execute(
            sa.text("DELETE FROM wallets WHERE chain = :chain AND address = :address"),
            {"chain": chain, "address": address},
        )
    for name, _, _ in ENTITIES:
        connection.execute(sa.text("DELETE FROM entities WHERE name = :name"), {"name": name})

    op.execute("DELETE FROM watches a USING watches b WHERE a.id > b.id AND a.user_id = b.user_id AND a.wallet_id = b.wallet_id")
    op.drop_constraint("uq_watches_user_id", "watches", type_="unique")
    op.create_unique_constraint(op.f("uq_watches_user_id"), "watches", ["user_id", "wallet_id"])
    op.drop_column("watches", "asset")
    op.drop_column("balance_snapshots", "asset")
    op.drop_index(op.f("ix_wallet_balances_wallet_id"), table_name="wallet_balances")
    op.drop_table("wallet_balances")
