import WidgetKit
import SwiftUI
import Security

// 크림이네 가계부 위젯 3종
//  A "오늘 쓸 돈"(작은) · B "남은 돈"(작은) · C "한눈에"(넓은)
// 숫자는 (1) 앱이 열릴 때 넘겨 준 요약, (2) 위젯이 직접 서버에서 받아 온 요약(genesis_tasks/budget_widget) 중 새것을 쓴다.
// 서버 요약은 매일 자동 반영(tools/budget-sync.mjs) 때도 갱신되므로 앱을 열지 않아도 숫자가 바뀐다.

let apiKey = "AIzaSyCdIocQUaG3_A50SZ5I18XJdg8yt92tadA"   // Firebase iOS 앱 키 (앱에 들어가는 공개 식별값)
let appBundle = "com.divinegenesis.creambudget"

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

struct Wallet: Codable {
    var left: Int = 0
    var pct: Int = 0
    var today: Int = 0
}

struct Summary: Codable {
    var asOf: String = ""
    var period: String = ""
    var end: String? = nil      // 이번 가계부 달의 마지막 날 "YYYY-MM-DD" (하루 한도를 폰 날짜로 다시 계산하는 데 쓴다)
    var daysLeft: Int = 0
    var living: Wallet = Wallet()
    var allowance: Wallet = Wallet()
    var cardNext: Int = 0
    var cardMonth: Int = 0
    var total: Int = 0
}

// 하루 한도와 남은 날은 날짜가 바뀌면 달라지므로, 서버 숫자를 그대로 쓰지 않고 폰의 오늘 날짜로 다시 계산한다.
//  (가계부 화면과 같은 식: 남은 날 = 오늘 다음 날부터 마지막 날까지, 한도 = 남은 돈 ÷ 남은 날, 100원 아래 버림)
func live(_ s: Summary?, at date: Date) -> Summary? {
    guard var s = s, let endText = s.end else { return s }
    var cal = Calendar(identifier: .gregorian)
    cal.timeZone = TimeZone(identifier: "Asia/Seoul") ?? .current
    let f = DateFormatter()
    f.calendar = cal
    f.timeZone = cal.timeZone
    f.locale = Locale(identifier: "en_US_POSIX")
    f.dateFormat = "yyyy-MM-dd"
    guard let end = f.date(from: endText) else { return s }
    let today = cal.startOfDay(for: date)
    guard let d = cal.dateComponents([.day], from: today, to: end).day, d >= 0 else { return s }   // 달이 지났는데 새 숫자가 아직 없으면 그대로 둔다
    let limit: (Int) -> Int = { left in (d > 0 && left > 0) ? (left / d / 100) * 100 : 0 }
    s.daysLeft = d
    s.living.today = limit(s.living.left)
    s.allowance.today = limit(s.allowance.left)
    return s
}

enum Store {
    static func decode(_ text: String?) -> Summary? {
        guard let text = text, let data = text.data(using: .utf8) else { return nil }
        return try? JSONDecoder().decode(Summary.self, from: data)
    }

    static func cached() -> Summary? { decode(Shared.get("summary")) }

    static var signedIn: Bool { !(Shared.get("refreshToken") ?? "").isEmpty }

    // 서버에서 새 요약을 받아 온다. 실패하면 마지막으로 저장해 둔 요약.
    static func refresh() async -> Summary? {
        guard let token = Shared.get("refreshToken"), !token.isEmpty,
              let project = Shared.get("projectId"), !project.isEmpty else { return cached() }
        do {
            var req = URLRequest(url: URL(string: "https://securetoken.googleapis.com/v1/token?key=\(apiKey)")!)
            req.httpMethod = "POST"
            req.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
            req.setValue(appBundle, forHTTPHeaderField: "X-Ios-Bundle-Identifier")
            let enc = token.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? token
            req.httpBody = "grant_type=refresh_token&refresh_token=\(enc)".data(using: .utf8)
            req.timeoutInterval = 12
            let (tokData, _) = try await URLSession.shared.data(for: req)
            guard let tok = try JSONSerialization.jsonObject(with: tokData) as? [String: Any],
                  let idToken = tok["id_token"] as? String else { return cached() }

            var get = URLRequest(url: URL(string: "https://firestore.googleapis.com/v1/projects/\(project)/databases/(default)/documents/genesis_tasks/budget_widget")!)
            get.setValue("Bearer \(idToken)", forHTTPHeaderField: "Authorization")
            get.timeoutInterval = 12
            let (docData, _) = try await URLSession.shared.data(for: get)
            guard let doc = try JSONSerialization.jsonObject(with: docData) as? [String: Any],
                  let fields = doc["fields"] as? [String: Any],
                  let json = fields["json"] as? [String: Any],
                  let text = json["stringValue"] as? String,
                  let fresh = decode(text) else { return cached() }
            Shared.set("summary", text)
            return fresh
        } catch {
            return cached()
        }
    }
}

struct Entry: TimelineEntry {
    let date: Date
    let summary: Summary?
    let signedIn: Bool
}

struct Provider: TimelineProvider {
    static let sample = Summary(asOf: "2026-12-14", period: "11/21~12/20", end: nil, daysLeft: 7,
                                living: Wallet(left: 219800, pct: 62, today: 31400),
                                allowance: Wallet(left: 36000, pct: 91, today: 12800),
                                cardNext: 68500, cardMonth: 12, total: 37000)

    func placeholder(in context: Context) -> Entry { Entry(date: Date(), summary: Provider.sample, signedIn: true) }

    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        if context.isPreview { completion(Entry(date: Date(), summary: Provider.sample, signedIn: true)); return }
        completion(Entry(date: Date(), summary: live(Store.cached(), at: Date()), signedIn: Store.signedIn))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        Task {
            let s = await Store.refresh()
            let now = Date()
            let signedIn = Store.signedIn
            var entries = [Entry(date: now, summary: live(s, at: now), signedIn: signedIn)]
            let next = Calendar.current.date(byAdding: .minute, value: 30, to: now) ?? now.addingTimeInterval(1800)
            // 다음 새로고침 전에 자정이 끼어 있으면, 자정에 맞춰 하루 한도를 새 날짜로 바꿔 보여 준다
            var kst = Calendar(identifier: .gregorian)
            kst.timeZone = TimeZone(identifier: "Asia/Seoul") ?? .current
            if let midnight = kst.date(byAdding: .day, value: 1, to: kst.startOfDay(for: now)), midnight < next {
                entries.append(Entry(date: midnight, summary: live(s, at: midnight), signedIn: signedIn))
            }
            completion(Timeline(entries: entries, policy: .after(next)))
        }
    }
}

// ── 공통 모양 ──
let ink = Color(red: 0.08, green: 0.10, blue: 0.17)
let muted = Color(red: 0.36, green: 0.39, blue: 0.47)
let accent = Color(red: 0.79, green: 0.53, blue: 0.10)
let good = Color(red: 0.12, green: 0.56, blue: 0.49)
let bad = Color(red: 0.75, green: 0.22, blue: 0.17)

func won(_ n: Int) -> String {
    let f = NumberFormatter()
    f.numberStyle = .decimal
    f.groupingSeparator = ","
    return f.string(from: NSNumber(value: n)) ?? String(n)
}

func signed(_ n: Int) -> String { (n < 0 ? "−" : "+") + won(abs(n)) }

struct Bar: View {
    let pct: Int
    var body: some View {
        GeometryReader { g in
            ZStack(alignment: .leading) {
                Capsule().fill(Color.gray.opacity(0.22))
                Capsule().fill(pct >= 90 ? bad : good)
                    .frame(width: g.size.width * CGFloat(min(max(pct, 0), 100)) / 100)
            }
        }
        .frame(height: 6)
    }
}

struct Empty: View {
    let signedIn: Bool
    var body: some View {
        VStack(spacing: 4) {
            Text("크림이네 가계부").font(.system(size: 13, weight: .bold)).foregroundColor(ink)
            Text(signedIn ? "앱을 한 번 열어 주세요" : "앱에서 로그인해 주세요")
                .font(.system(size: 12)).foregroundColor(muted).multilineTextAlignment(.center)
        }
    }
}

// ── A: 오늘 쓸 수 있는 돈 ──
struct TodayView: View {
    let e: Entry
    var body: some View {
        Group {
            if let s = e.summary {
                VStack(alignment: .leading, spacing: 1) {
                    Text("생활비 · 오늘").font(.system(size: 12, weight: .bold)).foregroundColor(muted)
                    Text(won(s.living.today)).font(.system(size: 30, weight: .heavy)).foregroundColor(accent)
                        .minimumScaleFactor(0.5).lineLimit(1)
                    Text("하루 한도 · \(s.daysLeft)일 남음").font(.system(size: 11)).foregroundColor(muted)
                    Spacer(minLength: 4)
                    Text("용돈 · 오늘").font(.system(size: 12, weight: .bold)).foregroundColor(muted)
                    Text(won(s.allowance.today)).font(.system(size: 22, weight: .heavy)).foregroundColor(ink)
                        .minimumScaleFactor(0.5).lineLimit(1)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            } else { Empty(signedIn: e.signedIn) }
        }
        .containerBackground(for: .widget) { Color.white }
    }
}

// ── B: 남은 돈과 막대 ──
struct LeftRow: View {
    let title: String
    let w: Wallet
    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack {
                Text(title).font(.system(size: 12, weight: .bold)).foregroundColor(muted)
                Spacer()
                Text("\(w.pct)%").font(.system(size: 11)).foregroundColor(w.pct >= 90 ? bad : muted)
            }
            Text(won(w.left)).font(.system(size: 21, weight: .heavy)).foregroundColor(w.left < 0 ? bad : ink)
                .minimumScaleFactor(0.5).lineLimit(1)
            Bar(pct: w.pct)
        }
    }
}

struct LeftView: View {
    let e: Entry
    var body: some View {
        Group {
            if let s = e.summary {
                VStack(alignment: .leading, spacing: 6) {
                    LeftRow(title: "생활비", w: s.living)
                    LeftRow(title: "용돈", w: s.allowance)
                    Text("\(s.asOf) 기준").font(.system(size: 9)).foregroundColor(muted)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            } else { Empty(signedIn: e.signedIn) }
        }
        .containerBackground(for: .widget) { Color.white }
    }
}

// ── C: 한눈에 전부 ──
struct AllCell: View {
    let title: String
    let w: Wallet
    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title).font(.system(size: 11, weight: .bold)).foregroundColor(muted)
            Text(won(w.left)).font(.system(size: 20, weight: .heavy)).foregroundColor(w.left < 0 ? bad : ink)
                .minimumScaleFactor(0.5).lineLimit(1)
            Bar(pct: w.pct)
            HStack(spacing: 3) {
                Text("오늘 한도").font(.system(size: 10)).foregroundColor(muted)
                Text(won(w.today)).font(.system(size: 11, weight: .bold)).foregroundColor(accent)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct AllView: View {
    let e: Entry
    var body: some View {
        Group {
            if let s = e.summary {
                VStack(alignment: .leading, spacing: 8) {
                    HStack(alignment: .top, spacing: 16) {
                        AllCell(title: "생활비 남은 돈", w: s.living)
                        AllCell(title: "용돈 남은 돈", w: s.allowance)
                    }
                    HStack(alignment: .top, spacing: 16) {
                        VStack(alignment: .leading, spacing: 1) {
                            Text("다음 달 카드값").font(.system(size: 11, weight: .bold)).foregroundColor(muted)
                            Text(won(s.cardNext)).font(.system(size: 18, weight: .heavy)).foregroundColor(s.cardNext > 0 ? bad : ink)
                                .minimumScaleFactor(0.5).lineLimit(1)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        VStack(alignment: .leading, spacing: 1) {
                            Text("이번 달 토탈").font(.system(size: 11, weight: .bold)).foregroundColor(muted)
                            Text(signed(s.total)).font(.system(size: 18, weight: .heavy)).foregroundColor(s.total < 0 ? bad : good)
                                .minimumScaleFactor(0.5).lineLimit(1)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            } else { Empty(signedIn: e.signedIn) }
        }
        .containerBackground(for: .widget) { Color.white }
    }
}

struct TodayWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "CreamBudgetToday", provider: Provider()) { e in TodayView(e: e) }
            .configurationDisplayName("오늘 쓸 돈")
            .description("생활비와 용돈의 오늘 하루 한도")
            .supportedFamilies([.systemSmall])
    }
}

struct LeftWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "CreamBudgetLeft", provider: Provider()) { e in LeftView(e: e) }
            .configurationDisplayName("남은 돈")
            .description("생활비와 용돈의 남은 돈과 사용률")
            .supportedFamilies([.systemSmall])
    }
}

struct AllWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "CreamBudgetAll", provider: Provider()) { e in AllView(e: e) }
            .configurationDisplayName("한눈에")
            .description("남은 돈, 오늘 한도, 카드값, 이번 달 토탈")
            .supportedFamilies([.systemMedium])
    }
}

@main
struct BudgetWidgets: WidgetBundle {
    var body: some Widget {
        TodayWidget()
        LeftWidget()
        AllWidget()
    }
}
