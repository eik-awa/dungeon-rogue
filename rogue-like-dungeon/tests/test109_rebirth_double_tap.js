// Scenario (duplication check): rebirth() は「死亡画面のままか」を確かめずに、gRef.current の
// 死亡状態から継承品と宝樹の雫の変換を組み立てていた。setG(first) のあと gRef.current を
// 合わせていなかったため、「生まれ変わる」を同じ瞬間に2回押すと2回目も死亡状態を見て通り、
// 継承に選んだ宝樹の雫が精の結晶へ2回変換されていた(結晶の複製)。
// 修正後は、2回押しても結晶は雫の数だけ増え、新しい旅は1つだけ始まること。
const { makeDriver } = require('./drive');
const SAVE_KEY = 'kiriwatari-forest-save';
const RUN_SAVE_KEY = 'kiriwatari-run-save';

const dew = (n) => ({ id: 'dew' + n, kind: 'item', itemId: 'dew', name: '宝樹の雫', rarity: 'legend', asset: 'dew' });

async function main() {
  const d = makeDriver();
  d.seed(SAVE_KEY, { slots: 3, checkpoint: 1, dewBank: 0 });
  d.seed(RUN_SAVE_KEY, {
    phase: 'dead', floor: 5,
    weapons: [{ id: 'w1', kind: 'weapon', type: 'dagger', name: 'テスト短剣', rarity: 'common', atk: 10, asset: 'dagger' }],
    armor: { helm: null, armor: null, charm: null },
    inv: [dew(1), dew(2)], orbBagBonus: 0, orbSlotBonus: 0,
  });
  await d.mount();
  await d.click('転生を選ぶ');
  await d.flush();

  const btn = d.findButtonContaining('生まれ変わる');
  console.log('[1] rebirth button:', btn && btn.textContent);
  await d.raceClicks(btn, btn);
  await d.flush(150);

  const meta = d.readJSON(SAVE_KEY);
  const run = d.readJSON(RUN_SAVE_KEY);
  console.log('[2] dewBank (expect 2):', meta.dewBank, '/ inherited left (expect 0):', (meta.inherited || []).length, '/ run floor:', run && run.floor);
  const pass = meta.dewBank === 2 && (meta.inherited || []).length === 0 && run && run.phase !== 'dead';
  console.log(pass ? 'PASS: dew converted exactly once' : 'FAIL: dew converted twice (or rebirth broke)');
  process.exit(pass ? 0 : 1);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
