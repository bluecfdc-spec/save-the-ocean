import Foundation
import Security
import Capacitor
import WidgetKit

// 앱과 위젯이 같이 쓰는 저장 칸 — 키체인 공유 그룹. (App Group 과 달리 개발자 사이트에서 따로 만들 것이 없다)
enum Shared {
    static let service = "com.divinegenesis.creambudget.shared"
    static var group: String? {
        guard let p = Bundle.main.object(forInfoDictionaryKey: "AppIdentifierPrefix") as? String, !p.isEmpty else { return nil }
        return p + service
    }
    static func base(_ key: String) -> [String: Any] {
        var q: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
                                kSecAttrService as String: service,
                                kSecAttrAccount as String: key]
        if let g = group { q[kSecAttrAccessGroup as String] = g }
        return q
    }
    static func set(_ key: String, _ value: String) {
        let q = base(key)
        SecItemDelete(q as CFDictionary)
        var a = q
        a[kSecValueData as String] = Data(value.utf8)
        a[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        SecItemAdd(a as CFDictionary, nil)
    }
    static func get(_ key: String) -> String? {
        var q = base(key)
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return nil }
        return String(data: d, encoding: .utf8)
    }
    static func remove(_ key: String) { SecItemDelete(base(key) as CFDictionary) }
}

// 가계부 화면(웹)이 넘겨 준 요약 숫자와 로그인 정보를 위젯과 같이 쓰는 저장 칸에 적어 두고 위젯을 새로 그리게 한다.
@objc(BudgetWidgetPlugin)
public class BudgetWidgetPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BudgetWidgetPlugin"
    public let jsName = "BudgetWidget"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise)
    ]
    private let keys = ["summary", "refreshToken", "projectId"]

    @objc func set(_ call: CAPPluginCall) {
        for k in keys {
            if let v = call.getString(k), !v.isEmpty { Shared.set(k, v) }
        }
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }

    @objc func clear(_ call: CAPPluginCall) {
        for k in keys { Shared.remove(k) }
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }
}
