// 継承の画面(倒れたあと): 選んだ品を外すのは2回押したときだけ。
// 1回押しただけで外れていたため、誤タップで武器が外れたまま「生まれ変わる」を押し、
// その武器を失うことがあった(レビューの要望)。
// - 1回押すと、選んだまま「もう一度押すと〜を外します」と出る。そのまま生まれ変わっても持っていける
// - 同じ品をもう一度押すと外れる
// - 別の品を押すと、外す待ちは取り消される
// - 選んでいない品は、これまでどおり1回で選べる
// - 「全て外す」は、これまでどおり1回で全部外れる
const { makeDriver } = require('./drive');
const SAVE_KEY = 'kiriwatari-forest-save';
const RUN_SAVE_KEY = 'kiriwatari-run-save';

function mkWeapon(atk, extra = {}) {
  return { id: 'w' + atk, kind: 'weapon', type: 'dagger', name: 'テスト短剣' + atk, rarity: 'common', atk, asset: 'dagger', ...extra };
}

let failed = false;
function check(label, ok) {
  console.log((ok ? 'ok   ' : 'NG   ') + label);
  if (!ok) failed = true;
}

async function openDeathScreen(slots) {
  const d = makeDriver();
  d.seed(SAVE_KEY, { slots, checkpoint: 1 });
  d.seed(RUN_SAVE_KEY, {
    phase: 'dead', floor: 5,
    weapons: [mkWeapon(10), mkWeapon(20), mkWeapon(30)],
    armor: { helm: null, armor: null, charm: null },
    inv: [], orbBagBonus: 0, orbSlotBonus: 0,
  });
  await d.mount();
  await d.click('転生を選ぶ');
  await d.flush();
  return d;
}

const cell = (d, name) => d.findButtonContaining(name);
const armNote = (d) => d.container.querySelector('[data-unpick-arm]');
const keptAtks = (d) => {
  const run = d.readJSON(RUN_SAVE_KEY);
  return [...(run.weapons || []).filter(Boolean), ...(run.inv || [])].filter((x) => x.kind === 'weapon').map((x) => x.atk).sort((a, b) => a - b);
};

async function main() {
  // 1) 1回だけ押して、そのまま生まれ変わる → 外れずに持っていける
  {
    const d = await openDeathScreen(3);
    check('[1] はじめは3つとも選ばれている', d.text().includes('選択 3 / 3'));
    await d.click(cell(d, 'テスト短剣20'));
    await d.flush();
    check('[1] 1回押しても選んだまま(数は 3 のまま)', !d.text().includes('選択 2 / 3') && d.text().includes('3点と共に'));
    check('[1] 「もう一度押すと外します」が出る', !!armNote(d) && armNote(d).textContent.includes('テスト短剣20'));
    await d.click(d.findButtonContaining('生まれ変わる'));
    await d.flush(100);
    const atks = keptAtks(d);
    check('[1] 誤タップした武器も次の旅へ持っていける ' + JSON.stringify(atks), JSON.stringify(atks) === '[10,20,30]');
    const run = d.readJSON(RUN_SAVE_KEY);
    check('[1] 外す待ちの状態は保存されない', !JSON.stringify(run).includes('unpickArmId'));
  }

  // 2) 同じ品を2回押すと外れる
  {
    const d = await openDeathScreen(3);
    await d.click(cell(d, 'テスト短剣20'));
    await d.flush();
    await d.click(cell(d, 'テスト短剣20'));
    await d.flush();
    check('[2] 2回押すと外れる(選択 2 / 3)', d.text().includes('選択 2 / 3'));
    check('[2] 外したあとは案内が消える', !armNote(d));
    // 選んでいない品は1回で選び直せる
    await d.click(cell(d, 'テスト短剣20'));
    await d.flush();
    check('[2] 外した品は1回押せば選び直せる', d.text().includes('選択 3 / 3'));
    // 外してから生まれ変わると、その品は持っていかない
    await d.click(cell(d, 'テスト短剣10'));
    await d.flush();
    await d.click(cell(d, 'テスト短剣10'));
    await d.flush();
    await d.click(d.findButtonContaining('生まれ変わる'));
    await d.flush(100);
    const atks = keptAtks(d);
    check('[2] 2回押して外した武器は持っていかない ' + JSON.stringify(atks), JSON.stringify(atks) === '[20,30]');
  }

  // 3) 別の品を押すと、外す待ちは取り消される
  {
    const d = await openDeathScreen(3);
    await d.click(cell(d, 'テスト短剣20'));
    await d.flush();
    await d.click(cell(d, 'テスト短剣30'));
    await d.flush();
    check('[3] 別の品を押すと、その品が外す待ちになる(前の品ではない)', !!armNote(d) && armNote(d).textContent.includes('テスト短剣30'));
    await d.click(cell(d, 'テスト短剣20'));
    await d.flush();
    check('[3] 前の品をもう一度押しても、いきなり外れない', d.text().includes('3点と共に'));
  }

  // 4) 「全て外す」は1回で全部外れ、案内も消える
  {
    const d = await openDeathScreen(3);
    await d.click(cell(d, 'テスト短剣20'));
    await d.flush();
    await d.click('全て外す');
    await d.flush();
    check('[4] 「全て外す」で全部外れる', d.text().includes('選択 0 / 3'));
    check('[4] 案内も消える', !armNote(d));
  }

  console.log(failed ? 'FAIL' : 'PASS');
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
