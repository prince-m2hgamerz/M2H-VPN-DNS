import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "./firebase-admin";

/**
 * Updates monotonic revision markers read by `/api/client/policy` so mobile and
 * desktop clients reflect Admin changes immediately without polling full DBs.
 */
export async function bumpClientPolicyRevision(opts: {
  area: "servers" | "dns" | "config" | "manifest";
  deletedServerId?: string;
  restoredServerId?: string;
}): Promise<void> {
  const db = getAdminDb();
  const now = Date.now();
  const patch: Record<string, unknown> = {
    policy_revision: now,
    [`${opts.area}_revision`]: now,
    updated_at: new Date(now).toISOString(),
  };
  if (opts.deletedServerId) {
    patch.deleted_server_ids = FieldValue.arrayUnion(opts.deletedServerId);
  }
  if (opts.restoredServerId) {
    patch.deleted_server_ids = FieldValue.arrayRemove(opts.restoredServerId);
  }
  await db
    .collection("system_config")
    .doc("sync_state")
    .set(patch, { merge: true });
}
