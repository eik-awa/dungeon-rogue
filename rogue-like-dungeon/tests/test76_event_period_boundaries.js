// 宝樹の祠はいつでも開いている。朝(5〜11時)・昼(11〜17時)・夜(17〜翌5時)の時間帯ごとに1回ずつ挑戦できる(JST)。
// 0〜5時は前の日の夜として数える。旧版の記録(日付だけ)は、どの時間帯とも一致しない。
// 名前の付いた期間の外では、起動時の告知は出さない。
const { makeDriver, skipIfEventDisabled } = require('./drive');
skipIfEventDisabled();
const SAVE_KEY = 'kiriwatari-forest-save';
const at = (jst) => new Date(jst + '+09:00').getTime();

async function view(now, meta = {}, capture = false) {
  const orig = Date.now;
  Date.now = () => now;
  try {
    const d = makeDriver();
    d.seed(SAVE_KEY, { slots: 1, checkpoint: 1, discovered: {}, everHadWeapon: true, ...meta });
    await d.mount(); await d.flush();
    const banner = d.text().includes('期間限定イベント開催中');
    const close = d.findButtonContaining('閉じる'); if (close) { await d.click(close); await d.flush(); }
    const entryBtn = d.findButtonContaining('宝 樹 の 祠');
    const entryText = entryBtn ? entryBtn.textContent : '';
    if (!entryBtn) return { entry: false, banner };
    await d.click(entryBtn); await d.flush();
    const text = d.text();
    const challenge = !!d.findButtonContaining('挑 戦 す る');
    let saved = null;
    if (capture && challenge) {
      await d.click('挑 戦 す る'); await d.flush();
      for (let i = 0; i < 3; i++) { const b = d.findButtonContaining('近 づ く') || d.findButtonContaining('捕 ま え る'); if (b) { await d.click(b); await d.flush(); } }
      saved = d.readJSON(SAVE_KEY);
    }
    return { entry: true, banner, entryText, text, challenge, saved };
  } finally { Date.now = orig; }
}

async function main() {
  let ok = true;
  const check = (label, cond, extra) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${label}`, cond ? '' : (extra ?? '')); if (!cond) ok = false; };

  const noon = await view(at('2026-11-30T12:00:00'), {}, true);
  check('an ordinary day: the shrine is open', noon.entry && noon.challenge);
  check('an ordinary day: the title button says it can be challenged now, until 17:00', noon.entryText.includes('いま挑戦できます（昼 〜17:00）'), noon.entryText);
  check('an ordinary day: no launch banner', !noon.banner);
  check('an ordinary day: the timetable shows each slot and its state', noon.text.includes('1日3回 挑戦できる') && noon.text.includes('朝5:00〜11:00終了') && noon.text.includes('昼11:00〜17:00いま挑戦できます') && noon.text.includes('夜17:00〜翌5:0017:00から'), noon.text.slice(0, 300));
  check('capture: the slot is recorded', noon.saved && noon.saved.eventDay === '2026-11-30#noon', noon.saved && noon.saved.eventDay);

  const again = await view(at('2026-11-30T16:59:00'), { eventDay: '2026-11-30#noon' });
  check('same slot: cannot challenge again', !again.challenge);
  check('same slot: tells when the next slot opens', again.text.includes('昼の分は受け取り済みです。次は夜の17:00から挑戦できます。') && again.text.includes('昼11:00〜17:00受け取り済み') && again.entryText.includes('次は夜の17:00から'), again.text.slice(0, 400));

  const night = await view(at('2026-11-30T17:00:00'), { eventDay: '2026-11-30#noon' });
  check('17:00: the night slot opens', night.challenge && night.text.includes('夜17:00〜翌5:00いま挑戦できます'));

  const lateNight = await view(at('2026-12-02T02:00:00'), { eventDay: '2026-12-01#night' });
  check('2:00 counts as the night before (already done)', !lateNight.challenge);
  const morning = await view(at('2026-12-02T05:00:00'), { eventDay: '2026-12-01#night' });
  check('5:00: the morning slot opens', morning.challenge && morning.text.includes('朝5:00〜11:00いま挑戦できます'));

  const legacy = await view(at('2026-11-30T13:00:00'), { eventDay: '2026-11-30' });
  check('old save (date only): can challenge after the update', legacy.challenge);

  console.log(ok ? 'PASS' : 'FAIL');
  process.exit(ok ? 0 : 1);
}
main().catch((e) => { console.error('TEST ERROR', e); process.exit(1); });
