//
//  TrackingIntro.swift
//  rogue-like-dungeon
//
//  トラッキング許可(ATT)の OS のダイアログの前に1回だけ出す、説明の画面。
//
//  Apple の決まりに合わせて、次を守ること:
//  - ボタンは OS のダイアログへ進む1つだけにする(「あとで」「閉じる」を付けない)
//  - ボタンに「許可」の語を使わない。OS のダイアログに似せない
//  - 許可と引き換えの報酬を出さない。許可しなくても遊べる内容を変えない
//

import AppTrackingTransparency
import Combine
import SwiftUI

@MainActor
final class TrackingIntro: ObservableObject {
    static let shared = TrackingIntro()

    @Published private(set) var isPresented = false
    private var continuation: CheckedContinuation<Void, Never>?

    private init() {}

    /// まだ許可・拒否を選んでいない人にだけ説明を出し、「次へ」が押されるまで待つ。
    /// すでに答えた人や、端末の設定でダイアログ自体が出ない人には何も出さずに戻る。
    func presentIfNeeded() async {
        guard ATTrackingManager.trackingAuthorizationStatus == .notDetermined, continuation == nil else { return }
        await withCheckedContinuation { c in
            continuation = c
            isPresented = true
        }
    }

    func proceed() {
        isPresented = false
        continuation?.resume()
        continuation = nil
    }
}

struct TrackingIntroView: View {
    let onNext: () -> Void

    private let gold = Color(red: 0xe8 / 255, green: 0xb4 / 255, blue: 0x4a / 255)
    private let paper = Color(red: 0xe9 / 255, green: 0xe4 / 255, blue: 0xd3 / 255)
    private let night = Color(red: 0x0a / 255, green: 0x12 / 255, blue: 0x0e / 255)

    var body: some View {
        GeometryReader { geo in
            ScrollView {
                VStack(spacing: 28) {
                    Text("はじめる前に")
                        .font(.title2.bold())
                        .foregroundColor(gold)

                    VStack(alignment: .leading, spacing: 18) {
                        Text("このゲームは、広告の収入で無料のまま続けています。")
                        Text("次の画面で許可していただくと、あなたに合った広告が出やすくなり、開発の支えになります。")
                        Text("許可しなくても、遊べる内容も広告の数も変わりません。")
                    }
                    .font(.body)
                    .lineSpacing(6)
                    .foregroundColor(paper)
                    .fixedSize(horizontal: false, vertical: true)

                    Button(action: onNext) {
                        Text("次へ")
                            .font(.headline)
                            .foregroundColor(night)
                            .frame(maxWidth: .infinity, minHeight: 50)
                            .background(gold, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    }
                }
                .frame(maxWidth: 400)
                .padding(32)
                .frame(maxWidth: .infinity, minHeight: geo.size.height)
            }
            .scrollBounceBehavior(.basedOnSize)
        }
        .background(night.ignoresSafeArea())
        .accessibilityAddTraits(.isModal)
    }
}
