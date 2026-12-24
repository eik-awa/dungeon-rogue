// レビューの要望(「タブレットなど大きい画面にも対応して欲しい…横には対応していなさそう」):
// iPad だけ横向き(と上下逆さ)でも遊べるようにした。iPhone は今までどおり縦だけ。
// - Debug・Release の両方で、iPad の向きに縦・上下逆さ・横(左右)が入っている
// - iPhone の向きは縦だけのまま
// - 全画面の指定(UIRequiresFullScreen)は残す(分割表示で幅が狭くならないように)
// 画面の並びは CSS(.kw-stage の最大幅と 100dvh)で横向きにも収まる。jsdom では見た目を測れないため、
// 横向きの大きさ(1133x744 ほか)での見た目は PR でブラウザの画面を撮って確かめた。
const fs = require('fs');
const path = require('path');

const pbx = fs.readFileSync(path.join(__dirname, '..', 'rogue-like-dungeon.xcodeproj', 'project.pbxproj'), 'utf8');
let ok = true;
const check = (label, cond) => { console.log(`[${cond ? 'ok' : 'NG'}] ${label}`); if (!cond) ok = false; };

const values = (key) => Array.from(pbx.matchAll(new RegExp(`${key} = ("?)([^;]*)\\1;`, 'g'))).map((m) => m[2].split(/\s+/).filter(Boolean));

const ipad = values('INFOPLIST_KEY_UISupportedInterfaceOrientations_iPad');
check('iPad の向きの指定が Debug・Release の2つある', ipad.length === 2);
for (const [i, v] of ipad.entries()) {
  for (const o of ['UIInterfaceOrientationPortrait', 'UIInterfaceOrientationPortraitUpsideDown',
    'UIInterfaceOrientationLandscapeLeft', 'UIInterfaceOrientationLandscapeRight']) {
    check(`iPad(${i}) に ${o}`, v.includes(o));
  }
}

const iphone = values('INFOPLIST_KEY_UISupportedInterfaceOrientations_iPhone');
check('iPhone の向きの指定が2つある', iphone.length === 2);
check('iPhone は縦だけのまま', iphone.every((v) => v.length === 1 && v[0] === 'UIInterfaceOrientationPortrait'));

const full = values('INFOPLIST_KEY_UIRequiresFullScreen');
check('全画面の指定は残す', full.length === 2 && full.every((v) => v[0] === 'YES'));

// Info.plist に向きの指定を書くと pbxproj の指定と食い違うので、書いていないこと
const plist = fs.readFileSync(path.join(__dirname, '..', 'rogue-like-dungeon', 'Info.plist'), 'utf8');
check('Info.plist に向きの指定が無い(pbxproj だけで決める)', !/UISupportedInterfaceOrientations/.test(plist));

// 画面の土台が横向きでも縦にはみ出さない作りのままであること(高さは画面の高さ、幅は最大 1020px)
const jsx = fs.readFileSync(path.join(__dirname, '..', 'rogue-like-dungeon', 'kiriwatari-no-mori.jsx'), 'utf8');
check('.kw-root の高さは画面の高さ(100dvh)', /\.kw-root \{[^}]*height: 100dvh;/.test(jsx));
check('.kw-stage の最大幅は 1020px', /\.kw-stage \{[^}]*max-width: 1020px;/.test(jsx));
check('背景の粒子は画面の大きさが変わると描き直す(回転に追従)', /window\.addEventListener\("resize", fit\)/.test(jsx));

console.log(ok ? 'PASS' : 'FAIL: iPad の向きの設定が期待どおりでない');
process.exit(ok ? 0 : 1);
