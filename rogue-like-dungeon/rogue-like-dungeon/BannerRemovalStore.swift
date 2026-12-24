//
//  BannerRemovalStore.swift
//  rogue-like-dungeon
//
//  バナー広告だけを消す買い切り(非消耗型)の課金。StoreKit 2。
//  リワード広告(復活・雫2倍・祠2倍)と精の結晶には関係しない。消すのは画面下のバナーだけ。
//

import Foundation
import StoreKit
import Combine
import FirebaseAnalytics

final class BannerRemovalStore: ObservableObject {
    static let shared = BannerRemovalStore()

    /// App Store Connect に登録する製品 ID(非消耗型)。登録の手順は PR の説明にある。
    static let productID = "dungeonrogue.remove_banner"
    /// 買ったかどうかの控え。起動直後に StoreKit の確認を待たずにバナーを消すため。
    /// 正しい値は StoreKit(Transaction.currentEntitlements)で確かめ直す。
    private static let cacheKey = "kw_banner_removed"

    /// バナーを消したか(買ったか)。
    @Published private(set) var isBannerRemoved: Bool
    /// 表示用の値段(例「¥400」)。製品を読み込めるまでは nil。
    @Published private(set) var displayPrice: String?
    /// 購入・復元の途中か(ボタンを連打させない)。
    @Published private(set) var busy = false
    /// 設定画面に出す一言(購入できなかった・復元した など)。
    @Published private(set) var message: String?

    private var product: Product?
    private var updatesTask: Task<Void, Never>?

    private init() {
        isBannerRemoved = UserDefaults.standard.bool(forKey: Self.cacheKey)
    }

    /// 起動時に1回呼ぶ。冪等。購入の通知(ほかの端末で買った・承認待ちが通った・返金)を受け取り始め、
    /// 持っているかどうかと値段を読み込む。
    func start() {
        guard updatesTask == nil else { return }
        updatesTask = Task { [weak self] in
            for await result in Transaction.updates {
                await self?.handle(result)
            }
        }
        Task {
            await refreshEntitlement()
            await loadProduct()
        }
    }

    func purchase() async {
        guard !busy, !isBannerRemoved else { return }
        busy = true
        message = nil
        defer { busy = false }
        if product == nil { await loadProduct() }
        guard let product else {
            message = "いまは購入できません。通信を確かめて、もう一度お試しください。"
            log("unavailable")
            return
        }
        do {
            switch try await product.purchase() {
            case .success(let verification):
                await handle(verification)
                if isBannerRemoved {
                    message = "バナー広告を消しました。ありがとうございます。"
                    log("purchased")
                }
            case .pending:
                message = "購入の承認を待っています。承認されると、バナーが消えます。"
                log("pending")
            case .userCancelled:
                log("cancelled")
            @unknown default:
                break
            }
        } catch {
            message = "購入できませんでした。もう一度お試しください。"
            log("failed")
        }
    }

    /// 「購入を復元」。App Store と同期してから、持っているかを確かめ直す。
    func restore() async {
        guard !busy else { return }
        busy = true
        message = nil
        defer { busy = false }
        do {
            try await AppStore.sync()
        } catch {
            message = "復元できませんでした。通信を確かめて、もう一度お試しください。"
            log("restore_failed")
            return
        }
        await refreshEntitlement()
        message = isBannerRemoved ? "購入を復元しました。" : "復元できる購入が見つかりませんでした。"
        log(isBannerRemoved ? "restored" : "restore_none")
    }

    private func loadProduct() async {
        do {
            product = try await Product.products(for: [Self.productID]).first
            displayPrice = product?.displayPrice
        } catch {
            print("[BannerRemoval] product load failed: \(error)")
        }
    }

    /// 持っているかを StoreKit で確かめ直す。
    /// 見つからなかったときに控えを消すのは「返金で取り消された」と分かったときだけにする
    /// (通信やサインインの具合で一時的に見えないだけで、買った人のバナーが戻らないように)。
    private func refreshEntitlement() async {
        for await result in Transaction.currentEntitlements {
            if case .verified(let t) = result, t.productID == Self.productID, t.revocationDate == nil {
                setRemoved(true)
                return
            }
        }
        if let latest = await Transaction.latest(for: Self.productID),
           case .verified(let t) = latest, t.revocationDate != nil {
            setRemoved(false)
        }
    }

    private func handle(_ result: VerificationResult<Transaction>) async {
        guard case .verified(let t) = result else { return }
        if t.productID == Self.productID {
            setRemoved(t.revocationDate == nil)
        }
        await t.finish()
    }

    private func setRemoved(_ value: Bool) {
        guard isBannerRemoved != value else { return }
        isBannerRemoved = value
        UserDefaults.standard.set(value, forKey: Self.cacheKey)
    }

    private func log(_ result: String) {
        Analytics.logEvent("remove_banner", parameters: ["result": result])
    }
}
