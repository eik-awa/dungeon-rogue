// 機能: 倒れた画面の「共有」ボタンで、結果の文と App Store のリンクをネイティブの共有シートに渡す。
//       報酬は付かず、保存データ(meta・中断データ)は変わらない。押された場面(from)は計測に送る。
//       ネイティブの受け口が無い環境(ブラウザ)でも落ちない。タスクキル後の再起動でも状態はそのまま。
const { makeDriver } = require('./drive');
const SAVE_KEY = 'kiriwatari-forest-save';
const RUN_SAVE_KEY = 'kiriwatari-run-save';

const deadRun = () => ({
  phase: 'dead', floor: 27,
  weapons: [], armor: { helm: null, armor: null, charm: null },
  inv: [{ id: 'it0', kind: 'item', itemId: 'antidote', name: '試験アイテム', rarity: 'common', asset: 'antidote' }],
  orbBagBonus: 0, orbSlotBonus: 0,
});
const baseMeta = { slots: 1, checkpoint: 3, bestFloor: 34, dewBank: 5, discovered: {}, inherited: [], introSeen: true, tutorialDone: true };

async function openDeathScreen(d) {
  await d.mount(); await d.flush();
  const close = d.findButtonContaining('閉じる'); if (close) { await d.click(close); await d.flush(); }
  await d.click('転生を選ぶ'); await d.flush();
}

async function main() {
  let fails = 0;
  const check = (n, ok, extra) => { console.log((ok ? 'ok  ' : 'NG  ') + n + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) fails++; };

  // 1) アプリ内(ネイティブの受け口あり)
  const d = makeDriver();
  const shared = []; const progress = [];
  d.env.window.webkit = { messageHandlers: { share: { postMessage: (m) => shared.push(m) }, progress: { postMessage: (m) => progress.push(m) } } };
  d.seed(SAVE_KEY, baseMeta);
  d.seed(RUN_SAVE_KEY, deadRun());
  await openDeathScreen(d);
  const btn = d.container.querySelector('[data-share="dead"]');
  check('death screen: a 共有 button is shown', !!btn && d.text().includes('旅人は倒れた'));
  const metaBefore = d.env.store[SAVE_KEY]; const runBefore = d.env.store[RUN_SAVE_KEY];
  await d.click(btn); await d.flush();
  const m = shared.at(-1) || {};
  check('share: one message to the native share sheet', shared.length === 1, shared);
  check('share: the text names the chapter, floor and best floor', typeof m.text === 'string' && m.text.includes('第3章') && m.text.includes('3-7層で倒れた') && m.text.includes('最深は4-4層'), m.text);
  check('share: the text has the hashtags', (m.text || '').includes('#ダンジョンローグ') && (m.text || '').includes('#ローグライク'), m.text);
  check('share: the url is the App Store page', m.url === 'https://apps.apple.com/jp/app/id6788750579', m.url);
  check('share: the tap is measured (share_tap / dead)', progress.some((p) => p.event === 'share_tap' && p.from === 'dead'), progress);
  check('share: no reward — the save data is unchanged', d.env.store[SAVE_KEY] === metaBefore && d.env.store[RUN_SAVE_KEY] === runBefore);
  check('share: still on the death screen', d.text().includes('旅人は倒れた'));

  // 2) 連打しても状態は変わらない(共有の送信は押した回数だけ)
  await d.doubleClickRace(btn, btn); await d.flush();
  check('double tap: save data still unchanged', d.env.store[SAVE_KEY] === metaBefore && d.env.store[RUN_SAVE_KEY] === runBefore);

  // 3) 再起動(同じ保存データで作り直す)しても、倒れた画面がそのまま出る
  const d2 = makeDriver();
  d2.seed(SAVE_KEY, d.env.store[SAVE_KEY]);
  d2.seed(RUN_SAVE_KEY, d.env.store[RUN_SAVE_KEY]);
  await openDeathScreen(d2);
  check('restart: the death screen comes back with the share button', d2.text().includes('旅人は倒れた') && !!d2.container.querySelector('[data-share="dead"]'));

  // 4) ネイティブの受け口が無い環境でも落ちない
  const d3 = makeDriver();
  d3.seed(SAVE_KEY, baseMeta);
  d3.seed(RUN_SAVE_KEY, deadRun());
  await openDeathScreen(d3);
  let threw = false;
  try { await d3.click(d3.container.querySelector('[data-share="dead"]')); await d3.flush(); } catch (_) { threw = true; }
  check('no native handler: tapping does not throw', !threw && d3.text().includes('旅人は倒れた'));

  console.log(fails === 0 ? 'PASS' : 'FAIL');
  process.exit(fails === 0 ? 0 : 1);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
