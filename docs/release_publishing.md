# Release publishing (M.2.H VPN & DNS)

M.2.H VPN & DNS trusts two independent Ed25519 roots:

| Root | Private seed (offline) | Embedded public key |
| --- | --- | --- |
| Manifest (server directory) | `dist/keys/manifest_signing_key.hex` | `rust_core/src/manifest.rs` `SIGNING_PUBLIC_KEY_HEX` = `bf159a0366a4f38ce0cc1a8d02a1030956b324f2551e085074f73a19b355f204` |
| Version / release seal | `dist/keys/version_signing_key.hex` | `rust_core/src/integrity_registry.rs` `VERSION_PUBLIC_KEY_HEX` = `f7116b5e2e8594ad00a4980437f12b1d484ffab48ce09295d82b69bdb724712d` |

`keys/` contains **public keys only**. Never commit or upload the private seeds from `dist/keys/`; back them up offline.

## Official origin and hosted endpoints

All built-in directory and release-feed endpoints resolve to the self-hosted official origin **`https://m2hvpn.m2hwebsolution.in`**, a Vercel static deployment of `public/`. No third-party mirror, legacy Vesper host, `gh-pages` branch or Cloudflare Pages/Wrangler configuration is used.

| Feed | Primary | Same-origin aliases (byte-identical) |
| --- | --- | --- |
| Directory | `/manifest.json` + `/manifest.sig` | `/manifest.json.gz`, `/data/manifest.json` + `/data/manifest.sig`, `/data/manifest.json.gz` |
| Release feed | `/version.json` + `/version.sig` | `/m2h/version.json` + `.sig`, `/data/version.json` + `.sig`, `/updates/version.json` + `.sig` |

Website pages on the same origin: `/`, `/features`, `/directory` (live signed-directory viewer), `/security`, `/releases`, `/privacy`, `/terms`, `/support`, plus `404.html`. Play Console privacy policy URL: **https://m2hvpn.m2hwebsolution.in/privacy**. Release page: **https://m2hvpn.m2hwebsolution.in/releases**.

Runtime behaviour (`rust_core/src/directory_registry.rs`, `rust_core/src/integrity_registry.rs`, `rust_core/src/loader.rs`, `rust_core/src/version_feed.rs`):

- The Flutter app's default directory URL is `https://m2hvpn.m2hwebsolution.in/manifest.json` (`AppConfig.defaultManifestUrl`, overridable at build time with `--dart-define=MANIFEST_URL=...`).
- At startup the verified cache and the bundled `app/assets/directory/manifest.json` seed are merged (newer verified copy wins). A refresh runs only when the copy is missing, expired or older than 15 minutes, or when the user taps refresh. The Rust loader walks `/manifest.json` → `/manifest.json.gz` → `/data/manifest.json` → `/data/manifest.json.gz` with a 4 s per-mirror budget, checks Ed25519 over the exact decompressed manifest bytes against the embedded manifest key, refuses downgrades, and falls back to the verified cache.
- A custom URL on another host is used alone (no built-in mirrors) and must still verify against the embedded M.2.H manifest key; redirects are capped at five and must stay on HTTPS (loopback HTTP only for local testing).
- `version.json` / `version.sig` are verified with the embedded version key and required HTTP `Date` header when connection diagnostics run (`rust_core/src/diagnostics.rs`) and by the Windows QA gate (`rust_core/src/bin/windows_qa.rs` → `api::gate_verify`). There is no Flutter background updater or periodic version poller.

## Signed release feed

`version.json` and `version.sig` at the repository root, `public/`, `public/m2h/`, `public/data/` and `public/updates/` are byte-identical copies. Current feed: version `1.1.2`, build `4`, `release_utc` `2026-12-26T14:10:00Z`, `deadline_utc` `2027-12-31T23:59:59Z`, Android download URL pointing at the `v1.1.2` GitHub Release.

To regenerate, re-sign, verify and stage every mirror:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File app/tool/sign_version_manifest.ps1 `
  -Version 1.1.2 -LatestBuild 4 `
  -DeadlineUtc '2027-12-31T23:59:59Z' `
  -NotesEn 'M.2.H VPN & DNS 1.1.2 ...'
```

The script writes `public/version.json` + `version.sig`, verifies the signature with `m2h-sign-release`, then copies the pair to `public/m2h/`, `public/data/`, `public/updates/` and the repository root. The equivalent manual commands are:

```powershell
cargo run -q -p node_aggregator --bin m2h-sign-release -- sign version.json --key dist/keys/version_signing_key.hex
cargo run -q -p node_aggregator --bin m2h-sign-release -- verify version.json version.sig
```

## Directory manifest

The bundled signed directory in `app/assets/directory/` (and its public snapshot under `public/manifest.json`, `public/manifest.sig`, `public/manifest.json.gz`, `public/data/`) was built and signed for the new manifest key:

- `key_id` `659b74f4033d1642`, `generated_at` 1798272927 (2026-12-26T08:15:27Z), `expires_at` 2113632927 (2036-12-23T08:15:27Z)
- 21 locations, 76 nodes, 15 countries
- `manifest.json`: 55,748 bytes, SHA-256 `11a64ee6a60e9cd3fd2e7acacd367173480b223e613268c1bab3225528b029d5`
- `manifest.json.gz`: 6,368 bytes (deterministic, mtime 0), SHA-256 `cea86c1adb755b36d2e475e2e3b19145ee3538e88b2652746c1ccef93294057e`

Rebuild with the pipeline:

```powershell
cd node_pipeline
cargo run --release -p node_aggregator --bin node-aggregator -- --help
```

`.github/workflows/update-manifest.yml` regenerates, validates and deploys the directory every 20 minutes:

1. Downloads the checksum-verified sing-box 1.14.11 binary and DB-IP City Lite MMDB, restores rolling uptime state, and materializes the manifest signing seed from the `NODE_SIGNING_KEY_HEX` repository secret.
2. Runs `node-aggregator` and enforces the zero-MITM gate (`insecure_nodes_count == 0`). Audited `dist/` files are uploaded as a workflow artifact.
3. When at least one node passed verification on the default branch, stages `public/` as `site/` with the fresh `dist/manifest.json`, `manifest.sig` and `manifest.json.gz` in both `site/` and `site/data/`, then deploys `./site` to Vercel production with `vercel deploy ./site --prod` using the `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` repository secrets.

The workflow never commits generated feeds. The committed snapshots under `public/` and `app/assets/directory/` are refreshed intentionally when cutting an app release: copy the validated `dist/manifest.json`, `manifest.sig` and `manifest.json.gz` into `app/assets/directory/` and `public/` (+ `public/data/`), rebuild the app so the bundled seed matches, and commit them with the release.

## Website and Vercel deployment

`public/` is a self-contained static site (HTML, `styles.css`, `app.js`, local fonts and images, no external scripts, analytics or trackers). `vercel.json` exists as **two identical copies** — at the repository root and at `public/vercel.json` — enabling clean URLs (`/features`, `/directory`, `/releases`, `/privacy`, ...), setting `Cache-Control: public, max-age=0, must-revalidate` for signed feeds and aliases, and applying CSP (`'self'` only), HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` and `Permissions-Policy` headers. Vercel Git deployments read the root `vercel.json` while serving the auto-detected `public/` output directory; CLI deployments from `public/` or staged `site/` read the copy inside that directory. Keep both files identical.

The dedicated Vercel project `m2h-vpndns` (separate from `m2hwebsolution.in`) is linked to the `prince-m2hgamerz/M2H-VPN-DNS` GitHub repository with production branch `main`, so pushing to `main` auto-deploys the site. The custom subdomain `m2hvpn.m2hwebsolution.in` is attached to it with the Cloudflare record `CNAME m2hvpn → c80d1b54c783f9b8.vercel-dns-017.com.` (proxy off / DNS only).

Manual deployment from a workstation authenticated with the Vercel CLI:

```powershell
npx vercel deploy public --prod --project m2h-vpndns
```

If Git deployments ever serve 404s for clean URLs (`/privacy`, `/releases`) or omit the CSP headers, check that the root `vercel.json` exists and matches `public/vercel.json`.

## Android release

Verified release artifact: `dist/releases/v1.1.2/android/m2h-vpndns-v1.1.2-arm64-v8a.aab`  
Published on GitHub Releases: `https://github.com/prince-m2hgamerz/M2H-VPN-DNS/releases/tag/v1.1.2` (AAB + `SHA256SUMS-android.txt`).

| Field | Value |
| --- | --- |
| Size | 71,560,411 bytes |
| SHA-256 | `749531d905a5cec917b0fcf1ddafd281f69311c7ffe7257f92e766080cbc9812` |
| Package / version | `com.m2hwebsolution.vpndns` / `1.1.2` (versionCode 4) |
| SDK | minSdk 24, targetSdk 36, compileSdk 37 |
| Native ABI | `arm64-v8a` only (7 native `.so` files, all 16 KB ELF LOAD-aligned) |
| Signing cert | `app/android/m2h-release.jks`, alias `m2h-release`, `CN=M.2.H VPN and DNS, OU=M.2.H, O=M.2.H Web Solution, L=Private, ST=Private, C=IN` |
| Cert SHA-256 | `b8e94055d6dbad2d9b14a411bff74febef1e65b682db64d8ac11eeba0e55df76` |
| Signature files | `META-INF/M2H-RELE.SF`, `META-INF/M2H-RELE.RSA` |

Build from source:

```powershell
cd app
flutter build appbundle --release --target-platform android-arm64
```

Or run the wrapper from the repository root, which builds without Dart obfuscation, clears `M2H_DEV_UPDATE_ORIGIN`, verifies the AAB signature and signer fingerprint, copies the AAB into `dist/releases/v1.1.2/android/`, and writes `SHA256SUMS-android.txt`:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File app/tool/build_android_release.ps1
```

Use `-SkipBuild` to verify the artifact already present in `dist/releases/v1.1.2/android/` without rebuilding. `-ExpectedUploadCertSha256` overrides the expected upload-key fingerprint if the signing key is rotated.

- Requires `app/android/key.properties` pointing at the release keystore (both `key.properties` and `*.jks` are gitignored). The Gradle task `buildRustCore` sets `M2H_REQUIRE_CERT_PIN=1` so the Rust gate in `libvpn_core.so` pins the installed APK certificate:
  - If `M2H_ANDROID_CERT_SHA256` is unset, Gradle reads the SHA-256 from `key.properties` with `keytool` and embeds that digest (masked at compile time).
  - If `M2H_ANDROID_CERT_SHA256` is set to a valid 64-hex SHA-256 (colon-separated fingerprint accepted), that digest is embedded instead. Use this for Play App Signing **Option B** with the Play Console **app signing key** certificate SHA-256; the AAB is still signed with `m2h-release.jks` as the upload key.
  - If the override is non-empty but invalid, the build fails.
- The M.2.H Rust pin is verified from the generated `cert_pin.rs` for the release build and decodes to `b8e94055d6dbad2d9b14a411bff74febef1e65b682db64d8ac11eeba0e55df76`.
- Back up `m2h-release.jks` and its passwords offline. The legacy `vesper-release.jks` is retired and kept only in the gitignored `dist/keys/legacy-vesper/` backup; it must not be reused. The old `vesper-v1.1.2-arm64-v8a.apk` and workspace-root `Vesper-v1.1.2-release.apk` (both signed with the retired key, package `com.vesper.vesper`) were moved out to quarantine and are not release artifacts.
- See `docs/play_store_compliance.md` for the Play App Signing Option A/Option B certificate-pin decision before uploading any AAB.

Post-build verification for this artifact:

- `jarsigner -verify -verbose -certs` reports `jar verified.` with only `CN=M.2.H VPN and DNS...` entries; `keytool -printcert -jarfile` reports the pinned SHA-256 above.
- `bundletool validate` succeeds; `dump manifest` confirms only the declared permissions/components and `allowBackup=false`/`usesCleartextTraffic=false`.
- A universal verification APK generated with `bundletool build-apks --mode=universal` and signed with `m2h-release.jks` passes `zipalign -c -P 16 -v 4`, `apksigner verify` (v2/v3, RSA 4096, pinned cert) and `aapt2 dump badging`; all 7 native libraries have 16 KB-compatible ELF LOAD alignment (`0x4000` or `0x10000`).
- `node app/tool/qa_strings_audit.js` scans all extracted AAB entries (including every `.so`, `classes*.dex`, resources, assets and signature metadata) and reports zero forbidden plaintext, zero legacy URL strings and zero disallowed old-brand strings. Only allowlisted `io.vesper.libbox` and build-workspace path runs remain.
- `libvpn_core.so` contains zero legacy `Vsp*` strings (`VspCore`, `Vsp-DNS-Shield`, `vsp-healthcheck`, `vsp-adblock`, `vsp-direct`); the new `M2H*`/`m2h-*` identifiers are present.
- `cargo fmt --all --check` passes, and `cargo test --workspace` passes 253 tests when the checksum-verified sing-box 1.14.11 binary is staged (`M2H_SING_BOX_BIN`). Flutter `analyze` is clean and `flutter test` passes 139 tests (1 skipped).
- The release feed signature, manifest signature and live endpoints are verified against the deployed Vercel site (`/manifest.json`, `/manifest.sig`, `/manifest.json.gz`, `/version.json`, `/version.sig` and the `/data/`, `/m2h/`, `/updates/` aliases) — see `docs/security_audit_report.md` for the recorded evidence.

The Linux GitHub Actions release workflow `.github/workflows/build-android.yml` builds the same arm64 AAB from source using repository secrets `M2H_ANDROID_KEYSTORE_BASE64`, `M2H_ANDROID_STORE_PASSWORD`, `M2H_ANDROID_KEY_ALIAS`, `M2H_ANDROID_KEY_PASSWORD` and optional `M2H_ANDROID_CERT_SHA256` (Play App Signing Option B). It installs Android platform 37 and build-tools 37.0.0, stages checksum-verified sing-box 1.14.11 for tests, and checks the signed AAB and ABI payload. It has not been executed on a GitHub runner from this workstation; trigger it after pushing and verify the resulting AAB hash/signature.

## Windows release and integrity seal

Windows release builds ship `integrity.json` + `integrity.sig` beside `m2h-vpndns.exe` (Ed25519 over SHA-256 hashes of `m2h-vpndns.exe`, `vpn_core.dll`, `sing-box.exe`, `wintun.dll`, `data/app.so`, plus `m2h-helper.exe` when present). `vpn_core` verifies the seal and checks for debuggers before starting engines.

```powershell
cargo run -q -p node_aggregator --bin m2h-sign-release -- integrity app/build/windows/x64/runner/Release
```

## Key rotation

```powershell
cargo run -q -p node_aggregator --bin m2h-sign-release -- keygen --out-dir keys-new
```

Store the new private seed offline, replace the embedded public key, rebuild, and keep old private keys archived only as long as needed to verify historical releases.
