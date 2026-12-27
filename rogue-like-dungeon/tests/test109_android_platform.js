// 機能: Android 版(シェルが window.kwPlatform = "android" を入れる)では、App Store にしか無いものを出さない。
//       - 設定の「ほかのアプリ」と、タイトルの「他のアプリも見る」を出さない
//       - 祠の通知が許可されていないときの案内は「端末の設定で」と書く(iOS は「iPhone の設定で」のまま)
//       iOS 版(kwPlatform なし)の表示は変えない。
const { makeDriver } = require('./drive');
const SAVE_KEY = 'kiriwatari-forest-save';
const at = (jst) => new Date(jst + '+09:00').getTime();

let fails = 0;
const check = (n, ok, extra) => { console.log((ok ? 'ok  ' : 'NG  ') + n + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) fails++; };

async function title(platform) {
  const d = makeDriver();
  if (platform) d.env.window.kwPlatform = platform;
  d.env.window.webkit = { messageHandlers: { openURL: { postMessage: () => {} }, progress: { postMessage: () => {} } } };
  d.seed(SAVE_KEY, { slots: 1, checkpoint: 1, discovered: {}, introSeen: true, tutorialDone: true, clears: 1 });
  await d.mount(); await d.flush();
  const close = d.findButtonContaining('閉じる'); if (close) { await d.click(close); await d.flush(); }
  return d;
}
async function settings(d) {
  const gear = Array.from(d.container.querySelectorAll('button.kw-btn.ghost')).find((b) => b.querySelector('svg') && b.textContent.trim() === '');
  await d.click(gear); await d.flush();
}

async function shrineDenied(platform) {
  Date.now = () => at('2026-12-20T09:00:00');
  const d = makeDriver(); const sent = [];
  if (platform) d.env.window.kwPlatform = platform;
  d.env.window.webkit = { messageHandlers: { shrineNotify: { postMessage: (m) => sent.push(m) } } };
  d.seed(SAVE_KEY, { slots: 1, checkpoint: 1, discovered: {}, everHadWeapon: true });
  await d.mount(); await d.flush();
  const close = d.findButtonContaining('閉じる'); if (close) { await d.click(close); await d.flush(); }
  await d.click('宝 樹 の 祠'); await d.flush();
  const row = d.container.querySelector('.kw-shrine-notify');
  await d.click(row.querySelector('button')); d.env.window.__onShrineNotify__('denied'); await d.flush();
  return d.container.querySelector('.kw-shrine-notify').textContent;
}

async function main() {
  const realNow = Date.now;
  try {
    // iOS(今までどおり)
    let d = await title(null);
    check('iOS: the title has 「他のアプリも見る」', !!d.findButtonContaining('他のアプリも見る'));
    await settings(d);
    check('iOS: settings lists the other apps', d.text().includes('ほかのアプリ') && d.container.querySelectorAll('.kw-other-app').length === 3);

    // Android
    d = await title('android');
    check('Android: the title has no 「他のアプリも見る」', !d.findButtonContaining('他のアプリも見る'));
    check('Android: the review button stays', !!d.findButtonContaining('レビューする'));
    await settings(d);
    check('Android: settings has no other apps', !d.text().includes('ほかのアプリ') && d.container.querySelectorAll('.kw-other-app').length === 0);
    check('Android: no 「App Store」 wording in settings', !d.text().includes('App Store'));

    // 祠の通知が許可されていないときの案内
    const ios = await shrineDenied(null);
    check('iOS: the denied note says iPhone', ios.includes('iPhone の設定で'), ios);
    const android = await shrineDenied('android');
    check('Android: the denied note says 端末の設定で', android.includes('端末の設定で') && !android.includes('iPhone'), android);
  } finally {
    Date.now = realNow;
  }
  console.log(fails === 0 ? 'PASS' : 'FAIL');
  process.exit(fails === 0 ? 0 : 1);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
