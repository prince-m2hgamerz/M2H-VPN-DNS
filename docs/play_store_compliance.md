# Google Play submission and compliance — M.2.H VPN & DNS

## Release identity

| Field | Value |
| --- | --- |
| App name | M.2.H VPN & DNS |
| Package / applicationId | `com.m2hwebsolution.vpndns` |
| Version name / code | `1.1.3` / `5` |
| Min SDK | 24 (Android 7.0) |
| Target SDK | 36 (Android 16) |
| Compile SDK | 37 |
| Native ABIs | `arm64-v8a` only (64-bit) |
| Artifact | `dist/releases/v1.1.3/android/m2h-vpndns-v1.1.3-arm64-v8a.apk` (93,577,935 bytes, SHA-256 `ccb4e7334094839321deb2e45bed1a118568de3148c2bddab364a913d1376b92`); for a Play upload an AAB can be built from the same source with `flutter build appbundle --release --target-platform android-arm64` |
| Ads | None |
| Accounts | None |
| In-app purchases | None |
| Content rating | Everyone / PEGI 3 candidate (no user content, no ads, no purchases); complete the Play questionnaire |
| Privacy policy URL | `https://m2hvpn.m2hwebsolution.in/privacy` (official Vercel-hosted site; source of truth `docs/privacy_policy.md` / `public/privacy.html`) |
| Website | `https://m2hvpn.m2hwebsolution.in` (self-hosted signed directory and release feed on the same origin) |

## Permissions and declarations

Declared permissions (merged manifest):

- `INTERNET`, `ACCESS_NETWORK_STATE`, `ACCESS_WIFI_STATE`, `WAKE_LOCK` — normal.
- `FOREGROUND_SERVICE` + `FOREGROUND_SERVICE_SPECIAL_USE` (service subtype `vpn`, declared via `<property android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE" android:value="vpn"/>`) — in Play Console complete the **Foreground Service Permissions** declaration for "special use" with the VPN use case; attach a short screen recording of a VPN session if requested.
- `POST_NOTIFICATIONS` — runtime prompt; used for the ongoing VPN/DNS notification. The app works without it (Android 13+ suppresses the notification).
- `CAMERA` — runtime prompt; used only by the in-app QR scanner (`M2hQrScannerActivity`) to import a BYOS configuration. Camera frames are decoded on-device, never stored and never sent anywhere. It is not a photo/video-library permission; mention the QR-only use in review notes and select no collected data in Data safety.
- `BIND_VPN_SERVICE` — system permission required by `VpnService`; the service is `exported="false"` with `android:permission="android.permission.BIND_VPN_SERVICE"`.
- `com.m2hwebsolution.vpndns.permission.INTERNAL_BROADCAST` — signature-level custom permission for internal broadcasts.
- Removed: `QUERY_ALL_PACKAGES` is **not** declared. The split-tunnel app picker uses `<queries>` for `ACTION_MAIN`/`CATEGORY_LAUNCHER`, which only exposes launchable apps and does not require the sensitive `QUERY_ALL_PACKAGES` permission or Play's justification form.

No dangerous or special permissions beyond CAMERA, POST_NOTIFICATIONS and the VPN service are used. No background location, SMS, contacts, call log, media, or accessibility access.

## Data safety form (answers)

- **Does your app collect or share any of the required user data types?** No.
  - No account creation, no analytics, no crash logs, no device identifiers, no location, no contacts, no purchases, no personal info sent to the developer.
  - Diagnostic reports leave the device only when the user explicitly chooses to share them.
- **Is all of the user data collected by your app encrypted in transit?** Yes (all app traffic is TLS/DoQ/DoH/DoT or inside the user's VPN tunnel; the app has no cleartext network traffic — `usesCleartextTraffic="false"` and cleartext is limited to loopback).
- **Do you provide a way for users to request that their data be deleted?** Not applicable (no developer-held data). Local data is deleted by clearing app storage or uninstalling.
- **Data types:** none selected. (If Play's reviewer considers an IP address reaching a third-party VPN/DNS endpoint "collection", note the app itself sends nothing to the developer; the Data Safety help centre treats on-device processing and user-directed routing through a third-party service as not collected by the developer when not transmitted off-device to the developer.)

## VPN policy compliance

Google Play's VPN policy requires VPN apps to use `VpnService` and not to inject ads, redirect traffic, or tamper with other apps. M.2.H VPN & DNS:

- Uses Android's `VpnService` (`M2hVpnService`) exclusively, with `M2hQrScannerActivity`, `MainActivity` and the Quick Settings tile as the only exported components.
- Does not inject ads or modify HTTP traffic.
- DNS Shield uses a DNS-only split route (`10.0.0.2/32`, `fd00::2/128`) with no default route when running in DNS mode.
- Does not collect or sell browsing data; no developer-operated telemetry endpoint exists in the binary.
- Does not poll for updates in the background. Its only built-in metadata origin is the official self-hosted site `https://m2hvpn.m2hwebsolution.in`: the signed server directory is refreshed only when the cached copy is missing, expired or older than 15 minutes (or on manual refresh), and the signed release feed (`/version.json` + `version.sig`) is checked only when connection diagnostics run. All other endpoints are user-chosen VPN/DNS destinations, service providers required for the requested feature (Cloudflare WARP, blocklist hosts) or neutral connectivity checks; there is no analytics, telemetry or advertising endpoint.

## App content declarations

- **App access:** All functionality is available without login. Note in "App access instructions" that granting the Android VPN permission prompt is required to connect, and that DNS Shield can be tested without a VPN account.
- **Ads:** No ads.
- **Content rating:** Complete the questionnaire; no violence, sex, profanity, drugs, gambling, user-generated content or data sharing.
- **Target audience:** 13+ (or 18+ if you prefer to avoid the Families policy; the app is not designed for children).
- **News / COVID / government / financial / health apps:** No.
- **Data deletion URL:** Not applicable.

## Signing and Play App Signing — critical

The Rust Android gate (`M2hGateNative`) reads the **installed APK's** signing certificate SHA-256 via `PackageManager.GET_SIGNING_CERTIFICATES` and compares it with the digest injected at build time from `app/android/key.properties` (`b8e94055d6dbad2d9b14a411bff74febef1e65b682db64d8ac11eeba0e55df76` for the M.2.H release keystore `app/android/m2h-release.jks`, alias `m2h-release`, certificate `CN=M.2.H VPN and DNS, OU=M.2.H, O=M.2.H Web Solution, L=Private, ST=Private, C=IN`).

The legacy Vesper keystore from the pre-rebrand build is retired, is not used by this release and was moved out of `app/android/` to the gitignored backup under `dist/keys/legacy-vesper/`.

**If Google Play re-signs the AAB with a Play-managed app signing key, the installed APK's digest will differ from the upload-key digest and the in-app gate (`ERR_INTEGRITY_FAILED`) will refuse to start the VPN/DNS engine.** Before publishing:

- **Option A (recommended):** Enrol in Play App Signing using `m2h-release.jks` as the **app signing key** (export the private key with Google's `pepk.jar` and upload the encrypted key when Play Console asks for an existing app signing key). Installed APKs are then signed by the same certificate and the pin matches without rebuilding.
- **Option B:** Let Google Play generate and manage the app signing key. After Play Console shows **App signing key certificate → SHA-256**, rebuild the AAB with `M2H_ANDROID_CERT_SHA256=<play-app-signing-cert-sha256>` set in the environment. The Gradle task `buildRustCore` honors a valid 64-hex (colon-separated fingerprints are also accepted) `M2H_ANDROID_CERT_SHA256` override and only falls back to reading `key.properties` when it is unset; an invalid non-empty value fails the build. The AAB stays signed with `m2h-release.jks` as the upload key while the embedded pin targets the Play app signing key. Do not upload an AAB pinned to the upload key.
- The certificate SHA-256 must be the **app signing key** certificate shown in Play Console, not the upload certificate, and must be updated if Play re-keys the app.
- Keep the upload keystore and passwords backed up offline. Losing them (without Play App Signing recovery) prevents updates.

## Pre-upload checklist

1. Build the signed arm64 APK with `powershell -NoProfile -ExecutionPolicy Bypass -File app/tool/build_android_release.ps1 -Version 1.1.3` (see `docs/release_publishing.md`); build a Play upload AAB with `cd app && flutter build appbundle --release --target-platform android-arm64`.
2. Confirm the APK is signed with `b8e94055d6dbad2d9b14a411bff74febef1e65b682db64d8ac11eeba0e55df76`, contains only `lib/arm64-v8a/` and targets SDK 36: `apksigner verify --verbose --print-certs`, `zipalign -c -P 16 -v 4` and `aapt2 dump badging` succeed. For an AAB, use `jarsigner -verify` / `keytool -printcert -jarfile` / `bundletool validate`. See `docs/release_publishing.md` for the v1.1.3 APK verification results and `docs/security_audit_report.md` for the v1.1.2 baseline audit and AAB verification log.
3. Run `node app/tool/qa_strings_audit.js <extracted-aab-directory>` on a Play AAB and confirm no forbidden plaintext or legacy URLs. The only allowed old-name occurrences in the shipped engine are the pinned third-party binary compatibility namespace `io.vesper.libbox` and the build-machine workspace path embedded in Dart stack-map metadata.
4. Confirm the public privacy policy is live at `https://m2hvpn.m2hwebsolution.in/privacy` (deployed from `public/privacy.html`, which mirrors `docs/privacy_policy.md`) and paste that URL into Play Console → App content → Privacy policy. The local Markdown file is not itself a public URL.
5. Complete Data safety, the Foreground Service `specialUse` (VPN) declaration, content rating, target audience and ads declarations. Mention that camera access is optional and used only for on-device QR scanning; no data is collected.
6. Resolve the Play App Signing certificate-pin decision above **before** rolling out to any track. The v1.1.3 artifact shipped with this release is pinned to `b8e94055d6dbad2d9b14a411bff74febef1e65b682db64d8ac11eeba0e55df76` (the M.2.H release key). Under Play App Signing with a Google-generated app signing key, an AAB must be rebuilt with `M2H_ANDROID_CERT_SHA256=<Play app signing certificate SHA-256>`.
7. Upload the AAB to Internal testing (or install the signed arm64 APK directly for a smoke test), install through the Play-generated link on a physical Android device, grant VPN permission, start a VPN session and a DNS Shield session, and verify no crash and that the gate passes. This on-device smoke test has not been performed in the build environment.
