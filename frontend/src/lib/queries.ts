import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { useToast } from "./toast";
import type {
  Asset,
  Chain,
  Entity,
  Investigation,
  LeaderboardEntry,
  Notification,
  Order,
  OrderBook,
  OrderStatus,
  Portfolio,
  Snapshot,
  Ticker,
  Trade,
  TraceGraph,
  Transfer,
  User,
  Wallet,
  Watch,
  Candle,
} from "./types";

export const keys = {
  tickers: ["tickers"] as const,
  ticker: (asset: Asset) => ["ticker", asset] as const,
  candles: (asset: Asset, granularity: number) => ["candles", asset, granularity] as const,
  book: (asset: Asset) => ["book", asset] as const,
  portfolio: ["portfolio"] as const,
  orders: (status?: OrderStatus) => ["orders", status ?? "all"] as const,
  trades: ["trades"] as const,
  leaderboard: ["leaderboard"] as const,
  wallets: (chain?: Chain) => ["wallets", chain ?? "all"] as const,
  top: (chain: Chain) => ["wallets-top", chain] as const,
  wallet: (id: number) => ["wallet", id] as const,
  snapshots: (id: number, asset: string) => ["snapshots", id, asset] as const,
  transfers: (id: number, asset: string, days: number) => ["transfers", id, asset, days] as const,
  cases: ["cases"] as const,
  watches: ["watches"] as const,
  notifications: ["notifications"] as const,
  users: ["users"] as const,
  entities: ["entities"] as const,
};

export const useTickers = () =>
  useQuery({ queryKey: keys.tickers, queryFn: () => api<Ticker[]>("/trading/tickers"), refetchInterval: 8000 });

export const useSpot = () =>
  useQuery({ queryKey: ["spot"], queryFn: () => api<Record<string, string>>("/trading/spot"), refetchInterval: 30000, staleTime: 15000 });

export const useTicker = (asset: Asset) =>
  useQuery({ queryKey: keys.ticker(asset), queryFn: () => api<Ticker>(`/trading/market/${asset}/ticker`), refetchInterval: 3000 });

export const useCandles = (asset: Asset, granularity: number) =>
  useQuery({
    queryKey: keys.candles(asset, granularity),
    queryFn: () => api<Candle[]>(`/trading/market/${asset}/candles`, { query: { granularity, limit: 300 } }),
    refetchInterval: 10000,
  });

export const useBook = (asset: Asset) =>
  useQuery({
    queryKey: keys.book(asset),
    queryFn: () => api<OrderBook>(`/trading/market/${asset}/book`, { query: { depth: 12 } }),
    refetchInterval: 3000,
  });

export const usePortfolio = () =>
  useQuery({ queryKey: keys.portfolio, queryFn: () => api<Portfolio>("/trading/portfolio"), refetchInterval: 10000 });

export const useOrders = (status?: OrderStatus) =>
  useQuery({
    queryKey: keys.orders(status),
    queryFn: () => api<Order[]>("/trading/orders", { query: { status, limit: 100 } }),
    refetchInterval: 10000,
  });

export const useTrades = () =>
  useQuery({ queryKey: keys.trades, queryFn: () => api<Trade[]>("/trading/trades", { query: { limit: 100 } }), refetchInterval: 15000 });

export const useLeaderboard = () =>
  useQuery({ queryKey: keys.leaderboard, queryFn: () => api<LeaderboardEntry[]>("/trading/leaderboard", { query: { limit: 50 } }), refetchInterval: 30000 });

export const useWallets = (chain?: Chain) =>
  useQuery({ queryKey: keys.wallets(chain), queryFn: () => api<Wallet[]>("/wallets", { query: { chain, limit: 200 } }) });

export const useTopWallets = (chain: Chain) =>
  useQuery({ queryKey: keys.top(chain), queryFn: () => api<Wallet[]>("/wallets/top", { query: { chain, limit: 15 } }) });

export const useWallet = (id: number) =>
  useQuery({
    queryKey: keys.wallet(id),
    queryFn: () => api<Wallet>(`/wallets/${id}`),
    refetchInterval: (query) => (query.state.data?.last_synced_at ? false : 2000),
  });

export const useSnapshots = (id: number, asset: string) =>
  useQuery({ queryKey: keys.snapshots(id, asset), queryFn: () => api<Snapshot[]>(`/wallets/${id}/snapshots`, { query: { limit: 300, asset } }) });

export const useTransfers = (id: number, asset: string, days: number) =>
  useQuery({
    queryKey: keys.transfers(id, asset, days),
    queryFn: () => api<Transfer[]>(`/wallets/${id}/transactions`, { query: { limit: days ? 200 : 25, asset, days: days || undefined } }),
    retry: false,
  });

export const useCases = () => useQuery({ queryKey: keys.cases, queryFn: () => api<Investigation[]>("/investigations", { query: { limit: 100 } }) });

export const useWatches = () => useQuery({ queryKey: keys.watches, queryFn: () => api<Watch[]>("/watches") });

export const useNotifications = () =>
  useQuery({
    queryKey: keys.notifications,
    queryFn: () => api<Notification[]>("/notifications", { query: { limit: 100 } }),
    refetchInterval: 20000,
  });

export const useUsers = () => useQuery({ queryKey: keys.users, queryFn: () => api<User[]>("/users", { query: { limit: 200 } }) });

export const useEntities = () => useQuery({ queryKey: keys.entities, queryFn: () => api<Entity[]>("/entities", { query: { limit: 200 } }) });

export function useTrace(chain: Chain | null, address: string | null, depth: number, breadth: number, asset: string | null, days: number) {
  return useQuery({
    queryKey: ["trace", chain, address, depth, breadth, asset, days],
    queryFn: () => api<TraceGraph>("/trace", { query: { chain, address, depth, breadth, asset, days: days || undefined } }),
    enabled: Boolean(chain && address),
    staleTime: 60_000,
    retry: false,
  });
}

export function useAction<TVars, TResult = unknown>(
  fn: (vars: TVars) => Promise<TResult>,
  options: { success?: string | ((result: TResult) => string); invalidate?: readonly (readonly unknown[])[]; onSuccess?: (result: TResult) => void } = {},
) {
  const queryClient = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: fn,
    onSuccess: (result) => {
      options.invalidate?.forEach((key) => queryClient.invalidateQueries({ queryKey: key as unknown[] }));
      if (options.success) toast.success(typeof options.success === "function" ? options.success(result) : options.success);
      options.onSuccess?.(result);
    },
    onError: (error: Error) => toast.error(error.message),
  });
}
