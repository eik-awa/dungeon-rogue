// 章ごとの「壁の高さ」を比べるシミュレーター(npm test の対象外)。
// 使い方: node sim_wall.js [ラン数=600]
// その章の入口(装備はその章相当)から始めて、章を50%で突破するのに要る強さ k を章ごとに求める。
// k が前の章から大きく跳ねる章が壁。あわせて、どこで倒れたか(ボスか道中か)を出す。
// SIM_CASE で直し方の案を試す(下の CASES)。
const S = require('./sim_mutation');
const { G, playRun, profileOf, MUT_ON, BALANCE, MUTATION } = S;

const CASES = {
  now: () => {},
  // 案A: 変異を出にくく始める(4章 15%、1章ごとに +6%、上限は今と同じ 50%)
  mutSoft: () => { MUT_ON.chance = 0.15; MUT_ON.chanceStep = 0.06; MUTATION.chanceStep = 0.06; },
  // 案B: 変異を5章からにする
  mutFrom5: () => { MUTATION.fromStage = 4; },
  // 案C: ボスの章ごとのHPの伸びを抑える
  bossHp: () => { BALANCE.bossHpMultStep = 0.5; },
  // 案D: 章ごとの通常敵の強化を少し抑える
  stageMult: () => { BALANCE.enemyStageMult = 0.12; },
};

function rateAt(k, c, n, die) {
  let ok = 0;
  for (let i = 0; i < n; i++) {
    const res = playRun(profileOf(k), c, true, c);
    if (res.reached > (c + 1) * 10) ok++;
    else if (die) { const boss = res.reached === (c + 1) * 10; die[boss ? 'boss' : 'road']++; die.floors[res.reached - c * 10] = (die.floors[res.reached - c * 10] || 0) + 1; }
  }
  return ok / n;
}
function k50(c, n) {
  let lo = -1, hi = 1;
  for (let it = 0; it < 11; it++) { const mid = (lo + hi) / 2; if (rateAt(mid, c, n) < 0.5) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

function main() {
  const N = +(process.argv[2] || 600);
  const name = process.env.SIM_CASE || 'now';
  CASES[name]();
  const chapters = (process.env.SIM_CHAPTERS || '1,2,3,4,5,6').split(',').map(Number);
  console.log(`案: ${name} / 各点 ${N} ラン`);
  console.log('章 | 50%突破に要る強さ k | 前の章との差 | k=0.5 での突破率 | 倒れた場所(ボス / 道中)');
  let prev = null;
  for (const c of chapters) {
    const k = k50(c, N);
    const die = { boss: 0, road: 0, floors: {} };
    const r = rateAt(0.5, c, N * 2, die);
    const tot = die.boss + die.road || 1;
    console.log(`${c + 1}章 | ${k.toFixed(3)} | ${prev == null ? '-' : (k - prev >= 0 ? '+' : '') + (k - prev).toFixed(3)} | ${(r * 100).toFixed(1)}% | ボス ${(die.boss / tot * 100).toFixed(0)}% / 道中 ${(die.road / tot * 100).toFixed(0)}%`);
    prev = k;
  }
}
main();
