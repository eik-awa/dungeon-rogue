// デバッグ端末だけの「広告を出さない」(設定の「テスト端末」の節)。
// - デバッグ端末でなければ、節そのものが出ない
// - デバッグ端末なら、ネイティブが知らせた ON/OFF を表示し、押すとネイティブへ送る
// - 保存はネイティブ側(UserDefaults)で、ゲームの保存データ(meta)は変えない
// 広告を出さないあいだ、ネイティブはリワード広告の結果をすぐ "rewarded" で返す。JS から見ると通常の視聴完了と
// 同じ呼び出しなので、報酬が付いて保存されることは test25・test26 などの広告の報酬の試験で確かめている。
const { makeDriver } = require('./drive');
const { act } = require('react-dom/test-utils');
const SAVE_KEY = 'kiriwatari-forest-save';

async function openSettings(d) {
  const gear = Array.from(d.container.querySelectorAll('button.kw-btn.ghost')).find((b) => b.querySelector('svg') && b.textContent.trim() === '');
  await d.click(gear); await d.flush();
}

function adsRowButton(d) {
  const label = Array.from(d.container.querySelectorAll('span')).find((s) => s.textContent.startsWith('広告を出さない'));
  return label ? label.parentElement.querySelector('button') : null;
}

async function main() {
  let fails = 0;
  const check = (n, ok, extra) => { console.log((ok ? 'ok  ' : 'NG  ') + n + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) fails++; };
  const seed = { slots: 1, checkpoint: 4, discovered: {}, introSeen: true, tutorialDone: true };

  // 1. デバッグ端末でない
  {
    const d = makeDriver();
    d.seed(SAVE_KEY, seed);
    await d.mount();
    const close = d.findButtonContaining('閉じる'); if (close) { await d.click(close); await d.flush(); }
    await openSettings(d);
    check('normal device: no test-device section', !d.text().includes('テスト端末') && !adsRowButton(d));
  }

  // 2. デバッグ端末
  {
    const d = makeDriver();
    d.seed(SAVE_KEY, seed);
    await d.mount();
    const sent = [];
    d.env.window.webkit = { messageHandlers: { settings: { postMessage: (m) => sent.push(m) }, progress: { postMessage: () => {} } } };
    const close = d.findButtonContaining('閉じる'); if (close) { await d.click(close); await d.flush(); }
    await act(async () => { d.env.window.__setDebugDevice__(true); d.env.window.__setDebugAdsOff__(true); });
    await openSettings(d);
    check('debug device: test-device section shown', d.text().includes('テスト端末') && !!adsRowButton(d));
    check('debug device: shows ON from native', adsRowButton(d) && adsRowButton(d).textContent.trim() === 'ON');

    const metaBefore = d.env.store[SAVE_KEY];
    await d.click(adsRowButton(d)); await d.flush();
    check('toggle: shows OFF', adsRowButton(d).textContent.trim() === 'OFF');
    check('toggle: sends debugAdsOff=false to native', sent.some((m) => m && m.debugAdsOff === false), sent);
    await d.click(adsRowButton(d)); await d.flush();
    check('toggle again: sends debugAdsOff=true', sent.length >= 2 && sent[sent.length - 1].debugAdsOff === true, sent);
    check('toggle: game save (meta) unchanged', d.env.store[SAVE_KEY] === metaBefore);
  }

  console.log(fails === 0 ? 'PASS' : 'FAIL');
  process.exit(fails === 0 ? 0 : 1);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
