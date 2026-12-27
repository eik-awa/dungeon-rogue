package com.eikawa.roguelikedungeon

import android.annotation.SuppressLint
import android.graphics.Color
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.LinearLayout
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.SystemBarStyle
import androidx.appcompat.app.AppCompatActivity
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader

/**
 * ゲームの画面。iOS 版の ContentView + GameWebView に当たる。
 * 上にゲーム(WebView)、下にバナー広告(50dp)を置く。
 */
class MainActivity : AppCompatActivity() {
    lateinit var audio: GameAudio
        private set
    private lateinit var root: LinearLayout
    private lateinit var webHolder: FrameLayout
    private lateinit var bannerHolder: FrameLayout
    private var webView: WebView? = null
    private var bridge: GameBridge? = null
    private lateinit var assetLoader: WebViewAssetLoader
    private var gameReady = false
    private val main = Handler(Looper.getMainLooper())

    override fun onCreate(savedInstanceState: Bundle?) {
        val splash = installSplashScreen()
        super.onCreate(savedInstanceState)
        // ゲームの最初の画面が描けるまで起動画面を出しておく。端末が遅くても18秒で外す(iOS 版と同じ)
        splash.setKeepOnScreenCondition { !gameReady }
        main.postDelayed({ gameReady = true }, 18_000)

        val bg = Color.rgb(0x0a, 0x12, 0x0e)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(bg),
            navigationBarStyle = SystemBarStyle.dark(bg),
        )
        // iOS 版は起動時から画面を消さない(設定の「スリープしない」で切り替える)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        audio = GameAudio(this)
        ShrineNotifier.register(this)
        assetLoader = WebShell.assetLoader(this)

        webHolder = FrameLayout(this)
        bannerHolder = FrameLayout(this).apply { setBackgroundColor(bg) }
        root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(bg)
            addView(webHolder, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
            addView(bannerHolder, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(50)))
        }
        // 状態バー・ナビゲーションバー・カメラの切り欠きの分だけ内側に寄せる。
        // ゲームの CSS は env(safe-area-inset-*) を見ているが、Android ではここで避けるので 0 のままでよい
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
        setContentView(root)

        createWebView()
        refreshBanner()
        LevelPlayAds.initialize(this)

        // 戻るボタン・戻るジェスチャーでゲームを終わらせない(ホームに戻るのと同じにする)
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() { moveTaskToBack(true) }
        })

        ShrineNotifier.onLaunch(this, intent)
    }

    override fun onNewIntent(intent: android.content.Intent) {
        super.onNewIntent(intent)
        ShrineNotifier.onLaunch(this, intent)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createWebView() {
        // 試す版(debug)だけ、パソコンの Chrome から WebView の中を調べられるようにする
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        val wv = WebView(this)
        wv.setBackgroundColor(Color.rgb(0x0a, 0x12, 0x0e))
        wv.overScrollMode = View.OVER_SCROLL_NEVER
        wv.isVerticalScrollBarEnabled = false
        wv.isHorizontalScrollBarEnabled = false
        with(wv.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true // セーブ(localStorage)
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
            setSupportZoom(false)
            builtInZoomControls = false
            // 端末の文字の大きさの設定でゲームの文字が大きくなると、札や画面が崩れる。iOS 版と同じ大きさで描く
            textZoom = 100
        }
        val b = GameBridge(this, wv)
        wv.addJavascriptInterface(b, "KwAndroid")
        wv.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                assetLoader.shouldInterceptRequest(request.url)

            // ゲームの中から外のページへは移らない(リンクは openURL でブラウザに渡す)
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                request.url.host != WebShell.HOST

            // メモリ不足などで WebView の描画のプロセスが落ちたら、作り直して続きから再開する
            // (iOS 版の webViewWebContentProcessDidTerminate と同じ。セーブは localStorage から読み直す)
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                Log.w("MainActivity", "WebView render process gone (crash=${detail.didCrash()}) — recreating")
                webHolder.removeView(view)
                view.destroy()
                webView = null
                createWebView()
                return true
            }
        }
        webHolder.addView(wv, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        webView = wv
        bridge = b
        wv.loadUrl(WebShell.START_URL)
    }

    /** ゲームの最初の画面が描けた(JS の appReady)。 */
    fun onGameReady() {
        gameReady = true
    }

    /** バナーの場所を、今の状態(広告の準備・デバッグ端末)に合わせて作り直す。 */
    fun refreshBanner() {
        BannerAds.attach(this, bannerHolder)
    }

    override fun onResume() {
        super.onResume()
        webView?.onResume()
        audio.onForeground()
        bridge?.pushFlags()
        // 復帰のたびに広告の初期化を試す(iOS 版と同じ。失敗していたときの立て直し)
        LevelPlayAds.initializeIfNeeded(this)
        RewardedAds.recoverIfShowingStuck()
    }

    override fun onPause() {
        // WebView の onPause でページが「隠れた」扱いになり、ゲーム側の visibilitychange(通知の予約し直しなど)が動く
        webView?.onPause()
        audio.onBackground()
        super.onPause()
    }

    override fun onDestroy() {
        audio.release()
        webView?.destroy()
        webView = null
        super.onDestroy()
    }

    fun dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()
}
