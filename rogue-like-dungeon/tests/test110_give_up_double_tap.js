// Scenario (duplication check): 復活の案内の「あきらめる」は、押されたときの描画の g をそのまま
// finishRush(ボスラッシュ)/ finalizeDeath(通常の冒険)へ渡していて、「まだ案内の画面か」を
// 確かめていなかった。同じ瞬間に2回押すと2回とも通り、ボスラッシュでは倒した数に応じた
// 精の結晶が2回分入っていた(結晶の複製)。通常の冒険では死亡の回数と計測が2回増えていた。
// 修正後は、2回押しても1回分だけになること。
const { makeDriver } = require('./drive');
const SAVE_KEY = 'kiriwatari-forest-save';
const RUN_SAVE_KEY = 'kiriwatari-run-save';
const RUSH_KEY = 'kiriwatari-rush-save';
let fails = 0;
const check = (n, ok, extra) => { console.log((ok ? 'ok  ' : 'NG  ') + n + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) fails++; };

const weapon = { id: 'w1', kind: 'weapon', type: 'greatsword', name: '試験の剣', rarity: 'common', atk: 1, asset: 'greatsword' };
const boss = { id: 'B', bookId: 'slime', name: 'B', asset: 'slime', hp: 99999, maxHp: 99999, atk: 500, def: 10, weak: [], resist: [], poison: false, drain: false, atkDown: 0, rare: false, boss: true, summoned: 99, summons: [] };
const offerRun = (extra) => ({
  floor: 70, node: 0, nodes: ['boss'], player: { hp: 0, poison: 0, atkUp: 0, guard: false },
  weapons: [weapon], armor: { helm: null, armor: null, charm: null }, inv: [], cds: {}, lastRareSeen: 0, orbBagBonus: 0, turn: 2,
  enemies: [boss], reviveOffer: true, ...extra,
});

async function giveUpTwice(seedKey, run, resumeLabel) {
  const d = makeDriver();
  d.seed(SAVE_KEY, { slots: 1, checkpoint: 8, discovered: {}, everHadWeapon: true, clears: 1, dewBank: 0, deaths: 3 });
  d.seed(seedKey, run);
  await d.mount(); await d.flush();
  await d.click(resumeLabel); await d.flush();
  const btn = d.findButtonContaining('あきらめる');
  if (!btn) throw new Error('give-up button not shown: ' + d.text().slice(0, 200));
  await d.raceClicks(btn, btn);
  await d.flush(150);
  return d.readJSON(SAVE_KEY);
}

async function main() {
  Math.random = () => 0.5;
  // ボスラッシュ: 7体倒したところで力尽きる → 結晶は3個(1回分)
  const m1 = await giveUpTwice(RUSH_KEY, offerRun({ rush: { idx: 7, atk: 0, dr: 0, hp: 0, choices: null, picked: false, taken: {}, wave: 1, reviveUsed: false }, rushPhase: 'battle' }), 'ボスラッシュ再開');
  check('boss rush: crystals granted once (expect 3)', m1.dewBank === 3, m1.dewBank);
  // 通常の冒険: 死亡の回数は1つだけ増える
  const m2 = await giveUpTwice(RUN_SAVE_KEY, offerRun({}), '再開');
  check('normal run: deaths +1 only (expect 4)', m2.deaths === 4, m2.deaths);
  // ボスラッシュ: 復活の広告を使い切った日の「復活の案内の最中」の中断データを、2回押しで再開する
  // → 再開の時点で終了(finishRush)になるが、結晶は1回分だけ
  {
    const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10).split('-').map(Number).join('-');
    const d = makeDriver();
    d.seed(SAVE_KEY, { slots: 1, checkpoint: 8, discovered: {}, everHadWeapon: true, clears: 1, dewBank: 0, rewardAd: { date: today, count: 99 } });
    d.seed(RUSH_KEY, offerRun({ rush: { idx: 7, atk: 0, dr: 0, hp: 0, choices: null, picked: false, taken: {}, wave: 1, reviveUsed: false }, rushPhase: 'battle' }));
    await d.mount(); await d.flush();
    const btn = d.findButtonContaining('ボスラッシュ再開');
    await d.raceClicks(btn, btn);
    await d.flush(150);
    const m3 = d.readJSON(SAVE_KEY);
    check('boss rush resume without ads left: crystals granted once (expect 3)', m3.dewBank === 3, m3.dewBank);
  }
  console.log(fails ? 'FAIL' : 'PASS');
  process.exit(fails ? 1 : 0);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
