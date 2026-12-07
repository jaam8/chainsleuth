import type { Chain } from "./types";

export interface ChainMeta {
  name: string;
  native: string;
  standard: string | null;
  assets: string[];
  color: string;
}

export const CHAINS: Record<Chain, ChainMeta> = {
  btc: { name: "Bitcoin", native: "BTC", standard: null, assets: ["BTC"], color: "#f7931a" },
  eth: { name: "Ethereum", native: "ETH", standard: "ERC-20", assets: ["ETH", "USDT", "USDC", "WBTC", "LINK"], color: "#627eea" },
  bnb: { name: "BNB Chain", native: "BNB", standard: "BEP-20", assets: ["BNB", "USDT", "USDC", "BTCB", "CAKE"], color: "#f0b90b" },
};

export const EVM_CHAINS: Chain[] = ["eth", "bnb"];

export function assetLabel(chain: Chain, asset: string): string {
  const meta = CHAINS[chain];
  if (asset === meta.native || !meta.standard) return asset;
  return `${asset} (${meta.standard})`;
}

const STABLE = new Set(["USDT", "USDC"]);
const BTC_LIKE = new Set(["BTC", "WBTC", "BTCB"]);

export function usdPrice(asset: string, prices: Record<string, number>): number | null {
  if (STABLE.has(asset)) return 1;
  if (BTC_LIKE.has(asset)) return prices.BTC ?? null;
  return prices[asset] ?? null;
}

export const PERIODS = [
  { days: 1, label: "24 hours" },
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: 365, label: "1 year" },
];

export function maxHistoryDays(chain: Chain, asset: string): number {
  const meta = CHAINS[chain];
  if (asset !== meta.native) return 1;
  return chain === "bnb" ? 0 : 365;
}

export function periodsFor(chain: Chain, asset: string) {
  const max = maxHistoryDays(chain, asset);
  return PERIODS.filter((p) => p.days <= max);
}

export function historyNote(chain: Chain, asset: string): string | null {
  const meta = CHAINS[chain];
  if (asset === meta.native) {
    return chain === "bnb" ? "History of native BNB is not available without a paid explorer API." : null;
  }
  return `${meta.standard} history goes back 24 hours at most: public nodes do not keep older logs.`;
}
