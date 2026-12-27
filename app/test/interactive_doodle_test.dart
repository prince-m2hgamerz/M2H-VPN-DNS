import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:m2h_vpn_dns/widgets/interactive_doodle_layer.dart';
import 'package:m2h_vpn_dns/widgets/website_doodles.dart';

void main() {
  testWidgets(
    'InteractiveDoodleLayer renders all project doodles and supports dragging without blocking center UI',
    (tester) async {
      var centerTapped = false;

      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SizedBox(
              width: 900,
              height: 700,
              child: InteractiveDoodleLayer(
                active: true,
                motion: true,
                child: Center(
                  child: ElevatedButton(
                    onPressed: () => centerTapped = true,
                    child: const Text('Connect'),
                  ),
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byType(WebsiteDoodle), findsNWidgets(11));

      await tester.tap(find.text('Connect'));
      expect(centerTapped, isTrue);

      final firstDoodle = find.byType(WebsiteDoodle).first;
      final before = tester.getCenter(firstDoodle);
      await tester.drag(firstDoodle, const Offset(80, 60));
      await tester.pumpAndSettle();
      final after = tester.getCenter(firstDoodle);

      expect(after.dx, greaterThan(before.dx));
      expect(after.dy, greaterThan(before.dy));
    },
  );
}
