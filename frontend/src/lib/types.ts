export type Chain = "btc" | "eth" | "bnb";
export type Asset = "BTC" | "ETH";
export type Role = "user" | "admin";
export type Side = "buy" | "sell";
export type OrderType = "market" | "limit";
export type OrderStatus = "open" | "filled" | "cancelled" | "rejected";
export type Category = "founder" | "exchange" | "whale" | "contract" | "other";

export interface User {
  id: number;
  email: string;
  username: string;
  role: Role;
  is_active: boolean;
  created_at: string;
}

export interface EntityBrief {
  id: number;
  name: string;
  category: Category;
}

export interface Entity extends EntityBrief {
  description: string | null;
  wallets_count: number;
}

export interface AssetBalance {
  asset: string;
  balance: string;
}

export interface Wallet {
  id: number;
  chain: Chain;
  address: string;
  label: string | null;
  entity: EntityBrief | null;
  native_asset: string;
  balance: string;
  balances: AssetBalance[];
  tx_count: number;
  last_synced_at: string | null;
  created_at: string;
}

export interface Snapshot {
  asset: string;
  balance: string;
  taken_at: string;
}

export interface Transfer {
  asset: string | null;
  txid: string;
  timestamp: string | null;
  sources: Record<string, string>;
  targets: Record<string, string>;
}

export interface Investigation {
  id: number;
  title: string;
  description: string | null;
  status: "open" | "closed";
  created_at: string;
  wallets: Wallet[];
}

export interface Watch {
  id: number;
  asset: string;
  threshold: string;
  created_at: string;
  wallet: Wallet;
}

export interface Notification {
  id: number;
  kind: "wallet_movement" | "order_filled" | "order_rejected";
  message: string;
  wallet_id: number | null;
  is_read: boolean;
  created_at: string;
}

export interface TraceNode {
  address: string;
  depth: number;
  entity: string | null;
  category: Category | null;
  label: string | null;
}

export interface TraceEdge {
  source: string;
  target: string;
  value: string;
  tx_count: number;
}

export interface TraceGraph {
  chain: Chain;
  asset: string;
  days: number | null;
  root: string;
  depth: number;
  nodes: TraceNode[];
  edges: TraceEdge[];
  truncated: boolean;
}

export interface Ticker {
  asset: Asset;
  price: string;
  open_24h: string;
  high_24h: string;
  low_24h: string;
  volume_24h: string;
  change_pct: string;
}

export interface Candle {
  time: number;
  open: string;
  high: string;
  low: string;
  close: string;
  volume: string;
}

export interface BookLevel {
  price: string;
  size: string;
}

export interface OrderBook {
  bids: BookLevel[];
  asks: BookLevel[];
  spread: string;
}

export interface Position {
  asset: Asset;
  amount: string;
  price: string;
  value_usd: string;
  avg_price: string | null;
  pnl_usd: string;
  pnl_pct: string | null;
}

export interface Portfolio {
  usd_balance: string;
  positions: Position[];
  equity_usd: string;
  starting_balance_usd: string;
  pnl_usd: string;
  pnl_pct: string;
}

export interface Order {
  id: number;
  asset: Asset;
  side: Side;
  order_type: OrderType;
  quantity: string;
  limit_price: string | null;
  status: OrderStatus;
  fill_price: string | null;
  created_at: string;
  filled_at: string | null;
}

export interface Trade {
  id: number;
  order_id: number;
  asset: Asset;
  side: Side;
  quantity: string;
  price: string;
  created_at: string;
}

export interface LeaderboardEntry {
  rank: number;
  username: string;
  equity_usd: string;
  return_pct: string;
}

export interface LinkStep {
  source: string;
  target: string;
  value: string;
  tx_count: number;
}

export interface CaseLink {
  a: string;
  b: string;
  connected: boolean;
  hops: number | null;
  kind: "direct" | "indirect" | "none";
  path: string[];
  steps: LinkStep[];
  flow: "a_to_b" | "b_to_a" | "mixed" | null;
}

export interface CaseNode extends TraceNode {
  is_root: boolean;
  wallet_id: number | null;
}

export interface SharedCounterparty {
  address: string;
  hops: Record<string, number>;
  entity: string | null;
  category: Category | null;
}

export interface CaseGraph {
  chain: Chain;
  asset: string;
  days: number | null;
  roots: string[];
  nodes: CaseNode[];
  edges: TraceEdge[];
  links: CaseLink[];
  shared: SharedCounterparty[];
  truncated: boolean;
  unreachable: number;
  error: string | null;
}

export interface SkippedWallet {
  wallet_id: number;
  chain: Chain;
  address: string;
  reason: string;
}

export interface CaseLinks {
  groups: CaseGraph[];
  skipped: SkippedWallet[];
}
