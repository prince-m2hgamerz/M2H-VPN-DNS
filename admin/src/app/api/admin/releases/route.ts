import { NextResponse } from "next/server";
import { z } from "zod";
import { recordAuditLog, requireAdminApi } from "@/lib/auth-server";
import {
  PUBLIC_TRUST_ROOTS,
  signEd25519WithExpectedPublicKey,
  verifyEd25519Signature,
} from "@/lib/crypto";
import { getAdminDb } from "@/lib/firebase-admin";
import {
  probeLiveVersionMirrors,
  publishAtomicFilesToGitHub,
} from "@/lib/github-sync";
import { ensureFirestoreSeeded } from "@/lib/seed-defaults";
import type { ReleaseRecord } from "@/lib/types";

const UpsertReleaseSchema = z.object({
  action: z.enum(["save_draft", "publish_feed", "deprecate"]),
  platform: z.enum(["android", "windows", "macos"]).default("android"),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  version_code: z.number().int().min(1),
  arch: z.string().min(2).max(40).default("arm64-v8a"),
  download_url: z.string().url().or(z.literal("")),
  file_size_bytes: z.number().int().nonnegative().default(0),
  sha256: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/)
    .or(z.literal("")),
  min_supported_version: z.string().min(3).max(20).default("1.1.3"),
  compatibility: z.string().max(160).default("Android 7.0+ (minSdk 24 · targetSdk 36)"),
  notes_en: z.string().min(5).max(1000),
  deadline_utc: z.string().default("2027-12-31T23:59:59Z"),
  totpCode: z.string().optional(),
});

export async function GET(req: Request) {
  const auth = await requireAdminApi(req, "releases:read");
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  await ensureFirestoreSeeded();
  const db = getAdminDb();

  const [relSnap, versionMirrors] = await Promise.all([
    db.collection("releases").orderBy("version_code", "desc").get(),
    probeLiveVersionMirrors(),
  ]);

  let liveVersionFeed = null;
  let liveVersionSig = null;
  let liveValid = false;
  try {
    const [vRes, vsRes] = await Promise.all([
      fetch(`${PUBLIC_TRUST_ROOTS.officialOrigin}/version.json`, {
        cache: "no-store",
      }),
      fetch(`${PUBLIC_TRUST_ROOTS.officialOrigin}/version.sig`, {
        cache: "no-store",
      }),
    ]);
    if (vRes.ok && vsRes.ok) {
      const buf = Buffer.from(await vRes.arrayBuffer());
      liveVersionSig = (await vsRes.text()).trim();
      liveValid = verifyEd25519Signature(
        buf,
        liveVersionSig,
        PUBLIC_TRUST_ROOTS.versionPublicKeyHex,
      );
      liveVersionFeed = JSON.parse(buf.toString("utf8"));
    }
  } catch {
    // Offline fallback
  }

  return NextResponse.json({
    releases: relSnap.docs.map((d) => d.data() as ReleaseRecord),
    liveFeed: {
      feed: liveVersionFeed,
      signature_b64: liveVersionSig,
      signature_valid: liveValid,
      public_key_hex: PUBLIC_TRUST_ROOTS.versionPublicKeyHex,
    },
    mirrors: versionMirrors,
    signingKeyConfigured: Boolean(process.env.M2H_VERSION_SIGNING_KEY_HEX),
  });
}

export async function POST(req: Request) {
  const raw = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const publishing = raw.action === "publish_feed";
  const auth = await requireAdminApi(req, "releases:publish", {
    requireStepUp: publishing,
    stepUpCode: typeof raw.totpCode === "string" ? raw.totpCode : null,
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = UpsertReleaseSchema.parse(raw);
    const db = getAdminDb();
    const id = `${body.platform}-${body.version}`;
    const releaseUtc = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

    if (body.action === "deprecate") {
      await db
        .collection("releases")
        .doc(id)
        .set({ status: "deprecated" }, { merge: true });
      await recordAuditLog({
        actorUid: auth.session.uid,
        actorEmail: auth.session.email,
        actorRole: auth.session.role,
        action: "release:deprecate",
        resource: `releases/${id}`,
        status: "success",
        diffSummary: `Deprecated ${body.platform} v${body.version}`,
        ip: auth.ip,
      });
      return NextResponse.json({ ok: true });
    }

    let signatureB64: string | undefined;
    let signatureValid: boolean | undefined;
    let publishResult = null;

    if (body.action === "publish_feed") {
      const seedHex = process.env.M2H_VERSION_SIGNING_KEY_HEX;
      if (!seedHex) {
        return NextResponse.json(
          {
            error:
              "M2H_VERSION_SIGNING_KEY_HEX is not set on server; cannot sign version.json.",
          },
          { status: 503 },
        );
      }

      const feedPayload = {
        latest_version: body.version,
        release_utc: releaseUtc,
        deadline_utc: body.deadline_utc,
        release_page_url: `${PUBLIC_TRUST_ROOTS.officialOrigin}/releases`,
        android_download_url:
          body.platform === "android"
            ? body.download_url
            : `https://github.com/prince-m2hgamerz/M2H-VPN-DNS/releases/download/v${body.version}/m2h-vpndns-v${body.version}-arm64-v8a.apk`,
        windows_download_url:
          body.platform === "windows" ? body.download_url : "",
        latest_build: body.version_code,
        notes_en: body.notes_en,
      };
      // Write exact LF canonical JSON matching sign_version_manifest.ps1
      const lfJson = `${JSON.stringify(feedPayload, null, 2)}\n`;
      const jsonBuf = Buffer.from(lfJson, "utf8");
      const signed = signEd25519WithExpectedPublicKey(
        jsonBuf,
        seedHex,
        PUBLIC_TRUST_ROOTS.versionPublicKeyHex,
      );
      signatureB64 = signed.signatureBase64;
      signatureValid = true;
      const sigBuf = Buffer.from(`${signatureB64}\n`, "utf8");

      publishResult = await publishAtomicFilesToGitHub({
        message: `Admin signed version feed v${body.version} (build ${body.version_code}) by ${auth.session.email}`,
        files: [
          { path: "version.json", content: jsonBuf },
          { path: "version.sig", content: sigBuf },
          { path: "public/version.json", content: jsonBuf },
          { path: "public/version.sig", content: sigBuf },
          { path: "public/m2h/version.json", content: jsonBuf },
          { path: "public/m2h/version.sig", content: sigBuf },
          { path: "public/data/version.json", content: jsonBuf },
          { path: "public/data/version.sig", content: sigBuf },
          { path: "public/updates/version.json", content: jsonBuf },
          { path: "public/updates/version.sig", content: sigBuf },
        ],
      });
    }

    const record: ReleaseRecord = {
      id,
      platform: body.platform,
      version: body.version,
      version_code: body.version_code,
      arch: body.arch,
      download_url: body.download_url,
      file_size_bytes: body.file_size_bytes,
      sha256: body.sha256.toLowerCase(),
      min_supported_version: body.min_supported_version,
      compatibility: body.compatibility,
      notes_en: body.notes_en,
      status: body.action === "publish_feed" ? "published" : "draft",
      ...(signatureB64 ? { signature_b64: signatureB64, signature_valid: signatureValid } : {}),
      release_utc: releaseUtc,
      deadline_utc: body.deadline_utc,
      created_by: auth.session.email,
    };

    await db.collection("releases").doc(id).set(record, { merge: true });
    await recordAuditLog({
      actorUid: auth.session.uid,
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: body.action === "publish_feed" ? "release:publish" : "release:draft",
      resource: `releases/${id}`,
      status: "success",
      diffSummary: `${body.platform} v${body.version} (code ${body.version_code})`,
      ip: auth.ip,
    });

    return NextResponse.json({ ok: true, release: record, publish: publishResult });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid release data" },
      { status: 400 },
    );
  }
}
