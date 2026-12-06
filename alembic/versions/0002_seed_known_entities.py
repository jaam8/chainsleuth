import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None

ENTITIES = [
    ("Satoshi Nakamoto", "founder", "Pseudonymous creator of Bitcoin. Genesis block and earliest mined coins."),
    ("Hal Finney", "other", "Cypherpunk and recipient of the first Bitcoin transaction in block 170."),
    ("Bitfinex", "exchange", "Cryptocurrency exchange. Cold storage wallet."),
    ("Vitalik Buterin", "founder", "Co-founder of Ethereum."),
    ("Beacon Deposit Contract", "contract", "Ethereum proof-of-stake validator deposit contract."),
    ("Wrapped Ether", "contract", "WETH token contract."),
]

WALLETS = [
    ("btc", "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa", "Genesis block coinbase", "Satoshi Nakamoto"),
    ("btc", "12cbQLTFMXRnSzktFkuoG3eHoMeFtpTu3S", "Block 9 coinbase", "Satoshi Nakamoto"),
    ("btc", "1Q2TWHE3GMdB6BZKafqwxXtWAWgFt5Jvm3", "First transaction recipient", "Hal Finney"),
    (
        "btc",
        "bc1qgdjqv0av3q56jvd82tkdjpy7gdp9ut8tlqmgrpmv24sq90ecnvqqjwvw97",
        "Cold wallet",
        "Bitfinex",
    ),
    ("eth", "0xd8da6bf26964af9d7eed9e03e53415d37aa96045", "vitalik.eth", "Vitalik Buterin"),
    (
        "eth",
        "0x00000000219ab540356cbb839cbe05303d7705fa",
        "Deposit contract",
        "Beacon Deposit Contract",
    ),
    ("eth", "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2", "WETH", "Wrapped Ether"),
]


def upgrade() -> None:
    connection = op.get_bind()
    for name, category, description in ENTITIES:
        connection.execute(
            sa.text(
                "INSERT INTO entities (name, category, description) "
                "VALUES (:name, :category, :description)"
            ),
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
