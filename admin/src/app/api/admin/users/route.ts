import { NextResponse } from "next/server";
import { z } from "zod";
import { recordAuditLog, requireAdminApi } from "@/lib/auth-server";
import { getAdminAuth, getAdminDb } from "@/lib/firebase-admin";

const CreateAdminSchema = z.object({
  email: z.string().email(),
  displayName: z.string().min(2).max(80),
  role: z.enum([
    "super_admin",
    "infra_admin",
    "security_admin",
    "release_manager",
    "readonly_admin",
  ]),
  password: z.string().min(12).max(128).optional(),
  totpCode: z.string().optional(),
});

const PatchAdminSchema = z.object({
  uid: z.string().min(4),
  role: z
    .enum([
      "super_admin",
      "infra_admin",
      "security_admin",
      "release_manager",
      "readonly_admin",
    ])
    .optional(),
  disabled: z.boolean().optional(),
  resetTwoFactor: z.boolean().optional(),
  totpCode: z.string().optional(),
});

export async function GET(req: Request) {
  const auth = await requireAdminApi(req, "audit:read");
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const db = getAdminDb();
  const [usersSnap, auditSnap] = await Promise.all([
    auth.session.role === "super_admin" || auth.session.role === "security_admin"
      ? db.collection("admin_users").orderBy("createdAt", "desc").get()
      : db.collection("admin_users").where("uid", "==", auth.session.uid).get(),
    db.collection("audit_logs").orderBy("timestamp", "desc").limit(200).get(),
  ]);

  return NextResponse.json({
    users: usersSnap.docs.map((d) => d.data()),
    auditLogs: auditSnap.docs.map((d) => d.data()),
  });
}

export async function POST(req: Request) {
  const raw = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const auth = await requireAdminApi(req, "users:manage", {
    requireStepUp: true,
    stepUpCode: typeof raw.totpCode === "string" ? raw.totpCode : null,
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = CreateAdminSchema.parse(raw);
    const fbAuth = getAdminAuth();
    const db = getAdminDb();
    const email = body.email.toLowerCase();

    let fbUser;
    try {
      fbUser = await fbAuth.getUserByEmail(email);
    } catch {
      if (!body.password) {
        return NextResponse.json(
          { error: "Password (>= 12 chars) is required for a new Firebase user." },
          { status: 400 },
        );
      }
      fbUser = await fbAuth.createUser({
        email,
        displayName: body.displayName,
        password: body.password,
        emailVerified: true,
      });
    }

    await fbAuth.setCustomUserClaims(fbUser.uid, {
      adminRole: body.role,
      email_verified: true,
    });

    const profile = {
      uid: fbUser.uid,
      email,
      displayName: body.displayName,
      role: body.role,
      twoFactorEnabled: false,
      disabled: false,
      createdAt: new Date().toISOString(),
      lastLoginAt: null,
    };
    await db.collection("admin_users").doc(fbUser.uid).set(profile, { merge: true });

    await recordAuditLog({
      actorUid: auth.session.uid,
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "users:create",
      resource: `admin_users/${fbUser.uid}`,
      status: "success",
      diffSummary: `Provisioned ${email} as ${body.role}`,
      ip: auth.ip,
    });

    return NextResponse.json({ ok: true, user: profile });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create admin" },
      { status: 400 },
    );
  }
}

export async function PATCH(req: Request) {
  const raw = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const auth = await requireAdminApi(req, "users:manage", {
    requireStepUp: true,
    stepUpCode: typeof raw.totpCode === "string" ? raw.totpCode : null,
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = PatchAdminSchema.parse(raw);
    const db = getAdminDb();
    const fbAuth = getAdminAuth();
    const patch: Record<string, unknown> = {};
    if (body.role !== undefined) patch.role = body.role;
    if (body.disabled !== undefined) patch.disabled = body.disabled;
    if (body.resetTwoFactor) patch.twoFactorEnabled = false;

    await db.collection("admin_users").doc(body.uid).update(patch);
    if (body.role !== undefined) {
      await fbAuth.setCustomUserClaims(body.uid, {
        adminRole: body.role,
        email_verified: true,
      });
    }
    if (body.disabled !== undefined) {
      await fbAuth.updateUser(body.uid, { disabled: body.disabled });
    }
    if (body.resetTwoFactor) {
      await db.collection("totp_enrollments").doc(body.uid).delete();
    }

    await recordAuditLog({
      actorUid: auth.session.uid,
      actorEmail: auth.session.email,
      actorRole: auth.session.role,
      action: "users:update",
      resource: `admin_users/${body.uid}`,
      status: "success",
      diffSummary: JSON.stringify(patch),
      ip: auth.ip,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Update failed" },
      { status: 400 },
    );
  }
}
