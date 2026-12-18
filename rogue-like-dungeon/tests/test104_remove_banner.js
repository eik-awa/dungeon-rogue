// 機能: 設定の「広告」の節(バナー広告を消す買い切り・購入を復元)。
//       ネイティブが状態を知らせたときだけ節を出し(ブラウザ版では出さない)、
//       ボタンはネイティブに buy / restore を送るだけで、保存データ(meta・中断データ)には触れない。
//       買ったあとは「購入済み」になり、購入のボタンは消える。再起動しても状態はネイティブから届き直す。
const { makeDriver } = require('./drive');
const SAVE_KEY = 'kiriwatari-forest-save';
const baseMeta = { slots: 1, checkpoint: 2, bestFloor: 14, dewBank: 3, discovered: {}, inherited: [], introSeen: true, tutorialDone: true, everHadWeapon: true };

async function openSettings(d) {
  await d.mount(); await d.flush();
  const close = d.findButtonContaining('閉じる'); if (close) { await d.click(close); await d.flush(); }
  const gear = Array.from(d.container.querySelectorAll('button.kw-btn.ghost')).find((b) => b.querySelector('svg') && b.textContent.trim() === '');
  await d.click(gear); await d.flush();
}
const pushState = async (d, st) => { d.env.window.__onIapState__(st); await d.flush(); };

async function main() {
  let fails = 0;
  const check = (n, ok, extra) => { console.log((ok ? 'ok  ' : 'NG  ') + n + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) fails++; };

  // 1) ブラウザ版(ネイティブの受け口なし): 節を出さない
  const d0 = makeDriver();
  d0.seed(SAVE_KEY, baseMeta);
  await openSettings(d0);
  check('browser: settings are open', d0.text().includes('プライバシーポリシー'));
  check('browser: no 広告 section', !d0.container.querySelector('.kw-iap'));

  // 2) アプリ内: 起動時に状態を聞き、届いたら節を出す
  const d = makeDriver();
  const sent = [];
  d.env.window.webkit = { messageHandlers: { iap: { postMessage: (m) => sent.push(m) } } };
  d.seed(SAVE_KEY, baseMeta);
  await openSettings(d);
  check('app: asks the native side for the state on start', sent.some((m) => m.action === 'state'), sent);
  check('app: no section until the native side answers', !d.container.querySelector('.kw-iap'));
  await pushState(d, { removed: false, price: '¥400', busy: false, message: null });
  const buy = d.container.querySelector('[data-iap="buy"]');
  check('app: section with the price on the buy button', !!buy && buy.textContent.includes('¥400') && d.text().includes('バナー広告を消す'));
  check('app: says rewarded ads stay', d.text().includes('報酬つきの広告'));
  check('app: restore button is shown', !!d.container.querySelector('[data-iap="restore"]'));

  const metaBefore = d.env.store[SAVE_KEY];
  const runBefore = d.env.store['kiriwatari-run-save'];
  await d.click(buy); await d.flush();
  check('buy: sends buy to the native side', sent.at(-1)?.action === 'buy', sent);
  await d.click(d.container.querySelector('[data-iap="restore"]')); await d.flush();
  check('restore: sends restore to the native side', sent.at(-1)?.action === 'restore', sent);
  check('buy/restore: save data unchanged', d.env.store[SAVE_KEY] === metaBefore && d.env.store['kiriwatari-run-save'] === runBefore);

  // 3) 途中は押せない
  await pushState(d, { removed: false, price: '¥400', busy: true, message: null });
  check('busy: buttons are disabled', d.container.querySelector('[data-iap="buy"]').disabled && d.container.querySelector('[data-iap="restore"]').disabled);

  // 4) 買ったあと: 購入済み、購入ボタンは消える、一言が出る
  await pushState(d, { removed: true, price: '¥400', busy: false, message: 'バナー広告を消しました。ありがとうございます。' });
  check('owned: shows 購入済み', !!d.container.querySelector('[data-iap="owned"]') && !d.container.querySelector('[data-iap="buy"]'));
  check('owned: shows the message', (d.container.querySelector('[data-iap="message"]') || {}).textContent === 'バナー広告を消しました。ありがとうございます。');
  check('owned: save data unchanged', d.env.store[SAVE_KEY] === metaBefore);

  // 5) 値段が読めないとき(製品を読み込めない)も、押せるボタンは出る
  await pushState(d, { removed: false, price: null, busy: false, message: null });
  check('no price: button says 購入', (d.container.querySelector('[data-iap="buy"]') || {}).textContent === '購入');

  // 6) 再起動: 状態はネイティブから届き直す(JS 側には残さない)
  const d2 = makeDriver();
  const sent2 = [];
  d2.env.window.webkit = { messageHandlers: { iap: { postMessage: (m) => sent2.push(m) } } };
  d2.seed(SAVE_KEY, d.env.store[SAVE_KEY]);
  await openSettings(d2);
  check('restart: asks for the state again', sent2.some((m) => m.action === 'state'));
  await pushState(d2, { removed: true, price: '¥400', busy: false, message: null });
  check('restart: shows 購入済み again', !!d2.container.querySelector('[data-iap="owned"]'));

  console.log(fails === 0 ? 'PASS' : 'FAIL');
  process.exit(fails === 0 ? 0 : 1);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
