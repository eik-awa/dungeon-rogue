plugins {
    id("com.android.application") version "9.5.3" apply false
    id("com.google.gms.google-services") version "4.6.0" apply false
    // AGP に入っている Kotlin(2.2)では、Firebase の今の版(Kotlin 2.4 で作られている)を読めないので上げる
    id("org.jetbrains.kotlin.android") version "2.4.21" apply false
}
