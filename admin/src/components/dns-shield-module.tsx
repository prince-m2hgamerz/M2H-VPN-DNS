"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Save, Shield, Trash2 } from "lucide-react";
import {
  LiveBadge,
  MetricCard,
  PageHeader,
  StatusBadge,
  useRealtimePoll,
  useToast,
} from "@/components/ui";
import type { DnsConfigDoc } from "@/lib/types";

interface DnsEngineStats {
  daily: Array<{
    total_queries?: number;
    blocked_queries?: number;
    cache_hits?: number;
    errors?: number;
    avg_latency_ms?: number;
  }>;
}

export function DnsShieldModule({
  view = "overview",
}: {
  view?: "overview" | "resolvers" | "blocklists" | "rules";
}) {
  const { pushToast } = useToast();
  const [config, setConfig] = useState<DnsConfigDoc | null>(null);
  const [liveStats, setLiveStats] = useState<DnsEngineStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [newResolver, setNewResolver] = useState<{
    id: string;
    name: string;
    protocol: "doh" | "dot" | "doq";
    endpoint: string;
  }>({ id: "", name: "", protocol: "doq", endpoint: "" });

  const [newBlocklist, setNewBlocklist] = useState({
    id: "",
    name: "",
    category: "ads_trackers",
    source_url: "",
  });

  const [allowInput, setAllowInput] = useState("");
  const [blockInput, setBlockInput] = useState("");

  const load = useCallback(
    async (statsOnly = false) => {
      if (!statsOnly) setLoading(true);
      try {
        const res = await fetch("/api/admin/dns", { cache: "no-store" });
        const data = (await res.json()) as {
          config?: DnsConfigDoc;
          analytics?: DnsEngineStats;
          error?: string;
        };
        if (!res.ok || !data.config) {
          throw new Error(
            data.error || "Failed to load DNS Shield configuration",
          );
        }
        if (!statsOnly) {
          setConfig(data.config);
        }
        if (data.analytics) {
          setLiveStats(data.analytics);
        }
      } catch (err) {
        if (!statsOnly) {
          pushToast(
            "error",
            "DNS policy load error",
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

  useRealtimePoll(() => load(true), 10000);

  const persist = async (next: DnsConfigDoc) => {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/dns", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
      const data = (await res.json()) as { config?: DnsConfigDoc; error?: string };
      if (!res.ok || !data.config) throw new Error(data.error || "Save failed");
      setConfig(data.config);
      pushToast("success", "DNS Shield configuration updated");
    } catch (err) {
      pushToast(
        "error",
        "Failed to save DNS configuration",
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading || !config) {
    return (
      <div className="h-72 animate-pulse rounded-xl bg-[var(--bg-elevated)]" />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="RUST DNS_CORE POLICY"
        title={
          view === "resolvers"
            ? "Encrypted DNS Upstream Resolvers"
            : view === "blocklists"
              ? "HaGeZi & Filter Blocklist Sources"
              : view === "rules"
                ? "Custom Allowlist / Blocklist & Cache Policy"
                : "DNS Shield Control Module"
        }
        description="Manage DoH, DoT, and DoQ (RFC 9250) resolver presets, HaGeZi blocklists, cache TTL bounds, and Gaming Mode defaults. Users always control their own client privacy settings."
        actions={
          <>
            <LiveBadge intervalSeconds={10} />
            <button
              type="button"
              disabled={saving}
              onClick={() => void persist(config)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? "Saving..." : "Save DNS Policy"}
            </button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Supported Protocols"
          value={config.supported_protocols.map((p) => p.toUpperCase()).join(" · ")}
          sub={`Default transport: ${config.default_protocol.toUpperCase()}`}
          tone="green"
          icon={<Shield className="h-4 w-4" />}
        />
        <MetricCard
          label="Approved Resolvers"
          value={`${config.resolvers.filter((r) => r.enabled).length} / ${config.resolvers.length}`}
          sub="Enabled upstream endpoints"
          tone="blue"
        />
        <MetricCard
          label="Active Blocklists"
          value={config.blocklists.filter((b) => b.enabled).length}
          sub="HaGeZi + custom filter sources"
          tone="neutral"
        />
        <MetricCard
          label="LRU Cache & Gaming Mode"
          value={`${config.cache_max_entries} slots`}
          sub={`TTL ${config.cache_min_ttl_secs}s–${config.cache_max_ttl_secs}s · Gaming ${config.gaming_mode_default ? "On" : "Off"}`}
          tone="neutral"
        />
      </div>

      {view === "overview" && liveStats ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label="Consented Lookups (30d)"
            value={
              liveStats.daily.length > 0
                ? liveStats.daily
                    .reduce((a, d) => a + (d.total_queries ?? 0), 0)
                    .toLocaleString()
                : "N/A"
            }
            sub="Aggregate consented queries"
            tone="blue"
          />
          <MetricCard
            label="Blocked Lookups (30d)"
            value={
              liveStats.daily.length > 0
                ? liveStats.daily
                    .reduce((a, d) => a + (d.blocked_queries ?? 0), 0)
                    .toLocaleString()
                : "N/A"
            }
            sub="Blocklist interventions"
            tone="amber"
          />
          <MetricCard
            label="DNS Cache Hits (30d)"
            value={
              liveStats.daily.length > 0
                ? liveStats.daily
                    .reduce((a, d) => a + (d.cache_hits ?? 0), 0)
                    .toLocaleString()
                : "N/A"
            }
            sub="Served directly from memory"
            tone="green"
          />
          <MetricCard
            label="DNS Engine Errors (30d)"
            value={
              liveStats.daily.length > 0
                ? liveStats.daily
                    .reduce((a, d) => a + (d.errors ?? 0), 0)
                    .toLocaleString()
                : "N/A"
            }
            sub="Upstream timeout / SERVFAIL"
            tone="neutral"
          />
        </div>
      ) : null}

      {/* Protocols & Cache / Gaming Policy */}
      {(view === "overview" || view === "rules") ? (
        <div className="panel grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs text-[var(--text-secondary)]">
            Default Encrypted Protocol
            <select
              value={config.default_protocol}
              onChange={(e) =>
                setConfig({
                  ...config,
                  default_protocol: e.target.value as "doh" | "dot" | "doq",
                })
              }
              className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 font-mono text-xs text-[var(--text)]"
            >
              <option value="doq">DoQ (RFC 9250)</option>
              <option value="doh">DoH (HTTPS)</option>
              <option value="dot">DoT (TLS)</option>
            </select>
          </label>
          <label className="text-xs text-[var(--text-secondary)]">
            LRU Cache Max Entries
            <input
              type="number"
              value={config.cache_max_entries}
              onChange={(e) =>
                setConfig({
                  ...config,
                  cache_max_entries: Number(e.target.value),
                })
              }
              className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 font-mono text-xs text-[var(--text)]"
            />
          </label>
          <label className="text-xs text-[var(--text-secondary)]">
            Max TTL Policy (sec)
            <input
              type="number"
              value={config.cache_max_ttl_secs}
              onChange={(e) =>
                setConfig({
                  ...config,
                  cache_max_ttl_secs: Number(e.target.value),
                })
              }
              className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 font-mono text-xs text-[var(--text)]"
            />
          </label>
          <label className="flex items-center gap-2.5 pt-5 text-xs text-[var(--text)]">
            <input
              type="checkbox"
              checked={config.gaming_mode_default}
              onChange={(e) =>
                setConfig({ ...config, gaming_mode_default: e.target.checked })
              }
              className="h-4 w-4 accent-[var(--accent)]"
            />
            Gaming Mode Low-Latency Default
          </label>
        </div>
      ) : null}

      {/* Resolvers */}
      {(view === "overview" || view === "resolvers") ? (
        <div className="panel p-4">
          <h2 className="mb-3 text-sm font-semibold text-[var(--text)]">
            Approved Upstream Resolvers
          </h2>
          <div className="space-y-2">
            {config.resolvers.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs"
              >
                <div>
                  <p className="font-medium text-[var(--text)]">
                    {r.name}{" "}
                    <span className="ml-1 font-mono text-[10px] uppercase text-[var(--accent)]">
                      {r.protocol}
                    </span>
                  </p>
                  <p className="font-mono text-[11px] text-[var(--text-muted)]">
                    {r.endpoint}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge tone={r.enabled ? "green" : "neutral"}>
                    {r.enabled ? "Enabled" : "Disabled"}
                  </StatusBadge>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      const next = {
                        ...config,
                        resolvers: config.resolvers.map((x) =>
                          x.id === r.id ? { ...x, enabled: !x.enabled } : x,
                        ),
                      };
                      setConfig(next);
                      void persist(next);
                    }}
                    className="rounded border border-[var(--border)] px-2.5 py-1 text-[11px] text-[var(--text)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
                  >
                    {r.enabled ? "Disable" : "Enable"}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfig({
                        ...config,
                        resolvers: config.resolvers.filter((x) => x.id !== r.id),
                      })
                    }
                    className="rounded border border-[var(--border)] p-1 text-[var(--red)] hover:bg-[var(--red-soft)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2 border-t border-[var(--border)] pt-3 sm:grid-cols-4">
            <input
              placeholder="Resolver Name"
              value={newResolver.name}
              onChange={(e) =>
                setNewResolver({ ...newResolver, name: e.target.value })
              }
              className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)]"
            />
            <select
              value={newResolver.protocol}
              onChange={(e) =>
                setNewResolver({
                  ...newResolver,
                  protocol: e.target.value as "doh" | "dot" | "doq",
                })
              }
              className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)]"
            >
              <option value="doq">doq</option>
              <option value="doh">doh</option>
              <option value="dot">dot</option>
            </select>
            <input
              placeholder="quic://... or https://..."
              value={newResolver.endpoint}
              onChange={(e) =>
                setNewResolver({ ...newResolver, endpoint: e.target.value })
              }
              className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 font-mono text-xs text-[var(--text)]"
            />
            <button
              type="button"
              onClick={() => {
                if (!newResolver.name || !newResolver.endpoint) return;
                const id = newResolver.name.toLowerCase().replace(/[^a-z0-9]/g, "_");
                setConfig({
                  ...config,
                  resolvers: [
                    ...config.resolvers,
                    {
                      id,
                      name: newResolver.name,
                      protocol: newResolver.protocol,
                      endpoint: newResolver.endpoint,
                      enabled: true,
                      zero_logging_policy: true,
                    },
                  ],
                });
                setNewResolver({ id: "", name: "", protocol: "doq", endpoint: "" });
              }}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium text-[var(--text)] hover:bg-[var(--bg-hover)]"
            >
              <Plus className="h-3.5 w-3.5" /> Add Resolver
            </button>
          </div>
        </div>
      ) : null}

      {/* Blocklists */}
      {(view === "overview" || view === "blocklists") ? (
        <div className="panel p-4">
          <h2 className="mb-3 text-sm font-semibold text-[var(--text)]">
            Blocklist Feeds
          </h2>
          <div className="space-y-2">
            {config.blocklists.map((b) => (
              <div
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-[var(--text)]">{b.name}</p>
                  <p className="truncate font-mono text-[11px] text-[var(--text-muted)]">
                    {b.source_url}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge tone={b.enabled ? "green" : "neutral"}>
                    {b.enabled ? "Enabled" : "Disabled"}
                  </StatusBadge>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      const next = {
                        ...config,
                        blocklists: config.blocklists.map((x) =>
                          x.id === b.id ? { ...x, enabled: !x.enabled } : x,
                        ),
                      };
                      setConfig(next);
                      void persist(next);
                    }}
                    className="rounded border border-[var(--border)] px-2.5 py-1 text-[11px] text-[var(--text)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
                  >
                    {b.enabled ? "Disable" : "Enable"}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfig({
                        ...config,
                        blocklists: config.blocklists.filter((x) => x.id !== b.id),
                      })
                    }
                    className="rounded border border-[var(--border)] p-1 text-[var(--red)] hover:bg-[var(--red-soft)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2 border-t border-[var(--border)] pt-3 sm:grid-cols-3">
            <input
              placeholder="Blocklist Name"
              value={newBlocklist.name}
              onChange={(e) =>
                setNewBlocklist({ ...newBlocklist, name: e.target.value })
              }
              className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)]"
            />
            <input
              placeholder="https://cdn.jsdelivr.net/..."
              value={newBlocklist.source_url}
              onChange={(e) =>
                setNewBlocklist({ ...newBlocklist, source_url: e.target.value })
              }
              className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 font-mono text-xs text-[var(--text)]"
            />
            <button
              type="button"
              onClick={() => {
                if (!newBlocklist.name || !newBlocklist.source_url) return;
                const id = newBlocklist.name.toLowerCase().replace(/[^a-z0-9]/g, "_");
                setConfig({
                  ...config,
                  blocklists: [
                    ...config.blocklists,
                    {
                      id,
                      name: newBlocklist.name,
                      category: newBlocklist.category,
                      source_url: newBlocklist.source_url,
                      mirror_urls: [],
                      enabled: true,
                    },
                  ],
                });
                setNewBlocklist({
                  id: "",
                  name: "",
                  category: "ads_trackers",
                  source_url: "",
                });
              }}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium text-[var(--text)] hover:bg-[var(--bg-hover)]"
            >
              <Plus className="h-3.5 w-3.5" /> Add Source
            </button>
          </div>
        </div>
      ) : null}

      {/* Custom Allow / Block Rules */}
      {view === "rules" || view === "overview" ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="panel p-4">
            <h2 className="mb-2 text-sm font-semibold text-[var(--text)]">
              Custom Allowlist Domains
            </h2>
            <div className="mb-3 flex gap-2">
              <input
                value={allowInput}
                onChange={(e) => setAllowInput(e.target.value)}
                placeholder="example.com"
                className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 font-mono text-xs text-[var(--text)]"
              />
              <button
                type="button"
                onClick={() => {
                  const d = allowInput.trim().toLowerCase();
                  if (!d || config.custom_allowlist.includes(d)) return;
                  setConfig({
                    ...config,
                    custom_allowlist: [...config.custom_allowlist, d],
                  });
                  setAllowInput("");
                }}
                className="rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-xs text-[var(--text)] hover:bg-[var(--bg-hover)]"
              >
                Add
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {config.custom_allowlist.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No overrides</p>
              ) : (
                config.custom_allowlist.map((d) => (
                  <span
                    key={d}
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--green)]/30 bg-[var(--green-soft)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--green)]"
                  >
                    {d}
                    <button
                      type="button"
                      onClick={() =>
                        setConfig({
                          ...config,
                          custom_allowlist: config.custom_allowlist.filter(
                            (x) => x !== d,
                          ),
                        })
                      }
                    >
                      ×
                    </button>
                  </span>
                ))
              )}
            </div>
          </div>

          <div className="panel p-4">
            <h2 className="mb-2 text-sm font-semibold text-[var(--text)]">
              Custom Blocklist Domains
            </h2>
            <div className="mb-3 flex gap-2">
              <input
                value={blockInput}
                onChange={(e) => setBlockInput(e.target.value)}
                placeholder="tracker.example.com"
                className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 font-mono text-xs text-[var(--text)]"
              />
              <button
                type="button"
                onClick={() => {
                  const d = blockInput.trim().toLowerCase();
                  if (!d || config.custom_blocklist.includes(d)) return;
                  setConfig({
                    ...config,
                    custom_blocklist: [...config.custom_blocklist, d],
                  });
                  setBlockInput("");
                }}
                className="rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-xs text-[var(--text)] hover:bg-[var(--bg-hover)]"
              >
                Add
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {config.custom_blocklist.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No overrides</p>
              ) : (
                config.custom_blocklist.map((d) => (
                  <span
                    key={d}
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--red)]/30 bg-[var(--red-soft)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--red)]"
                  >
                    {d}
                    <button
                      type="button"
                      onClick={() =>
                        setConfig({
                          ...config,
                          custom_blocklist: config.custom_blocklist.filter(
                            (x) => x !== d,
                          ),
                        })
                      }
                    >
                      ×
                    </button>
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
