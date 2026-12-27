import 'dart:async';

import 'package:flutter/foundation.dart';

import '../src/rust/api.dart' as rust;
import '../theme/app_colors.dart';

class ThemeController extends ChangeNotifier {
  bool _light = true;

  bool get light => _light;

  Future<void> load() async {
    try {
      _light = await rust.uiThemeLight();
      AppColors.setLight(_light);
    } catch (error) {
      debugPrint('Theme load failed: $error');
      _light = true;
      AppColors.setLight(true);
    }
  }

  void setLight(bool value) {
    if (_light == value) {
      return;
    }
    _light = value;
    AppColors.setLight(value);
    try {
      unawaited(rust.setUiThemeLight(light: value).catchError((_) => value));
    } catch (_) {}
    notifyListeners();
  }

  void toggle() => setLight(!_light);
}
