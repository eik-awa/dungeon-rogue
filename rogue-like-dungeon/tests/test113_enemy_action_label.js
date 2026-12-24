// レビューの要望(「相手の行動などのテキストをもう少し見やすい位置にして欲しい」):
// 敵が行動したら、その敵の札の上に、何をしたかを短く浮かべる(ダメージの数字と同じく少しで消える)。表示だけ。
// - 2体の敵が順に攻撃すると、それぞれの札に「攻撃」が出る。攻撃していない札(金枝の精)には出ない
// - 言葉はその敵の行動のログから作るので、ログと食い違わない(「〇〇から N ダメージを受けた」が同じ数だけある)
// - 受けるダメージ(HP の減り)はログの合計と同じで、言葉を出すことで変わらない
// - 浮かべた言葉はセーブに入らない。再起動して再開しても残らない
const { makeDriver } = require('./drive');
const SAVE_KEY = 'kiriwatari-forest-save';
const RUN_SAVE_KEY = 'kiriwatari-run-save';

const mkE = (id, name, atk, extra = {}) => ({ id, bookId: 'slime', name, asset: 'slime', hp: 5000, maxHp: 5000,
  atk, def: 0, weak: [], resist: [], poison: false, drain: false, atkDown: 0, rare: false, boss: false, ...extra });
function mkRun() {
  return {
    floor: 1, node: 0,
    player: { hp: 600, poison: 0, atkUp: 0, guard: false },
    weapons: [{ id: 'w1', kind: 'weapon', type: 'greatsword', name: '試験の大剣', rarity: 'common', atk: 20, asset: 'greatsword' }],
    armor: { helm: null, armor: null, charm: null }, inv: [],
    cds: {}, lastRareSeen: 0, orbBagBonus: 0,
    enemies: [mkE('eA', '左の鴉', 12), mkE('eB', '右の鹿', 15), mkE('eR', '金枝の精', 0, { rare: true, fleeIn: 3 })],
  };
}
const actOn = (d, id) => {
  const card = d.container.querySelector(`[data-enemy-id="${id}"]`);
  return card ? Array.from(card.querySelectorAll('[data-act]')).map((x) => x.getAttribute('data-act')) : [];
};

async function main() {
  let ok = true;
  const check = (label, cond, got) => { console.log(`[${cond ? 'ok' : 'NG'}] ${label}`, got === undefined ? '' : JSON.stringify(got)); if (!cond) ok = false; };

  const d = makeDriver();
  d.seed(SAVE_KEY, { slots: 1, checkpoint: 1, discovered: {}, skills: {} });
  d.seed(RUN_SAVE_KEY, mkRun());
  await d.mount();
  await d.click('再開');
  await d.flush();
  const hp0 = d.readJSON(RUN_SAVE_KEY).player.hp;

  // 大剣で左の鴉を狙う → 敵の手番
  await d.click(d.findButtonContaining('試験の大剣'));
  await d.flush();
  await d.click(d.container.querySelector('[data-enemy-id="eA"]'));
  const seen = { eA: new Set(), eB: new Set(), eR: new Set() };
  for (let i = 0; i < 120; i++) {
    for (const id of Object.keys(seen)) for (const t of actOn(d, id)) seen[id].add(t);
    if (seen.eA.size && seen.eB.size && d.findButtonContaining('試験の大剣') && !d.findButtonContaining('試験の大剣').disabled && i > 60) break;
    await d.flush(25);
  }
  check('左の鴉の札に「攻撃」が出た', seen.eA.has('攻撃'), [...seen.eA]);
  check('右の鹿の札に「攻撃」が出た', seen.eB.has('攻撃'), [...seen.eB]);
  check('金枝の精(攻撃しない)の札には出ない', seen.eR.size === 0, [...seen.eR]);

  // ログと食い違わない / ダメージは変わらない
  const logText = d.container.querySelector('.kw-log').textContent;
  const hits = [...logText.matchAll(/(左の鴉|右の鹿)から(\d+)ダメージを受けた/g)];
  check('ログに2体分の「ダメージを受けた」がある', hits.length === 2, hits.map((m) => m[0]));
  await d.flushUntil(() => d.readJSON(RUN_SAVE_KEY).player.hp !== hp0, { tries: 60 });
  const hp1 = d.readJSON(RUN_SAVE_KEY).player.hp;
  const sum = hits.reduce((a, m) => a + Number(m[2]), 0);
  check('HP の減りはログのダメージの合計と同じ', hp0 - hp1 === sum, { hp0, hp1, sum });

  // セーブに入らない
  const saved = d.env.store[RUN_SAVE_KEY];
  check('セーブに浮かべた言葉が入らない', !saved.includes('"act"') && !saved.includes('floats'));

  // 再起動して再開しても残らない
  const d2 = makeDriver();
  d2.seed(SAVE_KEY, d.readJSON(SAVE_KEY));
  d2.seed(RUN_SAVE_KEY, d.readJSON(RUN_SAVE_KEY));
  await d2.mount();
  await d2.click('再開');
  await d2.flush();
  check('再起動のあと、札に言葉は残っていない', d2.container.querySelectorAll('[data-act]').length === 0);

  console.log(ok ? 'PASS' : 'FAIL: 敵の行動の言葉が期待どおりでない');
  process.exit(ok ? 0 : 1);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
