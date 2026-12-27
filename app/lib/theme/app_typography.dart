import 'package:material_ui/material_ui.dart';

import 'app_colors.dart';

abstract final class AppTypography {
  static const displayFamily = 'Figtree';
  static const uiFamily = 'Inter';
  static const monoFamily = 'JetBrainsMono';

  static TextStyle display(
    double size,
    FontWeight weight, {
    Color? color,
    double? height,
    double? letterSpacing,
  }) {
    return TextStyle(
      fontFamily: displayFamily,
      fontSize: size,
      fontWeight: weight,
      fontVariations: <FontVariation>[
        FontVariation('wght', weight.value.toDouble()),
      ],
      color: color ?? AppColors.ink,
      height: height ?? 1.04,
      letterSpacing: letterSpacing ?? (-0.035 * size),
    );
  }

  static TextStyle ui(
    double size,
    FontWeight weight, {
    Color? color,
    double? height,
    double? letterSpacing,
  }) {
    final isHeadline = size >= 20;
    return TextStyle(
      fontFamily: isHeadline ? displayFamily : uiFamily,
      fontSize: size,
      fontWeight: weight,
      fontVariations: <FontVariation>[
        FontVariation('wght', weight.value.toDouble()),
      ],
      color: color ?? AppColors.ink,
      height: height,
      letterSpacing: letterSpacing,
    );
  }

  static TextStyle mono({
    double size = 13,
    FontWeight weight = FontWeight.w500,
    Color? color,
    double? letterSpacing,
    double? height,
  }) {
    return TextStyle(
      fontFamily: monoFamily,
      fontSize: size,
      fontWeight: weight,
      fontVariations: <FontVariation>[
        FontVariation('wght', weight.value.toDouble()),
      ],
      fontFeatures: const <FontFeature>[FontFeature.tabularFigures()],
      color: color ?? AppColors.ink,
      letterSpacing: letterSpacing,
      height: height ?? 1.25,
    );
  }

  static TextTheme textTheme() {
    return TextTheme(
      displayLarge: display(56, FontWeight.w500, height: 1.0, letterSpacing: -1.9),
      displayMedium: display(42, FontWeight.w500, height: 1.03, letterSpacing: -1.4),
      headlineLarge: display(32, FontWeight.w500, height: 1.05, letterSpacing: -1.1),
      headlineMedium: display(26, FontWeight.w500, height: 1.1, letterSpacing: -0.8),
      headlineSmall: display(22, FontWeight.w500, height: 1.14, letterSpacing: -0.6),
      titleLarge: display(19, FontWeight.w600, height: 1.18, letterSpacing: -0.4),
      titleMedium: ui(16, FontWeight.w600),
      titleSmall: ui(14, FontWeight.w600, color: AppColors.textSecondary),
      bodyLarge: ui(15.5, FontWeight.w400, height: 1.55),
      bodyMedium: ui(
        14,
        FontWeight.w400,
        height: 1.5,
        color: AppColors.textSecondary,
      ),
      bodySmall: ui(
        12.5,
        FontWeight.w400,
        height: 1.45,
        color: AppColors.textMuted,
      ),
      labelLarge: ui(13, FontWeight.w600, letterSpacing: 0.1),
      labelMedium: ui(
        11,
        FontWeight.w600,
        letterSpacing: 1.3,
        color: AppColors.textSecondary,
      ),
      labelSmall: ui(
        10,
        FontWeight.w600,
        letterSpacing: 1.4,
        color: AppColors.textMuted,
      ),
    );
  }
}
