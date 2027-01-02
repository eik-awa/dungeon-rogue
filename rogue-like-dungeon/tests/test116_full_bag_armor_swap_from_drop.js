// レビューの要望: 袋がいっぱいのとき、戦利品の防具を今の防具と取り替えたい。
// 袋がいっぱいで、同じ部位に防具を付けているとき、戦利品の防具を押すと:
//   - 新しい防具を身につけ、外した防具は捨てずに戦利品の列へ置く(拾い直せる)
//   - HP の増減は両方向に反映され、10往復しても HP が増えも減りもしない
//   - 保存され、再起動しても装備と戦利品がそのまま(複製も消失も無い)
//   - 「全部拾う」では勝手に取り替えない
//   - ロック中の防具は地面に置かない(取り替えず、これまでどおり「拾えませんでした」)
//   - 付け替えで HP が 1 未満になるときは取り替えない
const { makeDriver } = require('./drive');
const SAVE_KEY = 'kiriwatari-forest-save';
const RUN_SAVE_KEY = 'kiriwatari-run-save';

const oldArmor = (extra = {}) => ({ id: 'armorOld', kind: 'armor', type: 'armor', slot: 'armor', name: '古い鎧', rarity: 'common', def: 2, hp: 5, asset: 'armor', ...extra });
const newArmor = () => ({ id: 'armorNew', kind: 'armor', type: 'armor', slot: 'armor', name: '新しい鎧', rarity: 'rare', def: 6, hp: 25, asset: 'armor' });

function fullInv() {
  return Array.from({ length: 14 }, (_, i) => ({
    id: `filler${i}`, kind: 'item', itemId: 'berrySmall', name: '木の実', rarity: 'common', asset: 'berry',
  }));
}

function mkRun({ hp = 50, locked = false } = {}) {
  return {
    floor: 1, node: 0,
    player: { hp, poison: 0, atkUp: 0, guard: false },
    weapons: [{ id: 'w1', kind: 'weapon', type: 'dagger', name: '試験の短剣', rarity: 'common', atk: 20, asset: 'dagger' }],
    armor: { helm: null, armor: oldArmor(locked ? { locked: true } : {}), charm: null }, inv: fullInv(),
    cds: {}, lastRareSeen: 0, orbBagBonus: 0,
    rewardPhase: 'reward',
    drops: [newArmor()],
  };
}

async function open(run) {
  const d = makeDriver();
  d.seed(SAVE_KEY, { slots: 1, checkpoint: 1, discovered: {} });
  d.seed(RUN_SAVE_KEY, run);
  await d.mount();
  await d.click('再開');
  await d.flush();
  return d;
}

const dropBtn = (d, name) => d.findButtonContaining(name);
const wait = () => new Promise((r) => setTimeout(r, 400)); // scheduleSaveRun のデバウンス(300ms)を待つ

async function testSwap() {
  const d = await open(mkRun());
  const hintShown = d.text().includes('押すと取り替え');
  await d.click(dropBtn(d, '新しい鎧'));
  await d.flush();
  await wait();
  const run = d.readJSON(RUN_SAVE_KEY);
  const ok = hintShown
    && run.armor.armor?.id === 'armorNew'
    && (run.drops || []).length === 1 && run.drops[0].id === 'armorOld'
    && run.inv.length === 14
    && run.player.hp === 70
    && !d.text().includes('袋がいっぱいで拾えませんでした');
  console.log('[1] 押すと取り替わり、古い鎧が戦利品に残る:', ok, '| 案内:', hintShown, '| HP:', run.player.hp, '| 装備:', run.armor.armor?.id, '| 戦利品:', (run.drops || []).map((x) => x.id).join(','));

  // 再起動しても同じ(複製・消失なし)
  const d2 = makeDriver();
  d2.seed(SAVE_KEY, d.readJSON(SAVE_KEY));
  d2.seed(RUN_SAVE_KEY, run);
  await d2.mount();
  await d2.click('再開');
  await d2.flush();
  const run2 = d2.readJSON(RUN_SAVE_KEY);
  const owned = [run2.armor.armor?.id, ...(run2.drops || []).map((x) => x.id), ...run2.inv.map((x) => x.id)];
  const restartOk = run2.armor.armor?.id === 'armorNew' && owned.filter((x) => x === 'armorOld').length === 1 && owned.filter((x) => x === 'armorNew').length === 1
    && d2.text().includes('古い鎧');
  console.log('[2] 再起動のあとも装備と戦利品がそのまま:', restartOk);

  // 10往復しても HP が動かない
  for (let i = 0; i < 10; i++) {
    const name = i % 2 === 0 ? '古い鎧' : '新しい鎧';
    await d2.click(dropBtn(d2, name));
    await d2.flush(30);
  }
  await wait();
  const run3 = d2.readJSON(RUN_SAVE_KEY);
  const roundTrip = run3.player.hp === 70 && run3.armor.armor?.id === 'armorNew' && run3.drops.length === 1;
  console.log('[3] 10往復しても HP が 70 のまま:', roundTrip, '| HP:', run3.player.hp);
  return ok && restartOk && roundTrip;
}

async function testTakeAllDoesNotSwap() {
  const d = await open(mkRun());
  await d.click('全部拾う');
  await d.flush();
  await wait();
  const run = d.readJSON(RUN_SAVE_KEY);
  const ok = run.armor.armor?.id === 'armorOld' && run.drops.length === 1 && run.drops[0].id === 'armorNew';
  console.log('[4] 「全部拾う」では取り替えない:', ok);
  return ok;
}

async function testLockedNotSwapped() {
  const d = await open(mkRun({ locked: true }));
  const noHint = !d.text().includes('押すと取り替え');
  await d.click(dropBtn(d, '新しい鎧'));
  await d.flush();
  await wait();
  const run = d.readJSON(RUN_SAVE_KEY);
  const ok = noHint && run.armor.armor?.id === 'armorOld' && run.drops[0].id === 'armorNew' && d.text().includes('袋がいっぱいで拾えませんでした');
  console.log('[5] ロック中の防具は取り替えない:', ok);
  return ok;
}

async function testLowHpNotSwapped() {
  // 新しい鎧のほうが HP が低いと倒れる場合: 新しい鎧(HP25)を付けた状態で、古い鎧(HP5)を拾う
  const run0 = mkRun({ hp: 10 });
  run0.armor.armor = newArmor();
  run0.drops = [oldArmor()];
  const d = await open(run0);
  const noHint = !d.text().includes('押すと取り替え');
  await d.click(dropBtn(d, '古い鎧'));
  await d.flush();
  await wait();
  const run = d.readJSON(RUN_SAVE_KEY);
  const ok = noHint && run.armor.armor?.id === 'armorNew' && run.player.hp === 10 && run.drops[0].id === 'armorOld';
  console.log('[6] HP が足りないときは取り替えない:', ok);
  return ok;
}

async function main() {
  const results = [await testSwap(), await testTakeAllDoesNotSwap(), await testLockedNotSwapped(), await testLowHpNotSwapped()];
  const pass = results.every(Boolean);
  console.log(pass ? 'PASS' : 'FAIL');
  process.exit(pass ? 0 : 1);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
