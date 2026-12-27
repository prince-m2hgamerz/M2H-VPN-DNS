import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import 'app_config.dart';
import 'directory_controller.dart';
import 'dns_shield_controller.dart';
import 'preferences_controller.dart';
import 'telemetry_controller.dart';
import 'tunnel_controller.dart';

typedef PolicyHttpGet = Future<String?> Function(Uri uri);

/// Polls `/api/client/policy` from the Admin Console in real time and applies
/// VPN server availability/edits, DNS Shield resolvers/blocklists/overrides,
/// feature flags, privacy policy version, device revocation, and maintenance notices.
class PolicySyncController extends ChangeNotifier {
  PolicySyncController({
    required this.directory,
    required this.dnsShield,
    required this.preferences,
    required this.tunnel,
    this.telemetry,
    FlutterSecureStorage? storage,
    PolicyHttpGet? httpGet,
  }) : _storage = storage ?? const FlutterSecureStorage(),
       _httpGet = httpGet ?? _defaultGet;

  static const _kAllowDefaultsMigratedKey = 'm2h.migrated.allow_default_119';
  static const _kRemoteOverridesKey = 'm2h.policy.remote_overrides';

  static const Map<String, String> _resolverIdMap = {
    'adguard': 'adguard-unfiltered',
    'controld': 'controld-p0',
    'cloudflare': 'cloudflare-fast',
    'quad9': 'quad9-security',
    'google': 'google-ecs',
    'dns4eu': 'dns4eu-protective',
  };

  final DirectoryController directory;
  final DnsShieldController dnsShield;
  final PreferencesController preferences;
  final TunnelController tunnel;
  final TelemetryController? telemetry;
  final FlutterSecureStorage _storage;
  final PolicyHttpGet _httpGet;

  Timer? _pollTimer;
  int _lastPolicyRevision = 0;
  int _lastDnsRevision = 0;
  int _lastManifestRevision = 0;
  bool _maintenanceEnabled = false;
  String _maintenanceMessage = '';
  bool _gamingModeAvailable = true;
  bool _doubleHopAvailable = true;
  bool _byosImportEnabled = true;
  bool _deviceRevoked = false;
  bool _allResolversDisabled = false;
  String? _policyAlert;
  int _directoryRefreshMinutes = 15;
  String _minSupportedVersion = '';
  Set<String> _disabledResolverIds = <String>{};
  bool? _lastRemoteBlocklistsEnabled;
  DateTime? _lastSyncedAt;
  bool _inFlight = false;
  Set<String> _managedRemoteDomains = <String>{};

  static const Map<String, List<String>> _resolverVariants = {
    'adguard': ['adguard-unfiltered', 'adguard-adblock'],
    'adguard-unfiltered': ['adguard-unfiltered', 'adguard-adblock'],
    'controld': ['controld-p0', 'controld-p1', 'controld-p2'],
    'controld-p0': ['controld-p0', 'controld-p1', 'controld-p2'],
    'cloudflare': ['cloudflare-fast', 'cloudflare-malware'],
    'cloudflare-fast': ['cloudflare-fast', 'cloudflare-malware'],
    'quad9': ['quad9-security', 'quad9-ecs'],
    'quad9-security': ['quad9-security', 'quad9-ecs'],
    'google': ['google-ecs'],
    'google-ecs': ['google-ecs'],
    'dns4eu': ['dns4eu-protective', 'dns4eu-unfiltered', 'dns4eu-noads'],
    'dns4eu-protective': ['dns4eu-protective', 'dns4eu-unfiltered', 'dns4eu-noads'],
  };

  bool get maintenanceEnabled => _maintenanceEnabled;
  String get maintenanceMessage => _maintenanceMessage;
  bool get gamingModeAvailable => _gamingModeAvailable;
  bool get doubleHopAvailable => _doubleHopAvailable;
  bool get byosImportEnabled => _byosImportEnabled;
  bool get deviceRevoked => _deviceRevoked;
  bool get allResolversDisabled => _allResolversDisabled;
  String? get policyAlert => _policyAlert;
  int get directoryRefreshMinutes => _directoryRefreshMinutes;
  String get minSupportedVersion => _minSupportedVersion;
  Set<String> get disabledResolverIds =>
      Set<String>.unmodifiable(_disabledResolverIds);
  bool get updateRecommended =>
      _minSupportedVersion.isNotEmpty &&
      _compareSemver(AppConfig.version, _minSupportedVersion) < 0;
  DateTime? get lastSyncedAt => _lastSyncedAt;
  int get lastPolicyRevision => _lastPolicyRevision;

  void clearPolicyAlert() {
    if (_policyAlert == null) return;
    _policyAlert = null;
    notifyListeners();
  }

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
      const Duration(seconds: 4),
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
    final baseUri = Uri.tryParse(AppConfig.adminPolicyUrl);
    if (baseUri == null || baseUri.scheme != 'https') return false;
    final deviceId = telemetry?.deviceId ?? '';
    final uri = deviceId.isNotEmpty
        ? baseUri.replace(
            queryParameters: <String, String>{
              ...baseUri.queryParameters,
              'device_id': deviceId,
            },
          )
        : baseUri;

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

    final flags = data['feature_flags'] as Map<String, dynamic>?;
    if (flags != null) {
      _gamingModeAvailable = flags['gaming_mode_available'] != false;
      _doubleHopAvailable = flags['double_hop_available'] != false;
      _byosImportEnabled = flags['byos_import_enabled'] != false;
    }

    final sysPolicy = data['system_policy'] as Map<String, dynamic>?;
    final allowedProtocols = <String>{};
    if (sysPolicy != null) {
      final refreshMins = (sysPolicy['directory_refresh_minutes'] as num?)
          ?.toInt();
      if (refreshMins != null && refreshMins >= 5) {
        _directoryRefreshMinutes = refreshMins;
      }
      final minAndroid =
          (sysPolicy['min_supported_android_version'] as String?)?.trim() ?? '';
      final minWin =
          (sysPolicy['min_supported_windows_version'] as String?)?.trim() ?? '';
      _minSupportedVersion = !kIsWeb && Platform.isWindows ? minWin : minAndroid;
      for (final p
          in (sysPolicy['allowed_protocols'] as List<dynamic>? ?? const [])) {
        if (p is String && p.trim().isNotEmpty) {
          allowedProtocols.add(p.trim());
        }
      }
    }

    final privacyPolicy = data['privacy_policy'] as Map<String, dynamic>?;
    if (privacyPolicy != null) {
      final pv = (privacyPolicy['policy_version'] as String?)?.trim() ?? '';
      if (pv.isNotEmpty) {
        telemetry?.updatePolicyVersion(pv);
      }
    }

    _deviceRevoked = data['device_revoked'] == true;
    if (_deviceRevoked) {
      if (tunnel.isConnected || tunnel.isBusy) {
        unawaited(tunnel.disconnect().catchError((_) {}));
      }
      if (dnsShield.isConnected || dnsShield.isBusy) {
        unawaited(dnsShield.disconnect().catchError((_) {}));
      }
    }

    // 1. Live VPN server exclusions + overrides + protocol policy
    final disabled = (data['disabled_server_ids'] as List<dynamic>? ?? const [])
        .whereType<String>();
    final deleted = (data['deleted_server_ids'] as List<dynamic>? ?? const [])
        .whereType<String>();
    final excludedSet = <String>{...disabled, ...deleted};

    final excludedNames = <String>{
      ...directory.rawNodeDisplayNames(excludedSet),
    };

    final rawOverrides = data['server_overrides'] as Map<String, dynamic>?;
    final serverOverrides = <String, Map<String, dynamic>>{};
    if (rawOverrides != null) {
      rawOverrides.forEach((key, value) {
        if (value is Map) {
          final map = Map<String, dynamic>.from(value);
          serverOverrides[key] = map;
          if (excludedSet.contains(key)) {
            final name = (map['name'] as String?)?.trim() ?? '';
            if (name.isNotEmpty) {
              excludedNames.add(name);
            }
          }
        }
      });
    }

    directory.applyRemoteServerPolicy(
      excludedIds: excludedSet,
      serverOverrides: serverOverrides,
      allowedProtocols: allowedProtocols,
    );

    final selectedId = preferences.value.selectedNodeId;
    if (selectedId.isNotEmpty && excludedSet.contains(selectedId)) {
      unawaited(preferences.selectNode('').catchError((_) {}));
    }

    if (tunnel.isConnected || tunnel.isBusy) {
      final activeLocation = (tunnel.status?.location ?? '').trim();
      final activeProto = (tunnel.status?.protocol ?? '')
          .trim()
          .toLowerCase()
          .replaceAll('-', '_')
          .replaceAll(' ', '_');
      final selectedExcluded =
          selectedId.isNotEmpty && excludedSet.contains(selectedId);
      final locationExcluded =
          activeLocation.isNotEmpty &&
          (excludedNames.contains(activeLocation) ||
              excludedSet.contains(activeLocation));
      final noEnabledNodes =
          preferences.value.tunnelMode != 'warp_fast_shield' &&
          preferences.value.selectedPrivateId.isEmpty &&
          directory.manifest != null &&
          directory.locations.isEmpty;
      final protocolDisallowed =
          allowedProtocols.isNotEmpty &&
          activeProto.isNotEmpty &&
          !allowedProtocols.contains(activeProto);

      if (selectedExcluded ||
          locationExcluded ||
          noEnabledNodes ||
          protocolDisallowed) {
        _policyAlert = 'Active VPN server was disabled by administrator.';
        unawaited(tunnel.disconnect().catchError((_) {}));
      }
    }

    if (manifestRev > 0 && manifestRev != _lastManifestRevision) {
      final hadPrev = _lastManifestRevision > 0;
      _lastManifestRevision = manifestRev;
      if (hadPrev) {
        unawaited(directory.refresh().catchError((_) {}));
      }
    }

    // 2. Live DNS Shield policy, resolver availability, blocklist & allowlist/blocklist sync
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

    // Sync resolver enabled/disabled status from Admin Console
    final rawResolvers = dnsPolicy['resolvers'] as List<dynamic>? ?? const [];
    final disabledResolvers = <String>{};
    String? firstEnabledId;
    for (final item in rawResolvers) {
      if (item is! Map) continue;
      final rawId = (item['id'] as String?)?.trim() ?? '';
      if (rawId.isEmpty) continue;
      final presetId = _resolverIdMap[rawId] ?? rawId;
      final enabled = item['enabled'] != false;
      if (!enabled) {
        disabledResolvers.add(presetId);
        disabledResolvers.add(rawId);
        for (final variant in _resolverVariants[rawId] ?? const <String>[]) {
          disabledResolvers.add(variant);
        }
      } else {
        firstEnabledId ??= presetId;
      }
    }
    _disabledResolverIds = disabledResolvers;
    _allResolversDisabled =
        rawResolvers.isNotEmpty && firstEnabledId == null;
    dnsShield.applyRemoteResolverPolicy(
      disabledIds: disabledResolvers,
      allDisabled: _allResolversDisabled,
    );

    if (_allResolversDisabled) {
      if (dnsShield.isConnected || dnsShield.isBusy || dnsShield.isPaused) {
        _policyAlert = 'DNS Shield servers were disabled by administrator.';
        unawaited(dnsShield.disconnect().catchError((_) {}));
      }
    } else if (disabledResolvers.contains(dnsShield.settings.resolverId) &&
        firstEnabledId != null) {
      if (dnsShield.isConnected || dnsShield.isBusy || dnsShield.isPaused) {
        _policyAlert =
            'Selected DNS server was disabled — switched automatically.';
        await dnsShield.applyResolver(firstEnabledId).catchError((_) {});
      } else {
        await dnsShield.selectResolver(firstEnabledId).catchError((_) {});
      }
    }

    // Sync Admin HaGeZi blocklist toggle state (Off / Allow-all by default)
    final blocklistsEnabled = dnsPolicy['blocklists_enabled'] == true;
    final currentlyFiltered = dnsShield.filterSettings.baseTier != 'off';
    if (_lastRemoteBlocklistsEnabled != blocklistsEnabled ||
        (blocklistsEnabled && !currentlyFiltered) ||
        (!blocklistsEnabled && currentlyFiltered && _lastRemoteBlocklistsEnabled == null)) {
      _lastRemoteBlocklistsEnabled = blocklistsEnabled;
      if (blocklistsEnabled && !currentlyFiltered) {
        await dnsShield.updateFilter('pro_mini', 'tif_mini').catchError((_) {});
      } else if (!blocklistsEnabled && currentlyFiltered) {
        await dnsShield.updateFilter('off', 'off').catchError((_) {});
      }
    }
  }

  static int _compareSemver(String current, String minimum) {
    List<int> parse(String v) => v
        .split('.')
        .take(3)
        .map((p) => int.tryParse(p.replaceAll(RegExp(r'[^0-9]'), '')) ?? 0)
        .toList(growable: false);
    final a = parse(current);
    final b = parse(minimum);
    for (var i = 0; i < 3; i++) {
      final av = i < a.length ? a[i] : 0;
      final bv = i < b.length ? b[i] : 0;
      if (av != bv) return av.compareTo(bv);
    }
    return 0;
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
