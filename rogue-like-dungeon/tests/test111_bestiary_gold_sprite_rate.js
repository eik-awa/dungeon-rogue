// レビューで2件「章が進むと金枝の精は出やすくなるのか」と聞かれた。図鑑の章の画面の「この章で手に入るもの」に、
// 金枝の精の出やすさ(道中の戦闘で現れる確率と、次に現れるまでの層の数)を出す。表示だけ。
// - 1章: 約8%・5層先から / 4章: 約11%・3層先から / 10章: 約22%・2層先から(戦闘に入るときと同じ値)
// - 精霊の気配(スキル)を取ると、その分(+1%ずつ)だけ上がって表示される
// - 落とす雫は、どの章でも1つと書く
// - 画面を開いてもセーブを書き換えない。再起動しても同じ表示
const { makeDriver } = require('./drive');
const SAVE_KEY = 'kiriwatari-forest-save';

async function openChapter(d, ch, onMounted) {
  await d.mount();
  if (onMounted) onMounted();
  const btn = d.findAllButtonsContaining('図鑑').find((b) => b.textContent.trim() === '図鑑');
  await d.click(btn);
  await d.flush();
  const card = d.findAllButtonsContaining(`第${ch}章`).find((b) => b.classList.contains('kw-bestiary-ch-card'));
  if (!card) return false;
  await d.click(card);
  await d.flush();
  return true;
}
const rareOf = (d) => {
  const el = d.container.querySelector('[data-loot-rare]');
  return el ? { pct: +el.getAttribute('data-loot-rare'), gap: +el.getAttribute('data-loot-rare-gap'), text: el.textContent } : null;
};
const SEEN = { slime: true, bee: true, bossRootKing: true };

async function main() {
  let pass = true;
  const check = (label, ok, got) => { console.log(`${label}: ${ok ? 'ok' : 'NG'}`, got === undefined ? '' : JSON.stringify(got)); if (!ok) pass = false; };

  // スキルなし
  const meta = { slots: 1, checkpoint: 10, seen: SEEN, skills: {} };
  const expect = { 1: [8, 5], 4: [11, 3], 10: [22, 2] };
  for (const ch of [1, 4, 10]) {
    const d = makeDriver();
    d.seed(SAVE_KEY, meta);
    let before = null;
    check(`[${ch}章] 図鑑の章を開ける`, await openChapter(d, ch, () => { before = JSON.stringify(d.readJSON(SAVE_KEY)); }));
    const r = rareOf(d);
    check(`[${ch}章] 約${expect[ch][0]}%・${expect[ch][1]}層先から`, !!r && r.pct === expect[ch][0] && r.gap === expect[ch][1], r && [r.pct, r.gap]);
    check(`[${ch}章] 文に数字が出る`, !!r && r.text.includes(`約${expect[ch][0]}%`) && r.text.includes(`${expect[ch][1]}層先から`));
    check(`[${ch}章] 落とす雫はどの章でも1つと書く`, d.text().includes('宝樹の雫を1つ落とします(どの章でも1つ)'));
    check(`[${ch}章] セーブを書き換えない`, JSON.stringify(d.readJSON(SAVE_KEY)) === before);
  }

  // 精霊の気配 I・II を取ると +2%
  const d2 = makeDriver();
  d2.seed(SAVE_KEY, { ...meta, skills: { goldSenseI: true, goldSenseII: true } });
  await openChapter(d2, 1);
  const r2 = rareOf(d2);
  check('[スキル] 精霊の気配 I・II で 1章は約10%', !!r2 && r2.pct === 10, r2 && r2.pct);
  check('[スキル] 次に現れるまでの層の数はスキルで変わらない', !!r2 && r2.gap === 5, r2 && r2.gap);

  // 再起動して同じ値
  const d3 = makeDriver();
  d3.seed(SAVE_KEY, d2.readJSON(SAVE_KEY));
  await openChapter(d3, 1);
  const r3 = rareOf(d3);
  check('[再起動] 同じ値が出る', !!r3 && r3.pct === 10 && r3.gap === 5, r3 && [r3.pct, r3.gap]);

  console.log(pass ? 'PASS' : 'FAIL');
  process.exit(pass ? 0 : 1);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
