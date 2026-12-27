import 'dart:math' as math;

import 'package:flutter/foundation.dart'
    show TargetPlatform, defaultTargetPlatform, kIsWeb;
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/app_lifecycle.dart';
import '../../core/directory_controller.dart';
import '../../core/dns_shield_controller.dart';
import '../../core/fastest_controller.dart';
import '../../core/firewall_controller.dart';
import '../../core/format.dart';
import '../../core/preferences_controller.dart';
import '../../core/private_vault_controller.dart';
import '../../core/tunnel_controller.dart';
import '../../core/windows_controller.dart';
import '../../l10n/app_locale.dart';
import '../../l10n/v_text.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_typography.dart';
import '../../widgets/connect_hub.dart';
import '../../widgets/country_flag_badge.dart';
import '../../widgets/engine_switch.dart';
import '../../widgets/gaming_optical_field.dart';
import '../../widgets/glass_button.dart';
import '../../widgets/interactive_doodle_layer.dart';
import '../../widgets/monochrome_light_field.dart';
import '../../widgets/obsidian_backdrop.dart';
import '../../widgets/power_orb.dart';
import '../../widgets/website_motion.dart';
import '../config/diagnostics_screen.dart';
import '../connect/dns_query_feed_screen.dart';
import '../connect/dns_racer_sheet.dart';
import '../firewall/app_firewall_screen.dart';

String _friendlyTunnelError(TunnelSnapshot snapshot) {
  final raw = snapshot.message?.trim() ?? '';
  if (raw.isEmpty) {
    return 'Tap to retry';
  }
  final lower = raw.toLowerCase();
  if (lower.contains('administrator') ||
      lower.contains('elevation') ||
      lower.contains('elevated') ||
      lower.contains('wintun') ||
      lower.contains('access is denied') ||
      lower.contains('tun mode')) {
    return 'Administrator access needed for TUN mode';
  }
  if (lower.contains('vpn permission') ||
      lower.contains('permission_denied') ||
      lower.contains('permission denied')) {
    return 'VPN permission is required to connect.';
  }
  if (lower.contains('choose a verified location') ||
      lower.contains('no verified') ||
      lower.contains('no server')) {
    return 'Choose a verified location before connecting.';
  }
  if (lower.contains('busy') ||
      lower.contains('capacity') ||
      lower.contains('overload') ||
      lower.contains('timeout') ||
      lower.contains('timed out') ||
      lower.contains('refused') ||
      lower.contains('reset') ||
      lower.contains('quarantined') ||
      lower.contains('unavailable')) {
    return 'Server busy · Tap Fastest or try another location';
  }
  return 'Unable to connect · Check your internet or try another server';
}

class HomeScreen extends StatefulWidget {
  const HomeScreen({
    super.key,
    required this.active,
    required this.onOpenLocations,
    required this.onOpenCustomize,
    this.showSocialsButton = true,
  });

  final bool active;
  final VoidCallback onOpenLocations;
  final ValueChanged<String> onOpenCustomize;
  final bool showSocialsButton;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> with WidgetsBindingObserver {
  final GlobalKey _stageKey = GlobalKey(debugLabel: 'gamingStage');
  final GlobalKey _orbKey = GlobalKey(debugLabel: 'gamingOrb');
  final ValueNotifier<GamingAnchor?> _gamingAnchor =
      ValueNotifier<GamingAnchor?>(null);
  final ScrollController _scroll = ScrollController();
  final ValueNotifier<double> _scrollOffset = ValueNotifier<double>(0.0);

  bool _dnsSelected = false;
  bool _initialized = false;
  bool _resumed = true;
  bool _popoutTriggered = false;
  DnsShieldController? _dnsController;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _scroll.addListener(_onScroll);
  }

  void _onScroll() {
    if (!_scroll.hasClients) {
      return;
    }
    final offset = _scroll.offset;
    _scrollOffset.value = offset;
    if (!_popoutTriggered && offset > 240) {
      setState(() => _popoutTriggered = true);
    }
    _scheduleAnchorSync();
  }

  void _scheduleAnchorSync() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) {
        return;
      }
      final orbBox = _orbKey.currentContext?.findRenderObject() as RenderBox?;
      final stageBox =
          _stageKey.currentContext?.findRenderObject() as RenderBox?;
      if (orbBox == null ||
          stageBox == null ||
          !orbBox.hasSize ||
          !stageBox.hasSize) {
        return;
      }
      final centerGlobal = orbBox.localToGlobal(
        orbBox.size.center(Offset.zero),
      );
      final centerLocal = stageBox.globalToLocal(centerGlobal);
      final radius = orbBox.size.shortestSide / 2;
      final previous = _gamingAnchor.value;
      if (previous == null ||
          (previous.center - centerLocal).distance > 0.25 ||
          (previous.radius - radius).abs() > 0.25) {
        _gamingAnchor.value = GamingAnchor(center: centerLocal, radius: radius);
      }
    });
  }

  String _gamingLinkLabel(DnsShieldController dns) {
    if (dns.gamingWifiOptimized) {
      return AppLocale.tr('Wi-Fi ON');
    }
    if (dns.gamingEthernetDirect) {
      return AppLocale.tr('Ethernet · Direct');
    }
    return AppLocale.tr('Idle');
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_initialized) {
      return;
    }
    _initialized = true;
    final dns = context.read<DnsShieldController>();
    _dnsController = dns;
    dns.addListener(_onDnsState);
    _dnsSelected = dns.isConnected || dns.isBusy || dns.isPaused;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) {
        _syncTelemetry();
      }
    });
  }

  @override
  void didUpdateWidget(covariant HomeScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.active != widget.active && widget.active) {
      final dns = context.read<DnsShieldController>();
      final tunnel = context.read<TunnelController>();
      if (dns.isConnected || dns.isBusy || dns.isPaused) {
        _dnsSelected = true;
      } else if (tunnel.isConnected || tunnel.isBusy) {
        _dnsSelected = false;
      }
    }
    if (oldWidget.active != widget.active) {
      _syncTelemetry();
    }
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _resumed = state == AppLifecycleState.resumed;
    _syncTelemetry();
  }

  bool _dnsViewActive(TunnelController tunnel, DnsShieldController dns) {
    return dns.isConnected ||
        dns.isBusy ||
        dns.isPaused ||
        (!tunnel.isConnected && !tunnel.isBusy && _dnsSelected);
  }

  void _onDnsState() {
    if (!mounted) {
      return;
    }
    final dns = _dnsController;
    if (dns == null) {
      return;
    }
    if (dns.isConnected || dns.isBusy || dns.isPaused) {
      if (!_dnsSelected) {
        setState(() => _dnsSelected = true);
      }
      _syncTelemetry();
    }
  }

  void _syncTelemetry() {
    if (!mounted) {
      return;
    }
    final tunnel = context.read<TunnelController>();
    final dns = context.read<DnsShieldController>();
    final dnsView = _dnsViewActive(tunnel, dns);
    tunnel.setTelemetryActive(widget.active && _resumed && !dnsView);
    if (widget.active && _resumed && dnsView) {
      dns.acquireTelemetry(this);
    } else {
      dns.releaseTelemetry(this);
    }
  }

  @override
  void dispose() {
    _scroll.removeListener(_onScroll);
    _scroll.dispose();
    _scrollOffset.dispose();
    _gamingAnchor.dispose();
    WidgetsBinding.instance.removeObserver(this);
    _dnsController?.removeListener(_onDnsState);
    _dnsController?.releaseTelemetry(this);
    super.dispose();
  }

  Future<void> _toggle() async {
    final tunnel = context.read<TunnelController>();
    final dns = context.read<DnsShieldController>();
    final preferences = context.read<PreferencesController>();
    final directory = context.read<DirectoryController>();
    final vault = context.read<PrivateVaultController>();
    final fastest = context.read<FastestController>();
    if (fastest.racing) {
      await fastest.cancel();
      return;
    }
    if (fastest.connecting) {
      await fastest.cancel();
      await tunnel.disconnect();
      return;
    }
    if (_dnsViewActive(tunnel, dns)) {
      if (dns.isConnected || dns.isPaused) {
        await dns.disconnect();
      } else if (!dns.isBusy) {
        if (tunnel.isConnected || tunnel.isBusy) {
          await tunnel.disconnect();
        }
        await dns.connect();
      }
      return;
    }
    if (tunnel.isConnected || tunnel.isBusy) {
      await tunnel.disconnect();
      return;
    }
    final mode = preferences.value.tunnelMode;
    final privateServer = vault.byId(preferences.value.selectedPrivateId);
    if (mode == 'fastest') {
      await fastest.startAndConnect(directory.locations);
      return;
    }
    final node = privateServer?.node ?? directory.selectedNode;
    if (mode != 'warp_fast_shield' && node == null) {
      widget.onOpenLocations();
      return;
    }
    if (dns.isConnected || dns.isPaused) {
      await dns.disconnect();
    }
    await tunnel.connect(
      mode: mode,
      transport: preferences.value.transportMode,
      nodes: directory.connectionPool(
        limit: 12,
        preferred: privateServer != null
            ? [
                privateServer.node,
                ...vault.servers.map((server) => server.node),
              ]
            : const [],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final tunnel = context.watch<TunnelController>();
    final dns = context.watch<DnsShieldController>();
    final preferences = context.watch<PreferencesController>();
    final directory = context.watch<DirectoryController>();
    final vault = context.watch<PrivateVaultController>();
    final lifecycle = context.watch<AppLifecycleManager>();
    final fastest = context.watch<FastestController>();
    final windows = context.watch<WindowsController>();
    final firewall = context.watch<FirewallController>();
    final windowsHost =
        !kIsWeb && defaultTargetPlatform == TargetPlatform.windows;
    final needsAdmin =
        windowsHost &&
        (tunnel.snapshot.errorCode == 'elevation_required' ||
            dns.requiresElevation);

    final vpnConnected = tunnel.isConnected;
    final dnsConnected = dns.isConnected;
    final vpnBusy = tunnel.isBusy;
    final dnsBusy = dns.isBusy;
    final paused = dns.isPaused;
    final anyConnected = vpnConnected || dnsConnected;
    final anyBusy = vpnBusy || dnsBusy || fastest.busy;
    final dnsActiveView = _dnsViewActive(tunnel, dns);
    final mode = preferences.value.tunnelMode;
    final fastestMode = mode == 'fastest';
    final status = dnsConnected
        ? 'DNS Active'
        : fastest.racing
        ? 'Finding fastest'
        : vpnConnected
        ? 'Protected'
        : paused
        ? 'Paused'
        : anyBusy
        ? 'Connecting'
        : tunnel.snapshot.phase == TunnelPhase.error || dns.errorCode.isNotEmpty
        ? 'Attention'
        : 'Off';
    final lightState = anyConnected || (dnsActiveView && dns.gamingEnabled)
        ? LightFieldState.on
        : anyBusy
        ? LightFieldState.connecting
        : LightFieldState.off;

    final privateServer = vault.byId(preferences.value.selectedPrivateId);
    final node = privateServer?.node ?? directory.selectedNode;
    final bucket = node == null ? null : directory.bucketFor(node.id);
    final humanLocation = bucket == null
        ? _cleanLocation(node?.displayName ?? '')
        : '${bucket.countryName} · ${bucket.city}';
    final selectedLocation = fastestMode
        ? (fastest.winner == null
              ? 'Fastest'
              : '${fastest.winner!.countryName} · ${fastest.winner!.city}')
        : mode == 'warp_fast_shield' && privateServer == null
        ? 'Fast Shield'
        : privateServer?.label ??
              (humanLocation.isEmpty ? 'Choose a location' : humanLocation);
    final statusLocation = _cleanLocation(tunnel.status?.location ?? '');
    final stealthActive = vpnConnected && (tunnel.status?.stealth ?? false);
    final stealthLabel = stealthActive
        ? 'Stealth · ${_stealthProtocol(tunnel.status?.protocol ?? '')}'
        : '';
    final liveNote = vpnConnected ? (tunnel.status?.message ?? '').trim() : '';
    final rerouteNote = liveNote.startsWith('Re-') ? liveNote : '';
    final warpSpeedLabel = fastest.warpFirst && fastest.lastTunnelMbps != null
        ? ' · ${fastest.lastTunnelMbps!.toStringAsFixed(0)} Mbps'
        : '';
    final headline = dnsConnected
        ? 'DNS Active'
        : fastest.racing
        ? 'Finding fastest'
        : fastest.connecting
        ? 'Connecting'
        : vpnConnected
        ? 'Protected'
        : paused
        ? 'Paused'
        : anyBusy
        ? (dnsActiveView ? 'Connecting DNS' : 'Connecting')
        : tunnel.snapshot.phase == TunnelPhase.error || fastest.error != null
        ? 'Needs attention'
        : 'Off';
    final subline = dnsConnected
        ? '${dns.resolver} · ${dns.transport.isEmpty ? 'Encrypted' : dns.transport}'
        : fastest.racing || fastest.connecting
        ? fastest.progressLabel
        : vpnConnected
        ? (rerouteNote.isNotEmpty
              ? '$rerouteNote${stealthActive ? ' · $stealthLabel' : ''}'
              : mode == 'warp_fast_shield'
              ? 'Fast Shield · Cloudflare WARP'
              : mode == 'double_hop'
              ? 'Double-Hop · ${statusLocation.isEmpty ? selectedLocation : statusLocation}'
              : (stealthActive ? '$stealthLabel · ' : '') +
                    (statusLocation.isEmpty
                        ? selectedLocation
                        : statusLocation) +
                    (fastestMode ? warpSpeedLabel : ''))
        : dnsActiveView
        ? 'Encrypted DNS · ${dns.resolver}'
        : tunnel.snapshot.phase == TunnelPhase.error
        ? _friendlyTunnelError(tunnel.snapshot)
        : fastestMode
        ? (fastest.error ?? fastest.winnerLabel)
        : mode == 'warp_fast_shield'
        ? 'Fast Shield · automatic'
        : selectedLocation;

    _scheduleAnchorSync();
    final manifest = directory.manifest;
    final motionEnabled = preferences.value.backgroundMotion;

    return KeyedSubtree(
      key: _stageKey,
      child: LayoutBuilder(
        builder: (context, box) {
          final media = MediaQuery.of(context);
          final compact =
              media.size.height < 700 || media.textScaler.scale(1) > 1.2;
          final heroHeight = math.max(
            box.maxHeight,
            compact ? 560.0 : box.maxHeight,
          );

          return ValueListenableBuilder<double>(
            valueListenable: _scrollOffset,
            builder: (context, offset, child) {
              final nightStart = heroHeight * 0.35;
              final nightEnd = heroHeight * 0.92;
              final rawNight =
                  ((offset - nightStart) / math.max(1.0, nightEnd - nightStart))
                      .clamp(0.0, 1.0);
              final nightProgress = rawNight * rawNight * (3 - 2 * rawNight);
              final railVisible = offset > heroHeight * 0.55;
              final railProgress = ((offset - heroHeight * 0.55) / 360.0).clamp(
                0.0,
                1.0,
              );
              final railLabel = railProgress > 0.68
                  ? 'Sealed'
                  : railProgress > 0.32
                  ? 'Verify'
                  : 'Daylight';

              return Stack(
                children: [
                  Positioned.fill(
                    child: ObsidianBackdrop(
                      nightProgress: motionEnabled ? nightProgress : 0.0,
                      child: const SizedBox.expand(),
                    ),
                  ),
                  MonochromeLightField(
                    state: lightState,
                    active: widget.active,
                    motion: motionEnabled,
                    gaming: dns.gamingEnabled,
                    anchor: _gamingAnchor,
                    child: child!,
                  ),
                  Positioned(
                    right: 8,
                    top: math.max(80, box.maxHeight * 0.38),
                    child: ScrollTickRail(
                      progress: railProgress,
                      visible: railVisible && motionEnabled,
                      label: railLabel,
                    ),
                  ),
                ],
              );
            },
            child: SingleChildScrollView(
              controller: _scroll,
              physics: const ClampingScrollPhysics(),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  SizedBox(
                    height: heroHeight,
                    child: InteractiveDoodleLayer(
                      active: widget.active,
                      motion: motionEnabled,
                      compact: true,
                      child: SafeArea(
                        bottom: false,
                        child: Padding(
                          padding: const EdgeInsetsDirectional.fromSTEB(
                            20,
                            12,
                            20,
                            0,
                          ),
                          child: Column(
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
                                const SizedBox(width: 9),
                                VText(
                                  'M.2.H',
                                  style: AppTypography.display(
                                    18.5,
                                    FontWeight.w800,
                                    letterSpacing: -0.65,
                                  ),
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: Align(
                                    alignment: AlignmentDirectional.centerEnd,
                                    child: FittedBox(
                                      fit: BoxFit.scaleDown,
                                      alignment: AlignmentDirectional.centerEnd,
                                      child: Row(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          if (widget.showSocialsButton) ...[
                                            const ConnectHubButton(),
                                            const SizedBox(width: 8),
                                          ],
                                          if (tunnel.snapshot.phase ==
                                              TunnelPhase.error) ...[
                                            GlassButton(
                                              label: 'Diagnose',
                                              onPressed: () {
                                                Navigator.of(context).push(
                                                  MaterialPageRoute<void>(
                                                    builder: (_) =>
                                                        const DiagnosticsScreen(
                                                          autoRun: true,
                                                        ),
                                                  ),
                                                );
                                              },
                                            ),
                                            const SizedBox(width: 8),
                                          ],
                                          _StatusPill(
                                            label: status,
                                            connected: anyConnected,
                                            busy: anyBusy,
                                            warning:
                                                !anyBusy &&
                                                !anyConnected &&
                                                (tunnel.snapshot.phase ==
                                                        TunnelPhase.error ||
                                                    dns.errorCode.isNotEmpty),
                                            backgrounded: !lifecycle.foreground,
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 10),
                            EngineSwitch(
                              dnsSelected: dnsActiveView,
                              onChanged: (value) {
                                if (anyConnected ||
                                    anyBusy ||
                                    value == dnsActiveView) {
                                  return;
                                }
                                setState(() => _dnsSelected = value);
                                _syncTelemetry();
                              },
                            ),
                            Expanded(
                              child: LayoutBuilder(
                                builder: (context, innerBox) {
                                  final maxTextWidth = (innerBox.maxWidth - 16)
                                      .clamp(220.0, 520.0);
                                  return Center(
                                    child: FittedBox(
                                      fit: BoxFit.scaleDown,
                                      child: SizedBox(
                                        width: innerBox.maxWidth,
                                        child: Column(
                                          mainAxisSize: MainAxisSize.min,
                                          children: [
                                            VText(
                                              headline,
                                              textAlign: TextAlign.center,
                                              style: AppTypography.display(
                                                34,
                                                FontWeight.w500,
                                                height: 1.04,
                                                letterSpacing: -1.2,
                                              ),
                                            ),
                                            const SizedBox(height: 7),
                                            ConstrainedBox(
                                              constraints: BoxConstraints(
                                                maxWidth: maxTextWidth,
                                              ),
                                              child: VText(
                                                subline,
                                                maxLines: 2,
                                                overflow: TextOverflow.ellipsis,
                                                textAlign: TextAlign.center,
                                                style: AppTypography.ui(
                                                  12.5,
                                                  FontWeight.w400,
                                                  color:
                                                      AppColors.textSecondary,
                                                ),
                                              ),
                                            ),
                                            if (needsAdmin) ...[
                                              const SizedBox(height: 10),
                                              GlassButton(
                                                label: AppLocale.tr(
                                                  'Enable administrator mode',
                                                ),
                                                icon: Icons
                                                    .admin_panel_settings_outlined,
                                                onPressed: () =>
                                                    windows.relaunchElevated(
                                                      start:
                                                          dns.requiresElevation
                                                          ? 'dns'
                                                          : 'connect',
                                                    ),
                                              ),
                                              const SizedBox(height: 8),
                                              ConstrainedBox(
                                                constraints: BoxConstraints(
                                                  maxWidth: maxTextWidth,
                                                ),
                                                child: VText(
                                                  AppLocale.tr(
                                                    'Administrator access is required to route Windows DNS or create the Wintun TUN adapter.',
                                                  ),
                                                  textAlign: TextAlign.center,
                                                  style: AppTypography.ui(
                                                    10,
                                                    FontWeight.w400,
                                                    color: AppColors.textMuted,
                                                  ),
                                                ),
                                              ),
                                            ],
                                            const SizedBox(height: 22),
                                            KeyedSubtree(
                                              key: _orbKey,
                                              child: PowerOrb(
                                                key: const Key(
                                                  'powerOrbAnchor',
                                                ),
                                                state: _orbState(
                                                  dnsActiveView,
                                                  tunnel,
                                                  dns,
                                                  fastest,
                                                ),
                                                stateLabel: _orbLabel(
                                                  dnsActiveView,
                                                  tunnel,
                                                  dns,
                                                  fastest,
                                                ),
                                                interactive: true,
                                                onTap: _toggle,
                                              ),
                                            ),
                                            const SizedBox(height: 13),
                                            VText(
                                              fastest.racing ||
                                                      fastest.connecting ||
                                                      vpnBusy
                                                  ? 'Tap to cancel'
                                                  : dnsActiveView
                                                  ? (dnsConnected
                                                        ? 'Tap to stop DNS'
                                                        : 'Tap to activate DNS Shield')
                                                  : (vpnConnected
                                                        ? 'Tap to disconnect'
                                                        : 'Tap to protect this device'),
                                              style: AppTypography.ui(
                                                11,
                                                FontWeight.w500,
                                                color: AppColors.textMuted,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                  );
                                },
                              ),
                            ),
                            _DestinationBar(
                              icon: dnsActiveView
                                  ? Icons.dns_outlined
                                  : fastestMode
                                  ? Icons.bolt_rounded
                                  : mode == 'double_hop'
                                  ? Icons.route_outlined
                                  : mode == 'warp_fast_shield'
                                  ? Icons.bolt_outlined
                                  : Icons.public_rounded,
                              countryCode:
                                  !dnsActiveView && mode != 'warp_fast_shield'
                                  ? (fastestMode
                                        ? fastest.winner?.countryCode
                                        : bucket?.countryCode)
                                  : null,
                              fastestSelected: fastestMode,
                              onFastest: dnsActiveView
                                  ? null
                                  : () async {
                                      if (fastest.busy || vpnBusy || dnsBusy) {
                                        return;
                                      }
                                      await fastest.startAndConnect(
                                        directory.locations,
                                      );
                                    },
                              title: dnsActiveView
                                  ? dns.resolver
                                  : fastestMode
                                  ? 'Fastest'
                                  : selectedLocation,
                              subtitle: dnsActiveView
                                  ? (dns.transport.isEmpty
                                        ? 'Encrypted DNS'
                                        : '${dns.transport} · Encrypted DNS')
                                  : fastestMode
                                  ? fastest.progressLabel
                                  : mode == 'warp_fast_shield'
                                  ? 'Cloudflare WARP · automatic'
                                  : _modeName(mode),
                              trailingLabel: dnsActiveView
                                  ? 'DNS Options'
                                  : 'VPN Options',
                              onTap: dnsActiveView
                                  ? () => widget.onOpenCustomize('dns')
                                  : widget.onOpenLocations,
                              onOptions: () => widget.onOpenCustomize(
                                dnsActiveView ? 'dns' : 'vpn',
                              ),
                            ),
                            const SizedBox(height: 10),
                            _TelemetryBar(
                              values: dnsActiveView
                                  ? [
                                      (
                                        'BLOCKED',
                                        formatInteger(dns.blocked),
                                      ),
                                      ('SPEED', dns.avgCachedLabel),
                                      (
                                        'PROTOCOL',
                                        dns.transport.isEmpty
                                            ? '—'
                                            : dns.transport,
                                      ),
                                    ]
                                  : [
                                      (
                                        'LOCATION',
                                        vpnConnected
                                            ? '${tunnel.status?.exitCountry ?? '—'} ${tunnel.status?.exitCity ?? ''}'
                                            : '—',
                                      ),
                                      (
                                        'DOWN',
                                        vpnConnected
                                            ? formatRate(tunnel.metrics?.downBps)
                                            : '—',
                                      ),
                                      (
                                        'UP',
                                        vpnConnected
                                            ? formatRate(tunnel.metrics?.upBps)
                                            : '—',
                                      ),
                                    ],
                            ),
                            const SizedBox(height: 10),
                            if (dns.gamingEnabled) ...[
                              _TelemetryBar(
                                values: [
                                  ('LINK', _gamingLinkLabel(dns)),
                                  (
                                    'RESOLVER',
                                    dns.gamingResolver.isEmpty
                                        ? '—'
                                        : dns.gamingResolver,
                                  ),
                                  (
                                    'JITTER',
                                    dns.gamingJitterMs > 0
                                        ? '${dns.gamingJitterMs.toStringAsFixed(1)} ms'
                                        : '—',
                                  ),
                                ],
                              ),
                              const SizedBox(height: 8),
                              _TelemetryBar(
                                values: [
                                  ('WARMED', '${dns.gamingPrewarmed}'),
                                  (
                                    'LOOKUP',
                                    dns.gamingCacheHitUs > 0
                                        ? '${(dns.gamingCacheHitUs / 1000).toStringAsFixed(2)} ms'
                                        : '—',
                                  ),
                                  (
                                    'ROUTING',
                                    dns.ecsRoutingEnabled ? 'ECS' : 'Standard',
                                  ),
                                ],
                              ),
                              const SizedBox(height: 10),
                            ],
                            if (!dnsActiveView) ...[
                              Row(
                                children: [
                                  Expanded(
                                    child: _QuickAction(
                                      label: 'Gaming',
                                      icon: Icons.sports_esports_outlined,
                                      highlighted: true,
                                      value: dns.gamingEnabled ? 'On' : null,
                                      onTap: () async {
                                        if (tunnel.isConnected ||
                                            tunnel.isBusy) {
                                          await tunnel.disconnect();
                                        }
                                        await dns.connectAndEnableGaming();
                                      },
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: _QuickAction(
                                      label: 'Firewall',
                                      icon: Icons.shield_outlined,
                                      highlighted: true,
                                      value: firewall.restrictedCount == 0
                                          ? null
                                          : '${firewall.restrictedCount}',
                                      onTap: () => Navigator.of(context).push(
                                        MaterialPageRoute<void>(
                                          builder: (_) =>
                                              const AppFirewallScreen(),
                                        ),
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ],
                            if (dnsActiveView)
                              Row(
                                children: [
                                  Expanded(
                                    child: _QuickAction(
                                      label: 'Gaming',
                                      icon: Icons.sports_esports_outlined,
                                      highlighted: true,
                                      value: dns.gamingEnabled ? 'On' : null,
                                      onTap: dns.toggleGaming,
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: _QuickAction(
                                      label: 'Speed Test',
                                      icon: Icons.speed_rounded,
                                      onTap: () => showDnsRacerSheet(context),
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: _QuickAction(
                                      label: 'Activity',
                                      icon: Icons.receipt_long_outlined,
                                      onTap: () => Navigator.of(context).push(
                                        MaterialPageRoute<void>(
                                          builder: (_) =>
                                              const DnsQueryFeedScreen(),
                                        ),
                                      ),
                                    ),
                                  ),
                                ],
                              )
                            else if (mode == 'double_hop')
                              Row(
                                children: [
                                  const Icon(Icons.route_outlined, size: 14),
                                  const SizedBox(width: 7),
                                  VText(
                                    'Double-Hop enabled · WARP + selected country',
                                    style: AppTypography.ui(
                                      10.5,
                                      FontWeight.w400,
                                      color: AppColors.textMuted,
                                    ),
                                  ),
                                ],
                              ),
                            const SizedBox(height: 8),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
                  _WebsiteTrustStrip(motionEnabled: motionEnabled),
                  _WebsiteNightPipeline(
                    directory: directory,
                    manifestNodes: manifest?.totalNodes ?? 0,
                    manifestKeyId: manifest?.keyId ?? '—',
                    popoutVisible: _popoutTriggered,
                    motionEnabled: motionEnabled,
                    onBrowseLocations: widget.onOpenLocations,
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  PowerOrbState _orbState(
    bool dnsView,
    TunnelController tunnel,
    DnsShieldController dns,
    FastestController fastest,
  ) {
    if (dnsView) {
      if (dns.isPaused) {
        return PowerOrbState.paused;
      }
      if (dns.isConnected) {
        return PowerOrbState.connected;
      }
      if (dns.isBusy) {
        return PowerOrbState.connecting;
      }
      return dns.errorCode.isNotEmpty
          ? PowerOrbState.error
          : PowerOrbState.idle;
    }
    if (fastest.busy && !tunnel.isConnected) {
      return PowerOrbState.connecting;
    }
    return switch (tunnel.snapshot.phase) {
      TunnelPhase.connected => PowerOrbState.connected,
      TunnelPhase.error => PowerOrbState.error,
      TunnelPhase.disconnected => PowerOrbState.idle,
      _ => PowerOrbState.connecting,
    };
  }

  String _orbLabel(
    bool dnsView,
    TunnelController tunnel,
    DnsShieldController dns,
    FastestController fastest,
  ) {
    if (dnsView) {
      if (dns.isPaused) {
        return 'Paused';
      }
      if (dns.isConnected) {
        return 'DNS Active';
      }
      if (dns.isBusy) {
        return 'Connecting';
      }
      return 'Off';
    }
    if (fastest.busy && !tunnel.isConnected) {
      return fastest.racing ? 'Finding' : 'Connecting';
    }
    return switch (tunnel.snapshot.phase) {
      TunnelPhase.connected => 'Protected',
      TunnelPhase.error => 'Retry',
      TunnelPhase.disconnected => 'Off',
      _ => 'Connecting',
    };
  }

  String _stealthProtocol(String protocol) => switch (protocol.toUpperCase()) {
    'VLESS-REALITY' || 'VLESS REALITY' => 'VLESS Reality',
    'HYSTERIA2' || 'HYSTERIA 2' => 'Hysteria2',
    'TUIC' => 'TUIC',
    'TROJAN' => 'Trojan',
    'SHADOWSOCKS' => 'Shadowsocks',
    'MULTI' => 'Fastest',
    _ => protocol.isEmpty ? 'DPI Bypass' : protocol,
  };

  String _modeName(String mode) => switch (mode) {
    'warp_fast_shield' => 'Fast Shield · automatic',
    'double_hop' => 'Double-Hop · extra privacy',
    _ => 'Selected location',
  };

  String _cleanLocation(String value) {
    const suffixes = [
      'Shadowsocks',
      'VLESS Reality',
      'VLESS REALITY',
      'WireGuard',
      'Hysteria 2',
      'Trojan',
      'OpenVPN',
      'MASQUE',
      'TUIC',
    ];
    var cleaned = value.trim();
    for (final suffix in suffixes) {
      final tail = '· $suffix';
      if (cleaned.endsWith(tail)) {
        cleaned = cleaned.substring(0, cleaned.length - tail.length).trim();
      }
    }
    return cleaned;
  }
}

class _WebsiteTrustStrip extends StatelessWidget {
  const _WebsiteTrustStrip({required this.motionEnabled});

  final bool motionEnabled;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 22, 20, 18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const WebsiteEyebrow('Trust facts'),
          const SizedBox(height: 14),
          Row(
            children: [
              Expanded(
                child: WebsiteReveal(
                  enabled: motionEnabled,
                  delayMs: 40,
                  child: const _StatTile(
                    label: 'Accounts required',
                    value: 'Zero',
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: WebsiteReveal(
                  enabled: motionEnabled,
                  delayMs: 90,
                  child: const _StatTile(
                    label: 'Trackers & ads',
                    value: 'None',
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: WebsiteReveal(
                  enabled: motionEnabled,
                  delayMs: 140,
                  child: const _StatTile(
                    label: 'Verified origin',
                    value: '1 origin',
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: WebsiteReveal(
                  enabled: motionEnabled,
                  delayMs: 190,
                  child: const _StatTile(
                    label: 'License',
                    value: 'MIT',
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _StatTile extends StatelessWidget {
  const _StatTile({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppColors.isLight
            ? AppColors.paper.withValues(alpha: 0.78)
            : AppColors.surface,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: AppColors.hairline),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          VText(
            label.toUpperCase(),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: AppTypography.ui(
              9.5,
              FontWeight.w600,
              color: AppColors.textMuted,
              letterSpacing: 1.1,
            ),
          ),
          const SizedBox(height: 6),
          VText(
            value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: AppTypography.display(
              22,
              FontWeight.w500,
              color: AppColors.ink,
              letterSpacing: -0.6,
            ),
          ),
        ],
      ),
    );
  }
}

class _WebsiteNightPipeline extends StatelessWidget {
  const _WebsiteNightPipeline({
    required this.directory,
    required this.manifestNodes,
    required this.manifestKeyId,
    required this.popoutVisible,
    required this.motionEnabled,
    required this.onBrowseLocations,
  });

  final DirectoryController directory;
  final int manifestNodes;
  final String manifestKeyId;
  final bool popoutVisible;
  final bool motionEnabled;
  final VoidCallback onBrowseLocations;

  @override
  Widget build(BuildContext context) {
    final cream = AppColors.cream;
    final mutedCream = cream.withValues(alpha: 0.65);
    return Container(
      margin: const EdgeInsets.fromLTRB(12, 8, 12, 28),
      padding: const EdgeInsets.fromLTRB(22, 28, 22, 28),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [Color(0xFF1D1D1B), Color(0xFF24241D), Color(0xFF2B2C22)],
        ),
        borderRadius: BorderRadius.circular(30),
        border: Border.all(color: cream.withValues(alpha: 0.14)),
        boxShadow: const [
          BoxShadow(
            color: Color(0x381D1D1B),
            blurRadius: 36,
            offset: Offset(0, 18),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          WebsiteEyebrow(
            'Verification pipeline',
            color: cream.withValues(alpha: 0.7),
          ),
          const SizedBox(height: 14),
          GaiaLineReveal(
            motion: motionEnabled,
            child: TwoToneHeadline(
              primary: 'Signed bytes, ',
              secondary: 'not just a padlock.',
              fontSize: 28,
              primaryColor: cream,
              secondaryColor: cream.withValues(alpha: 0.56),
            ),
          ),
          const SizedBox(height: 16),
          WebsiteCheckItem(
            text:
                'Ed25519 signature over the exact manifest bytes is checked on-device before parsing.',
            textColor: cream.withValues(alpha: 0.80),
            borderColor: cream,
          ),
          WebsiteCheckItem(
            text:
                'Stale directory payloads can never replace newer verified data.',
            textColor: cream.withValues(alpha: 0.80),
            borderColor: cream,
          ),
          WebsiteCheckItem(
            text:
                'Bundled signed seed ensures offline fallback without third-party mirrors.',
            textColor: cream.withValues(alpha: 0.80),
            borderColor: cream,
          ),
          const SizedBox(height: 16),
          Container(
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              color: cream.withValues(alpha: 0.06),
              borderRadius: BorderRadius.circular(24),
              border: Border.all(color: cream.withValues(alpha: 0.15)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Expanded(
                      child: VText(
                        'DIRECTORY VERIFICATION',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: AppTypography.ui(
                          10,
                          FontWeight.w600,
                          color: mutedCream,
                          letterSpacing: 1.2,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: AppColors.lemon,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: VText(
                        'Verified',
                        style: AppTypography.ui(
                          10.5,
                          FontWeight.w600,
                          color: AppColors.night,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Text(
                  'manifest.json',
                  style: AppTypography.display(
                    24,
                    FontWeight.w500,
                    color: cream,
                    letterSpacing: -0.8,
                  ),
                ),
                const SizedBox(height: 12),
                _NightMetaRow(
                  label: 'Signature',
                  value: 'Ed25519 detached',
                  cream: cream,
                ),
                _NightMetaRow(
                  label: 'Key ID',
                  value: manifestKeyId.isEmpty
                      ? '—'
                      : shortKey(manifestKeyId),
                  cream: cream,
                  mono: true,
                ),
                _NightMetaRow(
                  label: 'Locations',
                  value: formatInteger(directory.locations.length),
                  cream: cream,
                  mono: true,
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          PopoutVerificationCard(
            visible: popoutVisible,
            nodeCount: manifestNodes,
            metaText:
                'Signature verified over the exact manifest bytes before parsing. Stale directory payloads cannot replace newer verified data.',
            motion: motionEnabled,
          ),
          const SizedBox(height: 18),
          TactileScale(
            child: Material(
              color: Colors.transparent,
              child: InkWell(
                onTap: onBrowseLocations,
                borderRadius: BorderRadius.circular(999),
                child: Ink(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 20,
                    vertical: 13,
                  ),
                  decoration: BoxDecoration(
                    color: AppColors.lemon,
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(
                        Icons.public_rounded,
                        size: 16,
                        color: AppColors.night,
                      ),
                      const SizedBox(width: 8),
                      Flexible(
                        child: VText(
                          'Browse locations',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: AppTypography.ui(
                            13,
                            FontWeight.w600,
                            color: AppColors.night,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _NightMetaRow extends StatelessWidget {
  const _NightMetaRow({
    required this.label,
    required this.value,
    required this.cream,
    this.mono = false,
  });

  final String label;
  final String value;
  final Color cream;
  final bool mono;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 9),
      decoration: BoxDecoration(
        border: Border(top: BorderSide(color: cream.withValues(alpha: 0.10))),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Flexible(
            child: VText(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: AppTypography.ui(
                12,
                FontWeight.w400,
                color: cream.withValues(alpha: 0.62),
              ),
            ),
          ),
          const SizedBox(width: 10),
          Flexible(
            child: VText(
              value,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.right,
              style: mono
                  ? AppTypography.mono(
                      size: 12.5,
                      weight: FontWeight.w500,
                      color: cream,
                    )
                  : AppTypography.ui(12.5, FontWeight.w600, color: cream),
            ),
          ),
        ],
      ),
    );
  }
}

class _StatusPill extends StatelessWidget {
  const _StatusPill({
    required this.label,
    required this.connected,
    required this.busy,
    required this.warning,
    required this.backgrounded,
  });

  final String label;
  final bool connected;
  final bool busy;
  final bool warning;
  final bool backgrounded;

  @override
  Widget build(BuildContext context) {
    final light = AppColors.isLight;
    return AnimatedContainer(
      duration: const Duration(milliseconds: 260),
      curve: kWebsiteEaseOut,
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      decoration: BoxDecoration(
        color: connected
            ? AppColors.lemon
            : light
            ? AppColors.paper.withValues(alpha: 0.72)
            : AppColors.surface,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(
          color: connected
              ? AppColors.night.withValues(alpha: 0.18)
              : AppColors.activeHairline,
        ),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (connected)
            Container(
              width: 6,
              height: 6,
              decoration: const BoxDecoration(
                color: AppColors.night,
                shape: BoxShape.circle,
              ),
            )
          else if (busy)
            SizedBox(
              width: 8,
              height: 8,
              child: CircularProgressIndicator(
                strokeWidth: 1.3,
                color: AppColors.ink,
              ),
            )
          else
            Container(
              width: 7,
              height: 7,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: warning ? AppColors.lemon : Colors.transparent,
                border: Border.all(
                  color: warning ? AppColors.night : AppColors.textMuted,
                  width: 1.2,
                ),
              ),
            ),
          const SizedBox(width: 7),
          VText(
            backgrounded ? 'Backgrounded' : label,
            style: AppTypography.ui(
              10.5,
              FontWeight.w600,
              color: connected ? AppColors.night : AppColors.textSecondary,
              letterSpacing: 0.2,
            ),
          ),
        ],
      ),
    );
  }
}

class _DestinationBar extends StatelessWidget {
  const _DestinationBar({
    required this.icon,
    this.countryCode,
    this.fastestSelected = false,
    this.onFastest,
    required this.title,
    required this.subtitle,
    required this.trailingLabel,
    required this.onTap,
    required this.onOptions,
  });

  final IconData icon;
  final String? countryCode;
  final bool fastestSelected;
  final VoidCallback? onFastest;
  final String title;
  final String subtitle;
  final String trailingLabel;
  final VoidCallback onTap;
  final VoidCallback onOptions;

  @override
  Widget build(BuildContext context) {
    final light = AppColors.isLight;
    return TactileScale(
      pressedScale: 0.985,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(20),
          splashColor: AppColors.accent.withValues(alpha: 0.18),
          child: Container(
            padding: const EdgeInsetsDirectional.fromSTEB(14, 11, 8, 11),
            decoration: BoxDecoration(
              color: light
                  ? AppColors.paper.withValues(alpha: 0.90)
                  : AppColors.surface,
              borderRadius: BorderRadius.circular(24),
              border: Border.all(
                color: light
                    ? AppColors.ink.withValues(alpha: 0.12)
                    : AppColors.activeHairline,
              ),
              boxShadow: [
                BoxShadow(
                  color: AppColors.night.withValues(alpha: light ? 0.06 : 0.28),
                  blurRadius: 16,
                  offset: const Offset(0, 5),
                ),
              ],
            ),
            child: Row(
              children: [
                if (countryCode != null)
                  CountryFlagBadge(countryCode: countryCode!, size: 28)
                else
                  Container(
                    width: 28,
                    height: 28,
                    decoration: BoxDecoration(
                      color: AppColors.lemon.withValues(alpha: 0.72),
                      shape: BoxShape.circle,
                      border: Border.all(
                        color: AppColors.night.withValues(alpha: 0.15),
                      ),
                    ),
                    child: Icon(icon, size: 15, color: AppColors.night),
                  ),
                const SizedBox(width: 11),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      VText(
                        title,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: AppTypography.ui(13.5, FontWeight.w600),
                      ),
                      const SizedBox(height: 2),
                      VText(
                        subtitle,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: AppTypography.ui(
                          11,
                          FontWeight.w400,
                          color: AppColors.textMuted,
                        ),
                      ),
                    ],
                  ),
                ),
                if (onFastest != null)
                  Tooltip(
                    message: fastestSelected
                        ? AppLocale.tr('Re-run Fastest check')
                        : AppLocale.tr('Use Fastest location'),
                    child: IconButton(
                      onPressed: onFastest,
                      icon: const Icon(Icons.bolt_rounded, size: 17),
                      color: fastestSelected
                          ? AppColors.ink
                          : AppColors.textSecondary,
                      visualDensity: VisualDensity.compact,
                    ),
                  ),
                Tooltip(
                  message: AppLocale.tr(trailingLabel),
                  child: IconButton(
                    onPressed: onOptions,
                    icon: const Icon(Icons.tune_rounded, size: 17),
                    color: AppColors.textSecondary,
                    visualDensity: VisualDensity.compact,
                  ),
                ),
                const Icon(Icons.chevron_right_rounded, size: 18),
                const SizedBox(width: 4),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _TelemetryBar extends StatelessWidget {
  const _TelemetryBar({required this.values});

  final List<(String, String)> values;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 10),
      decoration: BoxDecoration(
        border: Border(
          top: BorderSide(color: AppColors.rule, width: 1),
          bottom: BorderSide(color: AppColors.rule, width: 1),
        ),
      ),
      child: Row(
        children: [
          for (final value in values)
            Expanded(
              child: Column(
                children: [
                  VText(
                    value.$1,
                    style: AppTypography.ui(
                      8.5,
                      FontWeight.w600,
                      color: AppColors.textMuted,
                      letterSpacing: 1.3,
                    ),
                  ),
                  const SizedBox(height: 5),
                  VText(
                    value.$2,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: AppTypography.mono(size: 13),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

class _QuickAction extends StatelessWidget {
  const _QuickAction({
    required this.label,
    this.icon,
    this.value,
    this.highlighted = false,
    required this.onTap,
  });

  final String label;
  final IconData? icon;
  final String? value;
  final bool highlighted;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final light = AppColors.isLight;
    return TactileScale(
      pressedScale: 0.97,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(999),
          splashColor: AppColors.accent.withValues(alpha: 0.24),
          child: Container(
            height: 46,
            padding: const EdgeInsets.symmetric(horizontal: 12),
            decoration: BoxDecoration(
              color: highlighted
                  ? (light
                        ? AppColors.paper.withValues(alpha: 0.85)
                        : AppColors.heroSurface)
                  : AppColors.subtle,
              borderRadius: BorderRadius.circular(999),
              border: Border.all(
                color: highlighted
                    ? AppColors.activeHairline
                    : AppColors.hairline,
                width: 1,
              ),
            ),
            child: FittedBox(
              fit: BoxFit.scaleDown,
              alignment: Alignment.center,
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (icon != null) ...[
                    Icon(icon, size: 17, color: AppColors.ink),
                    const SizedBox(width: 7),
                  ],
                  VText(
                    label,
                    maxLines: 1,
                    style: AppTypography.ui(
                      12.5,
                      FontWeight.w600,
                      color: AppColors.ink,
                    ),
                  ),
                  if (value != null) ...[
                    const SizedBox(width: 7),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 2,
                      ),
                      decoration: BoxDecoration(
                        color: AppColors.lemon,
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(
                          color: AppColors.night.withValues(alpha: 0.2),
                        ),
                      ),
                      child: VText(
                        value!,
                        maxLines: 1,
                        style: AppTypography.ui(
                          10,
                          FontWeight.w700,
                          color: AppColors.night,
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
