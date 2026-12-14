import UIKit
import Capacitor

// 앱 안에 넣은 플러그인(BudgetWidgetPlugin)을 웹 화면에서 부를 수 있게 등록한다.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(BudgetWidgetPlugin())
    }
}
