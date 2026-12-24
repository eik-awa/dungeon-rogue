// レビューの要望(「アイテム欄がもう少し欲しい(進めば拡張があるのかな…？)」):
// 袋がいっぱいのとき、袋の中身のタブに「スキルツリーの◯◯で□枠広げられます」を1行だけ出す。表示だけ。
// - 鞄のスキルが無い: 「大きな鞄」で5枠 / 大きな鞄あり: 「巨大な鞄」で5枠 / 巨大な鞄まで: 「果てなき鞄」で6枠
// - 3つとも習得済みなら出さない。袋に空きがあるときも出さない
// - 袋の枠(上限)・スキルの値・セーブは変えない。再起動しても同じ
const { makeDriver } = require('./drive');
const SAVE_KEY = 'kiriwatari-forest-save';
const RUN_SAVE_KEY = 'kiriwatari-run-save';

function mkRun(n) {
  const filler = Array.from({ length: n }, (_, i) => ({
    id: `f${i}`, kind: 'item', itemId: 'antidote', name: '解毒草', rarity: 'common', asset: 'antidote',
  }));
  return {
    floor: 25, node: 1,
    player: { hp: 60, poison: 0, atkUp: 0, guard: false },
    weapons: [{ id: 'w1', kind: 'weapon', type: 'dagger', name: '試験の短剣', rarity: 'common', atk: 20, asset: 'dagger' }],
    armor: { helm: null, armor: null, charm: null },
    inv: filler, cds: {}, lastRareSeen: 0, orbBagBonus: 0,
  };
}

async function openBag(skills, n, store) {
  const d = makeDriver();
  if (store) { for (const [k, v] of Object.entries(store)) d.seed(k, v); }
  else {
    d.seed(SAVE_KEY, { slots: 1, checkpoint: 3, discovered: {}, skills });
    d.seed(RUN_SAVE_KEY, mkRun(n));
  }
  await d.mount();
  const origRandom = Math.random;
  Math.random = () => 0.1; // 真ん中のマスを宝箱(戦闘でない)にする(test54 と同じ)
  try { await d.click('再開'); await d.flush(); } finally { Math.random = origRandom; }
  await d.click('袋・装備');
  await d.flush();
  await d.bagTab('袋の中身');
  return d;
}
const hintOf = (d) => d.container.querySelector('[data-bag-cap-hint]');

async function main() {
  let ok = true;
  const check = (label, cond, got) => { console.log(`[${cond ? 'ok' : 'NG'}] ${label}`, got === undefined ? '' : JSON.stringify(got)); if (!cond) ok = false; };

  const cases = [
    [{}, 14, 'bagCapI', '「大きな鞄」で5枠'],
    [{ bagCapI: true }, 19, 'bagCapII', '「巨大な鞄」で5枠'],
    [{ bagCapI: true, bagCapII: true }, 24, 'bagCapIII', '「果てなき鞄」で6枠'],
  ];
  let firstStore = null;
  for (const [skills, n, id, text] of cases) {
    const d = await openBag(skills, n);
    const h = hintOf(d);
    check(`袋がいっぱい(${n}/${n})なら ${id} を案内`, !!h && h.getAttribute('data-bag-cap-hint') === id, h && h.getAttribute('data-bag-cap-hint'));
    check(`  文: ${text}`, !!h && h.textContent.includes(text), h && h.textContent);
    check(`  見出しの数は ${n}/${n} のまま(上限は変えない)`, d.text().includes(`袋の中身 (${n}/${n})`));
    if (!firstStore) firstStore = { [SAVE_KEY]: d.env.store[SAVE_KEY], [RUN_SAVE_KEY]: d.env.store[RUN_SAVE_KEY] };
  }

  const dAll = await openBag({ bagCapI: true, bagCapII: true, bagCapIII: true }, 30);
  check('3つとも習得済みなら出さない', !hintOf(dAll) && dAll.text().includes('袋の中身 (30/30)'));

  const dRoom = await openBag({}, 13);
  check('袋に空きがあれば出さない', !hintOf(dRoom) && dRoom.text().includes('袋の中身 (13/14)'));

  // セーブは変えない(案内を出すだけ)。再起動しても同じ案内
  const metaBefore = JSON.parse(firstStore[SAVE_KEY]);
  const dRe = await openBag(null, 0, firstStore);
  const hRe = hintOf(dRe);
  check('再起動のあとも同じ案内', !!hRe && hRe.getAttribute('data-bag-cap-hint') === 'bagCapI');
  const metaAfter = dRe.readJSON(SAVE_KEY);
  check('スキルは変わっていない', JSON.stringify(metaAfter.skills || {}) === JSON.stringify(metaBefore.skills || {}), metaAfter.skills);
  check('袋の中身は変わっていない', (dRe.readJSON(RUN_SAVE_KEY).inv || []).length === 14);

  console.log(ok ? 'PASS' : 'FAIL: 袋がいっぱいのときの案内が期待どおりでない');
  process.exit(ok ? 0 : 1);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
