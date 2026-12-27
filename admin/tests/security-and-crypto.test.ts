import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  decryptServerSecret,
  deriveKeyId,
  encryptServerSecret,
  PUBLIC_TRUST_ROOTS,
  redactManifestForUi,
  signEd25519WithExpectedPublicKey,
  verifyEd25519Signature,
} from "../src/lib/crypto.ts";
import { normalizePrivateKey } from "../src/lib/firebase-admin.ts";
import { hasPermission } from "../src/lib/rbac.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..");

test("Ed25519 verifies live committed manifest.json + manifest.sig matching Rust root", () => {
  const manifestBytes = fs.readFileSync(
    path.join(REPO_ROOT, "public", "manifest.json"),
  );
  const sigText = fs
    .readFileSync(path.join(REPO_ROOT, "public", "manifest.sig"), "utf8")
    .trim();

  assert.equal(
    deriveKeyId(PUBLIC_TRUST_ROOTS.manifestPublicKeyHex),
    PUBLIC_TRUST_ROOTS.manifestKeyId,
  );
  assert.equal(
    verifyEd25519Signature(
      manifestBytes,
      sigText,
      PUBLIC_TRUST_ROOTS.manifestPublicKeyHex,
    ),
    true,
  );
  assert.equal(
    verifyEd25519Signature(
      Buffer.from("tampered"),
      sigText,
      PUBLIC_TRUST_ROOTS.manifestPublicKeyHex,
    ),
    false,
  );
});

test("Ed25519 verifies live committed version.json + version.sig matching Rust integrity root", () => {
  const versionBytes = fs.readFileSync(path.join(REPO_ROOT, "version.json"));
  const sigText = fs
    .readFileSync(path.join(REPO_ROOT, "version.sig"), "utf8")
    .trim();

  assert.equal(
    verifyEd25519Signature(
      versionBytes,
      sigText,
      PUBLIC_TRUST_ROOTS.versionPublicKeyHex,
    ),
    true,
  );
});

test("redactManifestForUi removes all sensitive credentials while preserving metadata", () => {
  const raw = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "public", "manifest.json"), "utf8"),
  );
  const redacted = redactManifestForUi(raw);
  const serialized = JSON.stringify(redacted);

  assert.ok(redacted.total_locations > 0);
  assert.ok(redacted.total_nodes > 0);
  assert.equal(serialized.includes("reality_public_key"), false);
  assert.equal(serialized.includes("reality_short_id"), false);
  assert.equal(serialized.includes('"password"'), false);
  assert.equal(serialized.includes('"uuid"'), false);
});

test("signEd25519WithExpectedPublicKey refuses mismatched seed", () => {
  const fakeSeed = "00".repeat(32);
  assert.throws(
    () =>
      signEd25519WithExpectedPublicKey(
        "test",
        fakeSeed,
        PUBLIC_TRUST_ROOTS.manifestPublicKeyHex,
      ),
    /does not match embedded M\.2\.H trust root/,
  );
});

test("AES-256-GCM server secret encryption round-trips cleanly", () => {
  process.env.ADMIN_SESSION_SECRET = "a".repeat(64);
  const envelope = encryptServerSecret('{"uuid":"secret-uuid"}');
  assert.equal(envelope.includes("secret-uuid"), false);
  assert.equal(decryptServerSecret(envelope), '{"uuid":"secret-uuid"}');
});

test("RBAC matrix enforces strict role boundaries", () => {
  assert.equal(hasPermission("readonly_admin", "dashboard:read"), true);
  assert.equal(hasPermission("readonly_admin", "manifest:sign_publish"), false);
  assert.equal(hasPermission("release_manager", "releases:publish"), true);
  assert.equal(hasPermission("release_manager", "servers:write"), false);
  assert.equal(hasPermission("infra_admin", "servers:write"), true);
  assert.equal(hasPermission("security_admin", "security:write"), true);
  assert.equal(hasPermission("super_admin", "users:manage"), true);
});

test("normalizePrivateKey repairs quoted, double-escaped, and single-line PEM values", () => {
  const { privateKey } = crypto.generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
  });
  const validPem = privateKey
    .export({ type: "pkcs8", format: "pem" })
    .toString();

  // Case 1: Surrounded by JSON quotes with escaped \n
  const quotedEscaped = `"${validPem.replace(/\n/g, "\\n")}"`;
  // Case 2: JSON property line copied directly
  const jsonLine = `"private_key": ${quotedEscaped},`;
  // Case 3: Single-line with spaces replacing newlines
  const singleLine = validPem.replace(/\n/g, " ");

  for (const variant of [validPem, quotedEscaped, jsonLine, singleLine]) {
    const normalized = normalizePrivateKey(variant);
    assert.ok(normalized);
    assert.doesNotThrow(() => crypto.createPrivateKey(normalized));
  }
});
