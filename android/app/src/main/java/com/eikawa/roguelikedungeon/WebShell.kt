package com.eikawa.roguelikedungeon

import android.content.Context
import android.webkit.WebResourceResponse
import androidx.webkit.WebViewAssetLoader
import java.io.ByteArrayInputStream
import java.io.IOException

/**
 * ゲームを動かす HTML と、同梱ファイル(assets/web/)の配信。
 *
 * iOS 版の GameSchemeHandler(GameWebView.swift)と同じ働きをする。iOS は kwapp://app/ から配るが、
 * Android は WebViewAssetLoader の https://appassets.androidplatform.net/web/ から配る
 * (Android の WebView は https のほうが localStorage や ES モジュールが素直に動くため)。
 * ゲーム本体の JSX は iOS 版と同じファイルを、Babel で変換しながら動かす。
 */
object WebShell {
    const val HOST = "appassets.androidplatform.net"
    const val BASE = "https://$HOST/web/"
    const val START_URL = BASE + "index.html"

    /** JS の window.webkit.messageHandlers.<名前> として用意する橋渡し(iOS 版で登録している名前と同じ)。 */
    val HANDLER_NAMES = listOf(
        "requestReview", "shrineNotify", "bgm", "appReady", "settings",
        "openURL", "progress", "rewardAd", "privacy",
    )

    fun assetLoader(context: Context): WebViewAssetLoader =
        WebViewAssetLoader.Builder()
            .setDomain(HOST)
            .addPathHandler("/web/", WebPathHandler(context.applicationContext))
            .build()

    private class WebPathHandler(private val context: Context) : WebViewAssetLoader.PathHandler {
        override fun handle(path: String): WebResourceResponse? {
            if (path.isEmpty() || path == "index.html") {
                return response("text/html", makeHtml(context).toByteArray(Charsets.UTF_8))
            }
            return try {
                val stream = context.assets.open("web/$path")
                WebResourceResponse(mime(path), if (isText(path)) "utf-8" else null, stream).apply {
                    responseHeaders = mapOf("Access-Control-Allow-Origin" to "*")
                }
            } catch (_: IOException) {
                null // 無いファイルは 404 にする
            }
        }

        private fun response(mime: String, bytes: ByteArray) =
            WebResourceResponse(mime, "utf-8", ByteArrayInputStream(bytes))
    }

    private fun isText(path: String) = path.substringAfterLast('.').lowercase() in setOf("js", "mjs", "css", "json", "html", "jsx")

    /** ES モジュール(.mjs)は JS の MIME でないと読み込まれないので、拡張子から決める。 */
    private fun mime(path: String): String = when (path.substringAfterLast('.').lowercase()) {
        "ttf" -> "font/ttf"
        "otf" -> "font/otf"
        "woff" -> "font/woff"
        "woff2" -> "font/woff2"
        "css" -> "text/css"
        "js", "mjs" -> "text/javascript"
        "json" -> "application/json"
        "png" -> "image/png"
        "jpg", "jpeg" -> "image/jpeg"
        "mp3" -> "audio/mpeg"
        else -> "application/octet-stream"
    }

    private fun makeHtml(context: Context): String {
        val jsx = try {
            context.assets.open("web/kiriwatari-no-mori.jsx").bufferedReader(Charsets.UTF_8).use { it.readText() }
        } catch (_: IOException) {
            return errorHtml("kiriwatari-no-mori.jsx がアプリに入っていませんでした。")
        }
        return htmlShell(jsx)
    }

    /** iOS 版の htmlShell と同じ形。違うのは、配る場所と、window.webkit を Android の橋渡しで用意するところだけ。 */
    private fun htmlShell(jsx: String): String {
        val handlers = HANDLER_NAMES.joinToString(",") { "\"$it\"" }
        return """
<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover">
<style>
  html, body { height: 100%; margin: 0; background: #0a120e; }
  #root { min-height: 100%; }
  #kw-error { position: fixed; inset: 0; z-index: 999; display: none;
    padding: 24px; color: #d96a5a; background: rgba(6,10,8,.95);
    font: 13px/1.7 sans-serif; white-space: pre-wrap; overflow: auto; }
</style>
<script>
  // Android 版の目印。ゲーム側は App Store にしか無いもの(ほかのアプリの紹介など)を出さない
  window.kwPlatform = "android";
  // iOS 版と同じ呼び方(window.webkit.messageHandlers.<名前>.postMessage)で、Android の橋渡しへ送る
  (function () {
    var h = {};
    [$handlers].forEach(function (name) {
      h[name] = { postMessage: function (body) {
        try { KwAndroid.postMessage(name, JSON.stringify(body === undefined ? {} : body)); } catch (e) {}
      } };
    });
    window.webkit = { messageHandlers: h };
  })();
</script>
<script type="importmap">
{
  "imports": {
    "react": "${BASE}react.mjs",
    "react-dom": "${BASE}react-dom.mjs",
    "react-dom/client": "${BASE}client.mjs",
    "react/jsx-runtime": "${BASE}jsx-runtime.mjs",
    "lucide-react": "${BASE}lucide-react.mjs"
  }
}
</script>
<script src="${BASE}babel.min.js"></script>
</head>
<body>
<div id="root"></div>
<pre id="kw-error"></pre>
<script>
  window.kwAppVersion = "${BuildConfig.VERSION_NAME}";
  // JSX の永続データ層 (window.storage) を localStorage で満たす(iOS 版と同じ)
  window.storage = {
    get: async (k) => ({ value: localStorage.getItem(k) }),
    set: async (k, v) => { localStorage.setItem(k, v); },
  };
  function kwShowError(msg) {
    const el = document.getElementById("kw-error");
    el.style.display = "block";
    el.textContent += msg + "\n";
  }
  window.addEventListener("error", (e) => kwShowError("Error: " + (e.message || e.error)));
  window.addEventListener("unhandledrejection", (e) => kwShowError("Promise: " + (e.reason && (e.reason.stack || e.reason.message) || e.reason)));
</script>
<script type="text/babel" data-type="module" data-presets="react">
$jsx

// ---- マウント (JSX 本体には手を入れず、ここで描画する) ----
import { createRoot } from "react-dom/client";
createRoot(document.getElementById("root")).render(React.createElement(KiriwatariNoMori));
</script>
</body>
</html>
""".trimStart()
    }

    private fun errorHtml(message: String) = """
<!DOCTYPE html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>body{margin:0;background:#0a120e;color:#d96a5a;font:14px/1.7 sans-serif;padding:24px;}</style>
</head><body>$message</body></html>
"""
}
