// 武器の詳細(長押し)の「ダメージの目安」:
//   - 攻撃力・武器の倍率・弱点/耐性の倍率と、ふつう/弱点/耐性の目安の数を出す
//   - 目安の数は、防御0・ばらつき無し・スキル無しのとき、実際に攻撃したダメージと同じになる
//   - 武器種ごとの倍率の表は、attackWith() の hit(...) の倍率と一致している
//   - 弱点穿ち・理破りのエンチャントは、相性の倍率に反映する
//   - 表示だけで、ダメージは変わらない
const fs = require('fs');
const path = require('path');
const { makeDriver } = require('./drive');
const { act } = require('react-dom/test-utils');
const fire = (d, el, type) => act(async () => { el.dispatchEvent(new d.env.window.MouseEvent(type, { bubbles: true, cancelable: true })); await Promise.resolve(); });
const SAVE_KEY = 'kiriwatari-forest-save';
const RUN_SAVE_KEY = 'kiriwatari-run-save';
let fails = 0;
const check = (n, ok, extra) => { console.log((ok ? 'ok  ' : 'NG  ') + n + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) fails++; };

const wp = (id, type, extra = {}) => ({ id, kind: 'weapon', type, name: `試験の${id}`, rarity: 'common', atk: 100, asset: type, ...extra });
const foe = (id, extra = {}) => ({
  id, bookId: 'slime', name: `敵${id}`, asset: 'slime', hp: 9999, maxHp: 9999, atk: 1, def: 0,
  weak: [], resist: [], poison: false, drain: false, atkDown: 0, rare: false, boss: false, ...extra,
});
const mkRun = (weapons, enemies) => ({
  floor: 10, node: 0, player: { hp: 500, poison: 0, atkUp: 0, guard: false },
  weapons, armor: { helm: null, armor: null, charm: null }, inv: [], cds: {}, lastRareSeen: 0, orbBagBonus: 0, enemies,
});
async function boot(run) {
  const d = makeDriver();
  d.seed(SAVE_KEY, { slots: 1, checkpoint: 1, bestFloor: 10, discovered: {}, skills: {}, bonusHp: 500 });
  d.seed(RUN_SAVE_KEY, run);
  await d.mount();
  await d.click('再開');
  await d.flush();
  return d;
}
const saved = (d) => d.readJSON(RUN_SAVE_KEY);
const weaponBtn = (d, name) => [...d.container.querySelectorAll('.kw-wcard')].find((b) => b.getAttribute('aria-label')?.startsWith(name));
async function guideText(weapon) {
  const d = await boot(mkRun([weapon], [foe('A')]));
  await fire(d, weaponBtn(d, weapon.name).parentElement, 'pointerdown'); await d.flush(600);
  const box = d.container.querySelector('.kw-dmg-guide');
  return box ? `${box.querySelector('.kw-dmg-nums').textContent}\n${box.textContent}` : null;
}
const nums = (text) => {
  const m = text && text.match(/ふつう 約(\d+)・弱点 約(\d+)・耐性 約(\d+)/);
  return m ? { normal: +m[1], weak: +m[2], res: +m[3] } : null;
};
async function damageOf(weapon, enemy) {
  const d = await boot(mkRun([weapon], [enemy]));
  const before = saved(d).enemies[0].hp;
  await d.click(weaponBtn(d, weapon.name));
  await d.flushUntil(() => (saved(d).enemies || [])[0]?.hp !== before, { tries: 200 });
  await d.flush(60); await d.flush(60); await d.flush(60);
  return before - saved(d).enemies[0].hp;
}

async function main() {
  Math.random = () => 0.5; // ばらつき 1.0 倍・会心なし

  // ---- 表の倍率が attackWith() と一致している(ソースから読む)
  {
    const src = fs.readFileSync(path.join(__dirname, '../rogue-like-dungeon/kiriwatari-no-mori.jsx'), 'utf8');
    const table = JSON.parse(src.match(/const WEAPON_HIT_MULT = (\{[^}]*\})/)[1].replace(/(\w+):/g, '"$1":'));
    const body = src.slice(src.indexOf('async function attackWith('));
    for (const type of Object.keys(table)) {
      const at = body.indexOf(`weapon.type === "${type}"`);
      const m = body.slice(at).match(/hit\(s, \w+, raw, t\.dmgType, ([^,]+), discovered/);
      const actual = m[1].includes('crit') ? 1 : Number(m[1]);
      check(`the guide multiplier for ${type} matches attackWith (${table[type]})`, actual === table[type], { actual, table: table[type] });
    }
  }

  // ---- 詳細に、式と目安の数が出る
  {
    const t = await guideText(wp('剣', 'greatsword'));
    check('the detail shows a damage guide', !!t, t);
    check('it explains the formula (attack x weapon multiplier x affinity, minus defense, min 1)', t.includes('攻撃力 100') && t.includes('武器の倍率 2.2倍') && t.includes('弱点 1.6倍') && t.includes('耐性 0.5倍') && t.includes('− 敵の防御力') && t.includes('最低でも1'), t);
    check('greatsword guide numbers', JSON.stringify(nums(t)) === JSON.stringify({ normal: 220, weak: 352, res: 110 }), nums(t));
    const td = await guideText(wp('短', 'dagger'));
    check('dagger says the number is per hit (2 hits)', td.includes('1撃あたり') && td.includes('2回攻撃'), td);
    const tb = await guideText(wp('本', 'book'));
    check('book says per enemy', tb.includes('敵1体あたり'), tb);
  }

  // ---- 目安の数が実際のダメージと一致する(防御0・スキル無し)
  for (const type of ['dagger', 'greatsword', 'axe', 'bow', 'book', 'staff', 'instrument']) {
    const g = nums(await guideText(wp('武', type)));
    const hits = type === 'dagger' ? 2 : 1;
    const normal = await damageOf(wp('武', type), foe('A'));
    const weak = await damageOf(wp('武', type), foe('A', { weak: [{ dagger: '斬', greatsword: '斬', axe: '打', bow: '突', book: '魔', staff: '魔', instrument: '音' }[type]] }));
    const res = await damageOf(wp('武', type), foe('A', { resist: [{ dagger: '斬', greatsword: '斬', axe: '打', bow: '突', book: '魔', staff: '魔', instrument: '音' }[type]] }));
    check(`${type}: guide matches the real damage (normal/weak/resist)`, normal === g.normal * hits && weak === g.weak * hits && res === g.res * hits, { g, normal, weak, res });
  }
  {
    // 槍は毒が後から入るので、1撃の目安の数だけ確かめる
    const g = nums(await guideText(wp('槍', 'spear')));
    check('spear guide numbers', JSON.stringify(g) === JSON.stringify({ normal: 110, weak: 176, res: 55 }), g);
  }

  // ---- 弱点穿ち・理破りは相性の倍率に入る。実際のダメージとも一致する
  {
    const w = wp('穿', 'greatsword', { ench: 'weakbane', enchLv: 2 });
    const t = await guideText(w);
    check('weakbane raises the weak multiplier in the guide', t.includes('弱点 1.7倍') && nums(t).weak === Math.round(220 * 1.7), t);
    const real = await damageOf(w, foe('A', { weak: ['斬'] }));
    check('weakbane guide matches the real damage', real === nums(t).weak, { real, t });
    const w2 = wp('破', 'greatsword', { ench: 'resbreak', enchLv: 1 });
    const t2 = await guideText(w2);
    const real2 = await damageOf(w2, foe('A', { resist: ['斬'] }));
    check('resbreak guide matches the real damage', real2 === nums(t2).res && !t2.includes('耐性 0.5倍'), { real2, t2 });
  }

  // ---- 長押しで開いても攻撃しない・保存が変わらない
  {
    const d = await boot(mkRun([wp('剣', 'greatsword')], [foe('A')]));
    const before = JSON.stringify(saved(d));
    await fire(d, weaponBtn(d, '試験の剣').parentElement, 'pointerdown'); await d.flush(600);
    check('opening the guide does not attack or change the save', JSON.stringify(saved(d)) === before && saved(d).enemies[0].hp === 9999);
    // 再起動しても、同じ詳細が開ける
    const d2 = await boot(saved(d));
    await fire(d2, weaponBtn(d2, '試験の剣').parentElement, 'pointerdown'); await d2.flush(600);
    check('after a restart, the guide shows the same numbers', JSON.stringify(nums(d2.container.querySelector('.kw-dmg-nums')?.textContent)) === JSON.stringify({ normal: 220, weak: 352, res: 110 }));
  }

  console.log(fails === 0 ? 'ALL OK' : `${fails} FAILED`);
  process.exit(fails === 0 ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(1); });
