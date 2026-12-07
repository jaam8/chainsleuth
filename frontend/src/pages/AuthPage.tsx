import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { CandlestickChart, Eye, EyeOff, LineChart, Network, ShieldCheck } from "lucide-react";
import { useAuth } from "../lib/auth";
import { Button, Input, Tabs } from "../components/ui";

const features = [
  { icon: LineChart, title: "Paper trading", text: "Trade BTC and ETH with $10,000 of virtual cash at live market prices." },
  { icon: Network, title: "On-chain tracing", text: "Follow the money from any Bitcoin or Ethereum address across counterparties." },
  { icon: ShieldCheck, title: "Known entities", text: "Satoshi, exchanges and contracts are labelled so you know who is who." },
];

export default function AuthPage() {
  const { user, login, register } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/trade/BTC" replace />;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (mode === "register") await register(email.trim(), password);
      else await login(email.trim(), password);
      navigate("/trade/BTC", { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-full lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden flex-col justify-between overflow-hidden border-r border-line bg-panel p-12 lg:flex">
        <div className="pointer-events-none absolute -top-32 -left-32 size-[28rem] rounded-full bg-accent/10 blur-3xl" />
        <div className="relative flex items-center gap-2.5">
          <div className="grid size-9 place-items-center rounded-lg bg-accent text-bg">
            <CandlestickChart className="size-5" />
          </div>
          <span className="text-lg font-semibold tracking-tight">
            Chain<span className="text-accent">Sleuth</span>
          </span>
        </div>
        <div className="relative max-w-md">
          <h1 className="text-3xl leading-tight font-semibold tracking-tight">Trade the market. Investigate the chain.</h1>
          <p className="mt-3 text-muted">One workspace for virtual crypto trading and real blockchain forensics.</p>
          <ul className="mt-10 space-y-6">
            {features.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-4">
                <div className="grid size-10 shrink-0 place-items-center rounded-lg border border-line bg-panel2 text-accent">
                  <Icon className="size-5" />
                </div>
                <div>
                  <p className="font-medium">{title}</p>
                  <p className="text-sm text-muted">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-muted">Virtual money only. No real funds are involved.</p>
      </div>

      <div className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <h2 className="text-2xl font-semibold tracking-tight">{mode === "login" ? "Welcome back" : "Create your account"}</h2>
          <p className="mt-1 text-sm text-muted">{mode === "login" ? "Sign in with your email." : "Takes ten seconds. No username needed."}</p>

          <Tabs
            className="mt-6"
            value={mode}
            onChange={(value) => {
              setMode(value);
              setError("");
            }}
            items={[
              { value: "login", label: "Sign in" },
              { value: "register", label: "Create account" },
            ]}
          />

          <form onSubmit={submit} className="mt-6 space-y-4">
            <Input label="Email" type="email" name="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
            <Input
              label="Password"
              type={show ? "text" : "password"}
              name="password"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              placeholder={mode === "login" ? "Your password" : "At least 8 characters"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={mode === "register" ? 8 : undefined}
              maxLength={72}
              required
              suffix={
                <button type="button" aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow((v) => !v)} className="cursor-pointer text-muted hover:text-fg">
                  {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              }
            />
            {error && (
              <p role="alert" className="rounded-md border border-down/30 bg-down-dim px-3 py-2 text-sm text-down">
                {error}
              </p>
            )}
            <Button type="submit" variant="primary" size="lg" className="w-full" loading={busy}>
              {mode === "login" ? "Sign in" : "Create account"}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
