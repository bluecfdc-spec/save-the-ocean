// 탱크럼블 웹 게임(저장소 tank/)을 앱 www/ 로 옮긴다 — 빌드할 때마다 자동 (npm run build)
//  · 게임 코드·그림·소리는 그대로 복사, 앱 전용 파일(app-web/)과 로그인(../auth.js)을 더함
//  · index.html 은 앱용으로: 글꼴·Firebase·국기를 앱 안에 내장(인터넷 없어도 열림), 로그인·결제 스크립트 추가
import fs from 'node:fs';
import path from 'node:path';
const here = path.dirname(new URL(import.meta.url).pathname), APP = path.join(here, '..'), ROOT = path.join(APP, '..'), TANK = path.join(ROOT, 'tank'), WWW = path.join(APP, 'www');
const keepVendor = fs.existsSync(path.join(WWW, 'vendor')) ? fs.mkdtempSync(path.join(APP, '.v-')) : null;
if (keepVendor) fs.renameSync(path.join(WWW, 'vendor'), path.join(keepVendor, 'vendor'));
fs.rmSync(WWW, { recursive: true, force: true }); fs.mkdirSync(WWW);
if (keepVendor) { fs.renameSync(path.join(keepVendor, 'vendor'), path.join(WWW, 'vendor')); fs.rmSync(keepVendor, { recursive: true }); }
for (const f of ['next.js', 'sfx.js', 'tlb.js', 'tui.js', 'warmap.js', 'pass-ui.js']) fs.copyFileSync(path.join(TANK, f), path.join(WWW, f));
fs.copyFileSync(path.join(ROOT, 'auth.js'), path.join(WWW, 'auth.js'));
fs.copyFileSync(path.join(ROOT, 'common', 'firebase-config.js'), path.join(WWW, 'firebase-config.js'));
for (const d of ['v2', 'music', 'sfx']) fs.cpSync(path.join(TANK, 'assets', d), path.join(WWW, 'assets', d), { recursive: true });
for (const f of fs.readdirSync(path.join(APP, 'app-web'))) fs.copyFileSync(path.join(APP, 'app-web', f), path.join(WWW, f));

let h = fs.readFileSync(path.join(TANK, 'index.html'), 'utf8');
const rep = (a, b) => { if (!(a instanceof RegExp ? a.test(h) : h.includes(a))) throw new Error('tank/index.html 에서 못 찾음: ' + String(a).slice(0, 80)); h = h.replace(a, b); };
// 시험판용 '새 버전이면 다시 열기' 는 앱에서 필요 없음
rep(/<script>\/\* 시험판도 새 버전이[\s\S]*?<\/script>\n/, '');
rep(/<script src="https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/firebase-app-compat\.js"><\/script>\n<script src="https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/firebase-auth-compat\.js"><\/script>\n<script src="https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/firebase-firestore-compat\.js"><\/script>\n<script src="\.\.\/common\/firebase-config\.js(\?v=\w+)?"><\/script>/,
  '<!-- 앱 내장 라이브러리 (npm run build 가 vendor/ 에 채움) -->\n<script src="vendor/firebase-app-compat.js"></script>\n<script src="vendor/firebase-auth-compat.js"></script>\n<script src="vendor/firebase-firestore-compat.js"></script>\n<script src="vendor/native.js"></script>\n<script>window.FLAG_BASE = "vendor/flags/";</script>\n<script src="firebase-config.js"></script>\n<script src="app-config.js"></script>');
rep(/<link href="https:\/\/fonts\.googleapis\.com\/css2[^"]*" rel="stylesheet">/, '<link href="vendor/fonts/fonts.css" rel="stylesheet">');
rep(/<script src="tlb\.js(\?v=\w+)?"><\/script>/, '<script src="auth.js"></script>\n<script src="pass.js"></script>\n<script src="tlb.js"></script>');
h = h.replace(/(src="[\w.\-]+\.js)\?v=\w+"/g, '$1"');
h = h.replace(/<meta property="og:[^>]*>\n?|<meta name="twitter:[^>]*>\n?/g, '');
if (/gstatic|googleapis|jsdelivr|\.\.\//.test(h)) throw new Error('index.html 에 인터넷 주소가 남아 있음');
fs.writeFileSync(path.join(WWW, 'index.html'), h);
console.log('www 준비 끝 (' + fs.readdirSync(WWW).length + '개)');
