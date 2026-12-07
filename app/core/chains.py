import re
from enum import StrEnum

BTC_ADDRESS_RE = re.compile(r"^(bc1[02-9ac-hj-np-z]{11,71}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$")
EVM_ADDRESS_RE = re.compile(r"^0x[a-fA-F0-9]{40}$")


class Chain(StrEnum):
    BTC = "btc"
    ETH = "eth"
    BNB = "bnb"


def is_evm(chain: Chain) -> bool:
    return chain in (Chain.ETH, Chain.BNB)


def normalize_address(chain: Chain, address: str) -> str:
    address = address.strip()
    if chain is Chain.BTC:
        if not BTC_ADDRESS_RE.match(address):
            raise ValueError("invalid bitcoin address")
        return address
    if not EVM_ADDRESS_RE.match(address):
        raise ValueError("invalid address, expected 0x followed by 40 hex characters")
    return address.lower()
