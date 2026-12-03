// 結晶(宝樹の雫)の獲得量と、難易度の主な数値を守るテスト。
//
// 方針(2026-11-29 利用者):
//   - 精の結晶(宝樹の雫)の獲得量を増やす変更はしない。リワード広告とつながった収益の中核のため。
//   - 難易度の調整は今はしない。
// AI の自動実行で誤って変わらないよう、関係する値を tests/guard_snapshot.json に固定し、
// 変わったら落とす。
//
// 人が意図して変えたときだけ、次で固定値を更新する(差分は PR で必ず確認する):
//   UPDATE_GUARD=1 node test102_crystal_and_balance_guard.js
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'rogue-like-dungeon', 'kiriwatari-no-mori.jsx');
const SNAP = path.join(__dirname, 'guard_snapshot.json');
const src = fs.readFileSync(SRC, 'utf8');

// コメントと空白の違いでは落とさない(数値と構造だけを見る)。
const normalize = (s) => s
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/(^|[^:])\/\/.*$/gm, '$1')
  .replace(/\s+/g, ' ')
  .trim();

// `const NAME = { ... };` や `const NAME = [ ... ];` のように、行頭の閉じ括弧で終わる塊を取り出す。
function block(name) {
  const start = src.indexOf(`const ${name} = `);
  if (start < 0) throw new Error(`${name} が見つからない`);
  const open = src[src.indexOf('=', start) + 2];
  const close = open === '{' ? '\n};' : open === '[' ? '\n];' : ';';
  const end = src.indexOf(close, start);
  if (end < 0) throw new Error(`${name} の終わりが見つからない`);
  return normalize(src.slice(start, end + close.length));
}

function line(name) {
  const m = src.match(new RegExp(`^const ${name} = [^\\n]*$`, 'm'));
  if (!m) throw new Error(`${name} が見つからない`);
  return normalize(m[0]);
}

const current = {
  // ── 結晶(宝樹の雫)の入り方 ──
  // 雫が増える場所の一覧。場所が増えたり、増える量の式が変わったりしたら落ちる。
  dewGrantSites: (src.match(/dewBank: \([^)]*\) \+ [^,}\n]+/g) || []).map(normalize),
  REWARD_AD_DAILY_LIMIT: line('REWARD_AD_DAILY_LIMIT'),
  COMPENSATION_DEW_AMOUNT: line('COMPENSATION_DEW_AMOUNT'),
  RARE_CHANCE_BY_STAGE: line('RARE_CHANCE_BY_STAGE'),
  SHRINE_SLOTS: block('SHRINE_SLOTS'),
  RUSH: block('RUSH'), // 踏破の結晶表(rewardTiers)、広告の追加分(adCrystalPct)、ボスの強さ
  // ── 難易度 ──
  BALANCE: block('BALANCE'), // 敵とボスの強さ、宝箱の雫の確率(chestDewChance)
};

if (process.env.UPDATE_GUARD === '1') {
  fs.writeFileSync(SNAP, JSON.stringify(current, null, 2) + '\n');
  console.log('guard_snapshot.json を更新した。差分を PR で必ず確認すること。');
  process.exit(0);
}

const saved = JSON.parse(fs.readFileSync(SNAP, 'utf8'));
let failed = 0;
for (const key of Object.keys(current)) {
  const a = JSON.stringify(saved[key]);
  const b = JSON.stringify(current[key]);
  if (a === b) {
    console.log(`ok   ${key}`);
  } else {
    failed++;
    console.log(`FAIL ${key} が変わった`);
    console.log(`  固定値: ${a}`);
    console.log(`  現在値: ${b}`);
  }
}
if (failed) {
  console.log('\n結晶の獲得量か難易度に関わる値が変わっている。方針では変えない値。');
  console.log('人が意図して変えた場合だけ UPDATE_GUARD=1 で固定値を更新する。');
  process.exit(1);
}
console.log('結晶と難易度の値は固定値のまま');
