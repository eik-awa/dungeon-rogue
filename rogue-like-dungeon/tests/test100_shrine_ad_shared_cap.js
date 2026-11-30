// 祠を朝・昼・夜に開くようにしても、報酬2倍の広告は「1日5回まで(復活・雫2倍・祠2倍で共通)」のまま。
// 祠の報酬も、雫1つ(広告で2つ)のまま変えない。
const { makeDriver, skipIfEventDisabled } = require('./drive');
skipIfEventDisabled();
const SAVE_KEY = 'kiriwatari-forest-save';
const at = (jst) => new Date(jst + '+09:00').getTime();

async function capture(now, rewardAd) {
  const orig = Date.now;
  Date.now = () => now;
  try {
    const d = makeDriver();
    d.seed(SAVE_KEY, { slots: 1, checkpoint: 1, discovered: {}, everHadWeapon: true, rewardAd });
    await d.mount(); await d.flush();
    const close = d.findButtonContaining('閉じる'); if (close) { await d.click(close); await d.flush(); }
    await d.click('宝 樹 の 祠'); await d.flush();
    await d.click('挑 戦 す る'); await d.flush();
    for (let i = 0; i < 3; i++) { const b = d.findButtonContaining('近 づ く') || d.findButtonContaining('捕 ま え る'); if (b) { await d.click(b); await d.flush(); } }
    return d.text();
  } finally { Date.now = orig; }
}

async function main() {
  let ok = true;
  const check = (label, cond, extra) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${label}`, cond ? '' : (extra ?? '')); if (!cond) ok = false; };
  const t1 = await capture(at('2026-11-30T08:00:00'), { date: '2026-11-30', count: 3 });
  check('the reward is one dew', t1.includes('宝樹の雫 ×1'));
  check('the 2x ad shows the shared daily count (2 left of 5)', t1.includes('本日あと2回'), t1.slice(0, 500));
  const t2 = await capture(at('2026-11-30T20:00:00'), { date: '2026-11-30', count: 5 });
  check('after 5 ads today, no 2x ad in the night shrine', !t2.includes('報酬を2倍にする'));
  const t3 = await capture(at('2026-12-01T06:00:00'), { date: '2026-11-30', count: 5 });
  check('the count resets at 0:00 JST as before', t3.includes('本日あと5回'));
  console.log(ok ? 'PASS' : 'FAIL');
  process.exit(ok ? 0 : 1);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
