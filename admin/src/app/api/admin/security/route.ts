import { NextResponse } from "next/server";
import { z } from "zod";
import {
  recordAuditLog,
  recordSecurityEvent,
  requireAdminApi,
} from "@/lib/auth-server";
import { PUBLIC_TRUST_ROOTS } from "@/lib/crypto";
import { getAdminDb } from "@/lib/firebase-admin";
import {
  probeLiveManifestMirrors,
  probeLiveVersionMirrors,
} from "@/lib/github-sync";

const SecurityActionSchema = z.object({
  action: z.enum(["run_integrity_check", "resolve_event", "revoke_session"]),
  targetId: z.string().optional(),
  totpCode: z.string().optional(),
});

export async function GET(req: Request) {
  const auth = await requireAdminApi(req, "security:read");
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const db = getAdminDb();
  const [eventsSnap, sessionsSnap, auditSnap, manifestMirrors, versionMirrors] =
    await Promise.all([
      db
        .collection("security_events")
        .orderBy("created_at", "desc")
        .limit(50)
        .get(),
      db
        .collection("admin_sessions")
        .orderBy("createdAt", "desc")
        .limit(30)
        .get(),
      db.collection("audit_logs").orderBy("timestamp", "desc").limit(25).get(),
      probeLiveManifestMirrors(),
      probeLiveVersionMirrors(),
    ]);

  return NextResponse.json({
    trustRoots: {
      officialOrigin: PUBLIC_TRUST_ROOTS.officialOrigin,
      manifestKeyId: PUBLIC_TRUST_ROOTS.manifestKeyId,
      manifestPublicKeyHex: PUBLIC_TRUST_ROOTS.manifestPublicKeyHex,
      versionPublicKeyHex: PUBLIC_TRUST_ROOTS.versionPublicKeyHex,
      androidCertSha256: PUBLIC_TRUST_ROOTS.androidCertSha256,
      socialsSealHex: PUBLIC_TRUST_ROOTS.socialsSealHex,
      manifestSigningKeyPresent: Boolean(process.env.M2H_MANIFEST_SIGNING_KEY_HEX),
      versionSigningKeyPresent: Boolean(process.env.M2H_VERSION_SIGNING_KEY_HEX),
    },
    manifestMirrors,
    versionMirrors,
    events: eventsSnap.docs.map((d) => d.data()),
    sessions: sessionsSnap.docs.map((d) => d.data()),
    recentAudit: auditSnap.docs.map((d) => d.data()),
  });
}

export async function POST(req: Request) {
  const raw = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const sensitive = raw.action === "revoke_session";
  const auth = await requireAdminApi(
    req,
    sensitive || raw.action === "resolve_event"
      ? "security:write"
      : "security:read",
    {
      requireStepUp: sensitive,
      stepUpCode: typeof raw.totpCode === "string" ? raw.totpCode : null,
    },
  );
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = SecurityActionSchema.parse(raw);
    const db = getAdminDb();

    if (body.action === "run_integrity_check") {
      const [manifestMirrors, versionMirrors] = await Promise.all([
        probeLiveManifestMirrors(),
        probeLiveVersionMirrors(),
      ]);

      const badManifests = manifestMirrors.filter((m) => !m.signature_valid);
      const badVersions = versionMirrors.filter((v) => !v.signature_valid);

      if (badManifests.length > 0) {
        await recordSecurityEvent({
          type: "invalid_manifest_sig",
          severity: "critical",
          title: `${badManifests.length} manifest mirror(s) failed signature check`,
          detail: badManifests.map((m) => `${m.url} (${m.error})`).join("; "),
        });
      }
      if (badVersions.length > 0) {
        await recordSecurityEvent({
          type: "invalid_release_sig",
          severity: "critical",
          title: `${badVersions.length} version feed mirror(s) failed signature check`,
          detail: badVersions.map((v) => `${v.url} (${v.error})`).join("; "),
        });
      }

      await recordAuditLog({
        actorUid: auth.session.uid,
        actorEmail: auth.session.email,
        actorRole: auth.session.role,
        action: "security:integrity_probe",
        resource: "official_mirrors",
        status: badManifests.length === 0 && badVersions.length === 0 ? "success" : "error",
        diffSummary: `Probed ${manifestMirrors.length} manifest + ${versionMirrors.length} version mirrors`,
        ip: auth.ip,
      });

      return NextResponse.json({ manifestMirrors, versionMirrors });
    }

    if (body.action === "resolve_event" && body.targetId) {
      await db
        .collection("security_events")
        .doc(body.targetId)
        .update({ resolved: true, resolved_at: new Date().toISOString() });
      await recordAuditLog({
        actorUid: auth.session.uid,
        actorEmail: auth.session.email,
        actorRole: auth.session.role,
        action: "security:resolve_event",
        resource: `security_events/${body.targetId}`,
        status: "success",
        diffSummary: `Marked security event ${body.targetId} resolved`,
        ip: auth.ip,
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "revoke_session" && body.targetId) {
      await db
        .collection("admin_sessions")
        .doc(body.targetId)
        .update({ revoked: true, revokedAt: new Date().toISOString() });
      await recordAuditLog({
        actorUid: auth.session.uid,
        actorEmail: auth.session.email,
        actorRole: auth.session.role,
        action: "security:revoke_session",
        resource: `admin_sessions/${body.targetId}`,
        status: "success",
        diffSummary: `Revoked session ${body.targetId}`,
        ip: auth.ip,
      });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Missing targetId" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Bad request" },
      { status: 400 },
    );
  }
}
