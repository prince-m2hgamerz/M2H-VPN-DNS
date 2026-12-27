import { NextResponse } from "next/server";
import { extractClientIp } from "@/lib/auth-server";
import { getAdminDb, isFirebaseAdminConfigured } from "@/lib/firebase-admin";
import { checkRateLimit } from "@/lib/rate-limit";
import { ensureFirestoreSeeded } from "@/lib/seed-defaults";
import type {
  DeviceRecord,
  DnsConfigDoc,
  SystemConfigDoc,
  VpnServerRecord,
} from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!isFirebaseAdminConfigured()) {
    return NextResponse.json(
      { error: "Control plane backend not configured." },
      { status: 503 },
    );
  }

  const ip = extractClientIp(req.headers);
  const rl = await checkRateLimit(`client-policy:${ip}`, 180, 60);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limited" }, { status: 429 });
  }

  await ensureFirestoreSeeded();
  const db = getAdminDb();
  const url = new URL(req.url);
  const deviceId = (url.searchParams.get("device_id") || "").trim();

  const [syncSnap, sysSnap, privacySnap, dnsSnap, serversSnap, deviceSnap] =
    await Promise.all([
      db.collection("system_config").doc("sync_state").get(),
      db.collection("system_config").doc("default").get(),
      db.collection("system_config").doc("privacy_policy").get(),
      db.collection("dns_config").doc("default").get(),
      db.collection("vpn_servers").get(),
      deviceId && deviceId.length <= 128
        ? db.collection("devices").doc(deviceId).get()
        : Promise.resolve(null),
    ]);

  const syncState = (syncSnap.data() || {}) as {
    policy_revision?: number;
    servers_revision?: number;
    dns_revision?: number;
    manifest_revision?: number;
    deleted_server_ids?: string[];
  };
  const sysCfg = sysSnap.data() as SystemConfigDoc | undefined;
  const privacyCfg = privacySnap.exists
    ? (privacySnap.data() as {
        policy_version?: string;
        retention_days?: number;
      })
    : undefined;
  const dnsCfg = dnsSnap.data() as DnsConfigDoc | undefined;
  const servers = serversSnap.docs.map((d) => d.data() as VpnServerRecord);
  const deviceDoc =
    deviceSnap && deviceSnap.exists ? (deviceSnap.data() as DeviceRecord) : null;

  const disabledServerIds = servers
    .filter(
      (s) => !s.enabled || s.status === "offline" || s.status === "maintenance",
    )
    .map((s) => s.id);

  const serverOverrides = Object.fromEntries(
    servers.map((s) => [
      s.id,
      {
        name: s.name,
        tier: s.tier,
        priority: s.priority,
        enabled: s.enabled,
        status: s.status,
        byos_compatible: s.byos_compatible,
        double_hop_partner_ids: s.double_hop_partner_ids ?? [],
      },
    ]),
  );

  return NextResponse.json(
    {
      policy_revision: Number(syncState.policy_revision ?? 1),
      servers_revision: Number(syncState.servers_revision ?? 1),
      dns_revision: Number(syncState.dns_revision ?? 1),
      manifest_revision: Number(syncState.manifest_revision ?? 1),
      device_revoked: Boolean(deviceDoc?.revoked),
      maintenance: {
        enabled: Boolean(sysCfg?.maintenance_mode),
        message: sysCfg?.emergency_message ?? "",
      },
      feature_flags: sysCfg?.feature_flags ?? {
        gaming_mode_available: true,
        double_hop_available: true,
        byos_import_enabled: true,
        opt_in_telemetry_endpoint_enabled: true,
      },
      system_policy: {
        directory_refresh_minutes: Number(
          sysCfg?.directory_refresh_minutes ?? 15,
        ),
        min_supported_android_version:
          sysCfg?.min_supported_android_version ?? "1.1.3",
        min_supported_windows_version:
          sysCfg?.min_supported_windows_version ?? "1.1.2",
        allowed_protocols: sysCfg?.allowed_protocols ?? [
          "vless_reality",
          "hysteria2",
          "wireguard",
          "masque",
          "tuic",
          "shadowsocks",
          "trojan",
        ],
      },
      privacy_policy: {
        policy_version: privacyCfg?.policy_version ?? "2026-12-27",
        retention_days: Number(privacyCfg?.retention_days ?? 14),
      },
      disabled_server_ids: disabledServerIds,
      deleted_server_ids: syncState.deleted_server_ids ?? [],
      server_overrides: serverOverrides,
      dns_policy: {
        default_protocol: dnsCfg?.default_protocol ?? "doq",
        supported_protocols: dnsCfg?.supported_protocols ?? ["doq", "doh", "dot"],
        gaming_mode_default: Boolean(dnsCfg?.gaming_mode_default),
        gaming_mode_upstream_id:
          dnsCfg?.gaming_mode_upstream_id ?? "cloudflare-fast",
        blocklists_enabled: Boolean(
          dnsCfg?.blocklists?.some((b) => b.enabled),
        ),
        custom_allowlist: dnsCfg?.custom_allowlist ?? [],
        custom_blocklist: dnsCfg?.custom_blocklist ?? [],
        resolvers: (dnsCfg?.resolvers ?? []).map((r) => ({
          id: r.id,
          name: r.name,
          protocol: r.protocol,
          enabled: r.enabled,
        })),
      },
    },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    },
  );
}
