import ExpoModulesCore
import UIKit

private struct BatteryStatus: Equatable {
  let level: Double?
  let isLowPowerMode: Bool
  let isCharging: Bool

  var dictionary: [String: Any?] {
    ["level": level, "isLowPowerMode": isLowPowerMode, "isCharging": isCharging]
  }

  @MainActor
  static func current() -> BatteryStatus {
    let device = UIDevice.current
    device.isBatteryMonitoringEnabled = true
    // -1.0 when unknown, which is always the case on the simulator.
    let level = device.batteryLevel
    let state = device.batteryState
    return BatteryStatus(
      level: level < 0 ? nil : Double(level),
      isLowPowerMode: ProcessInfo.processInfo.isLowPowerModeEnabled,
      isCharging: state == .charging || state == .full
    )
  }
}

public class BatteryGuardModule: Module {
  // Only touched on the main queue.
  private var observers: [NSObjectProtocol] = []
  private var lastSent: BatteryStatus?

  public func definition() -> ModuleDefinition {
    Name("BatteryGuard")

    Events("onBatteryStatusChange")

    // UIDevice is main-actor bound, so the function body runs on the main queue.
    AsyncFunction("getStatus") { () -> [String: Any?] in
      MainActor.assumeIsolated { BatteryStatus.current().dictionary }
    }.runOnQueue(.main)

    OnStartObserving { [weak self] in
      DispatchQueue.main.async {
        guard let self = self, self.observers.isEmpty else { return }
        MainActor.assumeIsolated { UIDevice.current.isBatteryMonitoringEnabled = true }
        let names: [Notification.Name] = [
          UIDevice.batteryLevelDidChangeNotification,
          UIDevice.batteryStateDidChangeNotification,
          // Posted on an arbitrary thread; the observer queue below moves it to main.
          .NSProcessInfoPowerStateDidChange,
        ]
        // Block-based observers: Module isn't an NSObject, so #selector targets aren't an option.
        self.observers = names.map { name in
          NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
            self?.emitIfChanged()
          }
        }
      }
    }

    OnStopObserving { [weak self] in
      DispatchQueue.main.async {
        guard let self = self else { return }
        self.observers.forEach { NotificationCenter.default.removeObserver($0) }
        self.observers.removeAll()
        self.lastSent = nil
      }
    }
  }

  private func emitIfChanged() {
    let status = MainActor.assumeIsolated { BatteryStatus.current() }
    guard status != lastSent else { return }
    lastSent = status
    sendEvent("onBatteryStatusChange", status.dictionary)
  }
}
