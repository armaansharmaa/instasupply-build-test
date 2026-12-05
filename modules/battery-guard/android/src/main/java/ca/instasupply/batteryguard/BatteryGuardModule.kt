package ca.instasupply.batteryguard

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.Build
import android.os.PowerManager
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private data class BatteryStatus(
  val level: Double?,
  val isLowPowerMode: Boolean,
  val isCharging: Boolean
) {
  fun toMap(): Map<String, Any?> = mapOf(
    "level" to level,
    "isLowPowerMode" to isLowPowerMode,
    "isCharging" to isCharging
  )
}

class BatteryGuardModule : Module() {
  private var receiver: BroadcastReceiver? = null
  private var lastSent: BatteryStatus? = null

  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("BatteryGuard")

    Events("onBatteryStatusChange")

    AsyncFunction("getStatus") {
      snapshot().toMap()
    }

    OnStartObserving {
      startObserving()
    }

    OnStopObserving {
      stopObserving()
    }

    OnDestroy {
      stopObserving()
    }
  }

  @Synchronized
  private fun startObserving() {
    if (receiver != null) return
    val r = object : BroadcastReceiver() {
      override fun onReceive(c: Context, i: Intent) = emitIfChanged()
    }
    val filter = IntentFilter().apply {
      addAction(Intent.ACTION_BATTERY_CHANGED)
      addAction(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED)
    }
    register(r, filter)
    receiver = r
  }

  @Synchronized
  private fun stopObserving() {
    val r = receiver ?: return
    receiver = null
    lastSent = null
    try {
      appContext.reactContext?.applicationContext?.unregisterReceiver(r)
    } catch (_: IllegalArgumentException) {
      // Already unregistered.
    }
  }

  // ACTION_BATTERY_CHANGED also fires on voltage/temperature ticks, so only forward real changes.
  @Synchronized
  private fun emitIfChanged() {
    val status = snapshot()
    if (status == lastSent) return
    lastSent = status
    sendEvent("onBatteryStatusChange", status.toMap())
  }

  private fun snapshot(): BatteryStatus {
    // The sticky intent (not BatteryManager.BATTERY_PROPERTY_CAPACITY) reflects
    // `adb shell dumpsys battery set level 15`, which the demo relies on.
    val intent = register(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
    val level = intent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
    val scale = intent?.getIntExtra(BatteryManager.EXTRA_SCALE, -1) ?: -1
    val status = intent?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
    val powerManager = context.getSystemService(Context.POWER_SERVICE) as PowerManager
    return BatteryStatus(
      level = if (level >= 0 && scale > 0) level.toDouble() / scale else null,
      isLowPowerMode = powerManager.isPowerSaveMode,
      isCharging = status == BatteryManager.BATTERY_STATUS_CHARGING ||
        status == BatteryManager.BATTERY_STATUS_FULL
    )
  }

  // Both actions are protected system broadcasts, so a non-exported receiver still gets them.
  private fun register(receiver: BroadcastReceiver?, filter: IntentFilter): Intent? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      context.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
    } else {
      context.registerReceiver(receiver, filter)
    }
}
