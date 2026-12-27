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

  test('telemetry and DNS analytics default to ON and stop cleanly when disabled', () async {
    var calls = 0;
    final ctrl = TelemetryController(
      tunnel: RustTunnelController(),
      dnsShield: DnsShieldController(),
      preferences: PreferencesController(
        defaultPrefs(),
        defaultManifestUrl: 'https://m2hvpn.m2hwebsolution.in/manifest.json',
      ),
      transport: (uri, headers, body) async {
        calls += 1;
        return const TelemetryHttpResult(200, '{"accepted":true}');
      },
    );

    await ctrl.initialize();
    expect(ctrl.consentTelemetry, isTrue);
    expect(ctrl.consentDnsAnalytics, isTrue);
    expect(ctrl.deviceId, startsWith('m2h-'));

    await ctrl.setTelemetryConsent(false);
    expect(ctrl.consentTelemetry, isFalse);
    expect(ctrl.consentDnsAnalytics, isFalse);
    expect(await ctrl.sendHeartbeatNow(), isFalse);
    expect(calls, 0);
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

  test('withdrawal resets consent to false and rotates device_id', () async {
    final payloads = <Map<String, dynamic>>[];
    final ctrl = TelemetryController(
      tunnel: RustTunnelController(),
      dnsShield: DnsShieldController(),
      preferences: PreferencesController(
        defaultPrefs(),
        defaultManifestUrl: 'https://m2hvpn.m2hwebsolution.in/manifest.json',
      ),
      transport: (uri, headers, body) async {
        payloads.add(jsonDecode(body) as Map<String, dynamic>);
        return const TelemetryHttpResult(200, '{"accepted":true}');
      },
    );

    await ctrl.initialize();
    final firstId = ctrl.deviceId;
    expect(firstId, startsWith('m2h-'));

    await ctrl.withdrawAndDeleteServerData();
    expect(ctrl.consentTelemetry, isFalse);
    expect(ctrl.consentDnsAnalytics, isFalse);
    expect(ctrl.deviceId, isNot(equals(firstId)));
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
      'dns_revision': 0,
      'manifest_revision': 1,
      'maintenance': {'enabled': true, 'message': 'Planned maintenance'},
      'disabled_server_ids': ['node-1'],
      'deleted_server_ids': ['node-2'],
    });

    expect(sync.maintenanceEnabled, isTrue);
    expect(sync.maintenanceMessage, 'Planned maintenance');
    expect(sync.lastPolicyRevision, 101);
    sync.dispose();
    dir.dispose();
    dns.dispose();
    tunnel.dispose();
  });
}
