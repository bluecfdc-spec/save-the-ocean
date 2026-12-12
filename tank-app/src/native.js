// 네이티브 플러그인 묶음 — npm run build 때 esbuild 로 www/vendor/native.js 로 번들됨 (오션럼블 앱과 같음)
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';
import { Purchases } from '@revenuecat/purchases-capacitor';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';

window.Native = { Capacitor, App, StatusBar, SplashScreen, Purchases, FirebaseAuthentication };

if (Capacitor.isNativePlatform()) {
  StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
  if (Capacitor.getPlatform() === 'android') StatusBar.setBackgroundColor({ color: '#120d08' }).catch(() => {});
  window.addEventListener('load', () => setTimeout(() => SplashScreen.hide().catch(() => {}), 300));
  // 안드로이드 뒤로가기: 창(내 정보·순위)이 열려 있으면 닫기, 게임 중이면 무시, 시작 화면이면 앱 종료
  App.addListener('backButton', () => {
    const open = ['profile', 'rank'].map(id => document.getElementById(id)).find(el => el && !el.classList.contains('hidden'));
    if (open) { open.classList.add('hidden'); return; }
    const title = document.getElementById('title'), end = document.getElementById('end');
    const g = window.__next && window.__next.get && window.__next.get();
    if (g && !g.over && title && title.classList.contains('hidden')) return;   // 게임 중
    if (end && !end.classList.contains('hidden')) { end.classList.add('hidden'); if (title) title.classList.remove('hidden'); return; }
    App.exitApp();
  });
}
