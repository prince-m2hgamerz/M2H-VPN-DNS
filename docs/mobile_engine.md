# Mobile engine status

## Android

The Android tunnel is implemented in
[`android_engine.md`](android_engine.md). It uses a source-built
`libbox.aar` v1.14.11 (pinned SHA-256 in `app/android/app/libs/libbox.aar.sha256`)
and the system TUN stack, a dedicated `:vpn` foreground service, sealed plans,
Always-On network-gated restore, Android Keystore secrets and BYOS vault, DNS
Shield, hardware-proven per-app exclusions, real exit/leak verification,
screen-off telemetry pause, a QR importer and a Quick Settings tile. The
release APK is R8-shrunk and release-signed.

Build:

```powershell
cd app
flutter build apk --release --target-platform android-arm64
```

The signed arm64 APK is written to
`app/build/app/outputs/flutter-apk/app-release.apk`. Install a local test
build on a connected device with `flutter install --release` or
`adb install -r app/build/app/outputs/flutter-apk/app-release.apk`. For a
Play upload, build an AAB instead with
`flutter build appbundle --release --target-platform android-arm64`
(`app/build/app/outputs/bundle/release/app-release.aab`); an `.aab` cannot be
installed with `adb install`.

The AAR is gitignored; its SHA-256 provenance is committed at
`app/android/app/libs/libbox.aar.sha256`.

## macOS

macOS remains a genuine platform gap, not a stubbed implementation:

- sing-box does not publish a ready-made `Libbox.xcframework`;
- a Network Extension requires a paid Apple Developer account and an approved
  `packet-tunnel-provider` provisioning profile;
- the Xcode project, Network Extension target, App Group IPC and packet tunnel
  provider must be built on macOS.

See [`macos_signing.md`](macos_signing.md) for the exact Xcode, entitlement,
App Group and notarization steps.
