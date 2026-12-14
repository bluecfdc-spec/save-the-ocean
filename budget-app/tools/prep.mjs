// 앱 껍데기 만들기: node tools/prep.mjs ios|android
// 네이티브 폴더(ios/, android/)는 저장소에 두지 않고 매번 새로 만든다.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
const plat = process.argv[2];
if (plat !== 'ios') { console.error('ios 만 지원'); process.exit(1); }
const sh = c => execSync(c, { stdio: 'inherit' });
const BUNDLE = process.env.BUNDLE_ID || 'com.divinegenesis.creambudget';

// 번들 ID 는 환경값으로 바꿀 수 있게
const cfgPath = 'capacitor.config.json';
const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
cfg.appId = BUNDLE;
fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));

fs.rmSync(plat, { recursive: true, force: true });
sh(`npx cap add ${plat}`);
sh(`npx capacitor-assets generate --${plat} --iconBackgroundColor '#f3f4f7' --splashBackgroundColor '#f3f4f7'`);

if (plat === 'ios') {
  // 세로 고정 · 암호화 신고 생략 (상태바는 보이게)
  const p = 'ios/App/App/Info.plist';
  let s = fs.readFileSync(p, 'utf8');
  const arr = k => new RegExp(`<key>${k}</key>\\s*<array>[\\s\\S]*?</array>`);
  const portrait = k => `<key>${k}</key>\n\t<array>\n\t\t<string>UIInterfaceOrientationPortrait</string>\n\t</array>`;
  for (const k of ['UISupportedInterfaceOrientations', 'UISupportedInterfaceOrientations~ipad'])
    s = arr(k).test(s) ? s.replace(arr(k), portrait(k)) : s;
  const add = x => { s = s.replace(/<\/dict>\s*<\/plist>\s*$/, x + '\n</dict>\n</plist>\n'); };
  if (!s.includes('UIRequiresFullScreen')) add('\t<key>UIRequiresFullScreen</key>\n\t<true/>');
  if (!s.includes('CFBundleDevelopmentRegion</key>\n\t<string>ko')) s = s.replace(/(<key>CFBundleDevelopmentRegion<\/key>\s*<string>)[^<]*/, '$1ko');
  if (!s.includes('AppIdentifierPrefix')) add('\t<key>AppIdentifierPrefix</key>\n\t<string>$(AppIdentifierPrefix)</string>');
  // 홈 화면에 보이는 이름 — '크림이네 가계부'는 길어서 잘리므로 짧게 (앱스토어 등록 이름과는 별개)
  const HOME_NAME = '크림 가계부';
  if (/<key>CFBundleDisplayName<\/key>/.test(s)) s = s.replace(/(<key>CFBundleDisplayName<\/key>\s*<string>)[^<]*/, '$1' + HOME_NAME);
  else add('\t<key>CFBundleDisplayName</key>\n\t<string>' + HOME_NAME + '</string>');
  if (!s.includes('ITSAppUsesNonExemptEncryption')) add('\t<key>ITSAppUsesNonExemptEncryption</key>\n\t<false/>');
  fs.writeFileSync(p, s);
} else {
  const p = 'android/app/src/main/AndroidManifest.xml';
  let s = fs.readFileSync(p, 'utf8');
  if (!s.includes('screenOrientation')) s = s.replace('<activity', '<activity\n            android:screenOrientation="portrait"');
  fs.writeFileSync(p, s);
}
// 앱 안 플러그인 + 위젯 타깃 넣기 (tools/native.rb)
sh(`BUNDLE_ID=${BUNDLE} ruby tools/native.rb`);
sh(`npx cap sync ${plat}`);
console.log('준비 끝:', plat, BUNDLE);
