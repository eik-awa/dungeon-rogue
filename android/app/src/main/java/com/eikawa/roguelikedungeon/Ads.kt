package com.eikawa.roguelikedungeon

import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.graphics.Color
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.Gravity
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.TextView
import com.unity3d.mediation.LevelPlay
import com.unity3d.mediation.LevelPlayAdError
import com.unity3d.mediation.LevelPlayAdInfo
import com.unity3d.mediation.LevelPlayAdSize
import com.unity3d.mediation.LevelPlayConfiguration
import com.unity3d.mediation.LevelPlayInitError
import com.unity3d.mediation.LevelPlayInitListener
import com.unity3d.mediation.LevelPlayInitRequest
import com.unity3d.mediation.banner.LevelPlayBannerAdView
import com.unity3d.mediation.banner.LevelPlayBannerAdViewListener
import com.unity3d.mediation.rewarded.LevelPlayReward
import com.unity3d.mediation.rewarded.LevelPlayRewardedAd
import com.unity3d.mediation.rewarded.LevelPlayRewardedAdListener
import java.lang.ref.WeakReference

/**
 * 広告(LevelPlay)。iOS 版の AdBannerView / RewardedAdController / AdLoadPolicy に当たる。
 *
 * LevelPlay の管理画面で Android のアプリを登録し、そこで出る App Key と広告ユニットの ID を下に書く。
 * 空のあいだは SDK を起動せず、バナーの場所は背景色で埋め、リワード広告は "unavailable" を返す
 * (ゲーム側は「広告を読み込めませんでした」を出すだけで、遊ぶのには困らない)。
 */
object AdIds {
    const val APP_KEY = ""          // LevelPlay の Android アプリの App Key
    const val BANNER_UNIT = ""      // バナーの広告ユニット ID
    const val REWARDED_UNIT = ""    // リワード広告の広告ユニット ID

    val configured get() = APP_KEY.isNotEmpty()
}

/** iOS 版の AdLoadPolicy と同じ値。調整するときは両方そろえる。 */
object AdLoadPolicy {
    /** ロード失敗の n 回目の後に待つ秒数。最後の値が上限。 */
    val retryDelaysSec = longArrayOf(10, 30, 60, 120, 300)
    const val DISPLAY_FAILED_RETRY_SEC = 10L
    /** 広告ボタンを押したとき、ロードを待つ最大秒数。 */
    const val SHOW_WAIT_SEC = 15L

    fun isNoFill(code: Int) = code == 509 || code == 1058
}

/** ゲーム側(JSX)に返す結果。文字列は iOS 版の RewardAdResult と同じ。 */
enum class RewardAdResult(val raw: String) {
    REWARDED("rewarded"), DISMISSED("dismissed"), NOFILL("nofill"),
    NONETWORK("nonetwork"), UNAVAILABLE("unavailable"), TIMEOUT("timeout");

    companion object {
        fun classify(code: Int) = when (code) {
            509, 1058 -> NOFILL
            520 -> NONETWORK
            else -> UNAVAILABLE
        }
    }
}

/** SDK の初期化(iOS 版の LevelPlayAdsController)。 */
object LevelPlayAds {
    private enum class State { IDLE, INITIALIZING, READY, FAILED }
    private var state = State.IDLE
    private var retryCount = 0
    private val main = Handler(Looper.getMainLooper())
    private var appContext: Context? = null
    private val readyListeners = mutableListOf<() -> Unit>()

    val isReady get() = state == State.READY

    fun onReady(block: () -> Unit) {
        if (isReady) block() else readyListeners += block
    }

    fun initialize(activity: Activity) {
        if (!AdIds.configured || state != State.IDLE) return
        appContext = activity.applicationContext
        start()
    }

    /** 復帰のたびに呼ぶ。失敗していたらやり直す。 */
    fun initializeIfNeeded(activity: Activity) {
        if (!AdIds.configured) return
        appContext = activity.applicationContext
        if (state == State.IDLE || state == State.FAILED) start()
    }

    private fun start() {
        val ctx = appContext ?: return
        state = State.INITIALIZING
        // Test Suite は、このメタデータを入れてから初期化しないと開けない。デバッグ端末だけ
        if (DebugDevice.isDebugDevice(ctx)) LevelPlay.setMetaData("is_test_suite", "enable")
        val request = LevelPlayInitRequest.Builder(AdIds.APP_KEY).build()
        LevelPlay.init(ctx, request, object : LevelPlayInitListener {
            override fun onInitSuccess(configuration: LevelPlayConfiguration) {
                main.post {
                    Log.i("Ads", "LevelPlay init success")
                    state = State.READY
                    retryCount = 0
                    val ls = readyListeners.toList(); readyListeners.clear()
                    ls.forEach { it() }
                    RewardedAds.preload()
                }
            }

            override fun onInitFailed(error: LevelPlayInitError) {
                main.post {
                    Log.w("Ads", "LevelPlay init failed: $error")
                    state = State.FAILED
                    // 5→15→30→60秒、以降60秒(iOS 版と同じ)
                    val delays = longArrayOf(5, 15, 30, 60)
                    val d = delays[minOf(retryCount, delays.size - 1)]
                    retryCount++
                    main.postDelayed({ if (state == State.FAILED) start() }, d * 1000)
                }
            }
        })
    }

    fun launchTestSuite(context: Context) {
        LevelPlay.launchTestSuite(context)
    }
}

/** バナー(画面の一番下、高さ 50dp)。 */
object BannerAds {
    private var banner: LevelPlayBannerAdView? = null

    fun attach(activity: MainActivity, holder: FrameLayout) {
        holder.removeAllViews()
        banner?.destroy()
        banner = null
        when {
            !AdIds.configured -> Unit // 背景色のまま
            DebugDevice.adsOff(activity) -> Unit
            DebugDevice.isDebugDevice(activity) -> holder.addView(testModePlaceholder(activity))
            else -> LevelPlayAds.onReady { show(activity, holder) }
        }
    }

    private fun show(activity: MainActivity, holder: FrameLayout) {
        if (activity.isDestroyed || AdIds.BANNER_UNIT.isEmpty()) return
        val config = LevelPlayBannerAdView.Config.Builder().setAdSize(LevelPlayAdSize.BANNER).build()
        val view = LevelPlayBannerAdView(activity, AdIds.BANNER_UNIT, config)
        view.setBannerListener(object : LevelPlayBannerAdViewListener {
            override fun onAdLoaded(adInfo: LevelPlayAdInfo) { Log.i("Ads", "banner loaded") }
            override fun onAdLoadFailed(error: LevelPlayAdError) { Log.w("Ads", "banner load failed: $error") }
        })
        holder.addView(view, FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.MATCH_PARENT, Gravity.CENTER,
        ))
        view.loadAd()
        banner = view
    }

    /** デバッグ端末では本番の広告を出さず、「テストモード」と出す。押すと Test Suite を開く(iOS 版と同じ)。 */
    private fun testModePlaceholder(activity: MainActivity) = TextView(activity).apply {
        text = "テストモード"
        textSize = 11f
        gravity = Gravity.CENTER
        setTextColor(Color.rgb(0x8c, 0x8c, 0x8c))
        setBackgroundColor(Color.rgb(0x2e, 0x2e, 0x2e))
        layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        setOnClickListener { if (LevelPlayAds.isReady) LevelPlayAds.launchTestSuite(activity) }
    }
}

/**
 * リワード広告。iOS 版の RewardedAdController の流れに合わせる:
 * - 用意できていればすぐ出す。無ければ1回ロードして最大15秒待つ(待ちきれなければ timeout)
 * - 報酬の通知(onAdRewarded)と閉じた通知(onAdClosed)の順番は保証されないので、閉じたあと少し待ってから確定する
 * - デバッグ端末では本番の広告を使わず、数秒の「テスト広告」で rewarded を返す
 */
object RewardedAds {
    private val main = Handler(Looper.getMainLooper())
    private var ad: LevelPlayRewardedAd? = null
    private var loading = false
    private var failures = 0

    private var isShowing = false
    private var rewardGranted = false
    private var onResult: ((RewardAdResult) -> Unit)? = null
    private var pending: ((RewardAdResult) -> Unit)? = null
    private var pendingActivity: WeakReference<Activity>? = null
    private var pendingShowStart: (() -> Unit)? = null
    private var pendingSeq = 0
    private var showingSince = 0L

    fun show(activity: Activity, onShowStart: () -> Unit, completion: (RewardAdResult) -> Unit) {
        if (DebugDevice.isDebugDevice(activity)) {
            onShowStart()
            if (DebugDevice.adsOff(activity)) { completion(RewardAdResult.REWARDED); return }
            showDebugTestAd(activity, completion)
            return
        }
        if (!AdIds.configured || AdIds.REWARDED_UNIT.isEmpty()) { completion(RewardAdResult.UNAVAILABLE); return }
        if (isShowing) { completion(RewardAdResult.UNAVAILABLE); return }
        completePending(RewardAdResult.DISMISSED) // 前の依頼が待ちのまま残っていたら打ち切る

        val current = ad
        if (current != null && current.isAdReady()) {
            onResult = completion
            beginShowing(activity, current, onShowStart)
            return
        }
        // 用意できていない: ロードして最大15秒待つ
        val seq = ++pendingSeq
        pending = completion
        pendingActivity = WeakReference(activity)
        pendingShowStart = onShowStart
        load()
        main.postDelayed({
            if (pendingSeq == seq && pending != null) {
                Log.w("Ads", "rewarded show timed out")
                completePending(RewardAdResult.TIMEOUT)
            }
        }, AdLoadPolicy.SHOW_WAIT_SEC * 1000)
    }

    private fun completePending(result: RewardAdResult) {
        val cb = pending ?: return
        pending = null; pendingActivity = null; pendingShowStart = null
        cb(result)
    }

    fun preload() {
        if (AdIds.REWARDED_UNIT.isNotEmpty()) load()
    }

    private fun load() {
        if (!LevelPlayAds.isReady || loading || isShowing) return
        if (ad?.isAdReady() == true) return
        loading = true
        val newAd = ad ?: LevelPlayRewardedAd(AdIds.REWARDED_UNIT).also { ad = it }
        newAd.setListener(listener)
        newAd.loadAd()
    }

    private fun scheduleRetry(delaySec: Long) {
        main.postDelayed({ load() }, delaySec * 1000)
    }

    private fun beginShowing(activity: Activity, target: LevelPlayRewardedAd, onShowStart: () -> Unit) {
        isShowing = true
        rewardGranted = false
        showingSince = System.currentTimeMillis()
        onShowStart()
        target.showAd(activity)
    }

    private fun finish(result: RewardAdResult) {
        val cb = onResult ?: return
        onResult = null
        cb(result)
    }

    private fun endShowing() {
        isShowing = false
        ad = null // 一度出した広告は使い回さず、次のロードで作り直す
    }

    /** 復帰時に呼ぶ。「広告は閉じたのに閉じた通知が来ない」まま固まっていたら、結果を確定させる。 */
    fun recoverIfShowingStuck() {
        if (!isShowing) return
        val since = showingSince
        main.postDelayed({
            if (isShowing && showingSince == since && System.currentTimeMillis() - since > 2_500) {
                // 復帰して2.5秒たってもまだ表示中の印が残っている → 画面には広告が無いので確定する
                finish(if (rewardGranted) RewardAdResult.REWARDED else RewardAdResult.DISMISSED)
                endShowing()
                load()
            }
        }, 2_500)
    }

    private val listener = object : LevelPlayRewardedAdListener {
        override fun onAdLoaded(adInfo: LevelPlayAdInfo) {
            loading = false
            failures = 0
            // 待っている依頼があれば、ここで出す
            val cb = pending
            val act = pendingActivity?.get()
            val start = pendingShowStart
            val current = ad
            if (cb != null && act != null && !act.isFinishing && current != null && current.isAdReady()) {
                pending = null; pendingActivity = null; pendingShowStart = null
                onResult = cb
                beginShowing(act, current, start ?: {})
            }
        }

        override fun onAdLoadFailed(error: LevelPlayAdError) {
            loading = false
            ad = null
            failures++
            val code = error.getErrorCode()
            Log.w("Ads", "rewarded load failed code=$code")
            completePending(RewardAdResult.classify(code))
            val delays = AdLoadPolicy.retryDelaysSec
            scheduleRetry(delays[maxOf(0, minOf(failures - 1, delays.size - 1))])
        }

        override fun onAdDisplayed(adInfo: LevelPlayAdInfo) {}

        override fun onAdDisplayFailed(error: LevelPlayAdError, adInfo: LevelPlayAdInfo) {
            if (!isShowing) return
            Log.w("Ads", "rewarded display failed code=${error.getErrorCode()}")
            finish(RewardAdResult.UNAVAILABLE)
            endShowing()
            failures++
            scheduleRetry(AdLoadPolicy.DISPLAY_FAILED_RETRY_SEC)
        }

        override fun onAdRewarded(reward: LevelPlayReward, adInfo: LevelPlayAdInfo) {
            if (!isShowing) return
            rewardGranted = true
            finish(RewardAdResult.REWARDED)
        }

        override fun onAdClosed(adInfo: LevelPlayAdInfo) {
            if (!isShowing) return
            if (rewardGranted) { endShowing(); load(); return }
            // 報酬の通知が閉じた通知より後に来ることがあるので、1.5秒待ってから確定する
            val since = showingSince
            main.postDelayed({
                if (!isShowing || showingSince != since) return@postDelayed
                if (!rewardGranted) finish(RewardAdResult.DISMISSED)
                endShowing()
                load()
            }, 1_500)
        }
    }

    private fun showDebugTestAd(activity: Activity, completion: (RewardAdResult) -> Unit) {
        val dialog = AlertDialog.Builder(activity)
            .setTitle("テスト広告")
            .setMessage("デバッグ端末のため、テスト広告を表示しています…")
            .setCancelable(false)
            .show()
        main.postDelayed({
            if (dialog.isShowing) dialog.dismiss()
            completion(RewardAdResult.REWARDED)
        }, 3_000)
    }
}
