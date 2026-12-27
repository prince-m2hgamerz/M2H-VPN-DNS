import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth-server";
import { PUBLIC_TRUST_ROOTS } from "@/lib/crypto";
import { getAdminDb } from "@/lib/firebase-admin";
import {
  probeLiveManifestMirrors,
  probeLiveVersionMirrors,
} from "@/lib/github-sync";
import { ensureFirestoreSeeded } from "@/lib/seed-defaults";
import type {
  AuditLogEntry,
  DeviceRecord,
  ReleaseRecord,
  SecurityEventEntry,
  VpnServerRecord,
  VpnSessionRecord,
} from "@/lib/types";

export async function GET(req: Request) {
  const auth = await requireAdminApi(req, "dashboard:read");
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  await ensureFirestoreSeeded();
  const db = getAdminDb();

  const [
    serversSnap,
    releasesSnap,
    devicesSnap,
    sessionsSnap,
    auditSnap,
    secSnap,
    dnsDailySnap,
    manifestMirrors,
    versionMirrors,
  ] = await Promise.all([
    db.collection("vpn_servers").get(),
    db.collection("releases").orderBy("release_utc", "desc").limit(10).get(),
    db.collection("devices").get(),
    db.collection("vpn_sessions").where("status", "==", "active").get(),
    db.collection("audit_logs").orderBy("timestamp", "desc").limit(12).get(),
    db
      .collection("security_events")
      .orderBy("created_at", "desc")
      .limit(10)
      .get(),
    db.collection("dns_analytics_daily").orderBy("date", "desc").limit(14).get(),
    probeLiveManifestMirrors(),
    probeLiveVersionMirrors(),
  ]);

  const servers = serversSnap.docs.map((d) => d.data() as VpnServerRecord);
  const releases = releasesSnap.docs.map((d) => d.data() as ReleaseRecord);
  const devices = devicesSnap.docs.map((d) => d.data() as DeviceRecord);
  const nowMs = Date.now();
  const staleCutoffMs = 3 * 60 * 1000;
  const activeSessions = sessionsSnap.docs
    .map((d) => d.data() as VpnSessionRecord & { last_seen_at?: string })
    .filter((s) => {
      const refTime = Date.parse(s.last_seen_at || s.started_at);
      return !Number.isFinite(refTime) || nowMs - refTime <= staleCutoffMs;
    });
  const liveConnectedDevices = devices.filter((d) => {
    if (d.vpn_status !== "connected") return false;
    const refTime = Date.parse(d.last_seen_at);
    return !Number.isFinite(refTime) || nowMs - refTime <= staleCutoffMs;
  });
  const recentAudit = auditSnap.docs.map((d) => d.data() as AuditLogEntry);
  const securityEvents = secSnap.docs.map((d) => d.data() as SecurityEventEntry);
  const dnsDaily = dnsDailySnap.docs.map(
    (d) =>
      d.data() as {
        date: string;
        total_queries?: number;
        blocked_queries?: number;
        cache_hits?: number;
        errors?: number;
      },
  );

  const online = servers.filter((s) => s.status === "online" && s.enabled).length;
  const degraded = servers.filter((s) => s.status === "degraded" && s.enabled).length;
  const offline = servers.filter((s) => s.status === "offline" || !s.enabled).length;

  // Latency distribution directly from real verified node probes
  const protocolBreakdown = Object.entries(
    servers.reduce<Record<string, { count: number; totalLatency: number }>>(
      (acc, s) => {
        const key = s.protocol;
        if (!acc[key]) acc[key] = { count: 0, totalLatency: 0 };
        acc[key].count += 1;
        acc[key].totalLatency += s.latency_ms ?? 0;
        return acc;
      },
      {},
    ),
  ).map(([protocol, val]) => ({
    protocol,
    count: val.count,
    avgLatencyMs:
      val.count > 0 ? Math.round(val.totalLatency / val.count) : null,
  }));

  const primaryManifestOk = manifestMirrors[0]?.signature_valid ?? false;
  const allMirrorsValid = manifestMirrors.every((m) => m.signature_valid);
  const primaryVersionOk = versionMirrors[0]?.signature_valid ?? false;

  const totalConsentedDnsQueries = dnsDaily.reduce(
    (acc, d) => acc + (d.total_queries ?? 0),
    0,
  );

  const latestAndroid =
    releases.find((r) => r.platform === "android" && r.status === "published") ||
    releases[0] ||
    null;

  return NextResponse.json({
    overview: {
      totalServers: servers.length,
      onlineServers: online,
      degradedServers: degraded,
      offlineServers: offline,
      activeVpnConnections:
        devices.length > 0 || activeSessions.length > 0
          ? Math.max(activeSessions.length, liveConnectedDevices.length)
          : null,
      registeredDevices: devices.length > 0 ? devices.length : null,
      dnsShieldRequests:
        dnsDaily.length > 0 ? totalConsentedDnsQueries : null,
      signedDirectoryValid: primaryManifestOk,
      allMirrorsValid,
      versionFeedValid: primaryVersionOk,
      latestRelease: latestAndroid,
      systemHealth:
        primaryManifestOk && primaryVersionOk && degraded < servers.length
          ? "healthy"
          : primaryManifestOk
            ? "degraded"
            : "critical",
      trustOrigin: PUBLIC_TRUST_ROOTS.officialOrigin,
    },
    charts: {
      protocolBreakdown,
      mirrorHealth: manifestMirrors.map((m) => ({
        mirror: new URL(m.url).pathname,
        httpStatus: m.http_status,
        valid: m.signature_valid ? 1 : 0,
      })),
      dnsTrend: dnsDaily.reverse(),
    },
    manifestMirrors,
    versionMirrors,
    recentAudit,
    securityEvents,
  });
}
