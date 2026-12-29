package com.eikawa.roguelikedungeon

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import com.google.android.play.core.review.ReviewManagerFactory
import org.json.JSONObject

/**
 * JS → Android の橋渡し。iOS 版の GameWebView.Coordinator(userContentController)と同じ仕事をする。
 * JS は iOS と同じく window.webkit.messageHandlers.<名前>.postMessage(...) を呼び、
 * HTML の先頭で用意した代わりの関数が KwAndroid.postMessage(名前, JSON) に送ってくる。
 */
class GameBridge(private val activity: MainActivity, private val webView: WebView) {
    private val main = Handler(Looper.getMainLooper())

    @JavascriptInterface
    fun postMessage(name: String, json: String) {
        val body = try { JSONObject(json) } catch (_: Exception) { JSONObject() }
        // JS の橋渡しは WebView の専用スレッドで呼ばれるので、画面や SDK を触る前にメインスレッドへ移す
        main.post { handle(name, body) }
    }

    /** Android → JS。iOS の evaluateJavaScript と同じ。 */
    fun eval(js: String) {
        main.post { if (!activity.isDestroyed) webView.evaluateJavascript(js, null) }
    }

    private fun handle(name: String, body: JSONObject) {
        when (name) {
            "requestReview" -> requestReview()
            "shrineNotify" -> ShrineNotifier.handle(activity, body) { state ->
                eval("window.__onShrineNotify__ && window.__onShrineNotify__('$state')")
            }
            "bgm" -> activity.audio.handle(body)
            "appReady" -> {
                activity.onGameReady()
                pushFlags()
            }
            "settings" -> {
                if (body.has("debugAdsOff")) {
                    DebugDevice.setAdsOff(activity, body.optBoolean("debugAdsOff"))
                    activity.refreshBanner()
                    return
                }
                if (!body.has("sleep")) return
                // iOS の isIdleTimerDisabled と同じ(入のあいだは画面を消さない)
                if (body.optBoolean("sleep")) activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                else activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
            "openURL" -> openUrl(body.optString("url"))
            "progress" -> {
                val event = body.optString("event")
                if (event.isNotEmpty()) GameAnalytics.logProgress(activity, event, body)
            }
            "rewardAd" -> {
                val context = body.optString("context")
                if (context !in setOf("dew", "revive", "eventDew", "rushRevive", "rushCrystal")) return
                RewardedAds.show(activity, onShowStart = {
                    eval("window.__onRewardAdShowing__ && window.__onRewardAdShowing__('$context')")
                }) { result ->
                    if (result == RewardAdResult.REWARDED) {
                        GameAnalytics.log(activity, "reward_ad_completed", mapOf("context" to context))
                    }
                    eval("window.__onRewardAdResult__ && window.__onRewardAdResult__('$context', '${result.raw}')")
                }
            }
            "privacy" -> {
                // 同意の画面は、同意が要る地域でだけ出す(今の Android 版は配信を日本に絞るので出さない)。
                // ゲーム側には __setConsentApplicable__(false) を送っているので、ここには来ない。
            }
        }
    }

    /** 起動時・復帰時に、ゲーム側へ端末の情報を送り直す(何度送っても安全)。 */
    fun pushFlags() {
        eval("window.__setConsentApplicable__ && window.__setConsentApplicable__(false)")
        val debug = DebugDevice.isDebugDevice(activity)
        eval(
            "window.__setDebugDevice__ && window.__setDebugDevice__($debug)" +
                "; window.__setDebugAdsOff__ && window.__setDebugAdsOff__(${DebugDevice.adsOff(activity)})",
        )
    }

    private fun requestReview() {
        val manager = ReviewManagerFactory.create(activity)
        manager.requestReviewFlow().addOnCompleteListener { task ->
            if (task.isSuccessful && !activity.isFinishing) manager.launchReviewFlow(activity, task.result)
        }
    }

    private fun openUrl(url: String) {
        val uri = Uri.parse(url)
        if (uri.scheme !in setOf("https", "http", "mailto")) return
        try {
            activity.startActivity(Intent(Intent.ACTION_VIEW, uri))
        } catch (e: ActivityNotFoundException) {
            Log.w("GameBridge", "no app for $url", e)
        }
    }
}
