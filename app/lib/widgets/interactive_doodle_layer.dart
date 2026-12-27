import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../core/app_lifecycle.dart';
import '../theme/app_colors.dart';
import 'website_doodles.dart';

class _DoodleItem {
  _DoodleItem({
    required this.kind,
    required this.nx,
    required this.ny,
    required this.size,
    required this.baseAngle,
    required this.phase,
    required this.bobAmp,
  });

  final WebsiteDoodleKind kind;
  double nx;
  double ny;
  final double size;
  final double baseAngle;
  final double phase;
  final double bobAmp;
  bool dragging = false;
  double vx = 0;
  double vy = 0;
}

/// Floating hand-drawn project doodles inspired by playful ink + lemon stickers.
///
/// Desktop users can hover, grab, and drag doodles with the mouse cursor.
/// Mobile users can tap, hold, and drag them with a finger.
/// Hit-testing is restricted strictly to each doodle's bounds so underlying
/// navigation, buttons, and scrollable content remain unobstructed.
class InteractiveDoodleLayer extends StatefulWidget {
  const InteractiveDoodleLayer({
    super.key,
    required this.active,
    required this.motion,
    required this.child,
    this.compact = false,
  });

  final bool active;
  final bool motion;
  final Widget child;
  final bool compact;

  @override
  State<InteractiveDoodleLayer> createState() => _InteractiveDoodleLayerState();
}

class _InteractiveDoodleLayerState extends State<InteractiveDoodleLayer>
    with TickerProviderStateMixin {
  late final AnimationController _ambient = AnimationController(
    vsync: this,
    duration: const Duration(seconds: 16),
  );
  late final AnimationController _fling = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 420),
  );

  late final List<_DoodleItem> _items;
  AppLifecycleManager? _lifecycle;
  bool _inWidgetTest = false;

  static const _projectOrder = <WebsiteDoodleKind>[
    WebsiteDoodleKind.shield,
    WebsiteDoodleKind.internet,
    WebsiteDoodleKind.vpn,
    WebsiteDoodleKind.dns,
    WebsiteDoodleKind.cloud,
    WebsiteDoodleKind.server,
    WebsiteDoodleKind.book,
    WebsiteDoodleKind.security,
    WebsiteDoodleKind.keys,
    WebsiteDoodleKind.mobile,
    WebsiteDoodleKind.laptop,
  ];

  @override
  void initState() {
    super.initState();
    _inWidgetTest = WidgetsBinding.instance.runtimeType.toString().contains(
      'TestWidgetsFlutterBinding',
    );
    _items = <_DoodleItem>[
      _DoodleItem(
        kind: WebsiteDoodleKind.internet,
        nx: 0.04,
        ny: 0.14,
        size: 38,
        baseAngle: -0.18,
        phase: 0.2,
        bobAmp: 4.5,
      ),
      _DoodleItem(
        kind: WebsiteDoodleKind.vpn,
        nx: 0.94,
        ny: 0.17,
        size: 40,
        baseAngle: 0.16,
        phase: 1.4,
        bobAmp: 5.0,
      ),
      _DoodleItem(
        kind: WebsiteDoodleKind.dns,
        nx: 0.04,
        ny: 0.36,
        size: 36,
        baseAngle: 0.14,
        phase: 2.3,
        bobAmp: 4.0,
      ),
      _DoodleItem(
        kind: WebsiteDoodleKind.cloud,
        nx: 0.95,
        ny: 0.39,
        size: 40,
        baseAngle: -0.12,
        phase: 3.1,
        bobAmp: 5.0,
      ),
      _DoodleItem(
        kind: WebsiteDoodleKind.keys,
        nx: 0.04,
        ny: 0.58,
        size: 38,
        baseAngle: -0.22,
        phase: 4.0,
        bobAmp: 4.5,
      ),
      _DoodleItem(
        kind: WebsiteDoodleKind.security,
        nx: 0.95,
        ny: 0.61,
        size: 38,
        baseAngle: 0.20,
        phase: 4.9,
        bobAmp: 4.2,
      ),
      _DoodleItem(
        kind: WebsiteDoodleKind.server,
        nx: 0.05,
        ny: 0.77,
        size: 38,
        baseAngle: 0.11,
        phase: 5.4,
        bobAmp: 4.5,
      ),
      _DoodleItem(
        kind: WebsiteDoodleKind.book,
        nx: 0.94,
        ny: 0.79,
        size: 38,
        baseAngle: -0.15,
        phase: 0.8,
        bobAmp: 4.2,
      ),
      _DoodleItem(
        kind: WebsiteDoodleKind.mobile,
        nx: 0.14,
        ny: 0.84,
        size: 36,
        baseAngle: -0.10,
        phase: 2.0,
        bobAmp: 4.0,
      ),
      _DoodleItem(
        kind: WebsiteDoodleKind.laptop,
        nx: 0.86,
        ny: 0.84,
        size: 40,
        baseAngle: 0.12,
        phase: 3.7,
        bobAmp: 4.4,
      ),
      _DoodleItem(
        kind: WebsiteDoodleKind.shield,
        nx: 0.92,
        ny: 0.28,
        size: 38,
        baseAngle: 0.09,
        phase: 2.8,
        bobAmp: 4.8,
      ),
    ];
    _fling.addListener(_onFlingTick);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    try {
      final lifecycle = context.read<AppLifecycleManager>();
      if (!identical(_lifecycle, lifecycle)) {
        _lifecycle?.removeListener(_sync);
        _lifecycle = lifecycle..addListener(_sync);
      }
    } catch (_) {
      // Optional in standalone widget tests.
    }
    _sync();
  }

  @override
  void didUpdateWidget(covariant InteractiveDoodleLayer oldWidget) {
    super.didUpdateWidget(oldWidget);
    _sync();
  }

  void _sync() {
    final disableAnimations =
        MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    final runAmbient =
        !_inWidgetTest &&
        widget.active &&
        widget.motion &&
        !disableAnimations &&
        (_lifecycle?.foreground ?? true);
    if (runAmbient && !_ambient.isAnimating) {
      _ambient.repeat();
    } else if (!runAmbient && _ambient.isAnimating) {
      _ambient.stop();
    }
  }

  void _onFlingTick() {
    bool moved = false;
    final decay = 1.0 - _fling.value;
    for (final item in _items) {
      if (item.dragging) continue;
      if (item.vx.abs() > 0.0002 || item.vy.abs() > 0.0002) {
        item.nx = (item.nx + item.vx * decay * 0.04).clamp(0.02, 0.96);
        item.ny = (item.ny + item.vy * decay * 0.04).clamp(0.08, 0.88);
        moved = true;
      }
    }
    if (moved && mounted) {
      setState(() {});
    }
  }

  @override
  void dispose() {
    _lifecycle?.removeListener(_sync);
    _ambient.dispose();
    _fling.removeListener(_onFlingTick);
    _fling.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final w = constraints.maxWidth.isFinite ? constraints.maxWidth : 400.0;
        final h = constraints.maxHeight.isFinite ? constraints.maxHeight : 800.0;
        final wide = w >= 720;
        final visibleCount = widget.compact
            ? (wide ? _items.length : 5)
            : (wide ? _items.length : 7);

        return Stack(
          fit: StackFit.passthrough,
          children: [
            widget.child,
            AnimatedBuilder(
              animation: _ambient,
              builder: (context, _) {
                final t = _ambient.value * math.pi * 2;
                final light = AppColors.isLight;
                return Stack(
                  fit: StackFit.expand,
                  children: [
                    for (int i = 0; i < visibleCount; i++)
                      _buildDoodle(
                        item: _items[i],
                        index: i,
                        width: w,
                        height: h,
                        timeRad: t,
                        light: light,
                      ),
                  ],
                );
              },
            ),
          ],
        );
      },
    );
  }

  Widget _buildDoodle({
    required _DoodleItem item,
    required int index,
    required double width,
    required double height,
    required double timeRad,
    required bool light,
  }) {
    final floatX = item.dragging || !widget.motion
        ? 0.0
        : math.cos(timeRad * 0.8 + item.phase) * 3.5;
    final floatY = item.dragging || !widget.motion
        ? 0.0
        : math.sin(timeRad + item.phase) * item.bobAmp;
    final rot = item.baseAngle +
        (item.dragging || !widget.motion
            ? 0.0
            : math.sin(timeRad * 0.9 + item.phase) * 0.10);

    final half = item.size / 2;
    final left = ((item.nx * width) - half + floatX)
        .clamp(4.0, math.max(4.0, width - item.size - 4.0))
        .toDouble();
    final top = ((item.ny * height) - half + floatY)
        .clamp(48.0, math.max(48.0, height - item.size - 72.0))
        .toDouble();

    final inkColor = light
        ? AppColors.night.withValues(alpha: item.dragging ? 0.95 : 0.72)
        : AppColors.night.withValues(alpha: item.dragging ? 0.95 : 0.86);

    final accentColor = AppColors.lemon.withValues(
      alpha: item.dragging ? 1.0 : (light ? 0.92 : 0.88),
    );

    final paperColor = light
        ? AppColors.paper.withValues(alpha: item.dragging ? 0.96 : 0.84)
        : AppColors.paper.withValues(alpha: item.dragging ? 0.96 : 0.86);

    final kind = index < _projectOrder.length ? _projectOrder[index] : item.kind;

    return Positioned(
      left: left,
      top: top,
      child: MouseRegion(
        cursor: item.dragging
            ? SystemMouseCursors.grabbing
            : SystemMouseCursors.grab,
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onPanStart: (_) {
            setState(() {
              item.dragging = true;
              item.vx = 0;
              item.vy = 0;
            });
          },
          onPanUpdate: (details) {
            if (width <= 0 || height <= 0) return;
            setState(() {
              item.nx = (item.nx + details.delta.dx / width).clamp(0.02, 0.96);
              item.ny = (item.ny + details.delta.dy / height).clamp(0.06, 0.88);
              item.vx = (details.delta.dx / width) * 0.45;
              item.vy = (details.delta.dy / height) * 0.45;
            });
          },
          onPanEnd: (details) {
            final v = details.velocity.pixelsPerSecond;
            setState(() {
              item.dragging = false;
              if (width > 0 && height > 0) {
                item.vx = (v.dx / width).clamp(-0.25, 0.25) * 0.22;
                item.vy = (v.dy / height).clamp(-0.25, 0.25) * 0.22;
              }
            });
            _fling.forward(from: 0);
          },
          onPanCancel: () {
            setState(() => item.dragging = false);
          },
          child: AnimatedScale(
            scale: item.dragging ? 1.16 : 1.0,
            duration: const Duration(milliseconds: 140),
            curve: Curves.easeOut,
            child: Transform.rotate(
              angle: rot,
              child: Opacity(
                opacity: item.dragging ? 1.0 : (light ? 0.68 : 0.72),
                child: WebsiteDoodle(
                  kind: kind,
                  size: item.size,
                  inkColor: inkColor,
                  accentColor: accentColor,
                  paperFill: true,
                  paperFillColor: paperColor,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
