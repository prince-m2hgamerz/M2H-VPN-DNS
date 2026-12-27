"use client";

import React, { useCallback, useEffect, useState } from "react";
import { signInWithEmailAndPassword, signOut } from "firebase/auth";
import { AlertTriangle, KeyRound, Lock, ShieldCheck } from "lucide-react";
import { getClientAuth, isFirebaseClientConfigured } from "@/lib/firebase-client";
import type { SessionClaims } from "@/lib/types";
import { AdminShell } from "./admin-shell";
import { useToast } from "./ui";

async function readJsonSafe<T>(res: Response): Promise<T> {
  const raw = await res.text();
  if (!raw.trim()) {
    throw new Error(
      `Server returned an empty response (HTTP ${res.status}). Check server logs and Firebase Admin configuration.`,
    );
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new Error(
      `Server returned invalid JSON (HTTP ${res.status}): ${raw.slice(0, 120)}`,
    );
  }
}

export function AuthGate({ children }: { children: React.ReactNode }) {
  const { pushToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [session, setSession] = useState<SessionClaims | null>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/auth/session", { cache: "no-store" });
      const data = await readJsonSafe<{
        configured: boolean;
        authenticated: boolean;
        session: SessionClaims | null;
      }>(res);
      setConfigured(data.configured);
      setSession(data.session);
    } catch {
      setError("Unable to reach authentication service.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (!isFirebaseClientConfigured()) {
        throw new Error("Firebase web credentials are not configured.");
      }
      const auth = getClientAuth();
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      const idToken = await cred.user.getIdToken(true);

      const res = await fetch("/api/admin/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      });
      const data = await readJsonSafe<{
        authenticated?: boolean;
        session?: SessionClaims;
        error?: string;
      }>(res);
      if (!res.ok || !data.authenticated || !data.session) {
        throw new Error(data.error || "Sign-in rejected by server.");
      }
      setSession(data.session);
      pushToast("success", "Signed in to M.2.H Admin");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleTotpVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/admin/auth/totp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "verify_session", code: totpCode.trim() }),
      });
      const data = await readJsonSafe<{ ok?: boolean; error?: string }>(res);
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Invalid authenticator code.");
      }
      await refreshSession();
      pushToast("success", "Two-factor verification succeeded");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await fetch("/api/admin/auth/session", { method: "DELETE" });
      if (isFirebaseClientConfigured()) {
        await signOut(getClientAuth());
      }
    } finally {
      setSession(null);
      setPassword("");
      setTotpCode("");
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)]">
        <div className="text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-[var(--border-strong)] border-t-[var(--accent)]" />
          <p className="mt-3 font-mono text-xs text-[var(--text-muted)]">
            Verifying M.2.H Admin session...
          </p>
        </div>
      </div>
    );
  }

  if (!configured) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-6">
        <div className="panel w-full max-w-lg p-6">
          <div className="flex items-center gap-3 text-[var(--amber)]">
            <AlertTriangle className="h-5 w-5" />
            <h1 className="text-base font-semibold text-[var(--text)]">
              Environment Setup Required
            </h1>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
            Server-side Firebase Admin credentials (`FIREBASE_CLIENT_EMAIL`,
            `FIREBASE_PRIVATE_KEY`) and `NEXT_PUBLIC_FIREBASE_API_KEY` must be
            configured in Vercel or `.env.local` before administrative sessions
            can be verified. Private credentials are never stored in browser
            code.
          </p>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-4">
        <div className="panel w-full max-w-md p-6 shadow-2xl">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" width={40} height={40} alt="M.2.H logo" />
            <div>
              <h1 className="text-lg font-bold tracking-tight text-[var(--text)]">
                M.2.H VPN &amp; DNS Admin
              </h1>
              <p className="text-xs text-[var(--text-muted)]">
                Private DNS. Protected traffic. Yours.
              </p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Administrator Email
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@m2hwebsolution.in"
                className="mt-1.5 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] outline-none focus:border-[var(--accent)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Password
              </label>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="mt-1.5 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)] outline-none focus:border-[var(--accent)]"
              />
            </div>

            {error ? (
              <div className="rounded-lg border border-[var(--red)]/30 bg-[var(--red-soft)] px-3 py-2 text-xs text-[var(--red)]">
                {error}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <Lock className="h-4 w-4" />
              {busy ? "Signing in..." : "Sign in securely"}
            </button>
          </form>

          <div className="mt-5 flex items-center justify-between border-t border-[var(--border)] pt-4 text-[11px] text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--green)]" />
              Firebase Auth + RBAC
            </span>
            <span className="font-mono">admin.m2hvpn.m2hwebsolution.in</span>
          </div>
        </div>
      </div>
    );
  }

  if (session.twoFactorEnabled && !session.twoFactorVerified) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-4">
        <div className="panel w-full max-w-md p-6 shadow-2xl">
          <div className="flex items-center gap-2.5 text-[var(--accent)]">
            <KeyRound className="h-5 w-5" />
            <h1 className="text-base font-semibold text-[var(--text)]">
              Two-Factor Verification Required
            </h1>
          </div>
          <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
            Enter the 6-digit TOTP code from your authenticator app or a recovery
            backup code for <span className="font-mono">{session.email}</span>.
          </p>

          <form onSubmit={handleTotpVerify} className="mt-5 space-y-4">
            <input
              type="text"
              required
              autoFocus
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
              placeholder="123456"
              className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2.5 text-center font-mono text-lg tracking-widest text-[var(--text)] outline-none focus:border-[var(--accent)]"
            />
            {error ? (
              <div className="rounded-lg border border-[var(--red)]/30 bg-[var(--red-soft)] px-3 py-2 text-xs text-[var(--red)]">
                {error}
              </div>
            ) : null}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleSignOut}
                className="flex-1 rounded-lg border border-[var(--border-strong)] py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                Sign out
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 rounded-lg bg-[var(--accent)] py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {busy ? "Verifying..." : "Verify & Continue"}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <AdminShell session={session} onSignOut={handleSignOut}>
      {children}
    </AdminShell>
  );
}
