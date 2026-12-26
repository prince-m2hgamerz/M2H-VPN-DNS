-keep class com.m2hwebsolution.vpndns.MainActivity { *; }
-keep class com.m2hwebsolution.vpndns.M2hQrScannerActivity { *; }
-keep class com.m2hwebsolution.vpndns.M2hVpnService { *; }
-keep class com.m2hwebsolution.vpndns.M2hTileService { *; }
-keep class com.m2hwebsolution.vpndns.M2hKeystore { *; }
-keep class com.m2hwebsolution.vpndns.DnsShieldNative { *; }
-keep class com.m2hwebsolution.vpndns.DnsSocketProtector { *; }
-keep class com.m2hwebsolution.vpndns.M2hGateNative { *; }
-keep class io.vesper.libbox.** { *; }
-keep class go.** { *; }
-keep class io.flutter.** { *; }
-keepclasseswithmembers class * {
    native <methods>;
}
-keep class androidx.camera.** { *; }
-keep class com.google.zxing.** { *; }
-dontwarn com.google.android.play.core.**
-repackageclasses ''
-allowaccessmodification
