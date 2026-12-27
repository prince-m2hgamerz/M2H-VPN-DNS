import crypto from "node:crypto";
import { NextResponse } from "next/server";
import * as OTPAuth from "otpauth";
import QRCode from "qrcode";
import { z } from "zod";
import {
  extractClientIp,
  getSessionFromCookies,
  recordAuditLog,
  recordSecurityEvent,
  SESSION_COOKIE_NAME,
  signSessionPayload,
  verifyUserTotpCode,
} from "@/lib/auth-server";
import { encryptServerSecret, sha256Hex } from "@/lib/crypto";
import { getAdminDb } from "@/lib/firebase-admin";
import { checkRateLimit } from "@/lib/rate-limit";

const TotpActionSchema = z.object({
  mode: z.enum(["verify_session", "enable_enroll", "disable"]),
  code: z.string().min(6).max(16),
  pendingSecret: z.string().optional(),
});

export async function GET() {
  const session = await getSessionFromCookies();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const secret = new OTPAuth.Secret({ size: 20 });
  const totp = new OTPAuth.TOTP({
    issuer: "M.2.H VPN & DNS Admin",
    label: session.email || session.uid,
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret,
  });
  const otpauthUri = totp.toString();
  const qrDataUrl = await QRCode.toDataURL(otpauthUri, { width: 220, margin: 1 });

  return NextResponse.json({
    twoFactorEnabled: session.twoFactorEnabled,
    pendingSecret: secret.base32,
    otpauthUri,
    qrDataUrl,
  });
}

export async function POST(req: Request) {
  const ip = extractClientIp(req.headers);
  const session = await getSessionFromCookies();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const rl = await checkRateLimit(`auth:totp:${session.uid}:${ip}`, 10, 60);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many 2FA attempts. Wait 60 seconds." },
      { status: 429 },
    );
  }

  try {
    const body = TotpActionSchema.parse(await req.json());
    const db = getAdminDb();

    if (body.mode === "enable_enroll") {
      if (!body.pendingSecret) {
        return NextResponse.json(
          { error: "pendingSecret is required for enrollment." },
          { status: 400 },
        );
      }
      const totp = new OTPAuth.TOTP({
        issuer: "M.2.H VPN & DNS Admin",
        label: session.email || session.uid,
        algorithm: "SHA1",
        digits: 6,
        period: 30,
        secret: OTPAuth.Secret.fromBase32(body.pendingSecret),
      });
      if (totp.validate({ token: body.code.trim(), window: 1 }) === null) {
        return NextResponse.json(
          { error: "Invalid TOTP code for enrollment secret." },
          { status: 400 },
        );
      }

      const backupCodes = Array.from({ length: 6 }, () =>
        crypto.randomBytes(4).toString("hex").toUpperCase(),
      );
      await db.collection("totp_enrollments").doc(session.uid).set({
        encryptedSecret: encryptServerSecret(body.pendingSecret),
        backupCodeHashes: backupCodes.map((c) => sha256Hex(c)),
        enrolledAt: new Date().toISOString(),
      });
      await db
        .collection("admin_users")
        .doc(session.uid)
        .update({ twoFactorEnabled: true });
      await db
        .collection("admin_sessions")
        .doc(session.sessionId)
        .update({ twoFactorEnabled: true, twoFactorVerified: true });

      const nextClaims = {
        ...session,
        twoFactorEnabled: true,
        twoFactorVerified: true,
      };
      const expMs = Date.now() + 1000 * 60 * 60 * 12;

      await recordAuditLog({
        actorUid: session.uid,
        actorEmail: session.email,
        actorRole: session.role,
        action: "auth:2fa_enabled",
        resource: `admin_users/${session.uid}`,
        status: "success",
        diffSummary: "Enabled TOTP two-factor authentication",
        ip,
      });

      const res = NextResponse.json({ ok: true, backupCodes });
      res.cookies.set(
        SESSION_COOKIE_NAME,
        signSessionPayload(nextClaims, expMs),
        {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "strict",
          path: "/",
          maxAge: 60 * 60 * 12,
        },
      );
      return res;
    }

    if (body.mode === "verify_session") {
      const valid = await verifyUserTotpCode(session.uid, body.code);
      if (!valid) {
        await recordSecurityEvent({
          type: "failed_auth",
          severity: "warning",
          title: "Invalid 2FA verification attempt",
          detail: `${session.email} failed 2FA verification.`,
        });
        return NextResponse.json({ error: "Invalid 2FA code." }, { status: 401 });
      }
      await db
        .collection("admin_sessions")
        .doc(session.sessionId)
        .update({ twoFactorVerified: true });
      const nextClaims = { ...session, twoFactorVerified: true };
      const expMs = Date.now() + 1000 * 60 * 60 * 12;

      await recordAuditLog({
        actorUid: session.uid,
        actorEmail: session.email,
        actorRole: session.role,
        action: "auth:2fa_verified",
        resource: "admin_sessions",
        status: "success",
        diffSummary: "Verified 2FA session challenge",
        ip,
      });

      const res = NextResponse.json({ ok: true });
      res.cookies.set(
        SESSION_COOKIE_NAME,
        signSessionPayload(nextClaims, expMs),
        {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "strict",
          path: "/",
          maxAge: 60 * 60 * 12,
        },
      );
      return res;
    }

    if (body.mode === "disable") {
      const valid = await verifyUserTotpCode(session.uid, body.code);
      if (!valid) {
        return NextResponse.json(
          { error: "Current 2FA code required to disable 2FA." },
          { status: 403 },
        );
      }
      await db.collection("totp_enrollments").doc(session.uid).delete();
      await db
        .collection("admin_users")
        .doc(session.uid)
        .update({ twoFactorEnabled: false });
      const nextClaims = {
        ...session,
        twoFactorEnabled: false,
        twoFactorVerified: true,
      };
      const expMs = Date.now() + 1000 * 60 * 60 * 12;

      await recordAuditLog({
        actorUid: session.uid,
        actorEmail: session.email,
        actorRole: session.role,
        action: "auth:2fa_disabled",
        resource: `admin_users/${session.uid}`,
        status: "success",
        diffSummary: "Disabled TOTP two-factor authentication",
        ip,
      });

      const res = NextResponse.json({ ok: true });
      res.cookies.set(
        SESSION_COOKIE_NAME,
        signSessionPayload(nextClaims, expMs),
        {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "strict",
          path: "/",
          maxAge: 60 * 60 * 12,
        },
      );
      return res;
    }

    return NextResponse.json({ error: "Unsupported mode" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Bad request" },
      { status: 400 },
    );
  }
}
