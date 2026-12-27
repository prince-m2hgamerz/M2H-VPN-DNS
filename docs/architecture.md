# M.2.H VPN & DNS architecture

Zero-cost, privacy-first VPN client for Android, Windows and macOS.

```
 public feeds ─┐
 VPN Gate CSV ├─► node-aggregator ─► stage 1 reachability ─► sing-box tunnel probes
 MMDB City ────┘        │                    │                      │
                        │                    └──────── GeoIP City ◄──┘
                        ▼                              │
                 dedupe + rank (Tier 1–4, top 5/city) ─┘
                        │
                        ▼
        manifest.json + manifest.sig + health_report.json
                        │
        Vercel static site (https://m2hvpn.m2hwebsolution.in)
                        │
                        ▼
        Flutter app ─► vpn_core (FRB) ─► verify Ed25519, SQLite, prober
                        │
                        ▼
                 TunnelController ─► sing-box supervisor ─► WARP / node / detour tunnel
```

## Repository layout

| Path | Purpose |
| --- | --- |
| `rust_core/` | Shared schema, Ed25519 verification, async TCP/TLS/QUIC prober, SQLite state, FRB surface. |
| `node_pipeline/` | `node-aggregator` CLI: ingestion, two-stage verification, GeoIP, ranking, signing, emission. |
| `app/` | Flutter app (`android`, `windows`, `macos`) with the design system and adaptive shell. |
| `.github/workflows/update-manifest.yml` | 20-minute GitHub Actions build, verification and Vercel production deploy of the signed directory with the public site. |
| `public/` | Static website (features, directory, security, releases, privacy, terms, support) and the committed snapshot of the signed directory and release feeds; deployed to Vercel at `https://m2hvpn.m2hwebsolution.in`. |
| `keys/` | Public verification keys only (`manifest_public_key.hex`, `version_public_key.hex`). Private signing seeds live offline in `dist/keys/` and are never committed. |
| `docs/architecture.md` | This contract. |

## 1. Manifest data contract

`/node_pipeline` writes `dist/manifest.json`, its gzip twin, a detached
`manifest.sig`, and an unsigned `health_report.json`.

```json
{
  "schema_version": 1,
  "generated_at": 1798272927,
  "expires_at": 2113632927,
  "key_id": "659b74f4033d1642",
  "total_locations": 2,
  "total_nodes": 5,
  "locations": [
    {
      "country_code": "DE",
      "country_name": "Germany",
      "city": "Frankfurt am Main",
      "tier": "tier1",
      "nodes": [
        {
          "id": "b2a4b2f7d3a91c5e",
          "host": "edge.example.com",
          "port": 443,
          "protocol": "vless_reality",
          "display_name": "Germany · Frankfurt am Main · VLESS Reality",
          "credential_hash": "<sha256 hex>",
          "latency_ms": 436,
          "jitter_ms": 9,
          "uptime_ratio": 0.97,
          "packet_stability": 0.964,
          "quality_score": 0.8734,
          "exit_ip": "203.0.113.10",
          "verified_at": 1795425620,
          "config": { "uuid": "…", "sni": "…", "reality_public_key": "…" }
        }
      ]
    }
  ]
}
```

- `ProtocolKind`: `masque`, `wireguard`, `vless_reality`, `hysteria2`, `tuic`,
  `shadowsocks`, `trojan`, `openvpn_vpngate`.
- `LocationTier`: `tier1` … `tier4`.
- At most **5** verified nodes per city bucket; ids are unique; scores and
  ratios are in `0..=1`; latency is a positive integer.
- `config` is a flat optional-field object shared by the verifier and the Phase 2
  tunnel engine.

### Signature and key identity

- The signature is **Ed25519 over the exact bytes of `manifest.json`**, published
  base64-encoded in `dist/manifest.sig`. The `.gz` file is transport-only; clients
  verify the decompressed JSON bytes.
- `key_id` = first 8 bytes of `SHA-256(public_key)`, lowercase hex.
- The public key is embedded in
  [`rust_core/src/manifest.rs`](../rust_core/src/manifest.rs)
  (`SIGNING_PUBLIC_KEY_HEX`) and mirrored in `keys/manifest_public_key.hex`.
- The pipeline refuses to sign with a seed whose derived public key does not
  match the embedded constant. The app verifies the signature *before* parsing
  untrusted JSON. The emitted file is re-read and self-verified before the
  command exits.

### Loader semantics (`vpn_core`)

- URLs must be HTTPS; loopback HTTP is allowed only for local verification. Body limit 4 MiB, signature limit 4 KiB; redirects are capped at five and may only target HTTPS or loopback HTTP.
- The built-in source is `https://m2hvpn.m2hwebsolution.in/manifest.json` (`M2H_DEFAULT_MANIFEST_URL`, overridable at build time with `MANIFEST_URL`). For any URL on the official host, `vpn_core::loader` walks four same-origin mirrors — `/manifest.json`, `/manifest.json.gz`, `/data/manifest.json`, `/data/manifest.json.gz` — with a 4 s per-mirror budget (`directory_registry.rs`). A custom source on any other host is fetched alone with the 25 s timeout; no built-in mirrors are used for custom sources.
- The gzip mirror is transport compression only; after decoding, the exact manifest bytes must verify against the sibling `<dir>/manifest.sig` (single detached Ed25519 signature over `manifest.json`). Both files are bound.
- A manifest older than the verified local copy is rejected so a stale mirror can never downgrade the directory.
- The raw verified JSON and signature are cached in SQLite. Every cache read
  re-verifies the signature and key id.
- Refresh sends `If-None-Match` / `If-Modified-Since` from the cached response.
  A 304 reuses the cached bytes and signature, reports HTTP 304 with 0 transferred
  bytes, and still verifies the Ed25519 signature against the embedded key. A 200
  fetches and verifies the sibling signature before caching or display.
- On a network failure a previously verified cache is returned with an explicit
  warning. A stale payload (past `expires_at`) is surfaced as stale; it is still
  authentic. Invalid signatures, key mismatch, schema failure or malformed
  payloads are never shown as data.

## 2. Pipeline stages

### Ingestion

`sources.toml` configures 21 public HTTPS feeds plus the official VPN Gate CSV
(`http://www.vpngate.net/api/iphone/`, allow-listed plain HTTP because the
service has no TLS endpoint). Supported encodings: URI lists, base64 URI lists,
Clash YAML, and VPN Gate CSV. `vpn_core::uri` is the single shared parser for
VLESS/REALITY (including WS/gRPC), Hysteria 2, TUIC, Shadowsocks (SIP002 and
legacy), Trojan, WireGuard URIs/`.conf`, a MASQUE URI form, and VPN Gate OpenVPN
payloads; `node_pipeline` wraps it rather than maintaining a duplicate. The
parser is strict: unsupported schemes (VMess, SSR, etc.) are counted and
skipped; malformed credentials are rejected.

Dedupe key: `(host, port, protocol, credential_hash)`. `credential_hash` is
SHA-256 of protocol identity material (UUID, password/token, WireGuard keypair,
or the OpenVPN config payload). When duplicates disagree, the richer config wins;
the choice is deterministic.

### Stage 1 — cheap reachability

- 1.5 s budget per node, bounded concurrency.
- Hostnames are resolved; literal/private/reserved ranges and hostnames resolving
  to non-public addresses are rejected (`dns_hijack` / `non_public_endpoint`).
- TCP protocols attempt a connect to public resolved addresses. QUIC/UDP
  protocols send a probe and fail only on an explicit ICMP refusal; the tunnel
  probe below is the authority.

### Stage 2 — real tunnel verification

Before Stage 2, reachable server IPs are resolved against the offline City MMDB
and candidates are bucketed as a scheduling hint. A diversity-first round-robin
takes one then two nodes from every unique bucket before probing extras in
already-covered buckets. This is scheduling only; the manifest bucket still
comes from the verified exit IP.

A pool of headless `sing-box` workers receives generated configs with a loopback
mixed inbound (CI uses 20 workers with an 8-minute budget). Every node must:

1. pass `sing-box check`;
2. establish a real tunnel;
3. return HTTP `204` from `https://cp.cloudflare.com/generate_204` at least twice
   in three measured samples;
4. produce a public exit IP from `https://www.cloudflare.com/cdn-cgi/trace` that
   differs from the runner's direct egress IP.

`sing-box` performs the TLS handshake with normal certificate validation, so a
node that hijacks DNS or MITMs the probe fails. Median latency and max−min jitter
are recorded. Distance-tolerant caps are Tier 1 ≤ 650 ms, Tier 2 ≤ 900 ms,
Tier 3 ≤ 1100 ms, Tier 4 ≤ 1400 ms. These caps exist only for CI admission;
`ci_latency_ms` is informational and on-device ordering uses the user's real
Rust probe when available. OpenVPN VPN Gate nodes use the sing-box 1.14 `openvpn-client`
endpoint with the feed's inline CA/client certificate/key. MASQUE endpoint
verification requires sing-box 1.15+ and is reported as `verifier_unsupported`
on the pinned 1.14 runtime.

### GeoIP and ranking

- Exit IPs are looked up in an offline MaxMind-compatible **DB-IP City Lite**
  MMDB downloaded during CI; no paid or hosted GeoIP API is used. District
  qualifiers such as `Berlin (Lichtenberg)` are canonicalized to city buckets.
- `ci_latency_ms` is emitted alongside the compatibility `latency_ms`; quality
  scoring uses the CI measurement, while the app prefers live Rust probes.
- `tiers.toml` defines **198 target country/city buckets** across Tiers 1–4, with
  aliases (`Frankfurt` ↔ `Frankfurt am Main`, `Bengaluru` ↔ `Bangalore`).
  Unlisted verified cities fall back to Tier 4.
- `quality_score = 0.45·latency_score + 0.25·protocol_weight +
  0.20·historical_uptime + 0.10·packet_stability`
  - latency score is normalized against the tier cap;
  - protocol weights: REALITY 1.00, Hysteria 2 0.96, WireGuard 0.92,
    MASQUE 0.90, TUIC 0.82, Trojan 0.66, Shadowsocks 0.56, OpenVPN 0.40;
  - uptime is a Laplace-smoothed rolling window of the last 96 verification
    attempts (≈32 h at a 20-minute cadence), cached between Actions runs;
  - stability = `1 − min(jitter, 250 ms)/250`.
- Nodes are sorted by score, then latency, then id; the top 5 per bucket survive.
  Buckets are sorted by tier, country and city.

### Outputs

`dist/manifest.json`, `dist/manifest.json.gz`, `dist/manifest.sig`,
`dist/health_report.json`. The health report exposes source-level fetch/parse
counts, dedupe totals, tier targets and live counts, protocol breakdown, live
city rows, rejection reasons and manifest hashes. A zero-verified run still emits
a valid signed empty manifest for auditability; the workflow then skips deploying
it so the last good directory stays live.

Bundled snapshot signed for the M.2.H manifest key (`key_id`
`659b74f4033d1642`, `generated_at` 1798272927, `expires_at` 2113632927):
21 locations, 76 nodes across 15 countries (40 Shadowsocks, 34 VLESS Reality,
1 Hysteria2, 1 Trojan; tiers: 9 / 6 / 1 / 5 for tier1–tier4). The signed
`manifest.json` is 55,748 bytes (SHA-256
`11a64ee6a60e9cd3fd2e7acacd367173480b223e613268c1bab3225528b029d5`), the
deterministic gzip twin is 6,368 bytes (SHA-256
`cea86c1adb755b36d2e475e2e3b19145ee3538e88b2652746c1ccef93294057e`).

## 3. Self-hosted origin, Vercel hosting and CI

The official origin is **`https://m2hvpn.m2hwebsolution.in`** — a Vercel static
deployment of `public/`. The same host serves the website, the signed directory
and the signed release feed; no Cloudflare Pages/Wrangler configuration or
`gh-pages` branch is used. The project-root `vercel.json` and `public/vercel.json`
are identical copies: Vercel Git deployments read `vercel.json` from the
repository root while serving the auto-detected `public/` output directory,
whereas CLI deployments from `public/` or staged `site/` read the copy inside
that directory. Together they enable clean URLs, set the
`Cache-Control: public, max-age=0, must-revalidate` policy on signed feeds and
aliases, and apply security headers (CSP restricted to `'self'`, HSTS,
`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`,
`Permissions-Policy`). The Vercel project is connected to the GitHub repository
(production branch `main`), so pushes to `main` auto-deploy the site; keep both
`vercel.json` files identical when changing headers or caching rules.

Built-in app endpoints (`rust_core/src/directory_registry.rs`,
`rust_core/src/integrity_registry.rs`):

| Feed | Primary | Same-origin aliases |
| --- | --- | --- |
| Directory | `/manifest.json` + `/manifest.sig` | `/manifest.json.gz`, `/data/manifest.json`, `/data/manifest.json.gz` (each with sibling `manifest.sig`) |
| Release feed | `/version.json` + `/version.sig` | `/m2h/version.json`, `/data/version.json`, `/updates/version.json` (each with sibling `.sig`) |

`.github/workflows/update-manifest.yml`:

- cron `*/20 * * * *` plus manual dispatch, serialized by a concurrency group;
- Ubuntu runner, pinned and SHA-256-verified sing-box 1.14.11;
- monthly-cached DB-IP City Lite MMDB, cached Rust target and rolling uptime state;
- manifest signing seed from the `NODE_SIGNING_KEY_HEX` repository secret;
- validates the new `dist/` artifacts and zero-MITM gate, uploads the audited
  `dist/` as a workflow artifact, and (when at least one node passed
  verification on the default branch) copies `public/` to `site/`, replaces
  `site/manifest.json`, `site/manifest.sig`, `site/manifest.json.gz` and the
  byte-identical `site/data/` copies with the fresh signed files, and deploys
  `./site` to Vercel production with `vercel deploy ./site --prod`.
- required repository secrets for publishing: `NODE_SIGNING_KEY_HEX`,
  `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`. The workflow never
  commits generated feeds; the snapshots under `public/` and
  `app/assets/directory/` are refreshed intentionally at release time (see
  `docs/release_publishing.md`).

One-time setup:

1. Push the repository and set the secrets:
   `gh secret set NODE_SIGNING_KEY_HEX`, `gh secret set VERCEL_TOKEN`,
   `gh secret set VERCEL_ORG_ID`, `gh secret set VERCEL_PROJECT_ID`.
   Back up the signing seed offline; rotating it requires updating
   `SIGNING_PUBLIC_KEY_HEX` in `rust_core` and rebuilding the app.
2. Create (or link) a dedicated Vercel project for `public/` (do not reuse the
   `m2hwebsolution.in` project) and attach `m2hvpn.m2hwebsolution.in` to it. Add
   the DNS record Vercel requests for the subdomain (CNAME / verification record)
   at the DNS host for `m2hwebsolution.in`. The project is linked to the GitHub
   repository (production branch `main`) and `vercel.json` exists identically at
   the repository root and in `public/`. Deploy with `npx vercel deploy public
   --prod` (or let Git/CI deploy).
3. The app ships with the verified directory bundled at
   `app/assets/directory/manifest.json` (+ `manifest.sig`) as the offline seed.
   At runtime it uses the official origin above, with same-origin mirrors,
   verified cache fallback and downgrade protection.

## 4. Flutter app

- FRB 2.13 generated bindings live in `app/lib/src/rust/`; the Rust surface
  includes directory/preferences/probe/diagnostics plus engine support, WARP
  enrollment, tunnel connect/disconnect/status and Clash-backed metrics.
- `DirectoryController` merges the verified cache and the bundled signed seed at
  startup (keeping the newer), then calls `autoRefreshIfNeeded()`, which refreshes
  from the configured source only when the copy is missing/expired/older than
  `AppConfig.directoryFreshness` (15 minutes). The default source is the official
  origin (`AppConfig.defaultManifestUrl`). Manual refresh is one-shot; nothing is
  polled on a timer. It also exposes per-node live probe results.
- `TunnelController` drives the real state machine. WARP modes enter
  `enrollingWarp` (reusing a stored device whenever possible), then `connecting`.
  The Connect screen subscribes to 1 Hz metrics only while visible and the app is
  resumed; leaving the tab, minimizing or closing cancels the subscription.
  Exit IP/country, protocol, download/upload bits/s, uptime, connections and
  memory come from sing-box's authenticated Clash API. Nothing is fabricated.
- Selecting a different city while connected reconnects through the new verified
  node; changing mode reconnects; transport changes require a disconnect.
- SQLite stores preferences, the verified manifest bytes/signature and probe
  telemetry (rolling 5,000 rows).
- Native composition avoids Flutter plugins (no Developer Mode symlinks):
  - **Windows:** CMake verifies the pinned 79 MB `sing-box.exe` hash, stages it
    plus `vpn_core.dll` beside `m2h-vpndns.exe`, and the Rust core re-verifies the
    engine hash immediately before each launch.
  - **macOS:** the Rust dylib build phase exists, but a Network Extension plus
    `Libbox.xcframework` is required for the tunnel; neither is published
    upstream, and building/signing requires macOS + an Apple account. See
    `docs/macos_signing.md`.
  - **Android:** the source-built `libbox.aar` is packaged with R8 shrinking, a
    dedicated `:vpn` `VpnService`, sealed plans, Always-On restore, Keystore BYOS
    vault, split tunneling and a Quick Settings tile. See
    `docs/android_engine.md` for hashes and phone proofs.
- Design system: `app/lib/theme/`. Strict monochrome: canvas `#000000`, surface
  `#0B0B0D`, subtle `#141418`, glass `#1A1A20` at 62% with 18 px backdrop blur
  and white 9% hairline, active fill `#FFFFFF` with `#F4F4F5` ink, secondary
  `#A1A1AA`, muted `#52525B`; light mode mirrors this with a white canvas. Purple,
  violet, indigo and neon cyan hues are excluded and a unit test enforces the
  monochrome palette. Space Grotesk UI and JetBrains Mono with tabular figures
  for all numbers.

## 5. Security and limitations

- Nodes in public feeds are untrusted third parties. A verified node is a working
  tunnel at verification time; it is not audited for logging or long-term
  honesty. TLS validation and an exit-IP equality check detect broken/MITM paths,
  not a malicious exit that serves the 204 probe honestly.
- The manifest is public by design. It contains node credentials supplied by
  public feeds; no client identity, usage data or analytics are included.
- The signing seed is the trust root. It must never be committed or logged.
- In-app on-demand pings are TCP/TLS/QUIC handshakes. WireGuard and OpenVPN/UDP
  cannot be measured without a tunnel handshake and fall back to the signed
  manifest median. MASQUE endpoint verification requires sing-box 1.15+.
- Windows proxy mode encrypts traffic for WinINet-aware applications but cannot
  capture their DNS. TUN mode adds `hijack-dns` and full capture but needs
  Administrator elevation; the elevated helper and tray lifecycle are not
  delivered. Kill switch, split tunneling and DNS sinkhole enforcement are still
  stored policy only.
- DNS Shield, blocklist updates, WARP and connectivity probes are independent of
  the metadata origin; the app does not send browsing history, DNS queries, device
  identifiers or analytics with signed-directory or release-feed requests.
- The signed directory and release feed are public, static content on Vercel.
  Requests to `m2hvpn.m2hwebsolution.in` expose standard web request metadata
  (IP address, user agent, path, time) to Vercel as described in the privacy
  policy.
- The supervisor restores WinINet settings on disconnect, app exit and next-start
  crash recovery, and kills a verified orphan engine by PID. WARP credentials
  live in Windows Credential Manager/macOS Keychain, with an AES-GCM local vault
  fallback on other targets; the WARP seed is never written to logs or SQLite.
- Cloudflare WARP is used as WireGuard on the pinned 1.14.4 runtime. An ECDSA
  P-256 key is enrolled-ready, but MASQUE transport needs sing-box 1.15+ and
  WARP MASQUE enrollment. The app reports WARP · WG; it does not claim MASQUE.
- Windows Firewall may prompt once for the bundled engine's UDP socket; the
  non-elevated proxy tunnel still works if the prompt is cancelled.
- GitHub Actions and Vercel free tiers are best-effort; when feeds fail or nothing
  verifies, deployment is skipped and the previous signed directory remains live.
- Android's fresh DNS Shield process measured 47,023 KB PSS with libbox absent;
  WARP VPN mode measured 97,648 KB because the gvisor-capable AAR is required for
  WireGuard. In-process VPN→DNS switching retains libgojni until process restart.
  BYOS endpoints are self-signed private inputs and never inherit directory
  trust; every connect still requires a live exit trace.
- Always-On restore is network-gated: boot before validated connectivity keeps the
  service waiting rather than failing the sealed plan. MIUI stored the setting but
  only started it on the next boot during testing.

## 6. Reproduce

```powershell
# Rust (stage the checksum-verified sing-box 1.14.11 binary first)
$env:M2H_SING_BOX_BIN = '<path>\sing-box.exe'
cargo fmt --all --check
cargo test --workspace

# Pipeline (real network + real tunnels; signing key stays in gitignored dist/keys/)
cd node_pipeline
cargo run --release -p node_aggregator --bin node-aggregator -- `
  --sources sources.toml --tiers tiers.toml `
  --limit-per-source 250 --out ..\dist `
  --sing-box <sing-box-1.14.11> --mmdb <dbip-city-lite.mmdb> `
  --state state --signing-key ..\dist\keys\manifest_signing_key.hex `
  --workers 20 --verify-budget-secs 480 --max-verify 1500

# App
cd ..\app
flutter analyze
flutter test
flutter build windows --release
```


## 7. Runtime tunnel engine (Windows host-verified)

- **WARP manager** (`rust_core/src/warp.rs`): registers one free consumer device
  via Cloudflare's public registration endpoint with an X25519 WireGuard keypair
  and an ECDSA P-256 enrollment key. Credentials live in Windows Credential
  Manager or macOS Keychain; other targets use an AES-256-GCM local vault with
  restrictive permissions. A stored device is always reused. Only HTTP
  401/403/404/410 from Cloudflare may trigger rotation; UDP failures never do.
  Endpoint candidates include the hostname, response ports and IPv4/IPv6
  addresses.
- **Config compiler** (`rust_core/src/config_builder.rs`): emits deterministic
  WARP/WireGuard, Global-node and Double-Hop configs. Double-Hop sets
  `detour: "warp"` on the node outbound/endpoint, so public exits see WARP IPs.
  Every mode includes a loopback mixed inbound, DoH (`https://1.1.1.1/dns-query`)
  through the active route, a direct bootstrap resolver for VPN server names,
  and an authenticated Clash API. TUN mode adds `auto_route`, `strict_route`,
  `mtu: 1400` and `hijack-dns`. All three modes pass `sing-box check`.
- **Supervisor** (`rust_core/src/supervisor.rs`): verifies the engine hash before
  every spawn, uses ephemeral ports and a random 32-byte Clash bearer secret,
  tries WARP endpoint/node fallbacks, requires HTTP 204 readiness and a live
  trace proof, applies the WinINet proxy, records a secret-free session file and
  restores proxy + kills the engine on disconnect, app exit, or next-start crash
  recovery. Startup also removes stale config/log artifacts and verified orphan
  engines. Telemetry is pulled from `/connections` only while the app subscribes.
- **Flutter**: real state machine, real exit IP/country/protocol, 1 Hz live
  throughput/uptime/memory/connections while the Connect tab is foregrounded,
  reconnect on city/mode changes, transport preference and app-exit disconnect.
- **Live proof on this host**: WARP registered and returned `warp=on` at
  `104.28.225.250` (KZ); Global Location exited at the manifest IP
  `23.162.152.22` (Paris); Double-Hop established through WARP + a Hysteria 2
  node and matched that node's exit; a 2 MB transfer through WARP measured
  ~256 KB/s in the UI; disconnect, window close and crash recovery all restored
  the original WinINet settings and left zero `sing-box` processes.
- **Boundaries**: Windows WinINet proxy mode cannot capture app DNS; full DNS
  hijack requires elevated TUN. Windows TUN runtime/UAC helper and tray are not
  delivered. macOS still needs a Network Extension and Apple signing. Android is
  delivered via a source-built libbox AAR and a physical-device proof; see
  `android_engine.md` and `macos_signing.md`.

## 8. Android runtime

Android shares the Rust manifest/WARP/config code but not the Windows process
supervisor. `vpn_core::android_plan` resolves node hosts, orders protocol-diverse
same-city candidates, emits Android TUN configs and returns them as a sealed
plan. The Flutter `AndroidTunnelController` calls `prepareVpn`, writes the plan
through Android Keystore, starts `M2hVpnService` in `:vpn`, and consumes
state/metrics over EventChannel. The service uses the system TUN stack, invokes
libbox's `CommandServer`, requires a real trace exit before reporting
`connected`, and handles Always-On null-intent starts from the sealed plan even
with no Flutter process. `route.auto_detect_interface` is mandatory: it is what
routes every outbound socket through `VpnService.protect`. Wi-Fi/cellular changes
call `setUnderlyingNetworks` and push libbox interface updates; split tunneling
is compiled into the next plan. BYOS imports use the shared Rust URI parser and
an AES-GCM vault backed by Android Keystore. OOM limits, screen-off behavior,
candidate timeouts, final hashes and phone proofs are documented in
`android_engine.md`.

## 9. DNS Shield (Phase 5A)

`dns_core` is a separate workspace crate, intentionally independent of libbox.
It owns the DNS-only split route, the encrypted upstreams, the SWR cache, the
arena suffix filter, the resolver racer, the query ring and the raw TUN/53
engine. `vpn_core` exposes presets/race/override/prepare APIs through FRB and
`DnsShieldNative` JNI entrypoints; the same `:vpn` `VpnService` selects the
engine from the sealed plan.

DNS mode routes only `10.0.0.2/32` and `fd00::2/128`; there is no default route.
The upstream sockets use hardcoded bootstrap IPs and the JNI protector for
DoQ/DoT/UDP; DoH uses reqwest's bootstrap-pinned HTTP/2 client and relies on the
split route to avoid loops. Overrides are stored in `dns-shield.sqlite3` and
applied live through JNI without reconnecting. Algorithmic proof and phone
measurements are in `android_engine.md`. The AAR must keep `with_gvisor` for
WARP's WireGuard endpoint even though the Android TUN stack remains `system`.

## 10. Signed directory, release feed and engine coupling

- **Self-hosted signed endpoints.** `rust_core/src/directory_registry.rs` defines `OFFICIAL_ORIGIN = "https://m2hvpn.m2hwebsolution.in"`, the four same-origin directory mirrors (`/manifest.json`, `/manifest.json.gz`, `/data/manifest.json`, `/data/manifest.json.gz`) and `default_manifest_url()`. `rust_core/src/integrity_registry.rs` defines the same origin, `manifest_url()` → `/version.json`, `release_page_url()` → `/releases`, and four version-feed mirrors (`/version.json`, `/m2h/version.json`, `/data/version.json`, `/updates/version.json`). No third-party or legacy origin is configured anywhere.
- **Directory verification.** The bundled directory manifest (`app/assets/directory/manifest.json` + `manifest.sig`) is verified against the manifest public key (`SIGNING_PUBLIC_KEY_HEX` in `manifest.rs`). At runtime the loader walks the same-origin mirrors, verifies the detached Ed25519 signature over the exact manifest bytes, rejects downgrades, and falls back to the verified cache or bundled seed. The Flutter startup path refreshes only when the cached copy is missing/expired/older than 15 minutes or on manual refresh.
- **Release feed verification.** `version_feed::fetch_version_multi_mirror[_budgeted]` fetches the signed `version.json` + `version.sig` pair, requires a valid HTTP `Date` header, verifies the Ed25519 signature with `version_public_key_hex()`, and returns a `VersionFeedOutcome`. It is called by connection diagnostics (`rust_core/src/diagnostics.rs`) and the Windows QA gate tool (`rust_core/src/bin/windows_qa.rs`, which feeds the result to `api::gate_verify`). There is no Flutter background updater or periodic version poller; the `gate_verify`/`gate_offline` FRB bindings remain available for explicit verification.
- **Official socials** are four plain compile-time constants (GitHub `@prince-m2hgamerz`, Telegram `@m2hgamerz`, Instagram `@m2hgamerz`, Email `help@m2hwebsolution.in`) in `integrity_registry.rs`. The registry exposes a SHA-256 socials seal (`SOCIALS_SEAL_HEX`) that the UI must echo back (`socials_digest`) or `integrity_compromised` is latched. The UI `openSocialUrl` helper only permits `https:` and `mailto:` links.
- `rust_core::integrity` owns the local gate: manifest structure checks, origin allow-list checks (`verify_manifest` rejects any source URL outside the official origin/mirrors unless the dev-origin flag is explicitly enabled in non-release builds), version/deadline comparison, fail-closed HMAC-authenticated anchors persisted in `update_gate.json` (key label `m2h-gate-hmac-v1`), socials seal enforcement, and integrity-error latching. A remote HTTP `Date` is only trusted after the signed release feed verifies against the embedded version key.
- Engine coupling: `supervisor::connect`, `android_plan::prepare`, `dns_shield::prepare`, `fastest_race::start_race`, and the Windows DNS/Gaming entry points call `integrity::engine_guard` before compiling or launching any engine. Android `:vpn` additionally calls the JNI gate (`M2hGateNative`) before every sealed-plan start, including Always-On restore, and APK signing-certificate pinning is injected at release build time via `M2H_ANDROID_CERT_SHA256`.
- Windows release builds ship `integrity.json` + `integrity.sig` beside `m2h-vpndns.exe` (Ed25519 over SHA-256 hashes of `m2h-vpndns.exe`, `vpn_core.dll`, `sing-box.exe`, `wintun.dll`, `data/app.so`, and `m2h-helper.exe` when present); `vpn_core` verifies the seal and checks for debuggers before starting engines. The elevated helper is still deferred, so the mutual helper↔DLL half of the design remains future work.
- Release procedure, key rotation, and manifest signing: `docs/release_publishing.md`. One command signs a release: `pwsh app/tool/sign_version_manifest.ps1 -Version 1.1.3 ...`.
