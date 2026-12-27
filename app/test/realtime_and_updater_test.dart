import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:m2h_vpn_dns/core/app_update_controller.dart';
import 'package:m2h_vpn_dns/core/directory_controller.dart';
import 'package:m2h_vpn_dns/core/dns_shield_controller.dart';
import 'package:m2h_vpn_dns/core/policy_sync_controller.dart';
import 'package:m2h_vpn_dns/core/preferences_controller.dart';
import 'package:m2h_vpn_dns/core/tunnel_controller.dart';
import 'package:m2h_vpn_dns/src/rust/manifest.dart';
import 'package:m2h_vpn_dns/src/rust/models.dart';
import 'package:m2h_vpn_dns/src/rust/warp.dart';
import 'package:m2h_vpn_dns/widgets/update_dialog.dart';

class _FakeTunnelController extends TunnelController {
  bool _connected = false;
  TunnelStatus? _status;
  int disconnectCalls = 0;

  void seedConnected(String location) {
    _connected = true;
    _status = TunnelStatus(
      phase: 'connected',
      mode: 'global_location',
      transport: 'tun',
      protocol: 'vless_reality',
      location: location,
      warp: false,
      stealth: true,
    );
  }

  @override
  TunnelSnapshot get snapshot => TunnelSnapshot(
    phase: _connected ? TunnelPhase.connected : TunnelPhase.disconnected,
  );
  @override
  TunnelStatus? get status => _status;
  @override
  TunnelMetrics? get metrics => null;
  @override
  EngineSupport? get engine => null;
  @override
  WarpStatus? get warp => null;
  @override
  bool get isConnected => _connected;
  @override
  bool get isBusy => false;
  @override
  bool get telemetryActive => false;

  @override
  Future<void> initialize() async {}
  @override
  Future<void> refreshEnvironment() async {}
  @override
  Future<WarpStatus> ensureWarp() async => throw UnimplementedError();
  @override
  Future<void> connect({
    required String mode,
    required String transport,
    required List<EndpointNode> nodes,
    bool reconnect = false,
  }) async {
    _connected = true;
  }

  @override
  Future<void> disconnect() async {
    disconnectCalls += 1;
    _connected = false;
    _status = null;
  }

  @override
  Future<void> refreshStatus() async {}
  @override
  Future<void> setTelemetryActive(bool active) async {}
  @override
  Future<void> suspendForBackground() async {}
  @override
  Future<void> resumeFromForeground() async {}
  @override
  void clearError() {}
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    FlutterSecureStorage.setMockInitialValues(<String, String>{});
  });

  Preferences prefsWithNode(String nodeId) => Preferences(
    adBlockDns: false,
    autoStealth: true,
    killSwitch: false,
    splitTunneling: false,
    tunnelMode: 'global_location',
    transportMode: 'tun',
    manifestUrl: '',
    selectedNodeId: nodeId,
    selectedPrivateId: '',
    excludedPackages: const <String>[],
    quicCompatibility: true,
    backgroundMotion: true,
    appLanguage: 'en',
    launchAtStartup: false,
    minimizeToTray: false,
    stealthMode: 'auto',
    regionalBypass: 'off',
  );

  Manifest sampleManifest() => const Manifest(
    schemaVersion: 1,
    generatedAt: 1766800000,
    expiresAt: 1767800000,
    keyId: 'testkey',
    totalLocations: 2,
    totalNodes: 2,
    locations: [
      LocationBucket(
        countryCode: 'DE',
        countryName: 'Germany',
        city: 'Frankfurt',
        tier: LocationTier.tier1,
        nodes: [
          EndpointNode(
            id: 'de-fra-01',
            host: '1.2.3.4',
            port: 443,
            protocol: ProtocolKind.vlessReality,
            displayName: 'Germany · Frankfurt',
            credentialHash: 'hash1',
            latencyMs: 32,
            ciLatencyMs: 32,
            medianRttMs: 32,
            jitterMs: 2,
            uptimeRatio: 1.0,
            packetStability: 1.0,
            qualityScore: 0.98,
            throughputKbps: 100000,
            stealthCapable: true,
            exitIp: '1.2.3.4',
            verifiedAt: 1766800000,
            config: NodeConfig(alpn: ['h2']),
            transport: 'tcp',
            asnGroup: 'hetzner',
            tspuThrottledAsn: false,
          ),
        ],
      ),
      LocationBucket(
        countryCode: 'SE',
        countryName: 'Sweden',
        city: 'Stockholm',
        tier: LocationTier.tier1,
        nodes: [
          EndpointNode(
            id: 'se-sto-01',
            host: '5.6.7.8',
            port: 443,
            protocol: ProtocolKind.hysteria2,
            displayName: 'Sweden · Stockholm',
            credentialHash: 'hash2',
            latencyMs: 40,
            ciLatencyMs: 40,
            medianRttMs: 40,
            jitterMs: 3,
            uptimeRatio: 1.0,
            packetStability: 1.0,
            qualityScore: 0.95,
            throughputKbps: 90000,
            stealthCapable: true,
            exitIp: '5.6.7.8',
            verifiedAt: 1766800000,
            config: NodeConfig(alpn: ['h3']),
            transport: 'udp',
            asnGroup: 'bahnhof',
            tspuThrottledAsn: false,
          ),
        ],
      ),
    ],
  );

  test(
    'PolicySyncController removes disabled VPN servers and disconnects active session',
    () async {
      final prefs = PreferencesController(
        prefsWithNode('de-fra-01'),
        defaultManifestUrl: 'https://m2hvpn.m2hwebsolution.in/manifest.json',
      );
      final dir = DirectoryController(preferences: prefs);
      dir.seedForTest(sampleManifest());
      final tunnel = _FakeTunnelController()
        ..seedConnected('Germany · Frankfurt');
      final dns = DnsShieldController();
      final sync = PolicySyncController(
        directory: dir,
        dnsShield: dns,
        preferences: prefs,
        tunnel: tunnel,
      );

      expect(dir.locations.length, 2);

      await sync.applyPolicyMap({
        'policy_revision': 200,
        'dns_revision': 200,
        'manifest_revision': 1,
        'disabled_server_ids': ['de-fra-01'],
        'deleted_server_ids': <String>[],
        'dns_policy': {
          'blocklists_enabled': false,
          'custom_allowlist': <String>[],
          'custom_blocklist': <String>[],
          'resolvers': [
            {'id': 'adguard', 'enabled': false},
            {'id': 'cloudflare', 'enabled': false},
          ],
        },
      });

      expect(dir.locations.length, 1);
      expect(dir.locations.single.nodes.single.id, 'se-sto-01');
      expect(tunnel.disconnectCalls, 1);
      expect(tunnel.isConnected, isFalse);
      expect(sync.allResolversDisabled, isTrue);

      // Trying to connect DNS while all resolvers are disabled is blocked
      await dns.connect();
      expect(dns.errorCode, 'dns_disabled_by_admin');
      expect(dns.isConnected, isFalse);

      sync.dispose();
      dir.dispose();
      dns.dispose();
      tunnel.dispose();
    },
  );

  test(
    'AppUpdateController checks GitHub API, downloads, verifies SHA-256 + installer, and handles errors',
    () async {
      const apkName = 'm2h-vpndns-v1.2.1-arm64-v8a.apk';
      const apkSha =
          'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

      final releaseJson = jsonEncode({
        'tag_name': 'v1.2.1',
        'name': 'M.2.H VPN & DNS v1.2.1',
        'body': '- Real-time server sync\n- Automatic updater',
        'html_url':
            'https://github.com/prince-m2hgamerz/M2H-VPN-DNS/releases/tag/v1.2.1',
        'published_at': '2026-12-27T17:00:00Z',
        'draft': false,
        'prerelease': false,
        'assets': [
          {
            'name': apkName,
            'size': 1024,
            'browser_download_url':
                'https://github.com/prince-m2hgamerz/M2H-VPN-DNS/releases/download/v1.2.1/$apkName',
          },
          {
            'name': 'SHA256SUMS-android.txt',
            'size': 98,
            'browser_download_url':
                'https://github.com/prince-m2hgamerz/M2H-VPN-DNS/releases/download/v1.2.1/SHA256SUMS-android.txt',
          },
        ],
      });

      var callCount = 0;
      String? capturedSha;
      final updater = AppUpdateController(
        currentVersion: '1.2.0',
        feedFetcher: (uri, etag) async {
          callCount += 1;
          if (callCount == 1) {
            return ReleaseFetchResponse(
              statusCode: 200,
              body: releaseJson,
              etag: '"etag-121"',
            );
          }
          expect(etag, '"etag-121"');
          return const ReleaseFetchResponse(statusCode: 304);
        },
        textFetcher: (_) async => '$apkSha  $apkName\n',
        downloader: (url, fileName, expectedBytes, onProgress, isCancelled) async {
          onProgress(512, 1024);
          onProgress(1024, 1024);
          return '/tmp/$fileName';
        },
        installer: (path, expectedSha) async {
          capturedSha = expectedSha;
          return {'status': 'installer_launched'};
        },
      );

      expect(await updater.checkNow(), isTrue);
      expect(updater.hasUpdate, isTrue);
      expect(updater.shouldShowPopup, isTrue);
      expect(updater.availableRelease?.version, '1.2.1');

      // 304 check keeps existing release cleanly without re-downloading
      expect(await updater.checkNow(), isFalse);
      expect(updater.hasUpdate, isTrue);

      await updater.startUpdate();
      expect(capturedSha, apkSha);
      expect(updater.phase, UpdatePhase.installerOpened);
      expect(updater.errorMessage, isEmpty);
      updater.dispose();
    },
  );

  testWidgets('UpdateDialog displays version info, changelog, and Update Now button', (
    tester,
  ) async {
    final releaseJson = jsonEncode({
      'tag_name': 'v1.2.2',
      'name': 'M.2.H v1.2.2',
      'body': 'Changelog item 1',
      'assets': [
        {
          'name': 'm2h-vpndns-v1.2.2-arm64-v8a.apk',
          'size': 2097152,
          'digest': 'sha256:${'b' * 64}',
          'browser_download_url':
              'https://github.com/prince-m2hgamerz/M2H-VPN-DNS/releases/download/v1.2.2/m2h-vpndns-v1.2.2-arm64-v8a.apk',
        },
      ],
    });

    var installed = false;
    final updater = AppUpdateController(
      currentVersion: '1.2.0',
      feedFetcher: (_, _) async =>
          ReleaseFetchResponse(statusCode: 200, body: releaseJson),
      downloader: (_, fileName, _, onProgress, _) async {
        onProgress(1048576, 2097152);
        return '/tmp/$fileName';
      },
      installer: (_, sha) async {
        expect(sha, 'b' * 64);
        installed = true;
        return {'status': 'error', 'message': 'Simulated error check'};
      },
    );

    await updater.checkNow();

    await tester.pumpWidget(
      ChangeNotifierProvider<AppUpdateController>.value(
        value: updater,
        child: MaterialApp(
          home: Builder(
            builder: (context) => Scaffold(
              body: ElevatedButton(
                onPressed: () => showUpdateDialog(context),
                child: const Text('Open'),
              ),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('Open'));
    await tester.pumpAndSettle();

    expect(find.text('Update available'), findsOneWidget);
    expect(find.text('Changelog item 1'), findsOneWidget);
    expect(find.text('Update Now'), findsOneWidget);

    await tester.tap(find.text('Update Now'));
    await tester.pumpAndSettle();

    expect(installed, isTrue);
    expect(find.text('Simulated error check'), findsOneWidget);
    expect(find.text('Retry Update'), findsOneWidget);
    updater.dispose();
  });
}
