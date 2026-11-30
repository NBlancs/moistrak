package com.moistrak.app

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.os.Process

/** Runs in its own `:restart` process to restart MOISTRAK cleanly into a staged OTA bundle. */
class MoistrakRestartActivity : Activity() {

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val mainPid = intent.getIntExtra(EXTRA_PID, -1)
    if (mainPid > 0 && mainPid != Process.myPid()) Process.killProcess(mainPid)

    packageManager.getLaunchIntentForPackage(packageName)?.component?.let { component ->
      startActivity(Intent.makeRestartActivityTask(component))
    }
    finish()
    Runtime.getRuntime().exit(0)
  }

  companion object {
    const val EXTRA_PID = "com.moistrak.app.restart.PID"
    const val PROCESS_SUFFIX = ":restart"
  }
}
