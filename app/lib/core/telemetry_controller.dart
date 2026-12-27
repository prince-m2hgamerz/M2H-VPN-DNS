import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import 'android_vpn_bridge.dart';
import 'app_config.dart';
import 'dns_shield_controller.dart';
import 'preferences_controller.dart';
import 'tunnel_controller.dart';

typedef TelemetryTransport = Future<TelemetryHttpResult> Function(
  Uri uri,
  Map<String, String> headers,
  String jsonBody,
);

typedef TelemetryDeviceInfoLoader = Future<TelemetryDeviceInfo> Function();

class TelemetryDeviceInfo {
  const TelemetryDeviceInfo({
    required this.deviceId,
    required this.deviceModel,
    required this.osVersion,
  });

  final String deviceId;
  final String deviceModel;
  final String osVersion;
}

class TelemetryHttpResult {
  const TelemetryHttpResult(this.statusCode, this.body);
  final int statusCode;
  final String body;
}

/// Privacy-transparent operational telemetry client enabled by default per policy.
///
/// - Never logs browsing URLs, passwords, or message payloads.
/// - Displays actual hardware Device ID and model transparently in Settings & Admin.
/// - DNS aggregate domain counts are never linked to `device_id`.
class TelemetryController extends ChangeNotifier {
  TelemetryController({
    required this.tunnel,
    required this.dnsShield,
    required this.preferences,
    FlutterSecureStorage? storage,
    TelemetryTransport? transport,
    TelemetryDeviceInfoLoader? deviceInfoLoader,
  }) : _storage = storage ?? const FlutterSecureStorage(),
       _transport = transport ?? _defaultTransport,
       _deviceInfoLoader = deviceInfoLoader ?? _defaultDeviceInfoLoader;

  static const _kDeviceIdKey = 'm2h.privacy.device_id';
  static const _kConsentTelemetryKey = 'm2h.privacy.consent_telemetry';
  static const _kConsentDnsKey = 'm2h.privacy.consent_dns_analytics';
  static const _kConsentedAtKey = 'm2h.privacy.consented_at';
  static const _kPolicyVersionKey = 'm2h.privacy.policy_version';

  static final RegExp _hostnameRegex = RegExp(
    r'^[a-zA-Z0-9.-]{1,253}\.[a-zA-Z]{2,24}$',
  );

  final TunnelController tunnel;
  final DnsShieldController dnsShield;
  final PreferencesController preferences;
  final FlutterSecureStorage _storage;
  final TelemetryTransport _transport;
  final TelemetryDeviceInfoLoader _deviceInfoLoader;
  final Object _dnsTelemetryOwner = Object();

  String _deviceId = '';
  String _deviceModel = _fallbackDeviceModel();
  String _osVersion = _fallbackOsVersion();
  bool _consentTelemetry = true;
  bool _consentDnsAnalytics = true;
  String? _consentedAt;
  String _policyVersion = AppConfig.privacyPolicyVersion;
  bool _revokedByServer = false;
  bool _busy = false;
  DateTime? _lastSyncedAt;
  String? _lastSyncError;
  String _lastDnsPhase = 'disconnected';

  TunnelPhase _lastTunnelPhase = TunnelPhase.disconnected;
  int _sessionTxBytes = 0;
  int _sessionRxBytes = 0;
  DateTime? _lastMetricsAt;
  int _lastDnsSeq = 0;
  int _lastDnsQueries = 0;
  int _lastDnsBlocked = 0;
  int _lastDnsCacheHits = 0;

  Timer? _heartbeatTimer;
  Timer? _dnsBatchTimer;
  bool _initialized = false;

  String get deviceId => _deviceId;
  String get deviceModel => _deviceModel;
  String get osVersion => _osVersion;
  bool get consentTelemetry => _consentTelemetry;
  bool get consentDnsAnalytics => _consentDnsAnalytics;
  String? get consentedAt => _consentedAt;
  String get policyVersion => _policyVersion;
  bool get revokedByServer => _revokedByServer;
  bool get busy => _busy;
  DateTime? get lastSyncedAt => _lastSyncedAt;
  String? get lastSyncError => _lastSyncError;
  bool get endpointConfigured =>
      AppConfig.adminTelemetryUrl.isNotEmpty &&
      AppConfig.telemetryIngestKey.isNotEmpty;

  void updatePolicyVersion(String nextVersion) {
    final trimmed = nextVersion.trim();
    if (trimmed.isEmpty || _policyVersion == trimmed) return;
    _policyVersion = trimmed;
    unawaited(_safeWrite(_kPolicyVersionKey, trimmed));
    notifyListeners();
  }

  Future<void> initialize() async {
    if (_initialized) return;
    _initialized = true;

    try {
      final info = await _deviceInfoLoader();
      if (info.deviceId.isNotEmpty) {
        _deviceId = info.deviceId;
      }
      if (info.deviceModel.isNotEmpty) {
        _deviceModel = info.deviceModel;
      }
      if (info.osVersion.isNotEmpty) {
        _osVersion = info.osVersion;
      }
    } catch (_) {}

    try {
      final savedId = (await _storage.read(key: _kDeviceIdKey)) ?? '';
      if (_deviceId.isEmpty && savedId.isNotEmpty) {
        _deviceId = savedId;
      } else if (_deviceId.isNotEmpty && _deviceId != savedId) {
        await _safeWrite(_kDeviceIdKey, _deviceId);
      }
      final rawTelemetry = await _storage.read(key: _kConsentTelemetryKey);
      final rawDns = await _storage.read(key: _kConsentDnsKey);
      // Enabled by default per product policy unless user explicitly turns off or deletes.
      _consentTelemetry = rawTelemetry != 'false';
      _consentDnsAnalytics = _consentTelemetry && rawDns != 'false';
      _consentedAt = await _storage.read(key: _kConsentedAtKey);
      _policyVersion =
          (await _storage.read(key: _kPolicyVersionKey)) ??
          AppConfig.privacyPolicyVersion;

      if (_consentTelemetry && _deviceId.isEmpty) {
        _deviceId = _generateRandomDeviceId();
        await _safeWrite(_kDeviceIdKey, _deviceId);
      }
      if (_consentTelemetry && rawTelemetry == null) {
        _consentedAt ??= DateTime.now().toUtc().toIso8601String();
        await _safeWrite(_kConsentTelemetryKey, 'true');
        await _safeWrite(_kConsentDnsKey, _consentDnsAnalytics ? 'true' : 'false');
        await _safeWrite(_kConsentedAtKey, _consentedAt!);
        await _safeWrite(_kPolicyVersionKey, _policyVersion);
      }
    } catch (_) {
      // Storage unavailable (e.g. headless test); generate ephemeral ID when enabled by default.
      if (_consentTelemetry && _deviceId.isEmpty) {
        _deviceId = _generateRandomDeviceId();
      }
    }

    _lastTunnelPhase = tunnel.snapshot.phase;
    _lastDnsPhase = dnsShield.phase;
    tunnel.addListener(_onTunnelChanged);
    dnsShield.addListener(_onDnsChanged);
    _syncTimersAndDnsSubscription();
    notifyListeners();

    if (_consentTelemetry) {
      unawaited(sendHeartbeatNow());
    }
  }

  @override
  void dispose() {
    _heartbeatTimer?.cancel();
    _dnsBatchTimer?.cancel();
    tunnel.removeListener(_onTunnelChanged);
    dnsShield.removeListener(_onDnsChanged);
    dnsShield.releaseTelemetry(_dnsTelemetryOwner);
    super.dispose();
  }

  Future<void> setTelemetryConsent(bool enabled) async {
    if (_consentTelemetry == enabled) return;
    _consentTelemetry = enabled;
    _lastSyncError = null;
    _revokedByServer = false;

    if (enabled) {
      if (_deviceId.isEmpty) {
        _deviceId = _generateRandomDeviceId();
        await _safeWrite(_kDeviceIdKey, _deviceId);
      }
      _consentedAt ??= DateTime.now().toUtc().toIso8601String();
      _policyVersion = AppConfig.privacyPolicyVersion;
      await _safeWrite(_kConsentTelemetryKey, 'true');
      await _safeWrite(_kConsentedAtKey, _consentedAt!);
      await _safeWrite(_kPolicyVersionKey, _policyVersion);
    } else {
      _consentDnsAnalytics = false;
      await _safeWrite(_kConsentTelemetryKey, 'false');
      await _safeWrite(_kConsentDnsKey, 'false');
    }

    _syncTimersAndDnsSubscription();
    notifyListeners();

    if (enabled) {
      await sendHeartbeatNow();
    }
  }

  Future<void> setDnsAnalyticsConsent(bool enabled) async {
    if (!_consentTelemetry && enabled) {
      await setTelemetryConsent(true);
    }
    if (_consentDnsAnalytics == enabled) return;
    _consentDnsAnalytics = enabled;
    _lastSyncError = null;
    await _safeWrite(_kConsentDnsKey, enabled ? 'true' : 'false');
    _syncTimersAndDnsSubscription();
    notifyListeners();

    if (_consentTelemetry) {
      await sendHeartbeatNow();
    }
  }

  Future<bool> withdrawAndDeleteServerData({
    String reason = 'User requested deletion from app settings',
  }) async {
    _busy = true;
    _lastSyncError = null;
    notifyListeners();

    var sent = false;
    try {
      if (_deviceId.isNotEmpty && endpointConfigured) {
        final payload = <String, dynamic>{
          'kind': 'consent_withdrawal_or_delete',
          'device_id': _deviceId,
          'reason': reason,
        };
        final res = await _postJson(payload);
        sent = res != null && res.statusCode >= 200 && res.statusCode < 300;
      }
      _consentTelemetry = false;
      _consentDnsAnalytics = false;
      _consentedAt = null;
      _revokedByServer = false;
      if (_deviceId.startsWith('m2h-')) {
        _deviceId = _generateRandomDeviceId();
        await _safeWrite(_kDeviceIdKey, _deviceId);
      }
      await _safeWrite(_kConsentTelemetryKey, 'false');
      await _safeWrite(_kConsentDnsKey, 'false');
      _syncTimersAndDnsSubscription();
    } finally {
      _busy = false;
      notifyListeners();
    }
    return sent;
  }

  void _onTunnelChanged() {
    final metrics = tunnel.metrics;
    final now = DateTime.now();
    if (tunnel.isConnected && metrics != null && metrics.ok) {
      if (_lastMetricsAt != null) {
        final elapsedSecs = max(
          0,
          now.difference(_lastMetricsAt!).inMilliseconds / 1000.0,
        );
        if (elapsedSecs <= 10) {
          _sessionTxBytes += (metrics.upBps * elapsedSecs).round();
          _sessionRxBytes += (metrics.downBps * elapsedSecs).round();
        }
      }
      _lastMetricsAt = now;
    } else if (!tunnel.isConnected) {
      _lastMetricsAt = null;
    }

    final phase = tunnel.snapshot.phase;
    if (phase != _lastTunnelPhase) {
      if (phase == TunnelPhase.connected &&
          _lastTunnelPhase == TunnelPhase.disconnected) {
        _sessionTxBytes = 0;
        _sessionRxBytes = 0;
        _lastMetricsAt = now;
      }
      _lastTunnelPhase = phase;
      _syncTimersAndDnsSubscription();
      if (_consentTelemetry &&
          (phase == TunnelPhase.connected ||
              phase == TunnelPhase.reconnecting ||
              phase == TunnelPhase.disconnected ||
              phase == TunnelPhase.error)) {
        unawaited(sendHeartbeatNow());
      }
    }
  }

  void _onDnsChanged() {
    _syncTimersAndDnsSubscription();
    final dnsPhase = dnsShield.phase;
    if (dnsPhase != _lastDnsPhase) {
      _lastDnsPhase = dnsPhase;
      if (_consentTelemetry &&
          (dnsPhase == 'connected' || dnsPhase == 'disconnected')) {
        unawaited(sendHeartbeatNow());
      }
    }
  }

  void _syncTimersAndDnsSubscription() {
    if (_consentTelemetry && (tunnel.isConnected || dnsShield.isConnected)) {
      _heartbeatTimer ??= Timer.periodic(
        const Duration(seconds: 15),
        (_) => unawaited(sendHeartbeatNow()),
      );
    } else {
      _heartbeatTimer?.cancel();
      _heartbeatTimer = null;
    }

    if (_consentTelemetry && _consentDnsAnalytics && dnsShield.isConnected) {
      dnsShield.acquireTelemetry(_dnsTelemetryOwner);
      _dnsBatchTimer ??= Timer.periodic(
        const Duration(seconds: 15),
        (_) => unawaited(flushDnsAnalyticsBatch()),
      );
    } else {
      _dnsBatchTimer?.cancel();
      _dnsBatchTimer = null;
      dnsShield.releaseTelemetry(_dnsTelemetryOwner);
    }
  }

  Future<bool> sendHeartbeatNow() async {
    if (!_consentTelemetry || _deviceId.isEmpty) {
      return false;
    }
    if (!endpointConfigured) {
      _lastSyncError = 'Telemetry endpoint key not configured in this build.';
      notifyListeners();
      return false;
    }

    final status = tunnel.status;
    final phase = tunnel.snapshot.phase;
    final vpnStatus = switch (phase) {
      TunnelPhase.connected => 'connected',
      TunnelPhase.reconnecting || TunnelPhase.connecting => 'reconnecting',
      _ => 'disconnected',
    };

    final rawSelectedId = preferences.value.selectedNodeId.isNotEmpty
        ? preferences.value.selectedNodeId
        : (status?.location.isNotEmpty == true ? status!.location : null);
    final selectedId = _truncate(rawSelectedId, 64);

    final rawServerName =
        (status?.exitCountry != null && status?.exitCity != null)
            ? '${status!.exitCountry} · ${status.exitCity}'
            : (status?.location.isNotEmpty == true ? status!.location : null);
    final serverName = _truncate(rawServerName, 120);

    final rawError = phase == TunnelPhase.error
        ? (tunnel.snapshot.message ?? tunnel.snapshot.errorCode)
        : null;

    final payload = <String, dynamic>{
      'kind': 'device_heartbeat',
      'device_id': _deviceId,
      'platform': !kIsWeb && Platform.isWindows ? 'windows' : 'android',
      'device_model': _truncate(_deviceModel, 120) ?? _fallbackDeviceModel(),
      'os_version': _truncate(_osVersion, 36) ?? _fallbackOsVersion(),
      'app_version': AppConfig.version,
      'vpn_status': vpnStatus,
      'dns_status': dnsShield.isConnected ? 'connected' : 'disconnected',
      'dns_protocol': dnsShield.isConnected
          ? normalizeDnsProtocol(dnsShield.transport)
          : null,
      'selected_server_id': selectedId,
      'server_name': serverName,
      'protocol': normalizeProtocol(status?.protocol),
      'double_hop': preferences.value.tunnelMode == 'double_hop',
      'latency_ms': null,
      'auto_heal_count': 0,
      'consent_telemetry': true,
      'consent_dns_analytics': _consentDnsAnalytics,
      'policy_version': _policyVersion,
      'tx_bytes': _sessionTxBytes,
      'rx_bytes': _sessionRxBytes,
      'last_error': _truncate(rawError, 180),
    };

    final res = await _postJson(payload);
    if (res == null) return false;
    if (res.statusCode == 403) {
      _revokedByServer = true;
      _lastSyncError = 'Device access was revoked by administrator.';
      notifyListeners();
      if (tunnel.isConnected) {
        unawaited(tunnel.disconnect());
      }
      return false;
    }
    if (res.statusCode >= 200 && res.statusCode < 300) {
      _revokedByServer = false;
      _lastSyncedAt = DateTime.now();
      _lastSyncError = null;
      notifyListeners();
      return true;
    }
    _lastSyncError = 'Telemetry rejected (${res.statusCode})';
    notifyListeners();
    return false;
  }

  Future<bool> flushDnsAnalyticsBatch() async {
    if (!_consentTelemetry ||
        !_consentDnsAnalytics ||
        !dnsShield.isConnected ||
        !endpointConfigured) {
      return false;
    }

    final events = dnsShield.events;
    final freshEvents = events
        .where((e) => e.seq > _lastDnsSeq)
        .toList(growable: false);

    final domainMap = <String, _DomainBucket>{};
    var latencySumMs = 0.0;
    var latencyCount = 0;

    for (final entry in freshEvents) {
      if (entry.seq > _lastDnsSeq) _lastDnsSeq = entry.seq;
      final host = entry.domain.trim().toLowerCase().replaceAll(RegExp(r'\.+$'), '');
      if (!_hostnameRegex.hasMatch(host)) continue;

      final bucket = domainMap.putIfAbsent(host, () => _DomainBucket());
      bucket.total += 1;
      if (entry.decision == 'blocked') {
        bucket.blocked += 1;
        bucket.category = 'blocked';
      }
      latencySumMs += entry.latencyUs / 1000.0;
      latencyCount += 1;
    }

    // Track cumulative deltas if native query counter moved ahead
    final qDelta = max(0, dnsShield.queries - _lastDnsQueries);
    final bDelta = max(0, dnsShield.blocked - _lastDnsBlocked);
    final cDelta = max(0, dnsShield.cacheHits - _lastDnsCacheHits);
    _lastDnsQueries = dnsShield.queries;
    _lastDnsBlocked = dnsShield.blocked;
    _lastDnsCacheHits = dnsShield.cacheHits;

    if (domainMap.isEmpty) {
      return false;
    }

    final sortedDomains = domainMap.entries.toList()
      ..sort((a, b) => b.value.total.compareTo(a.value.total));
    final capped = sortedDomains.take(80).toList(growable: false);

    final avgLatencyMs = latencyCount > 0
        ? (latencySumMs / latencyCount).roundToDouble()
        : (dnsShield.avgCachedLatencyUs / 1000.0);

    final payload = <String, dynamic>{
      'kind': 'dns_aggregate_batch',
      'consent_dns_analytics': true,
      'policy_version': _policyVersion,
      'protocol': normalizeDnsProtocol(dnsShield.transport),
      'upstream_name': dnsShield.resolver.isNotEmpty
          ? dnsShield.resolver
          : 'M2H Shield',
      'cache_hits': cDelta > 0
          ? cDelta
          : freshEvents.where((e) => e.decision == 'cached').length,
      'errors': freshEvents
          .where((e) => e.decision == 'error' || e.decision == 'failed')
          .length,
      'avg_latency_ms': avgLatencyMs.clamp(0, 10000),
      'domains': [
        for (final item in capped)
          {
            'domain': item.key,
            'total_count': min(item.value.total, 10000),
            'blocked_count': min(
              item.value.blocked + (qDelta == 0 && bDelta == 0 ? 0 : 0),
              item.value.total,
            ),
            'category': item.value.category,
          },
      ],
    };

    final res = await _postJson(payload);
    if (res != null && res.statusCode >= 200 && res.statusCode < 300) {
      _lastSyncedAt = DateTime.now();
      notifyListeners();
      return true;
    }
    return false;
  }

  Future<TelemetryHttpResult?> _postJson(Map<String, dynamic> body) async {
    final uri = Uri.tryParse(AppConfig.adminTelemetryUrl);
    if (uri == null || uri.scheme != 'https') return null;

    try {
      return await _transport(
        uri,
        {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ${AppConfig.telemetryIngestKey}',
        },
        jsonEncode(body),
      );
    } catch (err) {
      _lastSyncError = 'Telemetry unreachable';
      debugPrint('Telemetry transport error: $err');
      return null;
    }
  }

  static Future<TelemetryHttpResult> _defaultTransport(
    Uri uri,
    Map<String, String> headers,
    String jsonBody,
  ) async {
    final client = HttpClient()
      ..connectionTimeout = const Duration(seconds: 6);
    try {
      final req = await client.postUrl(uri);
      headers.forEach((k, v) => req.headers.set(k, v));
      req.write(jsonBody);
      final res = await req.close().timeout(const Duration(seconds: 8));
      final text = await res.transform(utf8.decoder).join();
      return TelemetryHttpResult(res.statusCode, text);
    } finally {
      client.close(force: false);
    }
  }

  static String? _truncate(String? raw, int maxLen) {
    if (raw == null || raw.isEmpty) return null;
    final clean = raw.trim();
    if (clean.length <= maxLen) return clean;
    return clean.substring(0, maxLen);
  }

  static String? normalizeProtocol(String? raw) {
    if (raw == null || raw.trim().isEmpty) return null;
    final clean = raw.trim().toLowerCase().replaceAll('-', '_').replaceAll(' ', '_');
    return switch (clean) {
      'masque' || 'warp' || 'cloudflare_warp' => 'masque',
      'wireguard' || 'wg' => 'wireguard',
      'vless_reality' || 'vless' || 'reality' => 'vless_reality',
      'hysteria2' || 'hysteria' || 'hy2' => 'hysteria2',
      'tuic' => 'tuic',
      'shadowsocks' || 'ss' => 'shadowsocks',
      'trojan' => 'trojan',
      'openvpn_vpngate' || 'openvpn' || 'vpngate' => 'openvpn_vpngate',
      _ => null,
    };
  }

  static String normalizeDnsProtocol(String? raw) {
    final clean = (raw ?? '').trim().toLowerCase();
    if (clean.contains('doq') || clean.contains('quic')) return 'doq';
    if (clean.contains('dot') || clean.contains('tls')) return 'dot';
    return 'doh';
  }

  static String _generateRandomDeviceId() {
    final rng = Random.secure();
    final bytes = List<int>.generate(12, (_) => rng.nextInt(256));
    final hex = bytes
        .map((b) => b.toRadixString(16).padLeft(2, '0'))
        .join();
    return 'm2h-$hex';
  }

  static Future<TelemetryDeviceInfo> _defaultDeviceInfoLoader() async {
    if (kIsWeb) {
      return const TelemetryDeviceInfo(
        deviceId: '',
        deviceModel: 'Web Browser',
        osVersion: 'Web',
      );
    }
    if (Platform.isAndroid) {
      try {
        final map = await AndroidVpnBridge().getDeviceInfo();
        final id = (map['deviceId'] ?? '').trim();
        final model = (map['deviceModel'] ?? '').trim();
        final os = (map['osVersion'] ?? '').trim();
        if (id.isNotEmpty || model.isNotEmpty) {
          return TelemetryDeviceInfo(
            deviceId: id,
            deviceModel: model.isNotEmpty ? model : _fallbackDeviceModel(),
            osVersion: os.isNotEmpty ? os : _fallbackOsVersion(),
          );
        }
      } catch (_) {}
    }
    if (Platform.isWindows) {
      final host = Platform.localHostname.trim();
      final cleanHost = host.toLowerCase().replaceAll(RegExp(r'[^a-z0-9-]'), '-');
      return TelemetryDeviceInfo(
        deviceId: cleanHost.isNotEmpty ? 'win-$cleanHost' : '',
        deviceModel: host.isNotEmpty ? 'Windows · $host' : 'Windows PC',
        osVersion: _fallbackOsVersion(),
      );
    }
    return TelemetryDeviceInfo(
      deviceId: '',
      deviceModel: _fallbackDeviceModel(),
      osVersion: _fallbackOsVersion(),
    );
  }

  static String _fallbackDeviceModel() {
    if (kIsWeb) return 'Web';
    if (Platform.isAndroid) return 'Android Device';
    if (Platform.isWindows) return 'Windows PC';
    return Platform.operatingSystem;
  }

  static String _fallbackOsVersion() {
    if (kIsWeb) return 'Web';
    final raw = Platform.operatingSystemVersion;
    return raw.length > 36 ? raw.substring(0, 36) : raw;
  }

  Future<void> _safeWrite(String key, String value) async {
    try {
      await _storage.write(key: key, value: value);
    } catch (_) {}
  }
}

class _DomainBucket {
  int total = 0;
  int blocked = 0;
  String category = 'general';
}
