# M.2.H VPN &amp; DNS — Flutter application

Android and Windows client for the self-hosted, Ed25519-signed M.2.H server directory at `https://m2hvpn.m2hwebsolution.in`.

```bash
flutter pub get
flutter analyze
flutter test
flutter run -d windows
```

The default directory endpoint is `https://m2hvpn.m2hwebsolution.in/manifest.json` (`lib/core/app_config.dart`). The signed directory bundled in `assets/directory/` is the verified offline fallback. A build can override the default endpoint with `--dart-define=MANIFEST_URL=...`; a user-configured URL in Settings is treated as a custom signed source and must verify against the same embedded M.2.H manifest public key.

Native Rust core (no Flutter plugins required):

- Windows: `windows/runner/CMakeLists.txt` POST_BUILD compiles `vpn_core` and stages `vpn_core.dll` beside `m2h-vpndns.exe`; see `windows/build_rust.cmake`.
- Android: `android/app/build.gradle.kts` runs `cargo ndk` into `jniLibs` (arm64-v8a) before Gradle packages the App Bundle. It requires `cargo install cargo-ndk`, the `aarch64-linux-android` Rust target and NDK 28.2.13676358.

Design system: `lib/theme/`; screens: `lib/features/`; FRB bindings: `lib/rust/`
(regenerate only with a matching `flutter_rust_bridge_codegen` version and `../flutter_rust_bridge.yaml`).

Android uses a real libbox `VpnService` plus the pure-Rust DNS Shield split-route engine (`dns_core`), sealed Always-On plans, a BYOS vault and a live DNS query feed. Windows tunnel enforcement covers WARP WireGuard, Global Location, Double-Hop, WinINet proxy save/restore, crash recovery and foreground Clash telemetry. Windows TUN/UAC and the macOS Network Extension are not delivered; see `../docs/android_engine.md`, `../docs/mobile_engine.md` and `../docs/macos_signing.md`.

Privacy policy and store compliance: [`../docs/privacy_policy.md`](../docs/privacy_policy.md) (public: <https://m2hvpn.m2hwebsolution.in/privacy>) and [`../docs/play_store_compliance.md`](../docs/play_store_compliance.md).
