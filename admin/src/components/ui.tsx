"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Info,
  Search,
  ShieldAlert,
  X,
} from "lucide-react";

type ToastKind = "success" | "error" | "warning" | "info";

interface ToastItem {
  id: string;
  kind: ToastKind;
  title: string;
  detail?: string;
}

const ToastCtx = createContext<{
  pushToast: (kind: ToastKind, title: string, detail?: string) => void;
}>({ pushToast: () => {} });

export function useToast() {
  return useContext(ToastCtx);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const pushToast = useCallback(
    (kind: ToastKind, title: string, detail?: string) => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setItems((prev) => [...prev.slice(-4), { id, kind, title, detail }]);
      setTimeout(() => {
        setItems((prev) => prev.filter((x) => x.id !== id));
      }, 4800);
    },
    [],
  );

  return (
    <ToastCtx.Provider value={{ pushToast }}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0"
      >
        {items.map((item) => {
          const badgeClass =
            item.kind === "success"
              ? "text-[var(--green)]"
              : item.kind === "error"
                ? "text-[var(--red)]"
                : item.kind === "warning"
                  ? "text-[var(--amber)]"
                  : "text-[var(--accent)]";
          const Icon =
            item.kind === "success"
              ? CheckCircle2
              : item.kind === "error"
                ? ShieldAlert
                : item.kind === "warning"
                  ? AlertTriangle
                  : Info;
          return (
            <div
              key={item.id}
              className="panel flex items-start gap-3 p-3.5 shadow-xl"
            >
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${badgeClass}`} />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-[var(--text)]">
                  {item.title}
                </p>
                {item.detail ? (
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                    {item.detail}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() =>
                  setItems((prev) => prev.filter((x) => x.id !== item.id))
                }
                className="text-[var(--text-muted)] hover:text-[var(--text)]"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastCtx.Provider>
  );
}

export function StatusBadge({
  tone,
  children,
}: {
  tone: "green" | "red" | "amber" | "blue" | "neutral";
  children: React.ReactNode;
}) {
  const styles: Record<typeof tone, string> = {
    green: "bg-[var(--green-soft)] text-[var(--green)] border-[var(--green)]/25",
    red: "bg-[var(--red-soft)] text-[var(--red)] border-[var(--red)]/25",
    amber: "bg-[var(--amber-soft)] text-[var(--amber)] border-[var(--amber)]/25",
    blue: "bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent)]/25",
    neutral:
      "bg-[var(--bg-muted)] text-[var(--text-secondary)] border-[var(--border)]",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${styles[tone]}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}

export function MetricCard({
  label,
  value,
  sub,
  tone = "neutral",
  icon,
}: {
  label: string;
  value: string | number;
  sub?: string;
  tone?: "green" | "red" | "amber" | "blue" | "neutral";
  icon?: React.ReactNode;
}) {
  const ring =
    tone === "green"
      ? "text-[var(--green)]"
      : tone === "red"
        ? "text-[var(--red)]"
        : tone === "amber"
          ? "text-[var(--amber)]"
          : tone === "blue"
            ? "text-[var(--accent)]"
            : "text-[var(--text-secondary)]";
  return (
    <div className="panel p-4 transition-colors hover:border-[var(--border-strong)]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--text-secondary)]">
          {label}
        </span>
        {icon ? <span className={ring}>{icon}</span> : null}
      </div>
      <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-[var(--text)]">
        {value}
      </div>
      {sub ? (
        <p className="mt-1 truncate text-xs text-[var(--text-muted)]">{sub}</p>
      ) : null}
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 border-b border-[var(--border)] pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow ? (
          <p className="mb-1 font-mono text-[11px] uppercase tracking-wider text-[var(--accent)]">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="text-xl font-semibold tracking-tight text-[var(--text)] sm:text-2xl">
          {title}
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-[var(--text-secondary)]">
          {description}
        </p>
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );
}

export function ConfirmActionModal({
  open,
  title,
  description,
  confirmLabel = "Confirm action",
  requireTwoFactorCode = false,
  danger = false,
  busy = false,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  requireTwoFactorCode?: boolean;
  danger?: boolean;
  busy?: boolean;
  onClose: () => void;
  onConfirm: (totpCode?: string) => void;
}) {
  const [code, setCode] = useState("");
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
    >
      <div className="panel w-full max-w-md p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--text)]">
              {title}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              {description}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text)]"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {requireTwoFactorCode ? (
          <div className="mt-4">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              2FA TOTP / Backup Code (if enrolled)
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="6-digit authenticator code"
              className="mt-1.5 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 font-mono text-sm text-[var(--text)] outline-none focus:border-[var(--accent)]"
            />
          </div>
        ) : null}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-lg border border-[var(--border-strong)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onConfirm(code || undefined)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold text-white transition-opacity disabled:opacity-50 ${
              danger
                ? "bg-[var(--red)] hover:opacity-90"
                : "bg-[var(--accent)] hover:opacity-90"
            }`}
          >
            {busy ? "Processing..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export interface ColumnDef<T> {
  key: string;
  label: string;
  sortValue?: (row: T) => string | number;
  render: (row: T) => React.ReactNode;
}

export function DataTable<T>({
  rows,
  columns,
  searchPlaceholder = "Search...",
  searchValue,
  onSearchChange,
  filterSlot,
  pageSize = 15,
  emptyTitle = "No records found",
  emptySubtitle = "Nothing matches the current filters or no data has been collected yet.",
  rowKey,
}: {
  rows: T[];
  columns: ColumnDef<T>[];
  searchPlaceholder?: string;
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  filterSlot?: React.ReactNode;
  pageSize?: number;
  emptyTitle?: string;
  emptySubtitle?: string;
  rowKey: (row: T) => string;
}) {
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(0);

  const sorted = React.useMemo(() => {
    if (!sortKey) return rows;
    const col = columns.find((c) => c.key === sortKey);
    if (!col?.sortValue) return rows;
    const getVal = col.sortValue;
    return [...rows].sort((a, b) => {
      const av = getVal(a);
      const bv = getVal(b);
      if (av < bv) return sortDir === "asc" ? -1 : 1;
      if (av > bv) return sortDir === "asc" ? 1 : -1;
      return 0;
    });
  }, [rows, columns, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const visible = sorted.slice(safePage * pageSize, (safePage + 1) * pageSize);

  return (
    <div className="panel overflow-hidden">
      {onSearchChange || filterSlot ? (
        <div className="flex flex-col gap-3 border-b border-[var(--border)] p-3.5 sm:flex-row sm:items-center sm:justify-between">
          {onSearchChange ? (
            <div className="relative flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" />
              <input
                type="search"
                value={searchValue ?? ""}
                onChange={(e) => {
                  setPage(0);
                  onSearchChange(e.target.value);
                }}
                placeholder={searchPlaceholder}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] py-1.5 pl-8 pr-3 text-xs text-[var(--text)] outline-none focus:border-[var(--accent)]"
              />
            </div>
          ) : (
            <div />
          )}
          {filterSlot ? (
            <div className="flex flex-wrap items-center gap-2">{filterSlot}</div>
          ) : null}
        </div>
      ) : null}

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--border)] bg-[var(--bg-muted)]/60 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
              {columns.map((col) => (
                <th key={col.key} className="px-4 py-2.5 whitespace-nowrap">
                  {col.sortValue ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (sortKey === col.key) {
                          setSortDir((d) => (d === "asc" ? "desc" : "asc"));
                        } else {
                          setSortKey(col.key);
                          setSortDir("asc");
                        }
                      }}
                      className="inline-flex items-center gap-1 hover:text-[var(--text)]"
                    >
                      {col.label}
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  ) : (
                    col.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {visible.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-4 py-10 text-center">
                  <p className="text-sm font-medium text-[var(--text)]">
                    {emptyTitle}
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    {emptySubtitle}
                  </p>
                </td>
              </tr>
            ) : (
              visible.map((row) => (
                <tr
                  key={rowKey(row)}
                  className="transition-colors hover:bg-[var(--bg-hover)]/50"
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className="px-4 py-3 align-middle text-[var(--text-secondary)]"
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {sorted.length > pageSize ? (
        <div className="flex items-center justify-between border-t border-[var(--border)] px-4 py-2.5 text-xs text-[var(--text-muted)]">
          <span>
            Showing {safePage * pageSize + 1}–
            {Math.min((safePage + 1) * pageSize, sorted.length)} of{" "}
            {sorted.length}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={safePage === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="rounded border border-[var(--border)] p-1 hover:bg-[var(--bg-hover)] disabled:opacity-40"
              aria-label="Previous page"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages - 1}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              className="rounded border border-[var(--border)] p-1 hover:bg-[var(--bg-hover)] disabled:opacity-40"
              aria-label="Next page"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Visibility-aware interval polling hook for live admin operational telemetry.
 */
export function useRealtimePoll(
  onTick: () => void | Promise<void>,
  intervalMs = 10000,
  enabled = true,
) {
  const tickRef = useRef(onTick);
  const inFlightRef = useRef(false);

  useEffect(() => {
    tickRef.current = onTick;
  }, [onTick]);

  useEffect(() => {
    if (!enabled) return undefined;

    const run = async () => {
      if (typeof document !== "undefined" && document.hidden) return;
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      try {
        await tickRef.current();
      } finally {
        inFlightRef.current = false;
      }
    };

    const id = setInterval(() => void run(), intervalMs);
    const onVis = () => {
      if (!document.hidden) void run();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [intervalMs, enabled]);
}

export function LiveBadge({ intervalSeconds }: { intervalSeconds: number }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--green)]/30 bg-[var(--green-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--green)]">
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--green)]" />
      Live {intervalSeconds}s
    </span>
  );
}
