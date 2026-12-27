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
      Color(0xFFF3F2EA),
      Color(0xFFEEF0E4),
      Color(0xFFEBEEE1),
      Color(0xFFF2F4EA),
    ],
    stops: [0.0, 0.14, 0.30, 0.45, 0.62, 0.78, 0.90, 1.0],
  );

  static const _nightGradient = LinearGradient(
    begin: Alignment.topCenter,
    end: Alignment.bottomCenter,
    colors: [
      Color(0xFF0B0C0B),
      Color(0xFF131410),
      Color(0xFF1D1E15),
    ],
    stops: [0.0, 0.64, 1.0],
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
