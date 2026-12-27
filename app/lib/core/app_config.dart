abstract final class AppConfig {
  /// Official self-hosted Ed25519-signed directory. The bundled signed seed is
  /// used as the offline fallback; MANIFEST_URL can override the built-in
  /// endpoint at build time.
  static const String defaultManifestUrl =
      'https://m2hvpn.m2hwebsolution.in/manifest.json';

  static const String _manifestOverride = String.fromEnvironment(
    'MANIFEST_URL',
  );

  static String get manifestUrl =>
      _manifestOverride.isNotEmpty ? _manifestOverride : defaultManifestUrl;

  static const String productName = 'M.2.H VPN & DNS';
  static const String shortName = 'M.2.H';
  static const String version = '1.1.9';
  static const String buildNumber = '11';
  static const String androidPackage = 'com.m2hwebsolution.vpndns';
  static const String supportEmail = 'help@m2hwebsolution.in';
  static const String tagline = 'Private DNS. Protected traffic. Yours.';
  static const String privacyPolicyVersion = '2026-12-27';

  static const String adminTelemetryUrl = String.fromEnvironment(
    'TELEMETRY_INGEST_URL',
    defaultValue: 'https://admin.m2hvpn.m2hwebsolution.in/api/telemetry/ingest',
  );

  static const String adminPolicyUrl = String.fromEnvironment(
    'ADMIN_POLICY_URL',
    defaultValue: 'https://admin.m2hvpn.m2hwebsolution.in/api/client/policy',
  );

  static const String telemetryIngestKey = String.fromEnvironment(
    'TELEMETRY_INGEST_KEY',
  );

  static const Duration directoryFreshness = Duration(minutes: 15);
}

const String kWindowsAppUserModelId = 'M2H.VPNDNS';
