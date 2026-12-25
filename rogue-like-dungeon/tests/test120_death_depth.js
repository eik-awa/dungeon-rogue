// 機能: 倒れた画面に「今回 ◯-◯ ／ 最深 ◯-◯」を出し、最深を越えたときだけ「最深を更新!」を添える(表示だけ。報酬なし)。
//       タスキル後に倒れた画面を戻したときは、今回の層と最深だけを出し、「更新!」は出さない(落ちない)。
const { makeDriver } = require('./drive');
const SAVE_KEY = 'kiriwatari-forest-save';
const RUN_SAVE_KEY = 'kiriwatari-run-save';

const wp = (id, type) => ({ id, kind: 'weapon', type, name: `試験の${id}`, rarity: 'legend', atk: 50, asset: type });
const brute = () => ({ id: 'E', bookId: 'slime', name: '強敵', asset: 'slime', hp: 99999, maxHp: 99999, atk: 9999, def: 999,
  weak: [], resist: [], poison: false, drain: false, atkDown: 0, rare: false, boss: false });
const run = (floor) => ({ floor, node: 0, player: { hp: 5, poison: 0, atkUp: 0, guard: false }, weapons: [wp('短剣', 'dagger')],
  armor: { helm: null, armor: null, charm: null }, inv: [], cds: {}, lastRareSeen: 0, orbBagBonus: 0, enemies: [brute()] });

async function die(meta, floor) {
  const d = makeDriver();
  const progress = [];
  d.env.window.webkit = { messageHandlers: { progress: { postMessage: (m) => progress.push(m) } } };
  d.seed(SAVE_KEY, meta);
  d.seed(RUN_SAVE_KEY, run(floor));
  await d.mount();
  await d.click('再開'); await d.flush();
  await d.click(d.findButtonContaining('試験の短剣'));
  await d.flushUntil(() => progress.some((m) => m.event === 'death'), { tries: 100 });
  await d.flush(); await d.flush();
  return d;
}
const depthLine = (d) => (d.container.querySelector('.kw-death-depth') || {}).textContent || '';

async function main() {
  Math.random = () => 0.5;
  let fails = 0;
  const check = (n, ok, extra) => { console.log((ok ? 'ok  ' : 'NG  ') + n + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) fails++; };
  const base = { slots: 1, checkpoint: 1, discovered: {}, deaths: 2, reviveUsedThisRun: true };

  // 最深(1-5)より深い 1-7 で倒れた: 更新!
  const d1 = await die({ ...base, bestFloor: 5 }, 7);
  check('new best: dead screen is shown', d1.text().includes('旅人は倒れた'));
  check('new best: shows this run and the best', /今回\s*1-7\s*／\s*最深\s*1-7/.test(depthLine(d1)), depthLine(d1));
  check('new best: shows the badge', !!d1.container.querySelector('.kw-death-newbest'), depthLine(d1));
  check('new best: meta.bestFloor is saved as before', d1.readJSON(SAVE_KEY).bestFloor === 7, d1.readJSON(SAVE_KEY).bestFloor);
  check('new best: crystals are not changed by this display', (d1.readJSON(SAVE_KEY).dewBank || 0) === 0, d1.readJSON(SAVE_KEY).dewBank);

  // 最深(1-9)より浅い 1-7 で倒れた: 更新は出さない
  const d2 = await die({ ...base, bestFloor: 9 }, 7);
  check('not a best: shows this run and the older best', /今回\s*1-7\s*／\s*最深\s*1-9/.test(depthLine(d2)), depthLine(d2));
  check('not a best: no badge', !d2.container.querySelector('.kw-death-newbest'), depthLine(d2));

  // 最深と同じ層: 更新ではない
  const d3 = await die({ ...base, bestFloor: 7 }, 7);
  check('same as best: no badge', !d3.container.querySelector('.kw-death-newbest'), depthLine(d3));

  // タスキル後に倒れた画面を戻す: 今回と最深は出る、更新!は出さない、落ちない
  {
    const metaSaved = d1.readJSON(SAVE_KEY), runSaved = d1.readJSON(RUN_SAVE_KEY);
    const d = makeDriver();
    d.seed(SAVE_KEY, metaSaved); d.seed(RUN_SAVE_KEY, runSaved);
    await d.mount(); await d.flush();
    const b = d.findButtonContaining('転生を選ぶ');
    if (b) { await d.click(b); await d.flush(); }
    check('restored: dead screen is back', d.text().includes('旅人は倒れた'), runSaved && runSaved.phase);
    check('restored: shows this run and the best', /今回\s*1-7\s*／\s*最深\s*1-7/.test(depthLine(d)), depthLine(d));
    check('restored: no badge after restart', !d.container.querySelector('.kw-death-newbest'), depthLine(d));
  }

  console.log(fails ? 'FAIL' : 'PASS');
  process.exit(fails ? 1 : 0);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
