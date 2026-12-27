"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, KeyRound, Play, ShieldAlert } from "lucide-react";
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
import type { MirrorProbeResult, SecurityEventEntry } from "@/lib/types";

interface SecurityResponse {
  trustRoots: {
    officialOrigin: string;
    manifestKeyId: string;
    manifestPublicKeyHex: string;
    versionPublicKeyHex: string;
    androidCertSha256: string;
    socialsSealHex: string;
    manifestSigningKeyPresent: boolean;
    versionSigningKeyPresent: boolean;
  };
  manifestMirrors: MirrorProbeResult[];
  versionMirrors: Array<{
    url: string;
    http_status: number | null;
    signature_valid: boolean;
    latest_version: string | null;
  }>;
  events: SecurityEventEntry[];
  sessions: Array<{
    sessionId: string;
    email: string;
    role: string;
    twoFactorEnabled: boolean;
    revoked: boolean;
    userAgent: string;
    createdAt: string;
  }>;
}

export function SecurityModule({
  view = "center",
}: {
  view?: "center" | "integrity" | "events";
}) {
  const { pushToast } = useToast();
  const [data, setData] = useState<SecurityResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [probing, setProbing] = useState(false);
  const [revokeSessionId, setRevokeSessionId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await fetch("/api/admin/security", { cache: "no-store" });
        const json = (await res.json()) as SecurityResponse & { error?: string };
        if (!res.ok) throw new Error(json.error || "Failed to load security data");
        setData(json);
      } catch (err) {
        if (!silent) {
          pushToast(
            "error",
            "Security center load failed",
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

  useRealtimePoll(() => load(true), 12000, !revokeSessionId);

  const runLiveIntegrityCheck = async () => {
    setProbing(true);
    try {
      const res = await fetch("/api/admin/security", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "run_integrity_check" }),
      });
      const json = (await res.json()) as {
        manifestMirrors?: MirrorProbeResult[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Probe failed");
      const allOk = json.manifestMirrors?.every((m) => m.signature_valid);
      pushToast(
        allOk ? "success" : "error",
        allOk
          ? "All cryptographic mirror checks verified"
          : "One or more mirrors failed Ed25519 verification",
      );
      await load();
    } catch (err) {
      pushToast(
        "error",
        "Integrity check failed",
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setProbing(false);
    }
  };

  const resolveEvent = async (id: string) => {
    await fetch("/api/admin/security", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "resolve_event", targetId: id }),
    });
    pushToast("success", "Security event marked resolved");
    await load();
  };

  const revokeSession = async (id: string, totpCode?: string) => {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/security", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "revoke_session",
          targetId: id,
          totpCode,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Revoke failed");
      pushToast("success", `Session ${id} revoked`);
      setRevokeSessionId(null);
      await load();
    } catch (err) {
      pushToast(
        "error",
        "Failed to revoke session",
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

  const eventCols: ColumnDef<SecurityEventEntry>[] = [
    {
      key: "severity",
      label: "Severity",
      sortValue: (r) => r.severity,
      render: (r) => (
        <StatusBadge
          tone={
            r.severity === "critical"
              ? "red"
              : r.severity === "warning"
                ? "amber"
                : "blue"
          }
        >
          {r.severity}
        </StatusBadge>
      ),
    },
    {
      key: "title",
      label: "Security Event",
      render: (r) => (
        <div>
          <p className="font-medium text-[var(--text)]">{r.title}</p>
          <p className="text-[11px] text-[var(--text-muted)]">{r.detail}</p>
        </div>
      ),
    },
    {
      key: "time",
      label: "Timestamp",
      sortValue: (r) => r.created_at,
      render: (r) => (
        <span className="font-mono text-[11px]">{r.created_at}</span>
      ),
    },
    {
      key: "state",
      label: "Action",
      render: (r) =>
        r.resolved ? (
          <StatusBadge tone="neutral">Resolved</StatusBadge>
        ) : (
          <button
            type="button"
            onClick={() => void resolveEvent(r.id)}
            className="rounded border border-[var(--border)] px-2 py-1 text-[11px] text-[var(--text)] hover:bg-[var(--bg-hover)]"
          >
            Resolve
          </button>
        ),
    },
  ];

  const manifestOk = data.manifestMirrors.every((m) => m.signature_valid);
  const versionOk = data.versionMirrors.every((m) => m.signature_valid);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="CRYPTOGRAPHY & SECURITY MONITORING"
        title={
          view === "integrity"
            ? "Cryptographic Integrity Verification"
            : view === "events"
              ? "Security Alerts & Event Timeline"
              : "Security Center"
        }
        description="Real-time verification of embedded M.2.H Ed25519 trust roots, Android signing certificate pins, and administrative sessions."
        actions={
          <button
            type="button"
            disabled={probing}
            onClick={() => void runLiveIntegrityCheck()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {probing ? "Verifying..." : "Run Live Verification"}
          </button>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Manifest Signature Check"
          value={manifestOk ? "VERIFIED" : "FAILED"}
          sub={`Key ID ${data.trustRoots.manifestKeyId}`}
          tone={manifestOk ? "green" : "red"}
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <MetricCard
          label="Release Feed Signature"
          value={versionOk ? "VERIFIED" : "FAILED"}
          sub="Ed25519 over version.json"
          tone={versionOk ? "green" : "red"}
          icon={<KeyRound className="h-4 w-4" />}
        />
        <MetricCard
          label="Android Cert Pin"
          value="PINNED"
          sub={`SHA-256 ${data.trustRoots.androidCertSha256.slice(0, 14)}...`}
          tone="blue"
        />
        <MetricCard
          label="Unresolved Alerts"
          value={data.events.filter((e) => !e.resolved).length}
          sub="Failed auth, invalid sigs, revocations"
          tone={
            data.events.some((e) => !e.resolved && e.severity === "critical")
              ? "red"
              : "green"
          }
          icon={<ShieldAlert className="h-4 w-4" />}
        />
      </div>

      {/* Trust Roots Table */}
      <div className="panel p-4">
        <h2 className="mb-3 text-sm font-semibold text-[var(--text)]">
          Embedded Public Trust Roots (Read-only)
        </h2>
        <div className="grid grid-cols-1 gap-2.5 text-xs md:grid-cols-2">
          <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
            <p className="text-[var(--text-muted)]">Manifest Ed25519 Public Key</p>
            <p className="mt-1 break-all font-mono text-[11px] text-[var(--text)]">
              {data.trustRoots.manifestPublicKeyHex}
            </p>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
            <p className="text-[var(--text-muted)]">Version Feed Ed25519 Public Key</p>
            <p className="mt-1 break-all font-mono text-[11px] text-[var(--text)]">
              {data.trustRoots.versionPublicKeyHex}
            </p>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
            <p className="text-[var(--text-muted)]">Android Release Certificate SHA-256</p>
            <p className="mt-1 break-all font-mono text-[11px] text-[var(--text)]">
              {data.trustRoots.androidCertSha256}
            </p>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3">
            <p className="text-[var(--text-muted)]">Social Links Integrity Seal SHA-256</p>
            <p className="mt-1 break-all font-mono text-[11px] text-[var(--text)]">
              {data.trustRoots.socialsSealHex}
            </p>
          </div>
        </div>
      </div>

      {/* Security Events Table */}
      <DataTable
        rows={data.events}
        columns={eventCols}
        rowKey={(r) => r.id}
        emptyTitle="No security alerts recorded"
      />

      {/* Admin Sessions */}
      {view === "center" ? (
        <div className="panel p-4">
          <h2 className="mb-3 text-sm font-semibold text-[var(--text)]">
            Administrative Session History
          </h2>
          <div className="divide-y divide-[var(--border)]">
            {data.sessions.slice(0, 12).map((s) => (
              <div
                key={s.sessionId}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-medium text-[var(--text)]">
                    {s.email}{" "}
                    <span className="font-mono text-[10px] text-[var(--accent)]">
                      ({s.role})
                    </span>
                  </p>
                  <p className="truncate font-mono text-[11px] text-[var(--text-muted)]">
                    {s.sessionId} · {s.createdAt}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge tone={s.revoked ? "red" : "green"}>
                    {s.revoked ? "Revoked" : "Active"}
                  </StatusBadge>
                  {!s.revoked ? (
                    <button
                      type="button"
                      onClick={() => setRevokeSessionId(s.sessionId)}
                      className="rounded border border-[var(--border)] px-2 py-1 text-[11px] text-[var(--red)] hover:bg-[var(--red-soft)]"
                    >
                      Revoke
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <ConfirmActionModal
        open={Boolean(revokeSessionId)}
        title="Revoke Administrator Session?"
        description={`Immediately invalidates session ${revokeSessionId}.`}
        confirmLabel="Revoke Session"
        requireTwoFactorCode
        danger
        busy={busy}
        onClose={() => setRevokeSessionId(null)}
        onConfirm={(totp) => {
          if (revokeSessionId) void revokeSession(revokeSessionId, totp);
        }}
      />
    </div>
  );
}
