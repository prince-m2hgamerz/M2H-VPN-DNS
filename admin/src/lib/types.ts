export type AdminRole =
  | "super_admin"
  | "infra_admin"
  | "security_admin"
  | "release_manager"
  | "readonly_admin";

export type ProtocolKind =
  | "masque"
  | "wireguard"
  | "vless_reality"
  | "hysteria2"
  | "tuic"
  | "shadowsocks"
  | "trojan"
  | "openvpn_vpngate";

export type LocationTier = "tier1" | "tier2" | "tier3" | "tier4";

export interface AdminUserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: AdminRole;
  twoFactorEnabled: boolean;
  disabled: boolean;
  lastLoginAt?: string | null;
  createdAt: string;
}

export interface SessionClaims {
  uid: string;
  email: string;
  displayName: string;
  role: AdminRole;
  twoFactorEnabled: boolean;
  twoFactorVerified: boolean;
  sessionId: string;
}

export interface RedactedNodeEntry {
  id: string;
  host: string;
  port: number;
  protocol: ProtocolKind;
  display_name: string;
  credential_hash: string;
  latency_ms: number;
  ci_latency_ms?: number;
  median_rtt_ms?: number;
  jitter_ms: number;
  uptime_ratio: number;
  packet_stability: number;
  quality_score: number;
  throughput_kbps?: number;
  stealth_capable?: boolean;
  exit_ip?: string;
  verified_at: number;
  transport?: string;
  asn_group?: string;
  tspu_throttled_asn?: boolean;
  enabled?: boolean;
  priority?: number;
  config_summary: {
    has_credentials: boolean;
    sni?: string;
    tls?: boolean;
    network?: string;
    flow?: string;
    fingerprint?: string;
    method?: string;
  };
}

export interface RedactedLocationGroup {
  country_code: string;
  country_name: string;
  city: string;
  tier: LocationTier;
  nodes: RedactedNodeEntry[];
}

export interface RedactedManifest {
  schema_version: number;
  generated_at: number;
  expires_at: number;
  key_id: string;
  total_locations: number;
  total_nodes: number;
  locations: RedactedLocationGroup[];
}

export interface VpnServerRecord {
  id: string;
  name: string;
  country_code: string;
  country_name: string;
  city: string;
  region: string;
  tier: LocationTier;
  host: string;
  port: number;
  protocol: ProtocolKind;
  priority: number;
  enabled: boolean;
  status: "online" | "degraded" | "offline" | "maintenance";
  latency_ms: number | null;
  jitter_ms: number | null;
  uptime_ratio: number | null;
  quality_score: number | null;
  stealth_capable: boolean;
  byos_compatible: boolean;
  manual_location: boolean;
  double_hop_partner_ids: string[];
  has_credentials: boolean;
  sni?: string;
  transport?: string;
  updated_at: string;
  updated_by: string;
}

export interface ManifestVersionRecord {
  id: string;
  schema_version: number;
  generated_at: number;
  expires_at: number;
  key_id: string;
  total_locations: number;
  total_nodes: number;
  manifest_sha256: string;
  signature_b64: string;
  signature_valid: boolean;
  published_by: string;
  published_at: string;
  status: "active" | "archived" | "rolled_back";
  publish_target: string;
  mirror_sync_ok: boolean;
  notes?: string;
}

export interface ReleaseRecord {
  id: string;
  platform: "android" | "windows" | "macos";
  version: string;
  version_code: number;
  arch: string;
  download_url: string;
  file_size_bytes: number;
  sha256: string;
  min_supported_version: string;
  compatibility: string;
  notes_en: string;
  status: "draft" | "published" | "deprecated";
  signature_b64?: string;
  signature_valid?: boolean;
  release_utc: string;
  deadline_utc: string;
  created_by: string;
}

export interface DnsConfigDoc {
  supported_protocols: ("doh" | "dot" | "doq")[];
  default_protocol: "doh" | "dot" | "doq";
  cache_max_entries: number;
  cache_min_ttl_secs: number;
  cache_max_ttl_secs: number;
  gaming_mode_default: boolean;
  gaming_mode_upstream_id: string;
  resolvers: Array<{
    id: string;
    name: string;
    protocol: "doh" | "dot" | "doq";
    endpoint: string;
    enabled: boolean;
    zero_logging_policy: boolean;
  }>;
  blocklists: Array<{
    id: string;
    name: string;
    category: string;
    source_url: string;
    mirror_urls: string[];
    enabled: boolean;
  }>;
  custom_allowlist: string[];
  custom_blocklist: string[];
}

export interface SystemConfigDoc {
  maintenance_mode: boolean;
  emergency_message: string;
  directory_refresh_minutes: number;
  min_supported_android_version: string;
  min_supported_windows_version: string;
  allowed_protocols: ProtocolKind[];
  feature_flags: {
    gaming_mode_available: boolean;
    double_hop_available: boolean;
    byos_import_enabled: boolean;
    opt_in_telemetry_endpoint_enabled: boolean;
  };
  updated_at: string;
  updated_by: string;
  version: number;
}

export interface AuditLogEntry {
  id: string;
  actor_uid: string;
  actor_email: string;
  actor_role: AdminRole;
  action: string;
  resource: string;
  status: "success" | "denied" | "error";
  diff_summary: string;
  ip_hash: string;
  timestamp: string;
}

export interface SecurityEventEntry {
  id: string;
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
  resolved: boolean;
  created_at: string;
}

export interface DeviceRecord {
  device_id: string;
  platform: "android" | "windows";
  device_model: string;
  os_version: string;
  app_version: string;
  vpn_status: "connected" | "disconnected" | "reconnecting";
  selected_server_id: string | null;
  protocol: ProtocolKind | null;
  consent_telemetry: boolean;
  consent_dns_analytics: boolean;
  policy_version: string;
  consented_at: string | null;
  revoked: boolean;
  last_connected_at: string | null;
  last_error: string | null;
  tx_bytes: number;
  rx_bytes: number;
  last_seen_at: string;
}

export interface VpnSessionRecord {
  id: string;
  device_id: string;
  server_id: string;
  server_name: string;
  protocol: ProtocolKind;
  double_hop: boolean;
  latency_ms: number | null;
  tx_bytes: number;
  rx_bytes: number;
  auto_heal_count: number;
  status: "active" | "closed" | "failed";
  disconnect_reason: string | null;
  started_at: string;
  ended_at: string | null;
}

export interface MirrorProbeResult {
  url: string;
  sig_url: string;
  http_status: number | null;
  sig_http_status: number | null;
  sha256: string | null;
  signature_valid: boolean;
  key_id_match: boolean;
  generated_at: number | null;
  stale: boolean;
  error: string | null;
  checked_at: string;
}
