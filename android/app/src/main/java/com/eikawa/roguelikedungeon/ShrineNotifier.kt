package com.eikawa.roguelikedungeon

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject

/**
 * 「次の祠が開いたら知らせる」。iOS 版の ShrineNotifier と同じ指示(on / sync / off / settings)を受ける。
 * 端末の中だけで予約する通知で、サーバーもプッシュ通知も使わない。予約は常に1件だけ。
 * ゲーム側が起動時・挑戦したとき・アプリを離れるときに、次に開く時刻で予約し直す。
 *
 * 正確なアラームの権限(ユーザーの許可が要る)は使わず、Android がまとめて鳴らす幅を10分にする
 * (権限なしで指定できる一番狭い幅)。そのため、知らせは祠が開いてから10分以内に届く。
 * 端末を再起動すると予約は消えるが、次にゲームを起動したときに予約し直される。
 */
object ShrineNotifier {
    const val CHANNEL_ID = "shrine"
    private const val NOTIFICATION_ID = 1001
    private const val EXTRA_FROM_NOTIFICATION = "kw.shrine.open"
    private const val EXTRA_TEXT = "text"
    private const val WINDOW_MS = 10 * 60 * 1000L

    private var permissionLauncher: ActivityResultLauncher<String>? = null
    private var pendingOn: (() -> Unit)? = null
    private var pendingDenied: (() -> Unit)? = null

    /** 通知の許可を求める仕組みは、画面が作られる前に登録しておく必要がある。 */
    fun register(activity: MainActivity) {
        permissionLauncher = activity.registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            val on = pendingOn; val denied = pendingDenied
            pendingOn = null; pendingDenied = null
            if (granted) on?.invoke() else denied?.invoke()
        }
    }

    fun createChannel(context: Context) {
        val nm = context.getSystemService(NotificationManager::class.java)
        val ch = NotificationChannel(CHANNEL_ID, context.getString(R.string.shrine_channel), NotificationManager.IMPORTANCE_DEFAULT)
        ch.description = context.getString(R.string.shrine_channel_desc)
        nm.createNotificationChannel(ch)
    }

    private fun allowed(context: Context): Boolean {
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return false
        return NotificationManagerCompat.from(context).areNotificationsEnabled()
    }

    /** reply には "on"(予約できる)か "denied"(端末の設定で許可されていない)を返す。 */
    fun handle(activity: MainActivity, body: JSONObject, reply: (String) -> Unit) {
        when (body.optString("action")) {
            "on" -> {
                val granted = {
                    if (allowed(activity)) {
                        schedule(activity, body)
                        GameAnalytics.log(activity, "shrine_notify_on")
                        reply("on")
                    } else {
                        GameAnalytics.log(activity, "shrine_notify_denied")
                        reply("denied")
                    }
                }
                val denied = {
                    GameAnalytics.log(activity, "shrine_notify_denied")
                    reply("denied")
                }
                if (Build.VERSION.SDK_INT >= 33 &&
                    ContextCompat.checkSelfPermission(activity, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
                ) {
                    pendingOn = granted; pendingDenied = denied
                    permissionLauncher?.launch(Manifest.permission.POST_NOTIFICATIONS) ?: denied()
                } else granted()
            }
            "sync" -> {
                val ok = allowed(activity)
                if (ok) schedule(activity, body) else cancel(activity)
                reply(if (ok) "on" else "denied")
            }
            "off" -> {
                cancel(activity)
                GameAnalytics.log(activity, "shrine_notify_off")
            }
            "settings" -> {
                val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, activity.packageName)
                activity.startActivity(intent)
            }
        }
    }

    private fun alarmIntent(context: Context, text: String?): PendingIntent {
        val i = Intent(context, ShrineAlarmReceiver::class.java)
        if (text != null) i.putExtra(EXTRA_TEXT, text)
        return PendingIntent.getBroadcast(context, 0, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    private fun schedule(context: Context, body: JSONObject) {
        cancel(context)
        val at = body.optDouble("at", 0.0).toLong()
        val text = body.optString("text")
        if (at - System.currentTimeMillis() <= 1000 || text.isEmpty()) return
        val am = context.getSystemService(AlarmManager::class.java)
        am.setWindow(AlarmManager.RTC_WAKEUP, at, WINDOW_MS, alarmIntent(context, text))
    }

    /** 予約と、もう届いている知らせの両方を片付ける。 */
    private fun cancel(context: Context) {
        context.getSystemService(AlarmManager::class.java).cancel(alarmIntent(context, null))
        NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)
    }

    /** 予約の時刻に呼ばれ、知らせを出す。 */
    fun post(context: Context, text: String) {
        if (!allowed(context)) return
        val open = Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            .putExtra(EXTRA_FROM_NOTIFICATION, true)
        val pi = PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val n = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle("宝樹の祠")
            .setContentText(text)
            .setContentIntent(pi)
            .setAutoCancel(true)
            .build()
        try {
            NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, n)
        } catch (_: SecurityException) {
            // 許可が取り消されていた
        }
    }

    /** 知らせから開いたことを数える(iOS 版の shrine_notify_open と同じ)。 */
    fun onLaunch(context: Context, intent: Intent?) {
        if (intent?.getBooleanExtra(EXTRA_FROM_NOTIFICATION, false) == true) {
            intent.removeExtra(EXTRA_FROM_NOTIFICATION)
            GameAnalytics.log(context, "shrine_notify_open")
        }
    }
}

class ShrineAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val text = intent.getStringExtra("text") ?: return
        ShrineNotifier.post(context, text)
    }
}
