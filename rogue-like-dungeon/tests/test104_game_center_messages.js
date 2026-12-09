// 機能: Game Center のランキングと実績(DR-010)。
//       起動時に記録(最深層・踏破回数・ボスラッシュ)を Swift へ知らせる。
//       章のボスを倒すと bossKill を送る。
//       「ランキング」ボタンは、Swift からログインできたと届くまで出さない。
//       ゲームの保存データに Game Center 用のキーを足さない。
const { makeDriver } = require('./drive');
const SAVE_KEY = 'kiriwatari-forest-save';
const RUN_SAVE_KEY = 'kiriwatari-run-save';

const wp = (id, type) => ({ id, kind: 'weapon', type, name: `試験の${id}`, rarity: 'legend', atk: 50, asset: type });
const boss = () => ({ id: 'B', bookId: 'bossDeer', name: '森の主', asset: 'bossDeer', hp: 1, maxHp: 1000, atk: 0, def: 0,
  weak: [], resist: [], poison: false, drain: false, atkDown: 0, rare: false, boss: true, summoned: 99, summons: [] });
const run = (floor, enemies) => ({ floor, node: 0, player: { hp: 72, poison: 0, atkUp: 0, guard: false }, weapons: [wp('短剣', 'dagger')],
  armor: { helm: null, armor: null, charm: null }, inv: [], cds: {}, lastRareSeen: 0, orbBagBonus: 0, enemies });

function hook(d) {
  const gc = []; const progress = [];
  d.env.window.webkit = { messageHandlers: {
    gameCenter: { postMessage: (m) => gc.push(m) },
    progress: { postMessage: (m) => progress.push(m) },
  } };
  return { gc, progress };
}

async function main() {
  Math.random = () => 0.5;
  let fails = 0;
  const check = (n, ok, extra) => { console.log((ok ? 'ok  ' : 'NG  ') + n + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) fails++; };

  // 1) 起動時: 記録を知らせる。ボタンはまだ出ない。ログインできたと届けば出る。押すと open を送る
  {
    const d = makeDriver();
    const { gc } = hook(d);
    d.seed(SAVE_KEY, { slots: 1, checkpoint: 3, bestFloor: 27, clears: 2, rushBest: 6, rushClears: 1, discovered: {} });
    await d.mount(); await d.flush();
    const p = gc.filter((m) => m.action === 'progress').pop();
    check('launch: progress is sent with the records',
      p && p.bestFloor === 27 && p.clears === 2 && p.rushBest === 6 && p.rushClears === 1, p);
    check('launch: no ranking button before Game Center login', !d.findButtonContaining('ランキング'));
    await d.env.window.__setGameCenter__(true); await d.flush();
    const btn = d.findButtonContaining('ランキング');
    check('after login: ranking button appears', !!btn);
    if (btn) { await d.click(btn); await d.flush(); }
    check('ranking button sends open', gc.some((m) => m.action === 'open'), gc);
    await d.env.window.__setGameCenter__(false); await d.flush();
    check('logout: ranking button hides again', !d.findButtonContaining('ランキング'));
  }

  // 2) 1章のボスを倒す: bossKill(stage 1)を送る。保存データのキーは増えない
  {
    const d = makeDriver();
    const { gc, progress } = hook(d);
    d.seed(SAVE_KEY, { slots: 1, checkpoint: 1, discovered: {} });
    d.seed(RUN_SAVE_KEY, run(10, [boss()]));
    await d.mount();
    await d.click('再開'); await d.flush();
    await d.click(d.findButtonContaining('試験の短剣'));
    await d.flushUntil(() => progress.some((m) => m.event === 'boss_kill_stage'), { tries: 100 });
    await d.flush();
    const k = gc.filter((m) => m.action === 'bossKill');
    check('boss kill: bossKill is sent once with stage 1', k.length === 1 && k[0].stage === 1, k);
    const meta = d.readJSON(SAVE_KEY);
    check('boss kill: no Game Center keys in the save', !Object.keys(meta).some((x) => /game.?center|gc/i.test(x)), Object.keys(meta));
  }

  if (fails) { console.log(`FAIL (${fails})`); process.exit(1); }
  console.log('PASS');
  process.exit(0);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
