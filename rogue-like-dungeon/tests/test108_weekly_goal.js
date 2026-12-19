// 機能: 今週の目標(週替わり。日本時間の月曜0時で替わる)。ボスを倒したときに条件を満たせば、
//       meta.weeklyGoals に記録が残り、章クリアの画面に称号が出る。報酬は称号と記録だけで、
//       精の結晶・継承枠・アイテムは増えない。同じ週に二度は記録しない。旧セーブ(記録なし)でも動く。
//       再起動しても、タイトルの「今週の目標」は達成のまま、称号の一覧にも残る。
const { makeDriver } = require('./drive');
const SAVE_KEY = 'kiriwatari-forest-save';
const RUN_SAVE_KEY = 'kiriwatari-run-save';

// 週の通し番号 w の、月曜の正午(日本時間)。週 2964 の目標は g01(第1章・短剣)、2965 は g02(第2章・体力半分)。
const DAY = 86400e3;
const mondayNoonJst = (w) => (w * 7 - 3) * DAY - 9 * 3600e3 + 12 * 3600e3;

const wp = (id, type) => ({ id, kind: 'weapon', type, name: `試験の${id}`, rarity: 'legend', atk: 50, asset: type });
const boss = () => ({ id: 'B', bookId: 'bossDeer', name: '森の主', asset: 'bossDeer', hp: 1, maxHp: 1000, atk: 0, def: 0,
  weak: [], resist: [], poison: false, drain: false, atkDown: 0, rare: false, boss: true, summoned: 99, summons: [] });
const run = (floor, weapon, hp = 72) => ({ floor, node: 0, player: { hp, poison: 0, atkUp: 0, guard: false }, weapons: [weapon],
  armor: { helm: null, armor: null, charm: null }, inv: [], cds: {}, lastRareSeen: 0, orbBagBonus: 0, enemies: [boss()] });

async function play(now, meta, r) {
  Date.now = () => now;
  const d = makeDriver();
  const progress = [];
  d.env.window.webkit = { messageHandlers: { requestReview: { postMessage: () => {} }, progress: { postMessage: (m) => progress.push(m) } } };
  d.seed(SAVE_KEY, meta);
  d.seed(RUN_SAVE_KEY, r);
  await d.mount();
  await d.click('再開'); await d.flush();
  await d.click(d.findButtonContaining(r.weapons[0].name));
  await d.flushUntil(() => progress.some((m) => m.event === 'boss_kill_stage'), { tries: 100 });
  await d.flush(); await d.flush();
  return { d, progress, meta: d.readJSON(SAVE_KEY) };
}

async function main() {
  const realNow = Date.now;
  Math.random = () => 0.5;
  let fails = 0;
  const check = (n, ok, extra) => { console.log((ok ? 'ok  ' : 'NG  ') + n + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) fails++; };
  const W1 = 2964, W2 = 2965;
  const base = { slots: 1, checkpoint: 1, discovered: {}, dewBank: 3, reviewAskedStages: [1, 2, 3, 10] };

  // 1) 週 W1(第1章のボスを短剣で)を達成する。旧セーブ(weeklyGoals なし)から
  let saved;
  {
    const r = await play(mondayNoonJst(W1), { ...base }, run(10, wp('短剣', 'dagger')));
    saved = r.meta;
    check('W1 dagger: records the goal for the week', JSON.stringify(r.meta.weeklyGoals) === JSON.stringify([{ week: W1, id: 'g01' }]), r.meta.weeklyGoals);
    check('W1 dagger: sends weekly_goal_done', r.progress.filter((m) => m.event === 'weekly_goal_done').length === 1, r.progress.map((m) => m.event));
    check('W1 dagger: clear screen shows the title', r.d.text().includes('今週の目標を達成') && r.d.text().includes('森の小太刀'), r.d.text().slice(0, 300));
    check('W1 dagger: no crystals or slots are given', r.meta.dewBank === 3 && r.meta.slots === 1, [r.meta.dewBank, r.meta.slots]);
  }
  // 2) 同じ週にもう一度: 二重に記録しない・知らせも出ない
  {
    const r = await play(mondayNoonJst(W1) + 2 * DAY, { ...saved }, run(10, wp('短剣', 'dagger')));
    check('W1 again: not recorded twice', (r.meta.weeklyGoals || []).length === 1, r.meta.weeklyGoals);
    check('W1 again: no event, no banner', !r.progress.some((m) => m.event === 'weekly_goal_done') && !r.d.text().includes('今週の目標を達成'), r.progress.map((m) => m.event));
  }
  // 3) 条件に合わない武器(弓)では達成しない
  {
    const r = await play(mondayNoonJst(W1), { ...base }, run(10, wp('弓', 'bow')));
    check('W1 bow: not achieved', (r.meta.weeklyGoals || []).length === 0 && !r.d.text().includes('今週の目標を達成'), r.meta.weeklyGoals);
  }
  // 4) 次の週 W2(第2章のボスを体力半分以上で): 体力が少ないと達成しない・多いと達成する
  {
    const low = await play(mondayNoonJst(W2), { ...saved, checkpoint: 2 }, run(20, wp('短剣', 'dagger'), 5));
    check('W2 low hp: not achieved', (low.meta.weeklyGoals || []).length === 1, low.meta.weeklyGoals);
    const ok = await play(mondayNoonJst(W2), { ...saved, checkpoint: 2 }, run(20, wp('短剣', 'dagger'), 72));
    check('W2 full hp: achieved, both weeks kept', JSON.stringify(ok.meta.weeklyGoals) === JSON.stringify([{ week: W1, id: 'g01' }, { week: W2, id: 'g02' }]), ok.meta.weeklyGoals);
    saved = ok.meta;
  }
  // 5) 違う章のボスでは達成しない(W2 に第1章のボス)
  {
    const r = await play(mondayNoonJst(W2), { ...base }, run(10, wp('短剣', 'dagger')));
    check('W2 ch1 boss: not achieved', (r.meta.weeklyGoals || []).length === 0, r.meta.weeklyGoals);
  }
  // 6) 再起動: タイトルの「今週の目標」は達成のまま。称号の一覧に2つ残る
  {
    Date.now = () => mondayNoonJst(W2) + DAY;
    const d = makeDriver();
    d.seed(SAVE_KEY, saved);
    await d.mount(); await d.flush();
    check('restart: title shows this week as done', d.text().includes('今週の目標 ─ 達成'), d.text().slice(0, 400));
    await d.click('今週の目標'); await d.flush();
    check('restart: titles sheet lists both titles', d.text().includes('森の小太刀') && d.text().includes('胞子をかわす者') && d.text().includes('集めた称号 2 ／ 12'), d.text().slice(-400));
  }
  // 7) 新しい週: 達成の印は消え、残りの日数が出る(月曜は7日)
  {
    Date.now = () => mondayNoonJst(W2 + 1);
    const d = makeDriver();
    d.seed(SAVE_KEY, saved);
    await d.mount(); await d.flush();
    check('new week: shows the new goal with days left', d.text().includes('今週の目標（あと7日）') && d.text().includes('第3章のボスを、斧を持って倒す'), d.text().slice(0, 400));
  }

  Date.now = realNow;
  console.log(fails ? 'FAIL' : 'PASS');
  process.exit(fails ? 1 : 0);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
