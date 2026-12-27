import 'dart:async';
import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../l10n/app_locale.dart';
import '../l10n/v_text.dart';
import '../theme/app_colors.dart';
import '../theme/app_typography.dart';
import 'website_doodles.dart';

const Curve kWebsiteEaseOut = Cubic(0.16, 1.0, 0.3, 1.0);

/// Horizontal rule + tracked uppercase label matching `.eyebrow` on the website.
class WebsiteEyebrow extends StatelessWidget {
  const WebsiteEyebrow(
    this.label, {
    super.key,
    this.color,
    this.ruleWidth = 34,
    this.fontSize = 10.5,
  });

  final String label;
  final Color? color;
  final double ruleWidth;
  final double fontSize;

  @override
  Widget build(BuildContext context) {
    final c = color ?? AppColors.textMuted;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: ruleWidth,
          height: 1.5,
          decoration: BoxDecoration(
            color: c.withValues(alpha: 0.65),
            borderRadius: BorderRadius.circular(2),
          ),
        ),
        const SizedBox(width: 10),
        Flexible(
          child: VText(
            label.toUpperCase(),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: AppTypography.ui(
              fontSize,
              FontWeight.w600,
              color: c,
              letterSpacing: 1.4,
            ),
          ),
        ),
      ],
    );
  }
}

/// Gaia masked line-by-line entrance matching `[data-motion-text] .line`.
class GaiaLineReveal extends StatefulWidget {
  const GaiaLineReveal({
    super.key,
    required this.child,
    this.delay = Duration.zero,
    this.duration = const Duration(milliseconds: 780),
    this.motion = true,
  });

  final Widget child;
  final Duration delay;
  final Duration duration;
  final bool motion;

  @override
  State<GaiaLineReveal> createState() => _GaiaLineRevealState();
}

class _GaiaLineRevealState extends State<GaiaLineReveal> {
  bool _shown = false;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    if (!widget.motion) {
      _shown = true;
      return;
    }
    _timer = Timer(widget.delay, () {
      if (mounted) setState(() => _shown = true);
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final disableAnimations =
        MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    final effectiveDuration =
        !widget.motion || disableAnimations ? Duration.zero : widget.duration;
    return ClipRect(
      child: AnimatedSlide(
        offset: _shown || disableAnimations ? Offset.zero : const Offset(0, 1.05),
        duration: effectiveDuration,
        curve: kWebsiteEaseOut,
        child: AnimatedOpacity(
          opacity: _shown || disableAnimations ? 1.0 : 0.0,
          duration: effectiveDuration,
          curve: kWebsiteEaseOut,
          child: widget.child,
        ),
      ),
    );
  }
}

/// Two-tone Figtree display headline matching `<h1>...<span class="tone">...</span></h1>`.
class TwoToneHeadline extends StatelessWidget {
  const TwoToneHeadline({
    super.key,
    required this.primary,
    required this.secondary,
    this.fontSize = 30,
    this.textAlign = TextAlign.start,
    this.primaryColor,
    this.secondaryColor,
    this.motion = false,
  });

  final String primary;
  final String secondary;
  final double fontSize;
  final TextAlign textAlign;
  final Color? primaryColor;
  final Color? secondaryColor;
  final bool motion;

  @override
  Widget build(BuildContext context) {
    final pText = AppLocale.tr(primary);
    final sText = AppLocale.tr(secondary);
    final pStyle = AppTypography.display(
      fontSize,
      FontWeight.w600,
      color: primaryColor ?? AppColors.ink,
      height: AppLocale.isDari ? 1.35 : 1.02,
      letterSpacing: AppLocale.isDari ? 0 : -0.042 * fontSize,
    ).copyWith(
      fontFamily: AppLocale.isDari ? 'Vazirmatn' : AppTypography.displayFamily,
    );
    final sStyle = pStyle.copyWith(
      color: secondaryColor ?? AppColors.textMuted,
    );
    return Text.rich(
      TextSpan(
        children: [
          TextSpan(text: pText, style: pStyle),
          TextSpan(text: sText, style: sStyle),
        ],
      ),
      textAlign: textAlign,
    );
  }
}

/// Website-style sunken rounded icon container rotated -2deg holding a doodle.
class WebsiteCardIcon extends StatelessWidget {
  const WebsiteCardIcon({
    super.key,
    required this.doodle,
    this.size = 46,
    this.darkSurface = false,
  });

  final WebsiteDoodleKind doodle;
  final double size;
  final bool darkSurface;

  @override
  Widget build(BuildContext context) {
    return Transform.rotate(
      angle: -2 * math.pi / 180,
      child: Container(
        width: size,
        height: size,
        decoration: BoxDecoration(
          color: darkSurface
              ? AppColors.cream.withValues(alpha: 0.08)
              : AppColors.subtle,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: darkSurface
                ? AppColors.cream.withValues(alpha: 0.16)
                : AppColors.hairline,
          ),
        ),
        alignment: Alignment.center,
        child: WebsiteDoodle(
          kind: doodle,
          size: size * 0.62,
          inkColor: darkSurface ? AppColors.cream : AppColors.ink,
        ),
      ),
    );
  }
}

/// Checklist item with lemon-yellow circle badge and ink checkmark (`.check-list`).
class WebsiteCheckItem extends StatelessWidget {
  const WebsiteCheckItem({
    super.key,
    required this.text,
    this.textColor,
    this.borderColor,
  });

  final String text;
  final Color? textColor;
  final Color? borderColor;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 18,
            height: 18,
            margin: const EdgeInsets.only(top: 2),
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: AppColors.lemon,
              border: Border.all(
                color: borderColor ?? AppColors.night,
                width: 1.5,
              ),
            ),
            child: const Icon(
              Icons.check_rounded,
              size: 12,
              color: AppColors.night,
            ),
          ),
          const SizedBox(width: 11),
          Expanded(
            child: VText(
              text,
              style: AppTypography.ui(
                13.5,
                FontWeight.w400,
                color: textColor ?? AppColors.textSecondary,
                height: 1.5,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Smooth entrance / stagger animation matching website `--ease-out` without
/// blocking `pumpAndSettle()` (finite duration, respects reduced motion).
class WebsiteReveal extends StatefulWidget {
  const WebsiteReveal({
    super.key,
    required this.child,
    this.delayMs = 0,
    this.durationMs = 420,
    this.offsetY = 16,
    this.enabled = true,
  });

  final Widget child;
  final int delayMs;
  final int durationMs;
  final double offsetY;
  final bool enabled;

  @override
  State<WebsiteReveal> createState() => _WebsiteRevealState();
}

class _WebsiteRevealState extends State<WebsiteReveal>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: Duration(milliseconds: widget.durationMs),
  );
  late final Animation<double> _curved = CurvedAnimation(
    parent: _controller,
    curve: kWebsiteEaseOut,
  );
  bool _started = false;
  Timer? _delayTimer;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started) {
      return;
    }
    _started = true;
    final disableAnimations =
        MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    if (!widget.enabled || disableAnimations) {
      _controller.value = 1;
      return;
    }
    if (widget.delayMs <= 0) {
      _controller.forward();
    } else {
      _delayTimer = Timer(Duration(milliseconds: widget.delayMs), () {
        if (mounted) {
          _controller.forward();
        }
      });
    }
  }

  @override
  void dispose() {
    _delayTimer?.cancel();
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _curved,
      builder: (context, child) {
        final t = _curved.value;
        return Opacity(
          opacity: t.clamp(0.0, 1.0),
          child: Transform.translate(
            offset: Offset(0, (1.0 - t) * widget.offsetY),
            child: child,
          ),
        );
      },
      child: widget.child,
    );
  }
}

/// Tactile press scale for buttons and interactive cards.
class TactileScale extends StatefulWidget {
  const TactileScale({
    super.key,
    required this.child,
    this.pressedScale = 0.97,
    this.enabled = true,
  });

  final Widget child;
  final double pressedScale;
  final bool enabled;

  @override
  State<TactileScale> createState() => _TactileScaleState();
}

class _TactileScaleState extends State<TactileScale> {
  bool _down = false;

  @override
  Widget build(BuildContext context) {
    return Listener(
      onPointerDown: widget.enabled ? (_) => setState(() => _down = true) : null,
      onPointerUp: (_) {
        if (_down) setState(() => _down = false);
      },
      onPointerCancel: (_) {
        if (_down) setState(() => _down = false);
      },
      child: AnimatedScale(
        scale: _down ? widget.pressedScale : 1.0,
        duration: const Duration(milliseconds: 120),
        curve: kWebsiteEaseOut,
        child: widget.child,
      ),
    );
  }
}

/// Pop-out floating verification card matching `.popout` on the website.
class PopoutVerificationCard extends StatelessWidget {
  const PopoutVerificationCard({
    super.key,
    required this.visible,
    required this.nodeCount,
    required this.metaText,
    this.motion = true,
  });

  final bool visible;
  final int nodeCount;
  final String metaText;
  final bool motion;

  @override
  Widget build(BuildContext context) {
    final disableAnimations =
        MediaQuery.maybeDisableAnimationsOf(context) ?? false;
    final animate = motion && !disableAnimations;
    final duration = animate
        ? const Duration(milliseconds: 500)
        : Duration.zero;
    final shown = !animate || visible;

    return AnimatedOpacity(
      opacity: shown ? 1.0 : 0.0,
      duration: animate ? const Duration(milliseconds: 320) : Duration.zero,
      curve: Curves.easeOut,
      child: AnimatedScale(
        scale: shown ? 1.0 : 0.78,
        alignment: Alignment.topRight,
        duration: duration,
        curve: kWebsiteEaseOut,
        child: AnimatedSlide(
          offset: shown ? Offset.zero : const Offset(0.10, -0.14),
          duration: duration,
          curve: kWebsiteEaseOut,
          child: ClipRRect(
            borderRadius: BorderRadius.circular(24),
            child: DecoratedBox(
              decoration: BoxDecoration(
                color: AppColors.cream,
                borderRadius: BorderRadius.circular(24),
                border: Border.all(
                  color: const Color(0x2E686E4E),
                ),
                boxShadow: const [
                  BoxShadow(
                    color: Color(0x291D1D1B),
                    blurRadius: 4,
                    offset: Offset(0, 2),
                  ),
                  BoxShadow(
                    color: Color(0x3D1D1D1B),
                    blurRadius: 48,
                    offset: Offset(0, 24),
                  ),
                ],
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  SizedBox(
                    height: 8,
                    child: Row(
                      children: [
                        Expanded(
                          flex: 2,
                          child: Container(color: AppColors.lemon),
                        ),
                        Expanded(
                          flex: 1,
                          child: Container(color: AppColors.lemonTint),
                        ),
                      ],
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(20, 14, 20, 20),
                    child: Stack(
                      clipBehavior: Clip.none,
                      children: [
                        Positioned(
                          right: -2,
                          top: -2,
                          child: Transform.rotate(
                            angle: 8 * math.pi / 180,
                            child: const WebsiteDoodle(
                              kind: WebsiteDoodleKind.shield,
                              size: 40,
                              inkColor: AppColors.night,
                            ),
                          ),
                        ),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const WebsiteEyebrow(
                              'On-device check',
                              color: Color(0xFF55564B),
                              ruleWidth: 22,
                              fontSize: 9.5,
                            ),
                            const SizedBox(height: 10),
                            Row(
                              crossAxisAlignment: CrossAxisAlignment.baseline,
                              textBaseline: TextBaseline.alphabetic,
                              children: [
                                Text(
                                  '$nodeCount',
                                  style: AppTypography.display(
                                    46,
                                    FontWeight.w500,
                                    color: AppColors.night,
                                    height: 0.92,
                                    letterSpacing: -2.4,
                                  ),
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: VText(
                                    'signed entries',
                                    style: AppTypography.ui(
                                      12.5,
                                      FontWeight.w500,
                                      color: Color(0xFF5A5B48),
                                    ),
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 10),
                            VText(
                              metaText,
                              style: AppTypography.ui(
                                12,
                                FontWeight.w400,
                                color: const Color(0xFF5A5B48),
                                height: 1.48,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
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

/// Vertical tick rail on the right edge mirroring `.clock-rail` on the website.
class ScrollTickRail extends StatelessWidget {
  const ScrollTickRail({
    super.key,
    required this.progress,
    required this.visible,
    required this.label,
  });

  final double progress;
  final bool visible;
  final String label;

  @override
  Widget build(BuildContext context) {
    final clamped = progress.clamp(0.0, 1.0);
    return IgnorePointer(
      child: AnimatedOpacity(
        opacity: visible ? 1.0 : 0.0,
        duration: const Duration(milliseconds: 350),
        curve: kWebsiteEaseOut,
        child: SizedBox(
          width: 96,
          height: 180,
          child: Stack(
            alignment: Alignment.centerRight,
            children: [
              CustomPaint(
                size: const Size(14, 180),
                painter: _TickRailPainter(),
              ),
              AnimatedPositioned(
                duration: const Duration(milliseconds: 280),
                curve: kWebsiteEaseOut,
                right: 18,
                top: 12 + clamped * 130,
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 9,
                    vertical: 5,
                  ),
                  decoration: BoxDecoration(
                    color: AppColors.night.withValues(alpha: 0.86),
                    borderRadius: BorderRadius.circular(999),
                    border: Border.all(
                      color: AppColors.cream.withValues(alpha: 0.22),
                    ),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Container(
                        width: 5,
                        height: 5,
                        decoration: const BoxDecoration(
                          color: AppColors.lemon,
                          shape: BoxShape.circle,
                        ),
                      ),
                      const SizedBox(width: 5),
                      VText(
                        label,
                        style: AppTypography.mono(
                          size: 9.5,
                          weight: FontWeight.w500,
                          color: AppColors.cream,
                        ),
                      ),
                    ],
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

class _TickRailPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final tickPaint = Paint()
      ..color = AppColors.cream.withValues(alpha: 0.35)
      ..strokeWidth = 1;
    const count = 25;
    final step = (size.height - 16) / (count - 1);
    for (int i = 0; i < count; i++) {
      final y = 8 + i * step;
      final isMajor = i % 4 == 0;
      canvas.drawLine(
        Offset(size.width - (isMajor ? 16 : 8), y),
        Offset(size.width, y),
        tickPaint,
      );
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
