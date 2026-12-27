import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart'
    show TargetPlatform, defaultTargetPlatform, kIsWeb;
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/android_vpn_bridge.dart';
import '../../core/app_config.dart';
import '../../core/app_update_controller.dart';
import '../../core/desktop_bridge.dart';
import '../../core/directory_controller.dart';
import '../../core/format.dart';
import '../../core/preferences_controller.dart';
import '../../core/telemetry_controller.dart';
import '../../core/theme_controller.dart';
import '../../core/tunnel_controller.dart';
import '../../core/windows_controller.dart';
import '../../src/rust/api.dart' as rust;
import '../../src/rust/models.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_typography.dart';
import '../../widgets/glass_button.dart';
import '../../widgets/mono_controls.dart';
import '../../widgets/socials_sheet.dart';
import '../../widgets/update_dialog.dart';
import '../../widgets/website_motion.dart';
import 'diagnostics_screen.dart';
import '../../l10n/v_text.dart';

class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key});

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  late final TextEditingController _urlController;
  final ExpansibleController _sourceController = ExpansibleController();
  final AndroidVpnBridge _bridge = AndroidVpnBridge();
  bool _applying = false;
  bool _leakRunning = false;
  LeakReport? _leak;
  String? _notice;
  String? _error;

  @override
  void initState() {
    super.initState();
    _urlController = TextEditingController(
      text: context.read<PreferencesController>().effectiveManifestUrl,
    );
  }

  @override
  void dispose() {
    _urlController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final preferences = context.watch<PreferencesController>();
    final directory = context.watch<DirectoryController>();
    final tunnel = context.watch<TunnelController>();
    final theme = context.watch<ThemeController>();
    final windows = context.watch<WindowsController>();
    TelemetryController? telemetry;
    try {
      telemetry = Provider.of<TelemetryController>(context);
    } on ProviderNotFoundException {
      telemetry = null;
    }
    AppUpdateController? updater;
    try {
      updater = Provider.of<AppUpdateController>(context);
    } on ProviderNotFoundException {
      updater = null;
    }
    final load = directory.load;

    return SafeArea(
      bottom: false,
      child: SingleChildScrollView(
        padding: const EdgeInsetsDirectional.fromSTEB(20, 14, 20, 24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const WebsiteEyebrow('Preferences & trust'),
            const SizedBox(height: 8),
            VText(
              'Settings',
              style: AppTypography.display(
                30,
                FontWeight.w500,
                letterSpacing: -1.05,
              ),
            ),
            const SizedBox(height: 4),
            VText(
              'Appearance, servers, and diagnostics.',
              style: AppTypography.ui(
                12,
                FontWeight.w400,
                color: AppColors.textMuted,
              ),
            ),
            if (_error != null) ...[
              const SizedBox(height: 14),
              _Notice(text: _error!, error: true),
            ],
            if (_notice != null) ...[
              const SizedBox(height: 14),
              _Notice(text: _notice!, error: false),
            ],
            MonoSection(
              title: 'Appearance',
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const SizedBox(height: 4),
                  MonoSegmented(
                    values: const [
                      ('light', 'Daylight Paper'),
                      ('dark', 'Night Olive'),
                    ],
                    selected: theme.light ? 'light' : 'dark',
                    onSelected: (value) => theme.setLight(value == 'light'),
                  ),
                  const SizedBox(height: 4),
                  MonoSwitchRow(
                    title: 'Background motion',
                    subtitle: 'Turn off to save power on older devices',
                    value: preferences.value.backgroundMotion,
                    onChanged: preferences.setBackgroundMotion,
                  ),
                ],
              ),
            ),
            MonoSection(
              title: 'Creator & Socials',
              child: MonoTapRow(
                icon: Icons.hub_outlined,
                title: 'Connect & Follow',
                subtitle: 'Official channels, releases & support',
                onTap: () => showSocialsSheet(context),
              ),
            ),
            MonoSection(
              title: 'Server directory',
              trailing: TextButton(
                onPressed: directory.loading ? null : () => _refresh(directory),
                child: VText(directory.loading ? 'Syncing…' : 'Refresh'),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 14,
                      vertical: 12,
                    ),
                    decoration: BoxDecoration(
                      color: AppColors.isLight
                          ? AppColors.heroSurface.withValues(alpha: 0.72)
                          : AppColors.surface,
                      borderRadius: BorderRadius.circular(18),
                      border: Border.all(color: AppColors.hairline),
                    ),
                    child: Row(
                      children: [
                        Container(
                          width: 9,
                          height: 9,
                          decoration: BoxDecoration(
                            color: directory.isVerified
                                ? AppColors.lemon
                                : AppColors.textMuted,
                            shape: BoxShape.circle,
                            border: Border.all(
                              color: AppColors.night.withValues(alpha: 0.4),
                            ),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: VText(
                            load == null
                                ? 'No directory loaded'
                                : '${formatInteger(load.manifest.totalLocations)} locations · '
                                      '${formatInteger(load.manifest.totalNodes)} servers · '
                                      'updated ${formatRelative(load.manifest.generatedAt)}',
                            style: AppTypography.ui(
                              11.5,
                              FontWeight.w500,
                              color: AppColors.textSecondary,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                  Theme(
                    data: Theme.of(context).copyWith(
                      dividerColor: Colors.transparent,
                      splashColor: Colors.transparent,
                      highlightColor: Colors.transparent,
                    ),
                    child: ExpansionTile(
                      controller: _sourceController,
                      tilePadding: EdgeInsets.zero,
                      childrenPadding: const EdgeInsets.only(bottom: 8),
                      iconColor: AppColors.textSecondary,
                      collapsedIconColor: AppColors.textMuted,
                      title: VText(
                        'Server source',
                        style: AppTypography.ui(13, FontWeight.w500),
                      ),
                      subtitle: VText(
                        directory.isBundledSeed
                            ? 'Bundled verified directory'
                            : directory.configuredUrl == AppConfig.manifestUrl
                            ? 'Official signed directory'
                            : 'Custom signed source',
                        style: AppTypography.ui(
                          10.5,
                          FontWeight.w400,
                          color: AppColors.textMuted,
                        ),
                      ),
                      children: [
                        TextField(
                          controller: _urlController,
                          enabled: !_applying,
                          autocorrect: false,
                          enableSuggestions: false,
                          keyboardType: TextInputType.url,
                          style: AppTypography.mono(size: 11.5),
                          decoration: InputDecoration(
                            hintText: 'https://…/manifest.json',
                            hintStyle: AppTypography.mono(
                              size: 11.5,
                              color: AppColors.textMuted,
                            ),
                            filled: true,
                            fillColor: AppColors.subtle,
                            contentPadding: const EdgeInsets.symmetric(
                              horizontal: 12,
                              vertical: 12,
                            ),
                            enabledBorder: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(10),
                              borderSide: BorderSide(color: AppColors.hairline),
                            ),
                            focusedBorder: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(10),
                              borderSide: BorderSide(
                                color: AppColors.activeHairline,
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(height: 8),
                        Align(
                          alignment: Alignment.centerLeft,
                          child: GlassButton(
                            label: 'Save & verify',
                            icon: Icons.check_rounded,
                            variant: GlassButtonVariant.primary,
                            busy: _applying,
                            onPressed: _applying
                                ? null
                                : () => _apply(preferences, directory),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            MonoSection(
              title: 'Network leak check',
              trailing: TextButton(
                onPressed: _leakRunning ? null : _runLeakCheck,
                child: VText(_leakRunning ? 'Testing…' : 'Run test'),
              ),
              child: Column(
                children: [
                  _InfoRow(
                    label: 'Exit country',
                    value:
                        _leak?.exitCountry ??
                        (_leak == null ? 'Not tested' : 'Unavailable'),
                  ),
                  _InfoRow(
                    label: 'Exit IP',
                    value:
                        _leak?.exitIp ??
                        (_leak == null ? 'Not tested' : 'Unavailable'),
                    mono: true,
                  ),
                  _InfoRow(
                    label: 'Encrypted DNS',
                    value: _leak == null
                        ? 'Not tested'
                        : _leak!.dnsSecure
                        ? 'Yes'
                        : 'Not detected',
                  ),
                  _InfoRow(
                    label: 'IPv6',
                    value: _leak == null
                        ? 'Not tested'
                        : (_leak!.ipv6ExitIp?.isNotEmpty ?? false)
                        ? 'Available'
                        : 'Not exposed',
                  ),
                  if (_leak?.message != null && _leak!.message!.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 6),
                      child: Align(
                        alignment: Alignment.centerLeft,
                        child: VText(
                          _leak!.message!,
                          style: AppTypography.ui(
                            10.5,
                            FontWeight.w400,
                            color: AppColors.textMuted,
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ),
            if (!kIsWeb && Platform.isWindows)
              MonoSection(
                title: 'Windows',
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    MonoSwitchRow(
                      title: 'Launch M.2.H VPN & DNS on Windows startup',
                      subtitle: 'Starts M.2.H VPN & DNS when this user signs in',
                      value: windows.status?.launchAtStartup ?? false,
                      onChanged: windows.busy
                          ? null
                          : (value) => windows.setLaunchAtStartup(value),
                    ),
                    MonoSwitchRow(
                      title: 'Minimize to System Tray on close',
                      subtitle: 'Closing the window keeps the tunnel running',
                      value: preferences.value.minimizeToTray,
                      onChanged: (value) async {
                        await preferences.setMinimizeToTray(value);
                        await DesktopBridge.instance.setCloseBehavior(
                          minimizeToTray: value,
                        );
                      },
                    ),
                    const SizedBox(height: 12),
                    VText(
                      'TRANSPORT',
                      style: AppTypography.mono(
                        size: 9.5,
                        color: AppColors.textMuted,
                      ),
                    ),
                    const SizedBox(height: 6),
                    MonoSegmented(
                      values: const [
                        ('tun', 'Full System TUN'),
                        ('proxy', 'System Proxy'),
                      ],
                      selected: preferences.value.transportMode == 'tun'
                          ? 'tun'
                          : 'proxy',
                      onSelected: (value) =>
                          preferences.setTransportMode(value),
                    ),
                    const SizedBox(height: 8),
                    VText(
                      windows.elevated
                          ? 'Administrator session detected. TUN routes every app through the Wintun adapter.'
                          : 'TUN needs Administrator elevation. M.2.H VPN & DNS prompts for elevation when you connect with TUN.',
                      style: AppTypography.ui(
                        10.5,
                        FontWeight.w400,
                        color: AppColors.textMuted,
                        height: 1.5,
                      ),
                    ),
                    if (!windows.elevated) ...[
                      const SizedBox(height: 8),
                      GlassButton(
                        label: 'Enable Full System TUN (Admin)',
                        icon: Icons.shield_outlined,
                        onPressed: windows.relaunchElevated,
                        expand: true,
                      ),
                    ],
                    if (windows.status?.killSwitchActive == true ||
                        tunnel.isConnected) ...[
                      const SizedBox(height: 10),
                      _Notice(
                        text: preferences.value.killSwitch
                            ? 'Kill switch armed for elevated TUN sessions (M2HKillSwitch).'
                            : 'Kill switch is off in Customize.',
                        error: false,
                      ),
                    ],
                    if (windows.status?.enginePresent == false ||
                        windows.status?.wintunPresent == false) ...[
                      const SizedBox(height: 10),
                      const _Notice(
                        text:
                            'sing-box.exe or wintun.dll is missing beside the app executable. Reinstall M.2.H VPN & DNS.',
                        error: true,
                      ),
                    ],
                    if (windows.status?.recovery.errors.isNotEmpty ==
                        true) ...[
                      const SizedBox(height: 10),
                      _Notice(
                        text:
                            'Recovery restored networking with warnings: '
                            '${windows.status!.recovery.errors.join(' · ')}',
                        error: true,
                      ),
                    ],
                  ],
                ),
              ),
            if (telemetry != null)
              MonoSection(
                title: 'Privacy & diagnostics',
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Padding(
                      padding: const EdgeInsets.only(bottom: 6),
                      child: VText(
                        'Enabled by default to keep live device and aggregate DNS stats updated. '
                        'No browsing URLs or device-linked DNS histories are collected, and you can disable or delete anytime.',
                        style: AppTypography.ui(
                          10.5,
                          FontWeight.w400,
                          color: AppColors.textMuted,
                          height: 1.45,
                        ),
                      ),
                    ),
                    MonoSwitchRow(
                      title: 'Share connection diagnostics',
                      subtitle:
                          'Opt-in session status, protocol & TX/RX metrics',
                      value: telemetry.consentTelemetry,
                      onChanged: telemetry.busy
                          ? null
                          : (value) async {
                              await telemetry!.setTelemetryConsent(value);
                              if (mounted) {
                                setState(() {
                                  _notice = value
                                      ? 'Operational telemetry enabled (policy v${telemetry!.policyVersion}).'
                                      : 'Operational telemetry paused.';
                                });
                              }
                            },
                    ),
                    MonoSwitchRow(
                      title: 'Share aggregate DNS Shield stats',
                      subtitle:
                          'Hostname counts & cache rate only (unlinked from Device ID)',
                      value: telemetry.consentDnsAnalytics,
                      onChanged: telemetry.busy
                          ? null
                          : (value) async {
                              await telemetry!.setDnsAnalyticsConsent(value);
                              if (mounted) {
                                setState(() {
                                  _notice = value
                                      ? 'Aggregate DNS analytics enabled.'
                                      : 'Aggregate DNS analytics disabled.';
                                });
                              }
                            },
                    ),
                    if (telemetry.deviceId.isNotEmpty) ...[
                      _InfoRow(
                        label: 'Device model',
                        value: telemetry.deviceModel,
                      ),
                      _InfoRow(
                        label: 'Device ID',
                        value: telemetry.deviceId,
                        mono: true,
                      ),
                      _InfoRow(
                        label: 'Operating system',
                        value: telemetry.osVersion,
                      ),
                      _InfoRow(
                        label: 'Sync status',
                        value: telemetry.lastSyncError ??
                            (telemetry.lastSyncedAt != null
                                ? 'Synced live'
                                : (telemetry.consentTelemetry
                                    ? 'Ready · polling active'
                                    : 'Off')),
                      ),
                    ],
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        if (telemetry.consentTelemetry) ...[
                          Expanded(
                            child: GlassButton(
                              label: 'Sync now',
                              icon: Icons.sync_rounded,
                              busy: telemetry.busy,
                              onPressed: telemetry.busy
                                  ? null
                                  : () async {
                                      final t = telemetry!;
                                      final ok = await t.sendHeartbeatNow();
                                      if (t.consentDnsAnalytics) {
                                        await t.flushDnsAnalyticsBatch();
                                      }
                                      if (mounted) {
                                        setState(() {
                                          _notice = ok
                                              ? 'Heartbeat synced to Admin Dashboard.'
                                              : (t.lastSyncError ??
                                                  'Unable to reach Admin Dashboard.');
                                        });
                                      }
                                    },
                            ),
                          ),
                          const SizedBox(width: 8),
                        ],
                        Expanded(
                          child: GlassButton(
                            label: telemetry.consentTelemetry
                                ? 'Delete data'
                                : 'Delete server telemetry data',
                            icon: Icons.delete_outline_rounded,
                            busy: telemetry.busy,
                            onPressed: telemetry.busy
                                ? null
                                : () async {
                                    final sent = await telemetry!
                                        .withdrawAndDeleteServerData();
                                    if (mounted) {
                                      setState(() {
                                        _notice = sent
                                            ? 'Deletion request sent & local consent reset.'
                                            : 'Local consent reset and Device ID rotated.';
                                      });
                                    }
                                  },
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            MonoSection(
              title: 'Advanced',
              child: Column(
                children: [
                  if (updater != null)
                    MonoTapRow(
                      title: 'App updates',
                      subtitle: updater.hasUpdate
                          ? 'v${updater.availableRelease!.version} available · Tap to install'
                          : updater.checking
                          ? 'Checking GitHub Releases…'
                          : 'v${AppConfig.version} · Checks automatically every 10s',
                      value: updater.hasUpdate
                          ? 'v${updater.availableRelease!.version}'
                          : 'v${AppConfig.version}',
                      icon: Icons.system_update_rounded,
                      onTap: () async {
                        final u = updater!;
                        if (!u.hasUpdate) {
                          final found = await u.checkNow(userInitiated: true);
                          if (!context.mounted) return;
                          if (!found) {
                            setState(() {
                              _notice = u.errorMessage.isNotEmpty
                                  ? u.errorMessage
                                  : 'You are on the latest release (v${AppConfig.version}).';
                            });
                            return;
                          }
                        } else {
                          u.reopenPopup();
                        }
                        if (context.mounted) {
                          await showUpdateDialog(context);
                        }
                      },
                    ),
                  MonoTapRow(
                    title: 'Diagnostics',
                    subtitle: 'Engine, memory, keys, and checksums',
                    icon: Icons.monitor_heart_outlined,
                    onTap: () => Navigator.of(context).push(
                      MaterialPageRoute<void>(
                        builder: (_) => const DiagnosticsScreen(),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            if (defaultTargetPlatform == TargetPlatform.android)
              MonoSection(
                title: 'Always-On',
              child: MonoTapRow(
                title: 'Kill switch & Always-On VPN',
                subtitle: 'Managed by Android system settings',
                icon: Icons.lock_outline_rounded,
                onTap: defaultTargetPlatform == TargetPlatform.android
                    ? _bridge.openSystemVpnSettings
                    : () {},
              ),
            ),
            const SizedBox(height: 26),
            VText(
              '${AppConfig.productName} v${AppConfig.version}',
              style: AppTypography.mono(size: 9.5, color: AppColors.textMuted),
            ),
            const SizedBox(height: 3),
            VText(
              tunnel.isConnected ? 'Protected' : 'Not connected',
              style: AppTypography.ui(
                10,
                FontWeight.w400,
                color: AppColors.textMuted,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _apply(
    PreferencesController preferences,
    DirectoryController directory,
  ) async {
    final raw = _urlController.text.trim();
    if (raw.isNotEmpty) {
      final uri = Uri.tryParse(raw);
      final valid =
          uri != null &&
          (uri.scheme == 'https' ||
              (uri.scheme == 'http' &&
                  (uri.host == '127.0.0.1' || uri.host == 'localhost')));
      if (!valid) {
        setState(() {
          _error = 'Enter an https:// server address.';
          _notice = null;
        });
        return;
      }
    }
    setState(() {
      _applying = true;
      _error = null;
      _notice = null;
    });
    try {
      await preferences.setManifestUrl(raw);
      if (raw.isEmpty) {
        setState(() => _notice = 'Server source cleared.');
        return;
      }
      await directory.refresh(url: raw);
      if (!mounted) {
        return;
      }
      if (directory.error != null) {
        setState(() => _error = directory.error);
      } else {
        setState(() => _notice = 'Server directory verified.');
      }
    } catch (error) {
      if (mounted) {
        setState(() => _error = 'Could not save the source: $error');
      }
    } finally {
      if (mounted) {
        setState(() => _applying = false);
      }
    }
  }

  Future<void> _refresh(DirectoryController directory) async {
    await directory.refresh();
    if (!mounted) {
      return;
    }
    setState(() {
      if (directory.error != null) {
        _error = directory.error;
      } else {
        _error = null;
        _notice = directory.lastSyncUnchanged
            ? 'Servers are already up to date.'
            : 'Server directory refreshed.';
      }
    });
  }

  Future<void> _runLeakCheck() async {
    setState(() => _leakRunning = true);
    try {
      final report = await rust.androidLeakCheck();
      if (mounted) {
        setState(() => _leak = report);
      }
    } catch (error) {
      if (mounted) {
        setState(() => _error = 'Leak check failed: $error');
      }
    } finally {
      if (mounted) {
        setState(() => _leakRunning = false);
      }
    }
  }
}

class _Notice extends StatelessWidget {
  const _Notice({required this.text, required this.error});

  final String text;
  final bool error;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(
          color: error ? AppColors.activeHairline : AppColors.hairline,
        ),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(
            error ? Icons.error_outline_rounded : Icons.check_rounded,
            size: 15,
            color: AppColors.textSecondary,
          ),
          const SizedBox(width: 8),
          Expanded(
            child: VText(
              text,
              style: AppTypography.ui(
                11,
                FontWeight.w400,
                color: AppColors.textSecondary,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _InfoRow extends StatelessWidget {
  const _InfoRow({required this.label, required this.value, this.mono = false});

  final String label;
  final String value;
  final bool mono;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 9),
      decoration: BoxDecoration(
        border: Border(
          bottom: BorderSide(color: AppColors.hairline, width: 0.5),
        ),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: VText(
              label,
              style: AppTypography.ui(
                11.5,
                FontWeight.w400,
                color: AppColors.textMuted,
              ),
            ),
          ),
          const SizedBox(width: 12),
          Flexible(
            child: VText(
              value,
              textAlign: TextAlign.right,
              style: mono
                  ? AppTypography.mono(
                      size: 10.5,
                      color: AppColors.textSecondary,
                    )
                  : AppTypography.ui(
                      11.5,
                      FontWeight.w500,
                      color: AppColors.textSecondary,
                    ),
            ),
          ),
        ],
      ),
    );
  }
}
