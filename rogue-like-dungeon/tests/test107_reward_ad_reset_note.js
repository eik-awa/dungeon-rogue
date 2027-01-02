// リワード広告の回数が戻る時刻(日本時間の0時)を、残り回数の横と、使い切ったときに出す。
// 表示だけの変更: 1日5回の共通枠・報酬の量・日付の境目は変えない。
const { makeDriver } = require('./drive');
const fs = require('fs');
const path = require('path');
const EVENT_ENABLED = !/const EVENT_ENABLED = false;/.test(fs.readFileSync(path.join(__dirname, '..', 'rogue-like-dungeon', 'kiriwatari-no-mori.jsx'), 'utf8'));
const SAVE_KEY = 'kiriwatari-forest-save';
const RUN_SAVE_KEY = 'kiriwatari-run-save';
const NOW = new Date('2026-12-16T08:00:00+09:00').getTime();
const TODAY = '2026-12-16';
const RESET = '日本時間の0時に5回に戻ります';
const USED_UP = '本日の広告(1日5回)は使い切りました';

function mkRun() {
  return {
    floor: 1, node: 0,
    player: { hp: 72, poison: 0, atkUp: 0, guard: false },
    weapons: [{ id: 'w1', kind: 'weapon', type: 'dagger', name: '試験の短剣', rarity: 'common', atk: 20, asset: 'dagger' }],
    armor: { helm: null, armor: null, charm: null }, inv: [],
    cds: {}, lastRareSeen: 0, orbBagBonus: 0,
    enemies: [{ id: 'rareA', bookId: 'wisp', name: '金枝の精', asset: 'wisp', hp: 1, maxHp: 1,
      atk: 0, def: 0, weak: [], resist: [], poison: false, drain: false, atkDown: 0, rare: true, boss: false, fleeIn: 3 }],
  };
}

async function dungeon(adCount) {
  const d = makeDriver();
  d.seed(SAVE_KEY, { slots: 1, checkpoint: 1, discovered: {}, rewardAd: { date: TODAY, count: adCount } });
  d.seed(RUN_SAVE_KEY, mkRun());
  await d.mount();
  await d.click('再開'); await d.flush();
  await d.click(d.findButtonContaining('試験の短剣'));
  await d.flushUntil(() => d.text().includes('勝 利'), { tries: 60 });
  return d;
}

async function shrine(adCount) {
  const d = makeDriver();
  d.seed(SAVE_KEY, { slots: 1, checkpoint: 1, discovered: {}, everHadWeapon: true, dewBank: 0, compensationGiftClaimed: true, rewardAd: { date: TODAY, count: adCount } });
  await d.mount(); await d.flush();
  const close = d.findButtonContaining('閉じる'); if (close) { await d.click(close); await d.flush(); }
  await d.click('宝 樹 の 祠'); await d.flush();
  const intro = d.text();
  await d.click('挑 戦 す る'); await d.flush();
  for (let i = 0; i < 3; i++) { const b = d.findButtonContaining('近 づ く') || d.findButtonContaining('捕 ま え る'); if (b) { await d.click(b); await d.flush(); } }
  return { d, intro };
}

async function main() {
  let ok = true;
  const check = (label, cond, extra) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${label}`, cond ? '' : (extra ?? '')); if (!cond) ok = false; };
  const orig = Date.now;
  Date.now = () => NOW;
  try {
    // 道中: 雫が落ちて広告が残っている → 申し出に残り回数と戻る時刻
    const a = await dungeon(2);
    check('dungeon: the dew offer shows the uses left and the reset time', a.text().includes('本日あと3回(' + RESET + ')'), a.text().slice(0, 300));
    check('dungeon: no used-up note while ads are left', !a.text().includes(USED_UP));

    // 道中: 雫が落ちたが広告を使い切った → 申し出は出ず、使い切りと戻る時刻を出す
    const b = await dungeon(5);
    check('dungeon: no dew ad offer when used up', !b.findButtonContaining('広 告 を 見 る'));
    check('dungeon: the used-up note with the reset time', b.text().includes(USED_UP) && b.text().includes(RESET), b.text().slice(0, 400));
    const meta = b.readJSON(SAVE_KEY);
    check('dungeon: the ad count is unchanged', meta.rewardAd && meta.rewardAd.count === 5, meta.rewardAd);

    if (EVENT_ENABLED) { // 祠はイベントを止めている版では出ない
      // 祠: 広告が残っている → ボタンの下に戻る時刻
      const c = await shrine(1);
      check('shrine: the reset time under the ad button', c.d.text().includes(RESET));
      check('shrine: no used-up note while ads are left', !c.intro.includes(USED_UP) && !c.d.text().includes(USED_UP));
      // 祠: 使い切った → 説明と報酬の画面の両方に使い切りの一文。使いみちはそのまま選べる
      const e = await shrine(5);
      check('shrine intro: the used-up note', e.intro.includes(USED_UP), e.intro.slice(0, 400));
      check('shrine reward: the used-up note', e.d.text().includes(USED_UP));
      check('shrine reward: the choices are still there', !!e.d.findButtonContaining('精の結晶 +1'));
      const before = e.d.readJSON(SAVE_KEY);
      await e.d.click('精の結晶 +1'); await e.d.flush();
      const after = e.d.readJSON(SAVE_KEY);
      check('shrine: the reward is still exactly one crystal', after.dewBank === (before.dewBank || 0) + 1, [before.dewBank, after.dewBank]);
    }
  } finally { Date.now = orig; }
  console.log(ok ? 'PASS' : 'FAIL');
  process.exit(ok ? 0 : 1);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
