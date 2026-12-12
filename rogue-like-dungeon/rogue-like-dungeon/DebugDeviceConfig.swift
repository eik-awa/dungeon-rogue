//
//  DebugDeviceConfig.swift
//  rogue-like-dungeon
//
//  デバッグ端末判定。IDFV が debug-config.js の VENDOR_IDS に登録されている端末でのみ、
//  Unity Ads(LevelPlay)をテストモード扱いにする(バナーをプレースホルダー化 + Test Suite 起動可)。
//

import Foundation
import UIKit
import Combine

enum DebugDeviceConfig {
    // 許可不要。同一開発者のアプリが1つでも残っていれば固定値を返す
    static var persistentDeviceID: String {
        UIDevice.current.identifierForVendor?.uuidString ?? "unknown"
    }

    private static let registeredIDs: [String] = {
        guard let url = Bundle.main.url(forResource: "debug-config", withExtension: "js"),
              let content = try? String(contentsOf: url, encoding: .utf8) else { return [] }
        let pattern = #"VENDOR_IDS\s*:\s*\[([^\]]*)\]"#
        guard let regex = try? NSRegularExpression(pattern: pattern),
              let match = regex.firstMatch(in: content, range: NSRange(content.startIndex..., in: content)),
              let range = Range(match.range(at: 1), in: content) else { return [] }
        return content[range]
            .components(separatedBy: ",")
            .map {
                $0.trimmingCharacters(in: .whitespacesAndNewlines)
                  .trimmingCharacters(in: CharacterSet(charactersIn: "'\""))
            }
            .filter { !$0.isEmpty }
    }()

    static var isDebugDevice: Bool {
        registeredIDs.contains(persistentDeviceID)
    }
}

/// デバッグ端末だけで使う「広告を出さない」設定(設定画面の「テスト端末」の節で切り替える)。
/// ON のあいだは、バナーの場所を背景色で埋め、リワード広告は何も表示せずにすぐ「視聴完了」を返す。
/// デバッグ端末でない端末では、保存された値に関わらず常に OFF として扱う。
final class DebugAdsSetting: ObservableObject {
    static let shared = DebugAdsSetting()
    private static let key = "kw.debug.adsOff"

    @Published private(set) var adsOff: Bool

    private init() {
        adsOff = DebugDeviceConfig.isDebugDevice && UserDefaults.standard.bool(forKey: Self.key)
    }

    func set(_ off: Bool) {
        guard DebugDeviceConfig.isDebugDevice else { return }
        UserDefaults.standard.set(off, forKey: Self.key)
        adsOff = off
    }
}
