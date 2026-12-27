"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Ban, CheckCircle2, RefreshCw, Save, Trash2 } from "lucide-react";
import {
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
import type { DeviceRecord, VpnSessionRecord } from "@/lib/types";

interface DevicesResponse {
  devices: DeviceRecord[];
  sessions: (VpnSessionRecord & { last_seen_at?: string })[];
  stats?: {
    totalDevices: number;
    connectedDevices: number;
    activeSessions: number;
    totalTxBytes: number;
    totalRxBytes: number;
    byPlatform: Array<{ name: string; count: number }>;
    byAppVersion: Array<{ version: string; count: number }>;
    byProtocol: Array<{ protocol: string; count: number }>;
  };
  consents: Array<{
    id: string;
    device_id: string;
    analytics_enabled: boolean;
    dns_analytics_enabled: boolean;
    policy_version: string;
    consented_at: string;
    withdrawn_at: string | null;
  }>;
  deletions: Array<{
    id: string;
    target_id: string;
    reason: string;
    status: string;
    requested_at: string;
    completed_at?: string;
  }>;
  privacySettings: {
    policy_version: string;
    retention_days: number;
    analytics_opt_in_required: boolean;
    dns_url_strip_enforced: boolean;
  };
}

export function DevicesPrivacyModule({
  view = "devices",
}: {
  view?:
    | "devices"
    | "sessions"
    | "stats"
    | "consent"
    | "retention"
    | "deletions";
}) {
  const { pushToast } = useToast();
  const [data, setData] = useState<DevicesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [retentionDays, setRetentionDays] = useState(14);
  const [policyVersion, setPolicyVersion] = useState("2026-12-27");
  const [busy, setBusy] = useState(false);
  const initializedPrivacyRef = useRef(false);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await fetch("/api/admin/devices", { cache: "no-store" });
        const json = (await res.json()) as DevicesResponse & { error?: string };
        if (!res.ok) throw new Error(json.error || "Failed to load devices");
        setData(json);
        if (!initializedPrivacyRef.current) {
          setRetentionDays(json.privacySettings.retention_days);
          setPolicyVersion(json.privacySettings.policy_version);
          initializedPrivacyRef.current = true;
        }
      } catch (err) {
        if (!silent) {
          pushToast(
            "error",
            "Telemetry load error",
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

  useRealtimePoll(() => load(true), 5000);

  const performAction = async (payload: Record<string, unknown>, msg: string) => {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/devices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Action failed");
      pushToast("success", msg);
      await load(true);
    } catch (err) {
      pushToast(
        "error",
        "Operation failed",
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setBusy(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="h-72 animate-pulse rounded-xl bg-[var(--bg-elevated)]" />
    );
  }

  const deviceCols: ColumnDef<DeviceRecord>[] = [
    {
      key: "id",
      label: "Device ID & Model",
      sortValue: (r) => r.device_id,
      render: (r) => (
        <div>
          <p className="font-mono text-xs font-semibold text-[var(--text)]">
            {r.device_id}
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">
            {r.platform} · {r.device_model} · OS {r.os_version} · App v
            {r.app_version}
          </p>
        </div>
      ),
    },
    {
      key: "status",
      label: "VPN Connection",
      render: (r) => (
        <StatusBadge
          tone={
            r.revoked
              ? "red"
              : r.vpn_status === "connected"
                ? "green"
                : "neutral"
          }
        >
          {r.revoked ? "revoked" : r.vpn_status}
        </StatusBadge>
      ),
    },
    {
      key: "server",
      label: "Server / Protocol",
      render: (r) => (
        <span className="font-mono text-xs">
          {r.selected_server_id || "—"} {r.protocol ? `(${r.protocol})` : ""}
        </span>
      ),
    },
    {
      key: "traffic",
      label: "TX / RX",
      render: (r) => (
        <span className="font-mono text-xs">
          {(r.tx_bytes / 1048576).toFixed(2)} MB /{" "}
          {(r.rx_bytes / 1048576).toFixed(2)} MB
        </span>
      ),
    },
    {
      key: "action",
      label: "Access",
      render: (r) => (
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void performAction(
              {
                action: r.revoked ? "unrevoke_device" : "revoke_device",
                deviceId: r.device_id,
              },
              r.revoked ? "Device restored" : "Device access revoked",
            )
          }
          className="inline-flex items-center gap-1 rounded border border-[var(--border)] px-2 py-1 text-[11px] text-[var(--text)] hover:bg-[var(--bg-hover)]"
        >
          <Ban className="h-3 w-3 text-[var(--red)]" />
          {r.revoked ? "Restore" : "Revoke"}
        </button>
      ),
    },
  ];

  const sessionCols: ColumnDef<VpnSessionRecord>[] = [
    {
      key: "id",
      label: "Session / Device",
      render: (r) => (
        <div>
          <p className="font-mono text-xs text-[var(--text)]">{r.id}</p>
          <p className="font-mono text-[10px] text-[var(--text-muted)]">
            {r.device_id}
          </p>
        </div>
      ),
    },
    {
      key: "node",
      label: "Server & Mode",
      render: (r) => (
        <span>
          {r.server_name} ({r.protocol}
          {r.double_hop ? " · Double-Hop" : ""})
        </span>
      ),
    },
    {
      key: "health",
      label: "Latency / Auto-Heal",
      render: (r) => (
        <span className="font-mono text-xs">
          {r.latency_ms ?? "N/A"} ms · {r.auto_heal_count} heals
        </span>
      ),
    },
    {
      key: "status",
      label: "Status",
      render: (r) => (
        <StatusBadge
          tone={
            r.status === "active"
              ? "green"
              : r.status === "failed"
                ? "red"
                : "neutral"
          }
        >
          {r.status}
        </StatusBadge>
      ),
    },
  ];

  const filteredDevices = data.devices.filter((d) =>
    search.trim()
      ? d.device_id.toLowerCase().includes(search.toLowerCase()) ||
        d.device_model.toLowerCase().includes(search.toLowerCase()) ||
        d.platform.toLowerCase().includes(search.toLowerCase())
      : true,
  );

  const isPrivacyView =
    view === "consent" || view === "retention" || view === "deletions";

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={isPrivacyView ? "PRIVACY & CONSENT" : "DEVICES & LIVE SESSIONS"}
        title={
          view === "sessions"
            ? "Live VPN Connection Monitoring"
            : view === "stats"
              ? "Opt-in Device & Platform Distribution"
              : view === "consent"
                ? "Consent Management & Affirmative Opt-in"
                : view === "retention"
                  ? "Data Retention Configuration"
                  : view === "deletions"
                    ? "Data Deletion Requests"
                    : "Connected Devices"
        }
        description="Privacy-transparent operational telemetry. Only devices whose users affirmatively consented under the documented privacy policy appear here — never fabricated."
        actions={
          <>
            <LiveBadge intervalSeconds={5} />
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
          label="Consented Installations"
          value={data.devices.length}
          sub="Random Device IDs (no fingerprinting)"
          tone="blue"
        />
        <MetricCard
          label="Connected Now"
          value={
            data.devices.length > 0
              ? data.devices.filter((d) => d.vpn_status === "connected").length
              : "N/A"
          }
          sub="Live consented sessions"
          tone="green"
        />
        <MetricCard
          label="Opt-in DNS Consent"
          value={data.devices.filter((d) => d.consent_dns_analytics).length}
          sub={`Policy v${data.privacySettings.policy_version}`}
          tone="neutral"
        />
        <MetricCard
          label="Pending Deletions"
          value={data.deletions.filter((d) => d.status === "pending").length}
          sub={`Retention window: ${data.privacySettings.retention_days} days`}
          tone={
            data.deletions.some((d) => d.status === "pending")
              ? "amber"
              : "green"
          }
        />
      </div>

      {view === "consent" || view === "retention" ? (
        <div className="panel space-y-4 p-4">
          <h2 className="text-sm font-semibold text-[var(--text)]">
            Privacy Policy &amp; Retention Enforcement
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Users can always use M.2.H VPN &amp; DNS without agreeing to
            optional analytics. VPN connections never imply consent to browsing
            analytics. Full URLs and Device ID links to DNS queries are strictly
            rejected by `/api/telemetry/ingest`.
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="text-xs text-[var(--text-secondary)]">
              Active Privacy Policy Version
              <input
                value={policyVersion}
                onChange={(e) => setPolicyVersion(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 font-mono text-xs text-[var(--text)]"
              />
            </label>
            <label className="text-xs text-[var(--text-secondary)]">
              Telemetry Retention Period (Days)
              <input
                type="number"
                min={1}
                max={365}
                value={retentionDays}
                onChange={(e) => setRetentionDays(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 font-mono text-xs text-[var(--text)]"
              />
            </label>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void performAction(
                {
                  action: "save_privacy_policy",
                  policyVersion,
                  retentionDays,
                },
                "Privacy policy & retention updated",
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90"
          >
            <Save className="h-3.5 w-3.5" />
            Save Privacy Settings
          </button>
        </div>
      ) : null}

      {view === "deletions" ? (
        <div className="panel p-4">
          <h2 className="mb-3 text-sm font-semibold text-[var(--text)]">
            Deletion Request Queue
          </h2>
          {data.deletions.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-[var(--text-muted)]">
              <CheckCircle2 className="h-4 w-4 text-[var(--green)]" />
              No pending user data deletion requests.
            </div>
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {data.deletions.map((req) => (
                <li
                  key={req.id}
                  className="flex items-center justify-between gap-3 py-3 text-xs"
                >
                  <div>
                    <p className="font-mono font-semibold text-[var(--text)]">
                      Target: {req.target_id}
                    </p>
                    <p className="text-[var(--text-muted)]">
                      {req.reason} · Requested {req.requested_at}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge
                      tone={req.status === "completed" ? "green" : "amber"}
                    >
                      {req.status}
                    </StatusBadge>
                    {req.status !== "completed" ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void performAction(
                            { action: "complete_deletion", deletionId: req.id },
                            "Device records purged",
                          )
                        }
                        className="inline-flex items-center gap-1 rounded bg-[var(--red)] px-2.5 py-1 text-[11px] font-semibold text-white"
                      >
                        <Trash2 className="h-3 w-3" /> Purge Now
                      </button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {view === "sessions" ? (
        <DataTable
          rows={data.sessions}
          columns={sessionCols}
          rowKey={(r) => r.id}
          emptyTitle="No active VPN telemetry sessions"
          emptySubtitle="Active sessions are displayed strictly from authenticated, opt-in client telemetry."
        />
      ) : null}

      {view === "stats" ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="panel p-4">
            <h2 className="mb-1 text-sm font-semibold text-[var(--text)]">
              App Version Distribution
            </h2>
            <p className="mb-4 text-xs text-[var(--text-muted)]">
              Opted-in client builds ({data.stats?.byPlatform.map((p) => `${p.name}: ${p.count}`).join(" · ") || "0 devices"})
            </p>
            {(data.stats?.byAppVersion.length ?? 0) === 0 ? (
              <div className="flex h-48 items-center justify-center rounded-lg border border-dashed border-[var(--border-strong)] text-xs text-[var(--text-muted)]">
                N/A — Waiting for opted-in device heartbeats
              </div>
            ) : (
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.stats?.byAppVersion ?? []}>
                    <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
                    <XAxis
                      dataKey="version"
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
                    <Bar dataKey="count" name="Devices" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="panel p-4">
            <h2 className="mb-1 text-sm font-semibold text-[var(--text)]">
              Tunnel Traffic &amp; Protocol Breakdown
            </h2>
            <p className="mb-4 text-xs text-[var(--text-muted)]">
              Aggregate TX/RX across opted-in devices:{" "}
              {(((data.stats?.totalTxBytes ?? 0) / 1048576).toFixed(2))} MB up /{" "}
              {(((data.stats?.totalRxBytes ?? 0) / 1048576).toFixed(2))} MB down
            </p>
            {(data.stats?.byProtocol.length ?? 0) === 0 ? (
              <div className="flex h-48 items-center justify-center rounded-lg border border-dashed border-[var(--border-strong)] text-xs text-[var(--text-muted)]">
                N/A — No protocol telemetry reported yet
              </div>
            ) : (
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.stats?.byProtocol ?? []}>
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
                    <Bar dataKey="count" name="Clients" fill="#22c55e" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {view === "devices" || view === "stats" ? (
        <DataTable
          rows={filteredDevices}
          columns={deviceCols}
          rowKey={(r) => r.device_id}
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search Device ID, model, or platform..."
          emptyTitle="Zero opted-in device registrations"
          emptySubtitle="Devices appear here only when users explicitly opt into privacy-safe operational telemetry via /api/telemetry/ingest."
        />
      ) : null}
    </div>
  );
}
