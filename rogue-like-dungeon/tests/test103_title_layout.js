// タイトル画面の画面崩れの回帰テスト(iPhone SE などの低い画面で、はじめの武器が見切れた件)。
// jsdom では実際の大きさを測れないので、崩れの原因になった書き方に戻っていないことを確かめる。
// 実際の見た目は、主な端末の大きさで撮った画面で確認済み。
// - .kw-title を justify-content: center で縦の中央に寄せると、中身が画面より高いとき上側があふれて
//   スクロールしても届かない。最初と最後の子の margin: auto で寄せる
// - はじめの武器の札は、3段(アイコン・名前・説明)が入るよう高さを固定しない(以前は 58px で下が切れた)
// - 札の並びは .kw-starter(iPhone は2列、幅のある画面は4列)
const fs = require('fs');
const path = require('path');
const { makeDriver } = require('./drive');
const SAVE_KEY = 'kiriwatari-forest-save';
const SRC = fs.readFileSync(path.join(__dirname, '..', 'rogue-like-dungeon', 'kiriwatari-no-mori.jsx'), 'utf8');

async function main() {
  let fails = 0;
  const check = (n, ok, extra) => { console.log((ok ? 'ok  ' : 'NG  ') + n + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) fails++; };

  const rule = (SRC.match(/\.kw-title \{[^}]*\}/) || [''])[0];
  check('.kw-title is not centered with justify-content: center', rule && !/justify-content:\s*center/.test(rule), rule);
  check('.kw-title scrolls vertically', /overflow-y:\s*auto/.test(rule), rule);
  check('.kw-title first child has margin-top: auto', /\.kw-title > :first-child \{ margin-top: auto; \}/.test(SRC));
  check('.kw-title last child has margin-bottom: auto', /\.kw-title > :last-child \{ margin-bottom: auto; \}/.test(SRC));

  const d = makeDriver();
  d.seed(SAVE_KEY, { slots: 1, checkpoint: 1, discovered: {}, introSeen: true, tutorialDone: false, everHadWeapon: false });
  await d.mount();
  const grid = d.container.querySelector('.kw-starter');
  check('starter weapons are in .kw-starter', !!grid);
  const cards = grid ? Array.from(grid.querySelectorAll('button')) : [];
  check('four starter cards', cards.length === 4, cards.length);
  check('starter cards do not have a fixed height', cards.length > 0 && cards.every((b) => b.style.height === 'auto'), cards.map((b) => b.style.height));
  check('starter cards show name and description', cards.length > 0 && cards.every((b) => b.textContent.length >= 4), cards.map((b) => b.textContent));

  console.log(fails === 0 ? 'PASS' : 'FAIL');
  process.exit(fails === 0 ? 0 : 1);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
