// 機能: 倒れた画面の「共有」ボタンで、結果の文と App Store のリンクをネイティブの共有シートに渡す。
//       報酬は付かず、保存データ(meta・中断データ)は変わらない。押された場面(from)は計測に送る。
//       ネイティブの受け口が無い環境(ブラウザ)でも落ちない。タスクキル後の再起動でも状態はそのまま。
const fs = require('fs');
const path = require('path');
const { makeDriver } = require('./drive');

// X の字数の重み(全角2・半角1、リンクは23)。上限は280。
const xWeight = (text, url) => [...text].reduce((n, c) => n + (c.codePointAt(0) <= 0x10ff ? 1 : 2), 0) + (url ? 1 + 23 : 0);

// 本体から shareTextOf を取り出し、章の名前などを差し込んで動かす(ボスラッシュ・百層踏破の文を見るため)
function loadShareTextOf() {
  const src = fs.readFileSync(path.join(__dirname, '../rogue-like-dungeon/kiriwatari-no-mori.jsx'), 'utf8');
  const start = src.indexOf('function shareTextOf(');
  const end = src.indexOf('\n}\n', start) + 3;
  const STAGES = Array.from({ length: 10 }, (_, i) => ({ name: '長い名前の章の名前' + i }));
  const stageOf = (floor) => Math.min(9, Math.floor((floor - 1) / 10));
  const floorLabel = (floor) => `${stageOf(floor) + 1}-${((floor - 1) % 10) + 1}`;
  return new Function('STAGES', 'stageOf', 'floorLabel', 'RUSH', src.slice(start, end) + '\nreturn shareTextOf;')(STAGES, stageOf, floorLabel, { bosses: 10 });
}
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
  check('share: the text names the chapter, floor and best floor', typeof m.text === 'string' && m.text.includes('第3章') && m.text.includes('3-7層で力尽きた') && m.text.includes('最深は4-4層'), m.text);
  check('share: the text has an invitation line', (m.text || '').includes('あなたはどこまで行ける?') && (m.text || '').includes('武器を次の命へ継いで'), m.text);
  check('share: fits in one X post (weight <= 280)', xWeight(m.text || '', m.url) <= 280, xWeight(m.text || '', m.url));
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

  // 5) 最深を更新して倒れたときは「自己最深を更新」になる
  const d4 = makeDriver();
  const shared4 = [];
  d4.env.window.webkit = { messageHandlers: { share: { postMessage: (m) => shared4.push(m) } } };
  d4.seed(SAVE_KEY, { ...baseMeta, bestFloor: 27 });
  d4.seed(RUN_SAVE_KEY, deadRun());
  await openDeathScreen(d4);
  await d4.click(d4.container.querySelector('[data-share="dead"]')); await d4.flush();
  const t4 = (shared4.at(-1) || {}).text || '';
  check('new best: the text says 自己最深を更新', t4.includes('3-7層まで潜った') && t4.includes('自己最深を更新'), t4);

  // 6) ボスラッシュ・百層踏破の文も、誘いの1行を持ち、X の1投稿に収まる
  const shareTextOf = loadShareTextOf();
  const tags = '\n#ダンジョンローグ #ローグライク';
  const url = 'https://apps.apple.com/jp/app/id6788750579';
  const cases = [
    ['dead', { floor: 100, bestFloor: 100 }], ['dead', { floor: 99, bestFloor: 100 }],
    ['rush', { cleared: true }], ['rush', { defeated: 6 }], ['rush', { defeated: 0 }],
    ['ending', { clears: 1 }], ['ending', { clears: 123 }],
  ];
  for (const [from, info] of cases) {
    const t = shareTextOf(from, info);
    check(`${from} ${JSON.stringify(info)}: two lines with an invitation`, t.split('\n').length === 2 && /あなた/.test(t), t);
    check(`${from} ${JSON.stringify(info)}: fits in one X post`, xWeight(t + tags, url) <= 280, xWeight(t + tags, url));
  }
  check('rush 6: says 10体中6体', shareTextOf('rush', { defeated: 6 }).includes('10体中6体を撃破'));
  check('rush 0: no "0体"', !shareTextOf('rush', { defeated: 0 }).includes('0体を'));

  console.log(fails === 0 ? 'PASS' : 'FAIL');
  process.exit(fails === 0 ? 0 : 1);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
