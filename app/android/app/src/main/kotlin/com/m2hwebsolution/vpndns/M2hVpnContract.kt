package com.m2hwebsolution.vpndns

import android.content.Context
import java.io.File

object M2hVpnContract {
    const val CHANNEL = "com.m2hwebsolution.vpndns/vpn"
    const val EVENTS = "com.m2hwebsolution.vpndns/vpn_events"
    const val DNS_EVENTS = "com.m2hwebsolution.vpndns/dns_events"
    const val EVENT_ACTION = "com.m2hwebsolution.vpndns.VPN_EVENT"
    const val INTERNAL_BROADCAST_PERMISSION = "com.m2hwebsolution.vpndns.permission.INTERNAL_BROADCAST"

    const val ACTION_START = "com.m2hwebsolution.vpndns.vpn.START"
    const val ACTION_STOP = "com.m2hwebsolution.vpndns.vpn.STOP"
    const val ACTION_SUBSCRIBE = "com.m2hwebsolution.vpndns.vpn.SUBSCRIBE"
    const val ACTION_UNSUBSCRIBE = "com.m2hwebsolution.vpndns.vpn.UNSUBSCRIBE"
    const val ACTION_PING = "com.m2hwebsolution.vpndns.vpn.PING"
    const val ACTION_DNS_OVERRIDE = "com.m2hwebsolution.vpndns.dns.OVERRIDE"
    const val ACTION_DNS_REMOVE_OVERRIDE = "com.m2hwebsolution.vpndns.dns.REMOVE_OVERRIDE"
    const val ACTION_DNS_CLEAR_OVERRIDES = "com.m2hwebsolution.vpndns.dns.CLEAR_OVERRIDES"
    const val ACTION_DNS_RELOAD_FILTER = "com.m2hwebsolution.vpndns.dns.RELOAD_FILTER"
    const val ACTION_DNS_GAMING = "com.m2hwebsolution.vpndns.dns.GAMING"
    const val ACTION_SET_LANGUAGE = "com.m2hwebsolution.vpndns.vpn.SET_LANGUAGE"
    const val ACTION_FIREWALL_SYNC = "com.m2hwebsolution.vpndns.vpn.FIREWALL_SYNC"
    const val ACTION_START_FIREWALL = "com.m2hwebsolution.vpndns.vpn.START_FIREWALL"

    const val EXTRA_TELEMETRY = "telemetry"
    const val EXTRA_PAYLOAD = "payload"
    const val EXTRA_DOMAIN = "domain"
    const val EXTRA_ALLOW = "allow"
    const val EXTRA_GAMING = "gaming"
    const val EXTRA_RESOLVER = "resolver"
    const val EXTRA_JITTER = "jitter"
    const val EXTRA_LANGUAGE = "language"
    const val EXTRA_RULES_JSON = "rulesJson"

    const val DEFAULT_CLASH_SECRET = ""

    fun directory(context: Context): File =
        File(context.filesDir, "vpn").apply { mkdirs() }

    fun planFile(context: Context): File = File(directory(context), "plan.sealed")

    fun stateFile(context: Context): File = File(directory(context), "state.json")

    fun firewallFile(context: Context): File = File(directory(context), "firewall.json")

    fun writeFirewallRules(context: Context, json: String) {
        val target = firewallFile(context)
        val temporary = File(target.parentFile, "${target.name}.tmp")
        temporary.writeText(json)
        if (!temporary.renameTo(target)) {
            target.delete()
            temporary.renameTo(target)
        }
    }

    fun readState(context: Context): String? {
        val file = stateFile(context)
        if (!file.isFile) {
            return null
        }
        return runCatching { file.readText() }.getOrNull()
    }

    fun writeState(context: Context, json: String) {
        val target = stateFile(context)
        val temporary = File(target.parentFile, "${target.name}.tmp")
        temporary.writeText(json)
        if (!temporary.renameTo(target)) {
            target.delete()
            temporary.renameTo(target)
        }
    }
}
