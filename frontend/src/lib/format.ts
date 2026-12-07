const BTC_RE = /^(bc1[02-9ac-hj-np-z]{11,71}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/;
const ETH_RE = /^0x[a-fA-F0-9]{40}$/;

export type AddressKind = "btc" | "evm";

export function detectKind(input: string): AddressKind | null {
  const value = input.trim();
  if (ETH_RE.test(value)) return "evm";
  if (BTC_RE.test(value)) return "btc";
  return null;
}

export function toNumber(value: string | number | null | undefined): number {
  if (value === null || value === undefined) return 0;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function formatUsd(value: string | number | null | undefined, digits = 2): string {
  return toNumber(value).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatNumber(value: string | number | null | undefined, maxDigits = 8, minDigits = 0): string {
  return toNumber(value).toLocaleString("en-US", { minimumFractionDigits: minDigits, maximumFractionDigits: maxDigits });
}

export function formatPrice(value: string | number | null | undefined): string {
  const n = toNumber(value);
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: n < 1 ? 6 : 2 });
}

export function formatPercent(value: string | number | null | undefined, signed = true): string {
  const n = toNumber(value);
  const sign = signed && n > 0 ? "+" : "";
  return `${sign}${n.toFixed(2)}%`;
}

export function formatSigned(value: string | number | null | undefined, digits = 2): string {
  const n = toNumber(value);
  const abs = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  if (n > 0) return `+$${abs}`;
  if (n < 0) return `-$${abs}`;
  return `$${abs}`;
}

export function shortAddress(address: string, head = 6, tail = 4): string {
  if (address.length <= head + tail + 1) return address;
  return `${address.slice(0, head)}…${address.slice(-tail)}`;
}

export function timeAgo(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "never";
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (seconds < 45) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} d ago`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function trendClass(value: string | number | null | undefined): string {
  const n = toNumber(value);
  if (n > 0) return "text-up";
  if (n < 0) return "text-down";
  return "text-muted";
}
