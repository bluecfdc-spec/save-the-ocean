// 스페이스럼블 웹 게임(저장소 sky/)을 앱 www/ 로 옮긴다 — 빌드할 때마다 자동 (npm run build)
//  · 게임 코드·그림·소리는 그대로 복사, 앱 전용 파일(app-web/)과 로그인(../auth.js)을 더함
//  · index.html 은 앱용으로: 글꼴·Firebase·국기를 앱 안에 내장(인터넷 없어도 열림), 로그인·결제 스크립트 추가
//  · tank-app/scripts/sync-web.mjs 와 같은 방식 (2026-12-12)
import fs from 'node:fs';
import path from 'node:path';
const here = path.dirname(new URL(import.meta.url).pathname), APP = path.join(here, '..'), ROOT = path.join(APP, '..'), SKY = path.join(ROOT, 'sky'), WWW = path.join(APP, 'www');
const keepVendor = fs.existsSync(path.join(WWW, 'vendor')) ? fs.mkdtempSync(path.join(APP, '.v-')) : null;
if (keepVendor) fs.renameSync(path.join(WWW, 'vendor'), path.join(keepVendor, 'vendor'));
fs.rmSync(WWW, { recursive: true, force: true }); fs.mkdirSync(WWW);
if (keepVendor) { fs.renameSync(path.join(keepVendor, 'vendor'), path.join(WWW, 'vendor')); fs.rmSync(keepVendor, { recursive: true }); }
for (const f of ['slb.js', 'sui.js', 'warmap.js', 'pass-ui.js', 'favicon.png', 'icon-180.png', 'version.txt']) fs.copyFileSync(path.join(SKY, f), path.join(WWW, f));
fs.copyFileSync(path.join(ROOT, 'auth.js'), path.join(WWW, 'auth.js'));
fs.copyFileSync(path.join(ROOT, 'common', 'firebase-config.js'), path.join(WWW, 'firebase-config.js'));
fs.cpSync(path.join(SKY, 'assets'), path.join(WWW, 'assets'), { recursive: true });
for (const f of fs.readdirSync(path.join(APP, 'app-web'))) fs.copyFileSync(path.join(APP, 'app-web', f), path.join(WWW, f));

let h = fs.readFileSync(path.join(SKY, 'index.html'), 'utf8');
const rep = (a, b) => { if (!(a instanceof RegExp ? a.test(h) : h.includes(a))) throw new Error('sky/index.html 에서 못 찾음: ' + String(a).slice(0, 80)); h = h.replace(a, b); };
rep(/<script src="https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/firebase-app-compat\.js"><\/script>\n<script src="https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/firebase-firestore-compat\.js"><\/script>\n<script src="https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/firebase-database-compat\.js"><\/script>\n<script src="\.\.\/common\/firebase-config\.js(\?v=\w+)?"><\/script>/,
  '<!-- 앱 내장 라이브러리 (npm run build 가 vendor/ 에 채움) -->\n<script src="vendor/firebase-app-compat.js"></script>\n<script src="vendor/firebase-auth-compat.js"></script>\n<script src="vendor/firebase-firestore-compat.js"></script>\n<script src="vendor/firebase-database-compat.js"></script>\n<script src="vendor/native.js"></script>\n<script>window.FLAG_BASE = "vendor/flags/";</script>\n<script src="firebase-config.js"></script>\n<script src="app-config.js"></script>');
rep(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\/css2[^"]*">/, '<link href="vendor/fonts/fonts.css" rel="stylesheet">');
rep(/<script src="slb\.js(\?v=\w+)?"><\/script>/, '<script src="auth.js"></script>\n<script src="pass.js"></script>\n<script src="slb.js"></script>');
h = h.replace(/((?:src|href)="[\w.\-\/]+\.(?:js|png|jpg))\?v=\w+"/g, '$1"');
h = h.replace(/<meta property="og:[^>]*>\n?|<meta name="twitter:[^>]*>\n?/g, '');
if (/gstatic|googleapis|jsdelivr|\.\.\//.test(h)) throw new Error('index.html 에 인터넷 주소가 남아 있음');
fs.writeFileSync(path.join(WWW, 'index.html'), h);
console.log('www 준비 끝 (' + fs.readdirSync(WWW).length + '개)');
