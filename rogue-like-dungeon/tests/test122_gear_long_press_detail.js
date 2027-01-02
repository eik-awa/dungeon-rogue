// レビューの要望: 防具や道具も、武器のように長押しで詳細が見たい。
//   - 戦利品・袋・継承の画面の防具を長押しすると、今の防具との差が出る(付けている物・同じ部位に無いときの文も)
//   - 道具を長押しすると、いまの最大HPでの回復量・いまの層での威力が出て、実際に使ったときの量と同じになる
//   - 長押しでは、拾う・外す・選ぶは起きない。ふつうのタップは今までどおり
//   - 表示だけで、セーブは変わらない
const { makeDriver } = require('./drive');
const { act } = require('react-dom/test-utils');
const SAVE_KEY = 'kiriwatari-forest-save';
const RUN_SAVE_KEY = 'kiriwatari-run-save';
let fails = 0;
const check = (n, ok, extra) => { console.log((ok ? 'ok  ' : 'NG  ') + n + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) fails++; };
const fire = (d, el, type) => act(async () => { el.dispatchEvent(new d.env.window.MouseEvent(type, { bubbles: true, cancelable: true })); await Promise.resolve(); });

const ar = (id, slot, def, hp) => ({ id, kind: 'armor', type: slot, slot, name: `試験の${id}`, rarity: 'common', def, hp, asset: slot });
const tool = (id, itemId, name) => ({ id, kind: 'item', itemId, name, rarity: 'common', asset: itemId });
const sword = { id: 'w1', kind: 'weapon', type: 'dagger', name: '試験の短剣', rarity: 'common', atk: 20, asset: 'dagger' };
const foe = { id: 'A', bookId: 'slime', name: '敵A', asset: 'slime', hp: 9999, maxHp: 9999, atk: 1, def: 0, weak: [], resist: [], poison: false, drain: false, atkDown: 0, rare: false, boss: false };
const mkRun = (extra = {}) => ({
  floor: 10, node: 0, player: { hp: 20, poison: 0, atkUp: 0, guard: false },
  weapons: [sword], armor: { helm: null, armor: ar('今の鎧', 'armor', 5, 12), charm: null },
  inv: [tool('b1', 'berrySmall', '癒しの実')], cds: {}, lastRareSeen: 0, orbBagBonus: 0,
  rewardPhase: 'reward', drops: [ar('新しい鎧', 'armor', 8, 10), ar('兜', 'helm', 2, 4), tool('m1', 'bomb', '森火の実')], ...extra,
});
async function boot(run) {
  const d = makeDriver();
  d.seed(SAVE_KEY, { slots: 1, checkpoint: 1, bestFloor: 10, discovered: {}, skills: {}, everHadWeapon: true });
  d.seed(RUN_SAVE_KEY, run);
  await d.mount(); await d.click('再開'); await d.flush();
  return d;
}
const saved = (d) => d.readJSON(RUN_SAVE_KEY);
const cell = (d, name) => [...d.container.querySelectorAll('.kw-cell')].find((c) => c.textContent.includes(name));
const sheetOf = (d) => [...d.container.querySelectorAll('.kw-sheet')].pop();
// 長押しして詳細の文を読み、指を離して(続く click も送って)閉じる
async function longPress(d, el) {
  await fire(d, el, 'pointerdown'); await d.flush(600);
  const text = sheetOf(d)?.textContent || '';
  await fire(d, el, 'pointerup'); await d.click(el); await d.flush();
  const close = [...(sheetOf(d)?.querySelectorAll('button') || [])].find((b) => b.textContent === '閉じる');
  if (close) { await d.click(close); await d.flush(); }
  return text;
}

async function main() {
  Math.random = () => 0.5;
  // ---- 戦利品
  {
    const d = await boot(mkRun());
    const before = JSON.stringify(saved(d));
    let t = await longPress(d, cell(d, '新しい鎧'));
    check('a dropped armor shows the difference from the worn one', t.includes('いまの鎧と付け替えると') && t.includes('防御力 5 → 8(+3)') && t.includes('最大HP +12 → +10(-2)') && t.includes('試験の今の鎧'), t);
    t = await longPress(d, cell(d, '試験の兜'));
    check('a slot with nothing worn says so', t.includes('いま、兜は身につけていません'), t);
    t = await longPress(d, cell(d, '森火の実'));
    check('the fire fruit shows its power at this floor (30 + 10*4)', t.includes('敵1体あたり70') && t.includes('戦闘中だけ使えます'), t);
    await d.flush(400);
    check('long presses pick nothing up and change nothing in the save', JSON.stringify(saved(d)) === before && !!cell(d, '新しい鎧'));
    await d.click(cell(d, '試験の兜')); await d.flush(400);
    check('a plain tap still picks it up', !saved(d).drops.some((x) => x.id === '兜'), saved(d).drops);
  }
  // ---- 袋(装備中の防具・道具の行)と、回復量が実際と同じこと
  {
    const d = await boot(mkRun());
    await d.click('袋・装備'); await d.flush(); await d.bagTab('装備');
    let t = await longPress(d, cell(d, '試験の今の鎧'));
    check('the worn armor says it is worn, and is not taken off', t.includes('いま身につけています') && saved(d).armor.armor?.id === '今の鎧', t);
    await d.bagTab('袋の中身');
    t = await longPress(d, d.container.querySelector('.kw-stack-main'));
    const shown = t.match(/いまの最大HP (\d+) なら、(\d+)回復する/);
    check('a tool row in the bag shows the real heal amount', !!shown && +shown[1] === 84 && t.includes('所持 1個'), t);
    const hp0 = saved(d).player.hp;
    await d.click([...d.container.querySelectorAll('.kw-stack-actions button')].find((b) => b.textContent === '使う')); await d.flush(400);
    check('using it heals exactly the shown amount', saved(d).player.hp - hp0 === +shown?.[2], [hp0, saved(d).player.hp, shown]);
  }
  // ---- 倒れたあとの継承の画面: 長押しでは選択が変わらない
  {
    const d = await boot(mkRun({ rewardPhase: undefined, drops: undefined, player: { hp: 1, poison: 0, atkUp: 0, guard: false }, enemies: [{ ...foe, atk: 9999 }] }));
    await d.click('防御');
    await d.flushUntil(() => d.text().includes('旅人は倒れた') || !!d.findButtonContaining('あきらめる'), { tries: 100 });
    const give = d.findButtonContaining('あきらめる'); if (give) { await d.click(give); await d.flush(150); }
    const count = () => (d.text().match(/選択 (\d+) \/ \d+/) || [])[1];
    const n0 = count();
    const t = await longPress(d, cell(d, '試験の今の鎧'));
    check('the inheritance screen opens the detail without changing the choice', n0 !== undefined && t.includes('いま身につけています') && count() === n0, [n0, count(), t]);
  }
  // ---- 再起動しても同じ
  {
    const d1 = await boot(mkRun());
    await longPress(d1, cell(d1, '新しい鎧')); await d1.flush(400);
    const d2 = await boot(saved(d1));
    check('after a restart no detail is open and the drops remain', !d2.container.querySelector('.kw-armor-info') && saved(d2).drops.length === 3);
  }
  console.log(fails ? 'FAIL' : 'PASS');
  process.exit(fails ? 1 : 0);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
