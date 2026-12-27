import { NextResponse } from "next/server";
import { z } from "zod";
import {
  recordAuditLog,
  recordSecurityEvent,
  requireAdminApi,
} from "@/lib/auth-server";
import {
  decryptServerSecret,
  encryptServerSecret,
  gzipDeterministic,
  PUBLIC_TRUST_ROOTS,
  redactManifestForUi,
  sha256Hex,
  signEd25519WithExpectedPublicKey,
  verifyEd25519Signature,
} from "@/lib/crypto";
import { getAdminDb } from "@/lib/firebase-admin";
import { bumpClientPolicyRevision } from "@/lib/policy-sync";
import {
  probeLiveManifestMirrors,
  publishAtomicFilesToGitHub,
} from "@/lib/github-sync";
import { ensureFirestoreSeeded } from "@/lib/seed-defaults";
import type { ManifestVersionRecord, VpnServerRecord } from "@/lib/types";

const ManifestActionSchema = z.object({
  action: z.enum(["sign_publish", "rollback"]),
  ttlDays: z.number().int().min(1).max(3650).default(365),
  notes: z.string().max(400).optional(),
  rollbackVersionId: z.string().optional(),
  totpCode: z.string().optional(),
});

function validateCandidateManifest(manifest: {
  schema_version: number;
  key_id: string;
  locations: Array<{
    country_code: string;
    city: string;
    nodes: Array<{ id: string; host: string; port: number; protocol: string }>;
  }>;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (manifest.schema_version !== 1) errors.push("schema_version must be 1");
  if (manifest.key_id !== PUBLIC_TRUST_ROOTS.manifestKeyId) {
    errors.push(`key_id mismatch (${manifest.key_id})`);
  }
  const seenIds = new Set<string>();
  for (const loc of manifest.locations) {
    if (!loc.country_code || loc.country_code.length !== 2) {
      errors.push(`Invalid country_code in ${loc.city}`);
    }
    if (loc.nodes.length > 5) {
      errors.push(`Location ${loc.city} exceeds MAX_NODES_PER_LOCATION (5)`);
    }
    for (const node of loc.nodes) {
      if (!node.id) errors.push(`Node missing id in ${loc.city}`);
      if (seenIds.has(node.id)) errors.push(`Duplicate node ID: ${node.id}`);
      seenIds.add(node.id);
      if (!node.host || node.port < 1 || node.port > 65535) {
        errors.push(`Invalid endpoint ${node.host}:${node.port}`);
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

export async function GET(req: Request) {
  const auth = await requireAdminApi(req, "manifest:read");
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  await ensureFirestoreSeeded();
  const db = getAdminDb();

  const [mirrors, historySnap, serversSnap] = await Promise.all([
    probeLiveManifestMirrors(),
    db
      .collection("manifest_versions")
      .orderBy("generated_at", "desc")
      .limit(20)
      .get(),
    db.collection("vpn_servers").where("enabled", "==", true).get(),
  ]);

  let liveManifestRedacted = null;
  let liveRawSha256: string | null = null;
  let liveSignatureValid = false;
  let liveValidation: { valid: boolean; errors: string[] } = {
    valid: false,
    errors: ["Origin unreachable"],
  };

  try {
    const origin = PUBLIC_TRUST_ROOTS.officialOrigin;
    const [mRes, sigRes] = await Promise.all([
      fetch(`${origin}/manifest.json`, { cache: "no-store" }),
      fetch(`${origin}/manifest.sig`, { cache: "no-store" }),
    ]);
    if (mRes.ok && sigRes.ok) {
      const buf = Buffer.from(await mRes.arrayBuffer());
      const sig = (await sigRes.text()).trim();
      liveRawSha256 = sha256Hex(buf);
      liveSignatureValid = verifyEd25519Signature(
        buf,
        sig,
        PUBLIC_TRUST_ROOTS.manifestPublicKeyHex,
      );
      const parsed = JSON.parse(buf.toString("utf8"));
      liveManifestRedacted = redactManifestForUi(parsed);
      liveValidation = validateCandidateManifest(parsed);
    }
  } catch (err) {
    liveValidation = {
      valid: false,
      errors: [err instanceof Error ? err.message : "Failed to inspect manifest"],
    };
  }

  const enabledServers = serversSnap.docs.map((d) => d.data() as VpnServerRecord);
  const idCounts = enabledServers.reduce<Record<string, number>>((acc, s) => {
    acc[s.id] = (acc[s.id] || 0) + 1;
    return acc;
  }, {});
  const duplicateIds = Object.entries(idCounts)
    .filter(([, c]) => c > 1)
    .map(([id]) => id);

  return NextResponse.json({
    live: {
      origin: PUBLIC_TRUST_ROOTS.officialOrigin,
      key_id: PUBLIC_TRUST_ROOTS.manifestKeyId,
      public_key_hex: PUBLIC_TRUST_ROOTS.manifestPublicKeyHex,
      sha256: liveRawSha256,
      signature_valid: liveSignatureValid,
      validation: liveValidation,
      manifest: liveManifestRedacted,
    },
    draftSummary: {
      enabledServersCount: enabledServers.length,
      duplicateIds,
      signingKeyConfigured: Boolean(process.env.M2H_MANIFEST_SIGNING_KEY_HEX),
      githubPublishConfigured: Boolean(process.env.GITHUB_PUBLISH_TOKEN),
    },
    mirrors,
    history: historySnap.docs.map((d) => d.data() as ManifestVersionRecord),
  });
}

export async function POST(req: Request) {
  const bodyRaw = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const isRollback = bodyRaw.action === "rollback";
  const auth = await requireAdminApi(
    req,
    isRollback ? "manifest:rollback" : "manifest:sign_publish",
    {
      requireStepUp: true,
      stepUpCode: typeof bodyRaw.totpCode === "string" ? bodyRaw.totpCode : null,
    },
  );
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = ManifestActionSchema.parse(bodyRaw);
    const seedHex = process.env.M2H_MANIFEST_SIGNING_KEY_HEX;
    if (!seedHex) {
      return NextResponse.json(
        {
          error:
            "M2H_MANIFEST_SIGNING_KEY_HEX is not configured on the signing server.",
        },
        { status: 503 },
      );
    }

    const db = getAdminDb();

    if (body.action === "rollback") {
      if (!body.rollbackVersionId) {
        return NextResponse.json(
          { error: "rollbackVersionId is required." },
          { status: 400 },
        );
      }
      const targetSnap = await db
        .collection("manifest_versions")
        .doc(body.rollbackVersionId)
        .get();
      if (!targetSnap.exists) {
        return NextResponse.json(
          { error: "Target version not found in immutable history." },
          { status: 404 },
        );
      }
      const target = targetSnap.data() as ManifestVersionRecord & {
        encrypted_snapshot?: string;
      };
      if (!target.encrypted_snapshot) {
        return NextResponse.json(
          {
            error:
              "Historical version does not contain a stored payload snapshot (only live origin metadata was synced).",
          },
          { status: 400 },
        );
      }

      const rawJson = decryptServerSecret(target.encrypted_snapshot);
      const buf = Buffer.from(rawJson, "utf8");
      const valid = verifyEd25519Signature(
        buf,
        target.signature_b64,
        PUBLIC_TRUST_ROOTS.manifestPublicKeyHex,
      );
      if (!valid) {
        await recordSecurityEvent({
          type: "invalid_manifest_sig",
          severity: "critical",
          title: "Manifest rollback rejected: signature invalid",
          detail: `Rollback target ${target.id} failed Ed25519 verification.`,
        });
        return NextResponse.json(
          { error: "Refusing rollback: target signature failed verification." },
          { status: 400 },
        );
      }

      const gz = gzipDeterministic(buf);
      const sigBuf = Buffer.from(`${target.signature_b64}\n`, "utf8");
      const pub = await publishAtomicFilesToGitHub({
        message: `Admin rollback manifest to ${target.id} (${auth.session.email})`,
        files: [
          { path: "public/manifest.json", content: buf },
          { path: "public/manifest.sig", content: sigBuf },
          { path: "public/manifest.json.gz", content: gz },
          { path: "public/data/manifest.json", content: buf },
          { path: "public/data/manifest.sig", content: sigBuf },
          { path: "public/data/manifest.json.gz", content: gz },
        ],
      });

      await targetSnap.ref.update({ status: "active" });
      await bumpClientPolicyRevision({ area: "manifest" });
      await recordAuditLog({
        actorUid: auth.session.uid,
        actorEmail: auth.session.email,
        actorRole: auth.session.role,
        action: "manifest:rollback",
        resource: `manifest_versions/${target.id}`,
        status: "success",
        diffSummary: `Rolled back manifest to ${target.id} (sha256 ${target.manifest_sha256.slice(0, 12)})`,
        ip: auth.ip,
      });

      return NextResponse.json({ ok: true, version: target, publish: pub });
    }

    // Action: build candidate manifest from enabled vpn_servers + sealed configs, validate, sign, publish
    const serversSnap = await db
      .collection("vpn_servers")
      .where("enabled", "==", true)
      .orderBy("priority")
      .get();
    const servers = serversSnap.docs.map((d) => d.data() as VpnServerRecord);
    if (servers.length === 0) {
      return NextResponse.json(
        { error: "Cannot sign and publish an empty server directory." },
        { status: 400 },
      );
    }

    const bucketMap = new Map<
      string,
      {
        country_code: string;
        country_name: string;
        city: string;
        tier: VpnServerRecord["tier"];
        nodes: Array<{
          id: string;
          host: string;
          port: number;
          protocol: string;
          [key: string]: unknown;
        }>;
      }
    >();

    for (const s of servers) {
      const bucketKey = `${s.country_code}:${s.city}`;
      let bucket = bucketMap.get(bucketKey);
      if (!bucket) {
        bucket = {
          country_code: s.country_code,
          country_name: s.country_name,
          city: s.city,
          tier: s.tier,
          nodes: [],
        };
        bucketMap.set(bucketKey, bucket);
      }
      if (bucket.nodes.length >= 5) continue;

      const cfgSnap = await db.collection("vpn_server_configs").doc(s.id).get();
      let configObj: Record<string, unknown> = {};
      if (cfgSnap.exists) {
        const enc = (cfgSnap.data() as { encrypted_config?: string })
          .encrypted_config;
        if (enc) configObj = JSON.parse(decryptServerSecret(enc));
      }

      bucket.nodes.push({
        id: s.id,
        host: s.host,
        port: s.port,
        protocol: s.protocol,
        display_name: s.name,
        credential_hash: sha256Hex(JSON.stringify(configObj) || s.id),
        latency_ms: s.latency_ms ?? 50,
        jitter_ms: s.jitter_ms ?? 2,
        uptime_ratio: s.uptime_ratio ?? 1,
        packet_stability: 0.99,
        quality_score: s.quality_score ?? 0.85,
        stealth_capable: s.stealth_capable,
        verified_at: Math.floor(Date.now() / 1000),
        config: configObj,
        ...(s.transport ? { transport: s.transport } : {}),
      });
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const locations = Array.from(bucketMap.values());
    const manifestObj = {
      schema_version: 1,
      generated_at: nowSec,
      expires_at: nowSec + body.ttlDays * 86400,
      key_id: PUBLIC_TRUST_ROOTS.manifestKeyId,
      total_locations: locations.length,
      total_nodes: locations.reduce((acc, l) => acc + l.nodes.length, 0),
      locations,
    };

    const validation = validateCandidateManifest(
      manifestObj as Parameters<typeof validateCandidateManifest>[0],
    );
    if (!validation.valid) {
      return NextResponse.json(
        { error: "Manifest validation failed", errors: validation.errors },
        { status: 400 },
      );
    }

    const canonicalJson = JSON.stringify(manifestObj);
    const rawBuf = Buffer.from(canonicalJson, "utf8");
    const signed = signEd25519WithExpectedPublicKey(
      rawBuf,
      seedHex,
      PUBLIC_TRUST_ROOTS.manifestPublicKeyHex,
    );

    const gzBuf = gzipDeterministic(rawBuf);
    const sigBuf = Buffer.from(`${signed.signatureBase64}\n`, "utf8");
    const manifestSha = sha256Hex(rawBuf);

    const pub = await publishAtomicFilesToGitHub({
      message: `Admin signed manifest man_${nowSec} (${manifestObj.total_nodes} nodes) by ${auth.session.email}`,
      files: [
        { path: "public/manifest.json", content: rawBuf },
        { path: "public/manifest.sig", content: sigBuf },
        { path: "public/manifest.json.gz", content: gzBuf },
        { path: "public/data/manifest.json", content: rawBuf },
        { path: "public/data/manifest.sig", content: sigBuf },
        { path: "public/data/manifest.json.gz", content: gzBuf },
      ],
    });

    const histId = `man_${nowSec}`;
    const record: ManifestVersionRecord & { encrypted_snapshot: string } = {
      id: histId,
      schema_version: 1,
      generated_at: nowSec,
      expires_at: manifestObj.expires_at,
      key_id: signed.keyId,
      total_locations: manifestObj.total_locations,
      total_nodes: manifestObj.total_nodes,
      manifest_sha256: manifestSha,
      signature_b64: signed.signatureBase64,
      signature_valid: true,
      published_by: auth.session.email,
      published_at: new Date().toISOString(),
      status: "active",
      publish_target: PUBLIC_TRUST_ROOTS.officialOrigin,
      mirror_sync_ok: pub.committed,
      notes: body.notes || "Signed & published from M.2.H Admin Console",
      encrypted_snapshot: encryptServerSecret(canonicalJson),
    };

    await db.collection("manifest_versions").doc(histId).set(record);
    await bumpClientPolicyRevision({ area: "manifest" });
    await recordAuditLog({
      actorUid: auth.session.uid,
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "manifest:sign_publish",
      resource: `manifest_versions/${histId}`,
      status: "success",
      diffSummary: `Signed ${manifestObj.total_locations} locations / ${manifestObj.total_nodes} nodes (sha256 ${manifestSha.slice(0, 12)})`,
      ip: auth.ip,
    });

    const { encrypted_snapshot: _omit, ...publicRecord } = record;
    return NextResponse.json({ ok: true, version: publicRecord, publish: pub });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Signing failed" },
      { status: 400 },
    );
  }
}
