import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';

import 'android_vpn_bridge.dart';
import 'app_config.dart';

enum UpdatePhase {
  idle,
  upToDate,
  available,
  downloading,
  verifying,
  needsInstallPermission,
  installerOpened,
  error,
}

class GitHubReleaseInfo {
  const GitHubReleaseInfo({
    required this.tagName,
    required this.version,
    required this.title,
    required this.changelog,
    required this.htmlUrl,
    required this.publishedAt,
    required this.apkUrl,
    required this.apkName,
    required this.apkSizeBytes,
    this.assetDigestSha256,
    this.checksumsUrl,
  });

  final String tagName;
  final String version;
  final String title;
  final String changelog;
  final String htmlUrl;
  final String publishedAt;
  final String apkUrl;
  final String apkName;
  final int apkSizeBytes;
  final String? assetDigestSha256;
  final String? checksumsUrl;
}

class ReleaseFetchResponse {
  const ReleaseFetchResponse({
    required this.statusCode,
    this.body,
    this.etag,
  });

  final int statusCode;
  final String? body;
  final String? etag;
}

typedef ReleaseFeedFetcher = Future<ReleaseFetchResponse> Function(
  Uri uri,
  String? etag,
);

typedef TextAssetFetcher = Future<String?> Function(Uri uri);

typedef ApkDownloadFn = Future<String> Function(
  Uri url,
  String fileName,
  int expectedBytes,
  void Function(int received, int total) onProgress,
  bool Function() isCancelled,
);

typedef ApkVerifyAndInstallFn = Future<Map<String, dynamic>> Function(
  String apkPath,
  String expectedSha256,
);

/// Polls GitHub Releases API every 10 seconds for newer signed M.2.H releases,
/// verifies SHA-256 checksum & APK signing certificate, and launches installation.
class AppUpdateController extends ChangeNotifier {
  AppUpdateController({
    AndroidVpnBridge? bridge,
    String? currentVersion,
    ReleaseFeedFetcher? feedFetcher,
    TextAssetFetcher? textFetcher,
    this._downloader,
    this._installer,
    this._pollInterval = const Duration(seconds: 10),
  }) : _bridge = bridge ?? AndroidVpnBridge(),
       _currentVersion = currentVersion ?? AppConfig.version,
       _feedFetcher = feedFetcher ?? _defaultFeedFetcher,
       _textFetcher = textFetcher ?? _defaultTextFetcher;

  final AndroidVpnBridge _bridge;
  final String _currentVersion;
  final ReleaseFeedFetcher _feedFetcher;
  final TextAssetFetcher _textFetcher;
  final ApkDownloadFn? _downloader;
  final ApkVerifyAndInstallFn? _installer;
  final Duration _pollInterval;

  Timer? _pollTimer;
  String? _etag;
  bool _checking = false;
  bool _cancelRequested = false;
  UpdatePhase _phase = UpdatePhase.idle;
  GitHubReleaseInfo? _availableRelease;
  String? _dismissedTag;
  String? _downloadedApkPath;
  String? _resolvedSha256;
  int _downloadedBytes = 0;
  int _totalBytes = 0;
  String _errorMessage = '';
  DateTime? _lastCheckedAt;
  bool _started = false;

  UpdatePhase get phase => _phase;
  bool get checking => _checking;
  GitHubReleaseInfo? get availableRelease => _availableRelease;
  String get currentVersion => _currentVersion;
  int get downloadedBytes => _downloadedBytes;
  int get totalBytes => _totalBytes;
  double get progress =>
      _totalBytes > 0 ? (_downloadedBytes / _totalBytes).clamp(0.0, 1.0) : 0.0;
  String get errorMessage => _errorMessage;
  DateTime? get lastCheckedAt => _lastCheckedAt;

  bool get hasUpdate => _availableRelease != null;

  bool get isBusy =>
      _phase == UpdatePhase.downloading || _phase == UpdatePhase.verifying;

  bool get shouldShowPopup =>
      _availableRelease != null &&
      _availableRelease!.tagName != _dismissedTag &&
      (_phase == UpdatePhase.available ||
          _phase == UpdatePhase.downloading ||
          _phase == UpdatePhase.verifying ||
          _phase == UpdatePhase.needsInstallPermission ||
          _phase == UpdatePhase.error);

  void startPolling() {
    if (_started) return;
    _started = true;
    unawaited(checkNow());
    _pollTimer ??= Timer.periodic(_pollInterval, (_) => unawaited(checkNow()));
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    _pollTimer = null;
    _cancelRequested = true;
    super.dispose();
  }

  void dismissPopupForNow() {
    if (_availableRelease != null) {
      _dismissedTag = _availableRelease!.tagName;
      notifyListeners();
    }
  }

  void reopenPopup() {
    _dismissedTag = null;
    notifyListeners();
  }

  Future<bool> checkNow({bool userInitiated = false}) async {
    if (_checking || isBusy) return false;
    final uri = Uri.tryParse(AppConfig.githubLatestReleaseApiUrl);
    if (uri == null) return false;

    if (userInitiated) {
      _dismissedTag = null;
    }

    _checking = true;
    notifyListeners();

    try {
      final res = await _feedFetcher(uri, _etag);
      _lastCheckedAt = DateTime.now();

      if (res.statusCode == 304) {
        if (_availableRelease == null && _phase == UpdatePhase.idle) {
          _phase = UpdatePhase.upToDate;
        }
        return false;
      }

      if (res.statusCode < 200 || res.statusCode >= 300 || res.body == null) {
        if (userInitiated) {
          _errorMessage =
              'Could not reach GitHub Releases (HTTP ${res.statusCode}).';
          if (_availableRelease == null) {
            _phase = UpdatePhase.error;
          }
        }
        return false;
      }

      if (res.etag != null && res.etag!.isNotEmpty) {
        _etag = res.etag;
      }

      final parsed = parseGitHubRelease(res.body!);
      if (parsed == null) {
        if (userInitiated) {
          _errorMessage = 'Release metadata had no downloadable Android APK.';
        }
        return false;
      }

      if (compareVersions(parsed.version, _currentVersion) > 0) {
        final isNewTag = _availableRelease?.tagName != parsed.tagName;
        _availableRelease = parsed;
        if (isNewTag) {
          _dismissedTag = null;
          _downloadedApkPath = null;
          _resolvedSha256 = null;
          _errorMessage = '';
          _phase = UpdatePhase.available;
        } else if (_phase == UpdatePhase.upToDate || _phase == UpdatePhase.idle) {
          _phase = UpdatePhase.available;
        }
        return true;
      } else {
        _availableRelease = null;
        if (!isBusy) {
          _phase = UpdatePhase.upToDate;
        }
        return false;
      }
    } catch (err) {
      debugPrint('GitHub release check failed: $err');
      if (userInitiated) {
        _errorMessage = 'Unable to check GitHub Releases: $err';
        if (_availableRelease == null) {
          _phase = UpdatePhase.error;
        }
      }
      return false;
    } finally {
      _checking = false;
      notifyListeners();
    }
  }

  /// Resolves checksum, streams APK download, verifies SHA-256 + pinned release
  /// signer certificate, and invokes Android system installer cleanly.
  Future<void> startUpdate() async {
    final release = _availableRelease;
    if (release == null || isBusy) return;

    if (!kIsWeb && !Platform.isAndroid && _installer == null) {
      _phase = UpdatePhase.error;
      _errorMessage =
          'Automatic APK installation is supported on Android devices. Visit ${release.htmlUrl} to download.';
      notifyListeners();
      return;
    }

    _dismissedTag = null;
    _cancelRequested = false;
    _errorMessage = '';

    // Fast path: APK was already downloaded and only install permission was missing
    if (_downloadedApkPath != null &&
        _phase == UpdatePhase.needsInstallPermission &&
        File(_downloadedApkPath!).existsSync()) {
      await _verifyAndInstall(
        _downloadedApkPath!,
        _resolvedSha256 ?? release.assetDigestSha256 ?? '',
      );
      return;
    }

    try {
      // Step 1: Fetch SHA256SUMS-android.txt or GitHub asset digest before download
      var expectedSha = release.assetDigestSha256 ?? '';
      if (release.checksumsUrl != null && release.checksumsUrl!.isNotEmpty) {
        final checksumUri = Uri.tryParse(release.checksumsUrl!);
        if (checksumUri != null) {
          final text = await _textFetcher(checksumUri).catchError((_) => null);
          final parsedSha = extractSha256ForAsset(text, release.apkName);
          if (parsedSha != null && parsedSha.isNotEmpty) {
            expectedSha = parsedSha;
          }
        }
      }
      _resolvedSha256 = expectedSha;

      // Step 2: Download APK with live progress tracking
      _phase = UpdatePhase.downloading;
      _downloadedBytes = 0;
      _totalBytes = release.apkSizeBytes;
      notifyListeners();

      final downloadUri = Uri.tryParse(release.apkUrl);
      if (downloadUri == null || downloadUri.scheme != 'https') {
        throw const FormatException('Invalid APK download URL.');
      }

      final downloader = _downloader ?? _defaultDownloader;
      final apkPath = await downloader(
        downloadUri,
        release.apkName,
        release.apkSizeBytes,
        (received, total) {
          _downloadedBytes = received;
          if (total > 0) _totalBytes = total;
          notifyListeners();
        },
        () => _cancelRequested,
      );

      if (_cancelRequested) {
        _phase = UpdatePhase.available;
        _downloadedBytes = 0;
        notifyListeners();
        return;
      }

      _downloadedApkPath = apkPath;

      // Step 3: Verify SHA-256 + package + release signature, and install
      await _verifyAndInstall(apkPath, expectedSha);
    } on _DownloadCancelledException {
      _phase = UpdatePhase.available;
      _downloadedBytes = 0;
      notifyListeners();
    } catch (err) {
      _phase = UpdatePhase.error;
      _errorMessage = err.toString().replaceFirst('Exception: ', '');
      notifyListeners();
    }
  }

  void cancelDownload() {
    if (_phase == UpdatePhase.downloading) {
      _cancelRequested = true;
      _phase = UpdatePhase.available;
      _downloadedBytes = 0;
      notifyListeners();
    }
  }

  Future<void> _verifyAndInstall(String apkPath, String expectedSha) async {
    _phase = UpdatePhase.verifying;
    _errorMessage = '';
    notifyListeners();

    final installer =
        _installer ??
        (path, sha) =>
            _bridge.verifyAndInstallApk(apkPath: path, expectedSha256: sha);

    final result = await installer(apkPath, expectedSha);
    final status = (result['status'] as String?) ?? 'error';
    final msg = (result['message'] as String?) ?? '';

    switch (status) {
      case 'installer_launched':
        _phase = UpdatePhase.installerOpened;
        _errorMessage = '';
        notifyListeners();
      case 'needs_permission':
        _phase = UpdatePhase.needsInstallPermission;
        _errorMessage = msg.isNotEmpty
            ? msg
            : 'Please enable "Install unknown apps" for M.2.H VPN & DNS and tap Retry Install.';
        notifyListeners();
      default:
        _downloadedApkPath = null;
        _phase = UpdatePhase.error;
        _errorMessage = msg.isNotEmpty
            ? msg
            : 'Update verification or installation failed.';
        notifyListeners();
    }
  }

  Future<String> _defaultDownloader(
    Uri uri,
    String fileName,
    int expectedBytes,
    void Function(int received, int total) onProgress,
    bool Function() isCancelled,
  ) async {
    final safeName = fileName.replaceAll(RegExp(r'[^a-zA-Z0-9._-]'), '_');
    String? cacheDir = Platform.isAndroid
        ? await _bridge.getUpdateCacheDir().catchError((_) => null)
        : null;
    cacheDir ??= '${Directory.systemTemp.path}${Platform.pathSeparator}m2h_updates';

    final dir = Directory(cacheDir);
    if (!await dir.exists()) {
      await dir.create(recursive: true);
    }

    final finalFile = File('${dir.path}${Platform.pathSeparator}$safeName');
    final partFile = File('${finalFile.path}.part');
    if (await partFile.exists()) {
      await partFile.delete();
    }

    final client = HttpClient()
      ..connectionTimeout = const Duration(seconds: 20);
    IOSink? sink;
    try {
      final req = await client.getUrl(uri);
      req.headers.set('User-Agent', 'M2H-VPN-DNS/$_currentVersion');
      final res = await req.close().timeout(const Duration(seconds: 30));
      if (res.statusCode < 200 || res.statusCode >= 300) {
        throw HttpException(
          'APK download failed (HTTP ${res.statusCode}).',
          uri: uri,
        );
      }

      final total = res.contentLength > 0 ? res.contentLength : expectedBytes;
      var received = 0;
      sink = partFile.openWrite();

      await for (final chunk in res.timeout(const Duration(seconds: 30))) {
        if (isCancelled()) {
          throw _DownloadCancelledException();
        }
        sink.add(chunk);
        received += chunk.length;
        onProgress(received, total);
      }

      await sink.flush();
      await sink.close();
      sink = null;

      if (received == 0 || (expectedBytes > 0 && received != expectedBytes)) {
        await partFile.delete().catchError((_) => partFile);
        throw StateError(
          'Incomplete APK download ($received of $expectedBytes bytes).',
        );
      }

      if (await finalFile.exists()) {
        await finalFile.delete();
      }
      await partFile.rename(finalFile.path);
      return finalFile.path;
    } catch (err) {
      await sink?.close().catchError((_) {});
      if (await partFile.exists()) {
        await partFile.delete().catchError((_) => partFile);
      }
      rethrow;
    } finally {
      client.close(force: false);
    }
  }

  static GitHubReleaseInfo? parseGitHubRelease(String rawJson) {
    final decoded = jsonDecode(rawJson);
    if (decoded is! Map<String, dynamic>) return null;
    if (decoded['draft'] == true || decoded['prerelease'] == true) {
      return null;
    }
    final tag = (decoded['tag_name'] as String?)?.trim() ?? '';
    final version = normalizeVersion(tag);
    if (version.isEmpty) return null;

    final assets = decoded['assets'] as List<dynamic>? ?? const [];
    Map<String, dynamic>? apkAsset;
    String? checksumsUrl;

    for (final raw in assets) {
      if (raw is! Map) continue;
      final item = Map<String, dynamic>.from(raw);
      final name = (item['name'] as String?)?.trim() ?? '';
      final url = (item['browser_download_url'] as String?)?.trim() ?? '';
      if (name.toLowerCase() == 'sha256sums-android.txt' && url.isNotEmpty) {
        checksumsUrl = url;
      }
      if (name.toLowerCase().endsWith('.apk') && url.isNotEmpty) {
        if (apkAsset == null || name.toLowerCase().contains('arm64')) {
          apkAsset = item;
        }
      }
    }

    if (apkAsset == null) return null;

    final rawDigest = (apkAsset['digest'] as String?)?.trim() ?? '';
    final assetSha = rawDigest.toLowerCase().startsWith('sha256:')
        ? rawDigest.substring(7).trim().toLowerCase()
        : null;

    return GitHubReleaseInfo(
      tagName: tag,
      version: version,
      title: ((decoded['name'] as String?)?.trim().isNotEmpty == true)
          ? (decoded['name'] as String).trim()
          : 'M.2.H VPN & DNS $tag',
      changelog: (decoded['body'] as String?)?.trim() ?? '',
      htmlUrl:
          (decoded['html_url'] as String?)?.trim() ??
          AppConfig.githubReleasesPageUrl,
      publishedAt: (decoded['published_at'] as String?)?.trim() ?? '',
      apkUrl: (apkAsset['browser_download_url'] as String).trim(),
      apkName: (apkAsset['name'] as String).trim(),
      apkSizeBytes: (apkAsset['size'] as num?)?.toInt() ?? 0,
      assetDigestSha256: assetSha,
      checksumsUrl: checksumsUrl,
    );
  }

  static String? extractSha256ForAsset(String? checksumsText, String fileName) {
    if (checksumsText == null || checksumsText.isEmpty) return null;
    for (final line in checksumsText.split(RegExp(r'\r?\n'))) {
      final trimmed = line.trim();
      if (trimmed.isEmpty) continue;
      final match = RegExp(r'^([0-9a-fA-F]{64})\s+\*?(.+)$').firstMatch(trimmed);
      if (match != null && match.group(2)?.trim() == fileName) {
        return match.group(1)!.toLowerCase();
      }
    }
    return null;
  }

  static String normalizeVersion(String raw) {
    final clean = raw.trim().replaceFirst(RegExp(r'^[vV]'), '');
    return clean.split('+').first.trim();
  }

  static int compareVersions(String a, String b) {
    List<int> parts(String v) => normalizeVersion(v)
        .split('.')
        .take(3)
        .map((s) => int.tryParse(s.replaceAll(RegExp(r'[^0-9]'), '')) ?? 0)
        .toList(growable: false);
    final pa = parts(a);
    final pb = parts(b);
    for (var i = 0; i < 3; i++) {
      final av = i < pa.length ? pa[i] : 0;
      final bv = i < pb.length ? pb[i] : 0;
      if (av != bv) return av.compareTo(bv);
    }
    return 0;
  }

  static Future<ReleaseFetchResponse> _defaultFeedFetcher(
    Uri uri,
    String? etag,
  ) async {
    final client = HttpClient()
      ..connectionTimeout = const Duration(seconds: 6);
    try {
      final req = await client.getUrl(uri);
      req.headers.set('Accept', 'application/vnd.github+json');
      req.headers.set('X-GitHub-Api-Version', '2022-11-28');
      req.headers.set('User-Agent', 'M2H-VPN-DNS/${AppConfig.version}');
      if (etag != null && etag.isNotEmpty) {
        req.headers.set('If-None-Match', etag);
      }
      final res = await req.close().timeout(const Duration(seconds: 8));
      final nextEtag = res.headers.value('etag');
      final body = res.statusCode == 304
          ? null
          : await res.transform(utf8.decoder).join();
      return ReleaseFetchResponse(
        statusCode: res.statusCode,
        body: body,
        etag: nextEtag,
      );
    } finally {
      client.close(force: false);
    }
  }

  static Future<String?> _defaultTextFetcher(Uri uri) async {
    final client = HttpClient()
      ..connectionTimeout = const Duration(seconds: 6);
    try {
      final req = await client.getUrl(uri);
      req.headers.set('User-Agent', 'M2H-VPN-DNS/${AppConfig.version}');
      final res = await req.close().timeout(const Duration(seconds: 8));
      if (res.statusCode < 200 || res.statusCode >= 300) return null;
      return await res.transform(utf8.decoder).join();
    } finally {
      client.close(force: false);
    }
  }
}

class _DownloadCancelledException implements Exception {}
