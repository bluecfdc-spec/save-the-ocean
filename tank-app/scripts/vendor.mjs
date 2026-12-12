// node_modules 에서 앱에 내장할 파일을 www/vendor 로 복사 (Firebase compat SDK, 글꼴 3종, 국기)
import { mkdirSync, copyFileSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { transformSync } from 'esbuild';
import { join } from 'node:path';
const out = 'www/vendor', fonts = join(out, 'fonts');
mkdirSync(fonts, { recursive: true });
// Firebase 는 최신 문법을 써서 오래된 WebView 에서 못 읽음 → es2017 로 낮춰서 내장
for (const f of ['firebase-app-compat.js', 'firebase-auth-compat.js', 'firebase-firestore-compat.js'])
  writeFileSync(join(out, f), transformSync(readFileSync(join('node_modules/firebase', f), 'utf8'), { target: 'es2017', minify: true, legalComments: 'none' }).code);
// 글꼴: Black Han Sans · Do Hyeon (한글, 여러 조각) + Orbitron 800 — 웹의 구글 글꼴과 같은 것
const css = [];
for (const [pkg, file, dir] of [['black-han-sans', 'index.css', 'bhs'], ['do-hyeon', 'index.css', 'dh'], ['orbitron', '800.css', 'orb']]) {
  const base = join('node_modules/@fontsource', pkg); mkdirSync(join(fonts, dir), { recursive: true });
  const c = readFileSync(join(base, file), 'utf8');
  for (const m of c.matchAll(/url\(\.\/files\/([^)]+\.woff2)\)/g)) copyFileSync(join(base, 'files', m[1]), join(fonts, dir, m[1]));
  css.push(c.replace(/url\(\.\/files\/([^)]+\.woff2)\) format\('woff2'\),\s*url\([^)]+\.woff\) format\('woff'\)/g, `url(${dir}/$1) format('woff2')`).replace(/url\(\.\/files\//g, `url(${dir}/`));
}
writeFileSync(join(fonts, 'fonts.css'), css.join('\n'));
// 국기 그림 (내 정보·순위판) — tlb.js 의 LB.FLAGS 를 그대로 읽어 온다
const flags = join(out, 'flags'); mkdirSync(flags, { recursive: true });
const m = readFileSync('www/tlb.js', 'utf8').match(/LB\.FLAGS = \[([^\]]+)\]/);
for (const c of m[1].match(/[A-Z]{2}/g).map(s => s.toLowerCase()))
  copyFileSync(join('node_modules/flag-icons/flags/4x3', c + '.svg'), join(flags, c + '.svg'));
console.log('vendor ok');
