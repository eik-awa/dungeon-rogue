// 機能(DR-026): 祠の画面に「今週のおすすめ」として、ほかのアプリを1本ずつ週替わりで出す。
//   - 並びは 積み積み → 深海戦航 → 灰宮村 → ひとふで勇者 → (くり返し)。2026-12-21(月)5:00 の週が先頭
//   - 週は月曜 5:00(日本時間)に替わる
//   - 記念の期間(紹介するアプリが決まっている期間)は、その紹介だけを出し、今週のおすすめは出さない
//   - 起動時の告知には出さない(名前の付いていない週に告知は出ない)
//   - タップで App Store のページを開き、計測に from=shrine_weekly を送る
//   - 表示だけの変更で、祠の報酬や精の結晶には触れない
const { makeDriver, skipIfEventDisabled } = require('./drive');
skipIfEventDisabled();
const SAVE_KEY = 'kiriwatari-forest-save';
const at = (jst) => new Date(jst + '+09:00').getTime();

async function view(now, tap) {
  const orig = Date.now;
  Date.now = () => now;
  try {
    const d = makeDriver();
    const opened = []; const progress = [];
    d.env.window.webkit = { messageHandlers: { openURL: { postMessage: (m) => opened.push(m.url) }, progress: { postMessage: (m) => progress.push(m) } } };
    d.seed(SAVE_KEY, { slots: 1, checkpoint: 1, discovered: {}, everHadWeapon: true, introSeen: true, tutorialDone: true });
    await d.mount(); await d.flush();
    const banner = d.text().includes('期間限定イベント開催中') ? d.text() : '';
    const close = d.findButtonContaining('閉じる'); if (close) { await d.click(close); await d.flush(); }
    await d.click('宝 樹 の 祠'); await d.flush();
    const rows = Array.from(d.container.querySelectorAll('.kw-weekly-app [data-app]'));
    const metaBefore = d.env.store[SAVE_KEY];
    if (tap && rows[0]) { await d.click(rows[0]); await d.flush(); }
    return { banner, text: d.text(), weekly: rows.map((r) => r.getAttribute('data-app')), opened, progress, metaSame: d.env.store[SAVE_KEY] === metaBefore,
      challenge: !!d.findButtonContaining('挑 戦 す る') };
  } finally { Date.now = orig; }
}

async function main() {
  let ok = true;
  const check = (label, cond, extra) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${label}`, cond ? '' : JSON.stringify(extra ?? '')); if (!cond) ok = false; };

  // 週ごとの並び(年末年始の祠開きの期間も、紹介するアプリが無いので今週のおすすめが出る)
  const weeks = [
    ['2026-12-21T05:00:00', 'tsumi-tsumi'],
    ['2026-12-27T23:00:00', 'tsumi-tsumi'],
    ['2026-12-28T04:59:00', 'tsumi-tsumi'],
    ['2026-12-28T05:00:00', 'deep-sea'],
    ['2027-01-04T12:00:00', 'hainomiya'],
    ['2027-01-11T12:00:00', 'hitohude-hero'],
    ['2027-01-18T12:00:00', 'tsumi-tsumi'],
    ['2026-12-19T12:00:00', 'hitohude-hero'], // 先頭の週より前も、同じ並びをさかのぼる
  ];
  for (const [t, slug] of weeks) {
    const v = await view(at(t));
    check(`${t}: the weekly pick is ${slug}`, v.weekly.length === 1 && v.weekly[0] === slug, v.weekly);
    check(`${t}: the shrine itself still works`, v.challenge);
  }

  // 4週で4本すべてが一度ずつ出る
  const seen = [];
  for (let i = 0; i < 4; i++) seen.push((await view(at('2027-02-01T12:00:00') + i * 7 * 86400_000)).weekly[0]);
  check('4 weeks show all 4 apps once', new Set(seen).size === 4 && seen.every(Boolean), seen);

  // 名前の付いていない週: 告知は出ない(今週のおすすめのために起動時の告知を出さない)
  const plain = await view(at('2027-01-20T12:00:00'));
  check('ordinary week: no launch banner', !plain.banner);
  check('ordinary week: the heading says 今週のおすすめ', plain.text.includes('今週のおすすめ'));

  // 年末年始の祠開き: 告知は出るが、告知の中に今週のおすすめは出さない
  const ny = await view(at('2026-12-26T12:00:00'));
  check('year-end period: launch banner shows', !!ny.banner);
  check('year-end period: the banner has no weekly pick', !ny.banner.includes('今週のおすすめ'));
  check('year-end period: the shrine screen has the weekly pick', ny.weekly.length === 1);

  // 記念の期間: 記念の紹介だけで、今週のおすすめは出さない
  const deep = await view(at('2026-12-12T12:00:00'));
  check('featured period: no weekly pick', deep.weekly.length === 0, deep.weekly);
  check('featured period: the 記念 introduction is still there', deep.text.includes('記念の新作'));

  // タップ: App Store を開き、どこから開いたかを送る。保存は変えない
  const tap = await view(at('2026-12-22T12:00:00'), true);
  check('tap: opens the App Store page of 積み積み', tap.opened.at(-1) === 'https://apps.apple.com/jp/app/id6779612241', tap.opened);
  check('tap: measured as other_app_open / shrine_weekly', tap.progress.some((m) => m.event === 'other_app_open' && m.app === 'tsumi-tsumi' && m.from === 'shrine_weekly'), tap.progress);
  check('tap: the save data is not touched', tap.metaSame);

  console.log(ok ? 'PASS' : 'FAIL');
  process.exit(ok ? 0 : 1);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
