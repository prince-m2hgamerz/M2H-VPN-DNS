package com.m2hwebsolution.vpndns

import android.annotation.SuppressLint
import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.net.VpnService
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.util.Log
import androidx.core.content.FileProvider
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.EventChannel
import io.flutter.plugin.common.MethodChannel
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.Executors

class MainActivity : FlutterActivity() {
    companion object {
        private const val TAG = "M2hMain"
        private const val VPN_REQUEST_CODE = 0x5650
        private const val NOTIFICATION_REQUEST_CODE = 0x5651
        private const val QR_REQUEST_CODE = 0x5652
        private const val SLOW_HANDLER_MS = 8L
    }

    private var methodChannel: MethodChannel? = null
    private var eventSink: EventChannel.EventSink? = null
    private var dnsEventSink: EventChannel.EventSink? = null
    private var pendingVpnResult: MethodChannel.Result? = null
    private var pendingQrResult: MethodChannel.Result? = null
    private var pendingNotificationResult: MethodChannel.Result? = null
    private var eventReceiver: BroadcastReceiver? = null
    private var dnsEventReceiver: BroadcastReceiver? = null
    private val ioExecutor = Executors.newSingleThreadExecutor()
    private val appsExecutor = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Log.i(TAG, "MainActivity onCreate")
        runCatching { System.loadLibrary("vpn_core") }
        runCatching { M2hKeystore.configure() }
        requestHighRefreshRate()
    }

    private fun requestHighRefreshRate() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
            return
        }
        runCatching {
            val mode = display?.supportedModes
                ?.maxByOrNull { it.refreshRate }
                ?: return
            val attributes = window.attributes
            attributes.preferredDisplayModeId = mode.modeId
            window.attributes = attributes
        }
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        runCatching { M2hKeystore.configure() }
        super.configureFlutterEngine(flutterEngine)
        val messenger = flutterEngine.dartExecutor.binaryMessenger
        methodChannel = MethodChannel(messenger, M2hVpnContract.CHANNEL).apply {
            setMethodCallHandler { call, result -> handleMethod(call.method, call.arguments, result) }
        }
        EventChannel(messenger, M2hVpnContract.EVENTS).setStreamHandler(
            object : EventChannel.StreamHandler {
                override fun onListen(arguments: Any?, events: EventChannel.EventSink) {
                    eventSink = events
                    registerEventReceiver()
                    ioExecutor.execute {
                        val initial = stateEvent(currentStateJson())
                        mainHandler.post {
                            if (eventSink === events) {
                                events.success(initial)
                            }
                        }
                    }
                }

                override fun onCancel(arguments: Any?) {
                    eventSink = null
                    unregisterEventReceiver()
                }
            },
        )
        EventChannel(messenger, M2hVpnContract.DNS_EVENTS).setStreamHandler(
            object : EventChannel.StreamHandler {
                override fun onListen(arguments: Any?, events: EventChannel.EventSink) {
                    dnsEventSink = events
                    registerDnsEventReceiver()
                    ioExecutor.execute {
                        val initial = stateEvent(currentStateJson())
                        mainHandler.post {
                            if (dnsEventSink === events) {
                                events.success(initial)
                            }
                        }
                    }
                }

                override fun onCancel(arguments: Any?) {
                    dnsEventSink = null
                    unregisterDnsEventReceiver()
                }
            },
        )
        appsExecutor.execute { InstalledAppCache.refresh(this) }
    }

    private fun handleMethod(method: String, arguments: Any?, result: MethodChannel.Result) {
        val startedAt = SystemClock.elapsedRealtime()
        try {
            dispatchMethod(method, arguments, result)
        } finally {
            val elapsed = SystemClock.elapsedRealtime() - startedAt
            if (elapsed > SLOW_HANDLER_MS) {
                Log.w(TAG, "platform dispatch $method held the UI thread ${elapsed}ms")
            }
        }
    }

    private fun dispatchMethod(method: String, arguments: Any?, result: MethodChannel.Result) {
        when (method) {
            "prepareVpn" -> prepareVpn(result)

            "requestNotificationsPermission" -> requestNotificationsPermission(result)

            "startTunnel" -> {
                val args = arguments as? Map<*, *>
                val plan = args?.get("planJson") as? String
                if (plan.isNullOrBlank()) {
                    result.error("plan_missing", "The tunnel plan is empty.", null)
                    return
                }
                ioExecutor.execute {
                    val sealStarted = SystemClock.elapsedRealtime()
                    val sealed = try {
                        M2hKeystore.seal(plan.toByteArray(Charsets.UTF_8))
                    } catch (error: Exception) {
                        mainHandler.post {
                            result.error(
                                "keystore_failed",
                                "Could not protect the tunnel plan at rest.",
                                null,
                            )
                        }
                        return@execute
                    }
                    try {
                        M2hVpnContract.planFile(this).writeBytes(sealed)
                    } catch (error: Exception) {
                        mainHandler.post {
                            result.error(
                                "keystore_failed",
                                "Could not persist the protected tunnel plan.",
                                null,
                            )
                        }
                        return@execute
                    }
                    val sealMs = SystemClock.elapsedRealtime() - sealStarted
                    val intent = Intent(this, M2hVpnService::class.java)
                        .setAction(M2hVpnContract.ACTION_START)
                    try {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            startForegroundService(intent)
                        } else {
                            startService(intent)
                        }
                        Log.i(TAG, "startTunnel sealed+persisted in ${sealMs}ms")
                        mainHandler.post {
                            requestNotificationPermission()
                            result.success(true)
                        }
                    } catch (error: Exception) {
                        mainHandler.post {
                            result.error(
                                "service_start",
                                error.message ?: "Could not start the VPN service.",
                                null,
                            )
                        }
                    }
                }
            }

            "stopTunnel" -> {
                sendServiceAction(M2hVpnContract.ACTION_STOP)
                result.success(true)
            }

            "currentTransport" -> {
                ioExecutor.execute {
                    val transport = runCatching { activeTransportName() }.getOrDefault("unknown")
                    mainHandler.post { result.success(transport) }
                }
            }

            "diagnosticHostInfo" -> {
                val transport = runCatching { activeTransportName() }.getOrDefault("unknown")
                val engineVersion = runCatching { io.vesper.libbox.Libbox.version() }.getOrDefault("1.14.11")
                result.success(
                    mapOf<String, Any>(
                        "osRelease" to (Build.VERSION.RELEASE ?: ""),
                        "sdkInt" to Build.VERSION.SDK_INT,
                        "transport" to transport,
                        "engineVersion" to engineVersion,
                    ),
                )
            }

            "deviceInfo" -> {
                ioExecutor.execute {
                    @SuppressLint("HardwareIds")
                    val androidId = runCatching {
                        Settings.Secure.getString(contentResolver, Settings.Secure.ANDROID_ID)
                    }.getOrNull()?.trim().orEmpty()
                    val manufacturer = (Build.MANUFACTURER ?: "").trim()
                    val model = (Build.MODEL ?: "").trim()
                    val combinedModel = when {
                        manufacturer.isEmpty() && model.isEmpty() -> Build.DEVICE ?: "Android"
                        manufacturer.isEmpty() -> model
                        model.isEmpty() -> manufacturer
                        model.lowercase().startsWith(manufacturer.lowercase()) -> model
                        else -> "${manufacturer.replaceFirstChar { it.uppercase() }} $model"
                    }
                    val osRelease = (Build.VERSION.RELEASE ?: "").trim()
                    val osLabel = if (osRelease.isNotEmpty()) {
                        "Android $osRelease (API ${Build.VERSION.SDK_INT})"
                    } else {
                        "Android API ${Build.VERSION.SDK_INT}"
                    }
                    val deviceId = if (androidId.isNotEmpty()) {
                        "android-$androidId"
                    } else {
                        "android-${(Build.BOARD ?: "dev")}-${Build.MODEL ?: "device"}"
                            .lowercase()
                            .replace(Regex("[^a-z0-9-]"), "-")
                    }
                    mainHandler.post {
                        result.success(
                            mapOf<String, String>(
                                "deviceId" to deviceId,
                                "deviceModel" to combinedModel,
                                "osVersion" to osLabel,
                            ),
                        )
                    }
                }
            }

            "runProtocolDiagnostics" -> {
                val args = arguments as? Map<*, *>
                val configJson = args?.get("configJson") as? String ?: ""
                val targetsJson = args?.get("targetsJson") as? String ?: "[]"
                ioExecutor.execute {
                    val response = runCatching {
                        ConnectionDiagnosticsRunner().run(this, configJson, targetsJson)
                    }.getOrElse { error ->
                        android.util.Log.e("MainActivity", "runProtocolDiagnostics failed", error)
                        listOf(
                            mapOf<String, Any?>(
                                "key" to "__runner_error__",
                                "detail" to (error.message ?: error.javaClass.simpleName ?: "runner failed"),
                            ),
                        )
                    }
                    mainHandler.post { result.success(response) }
                }
            }

            "setFirewallRules" -> {
                val args = arguments as? Map<*, *>
                val rulesJson = args?.get("rulesJson") as? String ?: "[]"
                ioExecutor.execute {
                    runCatching { M2hVpnContract.writeFirewallRules(this, rulesJson) }
                    val transport = runCatching { activeTransportName() }.getOrDefault("unknown")
                    val blocked = blockedFromRules(rulesJson, transport)
                    val alive = M2hProcessState.isVpnProcessAlive(this)
                    if (alive) {
                        sendServiceActionNow(M2hVpnContract.ACTION_FIREWALL_SYNC)
                    } else if (blocked.isNotEmpty()) {
                        sendServiceActionNow(M2hVpnContract.ACTION_START_FIREWALL)
                    }
                    mainHandler.post { result.success(true) }
                }
            }

            "applyDnsOverride" -> {
                val args = arguments as? Map<*, *>
                val domain = args?.get("domain") as? String
                val allow = args?.get("allow") as? Boolean ?: false
                if (domain.isNullOrBlank()) {
                    result.error("domain_missing", "A domain is required.", null)
                } else {
                    ioExecutor.execute {
                        val alive = M2hProcessState.isVpnProcessAlive(this)
                        if (alive) {
                            sendServiceActionNow(
                                M2hVpnContract.ACTION_DNS_OVERRIDE,
                                mapOf(
                                    M2hVpnContract.EXTRA_DOMAIN to domain,
                                    M2hVpnContract.EXTRA_ALLOW to allow,
                                ),
                            )
                        }
                        mainHandler.post { result.success(alive) }
                    }
                }
            }

            "removeDnsOverride" -> {
                val args = arguments as? Map<*, *>
                val domain = args?.get("domain") as? String
                if (domain.isNullOrBlank()) {
                    result.error("domain_missing", "A domain is required.", null)
                } else {
                    ioExecutor.execute {
                        val alive = M2hProcessState.isVpnProcessAlive(this)
                        if (alive) {
                            sendServiceActionNow(
                                M2hVpnContract.ACTION_DNS_REMOVE_OVERRIDE,
                                mapOf(M2hVpnContract.EXTRA_DOMAIN to domain),
                            )
                        }
                        mainHandler.post { result.success(alive) }
                    }
                }
            }

            "reloadDnsFilter" -> {
                ioExecutor.execute {
                    if (M2hProcessState.isVpnProcessAlive(this)) {
                        sendServiceActionNow(M2hVpnContract.ACTION_DNS_RELOAD_FILTER)
                    }
                    mainHandler.post { result.success(true) }
                }
            }

            "clearDnsOverrides" -> {
                ioExecutor.execute {
                    if (M2hProcessState.isVpnProcessAlive(this)) {
                        sendServiceActionNow(M2hVpnContract.ACTION_DNS_CLEAR_OVERRIDES)
                    }
                    mainHandler.post { result.success(true) }
                }
            }

            "setDnsGaming" -> {
                val args = arguments as? Map<*, *>
                val enabled = args?.get("enabled") as? Boolean ?: false
                val resolver = args?.get("resolverId") as? String ?: ""
                val jitter = (args?.get("jitterMs") as? Number)?.toDouble() ?: 0.0
                ioExecutor.execute {
                    if (M2hProcessState.isVpnProcessAlive(this)) {
                        sendServiceActionNow(
                            M2hVpnContract.ACTION_DNS_GAMING,
                            mapOf(
                                M2hVpnContract.EXTRA_GAMING to enabled,
                                M2hVpnContract.EXTRA_RESOLVER to resolver,
                                M2hVpnContract.EXTRA_JITTER to jitter,
                            ),
                        )
                    }
                    mainHandler.post { result.success(true) }
                }
            }

            "beginDirectProbes" -> {
                ioExecutor.execute {
                    val bound = runCatching {
                        val manager = getSystemService(Context.CONNECTIVITY_SERVICE) as
                            ConnectivityManager
                        val network = preferredUnderlyingNetwork(manager)
                        network != null && manager.bindProcessToNetwork(network)
                    }.getOrDefault(false)
                    mainHandler.post { result.success(bound) }
                }
            }

            "setLanguage" -> {
                val normalized = "en"
                M2hNativeStrings.setLanguage(this, normalized)
                ioExecutor.execute {
                    if (M2hProcessState.isVpnProcessAlive(this)) {
                        sendServiceActionNow(
                            M2hVpnContract.ACTION_SET_LANGUAGE,
                            mapOf(M2hVpnContract.EXTRA_LANGUAGE to normalized),
                        )
                    }
                }
                result.success(true)
            }

            "endDirectProbes" -> {
                ioExecutor.execute {
                    runCatching {
                        val manager = getSystemService(Context.CONNECTIVITY_SERVICE) as
                            ConnectivityManager
                        manager.bindProcessToNetwork(null)
                    }
                    mainHandler.post { result.success(true) }
                }
            }

            "networkFingerprint" -> {
                ioExecutor.execute {
                    val qaOverride = runCatching {
                        android.provider.Settings.Global.getString(
                            contentResolver,
                            "m2h_qa_fp",
                        )
                    }.getOrNull()
                    if (!qaOverride.isNullOrBlank()) {
                        mainHandler.post { result.success(qaOverride) }
                        return@execute
                    }
                    val fingerprint = runCatching {
                        val manager = getSystemService(Context.CONNECTIVITY_SERVICE) as
                            ConnectivityManager
                        fun transportRank(caps: NetworkCapabilities?): Int = when {
                            caps == null -> 4
                            caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> 0
                            caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> 1
                            caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> 2
                            else -> 3
                        }
                        fun transportName(caps: NetworkCapabilities?): String = when {
                            caps == null -> "none"
                            caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
                            caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "cell"
                            caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "eth"
                            caps.hasTransport(NetworkCapabilities.TRANSPORT_USB) -> "usb"
                            else -> "other"
                        }
                        val active = manager.activeNetwork
                        val activeCaps = active?.let { manager.getNetworkCapabilities(it) }
                        val network = if (active != null &&
                            activeCaps?.hasTransport(NetworkCapabilities.TRANSPORT_VPN) != true
                        ) {
                            active
                        } else {
                            val ordered = manager.allNetworks
                                .filter { candidate ->
                                    isUsableUnderlying(manager, candidate, requireValidated = false)
                                }
                                .sortedWith(
                                    compareBy(
                                        { transportRank(manager.getNetworkCapabilities(it)) },
                                        { it.toString() },
                                    ),
                                )
                            ordered.firstOrNull {
                                manager.getNetworkCapabilities(it)?.hasCapability(
                                    NetworkCapabilities.NET_CAPABILITY_VALIDATED,
                                ) == true
                            } ?: ordered.firstOrNull()
                        }
                        val caps = network?.let { manager.getNetworkCapabilities(it) }
                        val properties = network?.let { manager.getLinkProperties(it) }
                        "${network ?: "none"}|${transportName(caps)}|" +
                            (properties?.interfaceName ?: "")
                    }.getOrDefault("none")
                    mainHandler.post { result.success(fingerprint) }
                }
            }

            "openWirelessSettings" -> {
                try {
                    startActivity(Intent(Settings.ACTION_WIRELESS_SETTINGS))
                } catch (_: Exception) {
                    startActivity(Intent(Settings.ACTION_SETTINGS))
                }
                result.success(true)
            }

            "setTelemetry" -> {
                val active = (arguments as? Map<*, *>)?.get("active") as? Boolean ?: false
                result.success(true)
                ioExecutor.execute {
                    if (M2hProcessState.isVpnProcessAlive(this)) {
                        sendServiceActionNow(
                            if (active) {
                                M2hVpnContract.ACTION_SUBSCRIBE
                            } else {
                                M2hVpnContract.ACTION_UNSUBSCRIBE
                            },
                            mapOf(M2hVpnContract.EXTRA_TELEMETRY to active),
                        )
                    }
                }
            }

            "getState" -> ioExecutor.execute {
                val state = currentStateJson()
                mainHandler.post { result.success(state) }
            }

            "listInstalledApps" -> listInstalledApps(result)

            "openSystemVpnSettings" -> {
                try {
                    startActivity(Intent(Settings.ACTION_VPN_SETTINGS))
                } catch (_: Exception) {
                    startActivity(Intent(Settings.ACTION_SETTINGS))
                }
                result.success(true)
            }

            "openBatterySettings" -> {
                try {
                    startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
                } catch (_: Exception) {
                    try {
                        startActivity(Intent(Settings.ACTION_SETTINGS))
                    } catch (_: Exception) {}
                }
                result.success(true)
            }

            "scanQrCode" -> {
                if (pendingQrResult != null) {
                    result.error("scan_busy", "A QR scan is already open.", null)
                } else {
                    pendingQrResult = result
                    startActivityForResult(
                        Intent(this, M2hQrScannerActivity::class.java),
                        QR_REQUEST_CODE,
                    )
                }
            }

            "getUpdateCacheDir" -> {
                val dir = File(cacheDir, "updates").apply { mkdirs() }
                result.success(dir.absolutePath)
            }

            "canRequestPackageInstalls" -> {
                val allowed = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    packageManager.canRequestPackageInstalls()
                } else {
                    true
                }
                result.success(allowed)
            }

            "openInstallUnknownAppsSettings" -> {
                openUnknownAppSourcesSettings()
                result.success(true)
            }

            "verifyAndInstallApk" -> {
                val args = arguments as? Map<*, *>
                val apkPath = args?.get("apkPath") as? String ?: ""
                val expectedSha256 = (args?.get("expectedSha256") as? String ?: "")
                    .trim()
                    .lowercase()
                verifyAndInstallApk(apkPath, expectedSha256, result)
            }

            else -> result.notImplemented()
        }
    }

    private fun prepareVpn(result: MethodChannel.Result) {
        if (pendingVpnResult != null) {
            result.error("consent_pending", "The Android VPN consent dialog is already open.", null)
            return
        }
        pendingVpnResult = result
        ioExecutor.execute {
            val intent = runCatching { VpnService.prepare(this) }.getOrElse { error ->
                mainHandler.post {
                    pendingVpnResult = null
                    result.error(
                        "consent_failed",
                        error.message ?: "Could not check the VPN consent state.",
                        null,
                    )
                }
                return@execute
            }
            mainHandler.post {
                if (pendingVpnResult == null) {
                    return@post
                }
                if (intent == null) {
                    pendingVpnResult = null
                    result.success(true)
                    return@post
                }
                try {
                    startActivityForResult(intent, VPN_REQUEST_CODE)
                } catch (error: Exception) {
                    pendingVpnResult = null
                    result.error(
                        "consent_failed",
                        error.message ?: "Could not open the VPN consent dialog.",
                        null,
                    )
                }
            }
        }
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == VPN_REQUEST_CODE) {
            val pending = pendingVpnResult
            pendingVpnResult = null
            pending?.success(resultCode == Activity.RESULT_OK)
        }
        if (requestCode == QR_REQUEST_CODE) {
            val pending = pendingQrResult
            pendingQrResult = null
            pending?.success(
                if (resultCode == Activity.RESULT_OK) {
                    data?.getStringExtra(M2hQrScannerActivity.EXTRA_RESULT)
                } else {
                    null
                },
            )
        }
    }

    private fun requestNotificationsPermission(result: MethodChannel.Result) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED
        ) {
            result.success(true)
            return
        }
        pendingNotificationResult?.success(false)
        pendingNotificationResult = result
        requestNotificationPermission()
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray,
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == NOTIFICATION_REQUEST_CODE) {
            val granted = grantResults.isNotEmpty() &&
                grantResults[0] == PackageManager.PERMISSION_GRANTED
            val pending = pendingNotificationResult
            pendingNotificationResult = null
            pending?.success(granted)
        }
    }

    private fun requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED
        ) {
            requestPermissions(
                arrayOf(android.Manifest.permission.POST_NOTIFICATIONS),
                NOTIFICATION_REQUEST_CODE,
            )
        }
    }

    private fun sendServiceAction(action: String, extras: Map<String, Any?> = emptyMap()) {
        ioExecutor.execute { sendServiceActionNow(action, extras) }
    }

    private fun sendServiceActionNow(action: String, extras: Map<String, Any?> = emptyMap()) {
        val intent = Intent(this, M2hVpnService::class.java).setAction(action)
        for ((key, value) in extras) {
            when (value) {
                is Boolean -> intent.putExtra(key, value)
                is String -> intent.putExtra(key, value)
                is Int -> intent.putExtra(key, value)
                is Long -> intent.putExtra(key, value)
                is Double -> intent.putExtra(key, value)
            }
        }
        try {
            startService(intent)
            Log.i(TAG, "service action dispatched: $action")
        } catch (error: Exception) {
            Log.w(TAG, "service action failed: $action", error)
        }
    }

    private fun currentStateJson(): String {
        val stored = M2hVpnContract.readState(this)
        if (stored == null) {
            return disconnectedState()
        }
        val parsed = runCatching { JSONObject(stored) }.getOrNull()
            ?: return disconnectedState()
        val phase = parsed.optString("phase")
        if (phase != "disconnected" && !M2hProcessState.isVpnProcessAlive(this)) {
            if (phase == "error") {
                return parsed.toString()
            }
            return disconnectedState()
        }
        return parsed.toString()
    }

    private fun isUsableUnderlying(
        manager: ConnectivityManager,
        network: android.net.Network,
        requireValidated: Boolean,
    ): Boolean {
        val caps = manager.getNetworkCapabilities(network) ?: return false
        if (caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) {
            return false
        }
        if (!caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)) {
            return false
        }
        if (requireValidated &&
            !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
        ) {
            return false
        }
        return true
    }

    private fun preferredUnderlyingNetwork(manager: ConnectivityManager): android.net.Network? {
        val active = manager.activeNetwork
        val activeCaps = active?.let { manager.getNetworkCapabilities(it) }
        if (active != null && activeCaps != null &&
            !activeCaps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)
        ) {
            return active
        }
        val all = manager.allNetworks
        return all.firstOrNull { isUsableUnderlying(manager, it, requireValidated = true) }
            ?: all.firstOrNull { isUsableUnderlying(manager, it, requireValidated = false) }
    }

    private fun disconnectedState(): String = JSONObject()
        .put("phase", "disconnected")
        .put("mode", "global_location")
        .put("transport", "tun")
        .put("protocol", "")
        .put("location", "")
        .put("warp", false)
        .put("engineVersion", "1.14.11")
        .toString()

    private fun activeTransportName(): String {
        val manager = getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val active = manager.activeNetwork
        val activeCaps = active?.let { manager.getNetworkCapabilities(it) }
        if (activeCaps != null && !activeCaps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) {
            return transportNameOf(activeCaps)
        }
        val candidates = manager.allNetworks.filter {
            isUsableUnderlying(manager, it, requireValidated = false)
        }
        val chosen = candidates.firstOrNull {
            manager.getNetworkCapabilities(it)?.hasCapability(
                NetworkCapabilities.NET_CAPABILITY_VALIDATED,
            ) == true
        } ?: candidates.firstOrNull()
        return transportNameOf(chosen?.let { manager.getNetworkCapabilities(it) })
    }

    private fun transportNameOf(caps: NetworkCapabilities?): String = when {
        caps == null -> "unknown"
        caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
        caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "mobile"
        caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "ethernet"
        else -> "other"
    }

    private fun blockedFromRules(rulesJson: String, transport: String): List<String> {
        if (transport != "wifi" && transport != "mobile") {
            return emptyList()
        }
        val parsed = runCatching { org.json.JSONArray(rulesJson) }.getOrNull()
            ?: return emptyList()
        val blocked = mutableListOf<String>()
        for (index in 0 until parsed.length()) {
            val item = parsed.optJSONObject(index) ?: continue
            val id = item.optString("id")
            if (id.isBlank() || id == packageName) {
                continue
            }
            val allowWifi = item.optBoolean("allowWifi", true)
            val allowMobile = item.optBoolean("allowMobile", true)
            if ((transport == "wifi" && !allowWifi) ||
                (transport == "mobile" && !allowMobile)
            ) {
                blocked.add(id)
            }
        }
        return blocked
    }

    private fun stateEvent(state: String): String = JSONObject()
        .put("kind", "state")
        .put("state", JSONObject(state))
        .toString()

    @SuppressLint("UnspecifiedRegisterReceiverFlag")
    private fun registerDnsEventReceiver() {
        if (dnsEventReceiver != null) {
            return
        }
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context?, intent: Intent?) {
                val payload = intent?.getStringExtra(M2hVpnContract.EXTRA_PAYLOAD) ?: return
                dnsEventSink?.success(payload)
            }
        }
        val filter = IntentFilter(M2hVpnContract.EVENT_ACTION)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(receiver, filter, RECEIVER_NOT_EXPORTED)
        } else {
            registerReceiver(receiver, filter, M2hVpnContract.INTERNAL_BROADCAST_PERMISSION, null)
        }
        dnsEventReceiver = receiver
    }

    private fun unregisterDnsEventReceiver() {
        dnsEventReceiver?.let { runCatching { unregisterReceiver(it) } }
        dnsEventReceiver = null
    }

    @SuppressLint("UnspecifiedRegisterReceiverFlag")
    private fun registerEventReceiver() {
        if (eventReceiver != null) {
            return
        }
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context?, intent: Intent?) {
                val payload = intent?.getStringExtra(M2hVpnContract.EXTRA_PAYLOAD) ?: return
                eventSink?.success(payload)
            }
        }
        val filter = IntentFilter(M2hVpnContract.EVENT_ACTION)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(receiver, filter, RECEIVER_NOT_EXPORTED)
        } else {
            registerReceiver(receiver, filter, M2hVpnContract.INTERNAL_BROADCAST_PERMISSION, null)
        }
        eventReceiver = receiver
    }

    private fun unregisterEventReceiver() {
        eventReceiver?.let { runCatching { unregisterReceiver(it) } }
        eventReceiver = null
    }

    private fun listInstalledApps(result: MethodChannel.Result) {
        appsExecutor.execute {
            val cachedSnapshot = InstalledAppCache.read(this)
            if (cachedSnapshot != null) {
                mainHandler.post { result.success(cachedSnapshot) }
                InstalledAppCache.refresh(this)
                return@execute
            }
            val refreshed = InstalledAppCache.refresh(this)
            mainHandler.post {
                if (refreshed != null) {
                    result.success(refreshed)
                } else {
                    result.error(
                        "app_list_failed",
                        "Could not enumerate installed apps.",
                        null,
                    )
                }
            }
        }
    }

    private fun openUnknownAppSourcesSettings() {
        val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:$packageName"),
            )
        } else {
            Intent(Settings.ACTION_SECURITY_SETTINGS)
        }
        runCatching { startActivity(intent) }
    }

    @Suppress("DEPRECATION")
    private fun verifyAndInstallApk(
        apkPath: String,
        expectedSha256: String,
        result: MethodChannel.Result,
    ) {
        if (apkPath.isBlank()) {
            result.success(mapOf("status" to "error", "code" to "missing_path", "message" to "APK file path is empty."))
            return
        }
        ioExecutor.execute {
            val file = File(apkPath)
            if (!file.isFile || file.length() <= 0L) {
                mainHandler.post {
                    result.success(mapOf("status" to "error", "code" to "missing_file", "message" to "Downloaded APK file not found."))
                }
                return@execute
            }

            val actualSha256 = runCatching {
                val digest = MessageDigest.getInstance("SHA-256")
                val buffer = ByteArray(65536)
                file.inputStream().use { input ->
                    while (true) {
                        val read = input.read(buffer)
                        if (read <= 0) break
                        digest.update(buffer, 0, read)
                    }
                }
                digest.digest().joinToString("") { "%02x".format(it) }
            }.getOrNull()

            if (actualSha256.isNullOrBlank()) {
                runCatching { file.delete() }
                mainHandler.post {
                    result.success(mapOf("status" to "error", "code" to "hash_error", "message" to "Unable to compute APK SHA-256 checksum."))
                }
                return@execute
            }

            if (expectedSha256.isNotEmpty() && actualSha256 != expectedSha256) {
                runCatching { file.delete() }
                mainHandler.post {
                    result.success(
                        mapOf(
                            "status" to "error",
                            "code" to "sha256_mismatch",
                            "message" to "APK SHA-256 verification failed ($actualSha256 != $expectedSha256). File deleted.",
                        ),
                    )
                }
                return@execute
            }

            val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                PackageManager.GET_SIGNING_CERTIFICATES
            } else {
                PackageManager.GET_SIGNATURES
            }
            val archiveInfo = runCatching {
                packageManager.getPackageArchiveInfo(file.absolutePath, flags)
            }.getOrNull()

            if (archiveInfo == null || archiveInfo.packageName != packageName) {
                runCatching { file.delete() }
                mainHandler.post {
                    result.success(
                        mapOf(
                            "status" to "error",
                            "code" to "invalid_package",
                            "message" to "Downloaded APK package ID does not match $packageName. File deleted.",
                        ),
                    )
                }
                return@execute
            }

            val installedInfo = runCatching { packageManager.getPackageInfo(packageName, 0) }.getOrNull()
            val installedCode = if (installedInfo != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) installedInfo.longVersionCode else installedInfo.versionCode.toLong()
            } else {
                0L
            }
            val archiveCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                archiveInfo.longVersionCode
            } else {
                archiveInfo.versionCode.toLong()
            }
            if (archiveCode < installedCode) {
                runCatching { file.delete() }
                mainHandler.post {
                    result.success(
                        mapOf(
                            "status" to "error",
                            "code" to "downgrade_blocked",
                            "message" to "Blocked APK downgrade (versionCode $archiveCode < $installedCode).",
                        ),
                    )
                }
                return@execute
            }

            val pinnedCertSha = "b8e94055d6dbad2d9b14a411bff74febef1e65b682db64d8ac11eeba0e55df76"
            val archiveSignatures = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                archiveInfo.signingInfo?.apkContentsSigners
            } else {
                archiveInfo.signatures
            }
            val certMatch = archiveSignatures?.any { sig ->
                val sigSha = MessageDigest.getInstance("SHA-256")
                    .digest(sig.toByteArray())
                    .joinToString("") { "%02x".format(it) }
                sigSha == pinnedCertSha
            } == true

            if (!certMatch) {
                runCatching { file.delete() }
                mainHandler.post {
                    result.success(
                        mapOf(
                            "status" to "error",
                            "code" to "signature_mismatch",
                            "message" to "APK signing certificate failed verification against the pinned M.2.H release key. File deleted.",
                        ),
                    )
                }
                return@execute
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                !packageManager.canRequestPackageInstalls()
            ) {
                mainHandler.post {
                    openUnknownAppSourcesSettings()
                    result.success(
                        mapOf(
                            "status" to "needs_permission",
                            "sha256" to actualSha256,
                            "message" to "Allow 'Install unknown apps' for M.2.H VPN & DNS to finish installing.",
                        ),
                    )
                }
                return@execute
            }

            val apkUri = runCatching {
                FileProvider.getUriForFile(this, "$packageName.fileprovider", file)
            }.getOrNull()

            if (apkUri == null) {
                mainHandler.post {
                    result.success(mapOf("status" to "error", "code" to "uri_failed", "message" to "Could not prepare secure FileProvider URI for installer."))
                }
                return@execute
            }

            val installIntent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(apkUri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            val launched = runCatching { startActivity(installIntent) }.isSuccess
            mainHandler.post {
                if (launched) {
                    result.success(mapOf("status" to "installer_launched", "sha256" to actualSha256))
                } else {
                    result.success(mapOf("status" to "error", "code" to "installer_failed", "message" to "Android package installer could not be started."))
                }
            }
        }
    }

    override fun onDestroy() {
        Log.i(TAG, "MainActivity onDestroy")
        unregisterEventReceiver()
        unregisterDnsEventReceiver()
        ioExecutor.shutdownNow()
        appsExecutor.shutdownNow()
        methodChannel = null
        super.onDestroy()
    }
}
