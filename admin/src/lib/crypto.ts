import crypto from "node:crypto";
import zlib from "node:zlib";
import type { RedactedManifest, RedactedNodeEntry } from "./types";

export const PUBLIC_TRUST_ROOTS = {
  officialOrigin: "https://m2hvpn.m2hwebsolution.in",
  manifestPublicKeyHex:
    "bf159a0366a4f38ce0cc1a8d02a1030956b324f2551e085074f73a19b355f204",
  manifestKeyId: "659b74f4033d1642",
  versionPublicKeyHex:
    "f7116b5e2e8594ad00a4980437f12b1d484ffab48ce09295d82b69bdb724712d",
  androidCertSha256:
    "b8e94055d6dbad2d9b14a411bff74febef1e65b682db64d8ac11eeba0e55df76",
  socialsSealHex:
    "9585e2037fc850c6fe790009fd70cb0a080162ff5372e222555e507cd7c52694",
} as const;

const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");
const ED25519_PKCS8_PREFIX = Buffer.from(
  "302e020100300506032b657004220420",
  "hex",
);

export function sha256Hex(data: Buffer | string): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

export function deriveKeyId(publicKeyHex: string): string {
  const pubBytes = Buffer.from(publicKeyHex.trim(), "hex");
  return crypto.createHash("sha256").update(pubBytes).digest("hex").slice(0, 16);
}

export function verifyEd25519Signature(
  payload: Buffer | string,
  signatureBase64: string,
  publicKeyHex: string,
): boolean {
  try {
    const pubBytes = Buffer.from(publicKeyHex.trim(), "hex");
    if (pubBytes.length !== 32) return false;
    const sigBytes = Buffer.from(signatureBase64.trim(), "base64");
    if (sigBytes.length !== 64) return false;
    const spki = Buffer.concat([ED25519_SPKI_PREFIX, pubBytes]);
    const key = crypto.createPublicKey({ key: spki, format: "der", type: "spki" });
    const data = typeof payload === "string" ? Buffer.from(payload, "utf8") : payload;
    return crypto.verify(null, data, key, sigBytes);
  } catch {
    return false;
  }
}

export function signEd25519WithExpectedPublicKey(
  payload: Buffer | string,
  seedHex: string,
  expectedPublicKeyHex: string,
): { signatureBase64: string; keyId: string; publicKeyHex: string } {
  const seedBytes = Buffer.from(seedHex.trim(), "hex");
  if (seedBytes.length !== 32) {
    throw new Error("Ed25519 signing seed must be 32 bytes (64 hex chars).");
  }
  const pkcs8 = Buffer.concat([ED25519_PKCS8_PREFIX, seedBytes]);
  const privKey = crypto.createPrivateKey({
    key: pkcs8,
    format: "der",
    type: "pkcs8",
  });
  const pubDer = crypto
    .createPublicKey(privKey)
    .export({ format: "der", type: "spki" }) as Buffer;
  const derivedPubHex = pubDer.subarray(ED25519_SPKI_PREFIX.length).toString("hex");
  if (derivedPubHex.toLowerCase() !== expectedPublicKeyHex.trim().toLowerCase()) {
    throw new Error(
      `Signing seed public key (${derivedPubHex}) does not match embedded M.2.H trust root (${expectedPublicKeyHex}).`,
    );
  }

  const data = typeof payload === "string" ? Buffer.from(payload, "utf8") : payload;
  const sig = crypto.sign(null, data, privKey);
  const signatureBase64 = sig.toString("base64");

  if (!verifyEd25519Signature(data, signatureBase64, expectedPublicKeyHex)) {
    throw new Error("Self-verification of generated Ed25519 signature failed.");
  }

  return {
    signatureBase64,
    keyId: deriveKeyId(derivedPubHex),
    publicKeyHex: derivedPubHex,
  };
}

export function gzipDeterministic(payload: Buffer | string): Buffer {
  const buf = typeof payload === "string" ? Buffer.from(payload, "utf8") : payload;
  return zlib.gzipSync(buf, { level: 9 });
}

export function hashIpAddress(ip: string): string {
  const salt = process.env.ADMIN_SESSION_SECRET || "m2h-ip-hash-default";
  return sha256Hex(`${salt}:${ip}`).slice(0, 16);
}

function getEncryptionKey(): Buffer {
  const raw = process.env.ADMIN_SESSION_SECRET || "";
  if (raw.length >= 64 && /^[0-9a-fA-F]+$/.test(raw)) {
    return Buffer.from(raw.slice(0, 64), "hex");
  }
  return crypto.createHash("sha256").update(raw || "dev-ephemeral-secret").digest();
}

export function encryptServerSecret(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64")}.${tag.toString("base64")}.${encrypted.toString("base64")}`;
}

export function decryptServerSecret(ciphertext: string): string {
  const parts = ciphertext.split(".");
  if (parts.length !== 3) throw new Error("Invalid sealed secret envelope.");
  const [ivB64, tagB64, dataB64] = parts;
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(ivB64, "base64"),
  );
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

const SENSITIVE_CONFIG_KEYS = new Set([
  "password",
  "uuid",
  "private_key",
  "reality_public_key",
  "reality_short_id",
  "pre_shared_key",
  "secret",
  "token",
]);

export function redactManifestForUi(rawJson: unknown): RedactedManifest {
  const doc = rawJson as Record<string, unknown>;
  const rawLocs = Array.isArray(doc?.locations) ? doc.locations : [];

  const locations = rawLocs.map((locRaw) => {
    const loc = locRaw as Record<string, unknown>;
    const rawNodes = Array.isArray(loc?.nodes) ? loc.nodes : [];
    const nodes: RedactedNodeEntry[] = rawNodes.map((nodeRaw) => {
      const n = nodeRaw as Record<string, unknown>;
      const cfg = (n.config && typeof n.config === "object"
        ? n.config
        : {}) as Record<string, unknown>;
      const hasCredentials = Object.keys(cfg).some((k) =>
        SENSITIVE_CONFIG_KEYS.has(k),
      );

      return {
        id: String(n.id ?? ""),
        host: String(n.host ?? ""),
        port: Number(n.port ?? 0),
        protocol: String(n.protocol ?? "vless_reality") as RedactedNodeEntry["protocol"],
        display_name: String(n.display_name ?? ""),
        credential_hash: String(n.credential_hash ?? ""),
        latency_ms: Number(n.latency_ms ?? 0),
        ci_latency_ms: n.ci_latency_ms !== undefined ? Number(n.ci_latency_ms) : undefined,
        median_rtt_ms: n.median_rtt_ms !== undefined ? Number(n.median_rtt_ms) : undefined,
        jitter_ms: Number(n.jitter_ms ?? 0),
        uptime_ratio: Number(n.uptime_ratio ?? 0),
        packet_stability: Number(n.packet_stability ?? 0),
        quality_score: Number(n.quality_score ?? 0),
        throughput_kbps:
          n.throughput_kbps !== undefined ? Number(n.throughput_kbps) : undefined,
        stealth_capable: Boolean(n.stealth_capable),
        exit_ip: n.exit_ip ? String(n.exit_ip) : undefined,
        verified_at: Number(n.verified_at ?? 0),
        transport: n.transport ? String(n.transport) : undefined,
        asn_group: n.asn_group ? String(n.asn_group) : undefined,
        tspu_throttled_asn: Boolean(n.tspu_throttled_asn),
        config_summary: {
          has_credentials: hasCredentials,
          sni: cfg.sni ? String(cfg.sni) : undefined,
          tls: cfg.tls !== undefined ? Boolean(cfg.tls) : undefined,
          network: cfg.network ? String(cfg.network) : undefined,
          flow: cfg.flow ? String(cfg.flow) : undefined,
          fingerprint: cfg.fingerprint ? String(cfg.fingerprint) : undefined,
          method: cfg.method ? String(cfg.method) : undefined,
        },
      };
    });

    return {
      country_code: String(loc.country_code ?? ""),
      country_name: String(loc.country_name ?? ""),
      city: String(loc.city ?? ""),
      tier: String(loc.tier ?? "tier1") as RedactedManifest["locations"][number]["tier"],
      nodes,
    };
  });

  return {
    schema_version: Number(doc?.schema_version ?? 1),
    generated_at: Number(doc?.generated_at ?? 0),
    expires_at: Number(doc?.expires_at ?? 0),
    key_id: String(doc?.key_id ?? ""),
    total_locations: Number(doc?.total_locations ?? locations.length),
    total_nodes: Number(
      doc?.total_nodes ??
        locations.reduce((acc, l) => acc + l.nodes.length, 0),
    ),
    locations,
  };
}
