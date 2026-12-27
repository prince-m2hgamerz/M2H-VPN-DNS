import type { AdminRole } from "./types";

export type AdminPermission =
  | "dashboard:read"
  | "servers:read"
  | "servers:write"
  | "manifest:read"
  | "manifest:sign_publish"
  | "manifest:rollback"
  | "dns:read"
  | "dns:write"
  | "releases:read"
  | "releases:publish"
  | "security:read"
  | "security:write"
  | "devices:read"
  | "devices:revoke"
  | "privacy:read"
  | "privacy:write"
  | "config:read"
  | "config:write"
  | "users:read"
  | "users:manage"
  | "audit:read";

const ROLE_PERMISSIONS: Record<AdminRole, ReadonlySet<AdminPermission>> = {
  super_admin: new Set<AdminPermission>([
    "dashboard:read",
    "servers:read",
    "servers:write",
    "manifest:read",
    "manifest:sign_publish",
    "manifest:rollback",
    "dns:read",
    "dns:write",
    "releases:read",
    "releases:publish",
    "security:read",
    "security:write",
    "devices:read",
    "devices:revoke",
    "privacy:read",
    "privacy:write",
    "config:read",
    "config:write",
    "users:read",
    "users:manage",
    "audit:read",
  ]),
  infra_admin: new Set<AdminPermission>([
    "dashboard:read",
    "servers:read",
    "servers:write",
    "manifest:read",
    "manifest:sign_publish",
    "dns:read",
    "dns:write",
    "devices:read",
    "config:read",
    "config:write",
    "audit:read",
  ]),
  security_admin: new Set<AdminPermission>([
    "dashboard:read",
    "servers:read",
    "manifest:read",
    "manifest:rollback",
    "dns:read",
    "security:read",
    "security:write",
    "devices:read",
    "devices:revoke",
    "privacy:read",
    "privacy:write",
    "config:read",
    "users:read",
    "audit:read",
  ]),
  release_manager: new Set<AdminPermission>([
    "dashboard:read",
    "releases:read",
    "releases:publish",
    "security:read",
    "config:read",
    "audit:read",
  ]),
  readonly_admin: new Set<AdminPermission>([
    "dashboard:read",
    "servers:read",
    "manifest:read",
    "dns:read",
    "releases:read",
    "security:read",
    "devices:read",
    "privacy:read",
    "config:read",
    "audit:read",
  ]),
};

export function hasPermission(
  role: AdminRole,
  permission: AdminPermission,
): boolean {
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}

export const ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: "Super Admin",
  infra_admin: "Infrastructure Admin",
  security_admin: "Security Admin",
  release_manager: "Release Manager",
  readonly_admin: "Read-only Admin",
};

export const HIGH_PRIVILEGE_ACTIONS = new Set<string>([
  "manifest:sign_publish",
  "manifest:rollback",
  "releases:publish",
  "servers:disable_production",
  "security:rotate_key",
  "security:critical_change",
]);
