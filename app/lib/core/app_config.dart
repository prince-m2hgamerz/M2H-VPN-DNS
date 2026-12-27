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
  static const String version = '1.2.1';
  static const String buildNumber = '13';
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

  static const String githubLatestReleaseApiUrl =
      'https://api.github.com/repos/prince-m2hgamerz/M2H-VPN-DNS/releases/latest';

  static const String githubReleasesPageUrl =
      'https://github.com/prince-m2hgamerz/M2H-VPN-DNS/releases';

  static const String pinnedSignerCertSha256 =
      'b8e94055d6dbad2d9b14a411bff74febef1e65b682db64d8ac11eeba0e55df76';

  static const Duration directoryFreshness = Duration(minutes: 15);
}

const String kWindowsAppUserModelId = 'M2H.VPNDNS';
