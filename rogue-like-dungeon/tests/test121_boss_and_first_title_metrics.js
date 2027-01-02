// 計測: 章の主に負けた/勝ったとき(boss_loss / boss_win)と、初めての人がタイトルで最初に何を押したか・
//       押さずに離れたか(first_title_action / first_title_leave)を送る。壁の前の「加護」と、
//       最初の潜航の前に離れる人を調べるため。画面とゲームの数値は変えない。
const { makeDriver } = require('./drive');
const SAVE_KEY = 'kiriwatari-forest-save';
const RUN_SAVE_KEY = 'kiriwatari-run-save';

const wp = (id, type) => ({ id, kind: 'weapon', type, name: `試験の${id}`, rarity: 'legend', atk: 50, asset: type });
const boss = (hp, atk) => ({ id: 'B', bookId: 'bossGolem', name: '遺跡の主', asset: 'bossGolem', hp, maxHp: 1000, atk, def: 0,
  weak: [], resist: [], poison: false, drain: false, atkDown: 0, rare: false, boss: true, summoned: 99, summons: [] });
const run = (floor, enemies, hp = 72) => ({ floor, node: 0, player: { hp, poison: 0, atkUp: 0, guard: false }, weapons: [wp('短剣', 'dagger')],
  armor: { helm: null, armor: null, charm: null }, inv: [], cds: {}, lastRareSeen: 0, orbBagBonus: 0, enemies });

function withBridge(d) {
  const progress = [];
  d.env.window.webkit = { messageHandlers: { requestReview: { postMessage: () => {} }, progress: { postMessage: (m) => progress.push(m) } } };
  return progress;
}

async function fight(meta, r, until) {
  const d = makeDriver();
  const progress = withBridge(d);
  d.seed(SAVE_KEY, meta);
  d.seed(RUN_SAVE_KEY, r);
  await d.mount();
  await d.click('再開'); await d.flush();
  await d.click(d.findButtonContaining('試験の短剣'));
  await d.flushUntil(() => until(progress), { tries: 100 });
  await d.flush(); await d.flush();
  return { progress, meta: d.readJSON(SAVE_KEY) };
}

function hide(d) {
  const doc = d.env.window.document;
  Object.defineProperty(doc, 'visibilityState', { configurable: true, get: () => 'hidden' });
  Object.defineProperty(doc, 'hidden', { configurable: true, get: () => true });
  doc.dispatchEvent(new d.env.window.Event('visibilitychange'));
}

async function main() {
  Math.random = () => 0.5;
  let fails = 0;
  const check = (n, ok, extra) => { console.log((ok ? 'ok  ' : 'NG  ') + n + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) fails++; };
  const died = (p) => p.some((m) => m.event === 'death');
  const won = (p) => p.some((m) => m.event === 'boss_kill_stage');

  // 4章の主に負ける(初めて): 主の残りHP・こちらの数値・負けた回数 1 を送り、meta に数える
  {
    const r = await fight({ slots: 1, checkpoint: 4, discovered: {}, deaths: 5, reviveUsedThisRun: true }, run(40, [boss(600, 9999)], 5), died);
    const bl = r.progress.filter((m) => m.event === 'boss_loss');
    check('boss loss: boss_loss is sent once', bl.length === 1, r.progress.map((m) => m.event));
    const b = bl[0] || {};
    check('boss loss: stage and loss count', b.stage === 4 && b.lossN === 1, b);
    check('boss loss: boss HP left is a percent below 60', Number.isInteger(b.bossHp) && b.bossHp >= 0 && b.bossHp < 60, b);
    check('boss loss: player numbers are sent', b.maxHp > 0 && b.atk === 50 && b.def >= 0 && b.turns >= 1 && b.revived === false, b);
    check('boss loss: counted in meta', r.meta.bossLosses && r.meta.bossLosses['4'] === 1, r.meta.bossLosses);
  }
  // 2回負けている章でもう一度負ける: 3回目として送る
  {
    const r = await fight({ slots: 1, checkpoint: 4, discovered: {}, deaths: 5, reviveUsedThisRun: true, bossLosses: { 4: 2, 3: 1 } }, run(40, [boss(600, 9999)], 5), died);
    const b = r.progress.find((m) => m.event === 'boss_loss') || {};
    check('boss loss again: third loss', b.lossN === 3 && r.meta.bossLosses['4'] === 3 && r.meta.bossLosses['3'] === 1, [b, r.meta.bossLosses]);
  }
  // 道中の敵に負けても boss_loss は送らない
  {
    const foe = { ...boss(99999, 9999), boss: false, bookId: 'slime', name: '強敵' };
    const r = await fight({ slots: 1, checkpoint: 1, discovered: {}, deaths: 5, reviveUsedThisRun: true }, run(7, [foe], 5), died);
    check('non-boss death: no boss_loss', !r.progress.some((m) => m.event === 'boss_loss'), r.progress.map((m) => m.event));
  }
  // 3回負けたあと、4章の主に初めて勝つ: 負けた回数と初めてかどうかを送る
  {
    const r = await fight({ slots: 1, checkpoint: 4, discovered: {}, bossLosses: { 4: 3 } }, run(40, [boss(1, 0)]), won);
    const w = r.progress.find((m) => m.event === 'boss_win') || {};
    check('boss win: stage, losses before, first clear', w.stage === 4 && w.lossN === 3 && w.first === true, w);
    check('boss win: HP left and turns', w.hpPct === 100 && w.turns >= 1, w);
  }
  // もう越えた章の主に勝つ: first は false
  {
    const r = await fight({ slots: 1, checkpoint: 6, discovered: {} }, run(40, [boss(1, 0)]), won);
    const w = r.progress.find((m) => m.event === 'boss_win') || {};
    check('boss win on a cleared chapter: first is false', w.first === false && w.lossN === 0, w);
  }

  // 初めての人がタイトルで「森へ入る」を押す
  {
    const d = makeDriver();
    const progress = withBridge(d);
    await d.mount();
    await d.click(d.findButtonContaining('森 へ 入 る')); await d.flush();
    const a = progress.filter((m) => m.event === 'first_title_action');
    check('first visit: first action is forest', a.length === 1 && a[0].action === 'forest', progress.map((m) => m.event));
  }
  // 初めての人が何も押さずにアプリを閉じる(バックグラウンドへ)
  {
    const d = makeDriver();
    const progress = withBridge(d);
    await d.mount(); await d.flush();
    hide(d); await d.flush();
    hide(d); await d.flush();
    const l = progress.filter((m) => m.event === 'first_title_leave');
    check('first visit: leaving the title is sent once with no action', l.length === 1 && l[0].action === 'none' && Number.isInteger(l[0].sec), l);
  }
  // もう遊んだことのある人は、タイトルの計測を送らない
  {
    const d = makeDriver();
    const progress = withBridge(d);
    d.seed(SAVE_KEY, { slots: 1, checkpoint: 1, discovered: {}, deaths: 2, everHadWeapon: true });
    await d.mount(); await d.flush();
    hide(d); await d.flush();
    check('returning player: no first_title events', !progress.some((m) => /^first_title/.test(m.event)), progress.map((m) => m.event));
  }

  console.log(fails ? 'FAIL' : 'PASS');
  process.exit(fails ? 1 : 0);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
