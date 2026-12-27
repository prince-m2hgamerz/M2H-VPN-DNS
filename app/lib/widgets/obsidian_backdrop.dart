import 'package:material_ui/material_ui.dart';

import '../theme/app_colors.dart';

class ObsidianBackdrop extends StatelessWidget {
  const ObsidianBackdrop({
    super.key,
    required this.child,
    this.nightProgress = 0.0,
  });

  final Widget child;

  /// Optional 0..1 scroll-driven crossfade from Daylight Paper to Night Olive.
  final double nightProgress;

  static const _dayGradient = LinearGradient(
    begin: Alignment.topCenter,
    end: Alignment.bottomCenter,
    colors: [
      Color(0xFFF6F7F4),
      Color(0xFFEDEFEC),
      Color(0xFFF0F1EC),
      Color(0xFFF3F2EB),
      Color(0xFFEEF0E4),
      Color(0xFFEBEEE1),
    ],
    stops: [0.0, 0.14, 0.30, 0.45, 0.78, 1.0],
  );

  static const _nightGradient = LinearGradient(
    begin: Alignment.topCenter,
    end: Alignment.bottomCenter,
    colors: [
      Color(0xFF1D1D1B),
      Color(0xFF22221C),
      Color(0xFF2B2C22),
    ],
    stops: [0.0, 0.52, 1.0],
  );

  @override
  Widget build(BuildContext context) {
    final baseNight = !AppColors.isLight;
    final effectiveNight = baseNight ? 1.0 : nightProgress.clamp(0.0, 1.0);
    return DecoratedBox(
      decoration: BoxDecoration(
        gradient: baseNight ? _nightGradient : _dayGradient,
      ),
      child: effectiveNight > 0.001 && !baseNight
          ? Stack(
              fit: StackFit.passthrough,
              children: [
                Positioned.fill(
                  child: IgnorePointer(
                    child: Opacity(
                      opacity: effectiveNight,
                      child: const DecoratedBox(
                        decoration: BoxDecoration(gradient: _nightGradient),
                      ),
                    ),
                  ),
                ),
                Material(type: MaterialType.transparency, child: child),
              ],
            )
          : Material(type: MaterialType.transparency, child: child),
    );
  }
}
