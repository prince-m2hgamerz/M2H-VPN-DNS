"use client";

import React, { useCallback, useEffect, useState } from "react";
import { KeyRound, Plus, RotateCcw, Save, ShieldCheck } from "lucide-react";
import {
  ConfirmActionModal,
  DataTable,
  PageHeader,
  StatusBadge,
  useRealtimePoll,
  useToast,
  type ColumnDef,
} from "@/components/ui";
import type {
  AdminRole,
  AdminUserProfile,
  AuditLogEntry,
  SystemConfigDoc,
} from "@/lib/types";

export function SystemModule({
  view = "config",
}: {
  view?: "config" | "accounts" | "audit" | "settings";
}) {
  const { pushToast } = useToast();
  const [config, setConfig] = useState<SystemConfigDoc | null>(null);
  const [configHistory, setConfigHistory] = useState<SystemConfigDoc[]>([]);
  const [users, setUsers] = useState<AdminUserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [auditSearch, setAuditSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // 2FA TOTP state
  const [totpSetup, setTotpSetup] = useState<{
    twoFactorEnabled: boolean;
    pendingSecret: string;
    qrDataUrl: string;
  } | null>(null);
  const [enrollCode, setEnrollCode] = useState("");
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);

  // New admin form
  const [newAdmin, setNewAdmin] = useState<{
    email: string;
    displayName: string;
    role: AdminRole;
    password: string;
  }>({
    email: "",
    displayName: "",
    role: "readonly_admin",
    password: "",
  });

  const [confirmMaintOpen, setConfirmMaintOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [cfgRes, usrRes, totpRes] = await Promise.all([
        fetch("/api/admin/config", { cache: "no-store" }),
        fetch("/api/admin/users", { cache: "no-store" }),
        fetch("/api/admin/auth/totp", { cache: "no-store" }),
      ]);
      if (cfgRes.ok) {
        const cfgJson = (await cfgRes.json()) as {
          config: SystemConfigDoc;
          history: SystemConfigDoc[];
        };
        setConfig(cfgJson.config);
        setConfigHistory(cfgJson.history || []);
      }
      if (usrRes.ok) {
        const usrJson = (await usrRes.json()) as {
          users: AdminUserProfile[];
          auditLogs: AuditLogEntry[];
        };
        setUsers(usrJson.users || []);
        setAuditLogs(usrJson.auditLogs || []);
      }
      if (totpRes.ok) {
        setTotpSetup(await totpRes.json());
      }
    } catch (err) {
      pushToast(
        "error",
        "System load failed",
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void load();
  }, [load]);

  useRealtimePoll(
    async () => {
      if (view !== "audit") return;
      const res = await fetch("/api/admin/users", { cache: "no-store" });
      if (res.ok) {
        const usrJson = (await res.json()) as {
          users: AdminUserProfile[];
          auditLogs: AuditLogEntry[];
        };
        setUsers(usrJson.users || []);
        setAuditLogs(usrJson.auditLogs || []);
      }
    },
    12000,
    view === "audit",
  );

  const saveConfig = async (totpCode?: string) => {
    if (!config) return;
    setBusy(true);
    try {
      const res = await fetch("/api/admin/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...config, totpCode }),
      });
      const json = (await res.json()) as { config?: SystemConfigDoc; error?: string };
      if (!res.ok || !json.config) throw new Error(json.error || "Save failed");
      setConfig(json.config);
      setConfirmMaintOpen(false);
      pushToast("success", `Configuration saved (v${json.config.version})`);
      await load();
    } catch (err) {
      pushToast(
        "error",
        "Failed to save configuration",
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setBusy(false);
    }
  };

  const enrollTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!totpSetup) return;
    setBusy(true);
    try {
      const res = await fetch("/api/admin/auth/totp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "enable_enroll",
          code: enrollCode,
          pendingSecret: totpSetup.pendingSecret,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        backupCodes?: string[];
        error?: string;
      };
      if (!res.ok || !json.ok) throw new Error(json.error || "Enrollment failed");
      setBackupCodes(json.backupCodes ?? null);
      pushToast("success", "Two-factor authentication enabled");
      await load();
    } catch (err) {
      pushToast(
        "error",
        "2FA enrollment failed",
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setBusy(false);
    }
  };

  const createAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newAdmin),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Create admin failed");
      pushToast("success", `Created admin ${newAdmin.email}`);
      setNewAdmin({
        email: "",
        displayName: "",
        role: "readonly_admin",
        password: "",
      });
      await load();
    } catch (err) {
      pushToast(
        "error",
        "Admin account creation failed",
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setBusy(false);
    }
  };

  if (loading || !config) {
    return (
      <div className="h-72 animate-pulse rounded-xl bg-[var(--bg-elevated)]" />
    );
  }

  const auditCols: ColumnDef<AuditLogEntry>[] = [
    {
      key: "time",
      label: "UTC Timestamp",
      sortValue: (r) => r.timestamp,
      render: (r) => (
        <span className="font-mono text-[11px]">{r.timestamp}</span>
      ),
    },
    {
      key: "actor",
      label: "Administrator",
      sortValue: (r) => r.actor_email,
      render: (r) => (
        <div>
          <p className="font-medium text-[var(--text)]">{r.actor_email}</p>
          <p className="font-mono text-[10px] text-[var(--text-muted)]">
            {r.actor_role} · IP {r.ip_hash}
          </p>
        </div>
      ),
    },
    {
      key: "action",
      label: "Action & Resource",
      sortValue: (r) => r.action,
      render: (r) => (
        <div>
          <p className="font-mono text-xs text-[var(--text)]">{r.action}</p>
          <p className="font-mono text-[10px] text-[var(--text-muted)]">
            {r.resource}
          </p>
        </div>
      ),
    },
    {
      key: "summary",
      label: "Details",
      render: (r) => (
        <span className="text-xs text-[var(--text-secondary)]">
          {r.diff_summary}
        </span>
      ),
    },
    {
      key: "status",
      label: "Result",
      render: (r) => (
        <StatusBadge
          tone={
            r.status === "success"
              ? "green"
              : r.status === "denied"
                ? "red"
                : "amber"
          }
        >
          {r.status}
        </StatusBadge>
      ),
    },
  ];

  const filteredAudit = auditLogs.filter((l) =>
    auditSearch.trim()
      ? l.action.toLowerCase().includes(auditSearch.toLowerCase()) ||
        l.actor_email.toLowerCase().includes(auditSearch.toLowerCase()) ||
        l.resource.toLowerCase().includes(auditSearch.toLowerCase()) ||
        l.diff_summary.toLowerCase().includes(auditSearch.toLowerCase())
      : true,
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="SYSTEM & ACCESS CONTROL"
        title={
          view === "accounts"
            ? "Admin Accounts, RBAC & Two-Factor Auth"
            : view === "audit"
              ? "Immutable Administrative Audit Trail"
              : view === "settings"
                ? "Platform Integrations & Environment"
                : "Operational Configuration"
        }
        description="Versioned feature flags, maintenance switches, role-based access control (RBAC), TOTP two-factor enrollment, and immutable audit logging."
      />

      {view === "config" ? (
        <div className="space-y-6">
          <div className="panel space-y-4 p-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <label className="text-xs text-[var(--text-secondary)]">
                Directory Refresh Interval (minutes)
                <input
                  type="number"
                  value={config.directory_refresh_minutes}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      directory_refresh_minutes: Number(e.target.value),
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 font-mono text-xs text-[var(--text)]"
                />
              </label>
              <label className="text-xs text-[var(--text-secondary)]">
                Min Supported Android Version
                <input
                  value={config.min_supported_android_version}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      min_supported_android_version: e.target.value,
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 font-mono text-xs text-[var(--text)]"
                />
              </label>
              <label className="text-xs text-[var(--text-secondary)]">
                Min Supported Windows Version
                <input
                  value={config.min_supported_windows_version}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      min_supported_windows_version: e.target.value,
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 font-mono text-xs text-[var(--text)]"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 border-t border-[var(--border)] pt-4 sm:grid-cols-2">
              <label className="flex items-center gap-2 text-xs text-[var(--text)]">
                <input
                  type="checkbox"
                  checked={config.feature_flags.double_hop_available}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      feature_flags: {
                        ...config.feature_flags,
                        double_hop_available: e.target.checked,
                      },
                    })
                  }
                />
                Double-Hop Routing Enabled
              </label>
              <label className="flex items-center gap-2 text-xs text-[var(--text)]">
                <input
                  type="checkbox"
                  checked={config.feature_flags.byos_import_enabled}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      feature_flags: {
                        ...config.feature_flags,
                        byos_import_enabled: e.target.checked,
                      },
                    })
                  }
                />
                BYOS Encrypted Vault Import
              </label>
              <label className="flex items-center gap-2 text-xs text-[var(--red)]">
                <input
                  type="checkbox"
                  checked={config.maintenance_mode}
                  onChange={(e) =>
                    setConfig({ ...config, maintenance_mode: e.target.checked })
                  }
                />
                Emergency Maintenance Mode
              </label>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (config.maintenance_mode) setConfirmMaintOpen(true);
                else void saveConfig();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
            >
              <Save className="h-3.5 w-3.5" />
              Save Configuration (v{config.version})
            </button>
          </div>

          {configHistory.length > 0 ? (
            <div className="panel p-4">
              <h2 className="mb-2 text-sm font-semibold text-[var(--text)]">
                Configuration Version History
              </h2>
              <div className="divide-y divide-[var(--border)]">
                {configHistory.map((h) => (
                  <div
                    key={h.version}
                    className="flex items-center justify-between py-2 text-xs"
                  >
                    <span className="font-mono">
                      v{h.version} · {h.updated_by} · {h.updated_at}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await fetch("/api/admin/config", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ rollbackVersion: h.version }),
                        });
                        pushToast("success", `Restored config v${h.version}`);
                        await load();
                      }}
                      className="inline-flex items-center gap-1 rounded border border-[var(--border)] px-2 py-1 text-[11px] hover:bg-[var(--bg-hover)]"
                    >
                      <RotateCcw className="h-3 w-3" /> Rollback
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {view === "accounts" ? (
        <div className="space-y-6">
          {/* 2FA Enrollment Card */}
          <div className="panel p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[var(--accent)]" />
                <h2 className="text-sm font-semibold text-[var(--text)]">
                  Your Two-Factor Authentication (TOTP)
                </h2>
              </div>
              <StatusBadge
                tone={totpSetup?.twoFactorEnabled ? "green" : "amber"}
              >
                {totpSetup?.twoFactorEnabled ? "2FA Enabled" : "Not Enrolled"}
              </StatusBadge>
            </div>

            {totpSetup && !totpSetup.twoFactorEnabled ? (
              <form
                onSubmit={enrollTotp}
                className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={totpSetup.qrDataUrl}
                  width={140}
                  height={140}
                  alt="TOTP QR Code"
                  className="rounded-lg border border-[var(--border)] bg-white p-1"
                />
                <div className="flex-1 space-y-2 text-xs">
                  <p className="text-[var(--text-secondary)]">
                    Scan with Google Authenticator, 1Password, or Bitwarden, or
                    enter secret:{" "}
                    <code className="font-mono text-[var(--text)]">
                      {totpSetup.pendingSecret}
                    </code>
                  </p>
                  <div className="flex gap-2">
                    <input
                      required
                      value={enrollCode}
                      onChange={(e) => setEnrollCode(e.target.value)}
                      placeholder="Enter 6-digit code"
                      className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 font-mono text-xs text-[var(--text)]"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-white"
                    >
                      Verify &amp; Enable 2FA
                    </button>
                  </div>
                </div>
              </form>
            ) : null}

            {backupCodes ? (
              <div className="mt-3 rounded-lg border border-[var(--amber)]/30 bg-[var(--amber-soft)] p-3 text-xs">
                <p className="font-semibold text-[var(--amber)]">
                  Save your one-time recovery codes (shown once):
                </p>
                <p className="mt-1 font-mono text-[var(--text)]">
                  {backupCodes.join("  ·  ")}
                </p>
              </div>
            ) : null}
          </div>

          {/* Admin List + Provisioner */}
          <div className="panel p-4">
            <h2 className="mb-3 text-sm font-semibold text-[var(--text)]">
              Administrator Accounts &amp; RBAC
            </h2>
            <div className="mb-4 divide-y divide-[var(--border)]">
              {users.map((u) => (
                <div
                  key={u.uid}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-medium text-[var(--text)]">
                      {u.displayName}{" "}
                      <span className="font-mono text-[var(--text-muted)]">
                        ({u.email})
                      </span>
                    </p>
                    <p className="font-mono text-[10px] text-[var(--text-muted)]">
                      Last login: {u.lastLoginAt || "Never"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge tone="blue">{u.role}</StatusBadge>
                    <StatusBadge tone={u.twoFactorEnabled ? "green" : "amber"}>
                      {u.twoFactorEnabled ? "2FA" : "No 2FA"}
                    </StatusBadge>
                  </div>
                </div>
              ))}
            </div>

            <form
              onSubmit={createAdmin}
              className="grid grid-cols-1 gap-2 border-t border-[var(--border)] pt-3 sm:grid-cols-5"
            >
              <input
                required
                type="email"
                placeholder="Email"
                value={newAdmin.email}
                onChange={(e) =>
                  setNewAdmin({ ...newAdmin, email: e.target.value })
                }
                className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs"
              />
              <input
                required
                placeholder="Display Name"
                value={newAdmin.displayName}
                onChange={(e) =>
                  setNewAdmin({ ...newAdmin, displayName: e.target.value })
                }
                className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs"
              />
              <select
                value={newAdmin.role}
                onChange={(e) =>
                  setNewAdmin({
                    ...newAdmin,
                    role: e.target.value as AdminRole,
                  })
                }
                className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs"
              >
                <option value="readonly_admin">readonly_admin</option>
                <option value="infra_admin">infra_admin</option>
                <option value="security_admin">security_admin</option>
                <option value="release_manager">release_manager</option>
                <option value="super_admin">super_admin</option>
              </select>
              <input
                required
                type="password"
                minLength={12}
                placeholder="Temp Password (12+)"
                value={newAdmin.password}
                onChange={(e) =>
                  setNewAdmin({ ...newAdmin, password: e.target.value })
                }
                className="rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5 text-xs"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" /> Add Admin
              </button>
            </form>
          </div>
        </div>
      ) : null}

      {view === "audit" ? (
        <DataTable
          rows={filteredAudit}
          columns={auditCols}
          rowKey={(r) => r.id}
          searchValue={auditSearch}
          onSearchChange={setAuditSearch}
          searchPlaceholder="Filter action, actor email, resource..."
          emptyTitle="No audit events logged yet"
        />
      ) : null}

      {view === "settings" ? (
        <div className="panel space-y-3 p-4 text-xs">
          <div className="flex items-center gap-2 text-[var(--green)]">
            <ShieldCheck className="h-4 w-4" />
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Control Plane Architecture Status
            </h2>
          </div>
          <p className="text-[var(--text-secondary)]">
            Public Website Origin: <code className="font-mono">https://m2hvpn.m2hwebsolution.in</code>
          </p>
          <p className="text-[var(--text-secondary)]">
            Admin Origin: <code className="font-mono">https://admin.m2hvpn.m2hwebsolution.in</code>
          </p>
          <p className="text-[var(--text-secondary)]">
            Firebase Database: <code className="font-mono">projects/m2h-vpndns-admin/databases/m2h-admin-db (asia-south1)</code>
          </p>
        </div>
      ) : null}

      <ConfirmActionModal
        open={confirmMaintOpen}
        title="Enable Emergency Maintenance Mode?"
        description="Flags the operational system configuration into maintenance state."
        confirmLabel="Enable Maintenance"
        requireTwoFactorCode
        danger
        busy={busy}
        onClose={() => setConfirmMaintOpen(false)}
        onConfirm={(totp) => void saveConfig(totp)}
      />
    </div>
  );
}
