// 名前を変える期間: 新作『深海戦航』配信記念(12/11〜12/17)、
// 年末年始の祠開き(12/25〜1/3)。期間の外はいつもの祠になる。深海戦航の期間だけ深海戦航を記念として紹介し、
// それ以外の期間は「今週のおすすめ」を1本だけ出す(test108)。
// 名前の付いた期間は起動時に告知する。
const { makeDriver, skipIfEventDisabled } = require('./drive');
skipIfEventDisabled();
const SAVE_KEY = 'kiriwatari-forest-save';
const at = (jst) => new Date(jst + '+09:00').getTime();

async function view(now) {
  const orig = Date.now;
  Date.now = () => now;
  try {
    const d = makeDriver();
    d.seed(SAVE_KEY, { slots: 1, checkpoint: 1, discovered: {}, everHadWeapon: true });
    await d.mount(); await d.flush();
    const bannerText = d.text().includes('期間限定イベント開催中') ? d.text() : '';
    const close = d.findButtonContaining('閉じる'); if (close) { await d.click(close); await d.flush(); }
    await d.click('宝 樹 の 祠'); await d.flush();
    return { banner: !!bannerText, bannerText, text: d.text(), challenge: !!d.findButtonContaining('挑 戦 す る'), apps: d.container.querySelectorAll('[data-app]').length, weekly: d.container.querySelectorAll('.kw-weekly-app [data-app]').length };
  } finally { Date.now = orig; }
}

async function main() {
  let ok = true;
  const check = (label, cond, extra) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${label}`, cond ? '' : (extra ?? '')); if (!cond) ok = false; };
  const cases = [
    ['2026-11-30T23:59:00', null],
    ['2026-12-01T00:00:00', null],
    ['2026-12-10T23:59:00', null],
    ['2026-12-11T00:00:00', '新作『深海戦航』配信記念'],
    ['2026-12-17T23:59:00', '新作『深海戦航』配信記念'],
    ['2026-12-18T00:00:00', null],
    ['2026-12-24T23:59:00', null],
    ['2026-12-25T00:00:00', '年末年始の祠開き'],
    ['2027-01-03T23:59:00', '年末年始の祠開き'],
    ['2027-01-04T00:00:00', null],
  ];
  for (const [t, name] of cases) {
    const v = await view(at(t));
    check(`${t}: the shrine is open`, v.challenge);
    if (name) {
      check(`${t}: named 「${name}」 with a launch banner`, v.text.includes(name) && v.banner && v.bannerText.includes(name));
      check(`${t}: shows the period as 期間限定`, v.text.includes('期間限定'));
    } else {
      check(`${t}: the ordinary shrine, no banner`, v.text.includes('1日3回 挑戦できる') && !v.banner && !v.text.includes('期間限定'));
    }
    const deep = name === '新作『深海戦航』配信記念';
    check(`${t}: 深海戦航 is featured only in its period`, deep ? v.apps === 1 && v.weekly === 0 && v.text.includes('記念の新作') : v.apps === 1 && v.weekly === 1 && !v.text.includes('記念の新作'), v);
    check(`${t}: the launch banner never shows the weekly pick`, !v.bannerText.includes('今週のおすすめ'));
  }
  const deep = await view(at('2026-12-11T09:00:00'));
  check('the 深海戦航 period shows 12.11 〜 12.17', deep.text.includes('12.11 〜 12.17'));

  console.log(ok ? 'PASS' : 'FAIL');
  process.exit(ok ? 0 : 1);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
