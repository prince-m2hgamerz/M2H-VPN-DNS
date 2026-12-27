import 'package:material_ui/material_ui.dart';

import '../l10n/app_locale.dart';
import '../l10n/v_text.dart';
import '../theme/app_colors.dart';
import '../theme/app_typography.dart';
import 'website_motion.dart';

enum GlassButtonVariant { primary, quiet, danger }

class GlassButton extends StatelessWidget {
  const GlassButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.icon,
    this.variant = GlassButtonVariant.quiet,
    this.busy = false,
    this.expand = false,
  });

  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;
  final GlassButtonVariant variant;
  final bool busy;
  final bool expand;

  @override
  Widget build(BuildContext context) {
    final enabled = onPressed != null && !busy;
    final Color background;
    final Color foreground;
    final Color borderColor;
    switch (variant) {
      case GlassButtonVariant.primary:
        background = AppColors.isLight ? AppColors.olive : AppColors.lemon;
        foreground = AppColors.isLight ? AppColors.cream : AppColors.night;
        borderColor = background;
      case GlassButtonVariant.danger:
        background = AppColors.alert.withValues(alpha: 0.14);
        foreground = AppColors.ink;
        borderColor = AppColors.activeHairline;
      case GlassButtonVariant.quiet:
        background = AppColors.isLight ? AppColors.sage : AppColors.subtle;
        foreground = AppColors.ink;
        borderColor = AppColors.isLight
            ? const Color(0x85FFFFFF)
            : AppColors.activeHairline;
    }

    return Opacity(
      opacity: enabled ? 1 : 0.45,
      child: TactileScale(
        enabled: enabled,
        child: Material(
          color: Colors.transparent,
          child: InkWell(
            onTap: enabled ? onPressed : null,
            borderRadius: BorderRadius.circular(999),
            splashColor: AppColors.accent.withValues(alpha: 0.24),
            highlightColor: AppColors.accent.withValues(alpha: 0.10),
            child: Ink(
              decoration: BoxDecoration(
                color: background,
                borderRadius: BorderRadius.circular(999),
                border: Border.all(color: borderColor),
                boxShadow: variant == GlassButtonVariant.primary
                    ? [
                        BoxShadow(
                          color: AppColors.night.withValues(
                            alpha: AppColors.isLight ? 0.18 : 0.30,
                          ),
                          blurRadius: 12,
                          offset: const Offset(0, 4),
                        ),
                      ]
                    : null,
              ),
              child: Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 18,
                  vertical: 12,
                ),
                child: Row(
                  mainAxisSize: expand ? MainAxisSize.max : MainAxisSize.min,
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    if (busy)
                      SizedBox(
                        width: 14,
                        height: 14,
                        child: CircularProgressIndicator(
                          strokeWidth: 1.7,
                          color: foreground,
                        ),
                      )
                    else if (icon != null)
                      Icon(icon, size: 16, color: foreground),
                    if (icon != null || busy) const SizedBox(width: 8),
                    Flexible(
                      child: VText(
                        label,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: AppTypography.ui(
                          13,
                          FontWeight.w600,
                          color: foreground,
                        ),
                      ),
                    ),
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

class GlassIconButton extends StatelessWidget {
  const GlassIconButton({
    super.key,
    required this.icon,
    required this.onPressed,
    required this.tooltip,
    this.busy = false,
    this.size = 38,
  });

  final IconData icon;
  final VoidCallback? onPressed;
  final String tooltip;
  final bool busy;
  final double size;

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: AppLocale.tr(tooltip),
      child: TactileScale(
        enabled: onPressed != null && !busy,
        child: Material(
          color: Colors.transparent,
          shape: const CircleBorder(),
          child: InkWell(
            onTap: onPressed,
            customBorder: const CircleBorder(),
            splashColor: AppColors.accent.withValues(alpha: 0.25),
            child: Container(
              width: size,
              height: size,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: AppColors.isLight
                    ? AppColors.paper.withValues(alpha: 0.72)
                    : AppColors.subtle,
                border: Border.all(color: AppColors.activeHairline),
              ),
              child: busy
                  ? Center(
                      child: SizedBox(
                        width: 14,
                        height: 14,
                        child: CircularProgressIndicator(
                          strokeWidth: 1.6,
                          color: AppColors.ink,
                        ),
                      ),
                    )
                  : Icon(
                      icon,
                      size: 17,
                      color: onPressed == null
                          ? AppColors.textMuted
                          : AppColors.ink,
                    ),
            ),
          ),
        ),
      ),
    );
  }
}
