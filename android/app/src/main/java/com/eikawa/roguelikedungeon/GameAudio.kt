package com.eikawa.roguelikedungeon

import android.content.Context
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.SoundPool
import org.json.JSONObject

/**
 * BGM と効果音。iOS 版の BGMController と同じ指示(bgm / se の play・pause・volume)を受ける。
 *
 * iOS は .ambient + .mixWithOthers で、ほかのアプリの音楽を止めずに鳴らしている。Android でも
 * オーディオフォーカスを取らずに鳴らし、ほかのアプリの音楽と一緒に鳴るようにする。
 * アプリを離れたら止め、戻ったら「鳴らしているべき」だったときだけ再開する。
 */
class GameAudio(context: Context) {
    private val attrs = AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_GAME)
        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
        .build()

    private var bgm: MediaPlayer? = null
    private var bgmVolume = 0.35f
    private var bgmStarted = false
    /** 今「鳴らしているべき」か(JS から play / 音量>0 で true、pause / 音量0 で false)。 */
    private var shouldBePlaying = false
    private var inForeground = true

    private val sePool = SoundPool.Builder().setMaxStreams(4).setAudioAttributes(attrs).build()
    private var seId = 0
    private var seVolume = 0.68f

    init {
        try {
            context.assets.openFd("web/Where_the_Willow_Bends.mp3").use { fd ->
                bgm = MediaPlayer().apply {
                    setAudioAttributes(attrs)
                    setDataSource(fd.fileDescriptor, fd.startOffset, fd.length)
                    isLooping = true
                    setVolume(bgmVolume, bgmVolume)
                    prepare()
                }
            }
        } catch (_: Exception) { bgm = null }
        try {
            context.assets.openFd("web/attack.mp3").use { fd -> seId = sePool.load(fd, 1) }
        } catch (_: Exception) { seId = 0 }
    }

    fun handle(body: JSONObject) {
        val action = body.optString("a")
        when (body.optString("ch", "bgm")) {
            "se" -> handleSe(action, body)
            else -> handleBgm(action, body)
        }
    }

    private fun handleBgm(action: String, body: JSONObject) {
        val player = bgm ?: return
        when (action) {
            "play" -> {
                bgmStarted = true
                shouldBePlaying = true
                if (body.has("v")) bgmVolume = body.optDouble("v").toFloat()
                player.setVolume(bgmVolume, bgmVolume)
                if (inForeground && !player.isPlaying) player.start()
            }
            "pause" -> {
                shouldBePlaying = false
                if (player.isPlaying) player.pause()
            }
            "volume" -> {
                if (!body.has("v")) return
                bgmVolume = body.optDouble("v").toFloat()
                player.setVolume(bgmVolume, bgmVolume)
                if (bgmStarted) {
                    shouldBePlaying = bgmVolume > 0
                    if (bgmVolume > 0 && inForeground && !player.isPlaying) player.start()
                    else if (bgmVolume <= 0 && player.isPlaying) player.pause()
                }
            }
        }
    }

    private fun handleSe(action: String, body: JSONObject) {
        when (action) {
            "play" -> if (seId != 0 && inForeground) sePool.play(seId, seVolume, seVolume, 1, 0, 1f)
            "volume" -> if (body.has("v")) seVolume = body.optDouble("v").toFloat()
        }
    }

    fun onBackground() {
        inForeground = false
        bgm?.let { if (it.isPlaying) it.pause() }
    }

    fun onForeground() {
        inForeground = true
        bgm?.let { if (shouldBePlaying && !it.isPlaying) it.start() }
    }

    fun release() {
        bgm?.release()
        bgm = null
        sePool.release()
    }
}
