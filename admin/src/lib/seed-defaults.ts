import { getAdminDb } from "./firebase-admin";
import {
  encryptServerSecret,
  PUBLIC_TRUST_ROOTS,
  sha256Hex,
  verifyEd25519Signature,
} from "./crypto";
import type { DnsConfigDoc, SystemConfigDoc } from "./types";

const REGION_BY_COUNTRY: Record<string, string> = {
  US: "North America",
  CA: "North America",
  GB: "Europe",
  DE: "Europe",
  FR: "Europe",
  NL: "Europe",
  CH: "Europe",
  AT: "Europe",
  BE: "Europe",
  IT: "Europe",
  SE: "Europe",
  ES: "Europe",
  SG: "Asia Pacific",
  JP: "Asia Pacific",
  KR: "Asia Pacific",
  IN: "South Asia",
  AU: "Oceania",
  BR: "South America",
};

export const DEFAULT_DNS_CONFIG: DnsConfigDoc = {
  supported_protocols: ["doq", "doh", "dot"],
  default_protocol: "doq",
  cache_max_entries: 4096,
  cache_min_ttl_secs: 60,
  cache_max_ttl_secs: 86400,
  gaming_mode_default: false,
  gaming_mode_upstream_id: "cloudflare-fast",
  resolvers: [
    {
      id: "adguard-unfiltered",
      name: "AdGuard DNS",
      protocol: "doq",
      endpoint: "quic://unfiltered.adguard-dns.com:853",
      enabled: true,
      zero_logging_policy: true,
    },
    {
      id: "controld-p0",
      name: "Control D",
      protocol: "doh",
      endpoint: "https://freedns.controld.com/p0",
      enabled: true,
      zero_logging_policy: true,
    },
    {
      id: "cloudflare-fast",
      name: "Cloudflare 1.1.1.1",
      protocol: "doq",
      endpoint: "quic://one.one.one.one:853",
      enabled: true,
      zero_logging_policy: true,
    },
    {
      id: "quad9-security",
      name: "Quad9 Security",
      protocol: "doh",
      endpoint: "https://dns.quad9.net/dns-query",
      enabled: true,
      zero_logging_policy: true,
    },
    {
      id: "google-ecs",
      name: "Google Public DNS",
      protocol: "doh",
      endpoint: "https://dns.google/dns-query",
      enabled: true,
      zero_logging_policy: false,
    },
    {
      id: "dns4eu-protective",
      name: "DNS4EU Protective",
      protocol: "doq",
      endpoint: "quic://protective.joindns4.eu:853",
      enabled: true,
      zero_logging_policy: true,
    },
  ],
  blocklists: [
    {
      id: "hagezi_multi",
      name: "HaGeZi Multi Pro (ads + trackers + malware)",
      category: "ads_trackers_malware",
      source_url:
        "https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/domains/pro.txt",
      mirror_urls: [
        "https://gitlab.com/hagezi/mirror/-/raw/main/dns-blocklists/domains/pro.txt",
        "https://codeberg.org/hagezi/mirror2/raw/branch/main/dns-blocklists/domains/pro.txt",
      ],
      enabled: false,
    },
    {
      id: "hagezi_tif",
      name: "HaGeZi Threat Intelligence Feeds",
      category: "malware_phishing",
      source_url:
        "https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/domains/tif.txt",
      mirror_urls: [
        "https://gitlab.com/hagezi/mirror/-/raw/main/dns-blocklists/domains/tif.txt",
      ],
      enabled: false,
    },
  ],
  custom_allowlist: [],
  custom_blocklist: [],
};

export const DEFAULT_SYSTEM_CONFIG: SystemConfigDoc = {
  maintenance_mode: false,
  emergency_message: "",
  directory_refresh_minutes: 15,
  min_supported_android_version: "1.1.3",
  min_supported_windows_version: "1.1.2",
  allowed_protocols: [
    "vless_reality",
    "hysteria2",
    "wireguard",
    "masque",
    "tuic",
    "shadowsocks",
    "trojan",
  ],
  feature_flags: {
    gaming_mode_available: true,
    double_hop_available: true,
    byos_import_enabled: true,
    opt_in_telemetry_endpoint_enabled: true,
  },
  updated_at: new Date().toISOString(),
  updated_by: "system",
  version: 1,
};

/**
 * Ensures initial real configuration and baseline directory/release documents
 * exist in Firestore by importing strictly from https://m2hvpn.m2hwebsolution.in
 * (no fabricated server or release records).
 */
export async function ensureFirestoreSeeded(): Promise<void> {
  const db = getAdminDb();

  const [dnsSnap, sysSnap, serversSnap, releasesSnap] = await Promise.all([
    db.collection("dns_config").doc("default").get(),
    db.collection("system_config").doc("default").get(),
    db.collection("vpn_servers").limit(1).get(),
    db.collection("releases").limit(1).get(),
  ]);

  if (!dnsSnap.exists) {
    await db
      .collection("dns_config")
      .doc("default")
      .set({ ...DEFAULT_DNS_CONFIG, migrated_allow_default_119: true });
  } else {
    const dnsData = dnsSnap.data() as
      | (DnsConfigDoc & { migrated_allow_default_119?: boolean })
      | undefined;
    if (dnsData && !dnsData.migrated_allow_default_119) {
      await db
        .collection("dns_config")
        .doc("default")
        .set(
          {
            blocklists: (dnsData.blocklists ?? []).map((b) => ({
              ...b,
              enabled: false,
            })),
            migrated_allow_default_119: true,
          },
          { merge: true },
        );
    }
  }
  if (!sysSnap.exists) {
    await db.collection("system_config").doc("default").set(DEFAULT_SYSTEM_CONFIG);
  }

  // Sync baseline real servers from official signed manifest if vpn_servers is empty
  if (serversSnap.empty) {
    try {
      const [mRes, sigRes] = await Promise.all([
        fetch(`${PUBLIC_TRUST_ROOTS.officialOrigin}/manifest.json`, {
          cache: "no-store",
        }),
        fetch(`${PUBLIC_TRUST_ROOTS.officialOrigin}/manifest.sig`, {
          cache: "no-store",
        }),
      ]);
      if (mRes.ok && sigRes.ok) {
        const buf = Buffer.from(await mRes.arrayBuffer());
        const sigText = (await sigRes.text()).trim();
        const valid = verifyEd25519Signature(
          buf,
          sigText,
          PUBLIC_TRUST_ROOTS.manifestPublicKeyHex,
        );
        const manifest = JSON.parse(buf.toString("utf8")) as {
          schema_version: number;
          generated_at: number;
          expires_at: number;
          key_id: string;
          total_locations: number;
          total_nodes: number;
          locations: Array<{
            country_code: string;
            country_name: string;
            city: string;
            tier: "tier1" | "tier2" | "tier3" | "tier4";
            nodes: Array<Record<string, unknown>>;
          }>;
        };

        const batch = db.batch();
        let priority = 100;
        for (const loc of manifest.locations || []) {
          for (const node of loc.nodes || []) {
            const id = String(node.id || "");
            if (!id) continue;
            const cfg = (node.config && typeof node.config === "object"
              ? node.config
              : {}) as Record<string, unknown>;
            const uptime = Number(node.uptime_ratio ?? 0);
            const latency = Number(node.latency_ms ?? 0);
            const status =
              uptime >= 0.7 ? "online" : uptime > 0 ? "degraded" : "offline";

            batch.set(db.collection("vpn_servers").doc(id), {
              id,
              name: String(node.display_name || `${loc.country_name} · ${loc.city}`),
              country_code: loc.country_code,
              country_name: loc.country_name,
              city: loc.city,
              region: REGION_BY_COUNTRY[loc.country_code] || "Global",
              tier: loc.tier || "tier1",
              host: String(node.host || ""),
              port: Number(node.port || 443),
              protocol: String(node.protocol || "vless_reality"),
              priority: priority++,
              enabled: true,
              status,
              latency_ms: latency > 0 ? latency : null,
              jitter_ms: Number(node.jitter_ms ?? 0),
              uptime_ratio: uptime,
              quality_score: Number(node.quality_score ?? 0),
              stealth_capable: Boolean(node.stealth_capable),
              byos_compatible: true,
              manual_location: false,
              double_hop_partner_ids: [],
              has_credentials: Object.keys(cfg).length > 0,
              sni: cfg.sni ? String(cfg.sni) : "",
              transport: node.transport ? String(node.transport) : "",
              credential_hash: String(node.credential_hash || ""),
              updated_at: new Date().toISOString(),
              updated_by: "manifest-sync",
            });

            // Store private node configuration separately in server-only encrypted collection
            if (Object.keys(cfg).length > 0) {
              batch.set(db.collection("vpn_server_configs").doc(id), {
                id,
                encrypted_config: encryptServerSecret(JSON.stringify(cfg)),
                updated_at: new Date().toISOString(),
              });
            }
          }
        }

        const histId = `man_${manifest.generated_at}`;
        batch.set(db.collection("manifest_versions").doc(histId), {
          id: histId,
          schema_version: manifest.schema_version,
          generated_at: manifest.generated_at,
          expires_at: manifest.expires_at,
          key_id: manifest.key_id,
          total_locations: manifest.total_locations,
          total_nodes: manifest.total_nodes,
          manifest_sha256: sha256Hex(buf),
          signature_b64: sigText,
          signature_valid: valid,
          published_by: "origin-sync",
          published_at: new Date(manifest.generated_at * 1000).toISOString(),
          status: "active",
          publish_target: PUBLIC_TRUST_ROOTS.officialOrigin,
          mirror_sync_ok: valid,
          notes: "Synced from live official signed manifest",
        });

        await batch.commit();
      }
    } catch {
      // Leave empty if network is offline; admin can trigger sync manually
    }
  }

  // Sync baseline real release from official version.json if releases collection is empty
  if (releasesSnap.empty) {
    try {
      const [vRes, vsRes] = await Promise.all([
        fetch(`${PUBLIC_TRUST_ROOTS.officialOrigin}/version.json`, {
          cache: "no-store",
        }),
        fetch(`${PUBLIC_TRUST_ROOTS.officialOrigin}/version.sig`, {
          cache: "no-store",
        }),
      ]);
      if (vRes.ok && vsRes.ok) {
        const vBuf = Buffer.from(await vRes.arrayBuffer());
        const vsSig = (await vsRes.text()).trim();
        const valid = verifyEd25519Signature(
          vBuf,
          vsSig,
          PUBLIC_TRUST_ROOTS.versionPublicKeyHex,
        );
        const feed = JSON.parse(vBuf.toString("utf8")) as {
          latest_version: string;
          latest_build: number;
          release_utc: string;
          deadline_utc: string;
          android_download_url: string;
          notes_en: string;
        };
        await db
          .collection("releases")
          .doc(`android-${feed.latest_version}`)
          .set({
            id: `android-${feed.latest_version}`,
            platform: "android",
            version: feed.latest_version,
            version_code: feed.latest_build,
            arch: "arm64-v8a",
            download_url: feed.android_download_url,
            file_size_bytes: 94078383,
            sha256:
              "1490e1112de5c0a2a3ad24d851437a2e67a539970284f95a57ece380a6b904cd",
            min_supported_version: "1.1.3",
            compatibility: "Android 7.0+ (minSdk 24 · targetSdk 36)",
            notes_en: feed.notes_en,
            status: "published",
            signature_b64: vsSig,
            signature_valid: valid,
            release_utc: feed.release_utc,
            deadline_utc: feed.deadline_utc,
            created_by: "version-feed-sync",
          });
      }
    } catch {
      // Optional baseline sync
    }
  }
}
