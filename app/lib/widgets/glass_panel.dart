import 'dart:ui';

import 'package:material_ui/material_ui.dart';

import '../theme/app_colors.dart';

class GlassPanel extends StatelessWidget {
  const GlassPanel({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(20),
    this.radius = 24,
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
            ? AppColors.surface
            : AppColors.surface);
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: radius > 0 ? borderRadius : null,
        boxShadow: radius > 0
            ? [
                BoxShadow(
                  color: AppColors.night.withValues(
                    alpha: light ? (elevated ? 0.12 : 0.04) : 0.30,
                  ),
                  blurRadius: elevated ? 32 : 12,
                  offset: Offset(0, elevated ? 14 : 4),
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
                      : light
                      ? const Color(0x85FFFFFF)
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
            sigmaX: 12,
            sigmaY: 12,
            tileMode: TileMode.clamp,
          ),
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: AppColors.dockSurface,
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
