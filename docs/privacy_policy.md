# Privacy Policy — M.2.H VPN & DNS

**Effective date:** 26 December 2026
**App:** M.2.H VPN & DNS (`com.m2hwebsolution.vpndns`)
**Developer:** M.2.H Web Solution
**Contact:** help@m2hwebsolution.in
**Public URL:** https://m2hvpn.m2hwebsolution.in/privacy

## Summary

M.2.H VPN & DNS is a VPN and encrypted-DNS client. **We do not collect, sell, rent, or share personal data.** There is no account, no analytics SDK, no crash reporter, no advertising SDK, and no tracking code in the app. The app does not send accounts, identifiers, analytics, or telemetry to M.2.H Web Solution. Its only requests to M.2.H infrastructure are the signed directory refresh and diagnostic metadata checks described below.

## Information the app handles on your device

All of the following stays on your device unless you explicitly share it:

- **App preferences and settings** (selected mode, theme, language, selected server location).
- **VPN server directory cache and verification state** — the server directory ships inside the app bundle and is also refreshed from the official self-hosted origin; it is verified locally with an Ed25519 signature and cached on-device.
- **Bring-Your-Own-Server (BYOS) profiles** — imported configuration URIs are stored in an encrypted local vault (AES-256-GCM; keys protected by Android Keystore on Android or the Windows private vault on Windows).
- **Local diagnostic and connection logs** — recent probe results, DNS query history (up to 500 entries), and exported diagnostic reports are stored locally. A diagnostic report is only shared if you tap the share/save action yourself.
- **Per-app split-tunneling selection** — the list of launchable apps on your device is read locally to populate the app picker and is cached on-device (`split_apps.json`). It is never uploaded.

You can clear locally stored data by clearing the app's storage or uninstalling the app.

## Network connections the app makes

To provide the service you request, the app connects to:

1. **VPN servers and Cloudflare WARP** — the locations and protocols you choose (or that the app races for you). Traffic passing through a VPN server or WARP is necessarily handled by that endpoint operator.
2. **Encrypted DNS resolvers** — the DNS provider you select in DNS Shield (for example AdGuard, Control D, Cloudflare 1.1.1.1, Quad9, Google Public DNS or DNS4EU) using DoQ, DoH or DoT.
3. **DNS blocklist lists** — only when you request a blocklist update, the app downloads publicly hosted HaGeZi filter lists from jsDelivr, GitLab or Codeberg.
4. **Connectivity checks and WARP registration** — direct requests to `https://1.1.1.1/cdn-cgi/trace` (and its IPv6 equivalent), `https://www.cloudflare.com/cdn-cgi/trace`, `https://speed.cloudflare.com/__down` (64–256 KB test payloads), `https://www.google.com/generate_204`, and `https://connectivitycheck.gstatic.com/generate_204` to measure reachability and throughput and to detect captive portals. When you first use Cloudflare WARP (or a mode that relies on it), the app registers an anonymous WARP device by POSTing generated WireGuard/ECDSA public keys and generic client metadata to `https://api.cloudflareclient.com/v0a2158/reg`; no account, email address or device identifier is sent, and the resulting device credentials are stored locally in the encrypted vault.
5. **Official self-hosted directory and release metadata** — the app uses `https://m2hvpn.m2hwebsolution.in` as its only built-in metadata origin. At startup it loads the verified on-device cache or the signed directory bundled in the app, and refreshes from the official origin when the cached copy is missing, expired, or older than 15 minutes, or when you tap refresh. Requests retrieve `/manifest.json` (or its gzip transport form `/manifest.json.gz`) and the sibling `/manifest.sig`, with same-origin fallbacks under `/data/`, and may send conditional `ETag` / `If-Modified-Since` headers. When you run connection diagnostics, the app also retrieves the signed release feed (`/version.json` and `/version.sig`, plus same-origin fallbacks) and probes the same-origin directory mirrors. These HTTPS requests necessarily disclose standard request metadata (such as IP address, user agent, requested path, and time) to the origin and its hosting provider. The app sends no account identifier, device identifier, contacts, or browsing history with these requests. The signed release feed is not used for advertising or profiling, and there is no background auto-updater.
6. **Custom signed directory URL** — if you configure a different HTTPS manifest URL in Settings (or the builder supplies one at build time), the app contacts that URL and its sibling `manifest.sig` (loopback HTTP is accepted only for local testing; redirects must stay on HTTPS or loopback). The manifest must verify against the embedded M.2.H Ed25519 public key. The URL you enter is the only directory host contacted for a custom source; no built-in mirrors are used for it.
7. **Social links** — only when you tap a social link, the app opens your browser or email app for the official M.2.H channels; the app itself does not contact those services.

These requests necessarily reveal your IP address to the respective endpoint operator, as any internet connection does. M.2.H Web Solution does not receive, log, or have access to your VPN traffic, DNS queries, or WARP credentials.

## Permissions and why they are used

| Permission | Purpose |
| --- | --- |
| `INTERNET`, `ACCESS_NETWORK_STATE`, `ACCESS_WIFI_STATE` | Establish the VPN/DNS connections and react to network changes. |
| `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_SPECIAL_USE` | Keep an active VPN or DNS Shield session running with an ongoing notification (Android 14+ foreground service type "specialUse", subtype `vpn`). |
| `POST_NOTIFICATIONS` | Show the VPN/DNS status and Disconnect action (Android 13+; optional, requested at runtime). |
| `WAKE_LOCK` | Keep the connection stable while the screen is off. |
| `CAMERA` | Scan a QR code to import a BYOS configuration. Processing happens entirely on-device; images are never stored or uploaded. Optional. |
| `BIND_VPN_SERVICE` (system-enforced) | Required for any Android `VpnService`. |

The app does **not** request location, contacts, SMS, call logs, storage/media, microphone, or `QUERY_ALL_PACKAGES`. The app picker only lists launchable apps visible through the standard Android launcher query.

## Third-party services

- **Cloudflare** — WARP registration and relays (`api.cloudflareclient.com`, Cloudflare WARP network), the `1.1.1.1` / `cloudflare.com` / `speed.cloudflare.com` connectivity and speed-test endpoints, and Cloudflare Public DNS (`1.1.1.1`) if you select it. Cloudflare's privacy policy applies to those requests.
- **Google** — `www.google.com/generate_204` and `connectivitycheck.gstatic.com/generate_204` reachability checks, and Google Public DNS (`8.8.8.8` / `dns.google`) if you select it. Google's privacy policy applies to those requests.
- **VPN servers in the signed directory** — the app connects only to the location/protocol you select (or that it races on your behalf). Those endpoints are operated by third parties and have their own privacy policies; traffic passing through them is necessarily handled by their operators.
- **DNS providers** — the resolver you choose in DNS Shield (for example AdGuard, Control D, Cloudflare, Quad9, Google Public DNS or DNS4EU) receives your DNS queries under its own privacy policy.
- **HaGeZi filter lists** — hosted on jsDelivr, GitLab and Codeberg; contacted only when you manually update blocklists. Their hosts' privacy policies apply to those downloads.
- **GitHub** — if you tap the GitHub social link or a release link, it opens your browser. The app itself does not contact GitHub.
- **Vercel** — the static website and signed metadata at `m2hvpn.m2hwebsolution.in` are hosted on Vercel. Vercel processes standard web request logs (such as IP address, user agent, requested path, and timestamp) to deliver and secure the site under Vercel's privacy policy. M.2.H Web Solution does not build user profiles or run analytics on those logs.
- The app contains no Google Play Services, Firebase, analytics, crash reporting, or advertising components.

## Children's privacy

The app is not directed at children under 13. We do not knowingly collect data from anyone, including children.

## Data retention and deletion

We hold no user data. Local app data remains on your device until you clear app storage or uninstall the app.

## Security

Directory and version records are verified with Ed25519 signatures; release builds pin the Android signing certificate and verify the native gate before starting any engine. No method of electronic storage or transmission is 100% secure, but we design the app to minimise what is stored or transmitted.

## Changes to this policy

We may update this policy as the app evolves. The current version will always be available at https://m2hvpn.m2hwebsolution.in/privacy, and material changes will be noted in the app's release notes.

## Contact

Questions about this policy: **help@m2hwebsolution.in**

- Instagram: https://instagram.com/m2hgamerz
- Telegram: https://t.me/m2hgamerz
- GitHub: https://github.com/prince-m2hgamerz
