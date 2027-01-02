// 機能: 設定に「ほかのアプリ」の一覧が出て、タップすると App Store のページを開く(計測も送る)。
//       紹介は深海戦航・積み積み・ひとふで勇者・灰宮村の4本で、どんなゲームかの説明とスクリーンショットが付く。
//       記念イベント(新作『深海戦航』配信記念)の告知と祠の画面に、深海戦航の紹介が出る。
const { makeDriver } = require('./drive');
const SAVE_KEY = 'kiriwatari-forest-save';

async function main() {
  let fails = 0;
  const check = (n, ok, extra) => { console.log((ok ? 'ok  ' : 'NG  ') + n + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) fails++; };

  const d = makeDriver();
  const opened = []; const progress = [];
  d.env.window.webkit = { messageHandlers: { openURL: { postMessage: (m) => opened.push(m.url) }, progress: { postMessage: (m) => progress.push(m) } } };
  d.seed(SAVE_KEY, { slots: 1, checkpoint: 1, discovered: {}, introSeen: true, tutorialDone: true });
  await d.mount();
  const close = d.findButtonContaining('閉じる'); if (close) { await d.click(close); await d.flush(); }

  // 設定を開く(タイトルの歯車)
  const gear = Array.from(d.container.querySelectorAll('button.kw-btn.ghost')).find((b) => b.querySelector('svg') && b.textContent.trim() === '');
  await d.click(gear); await d.flush();
  const rows = Array.from(d.container.querySelectorAll('.kw-other-app'));
  const slugs = rows.map((r) => r.getAttribute('data-app'));
  check('settings: the 「ほかのアプリ」 section is shown', d.text().includes('ほかのアプリ'));
  check('settings: only 深海戦航・積み積み・ひとふで勇者・灰宮村 are listed, in this order', JSON.stringify(slugs) === JSON.stringify(['deep-sea', 'tsumi-tsumi', 'hitohude-hero', 'hainomiya']), slugs);
  check('settings: this app itself is not listed', !slugs.includes('dungeon-rogue'), slugs);
  check('settings: 深海戦航 comes first', slugs[0] === 'deep-sea', slugs);
  check('settings: each card has an icon and a screenshot', rows.every((r) => r.querySelectorAll('img').length === 2 && Array.from(r.querySelectorAll('img')).every((i) => i.getAttribute('src').startsWith('data:image/'))));
  check('settings: each card explains how it plays (3 lines)', rows.every((r) => r.querySelectorAll('.kw-other-points > span').length === 3));
  check('settings: the cards use the LP wording', d.text().includes('一筆書きパズルRPG') && d.text().includes('サグリ検索') && d.text().includes('クルーが抽選で変わる') && d.text().includes('タワースタッキング'));

  await d.click(rows[0]); await d.flush();
  check('settings: a tap opens the App Store page of 深海戦航', opened.at(-1) === 'https://apps.apple.com/jp/app/id6833974033', opened);
  check('settings: the tap is measured (other_app_open / settings)', progress.some((m) => m.event === 'other_app_open' && m.app === 'deep-sea' && m.from === 'settings'), progress);

  const hitohude = rows.find((r) => r.getAttribute('data-app') === 'hitohude-hero');
  await d.click(hitohude); await d.flush();
  check('settings: another app opens its own page', opened.at(-1) === 'https://apps.apple.com/jp/app/id6838216205', opened);

  const tsumi = rows.find((r) => r.getAttribute('data-app') === 'tsumi-tsumi');
  await d.click(tsumi); await d.flush();
  check('settings: 積み積み opens its own page', opened.at(-1) === 'https://apps.apple.com/jp/app/id6779612241', opened);
  check('settings: the 積み積み tap is measured', progress.some((m) => m.event === 'other_app_open' && m.app === 'tsumi-tsumi' && m.from === 'settings'), progress);

  console.log(fails === 0 ? 'PASS' : 'FAIL');
  process.exit(fails === 0 ? 0 : 1);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
