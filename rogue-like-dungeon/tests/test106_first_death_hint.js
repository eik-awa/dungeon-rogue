// 機能: 初めて倒れたときだけ、倒れた画面に「次の一手」を1つ出す。
//       上から順に: 習得できるスキルがある → 武器を持っている → どちらでもない(祠)。2回目の死亡からは出さない。
//       案内は表示だけで、保存データは変えない。タスクキル → 再起動しても同じ案内が出る。
const { makeDriver, skipIfEventDisabled } = require('./drive');
skipIfEventDisabled();
const SAVE_KEY = 'kiriwatari-forest-save';
const RUN_SAVE_KEY = 'kiriwatari-run-save';

const wp = (id, atk, rarity = 'common') => ({ id, kind: 'weapon', type: 'dagger', name: `試験の${id}`, rarity, atk, asset: 'dagger' });
const helm = { id: 'H', kind: 'armor', slot: 'helm', name: '試験の兜', rarity: 'legend', def: 5, hp: 5, asset: 'helm' };
const brute = () => ({ id: 'E', bookId: 'slime', name: '強敵', asset: 'slime', hp: 99999, maxHp: 99999, atk: 9999, def: 999,
  weak: [], resist: [], poison: false, drain: false, atkDown: 0, rare: false, boss: false });
const metaOf = (o) => ({ slots: 1, checkpoint: 1, discovered: {}, deaths: 0, dewBank: 0, skills: {}, everHadWeapon: true, reviveUsedThisRun: true, ...o });
const hintOf = (d) => d.container.querySelector('[data-next-hint]');

async function boot(meta, run) {
  const d = makeDriver();
  const progress = [];
  d.env.window.webkit = { messageHandlers: { progress: { postMessage: (m) => progress.push(m) } } };
  d.seed(SAVE_KEY, meta); d.seed(RUN_SAVE_KEY, run);
  await d.mount();
  const btn = d.findButtonContaining('再開') || d.findButtonContaining('転生を選ぶ');
  await d.click(btn); await d.flush();
  return { d, progress };
}
// 実際に戦って倒れる
async function die(meta, weapons) {
  const r = await boot(meta, { floor: 4, node: 0, player: { hp: 5, poison: 0, atkUp: 0, guard: false }, weapons,
    armor: { helm, armor: null, charm: null }, inv: [], cds: {}, lastRareSeen: 0, orbBagBonus: 0, enemies: [brute()] });
  await r.d.click(r.d.findButtonContaining(weapons[0].name));
  await r.d.flushUntil(() => r.progress.some((m) => m.event === 'death'), { tries: 100 });
  await r.d.flush(); await r.d.flush();
  return r;
}
const shown = (p) => p.filter((m) => m.event === 'first_death_hint').map((m) => m.kind);

async function main() {
  Math.random = () => 0.5;
  let fails = 0;
  const check = (n, ok, extra) => { console.log((ok ? 'ok  ' : 'NG  ') + n + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) fails++; };

  // 1) 習得できるスキルがある: スキルの案内。武器の案内は出さない
  {
    const { d, progress } = await die(metaOf({ dewBank: 50 }), [wp('短剣', 5)]);
    check('skill: the skill hint is shown alone', hintOf(d)?.dataset.nextHint === 'skill' && d.container.querySelectorAll('[data-next-hint]').length === 1, d.text().slice(0, 300));
    check('skill: shown is measured once', JSON.stringify(shown(progress)) === '["skill"]', progress);
    check('skill: no weapon is lit', !d.container.querySelector('.kw-next-glow'));
    const before = d.env.store[SAVE_KEY];
    await d.click('覚えるスキルを選ぶ'); await d.flush();
    check('skill: the button opens the skill tree', d.text().includes('戦闘拡張') || d.text().includes('生存'), d.text().slice(-300));
    check('skill: the tap is measured', progress.some((m) => m.event === 'first_death_hint_tap' && m.kind === 'skill'));
    check('skill: opening does not change the save', d.env.store[SAVE_KEY] === before);
  }
  // 2) 習得できるスキルがない: 武器の案内。枠が兜で埋まっても、自動で渡る最強の武器を光らせる
  {
    const { d, progress } = await die(metaOf({}), [wp('短剣', 5), wp('業物', 9)]);
    const lit = [...d.container.querySelectorAll('.kw-next-glow')];
    check('weapon: the weapon hint is shown', hintOf(d)?.dataset.nextHint === 'weapon' && JSON.stringify(shown(progress)) === '["weapon"]', shown(progress));
    check('weapon: only the weapon that will be carried is lit', lit.length === 1 && lit[0].textContent.includes('試験の業物'), lit.map((x) => x.textContent));

    // タスクキル → 再起動: 同じ案内が出て、計測は重ねない
    const r2 = await boot(d.readJSON(SAVE_KEY), d.readJSON(RUN_SAVE_KEY));
    check('restart: the same hint is shown', hintOf(r2.d)?.dataset.nextHint === 'weapon', r2.d.text().slice(0, 300));
    check('restart: shown is not measured again', shown(r2.progress).length === 0, r2.progress);
    // 光っている武器が、実際に次の旅へ渡る
    await r2.d.click('生まれ変わる'); await r2.d.flush();
    const run = r2.d.readJSON(RUN_SAVE_KEY);
    check('rebirth: the lit weapon is carried over', (run.weapons || []).some((w) => w && w.name === '試験の業物'), run.weapons);
    check('rebirth: the hint is gone', !hintOf(r2.d));
  }
  // 3) どちらでもない: 祠の案内(武器の無い死亡データを直接復元する)
  {
    const { d } = await boot(metaOf({ deaths: 1 }), { phase: 'dead', floor: 2, weapons: [], armor: { helm: null, armor: null, charm: null }, inv: [], orbBagBonus: 0, orbSlotBonus: 0 });
    check('shrine: the shrine hint is shown', hintOf(d)?.dataset.nextHint === 'shrine', d.text().slice(0, 300));
  }
  // 4) 2回目の死亡: 何も出さない
  {
    const { d, progress } = await die(metaOf({ deaths: 1, dewBank: 50 }), [wp('短剣', 5)]);
    check('second death: no hint, nothing measured', d.text().includes('旅人は倒れた') && !hintOf(d) && !d.container.querySelector('.kw-next-glow') && shown(progress).length === 0, shown(progress));
  }

  console.log(fails ? 'FAIL' : 'PASS');
  process.exit(fails ? 1 : 0);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
