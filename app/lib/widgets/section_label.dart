import 'package:material_ui/material_ui.dart';

import '../l10n/v_text.dart';
import '../theme/app_colors.dart';
import '../theme/app_typography.dart';

class SectionLabel extends StatelessWidget {
  const SectionLabel(this.label, {super.key, this.trailing});

  final String label;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Container(
          width: 24,
          height: 1.5,
          decoration: BoxDecoration(
            color: AppColors.textMuted.withValues(alpha: 0.6),
            borderRadius: BorderRadius.circular(2),
          ),
        ),
        const SizedBox(width: 9),
        VText(
          label.toUpperCase(),
          style: AppTypography.ui(
            10.5,
            FontWeight.w600,
            color: AppColors.textMuted,
            letterSpacing: 1.35,
          ),
        ),
        const Spacer(),
        ?trailing,
      ],
    );
  }
}
