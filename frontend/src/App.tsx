import { Suspense, lazy } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { Spinner } from "./components/ui";
import { useAuth } from "./lib/auth";
import AuthPage from "./pages/AuthPage";
import TradePage from "./pages/TradePage";

const AdminPage = lazy(() => import("./pages/AdminPage"));
const AlertsPage = lazy(() => import("./pages/AlertsPage"));
const CasesPage = lazy(() => import("./pages/CasesPage"));
const ExplorerPage = lazy(() => import("./pages/ExplorerPage"));
const LeaderboardPage = lazy(() => import("./pages/LeaderboardPage"));
const PortfolioPage = lazy(() => import("./pages/PortfolioPage"));
const TracePage = lazy(() => import("./pages/TracePage"));
const WalletPage = lazy(() => import("./pages/WalletPage"));

function Protected() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <div className="grid h-full place-items-center">
        <Spinner className="size-6" />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <AppShell />;
}

function Loading() {
  return (
    <div className="grid h-full place-items-center">
      <Spinner className="size-6" />
    </div>
  );
}

export default function App() {
  return (
    <Suspense fallback={<Loading />}>
    <Routes>
      <Route path="/login" element={<AuthPage />} />
      <Route element={<Protected />}>
        <Route path="/trade" element={<Navigate to="/trade/BTC" replace />} />
        <Route path="/trade/:asset" element={<TradePage />} />
        <Route path="/portfolio" element={<PortfolioPage />} />
        <Route path="/leaderboard" element={<LeaderboardPage />} />
        <Route path="/explorer" element={<ExplorerPage />} />
        <Route path="/wallets/:id" element={<WalletPage />} />
        <Route path="/trace" element={<TracePage />} />
        <Route path="/trace/:chain/:address" element={<TracePage />} />
        <Route path="/cases" element={<CasesPage />} />
        <Route path="/cases/:id" element={<CasesPage />} />
        <Route path="/alerts" element={<AlertsPage />} />
        <Route path="/admin" element={<AdminPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/trade/BTC" replace />} />
    </Routes>
    </Suspense>
  );
}
