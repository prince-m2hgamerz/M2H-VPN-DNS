"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Power, PowerOff, RefreshCw, Shield, Trash2 } from "lucide-react";
import {
  ConfirmActionModal,
  DataTable,
  MetricCard,
  PageHeader,
  StatusBadge,
  useRealtimePoll,
  useToast,
  type ColumnDef,
} from "@/components/ui";
import { WorldInfrastructureMap } from "@/components/world-map";
import type { LocationTier, ProtocolKind, VpnServerRecord } from "@/lib/types";

export function ServersModule({
  view = "servers",
}: {
  view?: "servers" | "locations" | "double-hop" | "byos";
}) {
  const { pushToast } = useToast();
  const [servers, setServers] = useState<VpnServerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [protocolFilter, setProtocolFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [countryFilter, setCountryFilter] = useState<string | null>(null);

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editing, setEditing] = useState<Partial<VpnServerRecord> | null>(null);
  const [rawConfigText, setRawConfigText] = useState("{}");

  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    mode: "disable" | "delete";
    server: VpnServerRecord | null;
  }>({ open: false, mode: "disable", server: null });
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await fetch("/api/admin/servers", { cache: "no-store" });
        const data = (await res.json()) as {
          servers?: VpnServerRecord[];
          error?: string;
        };
        if (!res.ok) throw new Error(data.error || "Failed to load servers");
        setServers(data.servers ?? []);
      } catch (err) {
        if (!silent) {
          pushToast(
            "error",
            "Failed to load VPN servers",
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

  useRealtimePoll(
    () => load(true),
    15000,
    !editModalOpen && !confirmState.open,
  );

  const filtered = useMemo(() => {
    return servers.filter((s) => {
      if (countryFilter && s.country_code !== countryFilter) return false;
      if (protocolFilter !== "all" && s.protocol !== protocolFilter) return false;
      if (statusFilter !== "all" && s.status !== statusFilter) return false;
      if (view === "double-hop" && (!s.double_hop_partner_ids || s.double_hop_partner_ids.length === 0)) {
        return true; // Show all servers so admin can assign Double-Hop pairs
      }
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        s.name.toLowerCase().includes(q) ||
        s.host.toLowerCase().includes(q) ||
        s.city.toLowerCase().includes(q) ||
        s.country_name.toLowerCase().includes(q) ||
        s.region.toLowerCase().includes(q) ||
        s.protocol.toLowerCase().includes(q)
      );
    });
  }, [servers, countryFilter, protocolFilter, statusFilter, search, view]);

  const saveServer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    try {
      let parsedConfig: Record<string, unknown> | undefined;
      if (rawConfigText.trim() && rawConfigText.trim() !== "{}") {
        parsedConfig = JSON.parse(rawConfigText) as Record<string, unknown>;
      }
      const res = await fetch("/api/admin/servers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...editing,
          port: Number(editing.port ?? 443),
          priority: Number(editing.priority ?? 100),
          ...(parsedConfig ? { raw_config: parsedConfig } : {}),
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Save failed");
      pushToast("success", "VPN server configuration saved");
      setEditModalOpen(false);
      setEditing(null);
      await load();
    } catch (err) {
      pushToast(
        "error",
        "Validation or save error",
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setBusy(false);
    }
  };

  const toggleEnable = async (server: VpnServerRecord, totpCode?: string) => {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/servers", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(totpCode ? { "x-m2h-totp-code": totpCode } : {}),
        },
        body: JSON.stringify({ id: server.id, enabled: !server.enabled }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Update failed");
      pushToast(
        "success",
        server.enabled ? "Server disabled" : "Server enabled",
        server.name,
      );
      setConfirmState({ open: false, mode: "disable", server: null });
      await load();
    } catch (err) {
      pushToast(
        "error",
        "Failed to update server",
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setBusy(false);
    }
  };

  const deleteServer = async (server: VpnServerRecord, totpCode?: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/servers?id=${encodeURIComponent(server.id)}`, {
        method: "DELETE",
        headers: totpCode ? { "x-m2h-totp-code": totpCode } : undefined,
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Delete failed");
      pushToast("success", "Server removed", server.name);
      setConfirmState({ open: false, mode: "delete", server: null });
      await load();
    } catch (err) {
      pushToast(
        "error",
        "Delete failed",
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setBusy(false);
    }
  };

  const columns: ColumnDef<VpnServerRecord>[] = [
    {
      key: "name",
      label: "Node & Location",
      sortValue: (r) => r.name,
      render: (r) => (
        <div>
          <p className="font-medium text-[var(--text)]">{r.name}</p>
          <p className="font-mono text-[11px] text-[var(--text-muted)]">
            {r.country_code} · {r.city} · {r.region} ({r.tier})
          </p>
        </div>
      ),
    },
    {
      key: "endpoint",
      label: "Endpoint",
      sortValue: (r) => r.host,
      render: (r) => (
        <span className="font-mono text-xs text-[var(--text)]">
          {r.host}:{r.port}
        </span>
      ),
    },
    {
      key: "protocol",
      label: "Protocol",
      sortValue: (r) => r.protocol,
      render: (r) => (
        <div className="flex items-center gap-1.5">
          <StatusBadge tone="blue">{r.protocol}</StatusBadge>
          {r.stealth_capable ? (
            <StatusBadge tone="green">stealth</StatusBadge>
          ) : null}
        </div>
      ),
    },
    {
      key: "health",
      label: "Status & Latency",
      sortValue: (r) => r.latency_ms ?? 99999,
      render: (r) => (
        <div className="flex items-center gap-2">
          <StatusBadge
            tone={
              !r.enabled
                ? "neutral"
                : r.status === "online"
                  ? "green"
                  : r.status === "degraded"
                    ? "amber"
                    : "red"
            }
          >
            {r.enabled ? r.status : "disabled"}
          </StatusBadge>
          <span className="font-mono text-[11px]">
            {r.latency_ms !== null ? `${r.latency_ms} ms` : "N/A"}
          </span>
        </div>
      ),
    },
    {
      key: "priority",
      label: "Priority",
      sortValue: (r) => r.priority,
      render: (r) => <span className="font-mono">{r.priority}</span>,
    },
    {
      key: "actions",
      label: "Actions",
      render: (r) => (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setEditing(r);
              setRawConfigText("{}");
              setEditModalOpen(true);
            }}
            className="rounded border border-[var(--border)] px-2 py-1 text-[11px] text-[var(--text)] hover:bg-[var(--bg-hover)]"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => {
              if (r.enabled) {
                setConfirmState({ open: true, mode: "disable", server: r });
              } else {
                void toggleEnable(r);
              }
            }}
            title={r.enabled ? "Disable server" : "Enable server"}
            className="rounded border border-[var(--border)] p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            {r.enabled ? (
              <PowerOff className="h-3.5 w-3.5 text-[var(--amber)]" />
            ) : (
              <Power className="h-3.5 w-3.5 text-[var(--green)]" />
            )}
          </button>
          <button
            type="button"
            onClick={() =>
              setConfirmState({ open: true, mode: "delete", server: r })
            }
            title="Remove server"
            className="rounded border border-[var(--border)] p-1 text-[var(--red)] hover:bg-[var(--red-soft)]"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const title =
    view === "locations"
      ? "Server Locations & World Topology"
      : view === "double-hop"
        ? "Double-Hop Routing Policy"
        : view === "byos"
          ? "Bring Your Own Server (BYOS) Compatibility"
          : "VPN Server Infrastructure";

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="INFRASTRUCTURE"
        title={title}
        description="Manage verified tunnel nodes across VLESS Reality, Hysteria2, TUIC, WireGuard, Cloudflare WARP, and MASQUE. Private keys and node secrets are encrypted server-side and never returned in API responses."
        actions={
          <>
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-xs text-[var(--text)] hover:bg-[var(--bg-hover)]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reload
            </button>
            <button
              type="button"
              onClick={() => {
                setEditing({
                  name: "",
                  country_code: "DE",
                  country_name: "Germany",
                  city: "Frankfurt am Main",
                  region: "Europe",
                  tier: "tier1",
                  host: "",
                  port: 443,
                  protocol: "vless_reality",
                  priority: 50,
                  enabled: true,
                  status: "online",
                  stealth_capable: true,
                  byos_compatible: true,
                  manual_location: true,
                  double_hop_partner_ids: [],
                });
                setRawConfigText("{}");
                setEditModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5" />
              Add VPN Server
            </button>
          </>
        }
      />

      {view === "locations" ? (
        <WorldInfrastructureMap
          servers={servers}
          selectedCountry={countryFilter}
          onSelectCountry={setCountryFilter}
        />
      ) : null}

      {view === "byos" ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <MetricCard
            label="Client Vault Storage"
            value="AES-256-GCM"
            sub="Android Keystore & Windows Private Vault"
            tone="green"
            icon={<Shield className="h-4 w-4" />}
          />
          <MetricCard
            label="Supported BYOS Schemes"
            value="7 Protocols"
            sub="vless:// hy2:// tuic:// ss:// trojan:// wg:// masque://"
            tone="blue"
          />
          <MetricCard
            label="Nodes Flagged BYOS-Ready"
            value={servers.filter((s) => s.byos_compatible).length}
            sub="Compatible with local QR/URI import profiles"
            tone="neutral"
          />
        </div>
      ) : null}

      {loading ? (
        <div className="h-64 animate-pulse rounded-xl bg-[var(--bg-elevated)]" />
      ) : (
        <DataTable
          rows={filtered}
          columns={columns}
          rowKey={(r) => r.id}
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Filter by host, city, country, protocol..."
          filterSlot={
            <>
              <select
                value={protocolFilter}
                onChange={(e) => setProtocolFilter(e.target.value)}
                className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)]"
                aria-label="Filter by protocol"
              >
                <option value="all">All protocols</option>
                <option value="vless_reality">VLESS Reality</option>
                <option value="hysteria2">Hysteria2</option>
                <option value="tuic">TUIC</option>
                <option value="wireguard">WireGuard / WARP</option>
                <option value="masque">MASQUE</option>
                <option value="shadowsocks">Shadowsocks</option>
                <option value="trojan">Trojan</option>
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs text-[var(--text)]"
                aria-label="Filter by status"
              >
                <option value="all">All statuses</option>
                <option value="online">Online</option>
                <option value="degraded">Degraded</option>
                <option value="offline">Offline</option>
                <option value="maintenance">Maintenance</option>
              </select>
            </>
          }
        />
      )}

      {/* Add / Edit Server Modal */}
      {editModalOpen && editing ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <form
            onSubmit={saveServer}
            className="panel max-h-[90vh] w-full max-w-2xl overflow-y-auto p-5 shadow-2xl"
          >
            <h2 className="text-base font-semibold text-[var(--text)]">
              {editing.id ? `Edit Server (${editing.id})` : "Register VPN Server"}
            </h2>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              After editing server entries, sign and publish the directory from
              Directory &rarr; Signed Manifest.
            </p>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-xs text-[var(--text-secondary)]">
                Display Name
                <input
                  required
                  value={editing.name || ""}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 text-xs text-[var(--text)]"
                />
              </label>
              <label className="text-xs text-[var(--text-secondary)]">
                Protocol
                <select
                  value={editing.protocol || "vless_reality"}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      protocol: e.target.value as ProtocolKind,
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 text-xs text-[var(--text)]"
                >
                  <option value="vless_reality">vless_reality</option>
                  <option value="hysteria2">hysteria2</option>
                  <option value="tuic">tuic</option>
                  <option value="wireguard">wireguard / WARP</option>
                  <option value="masque">masque</option>
                  <option value="shadowsocks">shadowsocks</option>
                  <option value="trojan">trojan</option>
                </select>
              </label>
              <label className="text-xs text-[var(--text-secondary)]">
                Host / IP
                <input
                  required
                  value={editing.host || ""}
                  onChange={(e) => setEditing({ ...editing, host: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 font-mono text-xs text-[var(--text)]"
                />
              </label>
              <label className="text-xs text-[var(--text-secondary)]">
                Port
                <input
                  type="number"
                  required
                  min={1}
                  max={65535}
                  value={editing.port ?? 443}
                  onChange={(e) =>
                    setEditing({ ...editing, port: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 font-mono text-xs text-[var(--text)]"
                />
              </label>
              <label className="text-xs text-[var(--text-secondary)]">
                Country Code (ISO-2)
                <input
                  required
                  maxLength={2}
                  value={editing.country_code || ""}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      country_code: e.target.value.toUpperCase(),
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 font-mono text-xs text-[var(--text)]"
                />
              </label>
              <label className="text-xs text-[var(--text-secondary)]">
                Country Name
                <input
                  required
                  value={editing.country_name || ""}
                  onChange={(e) =>
                    setEditing({ ...editing, country_name: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 text-xs text-[var(--text)]"
                />
              </label>
              <label className="text-xs text-[var(--text-secondary)]">
                City
                <input
                  required
                  value={editing.city || ""}
                  onChange={(e) => setEditing({ ...editing, city: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 text-xs text-[var(--text)]"
                />
              </label>
              <label className="text-xs text-[var(--text-secondary)]">
                Tier
                <select
                  value={editing.tier || "tier1"}
                  onChange={(e) =>
                    setEditing({ ...editing, tier: e.target.value as LocationTier })
                  }
                  className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 text-xs text-[var(--text)]"
                >
                  <option value="tier1">tier1</option>
                  <option value="tier2">tier2</option>
                  <option value="tier3">tier3</option>
                  <option value="tier4">tier4</option>
                </select>
              </label>
            </div>

            <div className="mt-3">
              <label className="text-xs text-[var(--text-secondary)]">
                Sealed Endpoint Config JSON (write-only; encrypted with AES-256-GCM at rest, never returned via API)
                <textarea
                  rows={3}
                  value={rawConfigText}
                  onChange={(e) => setRawConfigText(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] p-2.5 font-mono text-xs text-[var(--text)]"
                />
              </label>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditModalOpen(false);
                  setEditing(null);
                }}
                className="rounded-lg border border-[var(--border-strong)] px-3.5 py-2 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {busy ? "Saving..." : "Save Server"}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      <ConfirmActionModal
        open={confirmState.open}
        title={
          confirmState.mode === "delete"
            ? "Remove VPN Server?"
            : "Disable Production VPN Server?"
        }
        description={
          confirmState.server
            ? `This will update "${confirmState.server.name}" (${confirmState.server.host}:${confirmState.server.port}) and record an immutable audit entry.`
            : ""
        }
        confirmLabel={
          confirmState.mode === "delete" ? "Remove permanently" : "Disable server"
        }
        requireTwoFactorCode
        danger
        busy={busy}
        onClose={() =>
          setConfirmState({ open: false, mode: "disable", server: null })
        }
        onConfirm={(totp) => {
          if (!confirmState.server) return;
          if (confirmState.mode === "delete") {
            void deleteServer(confirmState.server, totp);
          } else {
            void toggleEnable(confirmState.server, totp);
          }
        }}
      />
    </div>
  );
}
