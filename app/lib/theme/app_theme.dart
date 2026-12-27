import 'package:material_ui/material_ui.dart';

import 'app_colors.dart';
import 'app_typography.dart';

ThemeData buildAppTheme() {
  final scheme = ColorScheme(
    brightness: AppColors.isLight ? Brightness.light : Brightness.dark,
    primary: AppColors.activeFill,
    onPrimary: AppColors.onActive,
    secondary: AppColors.action,
    onSecondary: AppColors.onActive,
    tertiary: AppColors.accent,
    onTertiary: AppColors.night,
    error: AppColors.alert,
    onError: AppColors.onActive,
    surface: AppColors.canvas,
    onSurface: AppColors.ink,
  );

  final base = ThemeData(
    useMaterial3: true,
    brightness: scheme.brightness,
    colorScheme: scheme,
    scaffoldBackgroundColor: AppColors.canvas,
    canvasColor: AppColors.canvas,
    splashFactory: InkSparkle.splashFactory,
  );

  return base.copyWith(
    textTheme: AppTypography.textTheme().apply(
      bodyColor: AppColors.ink,
      displayColor: AppColors.ink,
    ),
    iconTheme: IconThemeData(color: AppColors.ink, size: 20),
    dividerTheme: DividerThemeData(
      color: AppColors.rule,
      thickness: 1,
      space: 1,
    ),
    switchTheme: SwitchThemeData(
      thumbColor: WidgetStateProperty.resolveWith((states) {
        if (states.contains(WidgetState.selected)) {
          return AppColors.isLight ? AppColors.paper : AppColors.night;
        }
        return AppColors.textSecondary;
      }),
      trackColor: WidgetStateProperty.resolveWith((states) {
        if (states.contains(WidgetState.selected)) {
          return AppColors.isLight ? AppColors.olive : AppColors.accent;
        }
        return AppColors.subtle;
      }),
      trackOutlineColor: WidgetStateProperty.resolveWith((states) {
        if (states.contains(WidgetState.selected)) {
          return AppColors.isLight ? AppColors.olive : AppColors.accent;
        }
        return AppColors.activeHairline;
      }),
      overlayColor: WidgetStateProperty.all(
        AppColors.accent.withValues(alpha: 0.16),
      ),
    ),
    progressIndicatorTheme: ProgressIndicatorThemeData(
      color: AppColors.action,
      linearTrackColor: AppColors.subtle,
      circularTrackColor: AppColors.subtle,
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: AppColors.isLight ? AppColors.night : AppColors.cream,
      contentTextStyle: AppTypography.ui(
        13,
        FontWeight.w500,
        color: AppColors.isLight ? AppColors.cream : AppColors.night,
      ),
      actionTextColor: AppColors.accent,
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
        side: BorderSide(color: AppColors.hairline),
      ),
    ),
    tooltipTheme: TooltipThemeData(
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: AppColors.activeHairline),
      ),
      textStyle: AppTypography.ui(12, FontWeight.w500),
    ),
    textSelectionTheme: TextSelectionThemeData(
      cursorColor: AppColors.ink,
      selectionColor: AppColors.accent.withValues(alpha: 0.45),
      selectionHandleColor: AppColors.ink,
    ),
    scrollbarTheme: ScrollbarThemeData(
      thumbColor: WidgetStateProperty.all(
        AppColors.textMuted.withValues(alpha: 0.45),
      ),
      radius: const Radius.circular(8),
      thickness: WidgetStateProperty.all(4.5),
    ),
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: AppColors.surface,
      surfaceTintColor: Colors.transparent,
      modalBarrierColor: const Color(0x881D1D1B),
    ),
  );
}
