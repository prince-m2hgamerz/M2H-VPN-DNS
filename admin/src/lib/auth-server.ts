import crypto from "node:crypto";
import { cookies } from "next/headers";
import * as OTPAuth from "otpauth";
import {
  getAdminAuth,
  getAdminDb,
  isFirebaseAdminConfigured,
} from "./firebase-admin";
import {
  decryptServerSecret,
  hashIpAddress,
  sha256Hex,
} from "./crypto";
import { hasPermission, type AdminPermission } from "./rbac";
import type { AdminRole, SessionClaims } from "./types";

export const SESSION_COOKIE_NAME = "m2h_admin_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours max session lifetime

function sessionSigningKey(): Buffer {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error(
      "ADMIN_SESSION_SECRET must be set to at least 16 characters on the server.",
    );
  }
  return crypto.createHash("sha256").update(secret).digest();
}

export function signSessionPayload(claims: SessionClaims, expMs: number): string {
  const body = Buffer.from(JSON.stringify({ ...claims, exp: expMs }), "utf8").toString(
    "base64url",
  );
  const sig = crypto
    .createHmac("sha256", sessionSigningKey())
    .update(body)
    .digest("base64url");
  return `${body}.${sig}`;
}

export function verifySignedSessionCookie(
  token: string,
): (SessionClaims & { exp: number }) | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  try {
    const expected = crypto
      .createHmac("sha256", sessionSigningKey())
      .update(body)
      .digest();
    const actual = Buffer.from(sig, "base64url");
    if (expected.length !== actual.length) return null;
    if (!crypto.timingSafeEqual(expected, actual)) return null;

    const parsed = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8"),
    ) as SessionClaims & { exp: number };
    if (!parsed.uid || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function getBootstrapEmails(): Set<string> {
  const raw = process.env.BOOTSTRAP_SUPER_ADMIN_EMAILS || "";
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function extractClientIp(headers: Headers): string {
  const fwd = headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]?.trim() || "unknown";
  return headers.get("x-real-ip") || "unknown";
}

export async function recordAuditLog(params: {
  actorUid: string;
  actorEmail: string;
  actorRole: AdminRole;
  action: string;
  resource: string;
  status: "success" | "denied" | "error";
  diffSummary: string;
  ip: string;
}): Promise<void> {
  if (!isFirebaseAdminConfigured()) return;
  const db = getAdminDb();
  const id = `aud_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  await db.collection("audit_logs").doc(id).set({
    id,
    actor_uid: params.actorUid,
    actor_email: params.actorEmail,
    actor_role: params.actorRole,
    action: params.action,
    resource: params.resource,
    status: params.status,
    diff_summary: params.diffSummary,
    ip_hash: hashIpAddress(params.ip),
    timestamp: new Date().toISOString(),
  });
}

export async function recordSecurityEvent(params: {
  type:
    | "invalid_manifest_sig"
    | "invalid_release_sig"
    | "unauthorized_publish"
    | "key_rotation"
    | "metadata_change"
    | "compromised_session"
    | "failed_auth"
    | "stale_mirror";
  severity: "critical" | "warning" | "info";
  title: string;
  detail: string;
}): Promise<void> {
  if (!isFirebaseAdminConfigured()) return;
  const db = getAdminDb();
  const id = `sec_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  await db.collection("security_events").doc(id).set({
    id,
    type: params.type,
    severity: params.severity,
    title: params.title,
    detail: params.detail,
    resolved: false,
    created_at: new Date().toISOString(),
  });
}

export async function verifyUserTotpCode(
  uid: string,
  code: string,
): Promise<boolean> {
  const db = getAdminDb();
  const snap = await db.collection("totp_enrollments").doc(uid).get();
  if (!snap.exists) return false;
  const data = snap.data() as {
    encryptedSecret?: string;
    backupCodeHashes?: string[];
  };
  const clean = code.replace(/\s+/g, "").trim();
  if (!clean) return false;

  if (data.encryptedSecret) {
    const base32 = decryptServerSecret(data.encryptedSecret);
    const totp = new OTPAuth.TOTP({
      issuer: "M.2.H VPN & DNS",
      label: uid,
      algorithm: "SHA1",
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(base32),
    });
    const delta = totp.validate({ token: clean, window: 1 });
    if (delta !== null) return true;
  }

  // Optional one-time backup code match
  if (Array.isArray(data.backupCodeHashes)) {
    const candidateHash = sha256Hex(clean.toUpperCase());
    const idx = data.backupCodeHashes.indexOf(candidateHash);
    if (idx !== -1) {
      const next = [...data.backupCodeHashes];
      next.splice(idx, 1);
      await snap.ref.update({ backupCodeHashes: next });
      return true;
    }
  }
  return false;
}

export async function getSessionFromCookies(): Promise<SessionClaims | null> {
  if (!isFirebaseAdminConfigured()) return null;
  const store = await cookies();
  const raw = store.get(SESSION_COOKIE_NAME)?.value;
  if (!raw) return null;
  const claims = verifySignedSessionCookie(raw);
  if (!claims) return null;

  const db = getAdminDb();
  const sessSnap = await db
    .collection("admin_sessions")
    .doc(claims.sessionId)
    .get();
  if (!sessSnap.exists) return null;
  const sess = sessSnap.data() as { revoked?: boolean; expiresAt?: number };
  if (sess.revoked || (sess.expiresAt && Date.now() > sess.expiresAt)) {
    return null;
  }

  const userSnap = await db.collection("admin_users").doc(claims.uid).get();
  if (!userSnap.exists) return null;
  const userData = userSnap.data() as {
    disabled?: boolean;
    role?: AdminRole;
    twoFactorEnabled?: boolean;
  };
  if (userData.disabled) return null;

  return {
    ...claims,
    role: userData.role ?? claims.role,
    twoFactorEnabled: Boolean(userData.twoFactorEnabled),
  };
}

export async function requireAdminApi(
  req: Request,
  permission: AdminPermission,
  options?: { requireStepUp?: boolean; stepUpCode?: string | null },
): Promise<
  | { ok: true; session: SessionClaims; ip: string }
  | { ok: false; status: number; error: string }
> {
  if (!isFirebaseAdminConfigured()) {
    return {
      ok: false,
      status: 503,
      error: "Firebase Admin SDK is not configured in server environment.",
    };
  }
  const ip = extractClientIp(req.headers);
  const session = await getSessionFromCookies();
  if (!session) {
    return { ok: false, status: 401, error: "Authentication required." };
  }

  if (session.twoFactorEnabled && !session.twoFactorVerified) {
    return {
      ok: false,
      status: 403,
      error: "Two-factor verification required for this session.",
    };
  }

  if (!hasPermission(session.role, permission)) {
    await recordAuditLog({
      actorUid: session.uid,
      actorEmail: session.email,
      actorRole: session.role,
      action: permission,
      resource: new URL(req.url).pathname,
      status: "denied",
      diffSummary: `Role ${session.role} lacks ${permission}`,
      ip,
    });
    await recordSecurityEvent({
      type: "unauthorized_publish",
      severity: "warning",
      title: `Unauthorized action blocked (${permission})`,
      detail: `${session.email} (${session.role}) attempted ${permission}`,
    });
    return {
      ok: false,
      status: 403,
      error: `Permission denied (${permission}).`,
    };
  }

  if (options?.requireStepUp) {
    const headerCode =
      options.stepUpCode ?? req.headers.get("x-m2h-totp-code");
    if (session.twoFactorEnabled) {
      if (!headerCode || !(await verifyUserTotpCode(session.uid, headerCode))) {
        return {
          ok: false,
          status: 403,
          error: "Valid 2FA verification code is required for this sensitive operation.",
        };
      }
    }
  }

  return { ok: true, session, ip };
}

export async function createOrVerifyAdminFromFirebaseIdToken(
  idToken: string,
  ip: string,
  userAgent: string,
): Promise<{
  session: SessionClaims;
  cookieValue: string;
  maxAgeSeconds: number;
  requiresTwoFactor: boolean;
}> {
  const auth = getAdminAuth();
  const decoded = await auth.verifyIdToken(idToken, true);
  const email = (decoded.email || "").toLowerCase();
  const db = getAdminDb();
  const userRef = db.collection("admin_users").doc(decoded.uid);
  const userSnap = await userRef.get();

  let role: AdminRole | undefined = decoded.adminRole as AdminRole | undefined;
  let twoFactorEnabled = false;
  let disabled = false;

  if (userSnap.exists) {
    const doc = userSnap.data() as {
      role?: AdminRole;
      twoFactorEnabled?: boolean;
      disabled?: boolean;
    };
    role = doc.role || role;
    twoFactorEnabled = Boolean(doc.twoFactorEnabled);
    disabled = Boolean(doc.disabled);
  } else {
    const bootstrap = getBootstrapEmails();
    const totalAdmins = await db.collection("admin_users").limit(1).get();
    if (bootstrap.has(email) || totalAdmins.empty) {
      role = "super_admin";
      await userRef.set({
        uid: decoded.uid,
        email,
        displayName: decoded.name || email.split("@")[0] || "Super Admin",
        role,
        twoFactorEnabled: false,
        disabled: false,
        createdAt: new Date().toISOString(),
        lastLoginAt: new Date().toISOString(),
      });
    } else {
      await recordSecurityEvent({
        type: "failed_auth",
        severity: "warning",
        title: "Unprovisioned account attempted admin sign-in",
        detail: `${email || decoded.uid} is not registered as an administrator.`,
      });
      throw new Error(
        "This Firebase account is not authorized as an M.2.H administrator.",
      );
    }
  }

  if (disabled || !role) {
    throw new Error("Administrator account is disabled or has no role assigned.");
  }

  // Sync Firebase Auth custom claims so Firestore rules match RBAC role
  await auth.setCustomUserClaims(decoded.uid, {
    adminRole: role,
    email_verified: true,
  });

  await userRef.set(
    {
      lastLoginAt: new Date().toISOString(),
    },
    { merge: true },
  );

  const sessionId = `sess_${crypto.randomBytes(12).toString("hex")}`;
  const expMs = Date.now() + SESSION_TTL_MS;
  await db
    .collection("admin_sessions")
    .doc(sessionId)
    .set({
      sessionId,
      uid: decoded.uid,
      email,
      role,
      twoFactorEnabled,
      twoFactorVerified: !twoFactorEnabled,
      revoked: false,
      userAgent: userAgent.slice(0, 180),
      ipHash: hashIpAddress(ip),
      createdAt: new Date().toISOString(),
      expiresAt: expMs,
    });

  const claims: SessionClaims = {
    uid: decoded.uid,
    email,
    displayName: decoded.name || email.split("@")[0] || "Admin",
    role,
    twoFactorEnabled,
    twoFactorVerified: !twoFactorEnabled,
    sessionId,
  };

  await recordAuditLog({
    actorUid: decoded.uid,
    actorEmail: email,
    actorRole: role,
    action: "auth:login",
    resource: "admin_sessions",
    status: "success",
    diffSummary: twoFactorEnabled
      ? "Signed in (awaiting 2FA challenge)"
      : "Signed in",
    ip,
  });

  return {
    session: claims,
    cookieValue: signSessionPayload(claims, expMs),
    maxAgeSeconds: Math.floor(SESSION_TTL_MS / 1000),
    requiresTwoFactor: twoFactorEnabled,
  };
}
