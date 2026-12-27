"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Ban,
  CheckCircle2,
  ClipboardList,
  Database,
  FileCode2,
  FileLock2,
  FileText,
  Filter,
  Globe,
  HardDriveDownload,
  History,
  KeyRound,
  Laptop,
  LayoutDashboard,
  ListChecks,
  Lock,
  LogOut,
  Menu,
  Moon,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  Server,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Smartphone,
  Sun,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { ROLE_LABELS } from "@/lib/rbac";
import type { SessionClaims } from "@/lib/types";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_GROUPS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: "OVERVIEW",
    items: [{ href: "/", label: "Dashboard", icon: LayoutDashboard }],
  },
  {
    title: "INFRASTRUCTURE",
    items: [
      { href: "/infrastructure/servers", label: "VPN Servers", icon: Server },
      {
        href: "/infrastructure/locations",
        label: "Server Locations",
        icon: Globe,
      },
      {
        href: "/infrastructure/double-hop",
        label: "Double-Hop Routes",
        icon: Network,
      },
      {
        href: "/infrastructure/byos",
        label: "BYOS Overview",
        icon: FileLock2,
      },
    ],
  },
  {
    title: "DIRECTORY",
    items: [
      {
        href: "/directory/manifest",
        label: "Signed Manifest",
        icon: FileCode2,
      },
      {
        href: "/directory/history",
        label: "Manifest History",
        icon: History,
      },
      {
        href: "/directory/verification",
        label: "Signature Verification",
        icon: ShieldCheck,
      },
    ],
  },
  {
    title: "DNS SHIELD",
    items: [
      { href: "/dns/overview", label: "DNS Overview", icon: Shield },
      { href: "/dns/resolvers", label: "Resolvers", icon: Database },
      { href: "/dns/blocklists", label: "Blocklists", icon: Filter },
      { href: "/dns/rules", label: "Allowlist / Blocklist", icon: ListChecks },
    ],
  },
  {
    title: "APPLICATIONS",
    items: [
      {
        href: "/releases/android",
        label: "Android Releases",
        icon: Smartphone,
      },
      { href: "/releases/windows", label: "Windows Releases", icon: Laptop },
      { href: "/releases/feed", label: "Release Feed", icon: HardDriveDownload },
    ],
  },
  {
    title: "DEVICES",
    items: [
      { href: "/devices", label: "Connected Devices", icon: Smartphone },
      { href: "/devices/sessions", label: "Active Sessions", icon: Radio },
      {
        href: "/devices/stats",
        label: "Device Statistics",
        icon: Activity,
      },
    ],
  },
  {
    title: "DNS ANALYTICS",
    items: [
      { href: "/dns-analytics", label: "DNS Overview", icon: Activity },
      {
        href: "/dns-analytics/domains",
        label: "Domain Statistics",
        icon: Globe,
      },
      {
        href: "/dns-analytics/top-domains",
        label: "Top Requested Domains",
        icon: CheckCircle2,
      },
      { href: "/dns-analytics/blocked", label: "Blocked Domains", icon: Ban },
      {
        href: "/dns-analytics/performance",
        label: "DNS Performance",
        icon: Sliders,
      },
    ],
  },
  {
    title: "PRIVACY",
    items: [
      {
        href: "/privacy/consent",
        label: "Consent Management",
        icon: UserCheck,
      },
      { href: "/privacy/retention", label: "Data Retention", icon: FileText },
      {
        href: "/privacy/deletions",
        label: "Data Deletion Requests",
        icon: Trash2,
      },
    ],
  },
  {
    title: "SECURITY",
    items: [
      { href: "/security", label: "Security Center", icon: Lock },
      {
        href: "/security/integrity",
        label: "Integrity Checks",
        icon: KeyRound,
      },
      {
        href: "/security/events",
        label: "Security Events",
        icon: ShieldAlert,
      },
    ],
  },
  {
    title: "SYSTEM",
    items: [
      { href: "/system/config", label: "Configuration", icon: Sliders },
      { href: "/system/accounts", label: "Admin Accounts", icon: Users },
      { href: "/system/audit", label: "Audit Logs", icon: ClipboardList },
      { href: "/system/settings", label: "Settings", icon: Settings },
    ],
  },
];

export function AdminShell({
  session,
  onSignOut,
  children,
}: {
  session: SessionClaims;
  onSignOut: () => void;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [dark, setDark] = useState(true);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    document.documentElement.classList.toggle("light", !next);
  };

  const renderNav = (compact: boolean) => (
    <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Admin Navigation">
      {NAV_GROUPS.map((group) => (
        <div key={group.title}>
          {!compact ? (
            <p className="mb-1.5 px-2.5 font-mono text-[10px] font-semibold uppercase tracking-widest text-[var(--text-muted)]">
              {group.title}
            </p>
          ) : null}
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const active =
                item.href === "/"
                  ? pathname === "/"
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    title={compact ? item.label : undefined}
                    className={`flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text)]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    {!compact ? <span className="truncate">{item.label}</span> : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-[var(--bg)] text-[var(--text)]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden shrink-0 flex-col border-r border-[var(--border)] bg-[var(--bg-elevated)] transition-[width] duration-200 ease-out lg:sticky lg:top-0 lg:flex lg:h-screen lg:overflow-hidden ${
          collapsed ? "w-16" : "w-64"
        }`}
      >
        <div className="flex h-14 items-center justify-between border-b border-[var(--border)] px-3.5">
          <Link href="/" className="flex items-center gap-2.5 overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" width={28} height={28} alt="M.2.H" className="shrink-0" />
            {!collapsed ? (
              <div className="min-w-0">
                <p className="truncate text-xs font-bold tracking-tight text-[var(--text)]">
                  M.2.H Admin
                </p>
                <p className="truncate font-mono text-[10px] text-[var(--text-muted)]">
                  VPN &amp; DNS Control
                </p>
              </div>
            ) : null}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text)]"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>
        {renderNav(collapsed)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-72 flex-col border-r border-[var(--border)] bg-[var(--bg-elevated)]">
            <div className="flex h-14 items-center justify-between border-b border-[var(--border)] px-4">
              <div className="flex items-center gap-2.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/logo.png" width={26} height={26} alt="M.2.H" />
                <span className="text-sm font-bold text-[var(--text)]">
                  M.2.H Admin
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
                aria-label="Close navigation"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderNav(false)}
          </aside>
        </div>
      ) : null}

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="panel-glass sticky top-0 z-30 flex h-14 items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-md border border-[var(--border)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="hidden items-center gap-2 text-xs text-[var(--text-muted)] sm:flex">
              <span className="inline-block h-2 w-2 rounded-full bg-[var(--green)]" />
              <span className="font-mono">admin.m2hvpn.m2hwebsolution.in</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-lg border border-[var(--border)] p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text)]"
              aria-label="Toggle dark/light theme"
            >
              {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>

            <div className="hidden items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 sm:flex">
              <span className="text-xs font-medium text-[var(--text)]">
                {session.email}
              </span>
              <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--accent)]">
                {ROLE_LABELS[session.role]}
              </span>
              {session.twoFactorEnabled ? (
                <span className="rounded bg-[var(--green-soft)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--green)]">
                  2FA
                </span>
              ) : null}
            </div>

            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text)]"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6">
          <div key={pathname} className="saas-page-enter">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
