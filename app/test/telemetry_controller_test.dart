import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:m2h_vpn_dns/core/dns_shield_controller.dart';
import 'package:m2h_vpn_dns/core/preferences_controller.dart';
import 'package:m2h_vpn_dns/core/telemetry_controller.dart';
import 'package:m2h_vpn_dns/core/tunnel_controller.dart';
import 'package:m2h_vpn_dns/src/rust/models.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  Preferences defaultPrefs() => const Preferences(
    adBlockDns: true,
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

  test('telemetry stays disabled by default with zero network sends', () async {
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

  test('consent toggle generates random m2h device_id and withdrawal resets it', () async {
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
    await ctrl.setTelemetryConsent(true);
    expect(ctrl.consentTelemetry, isTrue);
    expect(ctrl.deviceId, startsWith('m2h-'));
    final firstId = ctrl.deviceId;

    await ctrl.withdrawAndDeleteServerData();
    expect(ctrl.consentTelemetry, isFalse);
    expect(ctrl.consentDnsAnalytics, isFalse);
    expect(ctrl.deviceId, isNot(equals(firstId)));
    ctrl.dispose();
  });
}
