# JS から呼ぶ橋渡し(@JavascriptInterface)の名前を縮めない
-keepclassmembers class com.eikawa.roguelikedungeon.GameBridge {
    @android.webkit.JavascriptInterface <methods>;
}
