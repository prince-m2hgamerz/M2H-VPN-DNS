import { NextResponse } from "next/server";
import { z } from "zod";
import { recordAuditLog, requireAdminApi } from "@/lib/auth-server";
import { getAdminDb } from "@/lib/firebase-admin";
import { bumpClientPolicyRevision } from "@/lib/policy-sync";
import { ensureFirestoreSeeded } from "@/lib/seed-defaults";
import type { SystemConfigDoc } from "@/lib/types";

const SystemConfigSchema = z.object({
  maintenance_mode: z.boolean(),
  emergency_message: z.string().max(400),
  directory_refresh_minutes: z.number().int().min(5).max(1440),
  min_supported_android_version: z.string().min(3).max(20),
  min_supported_windows_version: z.string().min(3).max(20),
  allowed_protocols: z
    .array(
      z.enum([
        "masque",
        "wireguard",
        "vless_reality",
        "hysteria2",
        "tuic",
        "shadowsocks",
        "trojan",
        "openvpn_vpngate",
      ]),
    )
    .min(1),
  feature_flags: z.object({
    gaming_mode_available: z.boolean(),
    double_hop_available: z.boolean(),
    byos_import_enabled: z.boolean(),
    opt_in_telemetry_endpoint_enabled: z.boolean(),
  }),
  totpCode: z.string().optional(),
});

export async function GET(req: Request) {
  const auth = await requireAdminApi(req, "config:read");
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  await ensureFirestoreSeeded();
  const db = getAdminDb();
  const [curSnap, histSnap] = await Promise.all([
    db.collection("system_config").doc("default").get(),
    db
      .collection("system_config_history")
      .orderBy("version", "desc")
      .limit(15)
      .get(),
  ]);

  return NextResponse.json({
    config: curSnap.data() as SystemConfigDoc,
    history: histSnap.docs.map((d) => d.data() as SystemConfigDoc),
  });
}

export async function PUT(req: Request) {
  const raw = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const auth = await requireAdminApi(req, "config:write", {
    requireStepUp: Boolean(raw.maintenance_mode),
    stepUpCode: typeof raw.totpCode === "string" ? raw.totpCode : null,
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const { totpCode: _t, ...parsed } = SystemConfigSchema.parse(raw);
    const db = getAdminDb();
    const curSnap = await db.collection("system_config").doc("default").get();
    const curVersion = Number((curSnap.data() as SystemConfigDoc | undefined)?.version || 0);

    const nextDoc: SystemConfigDoc = {
      ...parsed,
      updated_at: new Date().toISOString(),
      updated_by: auth.session.email,
      version: curVersion + 1,
    };

    await db.collection("system_config").doc("default").set(nextDoc);
    await db
      .collection("system_config_history")
      .doc(`v${nextDoc.version}`)
      .set(nextDoc);
    await bumpClientPolicyRevision({ area: "config" });

    await recordAuditLog({
      actorUid: auth.session.uid,
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "config:update",
      resource: "system_config/default",
      status: "success",
      diffSummary: `Updated config v${nextDoc.version} (maintenance=${nextDoc.maintenance_mode}, refresh=${nextDoc.directory_refresh_minutes}m)`,
      ip: auth.ip,
    });

    return NextResponse.json({ ok: true, config: nextDoc });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid configuration" },
      { status: 400 },
    );
  }
}

export async function POST(req: Request) {
  const raw = (await req.json().catch(() => ({}))) as {
    rollbackVersion?: number;
    totpCode?: string;
  };
  const auth = await requireAdminApi(req, "config:write", {
    requireStepUp: true,
    stepUpCode: raw.totpCode ?? null,
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  if (!raw.rollbackVersion) {
    return NextResponse.json(
      { error: "rollbackVersion is required" },
      { status: 400 },
    );
  }

  const db = getAdminDb();
  const snap = await db
    .collection("system_config_history")
    .doc(`v${raw.rollbackVersion}`)
    .get();
  if (!snap.exists) {
    return NextResponse.json({ error: "Version not found" }, { status: 404 });
  }
  const target = snap.data() as SystemConfigDoc;
  const curSnap = await db.collection("system_config").doc("default").get();
  const curVersion = Number((curSnap.data() as SystemConfigDoc | undefined)?.version || 0);
  const restored: SystemConfigDoc = {
    ...target,
    version: curVersion + 1,
    updated_at: new Date().toISOString(),
    updated_by: auth.session.email,
  };
  await db.collection("system_config").doc("default").set(restored);
  await db.collection("system_config_history").doc(`v${restored.version}`).set(restored);
  await bumpClientPolicyRevision({ area: "config" });

  await recordAuditLog({
    actorUid: auth.session.uid,
    actorEmail: auth.session.email,
    actorRole: auth.session.role,
    action: "config:rollback",
    resource: `system_config/v${raw.rollbackVersion}`,
    status: "success",
    diffSummary: `Rolled back system_config to v${raw.rollbackVersion} -> v${restored.version}`,
    ip: auth.ip,
  });

  return NextResponse.json({ ok: true, config: restored });
}
