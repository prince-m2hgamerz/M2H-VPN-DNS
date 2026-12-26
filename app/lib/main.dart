import 'dart:io';

import 'package:flutter/services.dart';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_rust_bridge/flutter_rust_bridge_for_generated.dart'
    show ExternalLibrary;

import 'app.dart';
import 'core/app_services.dart';
import 'src/rust/api.dart' as rust_api;
import 'src/rust/frb_generated.dart';

Future<void> main(List<String> args) async {
  WidgetsFlutterBinding.ensureInitialized();
  await SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
  SystemChrome.setSystemUIOverlayStyle(
    const SystemUiOverlayStyle(
      statusBarColor: Colors.transparent,
      systemNavigationBarColor: Colors.transparent,
      statusBarIconBrightness: Brightness.light,
      statusBarBrightness: Brightness.dark,
      systemNavigationBarIconBrightness: Brightness.light,
      systemNavigationBarContrastEnforced: false,
      systemStatusBarContrastEnforced: false,
    ),
  );
  try {
    await RustLib.init(externalLibrary: _externalLibrary());
    final core = await rust_api.initCore(appDataDir: _appDataDirectory());
    final services = await AppServices.bootstrap(core);
    final startupAction = _startupAction(args);
    runApp(
      M2hApp(
        services: services,
        startupAction: startupAction,
      ),
    );
  } catch (error, stackTrace) {
    debugPrint('M.2.H VPN & DNS core initialization failed: $error\n$stackTrace');
    runApp(StartupFailureApp(error: error));
  }
}

String? _startupAction(List<String> args) {
  for (final argument in args) {
    if (argument.startsWith('--start=')) {
      final value = argument.substring('--start='.length).trim();
      if (value == 'dns' || value == 'connect') {
        return value;
      }
    }
  }
  return null;
}

ExternalLibrary? _externalLibrary() {
  final executable = File(Platform.resolvedExecutable);
  final separator = Platform.pathSeparator;
  if (Platform.isWindows) {
    final libraryPath = '${executable.parent.path}${separator}vpn_core.dll';
    if (!File(libraryPath).existsSync()) {
      throw StateError(
        'vpn_core.dll was not found next to ${executable.path}. '
        'The Windows CMake hook stages it for Debug, Profile and Release builds.',
      );
    }
    return ExternalLibrary.open(libraryPath);
  }
  if (Platform.isMacOS) {
    final contents = executable.parent.parent;
    final libraryPath =
        '${contents.path}${separator}Frameworks${separator}libvpn_core.dylib';
    if (!File(libraryPath).existsSync()) {
      throw StateError(
        'libvpn_core.dylib was not found in Contents/Frameworks. '
        'The macOS Run Script phase stages it during the Xcode build.',
      );
    }
    return ExternalLibrary.open(libraryPath);
  }
  return null;
}

String? _appDataDirectory() {
  if (!Platform.isAndroid) {
    return null;
  }
  final cache = Directory.systemTemp;
  final appRoot = cache.parent;
  return '${appRoot.path}${Platform.pathSeparator}files'
      '${Platform.pathSeparator}m2h_vpndns';
}
