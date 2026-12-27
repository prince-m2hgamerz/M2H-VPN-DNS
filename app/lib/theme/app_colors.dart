import 'package:material_ui/material_ui.dart';

abstract final class AppColors {
  static bool _light = true;

  static void setLight(bool light) {
    _light = light;
  }

  static bool get isLight => _light;

  // Website daylight gradient stops (#F6F7F4 -> #F2F4EA) & Gaia midnight (#0B0C0B -> #1D1E15)
  static Color get canvas =>
      _light ? const Color(0xFFF6F7F4) : const Color(0xFF0B0C0B);
  static Color get canvasMid =>
      _light ? const Color(0xFFF0F1EC) : const Color(0xFF131410);
  static Color get canvasBottom =>
      _light ? const Color(0xFFF2F4EA) : const Color(0xFF1D1E15);

  static Color get surface =>
      _light ? const Color(0xFFDBDBCF) : const Color(0xFF22221C);
  static Color get heroSurface =>
      _light ? const Color(0xFFF6F7F4) : const Color(0xFF2B2C22);
  static Color get subtle =>
      _light ? const Color(0xFFE3E5D8) : const Color(0xFF2B2C22);
  static Color get glassTint =>
      _light ? const Color(0xFFE3E5D8) : const Color(0xFF22221C);

  static Color get hairline =>
      _light ? const Color(0x1F686E4E) : const Color(0x24F2F2ED);
  static Color get activeHairline =>
      _light ? const Color(0x47686E4E) : const Color(0x47F2F2ED);
  static Color get rule =>
      _light ? const Color(0x121D1D1B) : const Color(0x1AF2F2ED);
  static Color get specular =>
      _light ? const Color(0x85FFFFFF) : const Color(0x20F2F2ED);

  // Gaia tactile glass & action tokens (--glass-fill, --glass-edge, --action-press)
  static const Color glassFill = Color(0x57FFFFFF);
  static const Color glassShade = Color(0x141D1D1B);
  static const Color glassEdge = Color(0x9EFFFFFF);
  static const Color lemonTint = Color(0xFFFAF5CF);
  static Color get dockSurface =>
      _light ? const Color(0xD1FAF9F4) : const Color(0xD61D1E15);

  // Primary CTA fill: #1D1D1B ink / #45502B olive action in daylight, #FEE951 lemon in night
  static Color get activeFill =>
      _light ? const Color(0xFF1D1D1B) : const Color(0xFFFEE951);
  static Color get active =>
      _light ? const Color(0xFF45502B) : const Color(0xFFFFEF7A);
  static Color get activePressed =>
      _light ? const Color(0xFF38421F) : const Color(0xFFEBD438);

  static Color get ink =>
      _light ? const Color(0xFF1D1D1B) : const Color(0xFFF2F2ED);
  static Color get textSecondary =>
      _light ? const Color(0xFF5A5B48) : const Color(0xB8F2F2ED);
  static Color get textMuted =>
      _light ? const Color(0xFF76785E) : const Color(0x8CF2F2ED);

  // Signature website tokens
  static const Color paper = Color(0xFFF6F7F4);
  static const Color cream = Color(0xFFF2F2ED);
  static const Color night = Color(0xFF1D1D1B);
  static const Color nightSoft = Color(0xFF2B2C22);
  static const Color sage = Color(0xFFDBDBCF);
  static const Color sunken = Color(0xFFE3E5D8);
  static const Color olive = Color(0xFF45502B);
  static const Color lemon = Color(0xFFFEE951);

  static Color get action => _light ? olive : lemon;
  static Color get accent => lemon;

  static Color get live => _light ? olive : lemon;
  static Color get glow => lemon;
  static Color get caution =>
      _light ? const Color(0xFF76785E) : const Color(0xB8F2F2ED);
  static Color get alert => ink;
  static Color get alertBright => ink;

  static Color get onActive =>
      _light ? const Color(0xFFF2F2ED) : const Color(0xFF1D1D1B);

  static List<Color> get corePalette => [
    canvas,
    canvasMid,
    canvasBottom,
    surface,
    heroSurface,
    subtle,
    glassTint,
    hairline,
    activeHairline,
    activeFill,
    active,
    activePressed,
    ink,
    textSecondary,
    textMuted,
    action,
    accent,
    live,
    glow,
    caution,
    alert,
    alertBright,
    onActive,
  ];
}
