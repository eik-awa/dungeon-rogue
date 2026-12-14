// 章を選ぶ画面の札に「この章の敵で見つけた弱点」を出す(レビューの要望)。
// - 図鑑に記録済みの弱点(meta.discovered の w)だけを数え、多い順に2つまで出す。同数は斬・打・突・魔・音の順。
// - その章に出る敵とボスを数える(前の章と同じ敵も、その章の敵として数える)。
// - まだ何も見つけていない章には出さない。未知の属性名は無視する。
// - 表示するだけで、セーブ(meta)を書き換えない。再起動しても同じ表示になる。
const { makeDriver } = require('./drive');
const SAVE_KEY = 'kiriwatari-forest-save';

const DISCOVERED = {
  // 1章: 魔が3体(slime・treant・shroom)、斬が2体(slime・bossDeer)、打が1体(treant)→ 魔・斬
  slime: { w: ['斬', '魔'], r: ['打'] },
  treant: { w: ['打', '魔'], r: [] },
  bossDeer: { w: ['斬'], r: [] },
  // 2章: 斬(leech)・打(mudcrab)・魔(shroom。1章にも出るが2章の敵でもある)が各1体。同数なので斬・打の順
  mudcrab: { w: ['打'], r: [] },
  leech: { w: ['斬', '斬'], r: [] }, // 同じ属性が重複して記録されていても1体1回だけ数える
  shroom: { w: ['魔', '火'], r: [] }, // 未知の属性名は無視する
  // 3章: 何も見つけていない
};

function chipsOf(d, ch) {
  const el = d.container.querySelector(`[data-ch-weak="${ch}"]`);
  if (!el) return null;
  return Array.from(el.querySelectorAll('.kw-chip')).map((x) => x.textContent);
}

async function openChapterSelect(d, onMounted) {
  await d.mount();
  if (onMounted) onMounted();
  await d.click(d.findButtonContaining('章を選ぶ'));
  await d.flush();
}

async function main() {
  let pass = true;
  const check = (label, ok, got) => { console.log(`${label}: ${ok ? 'ok' : 'NG'}`, got === undefined ? '' : JSON.stringify(got)); if (!ok) pass = false; };

  const d = makeDriver();
  d.seed(SAVE_KEY, { slots: 1, checkpoint: 3, discovered: DISCOVERED });
  // 起動時にセーブは既定値で補われるので、起動のあと・画面を開く前と比べる
  let before = null;
  await openChapterSelect(d, () => { before = JSON.stringify(d.readJSON(SAVE_KEY)); });

  check('[1] 説明の文が出る', d.text().includes('その章の敵で見つけた弱点'));
  const c1 = chipsOf(d, 1);
  check('[2] 1章は 魔・斬(多い順)', JSON.stringify(c1) === JSON.stringify(['魔', '斬']), c1);
  const c2 = chipsOf(d, 2);
  check('[3] 2章は 斬・打(同数は決まった順、重複と未知の属性は数えない)', JSON.stringify(c2) === JSON.stringify(['斬', '打']), c2);
  check('[4] 3章は見つけた弱点が無いので出さない', chipsOf(d, 3) === null);
  check('[5] まだ届いていない4章の札は無い', d.findButtonContaining('第4章') == null);
  check('[6] 画面を開いてもセーブを書き換えない', JSON.stringify(d.readJSON(SAVE_KEY)) === before);

  // 再起動しても同じ表示(同じ store を読み直す)
  const store = d.readJSON(SAVE_KEY);
  const d2 = makeDriver();
  d2.seed(SAVE_KEY, store);
  await openChapterSelect(d2);
  check('[7] 再起動後も1章は 魔・斬', JSON.stringify(chipsOf(d2, 1)) === JSON.stringify(['魔', '斬']), chipsOf(d2, 1));

  // 弱点をまだ何も見つけていない人には、どの章にも出さない(古いセーブで discovered が無い場合も落ちない)
  const d3 = makeDriver();
  d3.seed(SAVE_KEY, { slots: 1, checkpoint: 2 });
  await openChapterSelect(d3);
  check('[8] discovered が無いセーブでも開けて、札に弱点は出ない',
    d3.text().includes('章 を 選 ぶ') && d3.container.querySelectorAll('[data-ch-weak]').length === 0);

  console.log(pass ? 'PASS' : 'FAIL');
  process.exit(pass ? 0 : 1);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
