import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/directory_controller.dart';
import '../../core/fastest_controller.dart';
import '../../core/format.dart';
import '../../core/preferences_controller.dart';
import '../../core/tunnel_controller.dart';
import '../../src/rust/manifest.dart';
import '../../src/rust/models.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_typography.dart';
import '../../widgets/country_flag_badge.dart';
import '../../widgets/empty_state.dart';
import '../../widgets/glass_button.dart';
import '../../widgets/website_motion.dart';
import 'location_search.dart';
import 'private_vault_view.dart';
import '../../l10n/v_text.dart';
import '../../l10n/app_locale.dart';

class LocationsScreen extends StatefulWidget {
  const LocationsScreen({
    super.key,
    required this.active,
    required this.onOpenSettings,
    required this.onOpenConnect,
  });

  final bool active;
  final VoidCallback onOpenSettings;
  final VoidCallback onOpenConnect;

  @override
  State<LocationsScreen> createState() => _LocationsScreenState();
}

class _LocationsScreenState extends State<LocationsScreen> {
  final TextEditingController _search = TextEditingController();
  bool _vaultMode = false;
  String _connectingId = '';
  bool _autoProbeScheduled = false;
  DirectoryController? _directory;

  @override
  void didUpdateWidget(covariant LocationsScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.active && !widget.active) {
      final directory = context.read<DirectoryController>();
      WidgetsBinding.instance.addPostFrameCallback(
        (_) => directory.cancelLatencyRefresh(),
      );
    }
  }

  @override
  void dispose() {
    _directory?.cancelLatencyRefresh();
    _search.dispose();
    super.dispose();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _directory = context.read<DirectoryController>();
  }

  @override
  Widget build(BuildContext context) {
    if (_vaultMode) {
      return PrivateVaultView(
        onOpenConnect: widget.onOpenConnect,
        onBackToPublic: () => setState(() => _vaultMode = false),
      );
    }
    final directory = context.watch<DirectoryController>();
    final tunnel = context.watch<TunnelController>();
    final preferences = context.watch<PreferencesController>();
    final query = _search.text.trim().toLowerCase();
    final ranked = rankLocations(directory.locations, query);
    final grouped = <String, List<LocationBucket>>{};
    for (final location in ranked) {
      grouped
          .putIfAbsent(location.countryCode, () => <LocationBucket>[])
          .add(location);
    }
    for (final group in grouped.values) {
      group.sort((left, right) => _compareLive(directory, left, right));
    }
    final selected = directory.selectedNode;
    if (!_autoProbeScheduled &&
        directory.locations.isNotEmpty &&
        directory.latencyStale) {
      _autoProbeScheduled = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && directory.latencyStale) {
          directory.refreshLatencies(directory.locations);
        }
      });
    }

    return SafeArea(
      bottom: false,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsetsDirectional.fromSTEB(20, 14, 16, 0),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const WebsiteEyebrow('Signed directory'),
                      const SizedBox(height: 8),
                      VText(
                        'Locations',
                        style: AppTypography.display(
                          30,
                          FontWeight.w500,
                          letterSpacing: -1.05,
                        ),
                      ),
                      const SizedBox(height: 4),
                      VText(
                        _statusLine(directory),
                        style: AppTypography.ui(
                          11.5,
                          FontWeight.w400,
                          color: AppColors.textMuted,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                GlassIconButton(
                  tooltip: AppLocale.tr('Refresh live latency'),
                  busy: directory.latencyRefreshing,
                  onPressed: directory.latencyRefreshing
                      ? null
                      : () => directory.refreshLatencies(directory.locations),
                  icon: Icons.refresh_rounded,
                  size: 38,
                ),
                const SizedBox(width: 8),
                GlassIconButton(
                  tooltip: AppLocale.tr('Private servers'),
                  onPressed: () => setState(() => _vaultMode = true),
                  icon: Icons.key_rounded,
                  size: 38,
                ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsetsDirectional.fromSTEB(20, 14, 20, 12),
            child: TextField(
              controller: _search,
              onChanged: (_) => setState(() {}),
              autocorrect: false,
              enableSuggestions: false,
              style: AppTypography.ui(13.5, FontWeight.w400),
              cursorColor: AppColors.ink,
              decoration: InputDecoration(
                hintText: AppLocale.tr('Search country or city'),
                hintStyle: AppTypography.ui(
                  13,
                  FontWeight.w400,
                  color: AppColors.textMuted,
                ),
                prefixIcon: const Icon(Icons.search_rounded, size: 18),
                suffixIcon: _search.text.isEmpty
                    ? null
                    : IconButton(
                        tooltip: AppLocale.tr('Clear search'),
                        icon: const Icon(Icons.close_rounded, size: 16),
                        color: AppColors.textSecondary,
                        onPressed: () {
                          _search.clear();
                          setState(() {});
                        },
                      ),
                filled: true,
                fillColor: AppColors.isLight
                    ? AppColors.paper.withValues(alpha: 0.85)
                    : AppColors.surface,
                contentPadding: const EdgeInsets.symmetric(
                  horizontal: 16,
                  vertical: 13,
                ),
                enabledBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(999),
                  borderSide: BorderSide(color: AppColors.hairline),
                ),
                focusedBorder: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(999),
                  borderSide: BorderSide(color: AppColors.activeHairline),
                ),
              ),
            ),
          ),
          Expanded(
            child: directory.locations.isEmpty && !directory.loading
                ? ListView(
                    padding: const EdgeInsetsDirectional.fromSTEB(
                      20,
                      16,
                      20,
                      24,
                    ),
                    children: [
                      _EmptyDirectory(
                        onRefresh: directory.refresh,
                        onOpenSettings: widget.onOpenSettings,
                      ),
                    ],
                  )
                : ranked.isEmpty
                ? ListView(
                    padding: const EdgeInsetsDirectional.fromSTEB(
                      20,
                      16,
                      20,
                      24,
                    ),
                    children: [
                      EmptyState(
                        icon: Icons.search_off_rounded,
                        title: 'No matching locations',
                        message: 'Try a country name, city, or two-letter country code.',
                        action: GlassButton(
                          label: 'Clear search',
                          onPressed: () {
                            _search.clear();
                            setState(() {});
                          },
                        ),
                      ),
                    ],
                  )
                : ListView(
                    padding: const EdgeInsetsDirectional.fromSTEB(
                      20,
                      0,
                      20,
                      20,
                    ),
                    children: [
                      Consumer<FastestController>(
                        builder: (context, fastest, _) => _FastestRow(
                          controller: fastest,
                          selected: preferences.value.tunnelMode == 'fastest',
                          onTap: () async {
                            if (fastest.racing) {
                              await fastest.cancel();
                              return;
                            }
                            final started = await fastest.startAndConnect(
                              directory.locations,
                            );
                            if (started && mounted) {
                              widget.onOpenConnect();
                            }
                          },
                        ),
                      ),
                      const SizedBox(height: 8),
                      for (final entry in grouped.entries) ...[
                        Padding(
                          padding: const EdgeInsets.only(top: 14, bottom: 6),
                          child: VText(
                            entry.value.first.countryName.toUpperCase(),
                            style: AppTypography.ui(
                              9.5,
                              FontWeight.w600,
                              color: AppColors.textMuted,
                              letterSpacing: 1.6,
                            ),
                          ),
                        ),
                        for (final location in entry.value)
                          _CityRow(
                            location: location,
                            directory: directory,
                            selectedNodeId: selected?.id ?? '',
                            connecting:
                                _connectingId == location.nodes.first.id,
                            enabled: !tunnel.isBusy && _connectingId.isEmpty,
                            onTap: () => _selectAndConnect(
                              context,
                              directory,
                              tunnel,
                              preferences,
                              location,
                            ),
                          ),
                      ],
                      if (directory.error != null) ...[
                        const SizedBox(height: 12),
                        VText(
                          directory.error!,
                          style: AppTypography.ui(
                            11,
                            FontWeight.w400,
                            color: AppColors.textSecondary,
                          ),
                        ),
                      ],
                    ],
                  ),
          ),
        ],
      ),
    );
  }

  String _statusLine(DirectoryController directory) {
    final load = directory.load;
    if (load == null) {
      return 'Verified server directory';
    }
    if (directory.latencyRefreshing) {
      return 'Measuring live latency · real network probes';
    }
    final last = directory.lastLatencyRefresh;
    if (last != null) {
      final seconds = DateTime.now().difference(last).inSeconds;
      return '${formatInteger(directory.locations.length)} cities · '
          'speeds measured ${seconds < 5 ? 'just now' : '${seconds}s ago'}';
    }
    return '${formatInteger(directory.locations.length)} cities · '
        'tap refresh to measure live speeds';
  }

  int _compareLive(
    DirectoryController directory,
    LocationBucket left,
    LocationBucket right,
  ) {
    int? best(LocationBucket bucket) {
      int? value;
      for (final node in bucket.nodes) {
        final ping = directory.pingFor(node.id);
        if (ping?.ok != true) {
          continue;
        }
        final latency = ping!.latencyMs ?? 1 << 30;
        if (value == null || latency < value) {
          value = latency;
        }
      }
      return value;
    }

    final leftLive = best(left);
    final rightLive = best(right);
    if (leftLive != null && rightLive != null) {
      return leftLive.compareTo(rightLive);
    }
    if (leftLive != null) {
      return -1;
    }
    if (rightLive != null) {
      return 1;
    }
    return bestLatency(left).compareTo(bestLatency(right));
  }

  Future<void> _selectAndConnect(
    BuildContext context,
    DirectoryController directory,
    TunnelController tunnel,
    PreferencesController preferences,
    LocationBucket location,
  ) async {
    if (tunnel.isBusy || _connectingId.isNotEmpty) {
      return;
    }
    if (context.read<FastestController>().busy) {
      return;
    }
    directory.cancelLatencyRefresh();
    final nodes = location.nodes.toList(growable: false)
      ..sort((left, right) => right.qualityScore.compareTo(left.qualityScore));
    final node = nodes.first;
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _connectingId = node.id);
    try {
      await directory.selectNode(node);
      final selected = preferences.value.tunnelMode;
      if (selected == 'warp_fast_shield') {
        await preferences.setTunnelMode('global_location');
      } else if (selected == 'fastest') {
        await preferences.setTunnelMode('global_location');
      }
      final mode = preferences.value.tunnelMode;
      await tunnel.connect(
        mode: mode,
        transport: preferences.value.transportMode,
        nodes: directory.connectionPool(limit: 12, primary: node),
        reconnect: tunnel.isConnected,
      );
      if (mounted) {
        widget.onOpenConnect();
      }
    } catch (error) {
      messenger.showSnackBar(
        SnackBar(content: VText('Could not switch location: $error')),
      );
    } finally {
      if (mounted) {
        setState(() => _connectingId = '');
      }
    }
  }
}

class _FastestRow extends StatelessWidget {
  const _FastestRow({
    required this.controller,
    required this.selected,
    required this.onTap,
  });

  final FastestController controller;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final racing = controller.racing;
    final light = AppColors.isLight;
    final subtitle =
        controller.error ??
        (controller.busy ? controller.progressLabel : controller.winnerLabel);
    return Semantics(
      button: true,
      selected: selected,
      child: WebsiteReveal(
        enabled: context.read<PreferencesController>().value.backgroundMotion,
        child: TactileScale(
          pressedScale: 0.985,
          child: Material(
            color: Colors.transparent,
            child: InkWell(
              onTap: controller.connecting ? null : onTap,
              borderRadius: BorderRadius.circular(20),
              splashColor: AppColors.accent.withValues(alpha: 0.2),
              child: Container(
                padding: const EdgeInsets.symmetric(
                  vertical: 14,
                  horizontal: 14,
                ),
                decoration: BoxDecoration(
                  color: light
                      ? AppColors.heroSurface.withValues(alpha: 0.84)
                      : AppColors.surface,
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(
                    color: selected
                        ? AppColors.activeHairline
                        : AppColors.hairline,
                  ),
                ),
                child: Row(
                  children: [
                    Container(
                      width: 34,
                      height: 34,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: AppColors.lemon,
                        border: Border.all(
                          color: AppColors.night.withValues(alpha: 0.18),
                        ),
                      ),
                      child: const Icon(
                        Icons.bolt_rounded,
                        size: 18,
                        color: AppColors.night,
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              VText(
                                'Fastest',
                                style: AppTypography.ui(14, FontWeight.w600),
                              ),
                              if (selected) ...[
                                const SizedBox(width: 8),
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                    horizontal: 8,
                                    vertical: 2,
                                  ),
                                  decoration: BoxDecoration(
                                    color: AppColors.lemon,
                                    borderRadius: BorderRadius.circular(999),
                                  ),
                                  child: VText(
                                    'ACTIVE',
                                    style: AppTypography.ui(
                                      8.5,
                                      FontWeight.w700,
                                      color: AppColors.night,
                                      letterSpacing: 1.0,
                                    ),
                                  ),
                                ),
                              ],
                            ],
                          ),
                          const SizedBox(height: 2),
                          VText(
                            subtitle,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: AppTypography.ui(
                              11,
                              FontWeight.w400,
                              color: controller.error != null
                                  ? AppColors.textSecondary
                                  : AppColors.textMuted,
                            ),
                          ),
                        ],
                      ),
                    ),
                    if (racing || controller.connecting)
                      const SizedBox(
                        width: 15,
                        height: 15,
                        child: CircularProgressIndicator(strokeWidth: 1.5),
                      )
                    else
                      const Icon(Icons.chevron_right_rounded, size: 18),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _CityRow extends StatelessWidget {
  const _CityRow({
    required this.location,
    required this.directory,
    required this.selectedNodeId,
    required this.connecting,
    required this.enabled,
    required this.onTap,
  });

  final LocationBucket location;
  final DirectoryController directory;
  final String selectedNodeId;
  final bool connecting;
  final bool enabled;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final selected = location.nodes.any((node) => node.id == selectedNodeId);
    final pings = location.nodes
        .map((node) => directory.pingFor(node.id))
        .whereType<PingResult>()
        .toList(growable: false);
    final measuring = location.nodes.any(
      (node) => directory.isPinging(node.id),
    );
    int? live;
    for (final ping in pings) {
      if (ping.ok) {
        final value = ping.latencyMs ?? 1 << 30;
        if (live == null || value < live) {
          live = value;
        }
      }
    }
    final unsupported =
        pings.isNotEmpty &&
        pings.every(
          (ping) =>
              !ping.ok &&
              (ping.error?.contains('requires the tunnel engine') ?? false),
        );
    final latencyLabel = measuring
        ? 'Measuring'
        : live != null
        ? formatMillis(live)
        : unsupported
        ? 'N/A'
        : pings.isEmpty
        ? '—'
        : 'Offline';
    final bestKbps = location.nodes.fold<int>(
      0,
      (value, node) =>
          node.throughputKbps > value ? node.throughputKbps : value,
    );
    final speedLabel = bestKbps <= 0
        ? null
        : bestKbps >= 1250
        ? '${(bestKbps * 8 / 1000).round()} Mbps'
        : '${(bestKbps * 8 / 1000).toStringAsFixed(1)} Mbps';
    final light = AppColors.isLight;
    final tierLabel = switch (location.tier) {
      LocationTier.tier1 => 'Tier 1',
      LocationTier.tier2 => 'Tier 2',
      LocationTier.tier3 => 'Tier 3',
      LocationTier.tier4 => 'Tier 4',
    };
    final isTier1 = location.tier == LocationTier.tier1;
    return Semantics(
      button: true,
      selected: selected,
      child: TactileScale(
        pressedScale: 0.985,
        child: Material(
          color: Colors.transparent,
          child: InkWell(
            onTap: enabled ? onTap : null,
            borderRadius: BorderRadius.circular(18),
            splashColor: AppColors.accent.withValues(alpha: 0.18),
            child: Container(
              margin: const EdgeInsets.only(bottom: 7),
              padding: const EdgeInsets.symmetric(vertical: 11, horizontal: 12),
              decoration: BoxDecoration(
                color: selected
                    ? (light
                          ? AppColors.paper.withValues(alpha: 0.94)
                          : AppColors.heroSurface)
                    : (light
                          ? AppColors.paper.withValues(alpha: 0.62)
                          : AppColors.surface.withValues(alpha: 0.68)),
                borderRadius: BorderRadius.circular(18),
                border: Border.all(
                  color: selected
                      ? AppColors.activeHairline
                      : AppColors.hairline,
                  width: selected ? 1.2 : 1,
                ),
              ),
              child: Row(
                children: [
                  CountryFlagBadge(countryCode: location.countryCode, size: 32),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Flexible(
                              child: VText(
                                location.city,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: AppTypography.ui(13.5, FontWeight.w600),
                              ),
                            ),
                            const SizedBox(width: 7),
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 7,
                                vertical: 2,
                              ),
                              decoration: BoxDecoration(
                                color: isTier1
                                    ? AppColors.lemon
                                    : AppColors.subtle,
                                borderRadius: BorderRadius.circular(999),
                                border: Border.all(
                                  color: isTier1
                                      ? AppColors.night.withValues(alpha: 0.16)
                                      : AppColors.hairline,
                                ),
                              ),
                              child: VText(
                                tierLabel,
                                style: AppTypography.ui(
                                  9.5,
                                  FontWeight.w600,
                                  color: isTier1
                                      ? AppColors.night
                                      : AppColors.textMuted,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 3),
                        VText(
                          '${location.nodes.length} ${location.nodes.length == 1 ? 'server' : 'servers'}'
                          '${speedLabel == null ? '' : ' · ~$speedLabel'}',
                          style: AppTypography.ui(
                            11,
                            FontWeight.w400,
                            color: AppColors.textMuted,
                          ),
                        ),
                      ],
                    ),
                  ),
                  VText(
                    latencyLabel,
                    style: AppTypography.mono(
                      size: 11,
                      color: live != null
                          ? AppColors.ink
                          : AppColors.textMuted,
                    ),
                  ),
                  const SizedBox(width: 10),
                  if (connecting || measuring)
                    const SizedBox(
                      width: 15,
                      height: 15,
                      child: CircularProgressIndicator(strokeWidth: 1.4),
                    )
                  else if (selected)
                    Container(
                      width: 9,
                      height: 9,
                      decoration: BoxDecoration(
                        color: AppColors.lemon,
                        shape: BoxShape.circle,
                        border: Border.all(color: AppColors.night, width: 1.4),
                      ),
                    )
                  else
                    Icon(
                      Icons.chevron_right_rounded,
                      size: 17,
                      color: AppColors.textSecondary,
                    ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _EmptyDirectory extends StatelessWidget {
  const _EmptyDirectory({
    required this.onRefresh,
    required this.onOpenSettings,
  });

  final Future<void> Function() onRefresh;
  final VoidCallback onOpenSettings;

  @override
  Widget build(BuildContext context) {
    return EmptyState(
      icon: Icons.public_off_rounded,
      title: 'No locations yet',
      message: 'Refresh the verified directory or set your server source in Settings.',
      action: GlassButton(
        label: 'Refresh servers',
        icon: Icons.refresh_rounded,
        onPressed: onRefresh,
      ),
    );
  }
}
