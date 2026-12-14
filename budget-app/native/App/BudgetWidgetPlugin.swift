import Foundation
import Capacitor
import WidgetKit

// 가계부 화면(웹)이 넘겨 준 요약 숫자와 로그인 정보를 위젯과 같이 쓰는 저장 칸(App Group)에 적어 두고 위젯을 새로 그리게 한다.
@objc(BudgetWidgetPlugin)
public class BudgetWidgetPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "BudgetWidgetPlugin"
    public let jsName = "BudgetWidget"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise)
    ]
    private let group = "group.com.divinegenesis.creambudget"
    private let keys = ["summary", "refreshToken", "projectId"]

    @objc func set(_ call: CAPPluginCall) {
        let d = UserDefaults(suiteName: group)
        for k in keys {
            if let v = call.getString(k), !v.isEmpty { d?.set(v, forKey: k) }
        }
        d?.set(Date().timeIntervalSince1970, forKey: "savedAt")
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }

    @objc func clear(_ call: CAPPluginCall) {
        let d = UserDefaults(suiteName: group)
        for k in keys { d?.removeObject(forKey: k) }
        d?.removeObject(forKey: "savedAt")
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }
}
