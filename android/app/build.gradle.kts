import java.awt.RenderingHints
import java.awt.image.BufferedImage
import java.util.Properties
import javax.imageio.ImageIO

plugins {
    id("com.android.application")
}

// Firebase の設定ファイルがあるときだけ、Firebase(計測)を有効にする。
// 無くてもビルドでき、計測を送らないだけになる。
val hasFirebaseConfig = file("google-services.json").exists()
if (hasFirebaseConfig) apply(plugin = "com.google.gms.google-services")

// ---- iOS 版と共通のもの -------------------------------------------------------
// ゲーム本体・React・Babel・フォント・音は iOS 版のフォルダにある1組だけを使う(ここに写しを置かない)。
val iosRoot = rootDir.resolve("../rogue-like-dungeon")
val sharedWebDir = iosRoot.resolve("rogue-like-dungeon")

// 版の番号も iOS 版の Xcode の設定から読む(Android の versionName = iOS の MARKETING_VERSION、
// versionCode = CURRENT_PROJECT_VERSION)。iOS で上げれば Android も同じ番号になる。
val pbxproj = iosRoot.resolve("rogue-like-dungeon.xcodeproj/project.pbxproj").readText()
val sharedVersionName = Regex("""MARKETING_VERSION = ([0-9.]+);""").find(pbxproj)!!.groupValues[1]
val sharedVersionCode = Regex("""CURRENT_PROJECT_VERSION = ([0-9]+);""").find(pbxproj)!!.groupValues[1].toInt()

// ビルドのたびに、共通のファイルを assets/web/ に写す(git には入らない build/ の中)
val generatedAssets = layout.buildDirectory.dir("generated/kwweb")
val syncSharedWeb = tasks.register<Sync>("syncSharedWeb") {
    from(sharedWebDir) {
        include("kiriwatari-no-mori.jsx", "babel.min.js", "*.mjs", "fonts/**", "*.mp3")
        // デバッグ端末の一覧(git 管理外)。あれば一緒に写す
        include("debug-config.js")
    }
    into(generatedAssets.map { it.dir("web") })
}

// アイコンも iOS 版の 1024px の画像から作る(Android 用の画像を別に持たない)
val iosIcon = sharedWebDir.resolve("Assets.xcassets/AppIcon.appiconset/dungeon-rogue.png")
val generatedRes = layout.buildDirectory.dir("generated/kwres")
val makeIcons = tasks.register("makeIcons") {
    inputs.file(iosIcon)
    outputs.dir(generatedRes)
    doLast {
        val src = ImageIO.read(iosIcon)
        val out = generatedRes.get().asFile
        // 密度ごとの倍率(mdpi = 1)
        val densities = mapOf("mdpi" to 1.0, "hdpi" to 1.5, "xhdpi" to 2.0, "xxhdpi" to 3.0, "xxxhdpi" to 4.0)
        fun draw(canvas: Int, art: Int, bg: java.awt.Color?): BufferedImage {
            val img = BufferedImage(canvas, canvas, BufferedImage.TYPE_INT_ARGB)
            val g = img.createGraphics()
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC)
            g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY)
            if (bg != null) { g.color = bg; g.fillRect(0, 0, canvas, canvas) }
            val off = (canvas - art) / 2
            g.drawImage(src, off, off, art, art, null)
            g.dispose()
            return img
        }
        for ((name, scale) in densities) {
            val dir = out.resolve("mipmap-$name").apply { mkdirs() }
            // アダプティブアイコンの前景(108dp のうち、見える 72dp に絵を収める)
            val canvas = (108 * scale).toInt()
            ImageIO.write(draw(canvas, (72 * scale).toInt(), null), "png", dir.resolve("ic_launcher_fg.png"))
        }
    }
}
tasks.named("preBuild") { dependsOn(syncSharedWeb, makeIcons) }

// ---- リリース用の署名 ----------------------------------------------------------
// android/keystore.properties(git 管理外)に storeFile / storePassword / keyAlias / keyPassword を書く。
// 無ければリリースのビルドは署名なしになる(Play に上げるときに必要)。
val keystoreProps = Properties().apply {
    val f = rootDir.resolve("keystore.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

android {
    namespace = "com.eikawa.roguelikedungeon"
    // core-ktx などが API 37 で組むことを求める。動く先の要件(targetSdk)は 36 のまま
    compileSdk = 37

    defaultConfig {
        // Google Play に一度出すと変えられない。決めてから最初のアップロードをする
        applicationId = "com.eikawa.roguelikedungeon"
        minSdk = 26
        targetSdk = 36
        versionCode = sharedVersionCode
        versionName = sharedVersionName
    }

    sourceSets["main"].assets.directories.add(generatedAssets.get().asFile.path)
    sourceSets["main"].res.directories.add(generatedRes.get().asFile.path)

    signingConfigs {
        if (keystoreProps.getProperty("storeFile") != null) {
            create("release") {
                storeFile = rootDir.resolve(keystoreProps.getProperty("storeFile"))
                storePassword = keystoreProps.getProperty("storePassword")
                keyAlias = keystoreProps.getProperty("keyAlias")
                keyPassword = keystoreProps.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfigs.findByName("release")?.let { signingConfig = it }
        }
    }

    buildFeatures {
        buildConfig = true
    }
    defaultConfig {
        buildConfigField("boolean", "HAS_FIREBASE", hasFirebaseConfig.toString())
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.20.0")
    implementation("androidx.appcompat:appcompat:1.8.0")
    implementation("androidx.activity:activity-ktx:1.12.0")
    implementation("androidx.core:core-splashscreen:1.2.0")
    implementation("androidx.webkit:webkit:1.18.0")
    // レビューのお願い(iOS の AppStore.requestReview に当たる)
    implementation("com.google.android.play:review-ktx:2.0.2")
    // 計測(iOS と同じ Firebase Analytics)
    implementation(platform("com.google.firebase:firebase-bom:35.3.0"))
    implementation("com.google.firebase:firebase-analytics")
    // 広告(iOS と同じ LevelPlay と Unity Ads のアダプター)
    implementation("com.unity3d.ads-mediation:mediation-sdk:9.8.0")
    implementation("com.unity3d.ads-mediation:unityads-adapter:5.17.0")
    implementation("com.unity3d.ads:unity-ads:4.22.0")
}
