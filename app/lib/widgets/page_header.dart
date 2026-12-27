import 'package:material_ui/material_ui.dart';

import '../l10n/v_text.dart';
import '../theme/app_colors.dart';
import '../theme/app_typography.dart';
import 'website_motion.dart';

class PageHeader extends StatelessWidget {
  const PageHeader({
    super.key,
    required this.eyebrow,
    required this.title,
    required this.subtitle,
    this.trailing,
  });

  final String eyebrow;
  final String title;
  final String subtitle;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              WebsiteEyebrow(eyebrow),
              const SizedBox(height: 12),
              VText(
                title,
                style: AppTypography.display(
                  30,
                  FontWeight.w500,
                  color: AppColors.ink,
                  height: 1.04,
                  letterSpacing: -1.05,
                ),
              ),
              const SizedBox(height: 8),
              VText(
                subtitle,
                style: AppTypography.ui(
                  13.5,
                  FontWeight.w400,
                  color: AppColors.textSecondary,
                  height: 1.5,
                ),
              ),
            ],
          ),
        ),
        if (trailing != null) ...<Widget>[const SizedBox(width: 16), trailing!],
      ],
    );
  }
}
