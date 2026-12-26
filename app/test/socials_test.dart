import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'package:m2h_vpn_dns/core/social_links.dart';
import 'package:m2h_vpn_dns/l10n/app_locale.dart';
import 'package:m2h_vpn_dns/theme/app_colors.dart';
import 'package:m2h_vpn_dns/theme/app_theme.dart';
import 'package:m2h_vpn_dns/widgets/connect_hub.dart';
import 'package:m2h_vpn_dns/widgets/socials_sheet.dart';

Future<void> _pump(
  WidgetTester tester,
  Size size,
  Widget child, {
  bool dari = false,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  AppLocale.set(dari ? 'fa_AF' : 'en');
  await tester.pumpWidget(
    MaterialApp(
      theme: buildAppTheme(),
      home: Directionality(
        textDirection: dari ? TextDirection.rtl : TextDirection.ltr,
        child: Scaffold(
          backgroundColor: AppColors.canvas,
          body: Center(child: child),
        ),
      ),
    ),
  );
  await tester.pump();
}

void _expectNoBannedHues(WidgetTester tester) {
  for (final richText in tester.widgetList<RichText>(find.byType(RichText))) {
    richText.text.visitChildren((child) {
      if (child is TextSpan) {
        final color = child.style?.color;
        if (color != null) {
          final hsl = HSLColor.fromColor(color);
          if (hsl.saturation >= 0.25) {
            expect(hsl.hue >= 250 && hsl.hue <= 300, isFalse);
          }
        }
      }
      return true;
    });
  }
}

void main() {
  tearDown(() {
    AppLocale.set('en');
    AppColors.setLight(false);
  });

  test('registry keeps the exact four official M.2.H links', () {
    expect(SocialLinks.all.length, 4);
    expect(
      SocialLinks.all.map((link) => link.platform).toList(),
      [
        SocialPlatform.github,
        SocialPlatform.telegram,
        SocialPlatform.instagram,
        SocialPlatform.email,
      ],
    );
    SocialLink by(SocialPlatform platform) =>
        SocialLinks.all.firstWhere((link) => link.platform == platform);
    expect(by(SocialPlatform.github).name, 'GitHub');
    expect(by(SocialPlatform.github).handle, '@prince-m2hgamerz');
    expect(by(SocialPlatform.github).url, 'https://github.com/prince-m2hgamerz');
    expect(by(SocialPlatform.telegram).name, 'Telegram');
    expect(by(SocialPlatform.telegram).handle, '@m2hgamerz');
    expect(by(SocialPlatform.telegram).url, 'https://t.me/m2hgamerz');
    expect(by(SocialPlatform.instagram).name, 'Instagram');
    expect(by(SocialPlatform.instagram).handle, '@m2hgamerz');
    expect(by(SocialPlatform.instagram).url, 'https://instagram.com/m2hgamerz');
    expect(by(SocialPlatform.email).name, 'Email');
    expect(by(SocialPlatform.email).handle, 'help@m2hwebsolution.in');
    expect(by(SocialPlatform.email).url, 'mailto:help@m2hwebsolution.in');
    for (final link in SocialLinks.all) {
      expect(isAllowedSocialUrl(link.url), isTrue, reason: link.url);
    }
  });

  test('open-social validation allows only https and mailto links', () {
    expect(isAllowedSocialUrl('https://instagram.com/m2hgamerz'), isTrue);
    expect(isAllowedSocialUrl('mailto:help@m2hwebsolution.in'), isTrue);
    expect(isAllowedSocialUrl('http://example.com'), isFalse);
    expect(isAllowedSocialUrl('javascript:alert(1)'), isFalse);
    expect(isAllowedSocialUrl('file:///etc/passwd'), isFalse);
    expect(isAllowedSocialUrl('intent://scan/#Intent;scheme=zxing;end'), isFalse);
    expect(isAllowedSocialUrl('https://'), isFalse);
    expect(isAllowedSocialUrl('mailto:not-an-address'), isFalse);
    expect(isAllowedSocialUrl(''), isFalse);
  });

  group('socials sheet', () {
    const sizes = [
      Size(360, 800),
      Size(412, 915),
      Size(840, 600),
      Size(1280, 800),
    ];

    for (final size in sizes) {
      for (final dari in [false, true]) {
        final label =
            '${size.width.toInt()}x${size.height.toInt()} '
            '${dari ? 'Dari' : 'English'}';
        testWidgets('renders all four platforms at $label', (tester) async {
          await _pump(
            tester,
            size,
            SizedBox(
              width: size.width > 600 ? 440 : size.width,
              child: SocialsSheet(opener: (url) async => true),
            ),
            dari: dari,
          );
          for (final link in SocialLinks.all) {
            expect(find.text(link.name), findsOneWidget);
          }
          expect(find.text('@prince-m2hgamerz'), findsOneWidget);
          expect(
            find.text(AppLocale.isolateTelemetry('help@m2hwebsolution.in')),
            findsOneWidget,
          );
          final heading = AppLocale.tr('Connect & Follow');
          expect(find.text(heading), findsOneWidget);
          if (dari) {
            expect(find.textContaining('Connect & Follow'), findsNothing);
            expect(find.textContaining('Official channels'), findsNothing);
          }
          expect(tester.takeException(), isNull);
          _expectNoBannedHues(tester);
        });
      }
    }

    testWidgets('every platform card opens its exact URL', (tester) async {
      final tapped = <String>[];
      await _pump(
        tester,
        const Size(412, 915),
        SizedBox(
          width: 412,
          child: SocialsSheet(
            opener: (url) async {
              tapped.add(url);
              return true;
            },
          ),
        ),
      );
      for (final link in SocialLinks.all) {
        final card = find.byKey(Key('socialCard_${link.platform.name}'));
        await tester.ensureVisible(card);
        await tester.pump();
        await tester.tap(card, warnIfMissed: false);
        await tester.pump();
      }
      expect(tapped, SocialLinks.all.map((link) => link.url).toList());
    });
  });

  testWidgets('dashboard socials button opens the sheet', (tester) async {
    AppLocale.set('en');
    AppColors.setLight(false);
    await tester.pumpWidget(
      MaterialApp(
        theme: buildAppTheme(),
        home: const Scaffold(body: Center(child: ConnectHubButton())),
      ),
    );
    await tester.tap(find.byKey(const Key('connectHubButton')));
    await tester.pumpAndSettle();
    expect(find.text('Connect & Follow'), findsOneWidget);
    for (final link in SocialLinks.all) {
      expect(find.text(link.name), findsOneWidget);
    }
    expect(find.byKey(const Key('socialsSheetClose')), findsOneWidget);
  });
}
