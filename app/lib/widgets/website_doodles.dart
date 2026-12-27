import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../theme/app_colors.dart';

enum WebsiteDoodleKind {
  internet,
  vpn,
  dns,
  cloud,
  server,
  book,
  security,
  keys,
  shield,
  mobile,
  laptop,
  shieldKey,
  key,
  lock,
  globe,
  wifi,
  route,
  star,
  seal,
}

class WebsiteDoodle extends StatelessWidget {
  const WebsiteDoodle({
    super.key,
    required this.kind,
    this.size = 44,
    this.inkColor,
    this.accentColor = AppColors.lemon,
    this.paperFillColor,
    this.paperFill = false,
    this.opacity = 1.0,
  });

  final WebsiteDoodleKind kind;
  final double size;
  final Color? inkColor;
  final Color accentColor;
  final Color? paperFillColor;
  final bool paperFill;
  final double opacity;

  @override
  Widget build(BuildContext context) {
    final Widget painter = SizedBox(
      width: size,
      height: size,
      child: CustomPaint(
        painter: _WebsiteDoodlePainter(
          kind: kind,
          ink: inkColor ?? AppColors.ink,
          accent: accentColor,
          paper: paperFill
              ? (paperFillColor ?? AppColors.paper.withValues(alpha: 0.92))
              : Colors.transparent,
        ),
      ),
    );
    if (opacity >= 0.999) {
      return painter;
    }
    return Opacity(opacity: opacity.clamp(0.0, 1.0), child: painter);
  }
}

class _WebsiteDoodlePainter extends CustomPainter {
  const _WebsiteDoodlePainter({
    required this.kind,
    required this.ink,
    required this.accent,
    required this.paper,
  });

  final WebsiteDoodleKind kind;
  final Color ink;
  final Color accent;
  final Color paper;

  @override
  void paint(Canvas canvas, Size size) {
    final scale = size.shortestSide / 64.0;
    canvas.save();
    canvas.scale(scale, scale);

    final stroke = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.6
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round
      ..color = ink;

    final fill = Paint()
      ..style = PaintingStyle.fill
      ..color = accent;

    final bodyFill = Paint()
      ..style = PaintingStyle.fill
      ..color = paper;

    switch (kind) {
      case WebsiteDoodleKind.shield:
        _paintShield(canvas, stroke, fill, bodyFill);
      case WebsiteDoodleKind.shieldKey:
        _paintShieldKey(canvas, stroke, fill, bodyFill);
      case WebsiteDoodleKind.keys:
      case WebsiteDoodleKind.key:
        _paintKey(canvas, stroke, fill, bodyFill);
      case WebsiteDoodleKind.security:
      case WebsiteDoodleKind.lock:
        _paintLock(canvas, stroke, fill, bodyFill);
      case WebsiteDoodleKind.internet:
      case WebsiteDoodleKind.globe:
        _paintGlobe(canvas, stroke, fill, bodyFill);
      case WebsiteDoodleKind.vpn:
        _paintVpn(canvas, stroke, fill, bodyFill);
      case WebsiteDoodleKind.dns:
        _paintDns(canvas, stroke, fill, bodyFill);
      case WebsiteDoodleKind.cloud:
        _paintCloud(canvas, stroke, fill, bodyFill);
      case WebsiteDoodleKind.book:
        _paintBook(canvas, stroke, fill, bodyFill);
      case WebsiteDoodleKind.mobile:
        _paintMobile(canvas, stroke, fill, bodyFill);
      case WebsiteDoodleKind.laptop:
        _paintLaptop(canvas, stroke, fill, bodyFill);
      case WebsiteDoodleKind.wifi:
        _paintWifi(canvas, stroke, fill);
      case WebsiteDoodleKind.server:
        _paintServer(canvas, stroke, fill, bodyFill);
      case WebsiteDoodleKind.route:
        _paintRoute(canvas, stroke, fill, bodyFill);
      case WebsiteDoodleKind.star:
        _paintStar(canvas, stroke, fill);
      case WebsiteDoodleKind.seal:
        _paintSeal(canvas, stroke, fill);
    }

    canvas.restore();
  }

  Path _shieldOutline() {
    return Path()
      ..moveTo(32, 6.5)
      ..cubicTo(39, 11, 45.5, 12.8, 53, 13.3)
      ..cubicTo(53.6, 29.7, 48.9, 45, 32, 57)
      ..cubicTo(15.1, 45, 10.4, 29.7, 11, 13.3)
      ..cubicTo(18.5, 12.8, 25, 11, 32, 6.5)
      ..close();
  }

  void _paintShield(
    Canvas canvas,
    Paint stroke,
    Paint fill,
    Paint bodyFill,
  ) {
    final p = _shieldOutline();
    if (paper.a > 0) canvas.drawPath(p, bodyFill);
    canvas.drawPath(p, stroke);
    final check = Path()
      ..moveTo(22.5, 31.5)
      ..quadraticBezierTo(26.5, 35.8, 30.5, 39.8)
      ..quadraticBezierTo(36, 32.5, 42.5, 24.8);
    canvas.drawPath(check, Paint.from(stroke)..strokeWidth = 3.1);
    canvas.drawCircle(const Offset(46.5, 17.5), 3.3, fill);
    canvas.drawCircle(
      const Offset(46.5, 17.5),
      3.3,
      Paint.from(stroke)..strokeWidth = 2.0,
    );
  }

  void _paintShieldKey(
    Canvas canvas,
    Paint stroke,
    Paint fill,
    Paint bodyFill,
  ) {
    final p = _shieldOutline();
    if (paper.a > 0) canvas.drawPath(p, bodyFill);
    canvas.drawPath(p, Paint.from(stroke)..strokeWidth = 2.4);
    canvas.drawCircle(const Offset(32, 27.5), 8.5, fill);
    canvas.drawCircle(
      const Offset(32, 27.5),
      8.5,
      Paint.from(stroke)..strokeWidth = 2.4,
    );
    canvas.drawLine(const Offset(32, 26.5), const Offset(32, 38), stroke);
    canvas.drawLine(
      const Offset(8.5, 52.5),
      const Offset(22.5, 53.0),
      Paint.from(stroke)
        ..strokeWidth = 2.0
        ..color = ink.withValues(alpha: 0.6),
    );
    canvas.drawLine(
      const Offset(42, 55.0),
      const Offset(55, 54.5),
      Paint.from(stroke)
        ..strokeWidth = 2.0
        ..color = ink.withValues(alpha: 0.6),
    );
  }

  void _paintKey(
    Canvas canvas,
    Paint stroke,
    Paint fill,
    Paint bodyFill,
  ) {
    canvas.drawCircle(const Offset(19.5, 22.5), 10.5, fill);
    canvas.drawCircle(const Offset(19.5, 22.5), 10.5, stroke);
    if (paper.a > 0) canvas.drawCircle(const Offset(19.5, 22.5), 4.2, bodyFill);
    canvas.drawCircle(const Offset(19.5, 22.5), 4.2, stroke);
    canvas.drawLine(const Offset(27.5, 30.5), const Offset(52, 55), stroke);
    canvas.drawLine(const Offset(44, 47), const Offset(50, 40.8), stroke);
    canvas.drawLine(const Offset(50, 53), const Offset(55.5, 47.4), stroke);
  }

  void _paintLock(
    Canvas canvas,
    Paint stroke,
    Paint fill,
    Paint bodyFill,
  ) {
    final shackle = Path()
      ..moveTo(21.5, 28)
      ..lineTo(21.5, 20.5)
      ..cubicTo(21.5, 13.5, 26, 10, 32, 10)
      ..cubicTo(38, 10, 42.5, 13.5, 42.5, 20.5)
      ..lineTo(42.5, 28);
    canvas.drawPath(shackle, stroke);
    final body = RRect.fromRectAndRadius(
      const Rect.fromLTWH(14, 28, 36, 27),
      const Radius.circular(8),
    );
    if (paper.a > 0) canvas.drawRRect(body, bodyFill);
    canvas.drawRRect(body, stroke);
    canvas.drawCircle(const Offset(32, 39), 4.2, fill);
    canvas.drawCircle(const Offset(32, 39), 4.2, stroke);
    canvas.drawLine(const Offset(32, 43.2), const Offset(32, 49), stroke);
  }

  void _paintGlobe(
    Canvas canvas,
    Paint stroke,
    Paint fill,
    Paint bodyFill,
  ) {
    if (paper.a > 0) canvas.drawCircle(const Offset(32, 32), 23, bodyFill);
    canvas.drawCircle(const Offset(32, 32), 23, stroke);
    canvas.drawArc(
      const Rect.fromLTWH(22.2, 9, 19.6, 46),
      0,
      math.pi * 2,
      false,
      stroke,
    );
    final lat1 = Path()
      ..moveTo(10.5, 25.5)
      ..quadraticBezierTo(32, 30, 53.5, 24.5);
    final lat2 = Path()
      ..moveTo(9.5, 39)
      ..quadraticBezierTo(32, 35, 54.5, 39.6);
    canvas.drawPath(lat1, stroke);
    canvas.drawPath(lat2, stroke);
    canvas.drawCircle(const Offset(43, 20), 3.6, fill);
    canvas.drawCircle(
      const Offset(43, 20),
      3.6,
      Paint.from(stroke)..strokeWidth = 2.0,
    );
  }

  void _paintVpn(
    Canvas canvas,
    Paint stroke,
    Paint fill,
    Paint bodyFill,
  ) {
    final tube = RRect.fromRectAndRadius(
      const Rect.fromLTWH(6, 22, 52, 20),
      const Radius.circular(10),
    );
    if (paper.a > 0) canvas.drawRRect(tube, bodyFill);
    canvas.drawRRect(tube, stroke);
    canvas.drawCircle(const Offset(16, 32), 7.2, fill);
    canvas.drawCircle(const Offset(16, 32), 7.2, stroke);
    if (paper.a > 0) canvas.drawCircle(const Offset(48, 32), 7.2, bodyFill);
    canvas.drawCircle(const Offset(48, 32), 7.2, stroke);
    canvas.drawLine(const Offset(26, 32), const Offset(38, 32), stroke);
    canvas.drawLine(const Offset(34, 28), const Offset(38, 32), stroke);
    canvas.drawLine(const Offset(34, 36), const Offset(38, 32), stroke);
  }

  void _paintDns(
    Canvas canvas,
    Paint stroke,
    Paint fill,
    Paint bodyFill,
  ) {
    final card = RRect.fromRectAndRadius(
      const Rect.fromLTWH(8, 13, 44, 32),
      const Radius.circular(8),
    );
    if (paper.a > 0) canvas.drawRRect(card, bodyFill);
    canvas.drawRRect(card, stroke);
    canvas.drawLine(const Offset(8, 22.5), const Offset(52, 22.5), stroke);
    canvas.drawCircle(const Offset(14.5, 17.8), 1.9, fill);
    canvas.drawCircle(const Offset(21, 17.8), 1.9, fill);
    canvas.drawLine(const Offset(16, 31.5), const Offset(29, 31.5), stroke);
    canvas.drawLine(const Offset(16, 37.5), const Offset(25, 37.5), stroke);
    canvas.drawCircle(const Offset(42, 40), 10.5, fill);
    canvas.drawCircle(const Offset(42, 40), 10.5, stroke);
    canvas.drawLine(
      const Offset(49.5, 47.5),
      const Offset(56.5, 54.5),
      Paint.from(stroke)..strokeWidth = 3.0,
    );
    final check = Path()
      ..moveTo(38, 40)
      ..lineTo(40.8, 42.8)
      ..lineTo(46, 37.4);
    canvas.drawPath(check, Paint.from(stroke)..strokeWidth = 2.2);
  }

  void _paintCloud(
    Canvas canvas,
    Paint stroke,
    Paint fill,
    Paint bodyFill,
  ) {
    final p = Path()
      ..moveTo(19, 48)
      ..cubicTo(11, 48, 7.5, 43.5, 7.5, 37.7)
      ..cubicTo(7.5, 31.9, 11.7, 27.7, 17.3, 27.1)
      ..cubicTo(19.6, 18.7, 25.5, 14, 33, 14)
      ..cubicTo(41.4, 14, 47.7, 19.7, 48.9, 27.7)
      ..cubicTo(55.1, 28.1, 59, 32.7, 59, 38.2)
      ..cubicTo(59, 43.9, 54.4, 48, 47.6, 48)
      ..close();
    if (paper.a > 0) canvas.drawPath(p, bodyFill);
    canvas.drawPath(p, stroke);
    canvas.drawCircle(const Offset(45, 21.5), 4.6, fill);
    canvas.drawCircle(const Offset(45, 21.5), 4.6, stroke);
    final check = Path()
      ..moveTo(24.5, 34.5)
      ..lineTo(31.5, 42)
      ..lineTo(42.5, 30);
    canvas.drawPath(check, Paint.from(stroke)..strokeWidth = 2.8);
  }

  void _paintBook(
    Canvas canvas,
    Paint stroke,
    Paint fill,
    Paint bodyFill,
  ) {
    final book = Path()
      ..moveTo(9, 15)
      ..quadraticBezierTo(20.5, 12.2, 32, 18.2)
      ..quadraticBezierTo(43.5, 12.2, 55, 15)
      ..lineTo(55, 49)
      ..quadraticBezierTo(43.5, 46.2, 32, 52.2)
      ..quadraticBezierTo(20.5, 46.2, 9, 49)
      ..close();
    if (paper.a > 0) canvas.drawPath(book, bodyFill);
    canvas.drawPath(book, stroke);
    canvas.drawLine(const Offset(32, 18.2), const Offset(32, 52.2), stroke);
    canvas.drawLine(const Offset(15, 25), const Offset(26.5, 26.2), stroke);
    canvas.drawLine(const Offset(15, 33), const Offset(26.5, 34.2), stroke);
    final bookmark = Path()
      ..moveTo(40, 14.5)
      ..lineTo(40, 32)
      ..lineTo(44, 28.5)
      ..lineTo(48, 32)
      ..lineTo(48, 14.8);
    canvas.drawPath(bookmark, fill);
    canvas.drawPath(bookmark, stroke);
  }

  void _paintMobile(
    Canvas canvas,
    Paint stroke,
    Paint fill,
    Paint bodyFill,
  ) {
    final phone = RRect.fromRectAndRadius(
      const Rect.fromLTWH(18, 6, 28, 52),
      const Radius.circular(7.5),
    );
    if (paper.a > 0) canvas.drawRRect(phone, bodyFill);
    canvas.drawRRect(phone, stroke);
    canvas.drawLine(const Offset(27.5, 11.5), const Offset(36.5, 11.5), stroke);
    canvas.drawLine(const Offset(29.5, 51.5), const Offset(34.5, 51.5), stroke);
    canvas.drawCircle(const Offset(32, 31), 8, fill);
    canvas.drawCircle(const Offset(32, 31), 8, stroke);
    final check = Path()
      ..moveTo(28.5, 31.2)
      ..lineTo(31, 33.6)
      ..lineTo(35.8, 28.6);
    canvas.drawPath(check, Paint.from(stroke)..strokeWidth = 2.3);
  }

  void _paintLaptop(
    Canvas canvas,
    Paint stroke,
    Paint fill,
    Paint bodyFill,
  ) {
    final screen = RRect.fromRectAndRadius(
      const Rect.fromLTWH(13, 13, 38, 26),
      const Radius.circular(4.5),
    );
    final base = RRect.fromRectAndRadius(
      const Rect.fromLTWH(7, 44, 50, 8),
      const Radius.circular(4),
    );
    if (paper.a > 0) {
      canvas.drawRRect(screen, bodyFill);
      canvas.drawRRect(base, bodyFill);
    }
    canvas.drawRRect(screen, stroke);
    canvas.drawRRect(base, stroke);
    canvas.drawCircle(const Offset(32, 26), 6, fill);
    canvas.drawCircle(const Offset(32, 26), 6, stroke);
    final check = Path()
      ..moveTo(29.5, 26)
      ..lineTo(31.5, 28)
      ..lineTo(35.2, 24);
    canvas.drawPath(check, Paint.from(stroke)..strokeWidth = 2.1);
  }

  void _paintWifi(Canvas canvas, Paint stroke, Paint fill) {
    final s = Paint.from(stroke)..strokeWidth = 2.8;
    canvas.drawArc(
      const Rect.fromLTWH(6, 14, 52, 52),
      -math.pi * 0.78,
      math.pi * 0.56,
      false,
      s,
    );
    canvas.drawArc(
      const Rect.fromLTWH(15, 24, 34, 34),
      -math.pi * 0.78,
      math.pi * 0.56,
      false,
      s,
    );
    canvas.drawArc(
      const Rect.fromLTWH(23, 34, 18, 18),
      -math.pi * 0.78,
      math.pi * 0.56,
      false,
      s,
    );
    canvas.drawCircle(const Offset(32, 52), 4, fill);
    canvas.drawCircle(const Offset(32, 52), 4, s);
  }

  void _paintServer(
    Canvas canvas,
    Paint stroke,
    Paint fill,
    Paint bodyFill,
  ) {
    final top = RRect.fromRectAndRadius(
      const Rect.fromLTWH(11, 11, 42, 18),
      const Radius.circular(5.5),
    );
    final bot = RRect.fromRectAndRadius(
      const Rect.fromLTWH(11, 35, 42, 18),
      const Radius.circular(5.5),
    );
    if (paper.a > 0) {
      canvas.drawRRect(top, bodyFill);
      canvas.drawRRect(bot, bodyFill);
    }
    canvas.drawRRect(top, stroke);
    canvas.drawRRect(bot, stroke);
    canvas.drawCircle(const Offset(20, 20), 2.8, fill);
    canvas.drawCircle(const Offset(20, 20), 2.8, stroke);
    canvas.drawCircle(const Offset(20, 44), 2.8, fill);
    canvas.drawCircle(const Offset(20, 44), 2.8, stroke);
    canvas.drawLine(const Offset(29, 20), const Offset(44, 20), stroke);
    canvas.drawLine(const Offset(29, 44), const Offset(44, 44), stroke);
  }

  void _paintRoute(
    Canvas canvas,
    Paint stroke,
    Paint fill,
    Paint bodyFill,
  ) {
    canvas.drawCircle(const Offset(14, 47), 7, fill);
    canvas.drawCircle(const Offset(14, 47), 7, stroke);
    if (paper.a > 0) canvas.drawCircle(const Offset(50, 16), 7, bodyFill);
    canvas.drawCircle(const Offset(50, 16), 7, stroke);
    final arc = Path()
      ..moveTo(21, 44)
      ..cubicTo(34, 43, 29, 23, 43, 19);
    canvas.drawPath(arc, Paint.from(stroke)..strokeWidth = 2.8);
  }

  void _paintStar(Canvas canvas, Paint stroke, Paint fill) {
    final star = Path()
      ..moveTo(32, 6.5)
      ..quadraticBezierTo(35.5, 25, 53.5, 29.7)
      ..quadraticBezierTo(35.5, 34.4, 32, 52.9)
      ..quadraticBezierTo(28.5, 34.4, 10.5, 29.7)
      ..quadraticBezierTo(28.5, 25, 32, 6.5)
      ..close();
    canvas.drawPath(star, fill);
    canvas.drawPath(star, Paint.from(stroke)..strokeWidth = 2.4);
  }

  void _paintSeal(Canvas canvas, Paint stroke, Paint fill) {
    final ribbon = Path()
      ..moveTo(22, 40)
      ..lineTo(16.5, 58)
      ..lineTo(26.5, 53)
      ..lineTo(32, 57.5)
      ..lineTo(37.5, 53)
      ..lineTo(47.5, 58)
      ..lineTo(42, 40);
    canvas.drawPath(ribbon, fill);
    canvas.drawPath(ribbon, stroke);
    canvas.drawCircle(const Offset(32, 26), 17.5, Paint()..color = AppColors.paper);
    canvas.drawCircle(const Offset(32, 26), 17.5, stroke);
    final check = Path()
      ..moveTo(25, 26.5)
      ..lineTo(30.5, 32.2)
      ..lineTo(40.5, 21.5);
    canvas.drawPath(check, Paint.from(stroke)..strokeWidth = 2.8);
  }

  @override
  bool shouldRepaint(covariant _WebsiteDoodlePainter oldDelegate) =>
      oldDelegate.kind != kind ||
      oldDelegate.ink != ink ||
      oldDelegate.accent != accent ||
      oldDelegate.paper != paper;
}
