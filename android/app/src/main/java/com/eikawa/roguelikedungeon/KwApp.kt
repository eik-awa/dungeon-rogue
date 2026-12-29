package com.eikawa.roguelikedungeon

import android.app.Application

class KwApp : Application() {
    override fun onCreate() {
        super.onCreate()
        ShrineNotifier.createChannel(this)
    }
}
