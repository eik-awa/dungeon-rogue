package com.eikawa.roguelikedungeon

import android.annotation.SuppressLint
import android.content.Context
import android.provider.Settings
import android.util.Log

/**
 * デバッグ端末の判定。iOS 版の DebugDeviceConfig と同じく、debug-config.js(git 管理外)に
 * 書いた端末だけを、本番の広告を消費しないテストの扱いにする。
 *
 * iOS は IDFV を VENDOR_IDS に書く。Android は ANDROID_ID を、同じファイルの ANDROID_IDS に書く:
 *   window.__DEBUG_CONFIG__ = { VENDOR_IDS: [...], ANDROID_IDS: ['0123456789abcdef'] };
 * 端末の ANDROID_ID は、アプリを起動したときのログ(adb logcat -s DebugBadge)に出る。
 */
object DebugDevice {
    private const val PREFS = "kw.debug"
    private const val KEY_ADS_OFF = "adsOff"
    private var cached: Boolean? = null

    @SuppressLint("HardwareIds")
    fun deviceId(context: Context): String =
        Settings.Secure.getString(context.contentResolver, Settings.Secure.ANDROID_ID) ?: "unknown"

    fun isDebugDevice(context: Context): Boolean {
        cached?.let { return it }
        val ids = try {
            val text = context.assets.open("web/debug-config.js").bufferedReader().use { it.readText() }
            val list = Regex("""ANDROID_IDS\s*:\s*\[([^\]]*)]""").find(text)?.groupValues?.get(1) ?: ""
            list.split(",").map { it.trim().trim('\'', '"') }.filter { it.isNotEmpty() }
        } catch (_: Exception) {
            emptyList()
        }
        val id = deviceId(context)
        Log.i("DebugBadge", "ANDROID_ID: $id")
        return (id in ids).also { cached = it }
    }

    /** デバッグ端末だけで使う「広告を出さない」(iOS 版の DebugAdsSetting と同じ)。 */
    fun adsOff(context: Context): Boolean =
        isDebugDevice(context) && context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_ADS_OFF, false)

    fun setAdsOff(context: Context, off: Boolean) {
        if (!isDebugDevice(context)) return
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(KEY_ADS_OFF, off).apply()
    }
}
