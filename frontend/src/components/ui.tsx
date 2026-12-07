import { useEffect, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";
import { Check, Copy, Loader2, X } from "lucide-react";
import clsx from "clsx";
import { CHAINS } from "../lib/chains";
import type { Category, Chain, EntityBrief } from "../lib/types";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "buy" | "sell";
type Size = "sm" | "md" | "lg";

const variants: Record<Variant, string> = {
  primary: "bg-accent text-bg hover:brightness-110 font-semibold",
  secondary: "bg-panel2 text-fg border border-line hover:border-muted/50",
  ghost: "text-muted hover:text-fg hover:bg-panel2",
  danger: "text-down border border-down/40 hover:bg-down-dim",
  buy: "bg-up text-bg hover:brightness-110 font-semibold",
  sell: "bg-down text-white hover:brightness-110 font-semibold",
};

const sizes: Record<Size, string> = {
  sm: "h-7 px-2.5 text-xs gap-1.5",
  md: "h-9 px-3.5 text-sm gap-2",
  lg: "h-11 px-5 text-sm gap-2",
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

export function Button({ variant = "secondary", size = "md", loading, className, children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || loading}
      className={clsx(
        "inline-flex cursor-pointer items-center justify-center rounded-md transition focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50",
        variants[variant],
        sizes[size],
        className,
      )}
    >
      {loading && <Loader2 className="size-4 animate-spin" />}
      {children}
    </button>
  );
}

interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "prefix"> {
  label?: string;
  hint?: string;
  error?: string;
  suffix?: ReactNode;
  prefix?: ReactNode;
}

export function Input({ label, hint, error, suffix, prefix, className, id, ...rest }: FieldProps) {
  const inputId = id ?? rest.name;
  return (
    <label className="block" htmlFor={inputId}>
      {label && <span className="mb-1 block text-xs font-medium text-muted">{label}</span>}
      <span
        className={clsx(
          "flex h-9 items-center rounded-md border bg-bg px-3 transition focus-within:border-accent/70 focus-within:ring-1 focus-within:ring-accent/30",
          error ? "border-down/60" : "border-line",
        )}
      >
        {prefix && <span className="mr-2 text-muted">{prefix}</span>}
        <input
          id={inputId}
          {...rest}
          className={clsx("num min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-muted/60", className)}
        />
        {suffix && <span className="ml-2 text-xs text-muted">{suffix}</span>}
      </span>
      {error ? <span className="mt-1 block text-xs text-down">{error}</span> : hint ? <span className="mt-1 block text-xs text-muted">{hint}</span> : null}
    </label>
  );
}

interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
}

export function Select({ label, className, children, ...rest }: SelectProps) {
  return (
    <label className="block">
      {label && <span className="mb-1 block text-xs font-medium text-muted">{label}</span>}
      <select
        {...rest}
        className={clsx(
          "h-9 w-full cursor-pointer rounded-md border border-line bg-bg px-2.5 text-sm text-fg outline-none transition focus:border-accent/70",
          className,
        )}
      >
        {children}
      </select>
    </label>
  );
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={clsx("rounded-lg border border-line bg-panel", className)}>{children}</section>;
}

export function CardHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
      <div>
        <h2 className="text-sm font-semibold">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

interface TabItem<T extends string> {
  value: T;
  label: ReactNode;
  count?: number;
}

export function Tabs<T extends string>({ items, value, onChange, className }: { items: TabItem<T>[]; value: T; onChange: (value: T) => void; className?: string }) {
  return (
    <div className={clsx("flex gap-1 border-b border-line", className)} role="tablist">
      {items.map((item) => (
        <button
          type="button"
          key={item.value}
          role="tab"
          aria-selected={item.value === value}
          onClick={() => onChange(item.value)}
          className={clsx(
            "-mb-px cursor-pointer border-b-2 px-3 py-2 text-sm transition",
            item.value === value ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg",
          )}
        >
          {item.label}
          {item.count !== undefined && item.count > 0 && (
            <span className="ml-1.5 rounded-full bg-panel2 px-1.5 py-0.5 text-[10px] text-muted">{item.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}

export function Segmented<T extends string | number>({ items, value, onChange, size = "md" }: { items: { value: T; label: ReactNode }[]; value: T; onChange: (value: T) => void; size?: "sm" | "md" }) {
  return (
    <div className="inline-flex rounded-md border border-line bg-bg p-0.5">
      {items.map((item) => (
        <button
          type="button"
          key={String(item.value)}
          onClick={() => onChange(item.value)}
          className={clsx(
            "cursor-pointer rounded px-2.5 transition",
            size === "sm" ? "h-6 text-xs" : "h-7 text-sm",
            item.value === value ? "bg-panel2 text-fg" : "text-muted hover:text-fg",
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

export function Badge({ children, tone = "neutral", className }: { children: ReactNode; tone?: "neutral" | "up" | "down" | "accent" | "info"; className?: string }) {
  const tones = {
    neutral: "bg-panel2 text-muted border-line",
    up: "bg-up-dim text-up border-up/30",
    down: "bg-down-dim text-down border-down/30",
    accent: "bg-accent-dim text-accent border-accent/30",
    info: "bg-info/10 text-info border-info/30",
  };
  return <span className={clsx("inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap", tones[tone], className)}>{children}</span>;
}

export const CATEGORY_COLOR: Record<Category | "unknown", string> = {
  founder: "#5b8cff",
  exchange: "#f0b90b",
  whale: "#2dd4bf",
  contract: "#a78bfa",
  other: "#f472b6",
  unknown: "#5c6675",
};

export function EntityBadge({ entity }: { entity: EntityBrief | null | undefined }) {
  if (!entity) return <span className="text-xs text-muted">Unlabelled</span>;
  return (
    <span className="inline-flex items-center gap-1.5 text-sm">
      <span className="size-2 rounded-full" style={{ background: CATEGORY_COLOR[entity.category] }} />
      {entity.name}
    </span>
  );
}

export function ChainBadge({ chain }: { chain: Chain }) {
  const meta = CHAINS[chain];
  return (
    <span
      className="inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap"
      style={{ color: meta.color, borderColor: `${meta.color}55`, background: `${meta.color}1a` }}
    >
      {meta.native}
    </span>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={clsx("size-4 animate-spin text-muted", className)} />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx("skeleton", className)} />;
}

export function EmptyState({ icon, title, hint, action }: { icon?: ReactNode; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-10 text-center">
      {icon && <div className="text-muted">{icon}</div>}
      <p className="text-sm font-medium">{title}</p>
      {hint && <p className="max-w-sm text-xs text-muted">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-8 text-center">
      <p className="text-sm text-down">{message}</p>
      {onRetry && (
        <Button size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function Modal({ open, onClose, title, children, width = "max-w-md" }: { open: boolean; onClose: () => void; title: string; children: ReactNode; width?: string }) {
  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-black/60 px-4 py-16" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className={clsx("w-full rounded-lg border border-line bg-panel shadow-2xl shadow-black/60", width)} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h3 className="text-sm font-semibold">{title}</h3>
          <button onClick={onClose} aria-label="Close" className="cursor-pointer rounded p-1 text-muted hover:bg-panel2 hover:text-fg">
            <X className="size-4" />
          </button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}

export function CopyButton({ value, className }: { value: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label="Copy"
      title="Copy"
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className={clsx("cursor-pointer rounded p-1 text-muted transition hover:bg-panel2 hover:text-fg", className)}
    >
      {copied ? <Check className="size-3.5 text-up" /> : <Copy className="size-3.5" />}
    </button>
  );
}

export function Th({ children, align = "left", className }: { children?: ReactNode; align?: "left" | "right"; className?: string }) {
  return <th className={clsx("px-4 py-2 text-[11px] font-medium tracking-wider text-muted uppercase", align === "right" ? "text-right" : "text-left", className)}>{children}</th>;
}

export function Td({ children, align = "left", className }: { children?: ReactNode; align?: "left" | "right"; className?: string }) {
  return <td className={clsx("num px-4 py-2.5 text-sm", align === "right" ? "text-right" : "text-left", className)}>{children}</td>;
}

export function TableWrap({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse">{children}</table>
    </div>
  );
}
