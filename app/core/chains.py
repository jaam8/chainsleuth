import re
from enum import StrEnum

BTC_ADDRESS_RE = re.compile(r"^(bc1[02-9ac-hj-np-z]{11,71}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$")
ETH_ADDRESS_RE = re.compile(r"^0x[a-fA-F0-9]{40}$")


class Chain(StrEnum):
    BTC = "btc"
    ETH = "eth"


def normalize_address(chain: Chain, address: str) -> str:
    address = address.strip()
    if chain is Chain.BTC:
        if not BTC_ADDRESS_RE.match(address):
            raise ValueError("invalid bitcoin address")
        return address
    if not ETH_ADDRESS_RE.match(address):
        raise ValueError("invalid ethereum address")
    return address.lower()
