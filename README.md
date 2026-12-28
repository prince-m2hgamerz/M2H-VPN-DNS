<p align="center">
  <img src="./logo.png" alt="M.2.H VPN &amp; DNS logo" width="160" />
</p>

<h1 align="center">M.2.H VPN &amp; DNS</h1>

<p align="center">
  <strong>Private DNS. Protected traffic. Yours.</strong><br/>
  Cryptographically verified VPN tunneling and a standalone Rust DNS Shield for Android &amp; Windows.
</p>

---

## What is M.2.H VPN &amp; DNS?

**M.2.H VPN &amp; DNS** combines verified VPN locations with a local encrypted DNS shield. The client verifies an Ed25519-signed server directory before use and pairs it with **Cloudflare WARP**, **Double-Hop** routing, **Bring-Your-Own-Server (BYOS)** support and a pure-Rust **DNS Shield**.

Official website and signed metadata: **<https://m2hvpn.m2hwebsolution.in>**  
Source and releases: **<https://github.com/prince-m2hgamerz/M2H-VPN-DNS>**  
Latest Android release: **v1.1.3** (versionCode 5) — signed arm64 APK at <https://github.com/prince-m2hgamerz/M2H-VPN-DNS/releases/tag/v1.1.3>

This edition is a security-hardened rebrand:

- No analytics, crash reporters, trackers or advertising SDKs.
- Self-hosted signed directory and release feed on `https://m2hvpn.m2hwebsolution.in`, with a bundled verified directory fallback. There is no Flutter background auto-updater.
- Social links are limited to the official M.2.H channels below.

## Key Capabilities

- **Verified, Zero-MITM Node Directory** — Ed25519-signed directory served from the self-hosted official origin, verified against the public key embedded in the Rust core; stale mirror data can never silently downgrade a newer signed directory.
- **Adaptive Hyper-Race Tunneling (`sing-box` / `libbox`)** — Cloudflare WARP, Hysteria2/TUIC, VLESS Reality and record-fragmented TLS racing over pinned loopback probes, plus manual locations, Double-Hop and a BYOS encrypted vault.
- **Auto-Heal** — in-tunnel stall detection and parallel hot-swap without restarting the TUN interface.
- **Diagnostics & Control** — privacy-safe connection diagnostics (including signed release-feed verification), Gaming mode and a per-app Wi-Fi / Mobile Data firewall.
- **Standalone Rust DNS Shield (`dns_core`)** — encrypted **DoQ (RFC 9250)**, **DoH** and **DoT** with LRU caching, HaGeZi blocklist filtering, custom Allow/Block overrides, Gaming mode and a live query feed.
- **Platform-Native Security**
  - **Android:** dedicated `:vpn` `VpnService`, Android Keystore AES-256-GCM sealing, per-app split tunneling, Always-On support and Quick Settings tile.
  - **Windows:** Windows Filtering Platform kill switch, crash-safe proxy recovery journal, UAC elevation handoff and system tray integration.

## Self-hosted metadata and website

The static website and signed metadata live in [`public/`](public/) and are deployed to **Vercel** at `https://m2hvpn.m2hwebsolution.in`:

| Asset | Primary URL | Same-origin mirrors |
| --- | --- | --- |
| Signed server directory | `/manifest.json` + `/manifest.sig` | `/manifest.json.gz`, `/data/manifest.json`, `/data/manifest.json.gz` (each with sibling `.sig`) |
| Signed release feed | `/version.json` + `/version.sig` | `/m2h/version.json`, `/data/version.json`, `/updates/version.json` (each with sibling `.sig`) |
| Website pages | `/`, `/features`, `/directory`, `/security`, `/releases`, `/privacy`, `/terms`, `/support` | — |

The manifest public key is embedded in `rust_core/src/manifest.rs`; the version public key is embedded in `rust_core/src/integrity_registry.rs`. Private signing seeds live only in the gitignored `dist/keys/` directory and are never committed.

The Android app refreshes its verified directory from `https://m2hvpn.m2hwebsolution.in/manifest.json` when the cached copy is missing, expired or older than 15 minutes, falling back to the verified cache and then the bundled signed seed. The release feed is verified during connection diagnostics and by the Windows QA gate tool; it is not polled by a background updater.

## Architecture

- **UI:** Flutter
- **Core & DNS Engine:** Rust (`vpn_core`, `dns_core`, `flutter_rust_bridge`, `quinn`, `rustls`, `ed25519-dalek`, `rusqlite`)
- **Tunnel Runtime:** `sing-box` / `libbox`
- **Website & signed metadata hosting:** Vercel static deployment from `public/`

## Build, Privacy and Security

- Security audit, privacy policy and Play Store compliance notes: [`docs/security_audit_report.md`](docs/security_audit_report.md), [`docs/privacy_policy.md`](docs/privacy_policy.md), [`docs/play_store_compliance.md`](docs/play_store_compliance.md)
- Technical architecture: [`docs/architecture.md`](docs/architecture.md)
- Android engine notes: [`docs/android_engine.md`](docs/android_engine.md)
- Release publishing: [`docs/release_publishing.md`](docs/release_publishing.md)
- Public privacy policy: <https://m2hvpn.m2hwebsolution.in/privacy>

Build the signed arm64 Android release APK:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File app/tool/build_android_release.ps1
```

The wrapper builds `app/build/app/outputs/flutter-apk/app-release.apk`, verifies it with `apksigner`, `zipalign -c -P 16` and `aapt2 dump badging`, stages it at `dist/releases/v<version>/android/m2h-vpndns-v<version>-arm64-v8a.apk` and writes `SHA256SUMS-android.txt`. Release builds require `app/android/key.properties` (see `app/tool/create_release_keystore.ps1`) and inject the release certificate pin into the Rust core automatically.

---

## Official Channels

- Website: <https://m2hvpn.m2hwebsolution.in>
- GitHub: [@prince-m2hgamerz](https://github.com/prince-m2hgamerz)
- Instagram: <https://instagram.com/m2hgamerz>
- Telegram: <https://t.me/m2hgamerz>
- Email: <help@m2hwebsolution.in>

---

## License

MIT — see [`LICENSE`](LICENSE).

---

## Sponsor & Support

<div align="center">
  <table>
    <tr>
      <td align="center">
        <h3>Support This Project</h3>
        <p>If you find <strong>M2H-VPN-DNS</strong> helpful, consider supporting ongoing development!</p>
        <a href="https://paypal.me/m2hgamerz">
          <img src="https://img.shields.io/badge/Sponsor%20via%20PayPal-paypal.me%2Fm2hgamerz-00457C?style=for-the-badge&logo=paypal&logoColor=white" alt="Sponsor via PayPal" />
        </a>
      </td>
    </tr>
  </table>
</div>
