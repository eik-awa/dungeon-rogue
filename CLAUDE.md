# ダンジョンローグ(霧渡りの森)

iOS のローグライクRPG。ゲーム本体は `rogue-like-dungeon/rogue-like-dungeon/kiriwatari-no-mori.jsx`(React を WebView で動かす)。Swift 側は広告(LevelPlay)、Firebase、レビュー依頼など。

## 言葉

- 説明、PR、コミットメッセージ、コードのコメントは日本語で書く。
- コミットメッセージと PR に AI の署名行(`Co-Authored-By` や「Generated with」)を付けない。

## 変えてはいけないもの

1. **精の結晶(宝樹の雫)の獲得量を増やさない。** 案としても出さない。リワード広告とつながった収益の中核で、配る量を増やすと広告を見る理由が減る。
2. **難易度(`BALANCE`、`RUSH` の敵とボスの数値)を変えない。** 今は調整しない方針。
3. 離脱や周回のだるさへの対策は、結晶の量や敵の数値ではなく、見せ方・遊びの変化・イベントで考える。

`rogue-like-dungeon/tests/test102_crystal_and_balance_guard.js` が、これらの値を `tests/guard_snapshot.json` に固定している。このテストが落ちたら、変更を戻す。固定値の更新(`UPDATE_GUARD=1`)は、利用者がはっきり頼んだときだけ行う。

## 変更の手順

- `kiriwatari-no-mori.jsx` を変えるときは、`regression-guard` スキルの手順に従う。
- テストは `rogue-like-dungeon/tests` で `npm test`。全部通ってから PR にする。
- 変更に合わせてテストを足す。ファイル名は `test<番号>_<内容>.js`(番号は今ある最大の次)。

## AI が自動で動くとき(Orca の定期実行など)

- main に直接 push しない。作業用のブランチで、PR(できれば下書き)を作る。
- PR をマージしない。App Store に申請しない。バージョン番号を上げない。
- 1回の実行で扱う改善は1つだけにして、差分を小さくする。
- 何を変えたか、どう確かめたか、残っている心配を、PR の説明に日本語で書く。
- 運営の方針・記録・改善案の一覧は、別の非公開リポジトリにある。このリポジトリは公開なので、収益の数字や運営の文書をここに書かない。
