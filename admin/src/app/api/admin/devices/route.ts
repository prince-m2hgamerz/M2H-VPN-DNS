import { NextResponse } from "next/server";
import { z } from "zod";
import { recordAuditLog, requireAdminApi } from "@/lib/auth-server";
import { getAdminDb } from "@/lib/firebase-admin";
import { bumpClientPolicyRevision } from "@/lib/policy-sync";

const DeviceActionSchema = z.object({
  action: z.enum([
    "revoke_device",
    "unrevoke_device",
    "complete_deletion",
    "save_privacy_policy",
  ]),
  deviceId: z.string().optional(),
  deletionId: z.string().optional(),
  retentionDays: z.number().int().min(1).max(365).optional(),
  policyVersion: z.string().min(2).max(40).optional(),
});

export async function GET(req: Request) {
  const auth = await requireAdminApi(req, "devices:read");
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const db = getAdminDb();
  const [devicesSnap, sessionsSnap, consentSnap, deletionSnap, privacyDoc] =
    await Promise.all([
      db.collection("devices").orderBy("last_seen_at", "desc").limit(200).get(),
      db
        .collection("vpn_sessions")
        .orderBy("started_at", "desc")
        .limit(150)
        .get(),
      db
        .collection("consent_records")
        .orderBy("consented_at", "desc")
        .limit(100)
        .get(),
      db
        .collection("deletion_requests")
        .orderBy("requested_at", "desc")
        .limit(100)
        .get(),
      db.collection("system_config").doc("privacy_policy").get(),
    ]);

  const nowMs = Date.now();
  const staleCutoffMs = 3 * 60 * 1000;

  const rawDevices = devicesSnap.docs.map((d) => d.data() as Record<string, unknown>);
  const rawSessions = sessionsSnap.docs.map((d) => d.data() as Record<string, unknown>);

  // Reconcile stale active connections (>3 min without heartbeat) cleanly
  const devices = rawDevices.map((d) => {
    const lastSeen = Date.parse(String(d.last_seen_at ?? ""));
    const isStale = Number.isFinite(lastSeen) && nowMs - lastSeen > staleCutoffMs;
    if (d.vpn_status === "connected" && isStale) {
      return { ...d, vpn_status: "disconnected" };
    }
    return d;
  });

  const sessions = rawSessions.map((s) => {
    const refTime = Date.parse(String(s.last_seen_at ?? s.started_at ?? ""));
    const isStale = Number.isFinite(refTime) && nowMs - refTime > staleCutoffMs;
    if (s.status === "active" && isStale) {
      return {
        ...s,
        status: "closed",
        disconnect_reason: s.disconnect_reason || "Heartbeat timed out",
        ended_at: s.ended_at || new Date(refTime + staleCutoffMs).toISOString(),
      };
    }
    return s;
  });

  const byPlatform: Record<string, number> = {};
  const byAppVersion: Record<string, number> = {};
  const byProtocol: Record<string, number> = {};
  let totalTxBytes = 0;
  let totalRxBytes = 0;

  for (const dev of devices) {
    const p = String(dev.platform || "unknown");
    byPlatform[p] = (byPlatform[p] ?? 0) + 1;
    const v = String(dev.app_version || "unknown");
    byAppVersion[v] = (byAppVersion[v] ?? 0) + 1;
    if (dev.protocol) {
      const proto = String(dev.protocol);
      byProtocol[proto] = (byProtocol[proto] ?? 0) + 1;
    }
    totalTxBytes += Number(dev.tx_bytes ?? 0);
    totalRxBytes += Number(dev.rx_bytes ?? 0);
  }

  return NextResponse.json({
    devices,
    sessions,
    stats: {
      totalDevices: devices.length,
      connectedDevices: devices.filter((d) => d.vpn_status === "connected").length,
      activeSessions: sessions.filter((s) => s.status === "active").length,
      totalTxBytes,
      totalRxBytes,
      byPlatform: Object.entries(byPlatform).map(([name, count]) => ({ name, count })),
      byAppVersion: Object.entries(byAppVersion).map(([version, count]) => ({
        version,
        count,
      })),
      byProtocol: Object.entries(byProtocol).map(([protocol, count]) => ({
        protocol,
        count,
      })),
    },
    consents: consentSnap.docs.map((d) => d.data()),
    deletions: deletionSnap.docs.map((d) => d.data()),
    privacySettings: privacyDoc.exists
      ? privacyDoc.data()
      : {
          policy_version: "2026-12-27",
          retention_days: 14,
          analytics_opt_in_required: true,
          dns_url_strip_enforced: true,
        },
  });
}

export async function POST(req: Request) {
  const raw = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const perm =
    raw.action === "revoke_device" || raw.action === "unrevoke_device"
      ? "devices:revoke"
      : "privacy:write";
  const auth = await requireAdminApi(req, perm);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = DeviceActionSchema.parse(raw);
    const db = getAdminDb();

    if (
      (body.action === "revoke_device" || body.action === "unrevoke_device") &&
      body.deviceId
    ) {
      const revoked = body.action === "revoke_device";
      await db
        .collection("devices")
        .doc(body.deviceId)
        .set(
          { revoked, updated_at: new Date().toISOString() },
          { merge: true },
        );
      await bumpClientPolicyRevision({ area: "config" });
      await recordAuditLog({
        actorUid: auth.session.uid,
        actorEmail: auth.session.email,
        actorRole: auth.session.role,
        action: `devices:${body.action}`,
        resource: `devices/${body.deviceId}`,
        status: "success",
        diffSummary: `${revoked ? "Revoked" : "Restored"} device ${body.deviceId}`,
        ip: auth.ip,
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "complete_deletion" && body.deletionId) {
      const delRef = db.collection("deletion_requests").doc(body.deletionId);
      const delSnap = await delRef.get();
      if (!delSnap.exists) {
        return NextResponse.json({ error: "Request not found" }, { status: 404 });
      }
      const reqData = delSnap.data() as { target_id?: string };
      if (reqData.target_id) {
        await db.collection("devices").doc(reqData.target_id).delete();
        const sessSnap = await db
          .collection("vpn_sessions")
          .where("device_id", "==", reqData.target_id)
          .get();
        const batch = db.batch();
        sessSnap.docs.forEach((doc) => batch.delete(doc.ref));
        await batch.commit();
      }
      await delRef.update({
        status: "completed",
        completed_at: new Date().toISOString(),
        completed_by: auth.session.email,
      });
      await recordAuditLog({
        actorUid: auth.session.uid,
        actorEmail: auth.session.email,
        actorRole: auth.session.role,
        action: "privacy:complete_deletion",
        resource: `deletion_requests/${body.deletionId}`,
        status: "success",
        diffSummary: `Purged consented device records for deletion request ${body.deletionId}`,
        ip: auth.ip,
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "save_privacy_policy") {
      const payload = {
        policy_version: body.policyVersion || "2026-12-26",
        retention_days: body.retentionDays ?? 14,
        analytics_opt_in_required: true,
        dns_url_strip_enforced: true,
        updated_at: new Date().toISOString(),
        updated_by: auth.session.email,
      };
      await db.collection("system_config").doc("privacy_policy").set(payload);
      await bumpClientPolicyRevision({ area: "config" });
      await recordAuditLog({
        actorUid: auth.session.uid,
        actorEmail: auth.session.email,
        actorRole: auth.session.role,
        action: "privacy:policy_update",
        resource: "system_config/privacy_policy",
        status: "success",
        diffSummary: `Policy v${payload.policy_version}, retention ${payload.retention_days}d`,
        ip: auth.ip,
      });
      return NextResponse.json({ ok: true, privacySettings: payload });
    }

    return NextResponse.json({ error: "Invalid action parameters" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Bad request" },
      { status: 400 },
    );
  }
}
