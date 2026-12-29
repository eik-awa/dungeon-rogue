// 図鑑の章の画面に「この章で手に入るもの」を出す(レビューの要望: 章ごとに手に入るものを図鑑で見たい)。
// - 道中の道具は、その章の5層目での出やすい順(ドロップの表を読むだけ)。1章と10章で順番が変わる。
// - 章の主が落とすもの(伝説の武器・エピックの防具)と、苔の心臓をその章でまだ落とすかを出す。
// - 表示するだけで、セーブ(meta)を書き換えない。再起動しても同じ表示になる。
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
const lootOf = (d) => d.container.querySelector('[data-ch-loot]');
const itemsOf = (d) => (d.container.querySelector('[data-loot-items]')?.textContent || '').replace(/^.*?:\s*/, '').split(' › ');
const heartOf = (d) => d.container.querySelector('[data-loot-heart]')?.getAttribute('data-loot-heart');

async function main() {
  let pass = true;
  const check = (label, ok, got) => { console.log(`${label}: ${ok ? 'ok' : 'NG'}`, got === undefined ? '' : JSON.stringify(got)); if (!ok) pass = false; };

  // 1章は苔の心臓を落とし済み、2章はまだ。10章の敵(終盤)も1体見たことにする
  const META = { slots: 1, checkpoint: 3, mossHeartStages: [0], seen: { slime: true, bogSlime: true } };

  const d = makeDriver();
  d.seed(SAVE_KEY, META);
  let before = null;
  check('[1] 図鑑の1章を開ける', await openChapter(d, 1, () => { before = JSON.stringify(d.readJSON(SAVE_KEY)); }));
  check('[2] 「この章で手に入るもの」が出る', !!lootOf(d) && d.text().includes('この章で手に入るもの'));
  const i1 = itemsOf(d);
  check('[3] 1章の道具は 癒しの実 が一番出やすく、生命の果実 が一番出にくい', i1[0] === '癒しの実' && i1[i1.length - 1] === '生命の果実' && i1.length === 5, i1);
  check('[4] 宝樹の雫・苔の心臓は道中の道具に入れない', !i1.includes('宝樹の雫') && !i1.includes('苔の心臓'), i1);
  check('[5] 章の主の落とすものが出る', d.text().includes('伝説の武器・エピックの防具'));
  check('[6] 1章の苔の心臓は落とし済み', heartOf(d) === 'done', heartOf(d));
  check('[7] 画面を開いてもセーブを書き換えない', JSON.stringify(d.readJSON(SAVE_KEY)) === before);

  // 再起動して2章を開く(同じ store を読み直す)
  const store = d.readJSON(SAVE_KEY);
  const d2 = makeDriver();
  d2.seed(SAVE_KEY, store);
  check('[8] 再起動後に図鑑の2章を開ける', await openChapter(d2, 2));
  check('[9] 2章の苔の心臓はまだ落とす', heartOf(d2) === 'left', heartOf(d2));
  check('[10] 2章の手に入るものの札は2章のもの', lootOf(d2)?.getAttribute('data-ch-loot') === '2');

  // 深い章では順番が変わる(10章: 生命の果実が一番出やすく、解毒草が一番出にくい)。
  // 古いセーブで mossHeartStages が無くても落ちず、苔の心臓は「まだ落とす」と出る
  const d3 = makeDriver();
  d3.seed(SAVE_KEY, { slots: 1, checkpoint: 10, seen: { bossRootKing: true, slime: true } });
  const ch10 = await openChapter(d3, 10);
  const i10 = ch10 ? itemsOf(d3) : [];
  check('[11] 10章の道具は 生命の果実 が一番、解毒草 が最後', i10[0] === '生命の果実' && i10[i10.length - 1] === '解毒草', i10);
  check('[12] mossHeartStages の無いセーブでは まだ落とす', heartOf(d3) === 'left', heartOf(d3));

  console.log(pass ? 'PASS' : 'FAIL');
  process.exit(pass ? 0 : 1);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
