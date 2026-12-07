import sqlalchemy as sa
from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None

ENTITY = ("Bybit", "exchange", "Cryptocurrency exchange. The same hot wallet address is used on every EVM network.")
ADDRESS = "0xf89d7b9c864f589bbf53a82105107622b35eaa40"
CHAINS = ("eth", "bnb")


def upgrade() -> None:
    connection = op.get_bind()
    name, category, description = ENTITY
    connection.execute(
        sa.text(
            "INSERT INTO entities (name, category, description) VALUES (:name, :category, :description) "
            "ON CONFLICT (name) DO NOTHING"
        ),
        {"name": name, "category": category, "description": description},
    )
    entity_id = connection.execute(sa.text("SELECT id FROM entities WHERE name = :name"), {"name": name}).scalar_one()
    for chain in CHAINS:
        connection.execute(
            sa.text(
                "INSERT INTO wallets (chain, address, label, entity_id, balance, tx_count, created_at) "
                "VALUES (:chain, :address, 'Hot wallet', :entity_id, 0, 0, now()) "
                "ON CONFLICT (chain, address) DO UPDATE SET entity_id = EXCLUDED.entity_id, "
                "label = COALESCE(wallets.label, EXCLUDED.label)"
            ),
            {"chain": chain, "address": ADDRESS, "entity_id": entity_id},
        )


def downgrade() -> None:
    connection = op.get_bind()
    for chain in CHAINS:
        connection.execute(
            sa.text("DELETE FROM wallets WHERE chain = :chain AND address = :address"),
            {"chain": chain, "address": ADDRESS},
        )
    connection.execute(
        sa.text(
            "DELETE FROM entities WHERE name = :name AND NOT EXISTS (SELECT 1 FROM wallets WHERE wallets.entity_id = entities.id)"
        ),
        {"name": ENTITY[0]},
    )
