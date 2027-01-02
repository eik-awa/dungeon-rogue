package com.eikawa.roguelikedungeon

import android.content.Context
import android.os.Bundle
import com.google.firebase.FirebaseApp
import com.google.firebase.analytics.FirebaseAnalytics
import org.json.JSONObject
import java.util.Locale

/**
 * 計測(Firebase Analytics)。iOS 版の GameWebView.Coordinator.logProgress と同じイベント名・値の形で送る。
 * GA4 のカスタムディメンションに使う値は文字列で送る(数値のままだと探索レポートで空欄になるため)。
 * google-services.json が無いビルドでは何もしない。
 */
object GameAnalytics {
    private fun fa(context: Context): FirebaseAnalytics? {
        if (!BuildConfig.HAS_FIREBASE) return null
        if (FirebaseApp.getApps(context).isEmpty()) return null
        return FirebaseAnalytics.getInstance(context)
    }

    /** 値は String / Int / Long / Double をそのまま入れる。 */
    fun log(context: Context, name: String, params: Map<String, Any> = emptyMap()) {
        val f = fa(context) ?: return
        val b = Bundle()
        for ((k, v) in params) when (v) {
            is String -> b.putString(k, v)
            is Int -> b.putLong(k, v.toLong())
            is Long -> b.putLong(k, v)
            is Double -> b.putDouble(k, v)
            is Boolean -> b.putLong(k, if (v) 1 else 0)
        }
        f.logEvent(name, b)
    }

    private fun setUserProperty(context: Context, name: String, value: String) {
        fa(context)?.setUserProperty(name, value)
    }

    private val knownEnchants = setOf("vampire", "pierce", "weakbane", "resbreak", "swift", "chill", "venom")

    fun logProgress(context: Context, event: String, body: JSONObject) {
        /** 数値を0埋め文字列にする(例: 7 → "007")。レポートで番号順に並ぶ。 */
        fun num(key: String, width: Int) = String.format(Locale.US, "%0${width}d", body.optInt(key, 0))
        fun str(key: String) = body.optString(key, "")
        fun flag(key: String) = if (body.optBoolean(key, false)) "1" else "0"
        fun int(key: String, def: Int) = if (body.has(key)) body.optInt(key, def) else def
        fun enchId(): String = str("ench").let { if (it in knownEnchants) it else "none" }
        fun log(name: String, params: Map<String, Any> = emptyMap()) = log(context, name, params)

        when (event) {
            "run_start" -> log("run_start", mapOf("stage" to num("stage", 2), "floor" to num("floor", 3), "clears" to num("clears", 2)))
            "stage_clear" -> log("stage_clear", mapOf("stage" to num("stage", 2), "checkpoint" to num("checkpoint", 2)))
            "game_clear" -> log("game_clear", mapOf("clears" to num("clears", 2)))
            "death" -> log("player_death", mapOf(
                "floor" to num("floor", 3), "best_floor" to num("bestFloor", 3), "enemy_id" to str("enemyId"),
                "is_boss" to flag("boss"), "poisoned" to flag("poisoned"), "revived" to flag("revived"),
            ))
            "first_death" -> {
                val floor = body.optInt("floor", 0)
                val stage = body.optInt("stage", 0)
                val name = if (floor <= 10) String.format(Locale.US, "first_death_f%02d", maxOf(1, floor))
                else String.format(Locale.US, "first_death_s%02d", minOf(10, maxOf(2, stage)))
                log(name, mapOf("floor" to num("floor", 3)))
            }
            "boss_kill_stage" -> {
                val stage = body.optInt("stage", 0)
                if (stage in 1..10) log("boss_kill_stage_$stage")
            }
            "weapon_run_start" -> {
                log("weapon_run_start", mapOf(
                    "weapon_type" to str("weapon_type"), "floor" to num("floor", 3),
                    "ench" to enchId(), "ench_lv" to num("ench_lv", 1),
                ))
                if (enchId() != "none") log("ench_run_start_${enchId()}", mapOf("ench_lv" to num("ench_lv", 1)))
            }
            "weapon_boss_kill" -> {
                log("weapon_boss_kill", mapOf(
                    "weapon_type" to str("weapon_type"), "stage" to num("stage", 2),
                    "ench" to enchId(), "ench_lv" to num("ench_lv", 1),
                ))
                if (enchId() != "none") log("ench_boss_kill_${enchId()}", mapOf("ench_lv" to num("ench_lv", 1)))
            }
            "rush_ench_boss_kill" -> if (enchId() != "none") {
                log("ench_rush_kill_${enchId()}", mapOf("stage" to num("stage", 2), "ench_lv" to num("ench_lv", 1)))
            }
            "event_challenge" -> log("event_challenge", mapOf("reward2x" to flag("reward2x"), "slot" to str("slot")))
            "skill_unlock" -> log("skill_unlock", mapOf("skill_id" to str("skillId"), "dew_left" to body.optInt("dewLeft", 0)))
            "rush_start" -> log("rush_start", mapOf("clears" to num("clears", 2), "best" to num("best", 2)))
            "rush_boss_kill" -> {
                val stage = body.optInt("stage", 0)
                if (stage in 1..11) log("rush_boss_kill_$stage")
            }
            "rush_end" -> log("rush_end", mapOf(
                "defeated" to num("defeated", 2), "cleared" to flag("cleared"), "crystals" to body.optInt("crystals", 0),
            ))
            "user_props" -> {
                if (body.has("bestFloor")) {
                    val best = body.optInt("bestFloor")
                    setUserProperty(context, "max_floor", String.format(Locale.US, "%03d", best))
                    setUserProperty(context, "best_stage", String.format(Locale.US, "%02d", minOf(10, (best - 1) / 10 + 1)))
                }
                if (body.has("clears")) setUserProperty(context, "total_clears", body.optInt("clears").toString())
            }
            // 章の主に負けた/勝ったとき(壁の前の「加護」の効果量を決めるための計測。iOS と同じ形)
            "boss_loss" -> log("boss_loss", mapOf(
                "stage" to num("stage", 2), "boss_hp" to num("bossHp", 3), "max_hp" to num("maxHp", 4),
                "def" to num("def", 3), "atk" to num("atk", 4), "turns" to num("turns", 2),
                "loss_n" to num("lossN", 2), "revived" to flag("revived"),
            ))
            "boss_win" -> log("boss_win", mapOf(
                "stage" to num("stage", 2), "loss_n" to num("lossN", 2), "hp_pct" to num("hpPct", 3),
                "turns" to num("turns", 2), "first" to flag("first"),
            ))
            // 初めての人がタイトルで最初に押したもの(イベント名に入れる)と、押さずに離れたとき
            "first_title_action" -> str("action").let {
                if (it in setOf("forest", "shrine", "shrine_banner", "settings")) log("first_title_$it")
            }
            "first_title_leave" -> log("first_title_leave", mapOf("sec" to num("sec", 4), "action" to str("action")))
            "reward_granted", "reward_lost" -> log(event, mapOf("context" to str("context"), "reason" to str("reason")))
            "reward_ad_result" -> log("reward_ad_result", mapOf("context" to str("context"), "result" to str("result")))
            "item_use" -> log("item_use", mapOf(
                "item_id" to str("itemId"), "phase" to str("phase"), "busy" to flag("busy").toInt(),
                "hp_before" to int("hpBefore", -1), "hp_after" to int("hpAfter", -1),
                "poison_before" to int("poisonBefore", -1), "poison_after" to int("poisonAfter", -1),
                "inv_before" to int("invBefore", -1), "inv_after" to int("invAfter", -1),
                "applied" to flag("applied").toInt(), "resumed" to flag("resumed").toInt(),
            ))
            "other_app_open" -> log("other_app_open", mapOf("app" to str("app"), "from" to str("from")))
            else -> Unit // app_hidden など記録しないもの
        }
    }
}
