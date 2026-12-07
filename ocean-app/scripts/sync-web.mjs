// 웹 게임(저장소 맨 위)을 앱 www/ 로 옮긴다 — 빌드할 때마다 자동 (npm run build)
//  · 게임 코드·그림은 그대로 복사, 앱 전용 파일(app-web/)을 더함
//  · index.html 은 앱용으로: 글꼴·Firebase·국기를 앱 안에 내장(인터넷 없어도 열림), 로그인·결제 스크립트 추가
import fs from 'node:fs';
import path from 'node:path';
const here = path.dirname(new URL(import.meta.url).pathname), APP = path.join(here, '..'), ROOT = path.join(APP, '..'), WWW = path.join(APP, 'www');
const keepVendor = fs.existsSync(path.join(WWW, 'vendor')) ? fs.mkdtempSync(path.join(APP, '.v-')) : null;
if (keepVendor) fs.renameSync(path.join(WWW, 'vendor'), path.join(keepVendor, 'vendor'));
fs.rmSync(WWW, { recursive: true, force: true }); fs.mkdirSync(WWW);
if (keepVendor) { fs.renameSync(path.join(keepVendor, 'vendor'), path.join(WWW, 'vendor')); fs.rmSync(keepVendor, { recursive: true }); }
for (const f of ['game.js', 'war.js', 'leaderboard.js', 'i18n.js', 'audio.js', 'auth.js', 'firebase-config.js']) fs.copyFileSync(path.join(ROOT, f), path.join(WWW, f));
fs.cpSync(path.join(ROOT, 'assets'), path.join(WWW, 'assets'), { recursive: true });
for (const f of fs.readdirSync(path.join(APP, 'app-web'))) fs.copyFileSync(path.join(APP, 'app-web', f), path.join(WWW, f));

let h = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const rep = (a, b) => { if (!h.includes(a)) throw new Error('index.html 에서 못 찾음: ' + a.slice(0, 80)); h = h.replace(a, b); };
rep('<link rel="preconnect" href="https://fonts.googleapis.com">\n<link href="https://fonts.googleapis.com/css2?family=Orbitron:wght@600;800&display=swap" rel="stylesheet">', '<link href="vendor/fonts/orbitron.css" rel="stylesheet">');
rep('<script src="https://cdn.jsdelivr.net/npm/firebase@10.12.2/firebase-app-compat.js"></script>\n<script src="https://cdn.jsdelivr.net/npm/firebase@10.12.2/firebase-firestore-compat.js"></script>',
  '<!-- 앱 내장 라이브러리 (npm run build 가 vendor/ 에 채움) -->\n<script src="vendor/firebase-app-compat.js"></script>\n<script src="vendor/firebase-auth-compat.js"></script>\n<script src="vendor/firebase-firestore-compat.js"></script>\n<script src="vendor/native.js"></script>');
h = h.replace(/(src="[\w.\-]+\.js)\?v=\w+"/g, '$1"');
rep('<script src="firebase-config.js"></script>', '<script>window.FLAG_BASE = "vendor/flags/";</script>\n<script src="firebase-config.js"></script>\n<script src="app-config.js"></script>');
rep('<script src="war.js"></script>', '<script src="war.js"></script>\n<script src="auth.js"></script>\n<script src="pass.js"></script>');
h = h.replace(/<meta property="og:[^>]*>\n?|<meta name="twitter:[^>]*>\n?/g, '');
if (/jsdelivr|googleapis|\?v=/.test(h)) throw new Error('index.html 에 인터넷 주소가 남아 있음');
fs.writeFileSync(path.join(WWW, 'index.html'), h);
console.log('www 준비 끝 (' + fs.readdirSync(WWW).length + '개)');
