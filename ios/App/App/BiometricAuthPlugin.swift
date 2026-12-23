import Foundation
import Capacitor
import LocalAuthentication

@objc(BiometricAuthPlugin)
public class BiometricAuthPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BiometricAuthPlugin"
    public let jsName = "BiometricAuth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "authenticate", returnType: CAPPluginReturnPromise)
    ]

    private func biometryTypeString(for type: LABiometryType) -> String {
        switch type {
        case .faceID:
            return "faceID"
        case .touchID:
            return "touchID"
        case .none:
            return "none"
        @unknown default:
            return "biometric"
        }
    }

    @objc func isAvailable(_ call: CAPPluginCall) {
        let context = LAContext()
        var authError: NSError?
        let canEvaluate = context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &authError)
        call.resolve([
            "available": canEvaluate,
            "biometryType": biometryTypeString(for: context.biometryType),
            "errorMessage": authError?.localizedDescription ?? ""
        ])
    }

    @objc func authenticate(_ call: CAPPluginCall) {
        let reason = call.getString("reason") ?? "Unlock NeXus"
        let allowDevicePasscodeFallback = call.getBool("allowDevicePasscodeFallback") ?? false
        let context = LAContext()
        context.localizedFallbackTitle = allowDevicePasscodeFallback ? "Use Device Passcode" : "Use 5-Digit PIN"

        let policy: LAPolicy = allowDevicePasscodeFallback
            ? .deviceOwnerAuthentication
            : .deviceOwnerAuthenticationWithBiometrics

        var authError: NSError?
        guard context.canEvaluatePolicy(policy, error: &authError) else {
            let message = authError?.localizedDescription ?? "Face ID or Touch ID is not enabled on this device."
            call.reject(message, "NOT_AVAILABLE", authError)
            return
        }

        let biometryType = biometryTypeString(for: context.biometryType)
        context.evaluatePolicy(policy, localizedReason: reason) { success, evaluateError in
            DispatchQueue.main.async {
                if success {
                    call.resolve([
                        "authenticated": true,
                        "biometryType": biometryType
                    ])
                } else {
                    let laError = evaluateError as? LAError
                    let code: String
                    if let errorCode = laError?.code {
                        switch errorCode {
                        case .userCancel, .appCancel, .systemCancel, .userFallback:
                            code = "CANCELLED"
                        case .biometryLockout:
                            code = "LOCKOUT"
                        case .biometryNotAvailable, .biometryNotEnrolled:
                            code = "NOT_AVAILABLE"
                        default:
                            code = "FAILED"
                        }
                    } else {
                        code = "FAILED"
                    }
                    let message = evaluateError?.localizedDescription ?? "Biometric authentication failed."
                    call.reject(message, code, evaluateError)
                }
            }
        }
    }
}
