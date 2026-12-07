import { Suspense, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { Bell, CandlestickChart, ChevronDown, LogOut, Network, Pencil, Search, Shield, Trophy, Wallet2, FolderSearch, TrendingDown, TrendingUp } from "lucide-react";
import clsx from "clsx";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatPercent, formatPrice, trendClass } from "../lib/format";
import { useNotifications, useTickers } from "../lib/queries";
import { useToast } from "../lib/toast";
import type { User } from "../lib/types";
import { Button, Input, Modal, Spinner } from "./ui";

const trade = [
  { to: "/trade/BTC", label: "Trade", icon: CandlestickChart },
  { to: "/portfolio", label: "Portfolio", icon: Wallet2 },
  { to: "/leaderboard", label: "Leaderboard", icon: Trophy },
];

const investigate = [
  { to: "/explorer", label: "Explorer", icon: Search },
  { to: "/trace", label: "Trace", icon: Network },
  { to: "/cases", label: "Cases", icon: FolderSearch },
];

function NavItem({ to, label, icon: Icon, badge }: { to: string; label: string; icon: typeof Search; badge?: number }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        clsx(
          "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition",
          isActive ? "bg-panel2 text-fg" : "text-muted hover:bg-panel2/60 hover:text-fg",
        )
      }
    >
      <Icon className="size-[18px] shrink-0" />
      <span className="hidden lg:inline">{label}</span>
      {badge ? <span className="ml-auto hidden rounded-full bg-down px-1.5 text-[10px] font-semibold text-white lg:inline">{badge}</span> : null}
    </NavLink>
  );
}

function TickerStrip() {
  const { data } = useTickers();
  return (
    <div className="flex items-center gap-5 overflow-hidden">
      {(data ?? []).map((t) => {
        const up = Number(t.change_pct) >= 0;
        return (
          <NavLink key={t.asset} to={`/trade/${t.asset}`} className="flex items-center gap-2 text-sm whitespace-nowrap hover:opacity-80">
            <span className="font-semibold">{t.asset}</span>
            <span className="num">${formatPrice(t.price)}</span>
            <span className={clsx("num flex items-center gap-0.5 text-xs", trendClass(t.change_pct))}>
              {up ? <TrendingUp className="size-3" /> : <TrendingDown className="size-3" />}
              {formatPercent(t.change_pct)}
            </span>
          </NavLink>
        );
      })}
    </div>
  );
}

function ProfileModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [name, setName] = useState(user?.username ?? "");
  const mutation = useMutation({
    mutationFn: () => api<User>("/users/me", { method: "PATCH", body: { username: name } }),
    onSuccess: (updated) => {
      setUser(updated);
      toast.success("Display name updated");
      onClose();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  return (
    <Modal open={open} onClose={onClose} title="Display name">
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          mutation.mutate();
        }}
      >
        <Input label="Name shown on the leaderboard" value={name} onChange={(e) => setName(e.target.value)} minLength={3} maxLength={50} pattern="[A-Za-z0-9_.\-]+" hint="Letters, digits, dot, dash and underscore" required />
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={mutation.isPending}>
            Save
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { data: notifications } = useNotifications();
  const [menu, setMenu] = useState(false);
  const [profile, setProfile] = useState(false);
  const unread = (notifications ?? []).filter((n) => !n.is_read).length;

  return (
    <div className="flex h-full">
      <aside className="flex w-14 shrink-0 flex-col border-r border-line bg-panel lg:w-56">
        <div className="flex h-14 items-center gap-2.5 border-b border-line px-4">
          <div className="grid size-7 place-items-center rounded-md bg-accent text-bg">
            <CandlestickChart className="size-4" />
          </div>
          <span className="hidden text-[15px] font-semibold tracking-tight lg:inline">
            Chain<span className="text-accent">Sleuth</span>
          </span>
        </div>
        <nav className="flex flex-1 flex-col gap-1 p-2">
          <p className="hidden px-3 pt-2 pb-1 text-[10px] font-semibold tracking-widest text-muted uppercase lg:block">Markets</p>
          {trade.map((item) => (
            <NavItem key={item.to} {...item} />
          ))}
          <p className="hidden px-3 pt-4 pb-1 text-[10px] font-semibold tracking-widest text-muted uppercase lg:block">Investigate</p>
          {investigate.map((item) => (
            <NavItem key={item.to} {...item} />
          ))}
          <NavItem to="/alerts" label="Alerts" icon={Bell} badge={unread} />
          {user?.role === "admin" && (
            <>
              <p className="hidden px-3 pt-4 pb-1 text-[10px] font-semibold tracking-widest text-muted uppercase lg:block">System</p>
              <NavItem to="/admin" label="Admin" icon={Shield} />
            </>
          )}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-line bg-panel px-5">
          <TickerStrip />
          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate("/alerts")}
              aria-label="Notifications"
              className="relative cursor-pointer rounded-md p-2 text-muted transition hover:bg-panel2 hover:text-fg"
            >
              <Bell className="size-[18px]" />
              {unread > 0 && <span className="absolute top-1 right-1 size-2 rounded-full bg-down" />}
            </button>
            <div className="relative">
              <button
                onClick={() => setMenu((v) => !v)}
                className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm transition hover:bg-panel2"
              >
                <span className="grid size-7 place-items-center rounded-full bg-accent-dim text-xs font-semibold text-accent uppercase">{user?.username.slice(0, 1)}</span>
                <span className="hidden sm:inline">{user?.username}</span>
                <ChevronDown className="size-3.5 text-muted" />
              </button>
              {menu && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setMenu(false)} />
                  <div className="absolute right-0 z-20 mt-1 w-56 rounded-lg border border-line bg-panel p-1 shadow-xl shadow-black/50">
                    <div className="border-b border-line px-3 py-2">
                      <p className="truncate text-sm font-medium">{user?.username}</p>
                      <p className="truncate text-xs text-muted">{user?.email}</p>
                    </div>
                    <button
                      onClick={() => {
                        setMenu(false);
                        setProfile(true);
                      }}
                      className="flex w-full cursor-pointer items-center gap-2 rounded px-3 py-2 text-sm text-fg hover:bg-panel2"
                    >
                      <Pencil className="size-4 text-muted" /> Change display name
                    </button>
                    <button onClick={logout} className="flex w-full cursor-pointer items-center gap-2 rounded px-3 py-2 text-sm text-fg hover:bg-panel2">
                      <LogOut className="size-4 text-muted" /> Sign out
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto">
          <Suspense fallback={<div className="grid h-64 place-items-center"><Spinner className="size-6" /></div>}>
            <Outlet />
          </Suspense>
        </main>
      </div>
      {profile && <ProfileModal open={profile} onClose={() => setProfile(false)} />}
    </div>
  );
}
