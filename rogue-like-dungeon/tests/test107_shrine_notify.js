// 機能: 宝樹の祠の画面で「次の祠が開いたら知らせる」を入にすると、次の祠が開く時刻で通知を1件予約する。
//       初期値は切。許可されなければ切のまま、iOS の設定への案内を出す。通知の仕組みが無い環境では出さない。
const { makeDriver, skipIfEventDisabled } = require('./drive');
skipIfEventDisabled();
const SAVE_KEY = 'kiriwatari-forest-save';
const at = (jst) => new Date(jst + '+09:00').getTime();

let fails = 0;
const check = (n, ok, extra) => { console.log((ok ? 'ok  ' : 'NG  ') + n + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) fails++; };
const row = (d) => d.container.querySelector('.kw-shrine-notify');
const meta = (d) => d.readJSON(SAVE_KEY);

// 日時を決めて祠の画面まで開く
async function open(now, save = {}, native = true) {
  Date.now = () => now;
  const d = makeDriver(); d.sent = [];
  if (native) d.env.window.webkit = { messageHandlers: { shrineNotify: { postMessage: (m) => d.sent.push(m) } } };
  d.seed(SAVE_KEY, { slots: 1, checkpoint: 1, discovered: {}, everHadWeapon: true, ...save });
  await d.mount(); await d.flush();
  const close = d.findButtonContaining('閉じる'); if (close) { await d.click(close); await d.flush(); }
  await d.click('宝 樹 の 祠'); await d.flush();
  return d;
}
async function reply(d, state) { d.env.window.__onShrineNotify__(state); await d.flush(); }

async function main() {
  const realNow = Date.now;
  try {
    let d = await open(at('2026-12-20T09:00:00'), {}, false);
    check('no native bridge: the row is hidden', !row(d));

    d = await open(at('2026-12-20T09:00:00'));
    check('default is off, and nothing is scheduled', row(d).textContent.includes('OFF') && d.sent.length === 0, d.sent);
    await d.click(row(d).querySelector('button')); await d.flush();
    check('turning it on asks native once, for noon 11:00', d.sent.length === 1 && d.sent[0].action === 'on' && d.sent[0].at === at('2026-12-20T11:00:00'), d.sent);
    check('the text names the slot and its end', d.sent[0].text === '昼の祠が開いています。17:00まで挑戦できます。', d.sent);
    check('stays off until permission is granted', row(d).textContent.includes('OFF') && !meta(d).shrineNotify);
    await reply(d, 'on');
    check('granted: on and saved', row(d).textContent.includes('ON') && meta(d).shrineNotify === true && row(d).textContent.includes('昼の11:00'), row(d).textContent);

    // 挑戦し終えたら予約し直す。報酬の量は変わらない
    d.sent.length = 0;
    await d.click('挑 戦 す る'); await d.flush();
    await d.click('近 づ く'); await d.flush(); await d.click('近 づ く'); await d.flush(); await d.click('捕 ま え る'); await d.flush();
    check('after the challenge: rescheduled without asking again', d.sent.length === 1 && d.sent[0].action === 'sync', d.sent);
    check('hidden while the reward is still unclaimed', !row(d));
    await d.click('精の結晶 +1'); await d.flush();
    check('the reward is still exactly 1', meta(d).dewBank === 1, meta(d).dewBank);
    check('shown again after the reward', !!row(d));

    // アプリを離れるとき
    d.sent.length = 0;
    Object.defineProperty(d.env.document, 'hidden', { value: true, configurable: true });
    d.env.document.dispatchEvent(new d.env.window.Event('visibilitychange')); await d.flush();
    check('leaving the app reschedules', d.sent.length === 1 && d.sent[0].action === 'sync', d.sent);

    d.sent.length = 0;
    await d.click(row(d).querySelector('button')); await d.flush();
    check('turning it off cancels and saves', d.sent.length === 1 && d.sent[0].action === 'off' && meta(d).shrineNotify === false, d.sent);

    // 許可されなかったとき
    d = await open(at('2026-12-20T09:00:00'));
    await d.click(row(d).querySelector('button')); await reply(d, 'denied');
    check('denied: stays off with a way to iOS settings', !meta(d).shrineNotify && row(d).textContent.includes('許可されていません'));
    await d.click('設定を開く'); await d.flush();
    check('the settings button asks native', d.sent.at(-1).action === 'settings', d.sent);

    // 起動時の予約と、時間帯ごとの時刻(朝は8時)
    for (const [now, next] of [
      ['2026-12-20T05:00:00', '2026-12-20T11:00:00'], ['2026-12-20T10:59:00', '2026-12-20T11:00:00'],
      ['2026-12-20T11:00:00', '2026-12-20T17:00:00'], ['2026-12-20T17:00:00', '2026-12-21T08:00:00'],
      ['2026-12-21T00:30:00', '2026-12-21T08:00:00'], ['2026-12-21T04:59:00', '2026-12-21T08:00:00'],
      ['2026-12-31T20:00:00', '2027-01-01T08:00:00'],
    ]) {
      d = await open(at(now), { shrineNotify: true });
      check(`launch at ${now} → ${next}`, d.sent.length === 1 && d.sent[0].action === 'sync' && d.sent[0].at === at(next), d.sent);
    }
    await reply(d, 'denied');
    check('permission revoked later: turned off', meta(d).shrineNotify === false);
  } finally { Date.now = realNow; }
  console.log(fails === 0 ? 'PASS' : 'FAIL');
  process.exit(fails === 0 ? 0 : 1);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
