// 素早く「武器→敵」とタップしたときに、押した敵とは別の敵を攻撃してしまう(レビューでの報告)。
// iOS は、指が少し重なるくらい素早く押すと、click を2本の指の間の位置で合成することがある。
// 指のタップは pointerup(指を置いた札に届く)で決め、あとから来る click は無視する。
//  1. 指で武器→敵B と押し、別の札(敵C)に click が合成されても、攻撃するのは敵Bだけ
//  2. 指が重なったまま(武器を押したまま敵Bに触れる)でも、敵Bを攻撃する
//  3. 敵の札の長押し(状態の表示)のあとに指を離しても、攻撃しない
//  4. マウスの click(テストや読み上げの操作)では、これまでどおり敵を選んで攻撃できる
const { makeDriver } = require('./drive');
const SAVE_KEY = 'kiriwatari-forest-save';
const RUN_SAVE_KEY = 'kiriwatari-run-save';

const mkE = (id, name) => ({ id, bookId: 'slime', name, asset: 'slime', hp: 5000, maxHp: 5000,
  atk: 0, def: 0, weak: [], resist: [], poison: false, drain: false, atkDown: 0, rare: false, boss: false });
function mkRun() {
  return {
    floor: 1, node: 0,
    player: { hp: 600, poison: 0, atkUp: 0, guard: false },
    weapons: [
      { id: 'w1', kind: 'weapon', type: 'greatsword', name: '試験の大剣', rarity: 'common', atk: 20, asset: 'greatsword' },
      { id: 'w2', kind: 'weapon', type: 'dagger', name: '試験の短剣', rarity: 'common', atk: 20, asset: 'dagger' },
    ],
    armor: { helm: null, armor: null, charm: null }, inv: [],
    cds: {}, lastRareSeen: 0, orbBagBonus: 0,
    enemies: [mkE('eA', '左の敵'), mkE('eB', '中の敵'), mkE('eC', '右の敵')],
  };
}

async function setup() {
  const d = makeDriver();
  d.seed(SAVE_KEY, { slots: 1, checkpoint: 1, discovered: {} });
  d.seed(RUN_SAVE_KEY, mkRun());
  await d.mount();
  await d.click('再開');
  await d.flush();
  return d;
}

const { act } = require('react-dom/test-utils');
function ptr(d, el, type, id, x = 10, y = 10, pointerType = 'touch') {
  const ev = new d.env.window.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.defineProperty(ev, 'pointerId', { value: id });
  Object.defineProperty(ev, 'pointerType', { value: pointerType });
  el.dispatchEvent(ev);
}
function clickEv(d, el) {
  el.dispatchEvent(new d.env.window.MouseEvent('click', { bubbles: true, cancelable: true }));
}
const enemyEl = (d, id) => d.container.querySelector(`[data-enemy-id="${id}"]`);
const weaponEl = (d, name) => d.findButtonContaining(name);
const hpOf = (d) => Object.fromEntries((d.readJSON(RUN_SAVE_KEY).enemies || []).map((e) => [e.id, e.hp]));
async function settle(d, before) {
  await d.flushUntil(() => { const h = hpOf(d); return Object.keys(before).some((k) => h[k] !== before[k]); }, { tries: 60 });
  await d.flushUntil(() => !!weaponEl(d, '試験の短剣'), { tries: 60 });
  return hpOf(d);
}
const damaged = (before, after) => Object.keys(before).filter((k) => after[k] !== before[k]).sort().join(',');

async function main() {
  let ok = true;
  const check = (label, cond, extra) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${label}`, cond ? '' : (extra ?? '')); if (!cond) ok = false; };

  // 1. 指で武器→敵B。続けて敵Cに click が合成される
  {
    const d = await setup();
    const before = hpOf(d);
    const w = weaponEl(d, '試験の短剣');
    await act(async () => { ptr(d, w, 'pointerdown', 1); ptr(d, w, 'pointerup', 1); clickEv(d, w); await Promise.resolve(); });
    await act(async () => {
      const b = enemyEl(d, 'eB');
      ptr(d, b, 'pointerdown', 2); ptr(d, b, 'pointerup', 2);
      clickEv(d, enemyEl(d, 'eC')); // 2本の指の間に合成された click
      await Promise.resolve();
    });
    const after = await settle(d, before);
    check('touch tap on enemy B attacks only B, even if a click lands on C', damaged(before, after) === 'eB', damaged(before, after));
  }

  // 2. 指が重なったまま: 武器を押す → 敵Bに触れる → 武器から指を離す → 敵Bから指を離す
  {
    const d = await setup();
    const before = hpOf(d);
    const w = weaponEl(d, '試験の短剣');
    // この試験の環境ではタイマーがすぐ鳴るので、指を置いている間だけ長押しのタイマー(450ms)を止める
    const st = global.setTimeout;
    global.setTimeout = d.env.window.setTimeout = (fn, ms, ...a) => (ms === 450 ? 0 : st(fn, ms, ...a));
    try {
      await act(async () => { ptr(d, w, 'pointerdown', 1); ptr(d, enemyEl(d, 'eB'), 'pointerdown', 2); ptr(d, w, 'pointerup', 1); await Promise.resolve(); });
      await act(async () => { ptr(d, enemyEl(d, 'eB'), 'pointerup', 2); clickEv(d, enemyEl(d, 'eA')); await Promise.resolve(); });
    } finally { global.setTimeout = d.env.window.setTimeout = st; }
    const after = await settle(d, before);
    check('overlapping fingers: attacks the enemy under the second finger (B)', damaged(before, after) === 'eB', damaged(before, after));
  }

  // 3. 敵の札を長押ししてから離しても、攻撃しない
  {
    const d = await setup();
    const before = hpOf(d);
    const w = weaponEl(d, '試験の短剣');
    await act(async () => { ptr(d, w, 'pointerdown', 1); ptr(d, w, 'pointerup', 1); await Promise.resolve(); });
    await act(async () => { ptr(d, enemyEl(d, 'eB'), 'pointerdown', 2); await new Promise((r) => setTimeout(r, 10)); });
    await d.flush(); await d.flush();
    const sheetOpen = /閉じる/.test(d.text());
    await act(async () => { ptr(d, enemyEl(d, 'eB'), 'pointerup', 2); clickEv(d, enemyEl(d, 'eB')); await Promise.resolve(); });
    await d.flush(); await d.flush(); await d.flush();
    check('long press on an enemy shows its status', sheetOpen);
    check('long press then release does not attack', damaged(before, hpOf(d)) === '', damaged(before, hpOf(d)));
  }

  // 4. マウスの click では、これまでどおり
  {
    const d = await setup();
    const before = hpOf(d);
    await d.click(weaponEl(d, '試験の短剣'));
    await act(async () => { clickEv(d, enemyEl(d, 'eC')); await Promise.resolve(); });
    const after = await settle(d, before);
    check('mouse click: weapon then enemy C attacks C', damaged(before, after) === 'eC', damaged(before, after));
  }

  console.log(ok ? 'PASS' : 'FAIL');
  process.exit(ok ? 0 : 1);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
