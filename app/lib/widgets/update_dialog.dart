import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../core/app_update_controller.dart';
import '../l10n/v_text.dart';
import '../theme/app_colors.dart';
import '../theme/app_typography.dart';
import 'glass_button.dart';
import 'glass_panel.dart';

Future<void> showUpdateDialog(BuildContext context) {
  return showDialog<void>(
    context: context,
    barrierDismissible: false,
    barrierColor: Colors.black.withValues(alpha: 0.65),
    builder: (_) => const _AppUpdateDialog(),
  );
}

class _AppUpdateDialog extends StatelessWidget {
  const _AppUpdateDialog();

  String _formatSize(int bytes) {
    if (bytes <= 0) return '—';
    return '${(bytes / (1024 * 1024)).toStringAsFixed(1)} MB';
  }

  @override
  Widget build(BuildContext context) {
    final updater = context.watch<AppUpdateController>();
    final release = updater.availableRelease;
    if (release == null) {
      return const SizedBox.shrink();
    }

    final phase = updater.phase;
    final downloading = phase == UpdatePhase.downloading;
    final verifying = phase == UpdatePhase.verifying;
    final needsPerm = phase == UpdatePhase.needsInstallPermission;
    final opened = phase == UpdatePhase.installerOpened;
    final isError = phase == UpdatePhase.error;
    final light = AppColors.isLight;

    return PopScope(
      canPop: !updater.isBusy,
      onPopInvokedWithResult: (didPop, _) {
        if (didPop) {
          updater.dismissPopupForNow();
        }
      },
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 420),
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Material(
              color: Colors.transparent,
              child: GlassPanel(
                padding: const EdgeInsets.all(20),
                radius: 26,
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Container(
                          width: 40,
                          height: 40,
                          decoration: BoxDecoration(
                            color: AppColors.lemon,
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(
                              color: AppColors.night.withValues(alpha: 0.16),
                            ),
                          ),
                          child: const Icon(
                            Icons.system_update_rounded,
                            size: 20,
                            color: AppColors.night,
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              VText(
                                'Update available',
                                style: AppTypography.ui(
                                  16,
                                  FontWeight.w700,
                                  color: AppColors.ink,
                                ),
                              ),
                              const SizedBox(height: 2),
                              VText(
                                'v${updater.currentVersion} -> v${release.version} · ${_formatSize(release.apkSizeBytes)}',
                                style: AppTypography.mono(
                                  size: 11,
                                  color: AppColors.textSecondary,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    if (release.changelog.isNotEmpty)
                      ConstrainedBox(
                        constraints: const BoxConstraints(maxHeight: 190),
                        child: Container(
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: light
                                ? AppColors.paper.withValues(alpha: 0.8)
                                : AppColors.subtle,
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(color: AppColors.hairline),
                          ),
                          child: SingleChildScrollView(
                            child: Text(
                              release.changelog
                                  .replaceAll('### ', '')
                                  .replaceAll('**', ''),
                              style: AppTypography.ui(
                                11.5,
                                FontWeight.w400,
                                color: AppColors.textSecondary,
                                height: 1.45,
                              ),
                            ),
                          ),
                        ),
                      ),
                    if (downloading) ...[
                      const SizedBox(height: 14),
                      ClipRRect(
                        borderRadius: BorderRadius.circular(999),
                        child: LinearProgressIndicator(
                          value: updater.totalBytes > 0
                              ? updater.progress
                              : null,
                          minHeight: 7,
                          backgroundColor: AppColors.hairline,
                          color: light ? AppColors.night : AppColors.lemon,
                        ),
                      ),
                      const SizedBox(height: 8),
                      VText(
                        'Downloading ${_formatSize(updater.downloadedBytes)} / ${_formatSize(updater.totalBytes)} (${(updater.progress * 100).round()}%)',
                        style: AppTypography.mono(
                          size: 10.5,
                          color: AppColors.textSecondary,
                        ),
                      ),
                    ] else if (verifying) ...[
                      const SizedBox(height: 14),
                      Row(
                        children: [
                          const SizedBox(
                            width: 14,
                            height: 14,
                            child: CircularProgressIndicator(strokeWidth: 1.8),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: VText(
                              'Verifying SHA-256 & release signature…',
                              style: AppTypography.ui(
                                11.5,
                                FontWeight.w500,
                                color: AppColors.ink,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ] else if (needsPerm) ...[
                      const SizedBox(height: 12),
                      _UpdateStatusNote(
                        color: AppColors.caution,
                        text: updater.errorMessage,
                      ),
                    ] else if (opened) ...[
                      const SizedBox(height: 12),
                      _UpdateStatusNote(
                        color: AppColors.live,
                        text:
                            'Android package installer launched. Confirm installation to finish updating.',
                      ),
                    ] else if (isError) ...[
                      const SizedBox(height: 12),
                      _UpdateStatusNote(
                        color: AppColors.alert,
                        text: updater.errorMessage,
                      ),
                    ],
                    const SizedBox(height: 16),
                    Row(
                      children: [
                        if (downloading)
                          Expanded(
                            child: GlassButton(
                              label: 'Cancel',
                              onPressed: updater.cancelDownload,
                            ),
                          )
                        else ...[
                          Expanded(
                            child: GlassButton(
                              label: opened ? 'Close' : 'Later',
                              onPressed: verifying
                                  ? null
                                  : () {
                                      updater.dismissPopupForNow();
                                      Navigator.of(context).pop();
                                    },
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            flex: 2,
                            child: GlassButton(
                              label: needsPerm
                                  ? 'Install APK'
                                  : isError
                                  ? 'Retry Update'
                                  : opened
                                  ? 'Re-open Installer'
                                  : 'Update Now',
                              icon: Icons.download_rounded,
                              variant: GlassButtonVariant.primary,
                              busy: verifying,
                              onPressed: verifying
                                  ? null
                                  : () => updater.startUpdate(),
                            ),
                          ),
                        ],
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

class _UpdateStatusNote extends StatelessWidget {
  const _UpdateStatusNote({required this.color, required this.text});

  final Color color;
  final String text;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: color.withValues(alpha: 0.36)),
      ),
      child: Text(
        text,
        style: AppTypography.ui(
          11,
          FontWeight.w500,
          color: AppColors.ink,
          height: 1.4,
        ),
      ),
    );
  }
}
