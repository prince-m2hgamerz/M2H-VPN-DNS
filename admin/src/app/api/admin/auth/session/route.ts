import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createOrVerifyAdminFromFirebaseIdToken,
  extractClientIp,
  getSessionFromCookies,
  recordAuditLog,
  recordSecurityEvent,
  SESSION_COOKIE_NAME,
} from "@/lib/auth-server";
import {
  getAdminDb,
  isFirebaseAdminConfigured,
} from "@/lib/firebase-admin";
import { isFirebaseClientConfigured } from "@/lib/firebase-client";
import { checkRateLimit } from "@/lib/rate-limit";

const PostBodySchema = z.object({
  idToken: z.string().min(20),
});

export async function GET() {
  const configured =
    isFirebaseAdminConfigured() && isFirebaseClientConfigured();
  if (!configured) {
    return NextResponse.json({
      configured: false,
      authenticated: false,
      session: null,
    });
  }

  const session = await getSessionFromCookies();
  return NextResponse.json({
    configured: true,
    authenticated: Boolean(session),
    session,
  });
}

export async function POST(req: Request) {
  const ip = extractClientIp(req.headers);
  const rl = await checkRateLimit(`auth:login:${ip}`, 15, 60);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many login attempts. Try again shortly." },
      { status: 429 },
    );
  }

  if (!isFirebaseAdminConfigured()) {
    return NextResponse.json(
      { error: "Firebase Admin credentials missing on server." },
      { status: 503 },
    );
  }

  try {
    const body = PostBodySchema.parse(await req.json());
    const ua = req.headers.get("user-agent") || "unknown";
    const result = await createOrVerifyAdminFromFirebaseIdToken(
      body.idToken,
      ip,
      ua,
    );

    const res = NextResponse.json({
      authenticated: true,
      requiresTwoFactor: result.requiresTwoFactor,
      session: result.session,
    });
    res.cookies.set(SESSION_COOKIE_NAME, result.cookieValue, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: result.maxAgeSeconds,
    });
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Authentication failed.";
    try {
      await recordSecurityEvent({
        type: "failed_auth",
        severity: "warning",
        title: "Admin sign-in failed",
        detail: msg,
      });
    } catch {
      // Do not fail JSON error reporting if Firestore logging is unreachable
    }
    return NextResponse.json({ error: msg }, { status: 401 });
  }
}

export async function DELETE(req: Request) {
  const ip = extractClientIp(req.headers);
  const session = await getSessionFromCookies();

  if (session && isFirebaseAdminConfigured()) {
    const db = getAdminDb();
    await db
      .collection("admin_sessions")
      .doc(session.sessionId)
      .set({ revoked: true, revokedAt: new Date().toISOString() }, { merge: true });
    await recordAuditLog({
      actorUid: session.uid,
      actorEmail: session.email,
      actorRole: session.role,
      action: "auth:logout",
      resource: "admin_sessions",
      status: "success",
      diffSummary: `Ended session ${session.sessionId}`,
      ip,
    });
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: 0,
  });
  return res;
}
