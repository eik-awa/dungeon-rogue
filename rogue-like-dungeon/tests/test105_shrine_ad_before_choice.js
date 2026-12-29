// 祠の報酬画面: 報酬2倍の広告は、使いみちを選ぶ前に見える位置(使いみちのボタンより上)に出す。
// 報酬の量(雫1つ、広告で2つ)と1日5回の共通枠は変えない。広告を見なくても、そのまま選べる。
const { makeDriver, skipIfEventDisabled } = require('./drive');
skipIfEventDisabled();
const SAVE_KEY = 'kiriwatari-forest-save';
const NOW = new Date('2026-12-16T08:00:00+09:00').getTime();
const AD = '広告を見て報酬を2倍にする';

async function open(adCount) {
  const d = makeDriver();
  d.seed(SAVE_KEY, { slots: 1, checkpoint: 1, discovered: {}, everHadWeapon: true, dewBank: 0, compensationGiftClaimed: true, rewardAd: { date: '2026-12-16', count: adCount } });
  await d.mount(); await d.flush();
  const close = d.findButtonContaining('閉じる'); if (close) { await d.click(close); await d.flush(); }
  await d.click('宝 樹 の 祠'); await d.flush();
  const intro = d.text();
  await d.click('挑 戦 す る'); await d.flush();
  for (let i = 0; i < 3; i++) { const b = d.findButtonContaining('近 づ く') || d.findButtonContaining('捕 ま え る'); if (b) { await d.click(b); await d.flush(); } }
  return { d, intro };
}

async function main() {
  let ok = true;
  const check = (label, cond, extra) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${label}`, cond ? '' : (extra ?? '')); if (!cond) ok = false; };
  const orig = Date.now;
  Date.now = () => NOW;
  try {
    const a = await open(0);
    const t = a.d.text();
    check('the intro tells that an ad makes it two', a.intro.includes('広告を見ると、雫が2つになります'));
    check('the ad comes before the choices', t.indexOf(AD) >= 0 && t.indexOf(AD) < t.indexOf('継承枠 +1'), t.slice(0, 400));
    check('the choices are available without an ad', !!a.d.findButtonContaining('継承枠 +1') && !!a.d.findButtonContaining('精の結晶 +1'));
    const before = a.d.readJSON(SAVE_KEY);
    await a.d.click('精の結晶 +1'); await a.d.flush();
    const after = a.d.readJSON(SAVE_KEY);
    check('choosing without an ad gives exactly one crystal', after.dewBank === (before.dewBank || 0) + 1, [before.dewBank, after.dewBank]);
    check('the ad is still offered after choosing', !!a.d.findButtonContaining(AD) && !!a.d.findButtonContaining('祠 を 出 る'));

    const b = await open(5);
    check('with no ads left: no ad text and no ad button', !b.intro.includes('広告を見ると、雫が2つ') && !b.d.text().includes(AD));
    check('with no ads left: the choices are still there', b.d.text().includes('使いみちを選んでください') && !!b.d.findButtonContaining('精の結晶 +1'));
  } finally { Date.now = orig; }
  console.log(ok ? 'PASS' : 'FAIL');
  process.exit(ok ? 0 : 1);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
