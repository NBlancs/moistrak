package com.moistrak.app

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Process
import android.provider.Settings
import android.util.Base64
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.io.FileInputStream
import java.lang.ref.WeakReference
import java.security.KeyFactory
import java.security.Signature
import java.security.interfaces.ECPublicKey
import java.security.spec.X509EncodedKeySpec
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Native side of GitHub Release in-app updates: ECDSA P-256 signature verification,
 * resumable HTTPS downloads with SHA-256 checking, OTA JS bundle staging/restart, and
 * user-confirmed APK updates via Android's [PackageInstaller].
 */
class MoistrakUpdaterModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  private val worker = Executors.newSingleThreadExecutor()
  private val quick = Executors.newSingleThreadExecutor()
  private val downloading = AtomicBoolean(false)
  private val cancelled = AtomicBoolean(false)

  init {
    active = WeakReference(this)
  }

  override fun getName(): String = "MoistrakUpdater"

  override fun getConstants(): Map<String, Any> = mapOf(
    "updatesEnabled" to OtaBundles.updatesEnabled,
    "buildType" to BuildConfig.BUILD_TYPE,
  )

  @ReactMethod
  fun getInfo(promise: Promise) {
    quick.execute {
      try {
        val info = OtaBundles.info(reactContext)
        val ready = OtaBundles.readyApk(reactContext)
        val map = Arguments.createMap().apply {
          putInt("nativeVersionCode", BuildConfig.VERSION_CODE)
          putString("nativeVersionName", BuildConfig.VERSION_NAME)
          putBoolean("isDebug", BuildConfig.DEBUG)
          putBoolean("updatesEnabled", OtaBundles.updatesEnabled)
          putString("runningVersion", OtaBundles.runningVersion)
          putString("pendingVersion", info.pendingVersion)
          putArray("rejectedVersions", Arguments.fromList(info.rejected))
          putArray("signerSha256", Arguments.fromList(OtaBundles.installedSignerSha256(reactContext)))
          putArray("supportedAbis", Arguments.fromList(Build.SUPPORTED_ABIS.toList()))
          ready?.let {
            putInt("readyApkVersionCode", it.versionCode)
            putString("readyApkSha256", it.sha256)
          }
        }
        promise.resolve(map)
      } catch (error: Exception) {
        promise.reject("E_INFO", error.message, error)
      }
    }
  }

  @ReactMethod
  fun getNetworkState(promise: Promise) {
    try {
      val cm = reactContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
      val caps = cm?.getNetworkCapabilities(cm.activeNetwork)
      val connected = caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
      val unmetered = connected && caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED) == true
      val map = Arguments.createMap().apply {
        putBoolean("connected", connected)
        putBoolean("unmetered", unmetered)
      }
      promise.resolve(map)
    } catch (_: Exception) {
      val map = Arguments.createMap().apply {
        putBoolean("connected", false)
        putBoolean("unmetered", false)
      }
      promise.resolve(map)
    }
  }

  @ReactMethod
  fun verifyManifest(payloadBase64: String, signatureBase64: String, publicKeyBase64: String, promise: Promise) {
    try {
      val key = KeyFactory.getInstance("EC")
        .generatePublic(X509EncodedKeySpec(Base64.decode(publicKeyBase64, Base64.DEFAULT)))
      if (key !is ECPublicKey || key.params.curve.field.fieldSize != 256) {
        promise.reject("E_KEY", "The update signing key must be an ECDSA P-256 key.")
        return
      }
      val payload = Base64.decode(payloadBase64, Base64.DEFAULT)
      val verifier = Signature.getInstance("SHA256withECDSA")
      verifier.initVerify(key)
      verifier.update(payload)
      if (!verifier.verify(Base64.decode(signatureBase64, Base64.DEFAULT))) {
        promise.reject("E_SIGNATURE", "bad signature")
        return
      }
      promise.resolve(String(payload, Charsets.UTF_8))
    } catch (_: Exception) {
      promise.reject("E_SIGNATURE", "bad signature")
    }
  }

  @ReactMethod
  fun downloadBundle(options: ReadableMap, promise: Promise) {
    if (!downloading.compareAndSet(false, true)) {
      promise.reject("E_BUSY", "An update is already downloading.")
      return
    }
    cancelled.set(false)
    val url = options.getString("url") ?: ""
    val version = options.getString("version") ?: ""
    val nativeVersionCode = options.getInt("nativeVersionCode")
    val size = options.getDouble("size").toLong()
    val sha256 = options.getString("sha256") ?: ""

    worker.execute {
      try {
        OtaBundles.download(
          context = reactContext,
          url = url,
          version = version,
          nativeVersionCode = nativeVersionCode,
          size = size,
          sha256 = sha256,
          isCancelled = { cancelled.get() },
          onProgress = { received, total -> emitProgress(received, total) },
        )
        promise.resolve(true)
      } catch (error: OtaBundles.OtaException) {
        promise.reject(error.code, error.message, error)
      } catch (error: Exception) {
        promise.reject("E_DOWNLOAD", "The update could not be saved. Try again.", error)
      } finally {
        downloading.set(false)
      }
    }
  }

  @ReactMethod
  fun downloadApk(options: ReadableMap, promise: Promise) {
    if (!downloading.compareAndSet(false, true)) {
      promise.reject("E_BUSY", "An update is already downloading.")
      return
    }
    cancelled.set(false)
    val url = options.getString("url") ?: ""
    val versionCode = options.getInt("versionCode")
    val size = options.getDouble("size").toLong()
    val sha256 = options.getString("sha256") ?: ""

    worker.execute {
      try {
        OtaBundles.downloadApk(
          context = reactContext,
          url = url,
          versionCode = versionCode,
          size = size,
          sha256 = sha256,
          isCancelled = { cancelled.get() },
          onProgress = { received, total -> emitProgress(received, total) },
        )
        promise.resolve(true)
      } catch (error: OtaBundles.OtaException) {
        promise.reject(error.code, error.message, error)
      } catch (error: Exception) {
        promise.reject("E_DOWNLOAD", "The update could not be saved. Try again.", error)
      } finally {
        downloading.set(false)
      }
    }
  }

  @ReactMethod
  fun canInstallApks(promise: Promise) {
    promise.resolve(reactContext.packageManager.canRequestPackageInstalls())
  }

  @ReactMethod
  fun openInstallPermissionSettings(promise: Promise) {
    try {
      val intent = Intent(
        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
        Uri.parse("package:${reactContext.packageName}"),
      ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      (reactContext.currentActivity ?: reactContext).startActivity(intent)
      promise.resolve(true)
    } catch (error: Exception) {
      promise.reject("E_SETTINGS", "The install setting could not be opened.", error)
    }
  }

  @ReactMethod
  fun installApk(options: ReadableMap, promise: Promise) {
    val versionCode = options.getInt("versionCode")
    val sha256 = options.getString("sha256") ?: ""
    val versionName = options.getString("versionName") ?: ""
    worker.execute {
      try {
        val apk = OtaBundles.verifiedApk(reactContext, versionCode, sha256)
        if (apk == null) {
          promise.reject("E_VERIFY", "The downloaded update is missing or changed on disk, so it was not installed. Download it again.")
          return@execute
        }
        OtaBundles.apkProblem(reactContext, apk, versionCode)?.let { problem ->
          promise.reject("E_SIGNER", problem)
          return@execute
        }
        if (!reactContext.packageManager.canRequestPackageInstalls()) {
          promise.reject("E_PERMISSION", "Allow MOISTRAK to install updates first.")
          return@execute
        }
        val installer = reactContext.packageManager.packageInstaller
        runCatching {
          for (existing in installer.mySessions) {
            if (!existing.isActive) {
              runCatching { installer.abandonSession(existing.sessionId) }
            }
          }
        }
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
          setAppPackageName(reactContext.packageName)
          setSize(apk.length())
          setInstallReason(android.content.pm.PackageManager.INSTALL_REASON_USER)
        }
        val sessionId = installer.createSession(params)
        try {
          installer.openSession(sessionId).use { session ->
            session.openWrite("moistrak.apk", 0, apk.length()).use { output ->
              FileInputStream(apk).use { input -> input.copyTo(output, 1024 * 1024) }
              session.fsync(output)
            }
            val status = PendingIntent.getBroadcast(
              reactContext,
              sessionId,
              Intent(reactContext, MoistrakApkInstallReceiver::class.java).setPackage(reactContext.packageName),
              PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE,
            )
            OtaBundles.markInstalling(reactContext, versionCode, versionName)
            session.commit(status.intentSender)
          }
        } catch (error: Exception) {
          runCatching { installer.abandonSession(sessionId) }
          throw error
        }
        promise.resolve(true)
      } catch (error: Exception) {
        promise.reject("E_INSTALL", "Android could not start installing the update: ${error.message}", error)
      }
    }
  }

  @ReactMethod
  fun cancelDownload() {
    cancelled.set(true)
  }

  @ReactMethod
  fun markLaunchSuccessful(promise: Promise) {
    quick.execute {
      try {
        promise.resolve(OtaBundles.markLaunchSuccessful(reactContext))
      } catch (error: Exception) {
        promise.reject("E_CONFIRM", error.message, error)
      }
    }
  }

  @ReactMethod
  fun restart(promise: Promise) {
    try {
      val intent = Intent(reactContext, MoistrakRestartActivity::class.java)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        .putExtra(MoistrakRestartActivity.EXTRA_PID, Process.myPid())
      val activity = reactContext.currentActivity
      if (activity != null) activity.startActivity(intent) else reactContext.startActivity(intent)
      promise.resolve(true)
    } catch (error: Exception) {
      promise.reject("E_RESTART", "MOISTRAK could not restart itself. Close and reopen the app to finish the update.", error)
    }
  }

  @ReactMethod
  fun addListener(eventName: String) = Unit

  @ReactMethod
  fun removeListeners(count: Double) = Unit

  internal fun emitInstallStatus(status: String, message: String?) {
    if (!reactContext.hasActiveReactInstance()) return
    val payload = Arguments.createMap().apply {
      putString("status", status)
      putString("message", message)
    }
    reactContext.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
      .emit(EVENT_INSTALL_STATUS, payload)
  }

  private fun emitProgress(received: Long, total: Long) {
    if (!reactContext.hasActiveReactInstance()) return
    val payload = Arguments.createMap().apply {
      putDouble("received", received.toDouble())
      putDouble("total", total.toDouble())
    }
    reactContext.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
      .emit(EVENT_PROGRESS, payload)
  }

  override fun invalidate() {
    cancelled.set(true)
    worker.shutdown()
    quick.shutdown()
    super.invalidate()
  }

  companion object {
    const val EVENT_PROGRESS = "MoistrakUpdaterProgress"
    const val EVENT_INSTALL_STATUS = "MoistrakUpdaterInstallStatus"

    private var active: WeakReference<MoistrakUpdaterModule>? = null

    fun reportInstallStatus(status: String, message: String?) {
      active?.get()?.emitInstallStatus(status, message)
    }
  }
}
