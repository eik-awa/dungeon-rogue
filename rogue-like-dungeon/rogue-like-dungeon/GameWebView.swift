//
//  GameWebView.swift
//  rogue-like-dungeon
//
//  Created by eiki ogawa on 2026/07/08.
//
//  バンドル内の kiriwatari-no-mori.jsx をそのまま読み込み、
//  WKWebView 上で React + Babel(ブラウザ内トランスパイル)により動かす。
//  JSX が「基盤」のまま──JSX を編集すればアプリの表示もそのまま変わる。
//
//  フォントはアプリに同梱した TTF を、カスタム URL スキーム(kwapp://)経由で
//  バンドルから配信する。React/lucide などは importmap 経由で CDN から読む。
//

import SwiftUI
import WebKit
import StoreKit
import Combine
import AVFoundation
import FirebaseAnalytics

/// JSX ゲームを表示する WKWebView のラッパ。
struct GameWebView: UIViewRepresentable {
    /// カスタムスキーム。ここからバンドルの index.html / フォントを配信する。
    static let scheme = "kwapp"
    static let startURL = URL(string: "\(scheme)://app/index.html")!

    /// React の初回描画完了時に呼ばれるコールバック。
    var onReady: (() -> Void)?

    func makeCoordinator() -> Coordinator {
        Coordinator(onReady: onReady)
    }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.setURLSchemeHandler(GameSchemeHandler(), forURLScheme: Self.scheme)

        // JS → Swift メッセージハンドラ (retain cycle 回避のためプロキシ経由)
        let proxy = WeakScriptMessageProxy(target: context.coordinator)
        config.userContentController.add(proxy, name: "requestReview")
        config.userContentController.add(proxy, name: "shrineNotify")
        config.userContentController.add(proxy, name: "bgm")
        config.userContentController.add(proxy, name: "appReady")
        config.userContentController.add(proxy, name: "settings")
        config.userContentController.add(proxy, name: "openURL")
        config.userContentController.add(proxy, name: "progress")
        config.userContentController.add(proxy, name: "rewardAd")
        config.userContentController.add(proxy, name: "privacy")
        config.userContentController.add(proxy, name: "iap")

        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        webView.isOpaque = false
        webView.backgroundColor = UIColor(red: 0x0a / 255, green: 0x12 / 255, blue: 0x0e / 255, alpha: 1)
        webView.scrollView.backgroundColor = webView.backgroundColor
        webView.scrollView.bounces = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never

        webView.load(URLRequest(url: Self.startURL))
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    /// JS メッセージを処理する Coordinator。BGM は AVAudioPlayer でネイティブ再生。
    final class Coordinator: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
        let bgm = BGMController()
        var onReady: (() -> Void)?
        /// appReady を送ってきた WebView。同意設定の表示可否を後から送り直すために保持する(弱参照)。
        private weak var readyWebView: WKWebView?
        /// 「バナー広告を消す」の状態の変化を JS に送り続けるための購読
        private var iapCancellable: AnyCancellable?
        private var observingConsent = false

        init(onReady: (() -> Void)? = nil) {
            self.onReady = onReady
        }

        // MARK: - WKNavigationDelegate

        /// iOS がメモリ逼迫で WebContent プロセスを破棄すると画面が真っ白のまま戻らない。
        /// 破棄を検知したら再読み込みして復帰させる(JS 側は loadRun()/loadMeta() で
        /// localStorage から状態を復元するため、リロードで続きから再開できる)。
        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            print("[GameWebView] WebContent process terminated — reloading")
            if webView.url != nil {
                webView.reload()
            } else {
                webView.load(URLRequest(url: GameWebView.startURL))
            }
        }

        /// 同意設定の表示可否を WebView(JS)へ送る。何度呼んでも安全(JS 側は値を置き換えるだけ)。
        private func pushConsentApplicable() {
            let applicable = ConsentManager.shared.isRegulationApplicable
            let js = "window.__setConsentApplicable__ && window.__setConsentApplicable__(\(applicable))"
            readyWebView?.evaluateJavaScript(js, completionHandler: nil)
        }

        /// 「バナー広告を消す」の状態(買ったか・値段・途中か・一言)を JS に知らせる。
        /// JS 側はこれを受け取ってはじめて、設定に「広告」の節を出す(ブラウザ版では出ない)。
        private func pushIapState() {
            let store = BannerRemovalStore.shared
            let state: [String: Any] = [
                "removed": store.isBannerRemoved,
                "price": store.displayPrice ?? NSNull(),
                "busy": store.busy,
                "message": store.message ?? NSNull(),
            ]
            guard let data = try? JSONSerialization.data(withJSONObject: state),
                  let json = String(data: data, encoding: .utf8) else { return }
            readyWebView?.evaluateJavaScript("window.__onIapState__ && window.__onIapState__(\(json))", completionHandler: nil)
        }

        private func startObservingIap() {
            guard iapCancellable == nil else { return }
            // @Published は値が変わる直前に流れるので、次の周回で読み直してから送る
            iapCancellable = BannerRemovalStore.shared.objectWillChange
                .receive(on: DispatchQueue.main)
                .sink { [weak self] _ in self?.pushIapState() }
        }

        /// デバッグ端末なら、設定に「デバッグ」の節を出すよう JS に知らせる
        private func pushDebugDevice() {
            let js = "window.__setDebugDevice__ && window.__setDebugDevice__(\(DebugDeviceConfig.isDebugDevice))"
            readyWebView?.evaluateJavaScript(js, completionHandler: nil)
        }

        private func startObservingConsent() {
            guard !observingConsent else { return }
            observingConsent = true
            NotificationCenter.default.addObserver(self, selector: #selector(consentMayHaveChanged),
                                                   name: ConsentManager.didUpdateNotification, object: nil)
            NotificationCenter.default.addObserver(self, selector: #selector(consentMayHaveChanged),
                                                   name: UIApplication.didBecomeActiveNotification, object: nil)
        }

        @objc private func consentMayHaveChanged() {
            DispatchQueue.main.async { [weak self] in self?.pushConsentApplicable() }
        }

        deinit {
            NotificationCenter.default.removeObserver(self)
        }

        func userContentController(_ userContentController: WKUserContentController,
                                   didReceive message: WKScriptMessage) {
            switch message.name {
            case "requestReview":
                DispatchQueue.main.async {
                    guard let scene = UIApplication.shared.connectedScenes
                        .first(where: { $0.activationState == .foregroundActive }) as? UIWindowScene
                    else { return }
                    AppStore.requestReview(in: scene)
                }
            case "shrineNotify":
                guard let body = message.body as? [String: Any] else { return }
                let webView = message.webView
                DispatchQueue.main.async {
                    ShrineNotifier.shared.handle(body) { state in
                        let js = "window.__onShrineNotify__ && window.__onShrineNotify__('\(state)')"
                        webView?.evaluateJavaScript(js, completionHandler: nil)
                    }
                }
            case "bgm":
                bgm.handle(message)
            case "appReady":
                let webView = message.webView
                DispatchQueue.main.async {
                    self.onReady?()
                    self.readyWebView = webView
                    // GDPR/米国州法が実際に適用される地域のユーザーにだけ、
                    // 設定画面の「広告の同意設定を管理」項目を出す。
                    // 判定は同意 SDK の読み込み前だと false になるため、読み込み完了・同意状態の変化・
                    // フォアグラウンド復帰のたびに送り直す。
                    self.pushConsentApplicable()
                    self.pushDebugDevice()
                    self.startObservingConsent()
                }
            case "settings":
                guard let body = message.body as? [String: Any],
                      let sleep = body["sleep"] as? Bool else { return }
                DispatchQueue.main.async {
                    UIApplication.shared.isIdleTimerDisabled = sleep
                }
            case "openURL":
                guard let body = message.body as? [String: Any],
                      let urlString = body["url"] as? String,
                      let url = URL(string: urlString),
                      url.scheme == "https" || url.scheme == "http" || url.scheme == "mailto"
                else { return }
                DispatchQueue.main.async {
                    UIApplication.shared.open(url)
                }
            case "progress":
                guard let body = message.body as? [String: Any],
                      let event = body["event"] as? String else { return }
                logProgress(event: event, body: body)
            case "rewardAd":
                guard let body = message.body as? [String: Any],
                      let context = body["context"] as? String,
                      ["dew", "revive", "eventDew", "rushRevive", "rushCrystal"].contains(context) else { return }
                let webView = message.webView
                DispatchQueue.main.async {
                    RewardedAdController.shared.show(onShowStart: {
                        // 広告の表示が始まった合図。JS 側はここから先の「結果待ちの見張り」を止める。
                        let js = "window.__onRewardAdShowing__ && window.__onRewardAdShowing__('\(context)')"
                        webView?.evaluateJavaScript(js, completionHandler: nil)
                    }) { result in
                        // 広告SDKが視聴完了を返した回数。ゲーム側の reward_granted と突き合わせ、
                        // 視聴完了したのに報酬が渡っていないことをレポートで検知する。
                        if result == .rewarded { Analytics.logEvent("reward_ad_completed", parameters: ["context": context]) }
                        // 結果は "rewarded" | "dismissed" | "unavailable" | "timeout"。
                        // JS 側は文字列・旧 boolean の双方を解釈できる(S1-5)。
                        let js = "window.__onRewardAdResult__ && window.__onRewardAdResult__('\(context)', '\(result.rawValue)')"
                        webView?.evaluateJavaScript(js, completionHandler: nil)
                    }
                }
            case "iap":
                // 設定画面の「バナー広告を消す」「購入を復元」。state は今の状態を聞くだけ
                guard let body = message.body as? [String: Any],
                      let action = body["action"] as? String else { return }
                let webView = message.webView
                DispatchQueue.main.async {
                    if self.readyWebView == nil { self.readyWebView = webView }
                    self.startObservingIap()
                    switch action {
                    case "state":
                        self.pushIapState()
                    case "buy":
                        Task { await BannerRemovalStore.shared.purchase() }
                    case "restore":
                        Task { await BannerRemovalStore.shared.restore() }
                    default:
                        break
                    }
                }
            case "privacy":
                guard let body = message.body as? [String: Any],
                      let action = body["action"] as? String else { return }
                DispatchQueue.main.async {
                    switch action {
                    case "manageConsent":
                        ConsentManager.shared.reopenConsentUI()
                    default:
                        break
                    }
                }
            default:
                break
            }
        }

        /// ステージ進行度などを Firebase Analytics に記録する。
        /// GA4 のカスタムディメンションに使う値は必ず String で送る
        /// (Int のままだと探索レポートで (not set) / 空欄になる)。
        private func logProgress(event: String, body: [String: Any]) {
            /// 数値を0埋め文字列にする(例: 7 → "007")。レポートで番号順に並ぶ。
            func num(_ key: String, _ width: Int) -> String {
                String(format: "%0\(width)ld", (body[key] as? Int) ?? 0)
            }
            func str(_ key: String) -> String { (body[key] as? String) ?? "" }
            func flag(_ key: String) -> String { ((body[key] as? Bool) ?? false) ? "1" : "0" }
            /// エンチャントの id。イベント名に使うので、既知の id 以外は "none" にする(JSX の ENCHANTS と揃える)
            func enchId() -> String {
                let known: Set<String> = ["vampire", "pierce", "weakbane", "resbreak", "swift", "chill", "venom"]
                let id = str("ench")
                return known.contains(id) ? id : "none"
            }

            switch event {
            case "run_start":
                Analytics.logEvent("run_start", parameters: [
                    "stage": num("stage", 2),
                    "floor": num("floor", 3),
                    "clears": num("clears", 2),
                ])
            case "stage_clear":
                Analytics.logEvent("stage_clear", parameters: [
                    "stage": num("stage", 2),
                    "checkpoint": num("checkpoint", 2),
                ])
            case "game_clear":
                Analytics.logEvent("game_clear", parameters: [
                    "clears": num("clears", 2),
                ])
            case "death":
                Analytics.logEvent("player_death", parameters: [
                    "floor": num("floor", 3),
                    "best_floor": num("bestFloor", 3),
                    "enemy_id": str("enemyId"),
                    "is_boss": flag("boss"),
                    "poisoned": flag("poisoned"),
                    "revived": flag("revived"),
                ])
            case "first_death":
                // 初めての冒険(1回目の死亡)で行けた所。Firebase の「イベント」一覧だけで数えられるよう、
                // 1章は層ごと(first_death_f01〜f10)、2章からは章ごと(first_death_s02〜s10)に別名で送る。
                let floor = (body["floor"] as? Int) ?? 0
                let stage = (body["stage"] as? Int) ?? 0
                let name = floor <= 10 ? String(format: "first_death_f%02d", max(1, floor)) : String(format: "first_death_s%02d", min(10, max(2, stage)))
                Analytics.logEvent(name, parameters: ["floor": num("floor", 3)])
            case "boss_kill_stage":
                // 1〜10層(章)ごとに別名のイベントとして送る。GA4 の「イベント」一覧だけで
                // 階層別の到達(ボス討伐)回数が表になる(Exploration での内訳集計が不要)。
                let stage = (body["stage"] as? Int) ?? 0
                guard (1...10).contains(stage) else { break }
                Analytics.logEvent("boss_kill_stage_\(stage)", parameters: [:])
            case "weapon_run_start":
                Analytics.logEvent("weapon_run_start", parameters: [
                    "weapon_type": str("weapon_type"),
                    "floor": num("floor", 3),
                    "ench": enchId(),
                    "ench_lv": num("ench_lv", 1),
                ])
                // エンチャント付きなら、種類ごとに別名でも送る(GA4 のイベント一覧だけで使用数が見られる)
                if enchId() != "none" { Analytics.logEvent("ench_run_start_\(enchId())", parameters: ["ench_lv": num("ench_lv", 1)]) }
            case "weapon_boss_kill":
                Analytics.logEvent("weapon_boss_kill", parameters: [
                    "weapon_type": str("weapon_type"),
                    "stage": num("stage", 2),
                    "ench": enchId(),
                    "ench_lv": num("ench_lv", 1),
                ])
                if enchId() != "none" { Analytics.logEvent("ench_boss_kill_\(enchId())", parameters: ["ench_lv": num("ench_lv", 1)]) }
            case "rush_ench_boss_kill":
                // ボスラッシュで、ボスを倒したときに装備していたエンチャント付き武器
                guard enchId() != "none" else { break }
                Analytics.logEvent("ench_rush_kill_\(enchId())", parameters: [
                    "stage": num("stage", 2),
                    "ench_lv": num("ench_lv", 1),
                ])
            case "event_challenge":
                // 以前は case がなく捨てられていた
                Analytics.logEvent("event_challenge", parameters: [
                    "reward2x": flag("reward2x"),
                    "slot": str("slot"),  // morning / noon / night
                ])
            case "skill_unlock":
                Analytics.logEvent("skill_unlock", parameters: [
                    "skill_id": str("skillId"),
                    "dew_left": (body["dewLeft"] as? Int) ?? 0,  // 合計する数値なので Int のまま
                ])
            case "rush_start":
                // ボスラッシュの開始(挑戦者数と、これまでの最高記録の分布を見る)
                Analytics.logEvent("rush_start", parameters: [
                    "clears": num("clears", 2),
                    "best": num("best", 2),
                ])
            case "rush_boss_kill":
                // 何体目のボスまで倒されているか(難易度の調整用)。章ごとに別名で送り、GA4 のイベント一覧だけで見られるようにする
                let stage = (body["stage"] as? Int) ?? 0
                guard (1...11).contains(stage) else { break }
                Analytics.logEvent("rush_boss_kill_\(stage)", parameters: [:])
            case "rush_end":
                Analytics.logEvent("rush_end", parameters: [
                    "defeated": num("defeated", 2),
                    "cleared": flag("cleared"),
                    "crystals": (body["crystals"] as? Int) ?? 0,  // 合計する数値なので Int のまま
                ])
            case "user_props":
                // 自己ベスト等をユーザープロパティへ(全期間の到達分布を見る用)
                if let best = body["bestFloor"] as? Int {
                    Analytics.setUserProperty(String(format: "%03ld", best), forName: "max_floor")
                    Analytics.setUserProperty(String(format: "%02ld", min(10, (best - 1) / 10 + 1)), forName: "best_stage")
                }
                if let clears = body["clears"] as? Int {
                    Analytics.setUserProperty(String(clears), forName: "total_clears")
                }
            case "reward_granted", "reward_lost":
                // 視聴完了した広告の報酬を渡せたか(ネイティブの reward_ad_completed と突き合わせる)。
                Analytics.logEvent(event, parameters: ["context": str("context"), "reason": str("reason")])
            case "reward_ad_result":
                // リワード広告の視聴結果(不具合①の計測・S2-6)。
                Analytics.logEvent("reward_ad_result", parameters: [
                    "context": str("context"),
                    "result": str("result"),
                ])
            case "item_use":
                // 回復アイテムの効果不発(不具合②)の原因確定用計測・S2-6。
                Analytics.logEvent("item_use", parameters: [
                    "item_id": (body["itemId"] as? String) ?? "",
                    "phase": (body["phase"] as? String) ?? "",
                    "busy": (body["busy"] as? Bool) ?? false ? 1 : 0,
                    "hp_before": (body["hpBefore"] as? Int) ?? -1,
                    "hp_after": (body["hpAfter"] as? Int) ?? -1,
                    "poison_before": (body["poisonBefore"] as? Int) ?? -1,
                    "poison_after": (body["poisonAfter"] as? Int) ?? -1,
                    "inv_before": (body["invBefore"] as? Int) ?? -1,
                    "inv_after": (body["invAfter"] as? Int) ?? -1,
                    "applied": (body["applied"] as? Bool) ?? false ? 1 : 0,
                    "resumed": (body["resumed"] as? Bool) ?? false ? 1 : 0,
                ])
            case "other_app_open":
                // ほかのアプリへの送客(設定の一覧・記念イベントの紹介)。どのアプリを、どこから開いたか
                Analytics.logEvent("other_app_open", parameters: [
                    "app": str("app"),
                    "from": str("from"),
                ])
            default:
                break  // app_hidden など記録不要のもの
            }
        }
    }
}

/// AVAudioPlayer で BGM + SE をネイティブ再生する。
/// .ambient + .mixWithOthers により Apple Music と共存できる。
/// JS Audio は一切使わないことで WebKit による AVAudioSession 上書きを防ぐ。
final class BGMController: NSObject {
    private var bgmPlayer: AVAudioPlayer?
    private var sePlayer:  AVAudioPlayer?
    private var bgmStarted = false
    /// 今「鳴らしているべき」状態か(JS から play / 音量>0 で true、pause / 音量0 で false)。
    /// 電話などの割り込みが終わったときに、鳴らしているべきなら BGM を再開するための判断に使う。
    private var shouldBePlaying = false

    override init() {
        super.init()
        try? AVAudioSession.sharedInstance().setCategory(
            .ambient, mode: .default, options: [.mixWithOthers])
        NotificationCenter.default.addObserver(
            self, selector: #selector(handleAudioInterruption(_:)),
            name: AVAudioSession.interruptionNotification, object: AVAudioSession.sharedInstance())
        if let url = Bundle.main.url(forResource: "Where_the_Willow_Bends", withExtension: "mp3") {
            bgmPlayer = try? AVAudioPlayer(contentsOf: url)
            bgmPlayer?.numberOfLoops = -1
            bgmPlayer?.volume = 0.35
            bgmPlayer?.prepareToPlay()
        }
        if let url = Bundle.main.url(forResource: "attack", withExtension: "mp3") {
            sePlayer = try? AVAudioPlayer(contentsOf: url)
            sePlayer?.volume = 0.68
            sePlayer?.prepareToPlay()
        }
    }

    /// 電話・アラーム・Siri などの割り込みが終わったら、鳴らしているべき状態だった BGM を再開する
    /// (AVAudioPlayer は割り込み後に自動では再開しない)。
    @objc private func handleAudioInterruption(_ notification: Notification) {
        guard let raw = notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
              let type = AVAudioSession.InterruptionType(rawValue: raw),
              type == .ended else { return }
        DispatchQueue.main.async { [weak self] in
            guard let self, self.shouldBePlaying, !(self.bgmPlayer?.isPlaying ?? false) else { return }
            try? AVAudioSession.sharedInstance().setActive(true)
            self.bgmPlayer?.play()
        }
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
    }

    func handle(_ message: WKScriptMessage) {
        guard let body = message.body as? [String: Any],
              let action = body["a"] as? String else { return }
        let channel = body["ch"] as? String ?? "bgm"
        switch channel {
        case "se":  handleSE(action: action, body: body)
        default:    handleBGM(action: action, body: body)
        }
    }

    private func handleBGM(action: String, body: [String: Any]) {
        switch action {
        case "play":
            bgmStarted = true
            shouldBePlaying = true
            let v = (body["v"] as? Double).map { Float($0) } ?? bgmPlayer?.volume ?? 0.35
            bgmPlayer?.volume = v
            if !(bgmPlayer?.isPlaying ?? false) {
                try? AVAudioSession.sharedInstance().setActive(true)
                bgmPlayer?.prepareToPlay()
                bgmPlayer?.play()
            }
        case "pause":
            shouldBePlaying = false
            bgmPlayer?.pause()
        case "volume":
            guard let v = (body["v"] as? Double).map({ Float($0) }) else { return }
            bgmPlayer?.volume = v
            if bgmStarted {
                shouldBePlaying = v > 0
                if v > 0 && !(bgmPlayer?.isPlaying ?? false) { bgmPlayer?.play() }
                else if v <= 0 { bgmPlayer?.pause() }
            }
        default: break
        }
    }

    private func handleSE(action: String, body: [String: Any]) {
        switch action {
        case "play":
            sePlayer?.currentTime = 0
            sePlayer?.play()
        case "volume":
            guard let v = (body["v"] as? Double).map({ Float($0) }) else { return }
            sePlayer?.volume = v
        default: break
        }
    }
}

/// WKUserContentController との強参照ループを断ち切るプロキシ。
private final class WeakScriptMessageProxy: NSObject, WKScriptMessageHandler {
    private weak var target: WKScriptMessageHandler?

    init(target: WKScriptMessageHandler) {
        self.target = target
    }

    func userContentController(_ userContentController: WKUserContentController,
                               didReceive message: WKScriptMessage) {
        target?.userContentController(userContentController, didReceive: message)
    }
}

/// kwapp:// のリクエストをバンドル内リソースへマッピングして配信する。
final class GameSchemeHandler: NSObject, WKURLSchemeHandler {
    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url else {
            urlSchemeTask.didFailWithError(URLError(.badURL)); return
        }
        let name = url.lastPathComponent

        // ルート / index.html は生成した HTML シェルを返す。
        if name.isEmpty || name == "app" || name == "index.html" {
            respond(urlSchemeTask, url: url, data: Data(Self.makeHTML().utf8), mime: "text/html; charset=utf-8")
            return
        }

        // それ以外はバンドルのリソースをファイル名で探す(同梱フォントなど)。
        let ext = (name as NSString).pathExtension
        let base = (name as NSString).deletingPathExtension
        if let fileURL = Bundle.main.url(forResource: base, withExtension: ext),
           let data = try? Data(contentsOf: fileURL) {
            respond(urlSchemeTask, url: url, data: data, mime: Self.mime(for: ext))
        } else {
            urlSchemeTask.didFailWithError(URLError(.fileDoesNotExist))
        }
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {}

    private func respond(_ task: WKURLSchemeTask, url: URL, data: Data, mime: String) {
        let headers = [
            "Content-Type": mime,
            "Content-Length": String(data.count),
            "Access-Control-Allow-Origin": "*",
        ]
        let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
    }

    private static func mime(for ext: String) -> String {
        switch ext.lowercased() {
        case "ttf": return "font/ttf"
        case "otf": return "font/otf"
        case "woff": return "font/woff"
        case "woff2": return "font/woff2"
        case "css": return "text/css; charset=utf-8"
        case "js": return "text/javascript; charset=utf-8"
        case "mjs": return "text/javascript; charset=utf-8"
        case "json": return "application/json; charset=utf-8"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        case "mp3": return "audio/mpeg"
        case "m4a": return "audio/mp4"
        case "wav": return "audio/wav"
        default: return "application/octet-stream"
        }
    }

    /// バンドルの JSX を読み込み、React を動かす HTML シェルへ差し込む。
    static func makeHTML() -> String {
        guard
            let url = Bundle.main.url(forResource: "kiriwatari-no-mori", withExtension: "jsx"),
            let jsx = try? String(contentsOf: url, encoding: .utf8)
        else {
            return errorHTML("kiriwatari-no-mori.jsx がバンドルに見つかりませんでした。")
        }
        return htmlShell(with: jsx)
    }

    private static func htmlShell(with jsx: String) -> String {
        """
        <!DOCTYPE html>
        <html lang="ja">
        <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover">
        <style>
          html, body { height: 100%; margin: 0; background: #0a120e; }
          #root { min-height: 100%; }
          #kw-error { position: fixed; inset: 0; z-index: 999; display: none;
            padding: 24px; color: #d96a5a; background: rgba(6,10,8,.95);
            font: 13px/1.7 -apple-system, sans-serif; white-space: pre-wrap; overflow: auto; }
        </style>
        <script type="importmap">
        {
          "imports": {
            "react": "kwapp://app/react.mjs",
            "react-dom": "kwapp://app/react-dom.mjs",
            "react-dom/client": "kwapp://app/client.mjs",
            "react/jsx-runtime": "kwapp://app/jsx-runtime.mjs",
            "lucide-react": "kwapp://app/lucide-react.mjs"
          }
        }
        </script>
        <script src="kwapp://app/babel.min.js"></script>
        </head>
        <body>
        <div id="root"></div>
        <pre id="kw-error"></pre>
        <script>
          window.kwAppVersion = "\(Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.0")";
          // JSX の永続データ層 (window.storage) を localStorage で満たす。
          window.storage = {
            get: async (k) => ({ value: localStorage.getItem(k) }),
            set: async (k, v) => { localStorage.setItem(k, v); },
          };
          // エラーを画面に出して、真っ黒画面で詰まらないようにする。
          function kwShowError(msg) {
            const el = document.getElementById("kw-error");
            el.style.display = "block";
            el.textContent += msg + "\\n";
          }
          window.addEventListener("error", (e) => kwShowError("Error: " + (e.message || e.error)));
          window.addEventListener("unhandledrejection", (e) => kwShowError("Promise: " + (e.reason && (e.reason.stack || e.reason.message) || e.reason)));
        </script>
        <script type="text/babel" data-type="module" data-presets="react">
        \(jsx)

        // ---- マウント (JSX 本体には手を入れず、ここで描画する) ----
        import { createRoot } from "react-dom/client";
        createRoot(document.getElementById("root")).render(React.createElement(KiriwatariNoMori));
        </script>
        </body>
        </html>
        """
    }

    private static func errorHTML(_ message: String) -> String {
        """
        <!DOCTYPE html><html><head><meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <style>body{margin:0;background:#0a120e;color:#d96a5a;
          font:14px/1.7 -apple-system,sans-serif;padding:24px;}</style>
        </head><body>\(message)</body></html>
        """
    }
}
