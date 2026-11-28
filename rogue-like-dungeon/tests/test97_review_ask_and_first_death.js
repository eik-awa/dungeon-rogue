// 機能: 自動のレビュー依頼を、1・2・3章のボスを初めて倒したときと初めての全章踏破のときに出す。
//       同じ場面では二度頼まない(meta.reviewAskedStages に記録)。旧セーブ(記録なし)でも動く。
//       初めての冒険(1回目の死亡)で行けた層を first_death として計測に送る。
const { makeDriver } = require('./drive');
const SAVE_KEY = 'kiriwatari-forest-save';
const RUN_SAVE_KEY = 'kiriwatari-run-save';

const wp = (id, type) => ({ id, kind: 'weapon', type, name: `試験の${id}`, rarity: 'legend', atk: 50, asset: type });
const boss = () => ({ id: 'B', bookId: 'bossDeer', name: '森の主', asset: 'bossDeer', hp: 1, maxHp: 1000, atk: 0, def: 0,
  weak: [], resist: [], poison: false, drain: false, atkDown: 0, rare: false, boss: true, summoned: 99, summons: [] });
const brute = () => ({ id: 'E', bookId: 'slime', name: '強敵', asset: 'slime', hp: 99999, maxHp: 99999, atk: 9999, def: 999,
  weak: [], resist: [], poison: false, drain: false, atkDown: 0, rare: false, boss: false });
const run = (floor, enemies, hp = 72) => ({ floor, node: 0, player: { hp, poison: 0, atkUp: 0, guard: false }, weapons: [wp('短剣', 'dagger')],
  armor: { helm: null, armor: null, charm: null }, inv: [], cds: {}, lastRareSeen: 0, orbBagBonus: 0, enemies });

async function play(meta, r, until) {
  const d = makeDriver();
  const reviews = []; const progress = [];
  d.env.window.webkit = { messageHandlers: { requestReview: { postMessage: () => reviews.push(1) }, progress: { postMessage: (m) => progress.push(m) } } };
  d.seed(SAVE_KEY, meta);
  d.seed(RUN_SAVE_KEY, r);
  await d.mount();
  await d.click('再開'); await d.flush();
  await d.click(d.findButtonContaining('試験の短剣'));
  await d.flushUntil(() => until(progress), { tries: 100 });
  await d.flush(); await d.flush();
  return { d, reviews, progress, meta: d.readJSON(SAVE_KEY) };
}

async function main() {
  Math.random = () => 0.5;
  let fails = 0;
  const check = (n, ok, extra) => { console.log((ok ? 'ok  ' : 'NG  ') + n + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) fails++; };
  const bossKilled = (p) => p.some((m) => m.event === 'boss_kill_stage');

  // 1章のボスを初めて倒す(旧セーブ: reviewAskedStages なし)
  {
    const r = await play({ slots: 1, checkpoint: 1, discovered: {} }, run(10, [boss()]), bossKilled);
    check('ch1 first clear: asks for a review once', r.reviews.length === 1, r.reviews.length);
    check('ch1 first clear: records the chapter in meta', JSON.stringify(r.meta.reviewAskedStages) === '[1]', r.meta.reviewAskedStages);
  }
  // 全章踏破のあと1章からやり直して、もう一度1章のボスを倒す: 記録があるので頼まない
  {
    const r = await play({ slots: 1, checkpoint: 1, discovered: {}, clears: 1, reviewAskedStages: [1, 2, 3, 10] }, run(10, [boss()]), bossKilled);
    check('ch1 again after a full clear: does not ask twice', r.reviews.length === 0, r.reviews.length);
  }
  // 2章のボスを初めて倒す(1章の分だけ記録済み)
  {
    const r = await play({ slots: 1, checkpoint: 2, discovered: {}, reviewAskedStages: [1] }, run(20, [boss()]), bossKilled);
    check('ch2 first clear: asks', r.reviews.length === 1 && JSON.stringify(r.meta.reviewAskedStages) === '[1,2]', [r.reviews.length, r.meta.reviewAskedStages]);
  }
  // 4章のボス: 頼む場面ではない
  {
    const r = await play({ slots: 1, checkpoint: 4, discovered: {}, reviewAskedStages: [1, 2, 3] }, run(40, [boss()]), bossKilled);
    check('ch4 clear: does not ask', r.reviews.length === 0, r.reviews.length);
  }
  // 章を選んで戻った1章(もう先まで進んでいる人): 初めてではないので頼まない
  {
    const r = await play({ slots: 1, checkpoint: 5, discovered: {} }, run(10, [boss()]), bossKilled);
    check('ch1 replay by a player who is already further: does not ask', r.reviews.length === 0, r.reviews.length);
  }

  // 初めての死亡: first_death に層を添えて送る。レビューは頼まない
  const died = (p) => p.some((m) => m.event === 'death');
  {
    const r = await play({ slots: 1, checkpoint: 1, discovered: {}, deaths: 0, reviveUsedThisRun: true }, run(7, [brute()], 5), died);
    const fd = r.progress.filter((m) => m.event === 'first_death');
    check('first death: first_death is sent with the floor', fd.length === 1 && fd[0].floor === 7 && fd[0].stage === 1, fd);
    check('first death: no review request after losing', r.reviews.length === 0, r.reviews.length);
  }
  {
    const r = await play({ slots: 1, checkpoint: 1, discovered: {}, deaths: 3, reviveUsedThisRun: true }, run(7, [brute()], 5), died);
    check('later deaths: first_death is not sent', !r.progress.some((m) => m.event === 'first_death'), r.progress.map((m) => m.event));
  }

  console.log(fails ? 'FAIL' : 'PASS');
  process.exit(fails ? 1 : 0);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
