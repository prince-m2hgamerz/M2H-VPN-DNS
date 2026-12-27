import 'dart:ui';

import 'package:material_ui/material_ui.dart';

import '../theme/app_colors.dart';

class GlassPanel extends StatelessWidget {
  const GlassPanel({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(20),
    this.radius = 22,
    this.blurSigma = 0,
    this.tint,
    this.border,
    this.clipBehavior = Clip.antiAlias,
    this.elevated = false,
  });

  final Widget child;
  final EdgeInsetsGeometry padding;
  final double radius;
  final double blurSigma;
  final Color? tint;
  final BoxBorder? border;
  final Clip clipBehavior;
  final bool elevated;

  @override
  Widget build(BuildContext context) {
    final borderRadius = BorderRadius.circular(radius);
    final light = AppColors.isLight;
    final resolvedTint = tint ??
        (elevated
            ? AppColors.heroSurface
            : light
            ? AppColors.paper.withValues(alpha: 0.78)
            : AppColors.surface);
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: radius > 0 ? borderRadius : null,
        boxShadow: radius > 0
            ? [
                BoxShadow(
                  color: AppColors.night.withValues(
                    alpha: light ? (elevated ? 0.14 : 0.06) : 0.30,
                  ),
                  blurRadius: elevated ? 32 : 18,
                  offset: Offset(0, elevated ? 16 : 8),
                ),
              ]
            : null,
      ),
      child: ClipRRect(
        borderRadius: borderRadius,
        clipBehavior: clipBehavior,
        child: DecoratedBox(
          decoration: BoxDecoration(
            color: resolvedTint,
            borderRadius: radius > 0 ? borderRadius : null,
            border:
                border ??
                Border.all(
                  color: elevated
                      ? AppColors.activeHairline
                      : AppColors.hairline,
                  width: 1,
                ),
          ),
          child: Padding(padding: padding, child: child),
        ),
      ),
    );
  }
}

class GlassChrome extends StatelessWidget {
  const GlassChrome({
    super.key,
    required this.child,
    this.radius = 999,
    this.padding = EdgeInsets.zero,
  });

  final Widget child;
  final double radius;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) {
    final borderRadius = BorderRadius.circular(radius);
    final light = AppColors.isLight;
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: borderRadius,
        boxShadow: [
          BoxShadow(
            color: AppColors.night.withValues(alpha: light ? 0.10 : 0.38),
            blurRadius: 24,
            offset: const Offset(0, 10),
          ),
        ],
      ),
      child: ClipRRect(
        borderRadius: borderRadius,
        clipBehavior: Clip.antiAlias,
        child: BackdropFilter(
          filter: ImageFilter.blur(
            sigmaX: 18,
            sigmaY: 18,
            tileMode: TileMode.clamp,
          ),
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: light
                  ? AppColors.paper.withValues(alpha: 0.78)
                  : AppColors.night.withValues(alpha: 0.76),
              borderRadius: borderRadius,
              border: Border.all(
                color: light
                    ? AppColors.activeHairline
                    : AppColors.cream.withValues(alpha: 0.14),
                width: 1,
              ),
            ),
            child: Padding(padding: padding, child: child),
          ),
        ),
      ),
    );
  }
}
