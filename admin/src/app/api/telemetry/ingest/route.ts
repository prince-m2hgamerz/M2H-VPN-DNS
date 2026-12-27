import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { extractClientIp } from "@/lib/auth-server";
import { sha256Hex } from "@/lib/crypto";
import { getAdminDb, isFirebaseAdminConfigured } from "@/lib/firebase-admin";
import { checkRateLimit } from "@/lib/rate-limit";

const TelemetryEventSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("device_heartbeat"),
    device_id: z.string().min(12).max(64),
    platform: z.enum(["android", "windows"]),
    device_model: z.string().max(80).default("Unknown"),
    os_version: z.string().max(40).default("Unknown"),
    app_version: z.string().max(24),
    vpn_status: z.enum(["connected", "disconnected", "reconnecting"]),
    selected_server_id: z.string().max(64).nullable(),
    server_name: z.string().max(120).nullable().optional(),
    protocol: z
      .enum([
        "masque",
        "wireguard",
        "vless_reality",
        "hysteria2",
        "tuic",
        "shadowsocks",
        "trojan",
        "openvpn_vpngate",
      ])
      .nullable(),
    double_hop: z.boolean().default(false),
    latency_ms: z.number().int().nonnegative().max(30000).nullable().optional(),
    auto_heal_count: z.number().int().nonnegative().max(10000).default(0),
    consent_telemetry: z.literal(true),
    consent_dns_analytics: z.boolean().default(false),
    dns_status: z.enum(["connected", "disconnected"]).optional(),
    dns_protocol: z.enum(["doh", "dot", "doq"]).nullable().optional(),
    policy_version: z.string().max(40),
    tx_bytes: z.number().int().nonnegative().default(0),
    rx_bytes: z.number().int().nonnegative().default(0),
    last_error: z.string().max(180).nullable().optional(),
    disconnect_reason: z.string().max(180).nullable().optional(),
  }),
  z.object({
    kind: z.literal("dns_aggregate_batch"),
    consent_dns_analytics: z.literal(true),
    policy_version: z.string().max(40),
    protocol: z.enum(["doh", "dot", "doq"]),
    upstream_name: z.string().max(60),
    cache_hits: z.number().int().nonnegative(),
    errors: z.number().int().nonnegative(),
    avg_latency_ms: z.number().nonnegative().max(10000),
    // Strictly aggregate hostname-only domain counts (NEVER linked to device_id)
    domains: z
      .array(
        z.object({
          domain: z
            .string()
            .transform((s) => s.trim().toLowerCase().replace(/\.+$/, ""))
            .pipe(z.string().regex(/^[a-zA-Z0-9.-]{1,253}\.[a-zA-Z]{2,24}$/)),
          total_count: z.number().int().positive().max(10000),
          blocked_count: z.number().int().nonnegative().max(10000),
          category: z.string().max(40).default("general"),
        }),
      )
      .max(100),
  }),
  z.object({
    kind: z.literal("consent_withdrawal_or_delete"),
    device_id: z.string().min(12).max(64),
    reason: z.string().max(240).default("User requested deletion"),
  }),
]);

export async function POST(req: Request) {
  if (!isFirebaseAdminConfigured()) {
    return NextResponse.json(
      { error: "Telemetry backend not configured." },
      { status: 503 },
    );
  }

  const configuredKey = process.env.TELEMETRY_INGEST_KEY;
  if (!configuredKey) {
    return NextResponse.json(
      { error: "TELEMETRY_INGEST_KEY not provisioned." },
      { status: 503 },
    );
  }

  const headerKey =
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
  if (
    headerKey.length !== configuredKey.length ||
    !crypto.timingSafeEqual(Buffer.from(headerKey), Buffer.from(configuredKey))
  ) {
    console.warn("[telemetry] 401 unauthorized request");
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ip = extractClientIp(req.headers);
  const rl = await checkRateLimit(`telemetry:${ip}`, 120, 60);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limited" }, { status: 429 });
  }

  try {
    const body = TelemetryEventSchema.parse(await req.json());
    const db = getAdminDb();

    // Respect centralized config switch for opt-in telemetry ingestion
    const sysCfgSnap = await db.collection("system_config").doc("default").get();
    const sysCfg = sysCfgSnap.data() as
      | { feature_flags?: { opt_in_telemetry_endpoint_enabled?: boolean } }
      | undefined;
    if (sysCfg?.feature_flags?.opt_in_telemetry_endpoint_enabled === false) {
      return NextResponse.json(
        { error: "Telemetry endpoint paused by administrator." },
        { status: 503 },
      );
    }

    const nowIso = new Date().toISOString();
    const dateKey = nowIso.slice(0, 10);
    const hourKey = nowIso.slice(0, 13);

    if (body.kind === "device_heartbeat") {
      const devRef = db.collection("devices").doc(body.device_id);
      const existingSnap = await devRef.get();
      const existing = existingSnap.data() as
        | {
            revoked?: boolean;
            last_connected_at?: string | null;
            active_session_id?: string | null;
          }
        | undefined;

      if (existing?.revoked) {
        return NextResponse.json(
          { accepted: false, revoked: true, error: "Device access revoked" },
          { status: 403 },
        );
      }

      let activeSessionId = existing?.active_session_id ?? null;

      if (
        body.vpn_status === "connected" ||
        body.vpn_status === "reconnecting"
      ) {
        if (!activeSessionId) {
          activeSessionId = `sess_${Date.now()}_${body.device_id.slice(0, 8)}`;
        }
        await db
          .collection("vpn_sessions")
          .doc(activeSessionId)
          .set(
            {
              id: activeSessionId,
              device_id: body.device_id,
              server_id: body.selected_server_id || "auto-fastest",
              server_name:
                body.server_name || body.selected_server_id || "Auto / Verified Node",
              protocol: body.protocol || "wireguard",
              double_hop: body.double_hop,
              latency_ms: body.latency_ms ?? null,
              tx_bytes: body.tx_bytes,
              rx_bytes: body.rx_bytes,
              auto_heal_count: body.auto_heal_count,
              status: "active",
              disconnect_reason: null,
              ...(existing?.active_session_id ? {} : { started_at: nowIso }),
              last_seen_at: nowIso,
              ended_at: null,
            },
            { merge: true },
          );
      } else if (body.vpn_status === "disconnected" && activeSessionId) {
        await db
          .collection("vpn_sessions")
          .doc(activeSessionId)
          .set(
            {
              status: body.last_error ? "failed" : "closed",
              disconnect_reason:
                body.disconnect_reason ?? body.last_error ?? "Disconnected by user",
              tx_bytes: body.tx_bytes,
              rx_bytes: body.rx_bytes,
              auto_heal_count: body.auto_heal_count,
              last_seen_at: nowIso,
              ended_at: nowIso,
            },
            { merge: true },
          );
        activeSessionId = null;
      }

      await devRef.set(
        {
          device_id: body.device_id,
          platform: body.platform,
          device_model: body.device_model,
          os_version: body.os_version,
          app_version: body.app_version,
          vpn_status: body.vpn_status,
          selected_server_id: body.selected_server_id,
          protocol: body.protocol,
          dns_status: body.dns_status ?? "disconnected",
          dns_protocol: body.dns_protocol ?? null,
          consent_telemetry: true,
          consent_dns_analytics: body.consent_dns_analytics,
          policy_version: body.policy_version,
          consented_at: nowIso,
          revoked: false,
          active_session_id: activeSessionId,
          tx_bytes: body.tx_bytes,
          rx_bytes: body.rx_bytes,
          last_error: body.last_error ?? null,
          last_connected_at:
            body.vpn_status === "connected"
              ? nowIso
              : (existing?.last_connected_at ?? null),
          last_seen_at: nowIso,
        },
        { merge: true },
      );

      await db.collection("consent_records").doc(`con_${body.device_id}`).set({
        id: `con_${body.device_id}`,
        device_id: body.device_id,
        analytics_enabled: body.consent_telemetry,
        dns_analytics_enabled: body.consent_dns_analytics,
        policy_version: body.policy_version,
        consented_at: nowIso,
        withdrawn_at: null,
      });

      console.info(
        `[telemetry] accepted device_heartbeat platform=${body.platform} vpn=${body.vpn_status} dns=${body.dns_status ?? "unknown"}`,
      );
      return NextResponse.json({ accepted: true, sessionId: activeSessionId });
    }

    if (body.kind === "dns_aggregate_batch") {
      const totalQueries = body.domains.reduce((a, d) => a + d.total_count, 0);
      const blockedQueries = body.domains.reduce(
        (a, d) => a + d.blocked_count,
        0,
      );
      const protocolField = `protocol_${body.protocol}`;

      await Promise.all([
        db
          .collection("dns_analytics_daily")
          .doc(dateKey)
          .set(
            {
              date: dateKey,
              total_queries: FieldValue.increment(totalQueries),
              blocked_queries: FieldValue.increment(blockedQueries),
              cache_hits: FieldValue.increment(body.cache_hits),
              errors: FieldValue.increment(body.errors),
              [protocolField]: FieldValue.increment(totalQueries),
              avg_latency_ms: body.avg_latency_ms,
              updated_at: nowIso,
            },
            { merge: true },
          ),
        db
          .collection("dns_analytics_hourly")
          .doc(hourKey)
          .set(
            {
              hour: hourKey,
              total_queries: FieldValue.increment(totalQueries),
              blocked_queries: FieldValue.increment(blockedQueries),
              cache_hits: FieldValue.increment(body.cache_hits),
              errors: FieldValue.increment(body.errors),
              avg_latency_ms: body.avg_latency_ms,
              updated_at: nowIso,
            },
            { merge: true },
          ),
      ]);

      const batch = db.batch();
      for (const item of body.domains) {
        const hashId = sha256Hex(item.domain.toLowerCase()).slice(0, 24);
        batch.set(
          db.collection("dns_domain_aggregates").doc(hashId),
          {
            domain: item.domain.toLowerCase(),
            category: item.category,
            total_count: FieldValue.increment(item.total_count),
            blocked_count: FieldValue.increment(item.blocked_count),
            last_seen_date: dateKey,
          },
          { merge: true },
        );
      }
      await batch.commit();
      console.info(
        `[telemetry] accepted dns_aggregate_batch proto=${body.protocol} domains=${body.domains.length} queries=${totalQueries}`,
      );
      return NextResponse.json({ accepted: true });
    }

    if (body.kind === "consent_withdrawal_or_delete") {
      const reqId = `del_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
      const devSnap = await db.collection("devices").doc(body.device_id).get();
      const activeSessId = (devSnap.data() as { active_session_id?: string } | undefined)
        ?.active_session_id;
      if (activeSessId) {
        await db.collection("vpn_sessions").doc(activeSessId).set(
          {
            status: "closed",
            disconnect_reason: "Consent withdrawn",
            ended_at: nowIso,
          },
          { merge: true },
        );
      }
      await db.collection("devices").doc(body.device_id).set(
        {
          consent_telemetry: false,
          consent_dns_analytics: false,
          vpn_status: "disconnected",
          active_session_id: null,
        },
        { merge: true },
      );
      await db.collection("deletion_requests").doc(reqId).set({
        id: reqId,
        target_id: body.device_id,
        reason: body.reason,
        status: "pending",
        requested_at: nowIso,
      });
      await db
        .collection("consent_records")
        .doc(`con_${body.device_id}`)
        .set(
          {
            analytics_enabled: false,
            dns_analytics_enabled: false,
            withdrawn_at: nowIso,
          },
          { merge: true },
        );
      return NextResponse.json({ accepted: true, requestId: reqId });
    }

    return NextResponse.json({ error: "Unsupported kind" }, { status: 400 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Invalid telemetry payload";
    console.warn("[telemetry] rejected payload:", msg.slice(0, 240));
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
