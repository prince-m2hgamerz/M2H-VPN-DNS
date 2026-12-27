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
  static const String version = '1.1.4';
  static const String buildNumber = '6';
  static const String androidPackage = 'com.m2hwebsolution.vpndns';
  static const String supportEmail = 'help@m2hwebsolution.in';
  static const String tagline = 'Private DNS. Protected traffic. Yours.';

  static const Duration directoryFreshness = Duration(minutes: 15);
}

const String kWindowsAppUserModelId = 'M2H.VPNDNS';
