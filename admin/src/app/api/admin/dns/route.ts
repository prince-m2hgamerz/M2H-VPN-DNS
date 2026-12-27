import { NextResponse } from "next/server";
import { z } from "zod";
import { recordAuditLog, requireAdminApi } from "@/lib/auth-server";
import { getAdminDb } from "@/lib/firebase-admin";
import { bumpClientPolicyRevision } from "@/lib/policy-sync";
import { ensureFirestoreSeeded } from "@/lib/seed-defaults";
import type { DnsConfigDoc } from "@/lib/types";

const DnsConfigSchema = z.object({
  supported_protocols: z.array(z.enum(["doh", "dot", "doq"])).min(1),
  default_protocol: z.enum(["doh", "dot", "doq"]),
  cache_max_entries: z.number().int().min(128).max(65536),
  cache_min_ttl_secs: z.number().int().min(0).max(3600),
  cache_max_ttl_secs: z.number().int().min(60).max(604800),
  gaming_mode_default: z.boolean(),
  gaming_mode_upstream_id: z.string().min(1),
  resolvers: z.array(
    z.object({
      id: z.string().min(1).max(40),
      name: z.string().min(2).max(80),
      protocol: z.enum(["doh", "dot", "doq"]),
      endpoint: z.string().min(4).max(255),
      enabled: z.boolean(),
      zero_logging_policy: z.boolean(),
    }),
  ),
  blocklists: z.array(
    z.object({
      id: z.string().min(1).max(40),
      name: z.string().min(2).max(120),
      category: z.string().min(2).max(60),
      source_url: z.string().url(),
      mirror_urls: z.array(z.string().url()).default([]),
      enabled: z.boolean(),
    }),
  ),
  custom_allowlist: z.array(z.string().min(1).max(255)).max(1000),
  custom_blocklist: z.array(z.string().min(1).max(255)).max(1000),
});

export async function GET(req: Request) {
  const auth = await requireAdminApi(req, "dns:read");
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  await ensureFirestoreSeeded();
  const db = getAdminDb();

  const [cfgSnap, dailySnap, hourlySnap, domainSnap] = await Promise.all([
    db.collection("dns_config").doc("default").get(),
    db.collection("dns_analytics_daily").orderBy("date", "desc").limit(30).get(),
    db
      .collection("dns_analytics_hourly")
      .orderBy("hour", "desc")
      .limit(24)
      .get(),
    db
      .collection("dns_domain_aggregates")
      .orderBy("total_count", "desc")
      .limit(50)
      .get(),
  ]);

  const domains = domainSnap.docs.map(
    (d) =>
      d.data() as {
        domain: string;
        total_count: number;
        blocked_count: number;
        category: string;
        last_seen_date: string;
      },
  );
  const daily = dailySnap.docs.map((d) => d.data() as Record<string, unknown>).reverse();
  const hourly = hourlySnap.docs.map((d) => d.data() as Record<string, unknown>).reverse();

  const protocolBreakdown = [
    {
      protocol: "doh",
      queries: daily.reduce((a, d) => a + Number(d.protocol_doh ?? 0), 0),
    },
    {
      protocol: "dot",
      queries: daily.reduce((a, d) => a + Number(d.protocol_dot ?? 0), 0),
    },
    {
      protocol: "doq",
      queries: daily.reduce((a, d) => a + Number(d.protocol_doq ?? 0), 0),
    },
  ];

  return NextResponse.json({
    config: cfgSnap.data() as DnsConfigDoc,
    analytics: {
      daily,
      hourly,
      protocolBreakdown,
      topRequested: [...domains]
        .sort((a, b) => b.total_count - a.total_count)
        .slice(0, 20),
      topBlocked: [...domains]
        .filter((d) => d.blocked_count > 0)
        .sort((a, b) => b.blocked_count - a.blocked_count)
        .slice(0, 20),
    },
  });
}

export async function PUT(req: Request) {
  const auth = await requireAdminApi(req, "dns:write");
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = DnsConfigSchema.parse(await req.json());
    const db = getAdminDb();
    await db
      .collection("dns_config")
      .doc("default")
      .set({ ...body, migrated_allow_default_119: true });
    await bumpClientPolicyRevision({ area: "dns" });

    await recordAuditLog({
      actorUid: auth.session.uid,
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "dns:config_update",
      resource: "dns_config/default",
      status: "success",
      diffSummary: `Resolvers: ${body.resolvers.filter((r) => r.enabled).length} enabled, Blocklists: ${body.blocklists.filter((b) => b.enabled).length}, Cache: ${body.cache_max_entries}`,
      ip: auth.ip,
    });

    return NextResponse.json({ ok: true, config: body });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid DNS policy" },
      { status: 400 },
    );
  }
}
