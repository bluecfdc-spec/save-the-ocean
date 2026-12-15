import Foundation
import AppIntents
import WidgetKit

// 단축어 앱의 자동화("메시지를 받을 때")에 넣는 동작 — "가계부에 반영".
//  카카오뱅크 카드·계좌 알림 문자를 받는 즉시 (1) 폰에 적어 두어 위젯의 남은 돈에서 바로 빼고,
//  (2) 가계부 서버(Firestore, 가족 계정으로만 읽고 쓰는 곳)에 넣어 앱 화면에도 바로 보이게 한다.
//  분류는 하지 않는다("방금 쓴 돈"으로만 잡힘). 하루 한 번 도는 정리 작업이 항목을 나눈다.

private let smsApiKey = "AIzaSyCdIocQUaG3_A50SZ5I18XJdg8yt92tadA"   // Firebase iOS 앱 키 (앱에 들어가는 공개 식별값)
private let smsBundle = "com.divinegenesis.creambudget"

// k: 같은 결제를 두 번 세지 않기 위한 열쇠(날짜·시각·금액), tail: 문자에 적힌 끝 네 자리, a: 쓴 돈(+)/들어온 돈(−),
// t: 받은 시각(ms), s: 서버에 올렸는지, n: 가맹점
struct PendingSms: Codable {
    var k: String
    var tail: String
    var a: Int
    var t: Double
    var s: Bool
    var n: String
}

enum SmsInbox {
    struct Parsed {
        let tail: String
        let amount: Int
        let key: String
        let name: String
    }

    static func groups(_ pattern: String, _ text: String) -> [String]? {
        guard let re = try? NSRegularExpression(pattern: pattern, options: []) else { return nil }
        let ns = text as NSString
        guard let m = re.firstMatch(in: text, options: [], range: NSRange(location: 0, length: ns.length)) else { return nil }
        return (0..<m.numberOfRanges).map { i in
            let r = m.range(at: i)
            return r.location == NSNotFound ? "" : ns.substring(with: r)
        }
    }

    static func number(_ s: String) -> Int { Int(s.replacingOccurrences(of: ",", with: "")) ?? 0 }

    static func key(_ mo: String, _ d: String, _ h: String, _ mi: String, _ amount: Int) -> String {
        "\(mo)-\(d)_\(h)-\(mi)_\(amount)".replacingOccurrences(of: "-", with: "m", options: [], range: nil)
    }

    // 문자 한 통에서 끝번호·금액을 뽑는다. 가계부와 상관없는 문자면 nil.
    static func parse(_ raw: String) -> Parsed? {
        let text = raw.replacingOccurrences(of: "\n", with: " ").replacingOccurrences(of: "\r", with: " ")
        guard text.contains("카카오뱅크") else { return nil }
        // 예) [카카오뱅크] 카드결제 손*균(6551) 12/12 14:42 9,700원 세븐일레븐
        if let g = groups("카드(결제|취소)[^(]*\\((\\d{4})\\)\\s*(\\d{1,2})/(\\d{1,2})\\s+(\\d{1,2}):(\\d{2})\\s+([\\d,]+)\\s*원\\s*(.*)", text), g.count >= 9 {
            let amt = number(g[7])
            guard amt > 0 else { return nil }
            let signed = g[1] == "취소" ? -amt : amt
            return Parsed(tail: g[2], amount: signed, key: key(g[3], g[4], g[5], g[6], signed), name: g[8].trimmingCharacters(in: .whitespaces))
        }
        // 예) [카카오뱅크] 손*균(2378) 12/14 11:45 출금 26770원쿠팡(쿠페이)
        if let g = groups("\\((\\d{4})\\)\\s*(\\d{1,2})/(\\d{1,2})\\s+(\\d{1,2}):(\\d{2})\\s+(입금|출금)\\s*([\\d,]+)\\s*원\\s*(.*)", text), g.count >= 9 {
            let amt = number(g[7])
            guard amt > 0 else { return nil }
            let signed = g[6] == "입금" ? -amt : amt
            return Parsed(tail: g[1], amount: signed, key: key(g[2], g[3], g[4], g[5], signed), name: g[8].trimmingCharacters(in: .whitespaces))
        }
        return nil
    }

    static func load() -> [PendingSms] {
        guard let text = Shared.get("pending"), let d = text.data(using: .utf8),
              let list = try? JSONDecoder().decode([PendingSms].self, from: d) else { return [] }
        return list
    }

    static func save(_ list: [PendingSms]) {
        guard let d = try? JSONEncoder().encode(list), let text = String(data: d, encoding: .utf8) else { return }
        Shared.set("pending", text)
    }

    // 정리가 끝난 시각(요약의 fold) — 그 전 것은 이미 가계부에 들어갔으므로 폰에서도 지운다
    static func fold() -> Double {
        guard let text = Shared.get("summary"), let d = text.data(using: .utf8),
              let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any],
              let f = o["fold"] as? NSNumber else { return 0 }
        return f.doubleValue
    }

    static func idToken() async -> String? {
        guard let token = Shared.get("refreshToken"), !token.isEmpty else { return nil }
        var req = URLRequest(url: URL(string: "https://securetoken.googleapis.com/v1/token?key=\(smsApiKey)")!)
        req.httpMethod = "POST"
        req.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        req.setValue(smsBundle, forHTTPHeaderField: "X-Ios-Bundle-Identifier")
        let enc = token.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? token
        req.httpBody = "grant_type=refresh_token&refresh_token=\(enc)".data(using: .utf8)
        req.timeoutInterval = 10
        guard let (data, _) = try? await URLSession.shared.data(for: req),
              let o = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return nil }
        return o["id_token"] as? String
    }

    // 서버에 한 건 올리기. 같은 열쇠가 이미 있으면(중복 문자) 올린 것으로 본다.
    static func send(_ p: PendingSms, _ idToken: String, _ project: String) async -> Bool {
        let id = "sms_" + p.k
        guard let url = URL(string: "https://firestore.googleapis.com/v1/projects/\(project)/databases/(default)/documents/genesis_tasks?documentId=\(id)") else { return false }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("Bearer \(idToken)", forHTTPHeaderField: "Authorization")
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.timeoutInterval = 10
        let body: [String: Any] = ["fields": [
            "kind": ["stringValue": "budget_sms"],
            "tail": ["stringValue": p.tail],
            "amount": ["integerValue": String(p.a)],
            "at": ["integerValue": String(Int64(p.t))],
            "name": ["stringValue": p.n]
        ]]
        guard let json = try? JSONSerialization.data(withJSONObject: body) else { return false }
        req.httpBody = json
        guard let (_, resp) = try? await URLSession.shared.data(for: req), let http = resp as? HTTPURLResponse else { return false }
        return (200..<300).contains(http.statusCode) || http.statusCode == 409
    }

    static func handle(_ text: String) async {
        guard let p = parse(text) else { return }
        let now = Date().timeIntervalSince1970 * 1000
        let cut = max(fold(), now - 7 * 86_400_000)
        var list = load().filter { $0.t > cut }
        if !list.contains(where: { $0.k == p.key }) {
            list.append(PendingSms(k: p.key, tail: p.tail, a: p.amount, t: now, s: false, n: p.name))
        }
        save(list)
        WidgetCenter.shared.reloadAllTimelines()          // 먼저 위젯부터 바꾼다 (통신이 느려도 숫자는 바로 맞게)

        guard let project = Shared.get("projectId"), !project.isEmpty, let tok = await idToken() else { return }
        var sent: [String] = []
        for item in list where !item.s {
            if await send(item, tok, project) { sent.append(item.k) }
        }
        if !sent.isEmpty {
            var fresh = load()                              // 그 사이 다른 문자가 들어왔을 수 있으니 다시 읽어서 표시만 고친다
            for i in fresh.indices where sent.contains(fresh[i].k) { fresh[i].s = true }
            save(fresh)
            WidgetCenter.shared.reloadAllTimelines()
        }
    }
}

@available(iOS 16.0, *)
struct ReflectSmsIntent: AppIntent {
    static var title: LocalizedStringResource = "가계부에 반영"
    static var description = IntentDescription("카드·계좌 알림 문자를 가계부 남은 돈과 위젯에 바로 반영합니다.")
    static var openAppWhenRun: Bool = false

    @Parameter(title: "문자 내용")
    var text: String

    func perform() async throws -> some IntentResult {
        await SmsInbox.handle(text)
        return .result()
    }
}
