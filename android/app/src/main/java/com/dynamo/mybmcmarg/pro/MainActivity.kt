package com.dynamo.mybmcmarg.pro

import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT)
        )
        registerPlugin(DriveModePlugin::class.java)
        registerPlugin(ImuBumpPlugin::class.java)
        registerPlugin(CivicDispatchPlugin::class.java)
        registerPlugin(VideoImportPlugin::class.java)
        super.onCreate(savedInstanceState)
        VideoImportPlugin.enqueueSharedIntent(applicationContext, intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        VideoImportPlugin.enqueueSharedIntent(applicationContext, intent)
    }
}
