// ダンジョンローグの Android 版。
// ゲーム本体(kiriwatari-no-mori.jsx)と React・フォント・音は iOS 版のフォルダ(../rogue-like-dungeon/rogue-like-dungeon)の
// ものをビルドのたびに写して使う。ゲームの中身は iOS と Android で1つだけ。
pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "dungeon-rogue"
include(":app")
