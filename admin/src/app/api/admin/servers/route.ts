import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { recordAuditLog, requireAdminApi } from "@/lib/auth-server";
import { encryptServerSecret, sha256Hex } from "@/lib/crypto";
import { getAdminDb } from "@/lib/firebase-admin";
import { bumpClientPolicyRevision } from "@/lib/policy-sync";
import { ensureFirestoreSeeded } from "@/lib/seed-defaults";
import type { VpnServerRecord } from "@/lib/types";

const UpsertServerSchema = z.object({
  id: z.string().min(4).max(64).optional(),
  name: z.string().min(2).max(120),
  country_code: z.string().length(2),
  country_name: z.string().min(2).max(80),
  city: z.string().min(2).max(80),
  region: z.string().min(2).max(60),
  tier: z.enum(["tier1", "tier2", "tier3", "tier4"]),
  host: z.string().min(3).max(255),
  port: z.number().int().min(1).max(65535),
  protocol: z.enum([
    "masque",
    "wireguard",
    "vless_reality",
    "hysteria2",
    "tuic",
    "shadowsocks",
    "trojan",
    "openvpn_vpngate",
  ]),
  priority: z.number().int().min(1).max(9999).default(100),
  enabled: z.boolean().default(true),
  status: z.enum(["online", "degraded", "offline", "maintenance"]).default("online"),
  stealth_capable: z.boolean().default(false),
  byos_compatible: z.boolean().default(true),
  manual_location: z.boolean().default(false),
  double_hop_partner_ids: z.array(z.string()).default([]),
  sni: z.string().max(255).optional(),
  transport: z.string().max(64).optional(),
  // Optional raw config JSON saved strictly in server-only encrypted collection
  raw_config: z.record(z.unknown()).optional(),
});

const PatchServerSchema = z.object({
  id: z.string().min(4),
  enabled: z.boolean().optional(),
  status: z.enum(["online", "degraded", "offline", "maintenance"]).optional(),
  priority: z.number().int().min(1).max(9999).optional(),
  double_hop_partner_ids: z.array(z.string()).optional(),
  manual_location: z.boolean().optional(),
});

export async function GET(req: Request) {
  const auth = await requireAdminApi(req, "servers:read");
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  await ensureFirestoreSeeded();
  const db = getAdminDb();
  const snap = await db.collection("vpn_servers").orderBy("priority").get();
  const servers = snap.docs.map((d) => d.data() as VpnServerRecord);
  return NextResponse.json({ servers });
}

export async function POST(req: Request) {
  const auth = await requireAdminApi(req, "servers:write");
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = UpsertServerSchema.parse(await req.json());
    const db = getAdminDb();
    const id =
      body.id?.trim() ||
      sha256Hex(`${body.host}:${body.port}:${body.protocol}:${Date.now()}`).slice(0, 16);

    const record: VpnServerRecord = {
      id,
      name: body.name,
      country_code: body.country_code.toUpperCase(),
      country_name: body.country_name,
      city: body.city,
      region: body.region,
      tier: body.tier,
      host: body.host,
      port: body.port,
      protocol: body.protocol,
      priority: body.priority,
      enabled: body.enabled,
      status: body.status,
      latency_ms: null,
      jitter_ms: null,
      uptime_ratio: null,
      quality_score: null,
      stealth_capable: body.stealth_capable,
      byos_compatible: body.byos_compatible,
      manual_location: body.manual_location,
      double_hop_partner_ids: body.double_hop_partner_ids,
      has_credentials: Boolean(body.raw_config && Object.keys(body.raw_config).length > 0),
      sni: body.sni || "",
      transport: body.transport || "",
      updated_at: new Date().toISOString(),
      updated_by: auth.session.email,
    };

    await db.collection("vpn_servers").doc(id).set(record, { merge: true });
    await bumpClientPolicyRevision({ area: "servers", restoredServerId: id });

    if (body.raw_config && Object.keys(body.raw_config).length > 0) {
      await db.collection("vpn_server_configs").doc(id).set({
        id,
        encrypted_config: encryptServerSecret(JSON.stringify(body.raw_config)),
        updated_at: new Date().toISOString(),
        updated_by: auth.session.email,
      });
    }

    await recordAuditLog({
      actorUid: auth.session.uid,
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: body.id ? "server:update" : "server:create",
      resource: `vpn_servers/${id}`,
      status: "success",
      diffSummary: `${record.name} (${record.protocol} · ${record.host}:${record.port})`,
      ip: auth.ip,
    });

    return NextResponse.json({ server: record });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid server payload" },
      { status: 400 },
    );
  }
}

export async function PATCH(req: Request) {
  const bodyRaw = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const disablingProd = bodyRaw.enabled === false;
  const auth = await requireAdminApi(req, "servers:write", {
    requireStepUp: disablingProd,
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = PatchServerSchema.parse(bodyRaw);
    const db = getAdminDb();
    const ref = db.collection("vpn_servers").doc(body.id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ error: "Server not found." }, { status: 404 });
    }

    const patch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
      updated_by: auth.session.email,
    };
    if (body.enabled !== undefined) patch.enabled = body.enabled;
    if (body.status !== undefined) patch.status = body.status;
    if (body.priority !== undefined) patch.priority = body.priority;
    if (body.double_hop_partner_ids !== undefined) {
      patch.double_hop_partner_ids = body.double_hop_partner_ids;
    }
    if (body.manual_location !== undefined) {
      patch.manual_location = body.manual_location;
    }

    await ref.update(patch);
    await bumpClientPolicyRevision({ area: "servers" });
    await recordAuditLog({
      actorUid: auth.session.uid,
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: body.enabled === false ? "server:disable" : "server:patch",
      resource: `vpn_servers/${body.id}`,
      status: "success",
      diffSummary: JSON.stringify(patch),
      ip: auth.ip,
    });

    const updated = (await ref.get()).data();
    return NextResponse.json({ server: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid update" },
      { status: 400 },
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireAdminApi(req, "servers:write", {
    requireStepUp: true,
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const id = new URL(req.url).searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Server id required." }, { status: 400 });
  }
  const db = getAdminDb();
  await db.collection("vpn_servers").doc(id).delete();
  await db.collection("vpn_server_configs").doc(id).delete();
  await bumpClientPolicyRevision({ area: "servers", deletedServerId: id });

  await recordAuditLog({
    actorUid: auth.session.uid,
    actorEmail: auth.session.email,
    actorRole: auth.session.role,
    action: "server:delete",
    resource: `vpn_servers/${id}`,
    status: "success",
    diffSummary: `Removed server ${id} and sealed config`,
    ip: auth.ip,
  });

  return NextResponse.json({ deleted: id, nonce: crypto.randomBytes(4).toString("hex") });
}
