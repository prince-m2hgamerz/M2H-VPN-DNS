import 'dart:async';
import 'dart:ui' show AppExitResponse;

import 'package:flutter/foundation.dart'
    show TargetPlatform, defaultTargetPlatform, kIsWeb;
import 'package:flutter/services.dart' show MethodCall;
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/app_lifecycle.dart';
import '../../core/app_update_controller.dart';
import '../../core/desktop_bridge.dart';
import '../../core/directory_controller.dart';
import '../../core/dns_shield_controller.dart';
import '../../core/fastest_controller.dart';
import '../../core/policy_sync_controller.dart';
import '../../core/preferences_controller.dart';
import '../../core/private_vault_controller.dart';
import '../../core/theme_controller.dart';
import '../../core/tunnel_controller.dart';
import '../../l10n/app_locale.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_typography.dart';
import '../../widgets/glass_panel.dart';
import '../../widgets/obsidian_backdrop.dart';
import '../../widgets/update_dialog.dart';
import '../config/customize_screen.dart';
import '../config/settings_screen.dart';
import '../home/home_screen.dart';
import '../../widgets/socials_sheet.dart';
import '../locations/locations_screen.dart';
import '../../l10n/v_text.dart';

class AppShell extends StatefulWidget {
  const AppShell({super.key, this.startupAction});

  final String? startupAction;

  @override
  State<AppShell> createState() => _AppShellState();
}

class _AppShellState extends State<AppShell> with WidgetsBindingObserver {
  int _index = 0;
  String _customizeMode = 'vpn';
  DirectoryController? _directory;
  TunnelController? _tunnel;
  DnsShieldController? _dns;
  PreferencesController? _preferences;
  ThemeController? _theme;
  AppLifecycleManager? _lifecycle;
  int _prewarmSignature = 0;
  String _desktopSignature = '';
  bool _shuttingDown = false;
  TunnelPhase _lastTunnelPhase = TunnelPhase.disconnected;
  String _lastSyncedConnectedLocation = '';
  AppUpdateController? _appUpdate;
  bool _updateDialogOpen = false;
  String _lastPromptedUpdateTag = '';

  static const _destinations = <_Destination>[
    _Destination('Home', Icons.home_outlined, Icons.home_rounded),
    _Destination('Locations', Icons.public_outlined, Icons.public_rounded),
    _Destination('Customize', Icons.tune_outlined, Icons.tune_rounded),
    _Destination('Settings', Icons.settings_outlined, Icons.settings_rounded),
  ];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    DesktopBridge.instance.bind(_onDesktopCall);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _syncPrewarm();
      _syncDesktop();
      _runStartupAction();
    });
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final directory = context.read<DirectoryController>();
    if (!identical(_directory, directory)) {
      _directory?.removeListener(_onDirectoryChanged);
      _directory = directory..addListener(_onDirectoryChanged);
    }
    final tunnel = context.read<TunnelController>();
    if (!identical(_tunnel, tunnel)) {
      _tunnel?.removeListener(_onTunnelChanged);
      _tunnel = tunnel..addListener(_onTunnelChanged);
    }
    final dns = context.read<DnsShieldController>();
    if (!identical(_dns, dns)) {
      _dns?.removeListener(_onDesktopChanged);
      _dns = dns..addListener(_onDesktopChanged);
    }
    final preferences = context.read<PreferencesController>();
    if (!identical(_preferences, preferences)) {
      _preferences?.removeListener(_onDesktopChanged);
      _preferences = preferences..addListener(_onDesktopChanged);
    }
    final theme = context.read<ThemeController>();
    if (!identical(_theme, theme)) {
      _theme?.removeListener(_onDesktopChanged);
      _theme = theme..addListener(_onDesktopChanged);
    }
    final lifecycle = context.read<AppLifecycleManager>();
    if (!identical(_lifecycle, lifecycle)) {
      _lifecycle?.removeListener(_onDesktopChanged);
      _lifecycle = lifecycle..addListener(_onDesktopChanged);
    }
    try {
      final updater = context.read<AppUpdateController>();
      if (!identical(_appUpdate, updater)) {
        _appUpdate?.removeListener(_onUpdateChanged);
        _appUpdate = updater..addListener(_onUpdateChanged);
        WidgetsBinding.instance.addPostFrameCallback((_) => _onUpdateChanged());
      }
    } catch (_) {}
  }

  void _onUpdateChanged() {
    if (!mounted || _updateDialogOpen) return;
    final updater = _appUpdate;
    if (updater == null || !updater.shouldShowPopup) return;
    final tag = updater.availableRelease?.tagName ?? '';
    if (tag.isEmpty || _lastPromptedUpdateTag == tag) return;
    _lastPromptedUpdateTag = tag;
    _updateDialogOpen = true;
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (!mounted) {
        _updateDialogOpen = false;
        return;
      }
      await showUpdateDialog(context);
      _updateDialogOpen = false;
    });
  }

  void _onTunnelChanged() {
    _onDesktopChanged();
    final tunnel = _tunnel;
    if (tunnel == null) {
      return;
    }
    final phase = tunnel.snapshot.phase;
    final phaseChanged = phase != _lastTunnelPhase;
    _lastTunnelPhase = phase;
    if (phase != TunnelPhase.connected) {
      _lastSyncedConnectedLocation = '';
    }
    if (phase != TunnelPhase.error && phase != TunnelPhase.connected) {
      return;
    }
    final directory = _directory;
    if (directory == null) {
      return;
    }
    final location = tunnel.status?.location ?? '';
    final locationChanged =
        phase == TunnelPhase.connected &&
        location.isNotEmpty &&
        location != _lastSyncedConnectedLocation;
    if (locationChanged) {
      _lastSyncedConnectedLocation = location;
      unawaited(directory.syncSelectionWithLocation(location));
    }
    if (phaseChanged || locationChanged) {
      unawaited(
        Future<void>.delayed(
          const Duration(milliseconds: 900),
          directory.refreshQuarantine,
        ),
      );
    }
  }

  void _onDesktopChanged() {
    if (!mounted) {
      return;
    }
    _syncDesktop();
  }

  void _syncDesktop() {
    if (!mounted || !DesktopBridge.isWindows) {
      return;
    }
    final tunnel = context.read<TunnelController>();
    final dns = context.read<DnsShieldController>();
    final preferences = context.read<PreferencesController>();
    final theme = context.read<ThemeController>();
    final location = tunnel.status?.location ?? '';
    final resolver = dns.resolver;
    final status = dns.isConnected
        ? '${AppLocale.tr('DNS Active')} · ${AppLocale.tr(resolver)}'
        : tunnel.isConnected
        ? '${AppLocale.tr('Protected')}${location.isEmpty ? '' : ' · ${AppLocale.tr(location)}'}'
        : tunnel.isBusy || dns.isBusy
        ? AppLocale.tr('Connecting…')
        : AppLocale.tr('Off');
    final signature =
        '$status|${tunnel.isConnected}|${dns.isConnected}|${preferences.value.appLanguage}|${theme.light}|${preferences.value.minimizeToTray}';
    if (signature == _desktopSignature) {
      return;
    }
    _desktopSignature = signature;
    unawaited(
      DesktopBridge.instance.updateTray(
        status: status,
        connected: tunnel.isConnected,
        dnsActive: dns.isConnected,
        connect: AppLocale.tr('Connect Fastest'),
        disconnect: AppLocale.tr('Disconnect'),
        switchMode: dns.isConnected
            ? AppLocale.tr('Switch to VPN')
            : AppLocale.tr('Switch to DNS Shield'),
        open: AppLocale.tr('Open M.2.H VPN & DNS'),
        quit: AppLocale.tr('Quit M.2.H VPN & DNS'),
      ),
    );
    unawaited(
      DesktopBridge.instance.setCloseBehavior(
        minimizeToTray: preferences.value.minimizeToTray,
      ),
    );
    unawaited(DesktopBridge.instance.setTheme(dark: !theme.light));
  }

  Future<dynamic> _onDesktopCall(MethodCall call) async {
    switch (call.method) {
      case 'window.visibility':
        final visible = call.arguments as bool? ?? true;
        final lifecycle = context.read<AppLifecycleManager>();
        lifecycle.setWindowVisible(visible);
        if (visible) {
          await _resumeForeground();
        } else {
          await _suspendBackground();
        }
        return null;
      case 'window.session':
        final locked = call.arguments as bool? ?? false;
        final lifecycle = context.read<AppLifecycleManager>();
        lifecycle.setSessionLocked(locked);
        context.read<DnsShieldController>().setScreenActive(!locked);
        if (locked) {
          await _suspendBackground();
        } else {
          await _resumeForeground();
        }
        return null;
      case 'window.closeRequested':
        await _shutdownNetwork();
        await DesktopBridge.instance.exitApplication();
        return null;
      case 'tray.action':
        await _handleTrayAction(call.arguments as String? ?? '');
        return null;
    }
    return null;
  }

  Future<void> _suspendBackground() async {
    final tunnel = context.read<TunnelController>();
    final dns = context.read<DnsShieldController>();
    final directory = context.read<DirectoryController>();
    final fastest = context.read<FastestController>();
    await tunnel.suspendForBackground();
    await dns.suspendForBackground();
    directory.cancelLatencyRefresh();
    await fastest.suspendForBackground();
  }

  Future<void> _resumeForeground() async {
    final tunnel = context.read<TunnelController>();
    final dns = context.read<DnsShieldController>();
    final directory = context.read<DirectoryController>();
    final fastest = context.read<FastestController>();
    PolicySyncController? policySync;
    try {
      policySync = context.read<PolicySyncController>();
    } catch (_) {}
    AppUpdateController? updater;
    try {
      updater = context.read<AppUpdateController>();
    } catch (_) {}
    await tunnel.resumeFromForeground();
    await dns.resumeFromForeground();
    unawaited(fastest.beginPrewarm(directory.locations));
    if (policySync != null) {
      unawaited(policySync.syncNow());
    }
    if (updater != null) {
      if (updater.phase == UpdatePhase.needsInstallPermission) {
        unawaited(updater.startUpdate());
      } else {
        unawaited(updater.checkNow());
      }
    }
  }

  Future<void> _shutdownNetwork() async {
    if (_shuttingDown) {
      return;
    }
    _shuttingDown = true;
    final tunnel = context.read<TunnelController>();
    final dns = context.read<DnsShieldController>();
    final fastest = context.read<FastestController>();
    try {
      await fastest.cancel();
    } catch (_) {}
    try {
      if (tunnel.isConnected || tunnel.isBusy) {
        await tunnel.disconnect();
      }
    } catch (_) {}
    try {
      if (dns.isConnected || dns.isBusy) {
        await dns.disconnect();
      }
    } catch (_) {}
  }

  void _runStartupAction() {
    final action = widget.startupAction;
    if (action == null || !mounted) {
      return;
    }
    if (action == 'dns') {
      unawaited(context.read<DnsShieldController>().connect());
    } else if (action == 'connect') {
      unawaited(_connectFastest());
    }
  }

  Future<void> _handleTrayAction(String action) async {
    switch (action) {
      case 'open':
        return;
      case 'quit':
        await _shutdownNetwork();
        await DesktopBridge.instance.exitApplication();
        return;
      case 'toggle':
        await _trayToggle();
        return;
      case 'switch':
        await _traySwitch();
        return;
    }
  }

  Future<void> _trayToggle() async {
    final tunnel = context.read<TunnelController>();
    final dns = context.read<DnsShieldController>();
    final fastest = context.read<FastestController>();
    if (tunnel.isBusy || dns.isBusy || fastest.busy || _shuttingDown) {
      return;
    }
    if (tunnel.isConnected) {
      await tunnel.disconnect();
      return;
    }
    if (dns.isConnected) {
      await dns.disconnect();
      return;
    }
    await _connectFastest();
  }

  Future<void> _traySwitch() async {
    final tunnel = context.read<TunnelController>();
    final dns = context.read<DnsShieldController>();
    final fastest = context.read<FastestController>();
    if (tunnel.isBusy || dns.isBusy || fastest.busy || _shuttingDown) {
      return;
    }
    if (tunnel.isConnected) {
      await tunnel.disconnect();
      await dns.connect();
      return;
    }
    if (dns.isConnected) {
      await dns.disconnect();
      await _connectFastest();
      return;
    }
    await dns.connect();
  }

  Future<void> _connectFastest() async {
    final directory = context.read<DirectoryController>();
    final fastest = context.read<FastestController>();
    final tunnel = context.read<TunnelController>();
    final preferences = context.read<PreferencesController>();
    final vault = context.read<PrivateVaultController>();
    if (directory.locations.isEmpty) {
      await _resumeForeground();
      return;
    }
    await fastest.startAndConnect(directory.locations);
    if (tunnel.isConnected || fastest.busy) {
      return;
    }
    final fallback = directory.connectionPool(limit: 12);
    if (fallback.length > 1) {
      await tunnel.connect(
        mode: 'global_location',
        transport: preferences.value.transportMode,
        nodes: fallback,
      );
      if (tunnel.isConnected) {
        await directory.syncSelectionWithLocation(
          tunnel.status?.location ?? '',
        );
        return;
      }
    }
    final mode = preferences.value.tunnelMode;
    final privateServer = vault.byId(preferences.value.selectedPrivateId);
    final node = privateServer?.node ?? directory.selectedNode;
    final pool = directory.connectionPool(
      limit: 12,
      preferred: privateServer != null
          ? [privateServer.node, ...vault.servers.map((server) => server.node)]
          : const [],
    );
    if (mode == 'warp_fast_shield') {
      await tunnel.connect(
        mode: mode,
        transport: preferences.value.transportMode,
        nodes: pool,
      );
      return;
    }
    if (node == null && pool.isEmpty) {
      return;
    }
    await tunnel.connect(
      mode: mode == 'fastest' ? 'global_location' : mode,
      transport: preferences.value.transportMode,
      nodes: pool,
    );
  }

  void _onDirectoryChanged() {
    _syncPrewarm();
  }

  void _syncPrewarm() {
    if (!mounted) {
      return;
    }
    final directory = _directory;
    if (directory == null || directory.locations.isEmpty) {
      return;
    }
    final signature = Object.hash(
      directory.load?.fetchedAt,
      directory.locations.length,
    );
    if (signature == _prewarmSignature) {
      return;
    }
    _prewarmSignature = signature;
    unawaited(
      context.read<FastestController>().beginPrewarm(directory.locations),
    );
  }

  @override
  void dispose() {
    _directory?.removeListener(_onDirectoryChanged);
    _tunnel?.removeListener(_onDesktopChanged);
    _dns?.removeListener(_onDesktopChanged);
    _preferences?.removeListener(_onDesktopChanged);
    _theme?.removeListener(_onDesktopChanged);
    _lifecycle?.removeListener(_onDesktopChanged);
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  Future<AppExitResponse> didRequestAppExit() async {
    if (defaultTargetPlatform != TargetPlatform.android) {
      await _shutdownNetwork();
    }
    return AppExitResponse.exit;
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    final tunnel = context.read<TunnelController>();
    final dns = context.read<DnsShieldController>();
    final directory = context.read<DirectoryController>();
    final fastest = context.read<FastestController>();
    if (state == AppLifecycleState.resumed) {
      tunnel.resumeFromForeground();
      dns.resumeFromForeground();
      unawaited(fastest.beginPrewarm(directory.locations));
      return;
    }
    tunnel.suspendForBackground();
    dns.suspendForBackground();
    directory.cancelLatencyRefresh();
    unawaited(fastest.suspendForBackground());
  }

  void _select(int index) {
    if (_index == index) {
      return;
    }
    setState(() => _index = index);
  }

  void _openCustomize(String mode) {
    setState(() {
      _customizeMode = mode;
      _index = 2;
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: ObsidianBackdrop(
        child: LayoutBuilder(
          builder: (context, constraints) {
            final mobilePlatform =
                !kIsWeb &&
                (defaultTargetPlatform == TargetPlatform.android ||
                    defaultTargetPlatform == TargetPlatform.iOS);
            final useRail = !mobilePlatform && constraints.maxWidth >= 820;
            PolicySyncController? policySync;
            try {
              policySync = context.watch<PolicySyncController>();
            } catch (_) {
              policySync = null;
            }
            final policyBanner = policySync == null
                ? null
                : _PolicyNoticeBanner(policySync: policySync);
            final screens = <Widget>[
              HomeScreen(
                active: _index == 0,
                onOpenLocations: () => _select(1),
                onOpenCustomize: _openCustomize,
                showSocialsButton: !useRail,
              ),
              LocationsScreen(
                active: _index == 1,
                onOpenSettings: () => _select(3),
                onOpenConnect: () => _select(0),
              ),
              CustomizeScreen(
                key: ValueKey<String>(_customizeMode),
                initialMode: _customizeMode,
              ),
              const SettingsScreen(),
            ];
            if (useRail) {
              return SafeArea(
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    _SideRail(index: _index, onSelected: _select),
                    Expanded(
                      child: Column(
                        children: [
                          ?policyBanner,
                          Expanded(
                            child: IndexedStack(
                              index: _index,
                              children: screens,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              );
            }
            final bottomInset = MediaQuery.paddingOf(context).bottom;
            return SafeArea(
              bottom: false,
              child: Column(
                children: [
                  ?policyBanner,
                  Expanded(
                    child: IndexedStack(
                      index: _index,
                      children: [
                        for (var i = 0; i < screens.length; i++)
                          _AnimatedTabPane(
                            active: _index == i,
                            child: screens[i],
                          ),
                      ],
                    ),
                  ),
                  Padding(
                    padding: EdgeInsets.fromLTRB(16, 4, 16, 10 + bottomInset),
                    child: _FloatingDock(
                      index: _index,
                      destinations: _destinations,
                      onSelected: _select,
                    ),
                  ),
                ],
              ),
            );
          },
        ),
      ),
    );
  }
}

class _AnimatedTabPane extends StatelessWidget {
  const _AnimatedTabPane({required this.active, required this.child});

  final bool active;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final disableAnimations =
        MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    final duration = disableAnimations
        ? Duration.zero
        : const Duration(milliseconds: 240);
    return AnimatedOpacity(
      opacity: active ? 1.0 : 0.0,
      duration: duration,
      curve: const Cubic(0.16, 1.0, 0.3, 1.0),
      child: AnimatedScale(
        scale: active ? 1.0 : 0.988,
        duration: duration,
        curve: const Cubic(0.16, 1.0, 0.3, 1.0),
        child: child,
      ),
    );
  }
}

class _Destination {
  const _Destination(this.label, this.icon, this.activeIcon);

  final String label;
  final IconData icon;
  final IconData activeIcon;
}

class _FloatingDock extends StatelessWidget {
  const _FloatingDock({
    required this.index,
    required this.destinations,
    required this.onSelected,
  });

  final int index;
  final List<_Destination> destinations;
  final ValueChanged<int> onSelected;

  @override
  Widget build(BuildContext context) {
    return GlassChrome(
      radius: 999,
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
      child: SizedBox(
        height: 54,
        child: Row(
          children: [
            for (var item = 0; item < destinations.length; item++)
              Expanded(
                child: _DockItem(
                  destination: destinations[item],
                  selected: item == index,
                  onTap: () => onSelected(item),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _DockItem extends StatelessWidget {
  const _DockItem({
    required this.destination,
    required this.selected,
    required this.onTap,
  });

  final _Destination destination;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      selected: selected,
      button: true,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(999),
        splashColor: AppColors.accent.withValues(alpha: 0.22),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            AnimatedContainer(
              duration: const Duration(milliseconds: 240),
              curve: const Cubic(0.16, 1.0, 0.3, 1.0),
              width: 36,
              height: 28,
              decoration: BoxDecoration(
                color: selected ? AppColors.lemon : Colors.transparent,
                borderRadius: BorderRadius.circular(999),
                border: selected
                    ? Border.all(
                        color: AppColors.night.withValues(alpha: 0.16),
                        width: 1,
                      )
                    : null,
              ),
              child: Icon(
                selected ? destination.activeIcon : destination.icon,
                size: 18,
                color: selected ? AppColors.night : AppColors.textMuted,
              ),
            ),
            const SizedBox(height: 3),
            VText(
              destination.label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: AppTypography.ui(
                9,
                selected ? FontWeight.w600 : FontWeight.w500,
                color: selected ? AppColors.ink : AppColors.textMuted,
                letterSpacing: 0.1,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _SideRail extends StatelessWidget {
  const _SideRail({required this.index, required this.onSelected});

  final int index;
  final ValueChanged<int> onSelected;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 218,
      child: GlassPanel(
        radius: 0,
        padding: const EdgeInsetsDirectional.fromSTEB(14, 22, 14, 18),
        border: BorderDirectional(
          end: BorderSide(color: AppColors.hairline, width: 1),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Image.asset(
                  'assets/branding/m2h_shield.png',
                  width: 26,
                  height: 26,
                  fit: BoxFit.contain,
                  filterQuality: FilterQuality.high,
                ),
                const SizedBox(width: 10),
                VText(
                  'M.2.H',
                  style: AppTypography.display(
                    19,
                    FontWeight.w800,
                    letterSpacing: -0.6,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 26),
            for (
              var item = 0;
              item < _AppShellState._destinations.length;
              item++
            ) ...[
              _RailItem(
                destination: _AppShellState._destinations[item],
                selected: item == index,
                onTap: () => onSelected(item),
              ),
              const SizedBox(height: 4),
            ],
            const Spacer(),
            _RailFollow(onTap: () => showSocialsSheet(context)),
          ],
        ),
      ),
    );
  }
}

class _RailFollow extends StatelessWidget {
  const _RailFollow({required this.onTap});

  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: Colors.transparent,
      child: InkWell(
        key: const Key('railFollowButton'),
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        splashColor: AppColors.activeFill.withValues(alpha: 0.10),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 9),
          child: Row(
            children: [
              Icon(
                Icons.alternate_email_rounded,
                size: 15,
                color: AppColors.textMuted,
              ),
              const SizedBox(width: 10),
              Expanded(
                child: VText(
                  AppLocale.tr('Follow'),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppTypography.ui(
                    11.5,
                    FontWeight.w500,
                    color: AppColors.textMuted,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _RailItem extends StatelessWidget {
  const _RailItem({
    required this.destination,
    required this.selected,
    required this.onTap,
  });

  final _Destination destination;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      selected: selected,
      button: true,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(10),
          splashColor: AppColors.ink.withValues(alpha: 0.05),
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 180),
            height: 42,
            padding: const EdgeInsets.symmetric(horizontal: 10),
            decoration: BoxDecoration(
              color: selected ? AppColors.lemon : Colors.transparent,
              borderRadius: BorderRadius.circular(999),
              border: Border.all(
                color: selected
                    ? AppColors.night.withValues(alpha: 0.16)
                    : Colors.transparent,
              ),
            ),
            child: Row(
              children: [
                Icon(
                  selected ? destination.activeIcon : destination.icon,
                  size: 17,
                  color: selected ? AppColors.night : AppColors.textSecondary,
                ),
                const SizedBox(width: 10),
                VText(
                  destination.label,
                  style: AppTypography.ui(
                    13,
                    selected ? FontWeight.w600 : FontWeight.w500,
                    color: selected ? AppColors.night : AppColors.textSecondary,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _PolicyNoticeBanner extends StatelessWidget {
  const _PolicyNoticeBanner({required this.policySync});

  final PolicySyncController policySync;

  @override
  Widget build(BuildContext context) {
    final showRevoked = policySync.deviceRevoked;
    final showAlert = (policySync.policyAlert ?? '').isNotEmpty;
    final showMaintenance = policySync.maintenanceEnabled;
    final showUpdate = policySync.updateRecommended;
    if (!showRevoked && !showAlert && !showMaintenance && !showUpdate) {
      return const SizedBox.shrink();
    }

    final Color tone = showRevoked || showAlert
        ? AppColors.alert
        : showMaintenance
        ? AppColors.caution
        : AppColors.accent;
    final IconData icon = showRevoked
        ? Icons.gpp_bad_outlined
        : showAlert
        ? Icons.dns_outlined
        : showMaintenance
        ? Icons.engineering_outlined
        : Icons.system_update_outlined;
    final String title = showRevoked
        ? 'Device access revoked by administrator'
        : showAlert
        ? policySync.policyAlert!
        : showMaintenance
        ? (policySync.maintenanceMessage.trim().isNotEmpty
              ? policySync.maintenanceMessage.trim()
              : 'Scheduled infrastructure maintenance is active')
        : 'Update recommended (min v${policySync.minSupportedVersion})';

    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        decoration: BoxDecoration(
          color: tone.withValues(alpha: 0.14),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: tone.withValues(alpha: 0.36)),
        ),
        child: Row(
          children: [
            Icon(icon, size: 16, color: tone),
            const SizedBox(width: 8),
            Expanded(
              child: VText(
                title,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: AppTypography.ui(
                  11.5,
                  FontWeight.w600,
                  color: AppColors.ink,
                ),
              ),
            ),
            if (showAlert && !showRevoked)
              IconButton(
                onPressed: policySync.clearPolicyAlert,
                icon: const Icon(Icons.close_rounded, size: 16),
                color: AppColors.textSecondary,
                visualDensity: VisualDensity.compact,
                padding: EdgeInsets.zero,
                constraints: const BoxConstraints(minWidth: 26, minHeight: 26),
              ),
          ],
        ),
      ),
    );
  }
}
