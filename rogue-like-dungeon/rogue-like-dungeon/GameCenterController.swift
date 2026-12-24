//
//  GameCenterController.swift
//  rogue-like-dungeon
//
//  Game Center のランキングと実績(DR-010)。報酬は付けない。
//
//  - ログインの確認は、1章のボスを初めて倒したあとにだけ出す(起動直後には出さない)。
//    すでに1章を越えている人は、起動時に JS から届く記録で判断する。
//  - 記録はスマホの中で計算しているので、送る前に上限で切る(最深層は100、ボスラッシュは戦いの数)。
//  - 止めたいときは `isEnabled` を false にする。ログインも送信もせず、タイトルのボタンも出ない。
//

import GameKit
import UIKit
import WebKit

final class GameCenterController: NSObject, GKGameCenterControllerDelegate {
    static let shared = GameCenterController()

    /// Game Center を使うか(止めるときはここを false にする)
    static let isEnabled = true

    /// App Store Connect に登録する ID(登録の表は運営の文書にある)
    enum Leaderboard {
        static let bestFloor = "dr.best_floor"        // 最深層(全期間、最大値)
        static let clears = "dr.clears"               // 全章踏破の回数(全期間、最大値)
        static let rushBest = "dr.rush_best"         // ボスラッシュで倒した数(全期間、最大値)
    }
    enum Achievement {
        static func boss(_ stage: Int) -> String { "dr.boss_\(stage)" } // 各章のボスの初撃破(1〜10)
        static let allClear = "dr.all_clear"                           // 全章踏破
        static let rushAll = "dr.rush_all"                             // ボスラッシュの全ボス撃破
    }

    static let maxFloor = 100
    static let maxRushBattles = 11

    private(set) var isAuthenticated = false
    private var authStarted = false
    private weak var webView: WKWebView?
    /// ログイン前に届いた記録。ログインできたら送る。
    private var pendingProgress: [String: Any]?
    /// 送信済みの実績(同じ実績を何度も送らない)
    private var reportedAchievements = Set<String>()

    func attach(_ webView: WKWebView) {
        self.webView = webView
        pushAvailability()
    }

    // MARK: - JS から

    /// JS の `gameCenter` メッセージ。
    /// - progress: { bestFloor, clears, rushBest, rushClears } 起動時と記録が変わったとき
    /// - bossKill: { stage } 章のボスを倒したとき(ボスラッシュ以外)
    /// - rushEnd: { defeated } ボスラッシュが終わったとき
    /// - open: ランキングの画面を開く
    func handle(_ body: [String: Any]) {
        guard Self.isEnabled, let action = body["action"] as? String else { return }
        switch action {
        case "progress":
            let bestFloor = (body["bestFloor"] as? Int) ?? 1
            if isAuthenticated {
                submitProgress(body)
            } else {
                pendingProgress = body
                // 1章のボスを越えている人(最深層が11以上)だけ、ログインの確認を出す
                if bestFloor > 10 { authenticate() }
            }
        case "bossKill":
            let stage = (body["stage"] as? Int) ?? 0
            guard (1...10).contains(stage) else { return }
            if isAuthenticated {
                report([Achievement.boss(stage)] + (stage == 10 ? [Achievement.allClear] : []))
            } else if stage == 1 {
                authenticate() // 初めて1章のボスを倒した → ここで初めてログインの確認を出す
            }
        case "rushEnd":
            guard isAuthenticated else { return }
            let defeated = min(max((body["defeated"] as? Int) ?? 0, 0), Self.maxRushBattles)
            if defeated > 0 { submit(defeated, to: [Leaderboard.rushBest]) }
            if defeated >= Self.maxRushBattles { report([Achievement.rushAll]) }
        case "open":
            openLeaderboards()
        default:
            break
        }
    }

    // MARK: - ログイン

    private func authenticate() {
        guard Self.isEnabled, !authStarted else { return }
        authStarted = true
        GKLocalPlayer.local.authenticateHandler = { [weak self] viewController, error in
            guard let self else { return }
            if let viewController {
                Self.topViewController()?.present(viewController, animated: true)
                return
            }
            if let error { print("[GameCenter] 認証できなかった: \(error.localizedDescription)") }
            self.isAuthenticated = GKLocalPlayer.local.isAuthenticated
            self.pushAvailability()
            if self.isAuthenticated, let pending = self.pendingProgress {
                self.pendingProgress = nil
                self.submitProgress(pending)
            }
        }
    }

    /// タイトルに「ランキング」のボタンを出すかを JS へ知らせる
    private func pushAvailability() {
        let on = Self.isEnabled && isAuthenticated
        DispatchQueue.main.async {
            self.webView?.evaluateJavaScript("window.__setGameCenter__ && window.__setGameCenter__(\(on))", completionHandler: nil)
        }
    }

    // MARK: - 送信

    private func submitProgress(_ body: [String: Any]) {
        let bestFloor = min(max((body["bestFloor"] as? Int) ?? 1, 1), Self.maxFloor)
        let clears = max((body["clears"] as? Int) ?? 0, 0)
        let rushBest = min(max((body["rushBest"] as? Int) ?? 0, 0), Self.maxRushBattles)
        let rushClears = max((body["rushClears"] as? Int) ?? 0, 0)
        submit(bestFloor, to: [Leaderboard.bestFloor])
        if clears > 0 { submit(clears, to: [Leaderboard.clears]) }
        if rushBest > 0 { submit(rushBest, to: [Leaderboard.rushBest]) } // 全期間なので、これまでの最高記録も送る

        // これまでの進み具合から、取れているはずの実績を送る(ログイン前の分の取り戻し)
        var ids: [String] = []
        for stage in 1...9 where bestFloor > stage * 10 { ids.append(Achievement.boss(stage)) }
        if clears > 0 { ids += [Achievement.boss(10), Achievement.allClear] }
        if rushClears > 0 { ids.append(Achievement.rushAll) }
        report(ids)
    }

    private func submit(_ score: Int, to ids: [String]) {
        GKLeaderboard.submitScore(score, context: 0, player: GKLocalPlayer.local, leaderboardIDs: ids) { error in
            if let error { print("[GameCenter] 記録を送れなかった \(ids): \(error.localizedDescription)") }
        }
    }

    private func report(_ ids: [String]) {
        let fresh = ids.filter { !reportedAchievements.contains($0) }
        guard !fresh.isEmpty else { return }
        let list = fresh.map { id -> GKAchievement in
            let a = GKAchievement(identifier: id)
            a.percentComplete = 100
            a.showsCompletionBanner = true
            return a
        }
        GKAchievement.report(list) { [weak self] error in
            if let error {
                print("[GameCenter] 実績を送れなかった: \(error.localizedDescription)")
            } else {
                DispatchQueue.main.async { self?.reportedAchievements.formUnion(fresh) }
            }
        }
    }

    // MARK: - 画面

    private func openLeaderboards() {
        guard isAuthenticated else { return }
        let vc = GKGameCenterViewController(state: .leaderboards)
        vc.gameCenterDelegate = self
        Self.topViewController()?.present(vc, animated: true)
    }

    func gameCenterViewControllerDidFinish(_ gameCenterViewController: GKGameCenterViewController) {
        gameCenterViewController.dismiss(animated: true)
    }

    private static func topViewController() -> UIViewController? {
        let scene = UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .first { $0.activationState == .foregroundActive } ?? UIApplication.shared.connectedScenes.first as? UIWindowScene
        var top = scene?.windows.first { $0.isKeyWindow }?.rootViewController
        while let presented = top?.presentedViewController { top = presented }
        return top
    }
}
