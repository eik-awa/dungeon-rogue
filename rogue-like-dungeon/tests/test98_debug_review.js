// 確認用の画面(設定の「デバッグ」の欄)は、確認が済んだのでコメントアウトしている。
// デバッグ端末として知らされても、設定に出ないことを確かめる。戻すときは、この試験も元の内容に戻す。
const { makeDriver } = require('./drive');
const { act } = require('react-dom/test-utils');
const SAVE_KEY = 'kiriwatari-forest-save';

async function main() {
  let fails = 0;
  const check = (n, ok, extra) => { console.log((ok ? 'ok  ' : 'NG  ') + n + (ok ? '' : ' ' + JSON.stringify(extra))); if (!ok) fails++; };
  const d = makeDriver();
  d.seed(SAVE_KEY, { slots: 1, checkpoint: 4, discovered: {}, introSeen: true, tutorialDone: true });
  await d.mount();
  const close = d.findButtonContaining('閉じる'); if (close) { await d.click(close); await d.flush(); }
  await act(async () => { d.env.window.__setDebugDevice__ && d.env.window.__setDebugDevice__(true); });
  const gear = Array.from(d.container.querySelectorAll('button.kw-btn.ghost')).find((b) => b.querySelector('svg') && b.textContent.trim() === '');
  await d.click(gear); await d.flush();
  check('debug device: the debug section is commented out', !d.container.querySelector('.kw-debug-section') && !d.text().includes('祠の確認'));
  console.log(fails === 0 ? 'PASS' : 'FAIL');
  process.exit(fails === 0 ? 0 : 1);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
