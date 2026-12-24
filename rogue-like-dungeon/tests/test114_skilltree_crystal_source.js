// スキルツリーの通常のタブに「精の結晶の手に入れ方」を出す(表示だけ)。
// - 通常のタブには、雫を使って「精の結晶 +1」を選ぶこと・金枝の精が落とすこと・倒れたときの雫も結晶になることを出す
// - 百層を踏破していない人には、ボスラッシュの名前を出さない(存在自体を見せないため)
// - 踏破した人には、ボスラッシュの報酬でも手に入ることを足す。踏破のタブでは、この案内は出さない
// - 表示を開いても、結晶の数・スキルは変わらない。再起動しても同じ表示になる
const { makeDriver } = require('./drive');
const SAVE_KEY = 'kiriwatari-forest-save';

async function open(meta, prevStore) {
  const d = makeDriver();
  if (prevStore) for (const [k, v] of Object.entries(prevStore)) d.seed(k, v); // 再起動: 同じ保存データで開き直す
  else d.seed(SAVE_KEY, meta);
  await d.mount();
  await d.flush();
  await d.click('スキルツリー');
  await d.flush();
  return d;
}
const note = (d) => d.container.querySelector('[data-testid="skilltree-crystal-source"]');

async function main() {
  const results = [];
  const check = (label, ok, detail) => { console.log(`${ok ? 'ok ' : 'NG '} ${label}`, detail === undefined ? '' : detail); results.push(ok); };

  const base = { slots: 1, checkpoint: 1, discovered: {}, everHadWeapon: true, dewBank: 2, skills: {} };
  const d = await open(base);
  const n = note(d);
  check('normal tab shows how to get crystals', !!n && n.textContent.includes('精の結晶の手に入れ方'));
  check('it names the choice and the gold sprite', !!n && n.textContent.includes('精の結晶 +1') && n.textContent.includes('金枝の精') && n.textContent.includes('3ターンで逃げる'));
  check('it says dew chosen at death becomes crystals', !!n && n.textContent.includes('倒れたときに継承に選んだ雫'));
  check('boss rush is not named before 100 floors are cleared', !n.textContent.includes('ボスラッシュ'));
  const m = d.readJSON(SAVE_KEY);
  check('opening the tree does not change crystals or skills', m.dewBank === 2 && Object.keys(m.skills || {}).length === 0, m.dewBank);

  // 再起動しても同じ表示
  const d2 = await open(null, d.env.store);
  check('after restart the note is still shown', !!note(d2) && !note(d2).textContent.includes('ボスラッシュ'));

  // 踏破した人: 通常のタブではボスラッシュも案内し、踏破のタブではこの案内を出さない
  const d3 = await open({ ...base, clears: 1 });
  check('cleared player: note mentions boss rush on the normal tab', !!note(d3) && note(d3).textContent.includes('ボスラッシュの報酬でも手に入ります'));
  await d3.click('踏破');
  await d3.flush();
  check('rush tab: the normal-tab note is hidden', !note(d3) && d3.text().includes('ボスラッシュの中だけ'));

  const pass = results.every(Boolean);
  console.log(pass ? 'PASS' : 'FAIL');
  process.exit(pass ? 0 : 1);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
