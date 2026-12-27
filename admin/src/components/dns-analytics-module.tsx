"use client";

import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, ShieldCheck } from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  DataTable,
  LiveBadge,
  MetricCard,
  PageHeader,
  StatusBadge,
  useRealtimePoll,
  useToast,
  type ColumnDef,
} from "@/components/ui";

interface DnsAnalyticsResponse {
  analytics: {
    daily: Array<{
      date: string;
      total_queries: number;
      blocked_queries: number;
      cache_hits: number;
      errors: number;
      avg_latency_ms: number;
    }>;
    hourly?: Array<{
      hour: string;
      total_queries: number;
      blocked_queries: number;
      cache_hits: number;
      errors: number;
      avg_latency_ms: number;
    }>;
    protocolBreakdown?: Array<{
      protocol: string;
      queries: number;
    }>;
    topRequested: Array<{
      domain: string;
      total_count: number;
      blocked_count: number;
      category: string;
      last_seen_date: string;
    }>;
    topBlocked: Array<{
      domain: string;
      total_count: number;
      blocked_count: number;
      category: string;
      last_seen_date: string;
    }>;
  };
}

export function DnsAnalyticsModule({
  view = "overview",
}: {
  view?: "overview" | "domains" | "top-domains" | "blocked" | "performance";
}) {
  const { pushToast } = useToast();
  const [data, setData] = useState<DnsAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [granularity, setGranularity] = useState<"hourly" | "daily">("daily");

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await fetch("/api/admin/dns", { cache: "no-store" });
        const json = (await res.json()) as DnsAnalyticsResponse & {
          error?: string;
        };
        if (!res.ok) throw new Error(json.error || "Load failed");
        setData(json);
      } catch (err) {
        if (!silent) {
          pushToast(
            "error",
            "DNS Analytics fetch error",
            err instanceof Error ? err.message : undefined,
          );
        }
      } finally {
        setLoading(false);
      }
    },
    [pushToast],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useRealtimePoll(() => load(true), 8000);

  if (loading || !data) {
    return (
      <div className="h-72 animate-pulse rounded-xl bg-[var(--bg-elevated)]" />
    );
  }

  const { daily, hourly = [], protocolBreakdown = [], topRequested, topBlocked } =
    data.analytics;
  const totalQ = daily.reduce((a, d) => a + (d.total_queries ?? 0), 0);
  const totalBlocked = daily.reduce((a, d) => a + (d.blocked_queries ?? 0), 0);
  const totalHits = daily.reduce((a, d) => a + (d.cache_hits ?? 0), 0);
  const totalErrors = daily.reduce((a, d) => a + (d.errors ?? 0), 0);
  const avgLat =
    daily.length > 0
      ? Math.round(
          daily.reduce((a, d) => a + (d.avg_latency_ms ?? 0), 0) / daily.length,
        )
      : null;

  const domainRows = (view === "blocked" ? topBlocked : topRequested).filter((r) =>
    search.trim()
      ? r.domain.toLowerCase().includes(search.toLowerCase()) ||
        r.category.toLowerCase().includes(search.toLowerCase())
      : true,
  );

  const cols: ColumnDef<(typeof domainRows)[number]>[] = [
    {
      key: "domain",
      label: "Hostname (No Full URLs)",
      sortValue: (r) => r.domain,
      render: (r) => (
        <span className="font-mono font-medium text-[var(--text)]">
          {r.domain}
        </span>
      ),
    },
    {
      key: "cat",
      label: "Category",
      render: (r) => <StatusBadge tone="blue">{r.category}</StatusBadge>,
    },
    {
      key: "total",
      label: "Aggregate Queries",
      sortValue: (r) => r.total_count,
      render: (r) => <span className="font-mono">{r.total_count.toLocaleString()}</span>,
    },
    {
      key: "blocked",
      label: "Blocked",
      sortValue: (r) => r.blocked_count,
      render: (r) => (
        <span className="font-mono text-[var(--amber)]">
          {r.blocked_count.toLocaleString()}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="AGGREGATE DNS SHIELD ANALYTICS"
        title={
          view === "blocked"
            ? "Most Blocked Domains"
            : view === "top-domains"
              ? "Top Requested Domains"
              : view === "performance"
                ? "DNS Cache & Resolver Performance"
                : view === "domains"
                  ? "Aggregate Domain Statistics"
                  : "DNS Analytics Overview"
        }
        description="Integrated with Rust dns_core. Strictly aggregate domain counters only — never linked to Device IDs, never stores full URLs or browsing profiles."
        actions={
          <>
            <LiveBadge intervalSeconds={8} />
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-xs text-[var(--text)] hover:bg-[var(--bg-hover)]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Total Consented Queries"
          value={daily.length > 0 ? totalQ.toLocaleString() : "N/A"}
          sub={
            daily.length > 0
              ? `${totalErrors.toLocaleString()} upstream/timeout errors`
              : "Aggregate across opted-in DNS Shield sessions"
          }
          tone="blue"
        />
        <MetricCard
          label="Blocked Queries"
          value={daily.length > 0 ? totalBlocked.toLocaleString() : "N/A"}
          sub="HaGeZi & custom blocklist matches"
          tone="amber"
        />
        <MetricCard
          label="Cache Hit Rate"
          value={
            daily.length > 0 && totalQ > 0
              ? `${((totalHits / totalQ) * 100).toFixed(1)}%`
              : "N/A"
          }
          sub="dns_core LRU cache efficiency"
          tone="green"
          icon={<ShieldCheck className="h-4 w-4" />}
        />
        <MetricCard
          label="Avg Resolver Latency"
          value={avgLat !== null ? `${avgLat} ms` : "N/A"}
          sub="Measured DoQ / DoH / DoT RTT"
          tone="neutral"
        />
      </div>

      {daily.length > 0 ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="panel p-4 lg:col-span-2">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--text)]">
                {granularity === "hourly" && hourly.length > 0
                  ? "Hourly Aggregate Query Volume"
                  : "Daily Aggregate Query Volume"}
              </h2>
              <div className="flex rounded-lg border border-[var(--border)] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setGranularity("daily")}
                  className={`rounded px-2 py-0.5 ${granularity === "daily" ? "bg-[var(--bg-muted)] font-medium text-[var(--text)]" : "text-[var(--text-muted)]"}`}
                >
                  Daily
                </button>
                <button
                  type="button"
                  onClick={() => setGranularity("hourly")}
                  className={`rounded px-2 py-0.5 ${granularity === "hourly" ? "bg-[var(--bg-muted)] font-medium text-[var(--text)]" : "text-[var(--text-muted)]"}`}
                >
                  Hourly
                </button>
              </div>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={
                    granularity === "hourly" && hourly.length > 0
                      ? hourly
                      : daily
                  }
                >
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
                  <XAxis
                    dataKey={
                      granularity === "hourly" && hourly.length > 0
                        ? "hour"
                        : "date"
                    }
                    tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                  />
                  <YAxis tick={{ fill: "var(--text-muted)", fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--border-strong)",
                      fontSize: 12,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="total_queries"
                    name="Queries"
                    stroke="#3b82f6"
                    fill="#3b82f6"
                    fillOpacity={0.18}
                  />
                  <Area
                    type="monotone"
                    dataKey="blocked_queries"
                    name="Blocked"
                    stroke="#f59e0b"
                    fill="#f59e0b"
                    fillOpacity={0.22}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="panel p-4">
            <h2 className="mb-3 text-sm font-semibold text-[var(--text)]">
              Encrypted DNS Protocol Split
            </h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={protocolBreakdown}>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
                  <XAxis
                    dataKey="protocol"
                    tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                  />
                  <YAxis tick={{ fill: "var(--text-muted)", fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--border-strong)",
                      fontSize: 12,
                    }}
                  />
                  <Bar
                    dataKey="queries"
                    name="Lookups"
                    fill="#22c55e"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      ) : null}

      <DataTable
        rows={domainRows}
        columns={cols}
        rowKey={(r) => r.domain}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Filter domain hostname or category..."
        emptyTitle="N/A — No Consented Aggregate Domain Statistics"
        emptySubtitle="Individual DNS queries stay strictly on-device unless users explicitly opt into aggregate DNS analytics."
      />
    </div>
  );
}
