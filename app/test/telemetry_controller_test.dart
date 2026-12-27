import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:m2h_vpn_dns/core/directory_controller.dart';
import 'package:m2h_vpn_dns/core/dns_shield_controller.dart';
import 'package:m2h_vpn_dns/core/policy_sync_controller.dart';
import 'package:m2h_vpn_dns/core/preferences_controller.dart';
import 'package:m2h_vpn_dns/core/telemetry_controller.dart';
import 'package:m2h_vpn_dns/core/tunnel_controller.dart';
import 'package:m2h_vpn_dns/src/rust/models.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  Preferences defaultPrefs() => const Preferences(
    adBlockDns: false,
    autoStealth: true,
    killSwitch: false,
    splitTunneling: false,
    tunnelMode: 'auto',
    transportMode: 'proxy',
    manifestUrl: '',
    selectedNodeId: 'de-fra-01',
    selectedPrivateId: '',
    excludedPackages: <String>[],
    quicCompatibility: true,
    backgroundMotion: true,
    appLanguage: 'en',
    launchAtStartup: false,
    minimizeToTray: false,
    stealthMode: 'auto',
    regionalBypass: 'off',
  );

  setUp(() {
    FlutterSecureStorage.setMockInitialValues(<String, String>{});
  });

  test('telemetry uses actual hardware device ID and model and defaults to ON', () async {
    final payloads = <Map<String, dynamic>>[];
    final ctrl = TelemetryController(
      tunnel: RustTunnelController(),
      dnsShield: DnsShieldController(),
      preferences: PreferencesController(
        defaultPrefs(),
        defaultManifestUrl: 'https://m2hvpn.m2hwebsolution.in/manifest.json',
      ),
      deviceInfoLoader: () async => const TelemetryDeviceInfo(
        deviceId: 'android-9f8e7d6c5b4a',
        deviceModel: 'Samsung SM-S918B',
        osVersion: 'Android 14 (API 34)',
      ),
      transport: (uri, headers, body) async {
        payloads.add(jsonDecode(body) as Map<String, dynamic>);
        return const TelemetryHttpResult(200, '{"accepted":true}');
      },
    );

    await ctrl.initialize();
    expect(ctrl.consentTelemetry, isTrue);
    expect(ctrl.consentDnsAnalytics, isTrue);
    expect(ctrl.deviceId, 'android-9f8e7d6c5b4a');
    expect(ctrl.deviceModel, 'Samsung SM-S918B');
    expect(ctrl.osVersion, 'Android 14 (API 34)');

    await ctrl.setTelemetryConsent(false);
    expect(ctrl.consentTelemetry, isFalse);
    expect(ctrl.consentDnsAnalytics, isFalse);
    expect(await ctrl.sendHeartbeatNow(), isFalse);
    ctrl.dispose();
  });

  test('protocol and DNS transport normalization map cleanly', () {
    expect(TelemetryController.normalizeProtocol('Cloudflare WARP'), 'masque');
    expect(TelemetryController.normalizeProtocol('VLESS Reality'), 'vless_reality');
    expect(TelemetryController.normalizeProtocol('hysteria2'), 'hysteria2');
    expect(TelemetryController.normalizeProtocol('unknown'), isNull);

    expect(TelemetryController.normalizeDnsProtocol('DoQ (QUIC)'), 'doq');
    expect(TelemetryController.normalizeDnsProtocol('DoT'), 'dot');
    expect(TelemetryController.normalizeDnsProtocol('DoH'), 'doh');
  });

  test('withdrawal resets consent to false and preserves hardware device_id', () async {
    final payloads = <Map<String, dynamic>>[];
    final ctrl = TelemetryController(
      tunnel: RustTunnelController(),
      dnsShield: DnsShieldController(),
      preferences: PreferencesController(
        defaultPrefs(),
        defaultManifestUrl: 'https://m2hvpn.m2hwebsolution.in/manifest.json',
      ),
      deviceInfoLoader: () async => const TelemetryDeviceInfo(
        deviceId: 'android-realid123',
        deviceModel: 'Google Pixel 8',
        osVersion: 'Android 15 (API 35)',
      ),
      transport: (uri, headers, body) async {
        payloads.add(jsonDecode(body) as Map<String, dynamic>);
        return const TelemetryHttpResult(200, '{"accepted":true}');
      },
    );

    await ctrl.initialize();
    expect(ctrl.deviceId, 'android-realid123');

    await ctrl.withdrawAndDeleteServerData();
    expect(ctrl.consentTelemetry, isFalse);
    expect(ctrl.consentDnsAnalytics, isFalse);
    expect(ctrl.deviceId, 'android-realid123');
    ctrl.dispose();
  });

  test('PolicySyncController applies maintenance state cleanly', () async {
    final prefs = PreferencesController(
      defaultPrefs(),
      defaultManifestUrl: 'https://m2hvpn.m2hwebsolution.in/manifest.json',
    );
    final dir = DirectoryController(preferences: prefs);
    final dns = DnsShieldController();
    final tunnel = RustTunnelController();
    final sync = PolicySyncController(
      directory: dir,
      dnsShield: dns,
      preferences: prefs,
      tunnel: tunnel,
    );

    await sync.applyPolicyMap({
      'policy_revision': 101,
      'dns_revision': 2,
      'manifest_revision': 1,
      'device_revoked': true,
      'maintenance': {'enabled': true, 'message': 'Planned maintenance'},
      'feature_flags': {
        'gaming_mode_available': false,
        'double_hop_available': true,
        'byos_import_enabled': false,
      },
      'system_policy': {
        'directory_refresh_minutes': 30,
        'min_supported_android_version': '1.2.0',
        'allowed_protocols': ['vless_reality', 'masque'],
      },
      'privacy_policy': {
        'policy_version': '2026-12-30',
        'retention_days': 7,
      },
      'disabled_server_ids': ['node-1'],
      'deleted_server_ids': ['node-2'],
      'dns_policy': {
        'blocklists_enabled': false,
        'custom_allowlist': <String>[],
        'custom_blocklist': <String>[],
        'resolvers': [
          {'id': 'adguard', 'enabled': false},
          {'id': 'cloudflare', 'enabled': true},
        ],
      },
    });

    expect(sync.maintenanceEnabled, isTrue);
    expect(sync.maintenanceMessage, 'Planned maintenance');
    expect(sync.lastPolicyRevision, 101);
    expect(sync.deviceRevoked, isTrue);
    expect(sync.gamingModeAvailable, isFalse);
    expect(sync.doubleHopAvailable, isTrue);
    expect(sync.byosImportEnabled, isFalse);
    expect(sync.directoryRefreshMinutes, 30);
    expect(sync.disabledResolverIds.contains('adguard-unfiltered'), isTrue);
    sync.dispose();
    dir.dispose();
    dns.dispose();
    tunnel.dispose();
  });
}
