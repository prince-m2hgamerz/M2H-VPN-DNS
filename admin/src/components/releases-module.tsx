"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  HardDriveDownload,
  Plus,
  RefreshCw,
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
import type { ReleaseRecord } from "@/lib/types";

interface ReleasesResponse {
  releases: ReleaseRecord[];
  liveFeed: {
    feed: {
      latest_version: string;
      latest_build: number;
      release_utc: string;
      deadline_utc: string;
      android_download_url: string;
      notes_en: string;
    } | null;
    signature_b64: string | null;
    signature_valid: boolean;
    public_key_hex: string;
  };
  mirrors: Array<{
    url: string;
    http_status: number | null;
    sig_http_status: number | null;
    latest_version: string | null;
    latest_build: number | null;
    signature_valid: boolean;
    date_header: string | null;
    sha256: string | null;
    error: string | null;
  }>;
  signingKeyConfigured: boolean;
}

export function ReleasesModule({
  view = "android",
}: {
  view?: "android" | "windows" | "feed";
}) {
  const { pushToast } = useToast();
  const [data, setData] = useState<ReleasesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState({
    platform: view === "windows" ? "windows" : "android",
    version: "1.1.6",
    version_code: 8,
    arch: view === "windows" ? "x86_64" : "arm64-v8a",
    download_url: "",
    file_size_bytes: 0,
    sha256: "",
    min_supported_version: "1.1.3",
    compatibility:
      view === "windows"
        ? "Windows 10/11 (x64 · WFP kill switch)"
        : "Android 7.0+ (minSdk 24 · targetSdk 36)",
    notes_en: "",
    deadline_utc: "2027-12-31T23:59:59Z",
  });

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await fetch("/api/admin/releases", { cache: "no-store" });
        const json = (await res.json()) as ReleasesResponse & { error?: string };
        if (!res.ok) throw new Error(json.error || "Failed to load releases");
        setData(json);
        if (!silent && json.liveFeed?.feed && view !== "windows") {
          const live = json.liveFeed.feed;
          setForm((prev) => ({
            ...prev,
            version: live.latest_version || prev.version,
            version_code: live.latest_build || prev.version_code,
            download_url: live.android_download_url || prev.download_url,
            notes_en: live.notes_en || prev.notes_en,
            deadline_utc: live.deadline_utc || prev.deadline_utc,
          }));
        }
      } catch (err) {
        if (!silent) {
          pushToast(
            "error",
            "Failed to load releases",
            err instanceof Error ? err.message : undefined,
          );
        }
      } finally {
        setLoading(false);
      }
    },
    [pushToast, view],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useRealtimePoll(() => load(true), 15000, !modalOpen && !confirmPublish);

  const submitRelease = async (
    action: "save_draft" | "publish_feed",
    totpCode?: string,
  ) => {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/releases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, action, totpCode }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        publish?: { committed?: boolean; commitSha?: string };
        error?: string;
      };
      if (!res.ok || !json.ok) throw new Error(json.error || "Release failed");
      pushToast(
        "success",
        action === "publish_feed"
          ? `Signed & published v${form.version}`
          : `Saved draft v${form.version}`,
      );
      setModalOpen(false);
      setConfirmPublish(false);
      await load();
    } catch (err) {
      pushToast(
        "error",
        "Release operation failed",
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

  const rows =
    view === "feed"
      ? data.releases
      : data.releases.filter((r) => r.platform === view);

  const columns: ColumnDef<ReleaseRecord>[] = [
    {
      key: "version",
      label: "Release",
      sortValue: (r) => r.version_code,
      render: (r) => (
        <div>
          <p className="font-mono font-semibold text-[var(--text)]">
            v{r.version} (build {r.version_code})
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">
            {r.platform} · {r.arch} · Min supported v{r.min_supported_version}
          </p>
        </div>
      ),
    },
    {
      key: "sha",
      label: "Artifact SHA-256",
      render: (r) => (
        <span className="font-mono text-[11px] text-[var(--text-secondary)]">
          {r.sha256 ? `${r.sha256.slice(0, 18)}...` : "N/A"}
        </span>
      ),
    },
    {
      key: "status",
      label: "Status",
      render: (r) => (
        <StatusBadge
          tone={
            r.status === "published"
              ? "green"
              : r.status === "draft"
                ? "amber"
                : "neutral"
          }
        >
          {r.status}
        </StatusBadge>
      ),
    },
    {
      key: "date",
      label: "Released (UTC)",
      sortValue: (r) => r.release_utc,
      render: (r) => (
        <span className="font-mono text-xs">{r.release_utc}</span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="APPLICATION & FEED PUBLISHING"
        title={
          view === "windows"
            ? "Windows Releases"
            : view === "feed"
              ? "Signed Release Feed (/version.json + /version.sig)"
              : "Android Releases"
        }
        description="Manage signed release artifacts, checksums, and Ed25519 release feed verification. Notice: the Flutter client intentionally has no background auto-updater."
        actions={
          <>
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-xs text-[var(--text)] hover:bg-[var(--bg-hover)]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Re-verify Feed
            </button>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5" />
              New Release Entry
            </button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Live Feed Version"
          value={
            data.liveFeed.feed
              ? `v${data.liveFeed.feed.latest_version}`
              : "N/A"
          }
          sub={
            data.liveFeed.feed
              ? `Build ${data.liveFeed.feed.latest_build} · ${data.liveFeed.feed.release_utc}`
              : "Origin feed unavailable"
          }
          tone="blue"
          icon={<HardDriveDownload className="h-4 w-4" />}
        />
        <MetricCard
          label="Feed Ed25519 Signature"
          value={data.liveFeed.signature_valid ? "VERIFIED" : "INVALID"}
          sub={`Pub: ${data.liveFeed.public_key_hex.slice(0, 14)}...`}
          tone={data.liveFeed.signature_valid ? "green" : "red"}
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <MetricCard
          label="Signing Key"
          value={data.signingKeyConfigured ? "Ready" : "Offline"}
          sub="M2H_VERSION_SIGNING_KEY_HEX"
          tone={data.signingKeyConfigured ? "green" : "amber"}
        />
        <MetricCard
          label="Feed Mirrors Healthy"
          value={`${data.mirrors.filter((m) => m.signature_valid).length} / ${data.mirrors.length}`}
          sub="/version.json, /m2h/, /data/, /updates/"
          tone={
            data.mirrors.every((m) => m.signature_valid) ? "green" : "amber"
          }
        />
      </div>

      {/* Live Feed Mirror Strip */}
      <div className="panel p-4">
        <h2 className="mb-3 text-sm font-semibold text-[var(--text)]">
          Same-Origin Release Feed Mirrors
        </h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {data.mirrors.map((m) => (
            <div
              key={m.url}
              className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-[var(--text)]">{m.url}</span>
                <StatusBadge tone={m.signature_valid ? "green" : "red"}>
                  {m.signature_valid ? "Valid" : "Failed"}
                </StatusBadge>
              </div>
              <p className="mt-1.5 font-mono text-[11px] text-[var(--text-muted)]">
                HTTP {m.http_status ?? "ERR"} · v{m.latest_version ?? "?"} (build{" "}
                {m.latest_build ?? "?"}) · SHA {m.sha256?.slice(0, 12) ?? "N/A"}
              </p>
            </div>
          ))}
        </div>
      </div>

      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(r) => r.id}
        emptyTitle="No releases recorded for this platform yet"
        emptySubtitle="Windows and macOS builds are currently built from source; create a draft or published record when an installer artifact is ready."
      />

      {modalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <div className="panel max-h-[90vh] w-full max-w-xl overflow-y-auto p-5 shadow-2xl">
            <h2 className="text-base font-semibold text-[var(--text)]">
              Create / Sign Application Release
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-xs text-[var(--text-secondary)]">
                Platform
                <select
                  value={form.platform}
                  onChange={(e) => setForm({ ...form, platform: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 text-xs text-[var(--text)]"
                >
                  <option value="android">android</option>
                  <option value="windows">windows</option>
                  <option value="macos">macos</option>
                </select>
              </label>
              <label className="text-xs text-[var(--text-secondary)]">
                Version (SemVer)
                <input
                  value={form.version}
                  onChange={(e) => setForm({ ...form, version: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 font-mono text-xs text-[var(--text)]"
                />
              </label>
              <label className="text-xs text-[var(--text-secondary)]">
                Build / Version Code
                <input
                  type="number"
                  value={form.version_code}
                  onChange={(e) =>
                    setForm({ ...form, version_code: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 font-mono text-xs text-[var(--text)]"
                />
              </label>
              <label className="text-xs text-[var(--text-secondary)]">
                Artifact Size (bytes)
                <input
                  type="number"
                  value={form.file_size_bytes}
                  onChange={(e) =>
                    setForm({ ...form, file_size_bytes: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 font-mono text-xs text-[var(--text)]"
                />
              </label>
              <label className="sm:col-span-2 text-xs text-[var(--text-secondary)]">
                Download URL
                <input
                  value={form.download_url}
                  onChange={(e) =>
                    setForm({ ...form, download_url: e.target.value })
                  }
                  placeholder="https://github.com/prince-m2hgamerz/M2H-VPN-DNS/releases/download/..."
                  className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 font-mono text-xs text-[var(--text)]"
                />
              </label>
              <label className="sm:col-span-2 text-xs text-[var(--text-secondary)]">
                SHA-256 Checksum (64 hex chars)
                <input
                  value={form.sha256}
                  onChange={(e) => setForm({ ...form, sha256: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-1.5 font-mono text-xs text-[var(--text)]"
                />
              </label>
              <label className="sm:col-span-2 text-xs text-[var(--text-secondary)]">
                Release Notes (English)
                <textarea
                  rows={3}
                  value={form.notes_en}
                  onChange={(e) => setForm({ ...form, notes_en: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] p-2.5 text-xs text-[var(--text)]"
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg border border-[var(--border-strong)] px-3 py-2 text-xs text-[var(--text-secondary)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void submitRelease("save_draft")}
                className="rounded-lg border border-[var(--border-strong)] px-3.5 py-2 text-xs font-medium text-[var(--text)] hover:bg-[var(--bg-hover)]"
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmPublish(true)}
                className="rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90"
              >
                Sign &amp; Publish Feed
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmActionModal
        open={confirmPublish}
        title={`Sign & Publish Release Feed v${form.version}?`}
        description="Generates canonical LF version.json, signs with isolated M2H_VERSION_SIGNING_KEY_HEX, and updates production version feed mirrors atomically."
        confirmLabel="Sign & Publish Feed"
        requireTwoFactorCode
        busy={busy}
        onClose={() => setConfirmPublish(false)}
        onConfirm={(totp) => void submitRelease("publish_feed", totp)}
      />
    </div>
  );
}
