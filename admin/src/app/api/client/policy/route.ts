import { NextResponse } from "next/server";
import { extractClientIp } from "@/lib/auth-server";
import { getAdminDb, isFirebaseAdminConfigured } from "@/lib/firebase-admin";
import { checkRateLimit } from "@/lib/rate-limit";
import { ensureFirestoreSeeded } from "@/lib/seed-defaults";
import type { DnsConfigDoc, SystemConfigDoc, VpnServerRecord } from "@/lib/types";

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

  const [syncSnap, sysSnap, dnsSnap, serversSnap] = await Promise.all([
    db.collection("system_config").doc("sync_state").get(),
    db.collection("system_config").doc("default").get(),
    db.collection("dns_config").doc("default").get(),
    db.collection("vpn_servers").get(),
  ]);

  const syncState = (syncSnap.data() || {}) as {
    policy_revision?: number;
    servers_revision?: number;
    dns_revision?: number;
    manifest_revision?: number;
    deleted_server_ids?: string[];
  };
  const sysCfg = sysSnap.data() as SystemConfigDoc | undefined;
  const dnsCfg = dnsSnap.data() as DnsConfigDoc | undefined;
  const servers = serversSnap.docs.map((d) => d.data() as VpnServerRecord);

  const disabledServerIds = servers
    .filter(
      (s) => !s.enabled || s.status === "offline" || s.status === "maintenance",
    )
    .map((s) => s.id);

  return NextResponse.json(
    {
      policy_revision: Number(syncState.policy_revision ?? 1),
      servers_revision: Number(syncState.servers_revision ?? 1),
      dns_revision: Number(syncState.dns_revision ?? 1),
      manifest_revision: Number(syncState.manifest_revision ?? 1),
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
      disabled_server_ids: disabledServerIds,
      deleted_server_ids: syncState.deleted_server_ids ?? [],
      dns_policy: {
        default_protocol: dnsCfg?.default_protocol ?? "doq",
        supported_protocols: dnsCfg?.supported_protocols ?? ["doq", "doh", "dot"],
        gaming_mode_default: Boolean(dnsCfg?.gaming_mode_default),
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
