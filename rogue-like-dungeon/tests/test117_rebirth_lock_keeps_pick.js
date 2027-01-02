// 継承の画面(倒れたあと): ロックした品は、押しても「全て外す」でも外れない。
// 誤タップで武器が外れたまま「生まれ変わる」を押し、その武器を失うことがあった(レビューの要望)。
// - ロック中の品を押すと、選んだまま案内が出る。生まれ変わると持っていける
// - 鍵を解けば1回で外れる。ロックしていない品は、これまでどおり1回で外れる
// - 「全て外す」はロック中の品を残す
// - 選んでいない品をロックすると、枠が空いていれば選ばれる。枠が無ければ選ばれない(枠は超えない)
// - この画面で変えたロックは、タスキルしても残る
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

const deadRun = (locked = []) => ({
  phase: 'dead', floor: 5,
  weapons: [10, 20, 30].map((a) => mkWeapon(a, locked.includes(a) ? { locked: true } : {})),
  armor: { helm: null, armor: null, charm: null },
  inv: [], orbBagBonus: 0, orbSlotBonus: 0,
});
async function openDeathScreen(slots, run) {
  const d = makeDriver();
  d.seed(SAVE_KEY, { slots, checkpoint: 1 });
  d.seed(RUN_SAVE_KEY, run);
  await d.mount();
  await d.click('転生を選ぶ');
  await d.flush();
  return d;
}

const cell = (d, atk) => d.findButtonContaining('テスト短剣' + atk);
const lockBtn = (d, atk) => cell(d, atk).parentElement.querySelector('.kw-eqlock');
const note = (d) => d.container.querySelector('[data-lock-note]');
const press = async (d, t) => { await d.click(t); await d.flush(); };
const count = (d, n, of) => d.text().includes(`選択 ${n} / ${of}`);
const keptAtks = (d) => {
  const run = d.readJSON(RUN_SAVE_KEY);
  return [...(run.weapons || []).filter(Boolean), ...(run.inv || [])].filter((x) => x.kind === 'weapon').map((x) => x.atk).sort((a, b) => a - b);
};

async function main() {
  { // 1) ロック中の品は押しても外れず、そのまま持っていける
    const d = await openDeathScreen(3, deadRun([20]));
    await press(d, cell(d, 20));
    check('[1] ロック中は押しても選んだまま', count(d, 3, 3));
    await press(d, cell(d, 20));
    check('[1] もう一度押しても選んだまま', count(d, 3, 3));
    check('[1] 外れない理由が出る', !!note(d));
    await press(d, cell(d, 10));
    check('[1] ロックしていない品は1回で外れ、案内も消える', count(d, 2, 3) && !note(d));
    await press(d, '全て外す');
    check('[1] 「全て外す」でも、ロック中の品は残り、案内が出る', count(d, 1, 3) && !!note(d));
    await d.click(d.findButtonContaining('生まれ変わる'));
    await d.flush(100);
    check('[1] ロックした武器を持っていく ' + JSON.stringify(keptAtks(d)), JSON.stringify(keptAtks(d)) === '[20]');
    check('[1] 案内の状態は保存されない', !JSON.stringify(d.readJSON(RUN_SAVE_KEY)).includes('lockNoteId'));
  }
  { // 2) この画面で鍵をかける・解く
    const d = await openDeathScreen(3, deadRun());
    await press(d, lockBtn(d, 20));
    await press(d, cell(d, 20));
    check('[2] この画面でロックした品も外れない', count(d, 3, 3) && !!note(d));
    await press(d, lockBtn(d, 20));
    check('[2] 鍵を解いただけでは外れない。案内は消える', count(d, 3, 3) && !note(d));
    await press(d, cell(d, 20));
    check('[2] 鍵を解けば1回で外れる', count(d, 2, 3));
    await press(d, lockBtn(d, 20));
    check('[2] 枠が空いていれば、ロックした品は選ばれる', count(d, 3, 3));
  }
  { // 3) 枠がいっぱいのとき、ロックしても枠を超えない
    const d = await openDeathScreen(2, deadRun());
    await press(d, lockBtn(d, 10));
    check('[3] 枠を超えて選ばれない', count(d, 2, 2));
    await d.click(d.findButtonContaining('生まれ変わる'));
    await d.flush(100);
    check('[3] 持っていくのは選んだ2本だけ ' + JSON.stringify(keptAtks(d)), JSON.stringify(keptAtks(d)) === '[20,30]');
  }
  { // 4) タスキル → 再起動
    const d = await openDeathScreen(1, deadRun());
    await press(d, lockBtn(d, 10));
    await d.flush(400);
    const saved = d.readJSON(RUN_SAVE_KEY);
    check('[4] 死亡セーブのまま保存される', saved.phase === 'dead' && saved.weapons.length === 3);
    const d2 = await openDeathScreen(1, saved);
    await press(d2, cell(d2, 10));
    check('[4] 再起動してもロックが残り、優先して選ばれ、外れない', count(d2, 1, 1) && !!note(d2));
  }
  { // 5) 「全て外す」は、ロックが無ければこれまでどおり全部外れる
    const d = await openDeathScreen(3, deadRun());
    await press(d, '全て外す');
    check('[5] 全部外れる', count(d, 0, 3));
  }
  console.log(failed ? 'FAIL' : 'PASS');
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
