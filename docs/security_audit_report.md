# Security Audit and Release Readiness Report — M.2.H VPN & DNS

**Audit date:** 26 December 2026  
**Baseline:** Vesper v1.1.2+4 (original upstream repository `https://github.com/HM-dev3/Vesper.git`; M.2.H release repository `https://github.com/prince-m2hgamerz/M2H-VPN-DNS`, tag `v1.1.2`)  
**Rebranded release:** M.2.H VPN & DNS v1.1.2+4 (`com.m2hwebsolution.vpndns`)  
**Final release artifact:** `dist/releases/v1.1.2/android/m2h-vpndns-v1.1.2-arm64-v8a.aab`

> **Release addendum — v1.1.3 (27 December 2026):** The current public release is **M.2.H VPN & DNS v1.1.3+5** (`com.m2hwebsolution.vpndns`), published as the signed arm64 APK `dist/releases/v1.1.3/android/m2h-vpndns-v1.1.3-arm64-v8a.apk` (93,577,935 bytes, SHA-256 `ccb4e7334094839321deb2e45bed1a118568de3148c2bddab364a913d1376b92`) on GitHub Release `v1.1.3` with `SHA256SUMS-android.txt`. App code changes since the audited v1.1.2+4 baseline are the version bump (`app/pubspec.yaml` `1.1.3+5`, `AppConfig.version`/`buildNumber`, diagnostics fallback string); the public website in `public/` was refreshed with the same content, links, CSP `'self'` policy and signed feeds plus self-hosted Figtree/Inter fonts, a revised stylesheet, scroll choreography and an SVG doodle sprite. The v1.1.3 APK passes `apksigner verify --verbose --print-certs` (APK Signature Scheme v2, one RSA-4096 signer, certificate SHA-256 `b8e94055d6dbad2d9b14a411bff74febef1e65b682db64d8ac11eeba0e55df76`), `zipalign -c -P 16 -v 4` and `aapt2 dump badging` (versionCode 5, versionName 1.1.3, minSdk 24, targetSdk 36, compileSdk 37, `arm64-v8a` only, 7 `.so` files all 16 KB ELF LOAD-aligned). The signed release feed was regenerated for `1.1.3` / build `5`. No v1.1.3 on-device or emulator run was performed (arm64-only APK on an x86_64 emulator). The report below remains the full audit record for the v1.1.2+4 AAB baseline; its Play App Signing and physical-device smoke-test conditions still apply to any Play submission.

## Executive summary

The full repository — Flutter/Dart, Android Kotlin, Rust core, DNS engine, node pipeline, Windows/macOS runners, installers, workflows, assets and documentation — was reviewed for malicious, suspicious, privacy-invasive or unnecessary code and for Play Store readiness.

Findings:

- **No malware, spyware, analytics SDK, crash reporter, advertising SDK, hidden tracking, background telemetry or developer-operated collection endpoint was found.**
- The original client contained **remote update/directory endpoints and old-author infrastructure** (including `https://hasibm.com/vesper/manifest.json`). Those origins were removed, replaced by newly generated Ed25519 signing roots and a **self-hosted official origin — `https://m2hvpn.m2hwebsolution.in`, a Vercel static deployment of `public/`** — that serves the signed directory and signed release feed alongside the public website. The app ships a verified bundled directory as offline fallback and verifies everything against the embedded M.2.H public keys.
- A stale untracked root copy of the old `hasibm.com` manifest (old `key_id` `c4337b851760fd3d`, expired, 17 locations / 56 nodes) was deleted; no file in the working tree or app assets references the legacy host.
- All social/contact links and user-visible branding were replaced with the M.2.H channels and identity listed in this report.
- Release signing was rotated from the legacy Vesper key to a new M.2.H RSA-4096 key; stale pre-rebrand APKs and old-brand release files were removed from release output and quarantined.
- Android permissions were minimised (`QUERY_ALL_PACKAGES` removed), backup and cleartext traffic disabled, and the directory fetch path hardened against non-HTTPS redirects and downgrade attacks.
- The public website in `public/` contains the homepage, features, live directory viewer, security, releases, privacy, terms, support and 404 pages, with self-hosted assets, a strict `'self'` CSP and no trackers. Cloudflare Pages/Wrangler config and `gh-pages` publishing were removed; hosting and CI deployment use **Vercel only**.
- A release-signed AAB was rebuilt after the hosting/endpoint changes, extracted, scanned and verified. **All automated checks passed.**

Conditional items before Play submission:

1. **Play App Signing certificate pin:** the shipped Rust gate pins the installed APK signing certificate. Use **Option A** (upload `m2h-release.jks` as Play's app signing key) or **Option B** (rebuild with `M2H_ANDROID_CERT_SHA256=<Play app signing certificate SHA-256>`). Uploading this AAB under a Google-generated app signing key without rebuilding will make the gate fail with `ERR_INTEGRITY_FAILED`.
2. **No physical-device or Play-track smoke test was performed in this environment.** Install the Play-delivered build on a real Android device and exercise VPN and DNS Shield sessions before production rollout.
3. **GitHub Actions secrets:** the public repository was pushed without Actions secrets; add `NODE_SIGNING_KEY_HEX`, `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` before relying on scheduled `update-manifest.yml` deployments.

The custom subdomain `https://m2hvpn.m2hwebsolution.in` is live on Vercel (`configured-correctly`, TLS verified) and serves the website, the Play privacy policy at `/privacy`, and the signed directory/release feeds (see §Validation evidence).

## Final artifact and signing identity

| Field | Value |
| --- | --- |
| Artifact | `dist/releases/v1.1.2/android/m2h-vpndns-v1.1.2-arm64-v8a.aab` |
| Size | 71,560,411 bytes |
| SHA-256 | `749531d905a5cec917b0fcf1ddafd281f69311c7ffe7257f92e766080cbc9812` |
| Checksum file | `dist/releases/v1.1.2/android/SHA256SUMS-android.txt` |
| Package / version | `com.m2hwebsolution.vpndns` / `1.1.2` (versionCode 4) |
| SDK levels | minSdk 24, targetSdk 36, compileSdk 37 |
| Native ABI | `arm64-v8a` only (7 `.so` files) |
| App label | `M.2.H VPN & DNS` (all reviewed locales) |
| Signing keystore | `app/android/m2h-release.jks` (PKCS12, RSA 4096, SHA384withRSA) |
| Key alias | `m2h-release` |
| Signer DN | `CN=M.2.H VPN and DNS, OU=M.2.H, O=M.2.H Web Solution, L=Private, ST=Private, C=IN` |
| Signer certificate SHA-256 | `b8e94055d6dbad2d9b14a411bff74febef1e65b682db64d8ac11eeba0e55df76` |
| AAB signature entries | `META-INF/M2H-RELE.SF`, `META-INF/M2H-RELE.RSA` (plus `MANIFEST.MF`) |
| Embedded Rust cert pin | `b8e94055d6dbad2d9b14a411bff74febef1e65b682db64d8ac11eeba0e55df76` |

The legacy `vesper-release.jks` and its passwords were backed up only to the gitignored `dist/keys/legacy-vesper/` directory and are retired. The old upload certificate (`c6d3eb1b...`) is not trusted by this release. The two stale pre-rebrand APKs (package `com.vesper.vesper`, label `Vesper`, SHA-256 `264c43cc...`) were moved out of the workspace to quarantine; no `.apk` release artifacts remain in the workspace.

## Findings and remediation

| # | Severity | Finding | Remediation | Status |
| --- | --- | --- | --- | --- |
| 1 | High | Original build configured remote directory mirrors, version/release feeds and old-author origins. | Removed every legacy/hasibm endpoint and re-pointed the built-in directory and release-feed registries (`directory_registry.rs`, `integrity_registry.rs`, `version_feed.rs`, `diagnostics.rs`) and the Flutter default (`app_config.dart`) exclusively to the self-hosted official origin `https://m2hvpn.m2hwebsolution.in` (Vercel deployment of `public/`). Feeds are same-origin mirrors only, fetched over HTTPS and verified against the embedded M.2.H Ed25519 keys; the bundled signed directory remains the offline fallback. | Fixed |
| 2 | High | Original Ed25519 trust roots and directory manifest were authored under the old project identity. | Generated new manifest and version Ed25519 keys; public keys embedded in `rust_core` (`bf159a03...` and `f7116b5e...`); private seeds kept only in gitignored `dist/keys/`, documented in `docs/release_publishing.md`; bundled manifest re-signed (`key_id` `659b74f4033d1642`, 21 locations / 76 nodes). | Fixed |
| 3 | High | Old-author social/contact links and Vesper branding throughout UI, docs, installers and metadata. | Replaced social links with only the four M.2.H channels; renamed app, package, icons, splash, launcher/runner metadata, Windows installer and documentation to M.2.H VPN & DNS. Only compatibility namespace/build-path exceptions remain (see below). | Fixed |
| 4 | High | Legacy release key and stale pre-rebrand APKs were not suitable for a new M.2.H Play listing. | Rotated to new RSA-4096 keystore `app/android/m2h-release.jks`; embedded its certificate pin in the Rust integrity gate (`M2H_REQUIRE_CERT_PIN=1`); verified AAB and universal APK signatures; moved old APKs to quarantine. | Fixed |
| 5 | Medium | `QUERY_ALL_PACKAGES` was declared (Play-sensitive permission), broader than the app's launcher-only app picker. | Removed. Merged manifest uses only `<queries>` for `ACTION_MAIN`/`CATEGORY_LAUNCHER`; app picker reads launchable apps locally. | Fixed |
| 6 | Medium | Custom signed-directory URL fetch followed redirects without scheme/host restrictions, allowing an HTTPS URL to redirect to cleartext HTTP or arbitrary hosts. | Custom reqwest client now follows at most 5 redirects and only to `https://` or loopback HTTP (`127.0.0.1`/`localhost`). Added regression test `non_loopback_cleartext_redirect_is_rejected`. | Fixed |
| 7 | Medium | Legacy `Vsp*` abbreviations remained in shipped Rust strings and `Vesper*` identifiers in the Windows secure-storage fallback header. | Renamed: `VspCore/`→`M2HCore/`, `VspTunnel/0.1`→`M2HTunnel/0.1`, `Vsp-DNS-Shield/0.1`→`M2H-DNS-Shield/0.1`, `vsp-healthcheck.invalid`→`m2h-healthcheck.invalid`, `Vsp healthcheck`→`M2H healthcheck`, `vsp-adblock`→`m2h-adblock`, `vsp-direct-ru/ir`→`m2h-direct-ru/ir`; renamed `VESPER_ATL_COMPAT_H_`, `VesperAnsiToWide`, `VesperWideToAnsi` to M2H names. Rebuilt and re-verified AAB. | Fixed |
| 8 | Medium | `build-android.yml` could not produce a release build as written: release Gradle requires `app/android/key.properties`, workflow did not provision it; Rust tests lacked pinned sing-box; SDK platform/build-tools did not match compileSdk 37; it built an APK instead of the required AAB. | Reworked workflow to build a signed arm64 AAB using GitHub secrets, install `platforms;android-37.0` / `build-tools;37.0.0` / `cmake;3.22.1`, stage checksum-verified sing-box 1.14.11, run workspace tests, verify AAB signature and ABI payload, and upload the AAB + checksum. | Fixed (not run on GitHub runner here) |
| 9 | Low | Workflow actions were pinned to mutable tags/branches, and Gradle only located Windows `cmake.exe` in the SDK. | Pinned all used GitHub Actions to verified commit SHAs with version comments; pinned Flutter 3.50.3 and cargo-ndk 4.1.2 in workflows; Gradle now picks `cmake.exe` or `cmake` from the SDK. | Fixed |
| 10 | Medium | Privacy policy did not fully describe WARP registration, directory auto-refresh/signature fetch, blocklist hosts, connectivity endpoints or third parties. | Updated `docs/privacy_policy.md` (mirrored on the public site `public/privacy.html`) with exact endpoints, the official self-hosted metadata origin and its diagnostics/version-feed checks, WARP registration metadata, custom-source behavior (manifest + sibling `manifest.sig`, HTTPS/loopback redirects, refresh only when cache missing/expired or older than 15 minutes), blocklist hosts, Vercel as the website/metadata host and the third-party list. | Fixed |
| 11 | Low | `docs/privacy_policy.md` and `docs/play_store_compliance.md` contained literal `&amp;` HTML entities in Markdown. | Replaced with plain `&`. | Fixed |
| 12 | Info | Dart/Rust/Android/GitHub Actions supply chain and native dependencies need an inventory. | No analytics, crash-reporting, ads, Firebase or tracking packages in `pubspec.yaml`/lockfile or Android dependencies. Dependencies are Material UI, Flutter Rust Bridge 2.13.0, Provider, localizations, Cupertino UI, intl, flutter_secure_storage (with pinned Windows fallback), FFI, url_launcher; Android: CameraX 1.4.2 (on-device QR), ZXing core 3.5.3, desugaring, pinned `libbox.aar`. `libbox.aar` hash enforced by `verifyLibbox` (`8ba0f46d...`; sing-box 1.14.11 / Go 1.26.10 / gomobile 0.1.12). | Reviewed / pinned |
| 13 | High | The legacy release metadata was hosted on the old author's origin (`https://hasibm.com/vesper/...`), had expired, and an untracked stale root `manifest.json` duplicated it; the repository also carried unused Cloudflare Pages (`wrangler.jsonc`, `public/_headers`) and `gh-pages` publishing. | Stood up the self-hosted origin `https://m2hvpn.m2hwebsolution.in` on **Vercel** from `public/` with the website, byte-identical signed directory (root + `data/`), gzip transport twins and signed release feed (root + `m2h/`, `data/`, `updates/`). All app endpoints now target that origin; `version.json` was regenerated and re-signed with the embedded version key; stale root `manifest.json`, `wrangler.jsonc`, `public/_headers` and gh-pages deployment were deleted; `update-manifest.yml` publishes validated signed artifacts via Vercel. | Fixed |

## Network behaviour after cleanup

### Built-in endpoints (no user-configured custom directory)

| Purpose | Destination | When |
| --- | --- | --- |
| Official signed server directory | `https://m2hvpn.m2hwebsolution.in/manifest.json` + `/manifest.sig`, with same-origin fallbacks `/manifest.json.gz`, `/data/manifest.json`, `/data/manifest.json.gz` (each with sibling `manifest.sig`); Ed25519 signature verified against the embedded M.2.H manifest public key before use; `Cache-Control: public, max-age=0, must-revalidate` and conditional ETag/If-Modified-Since requests | At startup only when the verified cache is missing, expired or older than 15 minutes, and on manual refresh; bundled signed seed/cache fallback otherwise |
| Official signed release feed | `https://m2hvpn.m2hwebsolution.in/version.json` + `/version.sig`, with same-origin fallbacks `/m2h/version.json`, `/data/version.json`, `/updates/version.json` (each with sibling `.sig`); Ed25519 signature verified against the embedded version public key with HTTP `Date` trust | Only during connection diagnostics (`diagnostics.rs`) and the Windows QA gate (`windows_qa.rs`); no Flutter background updater or periodic poller |
| VPN tunnels | User-selected nodes from the signed directory (bundled seed: 21 locations, 76 nodes across 15 countries: shadowsocks, VLESS Reality, Hysteria2, Trojan), user-imported BYOS servers, or Cloudflare WARP relays | When connecting to the selected mode/location |
| WARP device registration | `POST https://api.cloudflareclient.com/v0a2158/reg` with generated WireGuard/ECDSA keys and minimal generic client metadata (empty `install_id`, `fcm_token`, `serial_number`; `model=PC`, `locale=en_US`) | Only when WARP/Fastest mode has no stored device credentials; credentials stored in encrypted vault |
| Connectivity/throughput checks | `https://1.1.1.1/cdn-cgi/trace` (and IPv6 variant), `https://www.cloudflare.com/cdn-cgi/trace`, `https://speed.cloudflare.com/__down` (64–256 KB payloads), `https://www.google.com/generate_204`, `https://connectivitycheck.gstatic.com/generate_204` | Probing/connection diagnostics and startup connectivity checks |
| DNS Shield resolvers | User-selected provider: AdGuard, Control D, Cloudflare, Quad9, Google Public DNS, DNS4EU (DoH/DoQ/DoT endpoints in `dns_core/src/presets.rs`); optional system/local DNS in direct modes | While DNS Shield or tunnel DNS is active |
| Blocklist updates | HaGeZi lists from jsDelivr primary with GitLab and Codeberg mirrors | Only when the user taps a blocklist update/change; no automatic polling |
| Custom signed directory | User-entered manifest URL (or build-time `MANIFEST_URL` override) plus sibling `manifest.sig`; HTTPS required (loopback HTTP only for local testing); max 5 HTTPS/loopback redirects; 4 MiB manifest cap, 4 KiB signature cap, bounded gzip; must verify against the embedded M.2.H manifest public key | Manual refresh, and once at startup if a non-official URL is configured and the cached copy is missing/expired/older than 15 minutes; ETag/Last-Modified caching; no built-in mirrors used for custom URLs |
| Social links | `https://github.com/prince-m2hgamerz`, `https://t.me/m2hgamerz`, `https://instagram.com/m2hgamerz`, `mailto:help@m2hwebsolution.in` | Only when the user taps a link (opened externally via `url_launcher`) |

**Removed:** all legacy/old-author origins (`hasibm.com`, legacy mirrors), `gh-pages` and Cloudflare Pages/Wrangler hosting config, `M2H_DEV_UPDATE_ORIGIN` in release builds (cleared by the release script), any background update polling/auto-updater, and any developer-operated analytics/telemetry endpoint. Requests to the official origin disclose only standard web request metadata to Vercel as described in the privacy policy; no account, device identifier, contacts or browsing history is sent.

### Source inventory review

A source URL inventory was generated and reviewed across Dart, Kotlin, Rust, pipeline, scripts and workflows after the hosting migration. Built-in metadata endpoints are exclusively on `https://m2hvpn.m2hwebsolution.in` (directory and version-feed mirrors); no `hasibm.com`, legacy Vesper host or old-author mirror remains in app code. Remaining network strings are limited to the endpoints above, the official website/GitHub links, pinned sing-box/libbox download/build instructions and test fixtures/assertions, third-party dependency metadata, and documentation links. No hidden endpoint, hard-coded analytics key, ad identifier or telemetry upload was found.

### Blocklist integrity notes

Blocklist updates are user-initiated only (`customize_screen.dart`), use HTTPS with ETag/Last-Modified revalidation, cached SHA-256, empty-list guard and cached fallback. List contents themselves are **not** signed; integrity relies on TLS and the hosting providers (jsDelivr/GitLab/Codeberg). This is documented as a residual risk.

## Android manifest and permission review

Merged manifest from the final AAB (`bundletool dump manifest`, `aapt2 dump badging`):

- `package="com.m2hwebsolution.vpndns"`, versionName `1.1.2`, versionCode `4`, minSdk 24, targetSdk 36, compileSdk 37.
- `android:allowBackup="false"`, `android:usesCleartextTraffic="false"`, `android:extractNativeLibs="false"`, network security config present.
- Native code only `arm64-v8a`; 7 native libraries, all 64-bit ELF with LOAD alignment `0x4000` or `0x10000` (16 KB compatible).

Permissions:

| Permission | Type / justification |
| --- | --- |
| `INTERNET`, `ACCESS_NETWORK_STATE`, `ACCESS_WIFI_STATE`, `WAKE_LOCK` | Normal; connectivity, VPN tunneling and keeping active session alive |
| `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_SPECIAL_USE` | VPN/DNS foreground service; `specialUse` subtype `vpn` declared via property |
| `POST_NOTIFICATIONS` | Runtime notification for active VPN/DNS service |
| `CAMERA` | Optional runtime permission for on-device QR scanner (`M2hQrScannerActivity`, CameraX + ZXing); no storage/upload |
| `com.m2hwebsolution.vpndns.permission.INTERNAL_BROADCAST` | Signature-level custom permission for internal broadcasts |
| `com.m2hwebsolution.vpndns.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` | AndroidX auto-added signature permission |
| `BIND_VPN_SERVICE` (component-enforced, not a uses-permission) | Required by `M2hVpnService`; service `exported="false"`, process `:vpn` |

**Not requested:** `QUERY_ALL_PACKAGES`, location, contacts, SMS/call logs, storage/media, microphone, accessibility, overlay, install-packages.

Components reviewed:

- Exported: `MainActivity`; `M2hTileService` (protected by `BIND_QUICK_SETTINGS_TILE`, toggleable Quick Settings tile); standard `androidx.profileinstaller.ProfileInstallReceiver` (guard permission `android.permission.DUMP`).
- Non-exported: `M2hVpnService`, QR scanner activity, WebView activity, startup provider, receivers/services/providers not exported.
- Kotlin sources reviewed: `M2hVpnService`, `MainActivity`, `M2hQrScannerActivity`, `M2hTileService`, `M2hKeystore`, `DnsShieldNative`, `M2hGateNative`, `InstalledAppCache`, `ConnectionDiagnosticsRunner`, `M2hVpnContract`. ProGuard/R8 keeps app components, `io.vesper.libbox.**`, `go.**`, Flutter, CameraX and ZXing classes and repackages classes. R8 shrinking and resource shrinking are enabled (`isMinifyEnabled=true`, `isShrinkResources=true`).

## Signing and build hardening

- `app/android/key.properties` is required for any release request (`Release build requires app/android/key.properties`), and `key.properties`/`*.jks` are gitignored.
- `buildRustCore` runs for release builds with `M2H_REQUIRE_CERT_PIN=1`:
  - unset `M2H_ANDROID_CERT_SHA256`: reads the keystore certificate SHA-256 via `keytool` and injects it into the Rust gate;
  - set `M2H_ANDROID_CERT_SHA256`: validates 64 hex chars (colon-separated uppercase/lowercase accepted, normalized to lowercase) and injects that pin (Play App Signing Option B);
  - non-empty invalid values fail the build.
- `verifyLibbox` enforces `app/android/app/libs/libbox.aar` against `libbox.aar.sha256` (`8ba0f46d65a5b4dc58d211b5f129c666c47db9cbb0913787e8d99b3328077ce7`, 60,967,673 bytes).
- `app/tool/build_android_release.ps1` builds with `M2H_SING_BOX_BIN=""` and `M2H_DEV_UPDATE_ORIGIN=""`, copies the AAB to `dist/releases/v1.1.2/android/`, verifies `jarsigner`, signer certificate fingerprint and size, and writes `SHA256SUMS-android.txt`; `-SkipBuild` verifies an existing artifact. New Rust formatting was normalised with `cargo fmt --all`.
- Workflow secret names required by `.github/workflows/build-android.yml`: `M2H_ANDROID_KEYSTORE_BASE64`, `M2H_ANDROID_STORE_PASSWORD`, `M2H_ANDROID_KEY_ALIAS`, `M2H_ANDROID_KEY_PASSWORD`, optional `M2H_ANDROID_CERT_SHA256`.
- `.github/workflows/update-manifest.yml` requires repository secrets `NODE_SIGNING_KEY_HEX` (matching manifest key id `659b74f4033d1642`), `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`. After validation and the zero-MITM gate, it stages `public/` as `site/` with the fresh signed `manifest.json`, `manifest.sig` and `manifest.json.gz` in `site/` and `site/data/`, then deploys `./site` to Vercel production (`vercel deploy ./site --prod`). The workflow has `contents: read` and no longer pushes to `gh-pages` or commits generated feeds.

## Validation evidence

All commands below were executed on 26 December 2026 against the final tree/artifact.

### Build and artifact identity

- Release was rebuilt after the self-hosted endpoint/hosting changes. `powershell -NoProfile -ExecutionPolicy Bypass -File app/tool/build_android_release.ps1` → exit 0; Gradle `bundleRelease` completed in 436.3 s, built `app/build/app/outputs/bundle/release/app-release.aab` (68.2 MB reported by Flutter) and copied it to dist.
- Source AAB and dist AAB SHA-256 both: `749531d905a5cec917b0fcf1ddafd281f69311c7ffe7257f92e766080cbc9812` (AAB written 2026-12-26 14:09:28 UTC, immediately before the signed `version.json` release time `2026-12-26T14:10:00Z`).
- Dist AAB size: 71,560,411 bytes; `SHA256SUMS-android.txt` matches (`749531d905a5cec917b0fcf1ddafd281f69311c7ffe7257f92e766080cbc9812  m2h-vpndns-v1.1.2-arm64-v8a.aab`).
- AAB `jarsigner -verify`: exit 0, `jar verified.`; normal warning only for `BUNDLE-METADATA/...` entries not signed via `JarInputStream`; signature entries are `M2H-RELE.SF`/`M2H-RELE.RSA`, no old `VESPER-R` metadata.
- `keytool -printcert -jarfile`: `Owner: CN=M.2.H VPN and DNS, OU=M.2.H, O=M.2.H Web Solution, L=Private, ST=Private, C=IN`; `SHA256: B8:E9:40:55:D6:DB:AD:2D:9B:14:A4:11:BF:F7:4F:EB:EF:1E:65:B6:82:DB:64:D8:AC:11:EE:BA:0E:55:DF:76`.
- `bundletool` 1.18.3 `validate --bundle=...` → exit 0.

### Manifest, strings and payload

- Fresh extraction: 402 entries.
- `node app/tool/qa_strings_audit.js <extract>` → exit 0 across all 402 entries:
  - forbidden plaintext files: 0
  - legacy URL strings: 0
  - disallowed old-brand runs: 0
  - 1,699 URL-like strings inspected
  - allowlisted runs total: 3,963 in 6 entries: `base/lib/arm64-v8a/libgojni.so` (1,535), `BUNDLE-METADATA/.../libgojni.so.sym` (1,535), `proguard.map` (681), `base/dex/classes.dex` (210), `base/lib/arm64-v8a/libapp.so` (1), `BUNDLE-METADATA/.../libapp.so.sym` (1).
- `libvpn_core.so` binary string check: 0 occurrences of `VspCore`, `Vsp-DNS-Shield`, `vsp-healthcheck`, `vsp-adblock`, `vsp-direct`; expected new strings present (`M2HCore/` 1, `M2H-DNS-Shield` 1, `m2h-healthcheck` 1, `m2h-adblock` 1, `m2h-direct` 2). Host check: `hasibm` 0; official origin `m2hvpn.m2hwebsolution.in` present (4 occurrences), mirror paths `/manifest.json.gz` (2), `/data/manifest.json` (2), `/m2h/version.json` (1), `/updates/version.json` (1) present. `libapp.so` contains the official origin (1) and 0 `hasibm.com`; the single `Vesper` occurrence is the allowlisted build-workspace path.
- `base/assets/flutter_assets/assets/directory/manifest.json` extracted from the AAB is byte-identical to `public/manifest.json` (55,748 bytes, SHA-256 `11a64ee6a60e9cd3fd2e7acacd367173480b223e613268c1bab3225528b029d5`).
- AAB manifest confirmed declared permissions above, no `QUERY_ALL_PACKAGES`, exported components as listed, `allowBackup=false`, `usesCleartextTraffic=false`, `extractNativeLibs=false`.

### Universal verification APK

Generated from the final AAB using bundletool 1.18.3 `build-apks --mode=universal` and signed with `m2h-release.jks` (temporary password files were deleted after use):

- Size: 93,631,478 bytes; SHA-256: `bc82f3dbc5efa0f5fa58285e3af043a24d3667657112e2a06516edbbd57af8a2`.
- `apksigner verify --verbose --print-certs` → exit 0: v2 true, v3 true; signer DN matches M.2.H; certificate SHA-256 `b8e94055d6dbad2d9b14a411bff74febef1e65b682db64d8ac11eeba0e55df76`; RSA 4096.
- `zipalign -c -P 16 -v 4` → exit 0, `Verification successful`.
- `aapt2 dump badging`: `package: name='com.m2hwebsolution.vpndns' versionCode='4' versionName='1.1.2'`, `minSdkVersion:'24'`, `targetSdkVersion:'36'`, `compileSdkVersion='37'`, `native-code: 'arm64-v8a'`, label `M.2.H VPN & DNS`, declared permissions as above (no `QUERY_ALL_PACKAGES`).
- ELF LOAD alignment across all 7 native libraries: `libapp.so` `0x10000`, `libdartjni.so` `0x4000`, `libflutter.so` `0x10000`, `libgojni.so` `0x4000`, `libimage_processing_util_jni.so` `0x4000`, `libsurface_util_jni.so` `0x4000`, `libvpn_core.so` `0x4000` (all support 16 KB pages).

### Tests and static checks

- `cargo fmt --all --check` → exit 0.
- `cargo test --workspace` with checksum-verified sing-box 1.14.11 Windows binary staged from the official release (`M2H_SING_BOX_BIN` set; zip SHA-256 `8cccfc8e...`, exe SHA-256 `221a7ecb...`) → **253 passed, 0 failed**:
  - `dns_core` unit tests: 43 passed
  - `dns_core` live tests: 4 passed (these perform real DNS resolver/network queries)
  - `node_aggregator` unit tests: 55 passed
  - `vpn_core` unit tests: 151 passed (includes new redirect-rejection test and updated config-builder tests)
- Without `M2H_SING_BOX_BIN` staged, the single check `diagnostics::tests::plan_has_five_distinct_ip_rows_fragments_and_passes_real_sing_box_check` fails with `sing-box 1.14.11 binary must be staged`; this is an environment prerequisite, not a code failure.
- Gradle `:app:help` → exit 0 (configuration valid after build.gradle.kts edits).
- GitHub workflow YAML files parsed successfully with PyYAML (3 files, expected jobs: `build`; `rust`/`flutter`; `build-directory`).
- Flutter checks are recorded in the section below.

### Flutter checks

- `flutter analyze` (Flutter 3.50.3, Dart 3.14.3) → exit 0, `No issues found!`.
- `flutter test` → exit 0, **139 passed, 1 skipped** (`+139 ~1: All tests passed!`), including layout, diagnostics, social-links and policy-isolation tests.

### Vercel deployment and hosted feed verification

- Vercel CLI (`vercel@latest`) authenticated as `prince-m2hgamerz` (team `team-m2hgamerz`). Dedicated project **`m2h-vpndns`** created for this site (kept separate from the existing `m2hwebsolution.in` project) and deployed from `public/` with `vercel deploy public --prod --project m2h-vpndns`: 42 files, 1,182,985 bytes, static preset, production URL **`https://m2h-vpndns.vercel.app`**. Cloudflare Pages/Wrangler hosting is no longer used; no `gh-pages` branch is involved.
- The Vercel project is also linked to the GitHub repository `prince-m2hgamerz/M2H-VPN-DNS` (production branch `main`, root directory `.`, output auto-detected as `public/`), so pushes to `main` auto-deploy. The first Git-triggered deployment served `public/` but ignored `public/vercel.json`, so clean URLs returned 404 (`/privacy`, `/releases`) and CSP/security headers were missing. Fixed in commit `0c88981` by adding a byte-identical root `vercel.json` (Vercel Git deployments read project config from the repository root; CLI deployments from `public/` or staged `site/` read the bundled copy). The resulting Git production deployment (`m2h-vpndns-j7xy06m5d-team-m2hgamerz.vercel.app`, status Ready) restored clean URLs and headers, and both `https://m2h-vpndns.vercel.app` and `https://m2hvpn.m2hwebsolution.in` then passed the full end-to-end check (`RESULT: ALL OK`), including `/privacy` and `/releases` HTTP 200 byte-identical to `public/`. Keep the two `vercel.json` files identical.
- Custom domain **`m2hvpn.m2hwebsolution.in`** is attached to project `m2h-vpndns`, and DNS is configured at Cloudflare (`ken.ns.cloudflare.com`, `michelle.ns.cloudflare.com`): `CNAME m2hvpn → c80d1b54c783f9b8.vercel-dns-017.com.` with **Proxy status: DNS only** (`disableProxy: true`). `vercel domains verify m2hvpn.m2hwebsolution.in --json` reports `domainStatus: configured-correctly`, `ok: true`, `misconfigured: false`.
- End-to-end checks against the custom origin `https://m2hvpn.m2hwebsolution.in` (using DNS-over-HTTPS so the check does not depend on local resolver cache) returned HTTP 200 with `ssl_verify_result=0` (valid Vercel-issued certificate) for `/`, `/privacy`, `/releases`, `/security`, `/manifest.json`, `/manifest.sig`, `/manifest.json.gz`, `/version.json` and `/version.sig`. Bodies were byte-identical to `public/` (`manifest.json` SHA-256 `11a64ee6...29d5`; `manifest.json.gz` 6,368 bytes SHA-256 `cea86c1a...057e`, magic `1f 8b`; `version.json` SHA-256 `81c22ba0...1cf9`), and `/` returned the same CSP, HSTS, `Cache-Control: public, max-age=0, must-revalidate` and `Server: Vercel` headers. Public resolvers (1.1.1.1, 8.8.8.8, 9.9.9.9, OpenDNS) resolve the CNAME to Vercel A records (`216.198.79.1`/`216.198.79.65`, `64.29.17.65`); networks that queried the name before the record was added can retain a negative cache for up to the SOA TTL (1,800 s).
- End-to-end HTTPS checks against the live production deployment `https://m2h-vpndns.vercel.app` (26 December 2026, raw HTTP client with automatic decompression disabled):
  - Pages `/`, `/features`, `/directory`, `/security`, `/releases`, `/privacy`, `/terms`, `/support` → HTTP 200 `text/html`, byte-identical to the corresponding files in `public/`. Unknown path `/does-not-exist-xyz` → HTTP 404 with the branded `404.html` body; `/404` → 200 with the same body (clean-URL rewrite).
  - Directory feeds `/manifest.json`, `/manifest.sig`, `/manifest.json.gz`, `/data/manifest.json`, `/data/manifest.sig`, `/data/manifest.json.gz` → HTTP 200, byte-identical to `public/` (`manifest.json` 55,748 bytes SHA-256 `11a64ee6...29d5`; `manifest.json.gz` 6,368 bytes SHA-256 `cea86c1a...057e`; `manifest.sig` 89 bytes).
  - Release feed `/version.json`, `/version.sig`, `/m2h/version.json`, `/m2h/version.sig`, `/data/version.json`, `/data/version.sig`, `/updates/version.json`, `/updates/version.sig` → HTTP 200, byte-identical to `public/` (`version.json` 629 bytes) and `m2h-sign-release verify version.json version.sig` prints `signature verified against embedded M.2.H version key` (exit 0).
  - `Cache-Control: public, max-age=0, must-revalidate` on every page, signed feed and alias; `/assets/*` returns `public, max-age=86400, stale-while-revalidate=604800`.
  - Both gzip mirrors are served raw: `Content-Type: application/gzip`, 6,368 bytes, magic bytes `1f 8b`, **no** `Content-Encoding` header, no redirect — so the app's `decode_body` path receives the exact gzip bytes its loader expects.
  - Security headers on `/`: `Content-Security-Policy: default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data:; font-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; manifest-src 'self'; upgrade-insecure-requests`, `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`.
  - Static assets `/favicon.ico`, `/styles.css`, `/app.js`, `/assets/logo.png`, `/assets/fonts/SpaceGrotesk.ttf`, `/robots.txt`, `/sitemap.xml`, `/site.webmanifest` → HTTP 200, byte-identical to `public/`.

### GitHub publication and release asset verification

- Public repository published: **`https://github.com/prince-m2hgamerz/M2H-VPN-DNS`** (public, default branch `main`, homepage `https://m2hvpn.m2hwebsolution.in`). `origin` now points to this repository; the legacy `HM-dev3/Vesper` remote is no longer used. `main` and tag `v1.1.2` (moved from pre-rebrand `78e1ee8` to release commit `02ff8cf62f67448b06cf1dbccb175580fda00d82`) were pushed; legacy tags `v1.0.0`–`v1.1.1` were left local-only.
- Staged tree audited before commit: 312 files changed/added/renamed/deleted. No keystore (`*.jks`), `key.properties`, private seed (`dist/keys/*`), `.env*`, `.vercel/` or workflow token was staged; only the two public Ed25519 keys in `keys/` are committed. `wrangler.jsonc`, `public/_headers` and `public/vesper/version.{json,sig}` are deleted. Follow-up documentation commits after the release do not alter the tagged artifact.
- GitHub Release **`v1.1.2`** published at `https://github.com/prince-m2hgamerz/M2H-VPN-DNS/releases/tag/v1.1.2` (release id `498528245`): title "M.2.H VPN & DNS v1.1.2 (versionCode 4)", neither draft nor prerelease, marked latest. Assets uploaded through the GitHub API to release `498528245`: `m2h-vpndns-v1.1.2-arm64-v8a.aab` (71,560,411 bytes, state `uploaded`, `https://github.com/prince-m2hgamerz/M2H-VPN-DNS/releases/download/v1.1.2/m2h-vpndns-v1.1.2-arm64-v8a.aab`) and `SHA256SUMS-android.txt` (98 bytes, `https://github.com/prince-m2hgamerz/M2H-VPN-DNS/releases/download/v1.1.2/SHA256SUMS-android.txt`).
- Anonymous download of the release asset (`curl -L`) returned HTTP 200: 71,560,411 bytes, SHA-256 `749531d905a5cec917b0fcf1ddafd281f69311c7ffe7257f92e766080cbc9812`, matching `SHA256SUMS-android.txt` and the dist/source artifacts. The URL is identical to `android_download_url` in the signed `version.json`.

## Intentional allowlisted exceptions

The final AAB still contains old-name strings only in these cases, all allowlisted by `app/tool/qa_strings_audit.js`:

1. **`io.vesper.libbox` Go/Java package namespace and JNI symbol names** (`libgojni.so`, `classes.dex`, `proguard.map`, Kotlin imports/ProGuard keep rules, build flags `-javapkg=io.vesper`). This is a binary-compatibility interface of the pinned third-party `libbox.aar` (sing-box 1.14.11 built with the existing namespace). Renaming would require rebuilding/revalidating the pinned AAR and updating all Kotlin imports; it has no user-visible or network effect.
2. **Dart AOT build-workspace path** `.../Default Project/Vesper/app/.dart_tool/...` in `libapp.so` and its symbol map. This is compiler debug/path metadata from the build directory. It is not displayed to users or transmitted.

Other notes:

- `LICENSE` retains the original Vesper copyright/attribution line as required for MIT compliance.
- `docs/security_audit_report.md` and release-history documentation intentionally mention the legacy name and old key/artifact paths for audit traceability.
- `app/tool/qa_strings_audit.js` contains blocked old handle/URL patterns (not shipped in the app).
- No `Vsp*` abbreviations remain in the shipped Rust core.

## Remaining risks and limitations

| Risk / limitation | Impact | Mitigation / next step |
| --- | --- | --- |
| Play App Signing certificate pin mismatch | If Play re-signs with a Google-generated app signing key, the current AAB's pin (`b8e94055...`) will not match the installed APK certificate and the Rust gate will block VPN/DNS engine start (`ERR_INTEGRITY_FAILED`). | Use Option A (make `m2h-release.jks` the Play app signing key) or Option B: rebuild with `M2H_ANDROID_CERT_SHA256=<Play app signing cert SHA-256>` and re-run validation/QA; update docs/checksums with the new artifact. If Play re-keys later, rebuild accordingly. |
| No physical-device or Play-track test | Real VPN/DNS connectivity, permission prompts, Quick Settings tile, QR scanner, foreground service and Play pre-launch report were not exercised on Android hardware here. | Upload to Internal testing, install via Play link on physical devices (Android 7/13/14+ ideally), grant VPN and notification permissions, test VPN modes, DNS Shield, QR import, rotation, split tunneling and disconnect; run Play pre-launch report. |
| Windows/macOS not rebuilt or tested after rebrand | `atl_compat.h` identifier renames were source-only; no post-rebrand Windows/macOS binary build or installer verification was performed. Windows integrity seal artifacts were not regenerated. | Build and sign Windows/macOS releases on target OS/CI, regenerate `integrity.json`/`integrity.sig`, rebuild installer and verify before distributing desktop builds. |
| Dart AOT not obfuscated | Workspace path and symbol names remain in `libapp.so`/symbol map; reverse engineering is easier. Dart `--obfuscate --split-debug-info` was intentionally skipped to match the verified artifact. | Enable obfuscation in a future build, archive split debug symbols securely, re-run QA allowlist, re-verify AAB. |
| Third-party public node directory shared credentials | The bundled manifest includes 76 public nodes across 21 locations with embedded node configuration/credentials in the APK; anyone can extract them. | Expected for a public free-node directory; monitor/rotate via signed directory pipeline and keep node verification gates (zero-MITM check) enforced. |
| Blocklist content not signed | A compromised hosting provider/CDN could serve altered filter lists within TLS constraints; lists update on user action only. | Keep user-initiated updates, TLS, empty-list guard, cached SHA-256 and fallback; consider signing lists in future. |
| Built-in directory refresh contacts official origin | At startup, when the cached directory is missing/expired/older than 15 min (or on manual refresh), the app fetches the signed directory from `m2hvpn.m2hwebsolution.in` (falling back to cache/bundled seed if offline); diagnostics also fetch `/version.json`. This reveals the user's IP and standard request metadata to Vercel, and a custom URL reveals it to that host. | Documented in privacy policy; official origin requests carry no account/device identifier; HTTPS-only with bounded redirects; every manifest/version record is signature-verified against embedded M.2.H keys before use. |
| Custom domain and Vercel deployment dependency | The website, Play privacy policy link and live directory/feed refreshes depend on `https://m2hvpn.m2hwebsolution.in` resolving to the dedicated Vercel project `m2h-vpndns`. The CNAME is in place (DNS-only), Vercel reports `configured-correctly`, TLS verifies, and the custom origin serves byte-identical pages and signed feeds; an outage or DNS/TLS lapse at Cloudflare/Vercel would still block those hosted resources (the app's bundled signed directory keeps the app usable offline or if the host is down). | Keep the Cloudflare CNAME proxied-off as configured for Vercel, monitor certificate renewal and uptime, re-run the live checks after any DNS/Vercel change, and keep the bundled signed fallback directory in releases. |
| Directory pipeline operational dependency | `update-manifest.yml` runs every 20 min with read-only repo permissions and repository secrets (`NODE_SIGNING_KEY_HEX`, `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`), downloads DB-IP data (TLS-pinned only by source), queries third-party node sources and deploys `./site` to Vercel production. Shipped clients fetch the signed directory when stale: a leaked `NODE_SIGNING_KEY_HEX` would let an attacker sign a forged directory that passes signature checks; a leaked `VERCEL_TOKEN` could deface the website and serve stale/other signed feeds (but could not forge signatures). | Keep secrets in GitHub encrypted secrets only (manifest key id `659b74f4033d1642`), restrict repository/Vercel access, consider pinning the DB-IP checksum and environment-protected deployments; rotate keys and rebuild the app if the signing seed is exposed, rotate the Vercel token if exposed. |
| GitHub Actions not executed here | Reworked workflows were YAML-validated but not run on GitHub runners; Linux `build_libbox_android.sh` and runner-specific toolchain behavior are unverified in this environment. The new public repository has no Actions secrets configured yet, so scheduled `update-manifest.yml` deployments will fail until `NODE_SIGNING_KEY_HEX`, `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` are added. | Add the encrypted repository Actions secrets; trigger `ci` and `build-android`; confirm libbox AAR hash matches the pinned value and compare produced AAB checksum/signature; let `update-manifest.yml` deploy once and verify the Vercel deployment. |
| Signing material / secrets handling | `app/android/m2h-release.jks`, `key.properties`, and `dist/keys/*` private seeds exist on this workstation (gitignored). Loss prevents updates; leak allows impersonation. | Back up keystore and seeds offline in encrypted storage; restrict access; never commit/screenshot passwords; rotate only with Play App Signing re-key process and rebuild pin. |
| Live network tests run during validation | `dns_core` live tests contact external DNS resolvers; build verification accessed GitHub/Google/Cloudflare endpoints. | Expected for validation; tests are upstream project tests and report results; run in isolated network if required by policy. |
| AGP/Kotlin migration warnings | Gradle configuration emits non-fatal AGP/Kotlin migration warnings due to template flags (`android.newDsl=false`, `android.builtInKotlin=false`). | Plan migration to supported Gradle/AGP DSL and Kotlin built-in mode before future AGP upgrades. |
| Repository state | Changes are committed and pushed to `prince-m2hgamerz/M2H-VPN-DNS`; tag `v1.1.2` and GitHub Release `v1.1.2` with AAB + checksums are published. Release binaries are intentionally not committed (they live in `dist/`, gitignored, and on the GitHub Release). Legacy tags `v1.0.0`–`v1.1.1` remain local-only. | Keep release binaries in GitHub Releases/Play, never in git; never commit `dist/keys`, `key.properties`, keystores or `.env*`; when adding documentation commits, leave tag `v1.1.2` at the verified release commit `02ff8cf`. |

## Google Play submission checklist

1. **Privacy policy URL:** `https://m2hvpn.m2hwebsolution.in/privacy` is live and verified (Vercel deployment of `public/privacy.html`, matching `docs/privacy_policy.md`); enter it in Play Console → App content → Privacy policy.
2. **Play App Signing decision (critical):**
   - **Option A (recommended):** enrol in Play App Signing and upload/export `m2h-release.jks` as the app signing key (using Google's `pepk.jar` when Play Console requests an existing app signing key). Installed builds remain signed with certificate `b8e94055...`, matching the embedded pin without rebuilding.
   - **Option B:** let Google generate the app signing key. After Play Console shows **App signing key certificate → SHA-256**, rebuild with `M2H_ANDROID_CERT_SHA256=<Play app signing cert SHA-256>` (the AAB remains signed with `m2h-release.jks` as upload key, but the Rust pin targets the Play app signing key). Re-run QA/string/signature/universal APK verification and update checksums before upload. **Do not upload the current AAB if Google will re-sign it with a different app signing key.**
3. **Upload the AAB** `dist/releases/v1.1.2/android/m2h-vpndns-v1.1.2-arm64-v8a.aab` (or the Option B rebuilt AAB), attached to the `v1.1.2` GitHub Release at `prince-m2hgamerz/M2H-VPN-DNS`, to Internal testing first. Verify Play Console accepts versionCode 4 / targetSdk 36 and that the AAB matches `SHA256SUMS-android.txt` (`749531d905a5cec917b0fcf1ddafd281f69311c7ffe7257f92e766080cbc9812`).
4. **App content declarations:**
   - Ads: No ads.
   - App access: No login; note VPN permission prompt is required to connect and DNS Shield works without an account.
   - Data safety: no user data collected/shared; diagnostic reports shared only on explicit user action; local data deleted by uninstall/clear storage. Mention optional QR-only camera access is on-device and not used for photos/videos.
   - Foreground service permissions: declare `specialUse` with subtype `vpn` and VPN use case; provide screen recording if requested.
   - Camera: optional, QR scanning only; explain in review notes.
   - Content rating: complete questionnaire (no ads, no user-generated content, no data sharing; Everyone/PEGI 3 candidate).
   - Target audience: 13+ (or 18+ to avoid Families policy).
   - Government/news/health/financial: No.
   - Privacy policy URL and contact email `help@m2hwebsolution.in`.
5. **VPN policy compliance:** uses Android `VpnService` (`M2hVpnService`), no ad injection or traffic tampering, DNS mode uses split route without default route, no developer telemetry. Ensure Play's VPN declaration and policy attestations are completed.
6. **Device smoke test:** install from the Internal testing Play link on physical Android hardware; grant VPN/notifications/camera as needed; start VPN sessions across modes, start DNS Shield, scan a test QR code, rotate device, test disconnect/kill and reinstall; confirm no crash and integrity gate passes. Run Play pre-launch report and fix any Android 14+/16 foreground-service findings.
7. **Signing hygiene:** back up `m2h-release.jks` and passwords offline; never commit keystores, `key.properties`, `dist/keys` seeds or workflow secrets; use GitHub encrypted secrets listed above; restrict repository write access to protect release workflows.

## Conclusion

The cleaned M.2.H VPN & DNS release removes all old-author/third-party tracking and update infrastructure, rotates signing and directory trust to M.2.H-controlled roots, self-hosts the signed directory, signed release feed and public website exclusively on Vercel (dedicated project `m2h-vpndns`; production deployment verified at `https://m2h-vpndns.vercel.app`, custom origin `https://m2hvpn.m2hwebsolution.in` attached), minimises permissions, hardens network fetch behavior (HTTPS-only redirects, signature verification, downgrade rejection), completes the rebrand, and ships a verified arm64 AAB with matching certificate pin. The custom origin `https://m2hvpn.m2hwebsolution.in` is live on Vercel with a verified certificate (`configured-correctly`), and the public repository `https://github.com/prince-m2hgamerz/M2H-VPN-DNS` and GitHub Release `v1.1.2` (AAB + `SHA256SUMS-android.txt`, download hash verified) are live. Subject to the Play App Signing choice, configuring the GitHub Actions/Vercel secrets, and performing the physical-device smoke test, the artifact is ready for Play Console internal testing and release submission.
