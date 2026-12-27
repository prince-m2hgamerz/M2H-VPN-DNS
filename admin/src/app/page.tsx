"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  FileCode2,
  HardDriveDownload,
  RefreshCw,
  Server,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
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
  LiveBadge,
  MetricCard,
  PageHeader,
  StatusBadge,
  useRealtimePoll,
  useToast,
} from "@/components/ui";
import type {
  AuditLogEntry,
  MirrorProbeResult,
  ReleaseRecord,
  SecurityEventEntry,
} from "@/lib/types";

interface DashboardResponse {
  overview: {
    totalServers: number;
    onlineServers: number;
    degradedServers: number;
    offlineServers: number;
    activeVpnConnections: number | null;
    registeredDevices: number | null;
    dnsShieldRequests: number | null;
    signedDirectoryValid: boolean;
    allMirrorsValid: boolean;
    versionFeedValid: boolean;
    latestRelease: ReleaseRecord | null;
    systemHealth: "healthy" | "degraded" | "critical";
    trustOrigin: string;
  };
  charts: {
    protocolBreakdown: Array<{
      protocol: string;
      count: number;
      avgLatencyMs: number | null;
    }>;
    dnsTrend: Array<{
      date: string;
      total_queries?: number;
      blocked_queries?: number;
    }>;
  };
  manifestMirrors: MirrorProbeResult[];
  recentAudit: AuditLogEntry[];
  securityEvents: SecurityEventEntry[];
}

export default function DashboardPage() {
  const { pushToast } = useToast();
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      try {
        const res = await fetch("/api/admin/dashboard", { cache: "no-store" });
        const json = (await res.json()) as DashboardResponse & { error?: string };
        if (!res.ok) throw new Error(json.error || "Failed to load dashboard");
        setData(json);
      } catch (err) {
        pushToast(
          "error",
          "Dashboard load failed",
          err instanceof Error ? err.message : undefined,
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [pushToast],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useRealtimePoll(() => load(true), 10000);

  if (loading || !data) {
    return (
      <div className="space-y-4">
        <div className="h-16 animate-pulse rounded-xl bg-[var(--bg-elevated)]" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-xl bg-[var(--bg-elevated)]"
            />
          ))}
        </div>
      </div>
    );
  }

  const { overview, charts, manifestMirrors, recentAudit, securityEvents } = data;
  const healthTone =
    overview.systemHealth === "healthy"
      ? "green"
      : overview.systemHealth === "degraded"
        ? "amber"
        : "red";

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="CONTROL PLANE OVERVIEW"
        title="M.2.H VPN & DNS Infrastructure"
        description={`Live infrastructure verification, signed metadata origin (${overview.trustOrigin}), and consented privacy-transparent telemetry.`}
        actions={
          <>
            <LiveBadge intervalSeconds={10} />
            <StatusBadge tone={healthTone}>
              System {overview.systemHealth}
            </StatusBadge>
            <button
              type="button"
              onClick={() => void load(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
              />
              Refresh probes
            </button>
          </>
        }
      />

      {/* Infrastructure Overview Grid */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Registered VPN Servers"
          value={overview.totalServers}
          sub={`${overview.onlineServers} online · ${overview.degradedServers} degraded · ${overview.offlineServers} offline`}
          tone={overview.onlineServers > 0 ? "green" : "amber"}
          icon={<Server className="h-4 w-4" />}
        />
        <MetricCard
          label="Signed Directory"
          value={overview.signedDirectoryValid ? "Verified" : "Unverified"}
          sub={
            overview.allMirrorsValid
              ? "All 4 same-origin mirrors valid (Ed25519)"
              : "Mirror verification mismatch detected"
          }
          tone={overview.allMirrorsValid ? "green" : "red"}
          icon={<FileCode2 className="h-4 w-4" />}
        />
        <MetricCard
          label="Latest Release"
          value={
            overview.latestRelease
              ? `v${overview.latestRelease.version}`
              : "N/A"
          }
          sub={
            overview.latestRelease
              ? `Android build ${overview.latestRelease.version_code} · ${overview.versionFeedValid ? "version.sig valid" : "sig invalid"}`
              : "No published releases synced"
          }
          tone={overview.versionFeedValid ? "blue" : "amber"}
          icon={<HardDriveDownload className="h-4 w-4" />}
        />
        <MetricCard
          label="Security Posture"
          value={
            securityEvents.filter((e) => !e.resolved && e.severity === "critical")
              .length
          }
          sub="Open critical security alerts"
          tone={
            securityEvents.some((e) => !e.resolved && e.severity === "critical")
              ? "red"
              : "green"
          }
          icon={<ShieldCheck className="h-4 w-4" />}
        />
        <MetricCard
          label="Active VPN Connections"
          value={
            overview.activeVpnConnections !== null
              ? overview.activeVpnConnections
              : "N/A"
          }
          sub={
            overview.activeVpnConnections !== null
              ? "Consented active client sessions"
              : "No client telemetry collected"
          }
          tone="blue"
          icon={<Activity className="h-4 w-4" />}
        />
        <MetricCard
          label="Registered App Devices"
          value={
            overview.registeredDevices !== null
              ? overview.registeredDevices
              : "N/A"
          }
          sub={
            overview.registeredDevices !== null
              ? "Opt-in consented installations"
              : "Zero opt-in device heartbeats"
          }
          tone="neutral"
          icon={<Smartphone className="h-4 w-4" />}
        />
        <MetricCard
          label="DNS Shield Requests"
          value={
            overview.dnsShieldRequests !== null
              ? overview.dnsShieldRequests.toLocaleString()
              : "N/A"
          }
          sub={
            overview.dnsShieldRequests !== null
              ? "Aggregate consented lookups (14d)"
              : "Disabled until user consents"
          }
          tone="neutral"
          icon={<Activity className="h-4 w-4" />}
        />
        <MetricCard
          label="Operational Status"
          value={overview.systemHealth.toUpperCase()}
          sub="Directory · Release feed · Auth · DB"
          tone={healthTone}
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
      </section>

      {/* Analytics Row */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="panel p-4">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text)]">
                Verified Node Count &amp; Avg RTT by Protocol
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Real metrics extracted from the signed M.2.H directory &amp; DB
              </p>
            </div>
            <Link
              href="/infrastructure/servers"
              className="text-xs font-medium text-[var(--accent)] hover:underline"
            >
              Manage servers
            </Link>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.protocolBreakdown}>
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
                    borderRadius: 8,
                  }}
                />
                <Bar dataKey="count" name="Nodes" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                <Bar
                  dataKey="avgLatencyMs"
                  name="Avg Latency (ms)"
                  fill="#22c55e"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel p-4">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text)]">
                Consented DNS Shield Volume
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Strictly opt-in aggregate daily counts (never fabricated)
              </p>
            </div>
            <Link
              href="/dns-analytics"
              className="text-xs font-medium text-[var(--accent)] hover:underline"
            >
              DNS Analytics
            </Link>
          </div>
          {charts.dnsTrend.length === 0 ? (
            <div className="flex h-64 flex-col items-center justify-center rounded-lg border border-dashed border-[var(--border-strong)] p-6 text-center">
              <p className="font-mono text-sm font-semibold text-[var(--text)]">
                N/A — No Consented DNS Telemetry Collected
              </p>
              <p className="mt-1.5 max-w-sm text-xs text-[var(--text-muted)]">
                M.2.H VPN &amp; DNS collects zero browsing telemetry by default.
                Charts populate only when users explicitly opt into aggregate DNS
                analytics.
              </p>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={charts.dnsTrend}>
                  <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: "var(--text-muted)", fontSize: 11 }}
                  />
                  <YAxis tick={{ fill: "var(--text-muted)", fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--border-strong)",
                      fontSize: 12,
                      borderRadius: 8,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="total_queries"
                    name="Total Lookups"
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
          )}
        </div>
      </section>

      {/* Live Origin Mirror Verification */}
      <section className="panel p-4">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Live Signed Directory Mirror Verification
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Live Ed25519 signature checks against embedded public key
            </p>
          </div>
          <Link
            href="/directory/verification"
            className="text-xs font-medium text-[var(--accent)] hover:underline"
          >
            Inspect verification
          </Link>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {manifestMirrors.map((m) => (
            <div
              key={m.url}
              className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-mono text-xs font-medium text-[var(--text)]">
                  {new URL(m.url).pathname}
                </span>
                <StatusBadge tone={m.signature_valid ? "green" : "red"}>
                  {m.signature_valid ? "Verified" : "Failed"}
                </StatusBadge>
              </div>
              <p className="mt-2 truncate font-mono text-[11px] text-[var(--text-muted)]">
                HTTP {m.http_status ?? "ERR"} · {m.sha256?.slice(0, 12) ?? "no hash"}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Recent Activity & Security Events */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="panel p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Recent Administrative Activity
            </h2>
            <Link
              href="/system/audit"
              className="text-xs text-[var(--accent)] hover:underline"
            >
              Full audit trail
            </Link>
          </div>
          {recentAudit.length === 0 ? (
            <p className="py-6 text-center text-xs text-[var(--text-muted)]">
              No administrative actions recorded yet.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {recentAudit.slice(0, 6).map((a) => (
                <li key={a.id} className="flex items-start justify-between gap-3 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-[var(--text)]">
                      {a.action}{" "}
                      <span className="font-mono text-[11px] text-[var(--text-muted)]">
                        {a.resource}
                      </span>
                    </p>
                    <p className="truncate text-[var(--text-secondary)]">
                      {a.actor_email} · {a.diff_summary}
                    </p>
                  </div>
                  <StatusBadge
                    tone={
                      a.status === "success"
                        ? "green"
                        : a.status === "denied"
                          ? "red"
                          : "amber"
                    }
                  >
                    {a.status}
                  </StatusBadge>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="panel p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Security Alerts &amp; Events
            </h2>
            <Link
              href="/security/events"
              className="text-xs text-[var(--accent)] hover:underline"
            >
              All security events
            </Link>
          </div>
          {securityEvents.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-6 text-xs text-[var(--green)]">
              <CheckCircle2 className="h-4 w-4" />
              No security alerts recorded.
            </div>
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {securityEvents.slice(0, 6).map((ev) => (
                <li key={ev.id} className="flex items-start justify-between gap-3 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 font-medium text-[var(--text)]">
                      <AlertTriangle
                        className={`h-3.5 w-3.5 shrink-0 ${
                          ev.severity === "critical"
                            ? "text-[var(--red)]"
                            : ev.severity === "warning"
                              ? "text-[var(--amber)]"
                              : "text-[var(--accent)]"
                        }`}
                      />
                      <span className="truncate">{ev.title}</span>
                    </p>
                    <p className="mt-0.5 truncate text-[var(--text-secondary)]">
                      {ev.detail}
                    </p>
                  </div>
                  <StatusBadge tone={ev.resolved ? "neutral" : ev.severity === "critical" ? "red" : "amber"}>
                    {ev.resolved ? "Resolved" : ev.severity}
                  </StatusBadge>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
