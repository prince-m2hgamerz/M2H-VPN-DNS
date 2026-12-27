"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  FileSignature,
  History,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
} from "lucide-react";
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
import type {
  ManifestVersionRecord,
  MirrorProbeResult,
  RedactedManifest,
} from "@/lib/types";

interface ManifestResponse {
  live: {
    origin: string;
    key_id: string;
    public_key_hex: string;
    sha256: string | null;
    signature_valid: boolean;
    validation: { valid: boolean; errors: string[] };
    manifest: RedactedManifest | null;
  };
  draftSummary: {
    enabledServersCount: number;
    duplicateIds: string[];
    signingKeyConfigured: boolean;
    githubPublishConfigured: boolean;
  };
  mirrors: MirrorProbeResult[];
  history: ManifestVersionRecord[];
}

export function DirectoryModule({
  view = "manifest",
}: {
  view?: "manifest" | "history" | "verification";
}) {
  const { pushToast } = useToast();
  const [data, setData] = useState<ManifestResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [signModalOpen, setSignModalOpen] = useState(false);
  const [rollbackId, setRollbackId] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await fetch("/api/admin/manifest", { cache: "no-store" });
        const json = (await res.json()) as ManifestResponse & { error?: string };
        if (!res.ok) throw new Error(json.error || "Failed to load manifest");
        setData(json);
      } catch (err) {
        if (!silent) {
          pushToast(
            "error",
            "Directory fetch error",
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

  useRealtimePoll(() => load(true), 15000, !signModalOpen && !rollbackId);

  const executeSignPublish = async (totpCode?: string) => {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/manifest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "sign_publish",
          ttlDays: 365,
          notes: notes || "Signed via M.2.H Admin Console",
          totpCode,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        publish?: { committed?: boolean; commitSha?: string; note?: string };
        error?: string;
      };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || "Signing failed");
      }
      pushToast(
        "success",
        "Manifest signed & verified",
        json.publish?.committed
          ? `Committed atomically (${json.publish.commitSha?.slice(0, 8)})`
          : json.publish?.note || "Saved to immutable history",
      );
      setSignModalOpen(false);
      await load();
    } catch (err) {
      pushToast(
        "error",
        "Manifest sign/publish failed",
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setBusy(false);
    }
  };

  const executeRollback = async (versionId: string, totpCode?: string) => {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/manifest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "rollback",
          rollbackVersionId: versionId,
          totpCode,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error || "Rollback failed");
      pushToast("success", `Rolled back manifest to ${versionId}`);
      setRollbackId(null);
      await load();
    } catch (err) {
      pushToast(
        "error",
        "Rollback rejected",
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setBusy(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="h-80 animate-pulse rounded-xl bg-[var(--bg-elevated)]" />
    );
  }

  const historyColumns: ColumnDef<ManifestVersionRecord>[] = [
    {
      key: "id",
      label: "Version ID",
      sortValue: (r) => r.generated_at,
      render: (r) => (
        <div>
          <p className="font-mono font-semibold text-[var(--text)]">{r.id}</p>
          <p className="font-mono text-[10px] text-[var(--text-muted)]">
            {r.manifest_sha256.slice(0, 16)}...
          </p>
        </div>
      ),
    },
    {
      key: "counts",
      label: "Coverage",
      render: (r) => (
        <span className="font-mono">
          {r.total_locations} loc · {r.total_nodes} nodes
        </span>
      ),
    },
    {
      key: "sig",
      label: "Signature",
      render: (r) => (
        <StatusBadge tone={r.signature_valid ? "green" : "red"}>
          {r.signature_valid ? "Valid Ed25519" : "Invalid"}
        </StatusBadge>
      ),
    },
    {
      key: "status",
      label: "Status",
      render: (r) => (
        <StatusBadge tone={r.status === "active" ? "blue" : "neutral"}>
          {r.status}
        </StatusBadge>
      ),
    },
    {
      key: "published",
      label: "Published By",
      sortValue: (r) => r.published_at,
      render: (r) => (
        <div className="text-xs">
          <p className="text-[var(--text)]">{r.published_by}</p>
          <p className="font-mono text-[10px] text-[var(--text-muted)]">
            {r.published_at.slice(0, 19).replace("T", " ")}
          </p>
        </div>
      ),
    },
    {
      key: "action",
      label: "Rollback",
      render: (r) => (
        <button
          type="button"
          onClick={() => setRollbackId(r.id)}
          className="inline-flex items-center gap-1 rounded border border-[var(--border)] px-2 py-1 text-[11px] text-[var(--text)] hover:bg-[var(--bg-hover)]"
        >
          <RotateCcw className="h-3 w-3" />
          Restore
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="SIGNED SERVER DIRECTORY"
        title={
          view === "history"
            ? "Directory Publication History & Rollback"
            : view === "verification"
              ? "Cryptographic Mirror Verification"
              : "Signed Manifest Management"
        }
        description="Ed25519 detached signatures over canonical manifest bytes. Private signing seeds remain strictly server-side and never leave isolated server environments."
        actions={
          <>
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-xs text-[var(--text)] hover:bg-[var(--bg-hover)]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Verify Mirrors
            </button>
            <button
              type="button"
              onClick={() => setSignModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-90"
            >
              <FileSignature className="h-3.5 w-3.5" />
              Sign &amp; Publish New Manifest
            </button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Live Signature Check"
          value={data.live.signature_valid ? "VERIFIED" : "INVALID"}
          sub={`Key ID ${data.live.key_id}`}
          tone={data.live.signature_valid ? "green" : "red"}
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <MetricCard
          label="Published Coverage"
          value={
            data.live.manifest
              ? `${data.live.manifest.total_locations} / ${data.live.manifest.total_nodes}`
              : "N/A"
          }
          sub="Locations / Verified nodes"
          tone="blue"
        />
        <MetricCard
          label="Draft Duplicate IDs"
          value={data.draftSummary.duplicateIds.length}
          sub={`${data.draftSummary.enabledServersCount} enabled nodes queued`}
          tone={data.draftSummary.duplicateIds.length === 0 ? "green" : "red"}
          icon={<ShieldAlert className="h-4 w-4" />}
        />
        <MetricCard
          label="Isolated Signing Key"
          value={data.draftSummary.signingKeyConfigured ? "Configured" : "Offline"}
          sub={
            data.draftSummary.githubPublishConfigured
              ? "Atomic GitHub sync enabled"
              : "Set M2H_MANIFEST_SIGNING_KEY_HEX"
          }
          tone={data.draftSummary.signingKeyConfigured ? "green" : "amber"}
          icon={<History className="h-4 w-4" />}
        />
      </div>

      {/* Live Mirror Status Cards */}
      <div className="panel p-4">
        <h2 className="mb-3 text-sm font-semibold text-[var(--text)]">
          Same-Origin Mirror Parity ({data.live.origin})
        </h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {data.mirrors.map((m) => (
            <div
              key={m.url}
              className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-[var(--text)]">
                  {m.url}
                </span>
                <StatusBadge
                  tone={
                    m.signature_valid && m.key_id_match && !m.stale
                      ? "green"
                      : "red"
                  }
                >
                  {m.signature_valid ? "Verified" : "Failed"}
                </StatusBadge>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1 font-mono text-[11px] text-[var(--text-muted)]">
                <span>HTTP: {m.http_status ?? "ERR"}</span>
                <span>SIG: {m.sig_http_status ?? "ERR"}</span>
                <span>Key ID match: {String(m.key_id_match)}</span>
                <span>Stale: {String(m.stale)}</span>
              </div>
              <p className="mt-1.5 truncate font-mono text-[10px] text-[var(--text-secondary)]">
                SHA-256: {m.sha256 || "unavailable"}
              </p>
            </div>
          ))}
        </div>
      </div>

      {view === "history" || view === "verification" ? (
        <DataTable
          rows={data.history}
          columns={historyColumns}
          rowKey={(r) => r.id}
          emptyTitle="No signed manifest history yet"
        />
      ) : null}

      {view === "manifest" && data.live.manifest ? (
        <div className="panel p-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--text)]">
              Live Published Manifest (Credentials Redacted)
            </h2>
            <span className="font-mono text-xs text-[var(--text-muted)]">
              SHA-256: {data.live.sha256?.slice(0, 24)}...
            </span>
          </div>
          <pre className="max-h-[420px] overflow-auto rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-[11px] text-[var(--text-secondary)]">
            {JSON.stringify(data.live.manifest, null, 2)}
          </pre>
        </div>
      ) : null}

      {signModalOpen ? (
        <div className="panel space-y-3 border-[var(--accent)]/40 p-4">
          <label className="block text-xs text-[var(--text-secondary)]">
            Release Note / Audit Comment
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Added EU Frankfurt VLESS Reality nodes"
              className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 text-xs text-[var(--text)]"
            />
          </label>
        </div>
      ) : null}

      <ConfirmActionModal
        open={signModalOpen}
        title="Authorize Directory Signing & Production Publish"
        description={`This compiles all ${data.draftSummary.enabledServersCount} enabled servers, validates schema and unique IDs, signs with isolated Ed25519 key ${data.live.key_id}, and updates production mirrors atomically.`}
        confirmLabel="Sign & Publish Now"
        requireTwoFactorCode
        busy={busy}
        onClose={() => setSignModalOpen(false)}
        onConfirm={(totp) => void executeSignPublish(totp)}
      />

      <ConfirmActionModal
        open={Boolean(rollbackId)}
        title={`Rollback Production Manifest to ${rollbackId}?`}
        description="Restores the previously signed manifest bytes and signature atomically across production mirrors."
        confirmLabel="Confirm Rollback"
        requireTwoFactorCode
        danger
        busy={busy}
        onClose={() => setRollbackId(null)}
        onConfirm={(totp) => {
          if (rollbackId) void executeRollback(rollbackId, totp);
        }}
      />
    </div>
  );
}
