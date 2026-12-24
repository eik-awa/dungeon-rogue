// レビューの要望(「アプリ内に用語集があると嬉しい」): 「遊び方」に用語集のタブを足した。
// - 用語集のタブが一番最後にあり、番号付きのタブ(①〜⑥)の番号はずれない
//   (ボスラッシュの案内「遊び方の⑥」が今までどおり指す)。
// - 戦闘・冒険・成長の3つの見出しの下に、ゲーム内の言葉が並ぶ。説明が空のものは無い。
// - レア度の段階はゲームの定義(RARITIES)から出す。
// - 開いて切り替えるだけで、セーブ(meta)は変わらない(表示だけの変更)。
// - 閉じて開き直しても(再起動しても)ふつうに開ける。
const { makeDriver, SAVE_KEY } = require('./drive');

const META = { slots: 2, checkpoint: 3, clears: 1, discovered: {}, skills: {}, everHadWeapon: true };
const EXPECT_TERMS = ['CT', '弱点・耐性', '毒', '攻↓・防↓', '封じ', '変異', '章と層', 'エンチャント',
  '継承・継承枠', '転生', '金枝の精', '宝樹の雫', '精の結晶', 'スキルツリー', '苔の心臓', '宝樹の祠'];

async function openGlossary(d) {
  await d.click(d.findButtonContaining('遊び方'));
  await d.flush();
  const tab = d.findButtonContaining('用語集');
  if (!tab) return null;
  await d.click(tab);
  await d.flush();
  return tab;
}

async function main() {
  let ok = true;
  const check = (label, cond) => { console.log(`[${cond ? 'ok' : 'NG'}] ${label}`); if (!cond) ok = false; };

  const d = makeDriver();
  d.seed(SAVE_KEY, META);
  await d.mount();
  const before = d.env.store[SAVE_KEY];

  const tab = await openGlossary(d);
  check('用語集のタブがある', !!tab);
  if (!tab) { console.log('FAIL'); process.exit(1); }

  // タブの並び: 用語集は最後。ボスラッシュは ⑥ のまま。
  const row = tab.parentElement;
  const labels = Array.from(row.querySelectorAll('button')).map((b) => b.textContent.trim());
  console.log('  タブ:', labels.join(' / '));
  check('用語集は最後のタブ', labels[labels.length - 1] === '用語集');
  check('ボスラッシュは ⑥ のまま', labels.includes('⑥ ボスラッシュ'));
  check('用語集が選ばれている', tab.className.includes('primary'));

  // 見出しと言葉
  const sheet = tab.closest('.kw-sheet');
  const groups = Array.from(sheet.querySelectorAll('[data-glossary-group]')).map((el) => el.getAttribute('data-glossary-group'));
  check('見出しは 戦闘・冒険・成長', groups.join(',') === '戦闘,冒険,成長');
  const termEls = Array.from(sheet.querySelectorAll('[data-glossary-term]'));
  const terms = termEls.map((el) => el.getAttribute('data-glossary-term'));
  for (const t of EXPECT_TERMS) check(`言葉「${t}」がある`, terms.includes(t));
  check('言葉が重複していない', new Set(terms).size === terms.length);
  const emptyDesc = termEls.filter((el) => {
    const children = el.children;
    return children.length < 2 || children[1].textContent.trim().length < 6;
  });
  check('説明が空の言葉が無い', emptyDesc.length === 0);

  // レア度はゲームの定義から出す(コモン〜の段階)
  const rarityEl = termEls.find((el) => el.getAttribute('data-glossary-term') === 'レア度');
  check('レア度の段階がゲームの定義から出ている', !!rarityEl && /コモン・良質・レア・エピック/.test(rarityEl.textContent));

  // 弱点・耐性の倍率は「① 戦闘」タブの説明と同じ
  const weakEl = termEls.find((el) => el.getAttribute('data-glossary-term') === '弱点・耐性');
  check('弱点・耐性の倍率が 1.6倍・0.5倍', !!weakEl && weakEl.textContent.includes('1.6倍') && weakEl.textContent.includes('0.5倍'));

  // ほかのタブへ切り替えて戻っても出る
  await d.click(d.findButtonContaining('① 戦闘'));
  await d.flush();
  check('① 戦闘に切り替えると用語集は消える', sheet.querySelectorAll('[data-glossary-term]').length === 0);
  await d.click(d.findButtonContaining('用語集'));
  await d.flush();
  check('用語集に戻ると、また出る', d.container.querySelectorAll('[data-glossary-term]').length === termEls.length);

  // 表示だけ: セーブは変わらない
  check('セーブ(meta)は変わらない', d.env.store[SAVE_KEY] === before);

  // ボスを1度も倒していない人: ⑥ は無く、用語集はある
  const d2 = makeDriver();
  d2.seed(SAVE_KEY, { ...META, clears: 0 });
  await d2.mount();
  const tab2 = await openGlossary(d2);
  const labels2 = tab2 ? Array.from(tab2.parentElement.querySelectorAll('button')).map((b) => b.textContent.trim()) : [];
  check('ボスラッシュが無い人にも用語集がある(最後)', !!tab2 && labels2[labels2.length - 1] === '用語集' && !labels2.some((l) => l.includes('⑥')));

  // 再起動しても同じセーブで開ける
  const d3 = makeDriver();
  d3.seed(SAVE_KEY, JSON.parse(before));
  await d3.mount();
  const tab3 = await openGlossary(d3);
  check('再起動のあとも用語集が開ける', !!tab3 && d3.container.querySelectorAll('[data-glossary-term]').length === termEls.length);

  console.log(ok ? 'PASS' : 'FAIL: 用語集のタブが期待どおりでない');
  process.exit(ok ? 0 : 1);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
