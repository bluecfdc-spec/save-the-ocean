// ─────────────────────────────────────────────────────────────
//  스페이스럼블 시즌 이용권 (₩2,900 · 그 시즌 끝까지 기록 등록 무제한) — 오션럼블 pass.js 와 같고 상품·함수 이름만 다름
//  · 결제: RevenueCat(스토어 영수증 처리) — 앱 사용자 ID = Firebase 로그인 uid
//  · 확인: 결제 뒤 서버 함수 spaceClaimPass 가 RevenueCat 에서 영수증을 확인하고 sp_passes/{uid}_s{시즌} 을 만든다
//          (이 문서가 있어야 서버 규칙이 4번째 기록부터 받아 준다 — 앱에서 조작해도 소용없음)
//  · 웹에서는 window.Native 가 없어 available() = false
// ─────────────────────────────────────────────────────────────
(function () {
  const CFG = window.APP_CONFIG || {};
  const N = () => window.Native || null;
  const native = () => { const n = N(); return !!(n && n.Capacitor && n.Capacitor.isNativePlatform() && n.Purchases); };
  const platform = () => { const n = N(); return n && n.Capacitor ? n.Capacitor.getPlatform() : 'web'; };
  let configured = false, product = null, priceStr = null, loggedUid = '';
  const P = {};
  P.available = () => native() && !!(platform() === 'ios' ? CFG.rcAppleKey : CFG.rcGoogleKey);
  P.price = function () {
    if (priceStr) return priceStr;
    const fb = CFG.fallbackPrice || {}; return (window.I18N && fb[I18N.lang]) || fb.ko || '₩2,900';
  };

  async function setup() {
    if (!P.available()) return false;
    const n = N();
    if (!configured) {
      await n.Purchases.configure({ apiKey: platform() === 'ios' ? CFG.rcAppleKey : CFG.rcGoogleKey });
      configured = true;
    }
    const u = window.AUTH && AUTH.user();
    if (u && loggedUid !== u.uid) { await n.Purchases.logIn({ appUserID: u.uid }); loggedUid = u.uid; }
    if (!product) {
      const r = await n.Purchases.getProducts({ productIdentifiers: [CFG.productId], type: 'NON_SUBSCRIPTION' });
      product = r && r.products && r.products[0] || null;
      if (product) priceStr = product.priceString || null;
    }
    return true;
  }

  // 결제 확인 서버 호출 (Firebase Functions 의 onCall 형식)
  async function call(name, data) {
    const u = window.AUTH && AUTH.user(); if (!u) throw Object.assign(new Error('login'), { code: 'login' });
    const token = await u.getIdToken();
    const res = await fetch(CFG.functionsBase + '/' + name, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify({ data: data || {} }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.error) throw Object.assign(new Error((j.error && j.error.message) || ('http ' + res.status)), { code: 'verify' });
    return j.result || {};
  }
  // 스페이스럼블은 서버 함수 이름이 다르다 (auth.js 는 PASS.call('deleteMe') 를 부름)
  P.call = (name, data) => call(name === 'deleteMe' ? (CFG.fnDelete || 'spaceDeleteMe') : name, data);
  // 서버에 이용권 확인 요청 → 이번 시즌 이용권이 있으면 LB 에 반영
  async function claim() {
    for (let i = 0; i < 3; i++) {   // 스토어 → RevenueCat 반영이 몇 초 늦을 수 있어 세 번까지
      try { const r = await call(CFG.fnClaim || 'spaceClaimPass'); if (r.pass) { LB.setPass(r.season); return true; } }
      catch (e) { if (e.code === 'login') throw e; }
      await new Promise(res => setTimeout(res, 2500));
    }
    await LB.loadAccount();
    return LB.hasPass();
  }

  P.buy = async function () {
    if (!P.available()) return { ok: false, reason: 'web' };
    if (!(window.AUTH && AUTH.user())) return { ok: false, reason: 'login' };
    try {
      await setup();
      if (!product) return { ok: false, reason: 'no-product' };
      await N().Purchases.purchaseStoreProduct({ product });
    } catch (e) {
      if (e && (e.userCancelled || e.code === '1' || /cancel/i.test(String(e.message || e)))) return { ok: false, reason: 'cancelled' };
      console.warn('purchase failed', e); return { ok: false, reason: 'error' };
    }
    try { return (await claim()) ? { ok: true } : { ok: false, reason: 'verify' }; }
    catch (e) { return { ok: false, reason: e.code === 'login' ? 'login' : 'verify' }; }
  };
  P.restore = async function () {
    if (!P.available()) return { ok: false, reason: 'web' };
    try { await setup(); await N().Purchases.restorePurchases(); const found = await claim(); return { ok: true, found }; }
    catch (e) { console.warn('restore failed', e); return { ok: false, reason: 'error' }; }
  };
  // 앱을 켜고 로그인이 확인되면 가격을 미리 읽어 둔다
  if (native() && window.AUTH) AUTH.ready.then(() => setup().catch(() => {}));
  window.PASS = P;
})();
