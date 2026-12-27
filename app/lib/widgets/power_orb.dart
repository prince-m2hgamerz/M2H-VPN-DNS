import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../l10n/app_locale.dart';
import '../l10n/v_text.dart';
import '../theme/app_colors.dart';
import '../theme/app_typography.dart';
import 'website_motion.dart';

enum PowerOrbState { idle, connecting, connected, error, paused }

class PowerOrb extends StatefulWidget {
  const PowerOrb({
    super.key,
    required this.onTap,
    required this.stateLabel,
    required this.state,
    this.interactive = true,
  });

  final VoidCallback onTap;
  final String stateLabel;
  final PowerOrbState state;
  final bool interactive;

  @override
  State<PowerOrb> createState() => _PowerOrbState();
}

class _PowerOrbState extends State<PowerOrb> {
  bool _pressed = false;

  bool get _active => widget.state == PowerOrbState.connected;
  bool get _connecting => widget.state == PowerOrbState.connecting;

  @override
  Widget build(BuildContext context) {
    final light = AppColors.isLight;
    final halo = _active
        ? [
            BoxShadow(
              color: AppColors.lemon.withValues(alpha: light ? 0.45 : 0.28),
              blurRadius: 56,
              spreadRadius: 8,
            ),
            BoxShadow(
              color: AppColors.night.withValues(alpha: light ? 0.16 : 0.42),
              blurRadius: 28,
              offset: const Offset(0, 12),
            ),
          ]
        : [
            BoxShadow(
              color: AppColors.night.withValues(alpha: light ? 0.08 : 0.34),
              blurRadius: 24,
              offset: const Offset(0, 10),
            ),
          ];

    return Semantics(
      button: true,
      enabled: widget.interactive,
      label: AppLocale.tr('Power'),
      value: AppLocale.tr(widget.stateLabel),
      child: GestureDetector(
        onTapDown: widget.interactive
            ? (_) => setState(() => _pressed = true)
            : null,
        onTapCancel: () => setState(() => _pressed = false),
        onTapUp: widget.interactive
            ? (_) {
                setState(() => _pressed = false);
                HapticFeedback.mediumImpact();
                widget.onTap();
              }
            : null,
        child: RepaintBoundary(
          child: AnimatedScale(
            scale: _pressed ? 0.95 : 1.0,
            duration: const Duration(milliseconds: 120),
            curve: kWebsiteEaseOut,
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 520),
              curve: kWebsiteEaseOut,
              width: 184,
              height: 184,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: _active ? AppColors.lemon : AppColors.heroSurface,
                border: Border.all(
                  color: _active
                      ? (light ? AppColors.night : AppColors.lemon)
                      : _connecting
                      ? AppColors.lemon
                      : AppColors.activeHairline,
                  width: _active || _connecting ? 1.8 : 1.2,
                ),
                boxShadow: halo,
              ),
              padding: const EdgeInsets.all(6),
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 520),
                curve: kWebsiteEaseOut,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: _active
                      ? AppColors.activeFill
                      : light
                      ? AppColors.paper
                      : AppColors.surface,
                  border: Border.all(
                    color: _active
                        ? AppColors.onActive.withValues(alpha: 0.14)
                        : AppColors.hairline,
                  ),
                ),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    if (_connecting)
                      SizedBox(
                        width: 28,
                        height: 28,
                        child: CircularProgressIndicator(
                          strokeWidth: 2.0,
                          color: AppColors.action,
                        ),
                      )
                    else
                      Container(
                        width: 56,
                        height: 56,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: _active
                              ? (light
                                    ? AppColors.lemon
                                    : AppColors.night.withValues(alpha: 0.14))
                              : AppColors.subtle,
                        ),
                        child: Icon(
                          Icons.power_settings_new_rounded,
                          size: 30,
                          color: _active ? AppColors.night : AppColors.ink,
                        ),
                      ),
                    const SizedBox(height: 13),
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        if (_active) ...[
                          Container(
                            width: 6,
                            height: 6,
                            decoration: BoxDecoration(
                              color: light ? AppColors.lemon : AppColors.night,
                              shape: BoxShape.circle,
                            ),
                          ),
                          const SizedBox(width: 7),
                        ],
                        AnimatedDefaultTextStyle(
                          duration: const Duration(milliseconds: 420),
                          style: AppTypography.ui(
                            10,
                            FontWeight.w700,
                            color: _active
                                ? AppColors.onActive
                                : AppColors.textSecondary,
                            letterSpacing: 2.0,
                          ),
                          child: VText(widget.stateLabel.toUpperCase()),
                        ),
                      ],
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
