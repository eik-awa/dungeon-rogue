# ダンジョンローグ Android 版

ゲームの中身は iOS 版と同じ `../rogue-like-dungeon/rogue-like-dungeon/kiriwatari-no-mori.jsx` を使います。
ビルドのたびに、次のものを iOS 版のフォルダから写します。

- JSX・React・Babel・フォント・音(`app/build/generated/kwweb/web/`)
- アイコン(`dungeon-rogue.png` から作る)
- 版の番号(Xcode の `MARKETING_VERSION` を versionName に、`CURRENT_PROJECT_VERSION` を versionCode に使う)

JSX を直せば、両方のアプリに同じ変更が入ります。iOS で版の番号を上げれば、Android も同じ番号になります。

## ネイティブ側の対応

| JS からの呼び出し | iOS | Android |
|---|---|---|
| `bgm` | `BGMController` | `GameAudio` |
| `rewardAd` | `RewardedAdController` | `RewardedAds`(`Ads.kt`) |
| バナー | `AdBannerView` | `BannerAds`(`Ads.kt`) |
| `progress` | `logProgress` | `GameAnalytics` |
| `shrineNotify` | `ShrineNotifier` | `ShrineNotifier` |
| `requestReview` | `AppStore.requestReview` | Play のアプリ内レビュー |
| `settings` / `openURL` / `appReady` | `GameWebView` | `GameBridge` |

JS 側は iOS と同じ `window.webkit.messageHandlers.<名前>.postMessage()` を呼びます。
Android では、HTML の先頭(`WebShell.kt`)でこれを `KwAndroid.postMessage()` に送るように作ってあります。
また `window.kwPlatform = "android"` を入れます。そのため JSX は、App Store にしか無いもの(ほかのアプリの紹介)を出しません。

## ビルド

```sh
export JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home
export ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
./gradlew assembleDebug          # 試す版(app/build/outputs/apk/debug/)
./gradlew bundleRelease          # Play に上げる版(app/build/outputs/bundle/release/)
```

## 公開の前に入れるもの(git には入れない)

- `app/google-services.json`: Firebase のコンソールで Android アプリを足して取ります。無くてもビルドできますが、計測を送りません。
- `keystore.properties` と鍵のファイル: リリースの署名に使います。`storeFile` / `storePassword` / `keyAlias` / `keyPassword` を書きます。
- `Ads.kt` の `AdIds`: LevelPlay の管理画面で Android アプリを足し、App Key と広告ユニットの ID を書きます。空のあいだは広告を出しません。
- デバッグ端末: `debug-config.js` の `ANDROID_IDS` に、端末の ANDROID_ID を書きます。ID は `adb logcat -s DebugBadge` で見られます。
