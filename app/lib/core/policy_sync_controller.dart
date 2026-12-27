import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import 'app_config.dart';
import 'directory_controller.dart';
import 'dns_shield_controller.dart';
import 'preferences_controller.dart';
import 'tunnel_controller.dart';

typedef PolicyHttpGet = Future<String?> Function(Uri uri);

/// Polls `/api/client/policy` from the Admin Console in real time and applies
/// VPN server availability, DNS Shield allowlist/blocklist overrides, filter
/// policies, and maintenance notices automatically to the mobile & desktop app.
class PolicySyncController extends ChangeNotifier {
  PolicySyncController({
    required this.directory,
    required this.dnsShield,
    required this.preferences,
    required this.tunnel,
    FlutterSecureStorage? storage,
    PolicyHttpGet? httpGet,
  }) : _storage = storage ?? const FlutterSecureStorage(),
       _httpGet = httpGet ?? _defaultGet;

  static const _kAllowDefaultsMigratedKey = 'm2h.migrated.allow_default_119';
  static const _kRemoteOverridesKey = 'm2h.policy.remote_overrides';

  final DirectoryController directory;
  final DnsShieldController dnsShield;
  final PreferencesController preferences;
  final TunnelController tunnel;
  final FlutterSecureStorage _storage;
  final PolicyHttpGet _httpGet;

  Timer? _pollTimer;
  int _lastPolicyRevision = 0;
  int _lastDnsRevision = 0;
  int _lastManifestRevision = 0;
  bool _maintenanceEnabled = false;
  String _maintenanceMessage = '';
  DateTime? _lastSyncedAt;
  bool _inFlight = false;
  Set<String> _managedRemoteDomains = <String>{};

  bool get maintenanceEnabled => _maintenanceEnabled;
  String get maintenanceMessage => _maintenanceMessage;
  DateTime? get lastSyncedAt => _lastSyncedAt;
  int get lastPolicyRevision => _lastPolicyRevision;

  Future<void> initialize() async {
    await _ensureAllowByDefaultMigration();
    try {
      final raw = await _storage.read(key: _kRemoteOverridesKey);
      if (raw != null && raw.isNotEmpty) {
        final decoded = jsonDecode(raw) as List<dynamic>;
        _managedRemoteDomains = decoded.whereType<String>().toSet();
      }
    } catch (_) {}

    unawaited(syncNow());
    _pollTimer ??= Timer.periodic(
      const Duration(seconds: 15),
      (_) => unawaited(syncNow()),
    );
  }

  /// Ensures upgrading devices switch both VPN (`adBlockDns: false`) and DNS
  /// Shield (`off`) to Allow-by-default cleanly once without overriding later
  /// user choices.
  Future<void> _ensureAllowByDefaultMigration() async {
    try {
      final migrated = await _storage.read(key: _kAllowDefaultsMigratedKey);
      if (migrated == 'true') return;
      if (preferences.value.adBlockDns) {
        await preferences.setAdBlockDns(false);
      }
      if (dnsShield.filterSettings.baseTier != 'off' ||
          dnsShield.filterSettings.tifTier != 'off') {
        await dnsShield.updateFilter('off', 'off').catchError((_) {});
      }
      await _storage.write(key: _kAllowDefaultsMigratedKey, value: 'true');
    } catch (_) {
      // Storage unavailable in unit tests; skip persistence.
    }
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    _pollTimer = null;
    super.dispose();
  }

  Future<bool> syncNow() async {
    if (_inFlight || AppConfig.adminPolicyUrl.isEmpty) return false;
    final uri = Uri.tryParse(AppConfig.adminPolicyUrl);
    if (uri == null || uri.scheme != 'https') return false;

    _inFlight = true;
    try {
      final raw = await _httpGet(uri);
      if (raw == null || raw.isEmpty) return false;
      final data = jsonDecode(raw) as Map<String, dynamic>;
      await applyPolicyMap(data);
      _lastSyncedAt = DateTime.now();
      notifyListeners();
      return true;
    } catch (err) {
      debugPrint('Policy sync error: $err');
      return false;
    } finally {
      _inFlight = false;
    }
  }

  Future<void> applyPolicyMap(Map<String, dynamic> data) async {
    final policyRev = (data['policy_revision'] as num?)?.toInt() ?? 0;
    final dnsRev = (data['dns_revision'] as num?)?.toInt() ?? 0;
    final manifestRev = (data['manifest_revision'] as num?)?.toInt() ?? 0;

    final maint = data['maintenance'] as Map<String, dynamic>?;
    if (maint != null) {
      _maintenanceEnabled = maint['enabled'] == true;
      _maintenanceMessage = (maint['message'] as String?) ?? '';
    }

    // 1. Live VPN server exclusions (disabled + deleted in Admin Console)
    final disabled = (data['disabled_server_ids'] as List<dynamic>? ?? const [])
        .whereType<String>();
    final deleted = (data['deleted_server_ids'] as List<dynamic>? ?? const [])
        .whereType<String>();
    final excludedSet = <String>{...disabled, ...deleted};
    directory.applyRemoteExcludedNodes(excludedSet);

    if (tunnel.isConnected) {
      final selected = preferences.value.selectedNodeId;
      if (selected.isNotEmpty && excludedSet.contains(selected)) {
        unawaited(tunnel.disconnect());
      }
    }

    if (manifestRev > 0 && manifestRev != _lastManifestRevision) {
      final hadPrev = _lastManifestRevision > 0;
      _lastManifestRevision = manifestRev;
      if (hadPrev) {
        unawaited(directory.refresh());
      }
    }

    // 2. Live DNS Shield policy & allowlist/blocklist sync
    if (dnsRev != _lastDnsRevision || _lastDnsRevision == 0) {
      _lastDnsRevision = dnsRev;
      final dnsPolicy = data['dns_policy'] as Map<String, dynamic>?;
      if (dnsPolicy != null) {
        await _applyDnsPolicy(dnsPolicy);
      }
    }

    _lastPolicyRevision = policyRev;
  }

  Future<void> _applyDnsPolicy(Map<String, dynamic> dnsPolicy) async {
    final allowList =
        (dnsPolicy['custom_allowlist'] as List<dynamic>? ?? const [])
            .whereType<String>()
            .map((e) => e.trim().toLowerCase())
            .where((e) => e.isNotEmpty)
            .toSet();
    final blockList =
        (dnsPolicy['custom_blocklist'] as List<dynamic>? ?? const [])
            .whereType<String>()
            .map((e) => e.trim().toLowerCase())
            .where((e) => e.isNotEmpty)
            .toSet();

    final desiredManaged = <String>{...allowList, ...blockList};
    for (final oldDomain in _managedRemoteDomains) {
      if (!desiredManaged.contains(oldDomain)) {
        await dnsShield.clearOverride(oldDomain).catchError((_) {});
      }
    }
    for (final domain in allowList) {
      if (dnsShield.overrideFor(domain) != 'allow') {
        await dnsShield.applyOverride(domain, true).catchError((_) {});
      }
    }
    for (final domain in blockList) {
      if (!allowList.contains(domain) &&
          dnsShield.overrideFor(domain) != 'block') {
        await dnsShield.applyOverride(domain, false).catchError((_) {});
      }
    }
    _managedRemoteDomains = desiredManaged;
    try {
      await _storage.write(
        key: _kRemoteOverridesKey,
        value: jsonEncode(_managedRemoteDomains.toList(growable: false)),
      );
    } catch (_) {}

    // Sync Admin HaGeZi blocklist toggle state (Off / Allow-all by default)
    final blocklistsEnabled = dnsPolicy['blocklists_enabled'] == true;
    final currentlyFiltered = dnsShield.filterSettings.baseTier != 'off';
    if (blocklistsEnabled && !currentlyFiltered) {
      await dnsShield.updateFilter('pro_mini', 'tif_mini').catchError((_) {});
    } else if (!blocklistsEnabled && currentlyFiltered) {
      await dnsShield.updateFilter('off', 'off').catchError((_) {});
    }
  }

  static Future<String?> _defaultGet(Uri uri) async {
    final client = HttpClient()
      ..connectionTimeout = const Duration(seconds: 6);
    try {
      final req = await client.getUrl(uri);
      req.headers.set('Accept', 'application/json');
      final res = await req.close().timeout(const Duration(seconds: 8));
      if (res.statusCode < 200 || res.statusCode >= 300) return null;
      return await res.transform(utf8.decoder).join();
    } finally {
      client.close(force: false);
    }
  }
}
