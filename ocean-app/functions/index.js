// 오션럼블 서버 함수 (서울 리전) — 앱이 로그인 토큰을 붙여 부른다
//  · claimPass : RevenueCat 에서 이 계정의 '시즌 이용권' 결제를 확인 → passes/{uid}_s{시즌} 생성
//  · deleteMe  : 계정 삭제 (닉네임·프로필·시즌 기록 지움) + 무료 사용 횟수만 burned/{스토어계정} 에 남김
//  필요한 비밀값: RC_SECRET (RevenueCat 비밀 API 키 sk_...) → firebase functions:secrets:set RC_SECRET
//  시즌 계산은 leaderboard.js · firestore.rules 와 같다.
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
admin.initializeApp();
const db = admin.firestore();
const RC_SECRET = defineSecret('RC_SECRET');
const PRODUCT = 'ocean_season_pass';
const OPTS = { region: 'asia-northeast3', cors: true, maxInstances: 2 };   // 동시에 도는 서버 최대 2대 — 공격이 와도 비용이 크게 못 늘게 (12/20)

// 한국 시간 기준 시즌 번호. 2026년 12월 = 시즌 1, 그 뒤 3개월마다 +1
function seasonOf(ms) {
  const k = new Date(ms + 9 * 3600 * 1000), y = k.getUTCFullYear(), m = k.getUTCMonth() + 1;
  if (y === 2026 && m === 12) return 1;
  return (y - 2027) * 4 + Math.floor((m - 1) / 3) + 1;
}
function storeUser(req) {
  const a = req.auth, p = a && a.token && a.token.firebase && a.token.firebase.sign_in_provider;
  if (!a || !['apple.com', 'google.com'].includes(p)) throw new HttpsError('unauthenticated', 'Apple/Google 로그인이 필요해요');
  return a;
}

exports.claimPass = onCall({ ...OPTS, secrets: [RC_SECRET] }, async req => {
  const uid = storeUser(req).uid, now = seasonOf(Date.now());
  const res = await fetch('https://api.revenuecat.com/v1/subscribers/' + encodeURIComponent(uid), {
    headers: { authorization: 'Bearer ' + RC_SECRET.value(), 'content-type': 'application/json' }
  });
  if (!res.ok) throw new HttpsError('unavailable', 'RevenueCat ' + res.status);
  const sub = (await res.json()).subscriber || {};
  // 일회성(구글)·자동 갱신 안 되는 구독(애플) 결제는 non_subscriptions 에 쌓인다
  const list = (sub.non_subscriptions && sub.non_subscriptions[PRODUCT]) || [];
  const granted = [];
  for (const tx of list) {
    const at = Date.parse(tx.purchase_date); if (!at || tx.refunded_at) continue;
    const n = seasonOf(at); if (n < 1) continue;
    const txId = String(tx.store_transaction_id || tx.id);
    const txRef = db.collection('pass_tx').doc(txId.replace(/[\/.]/g, '_'));
    const ref = db.collection('passes').doc(uid + '_s' + n);
    await db.runTransaction(async t => {
      const old = await t.get(txRef);
      if (old.exists && old.data().uid !== uid) return;   // 한 영수증은 한 계정에만
      t.set(txRef, { uid, season: n, store: tx.store || '', at: admin.firestore.Timestamp.fromMillis(at) });
      t.set(ref, { season: n, txId, at: admin.firestore.Timestamp.fromMillis(at) }, { merge: true });
    });
    granted.push(n);
  }
  const pass = granted.includes(now) || (await db.collection('passes').doc(uid + '_s' + now).get()).exists;
  return { season: now, pass, granted };
});

exports.deleteMe = onCall(OPTS, async req => {
  const a = storeUser(req), uid = a.uid;
  const prov = a.token.firebase.sign_in_provider, sub = ((a.token.firebase.identities || {})[prov] || [])[0];
  const acct = await db.collection('accounts').doc(uid).get();
  const nowS = seasonOf(Date.now());   // 무료 3회는 시즌마다 (2026-12-15) — 이번 시즌에 쓴 횟수만 남긴다
  const used = acct.exists && (acct.data().fs | 0) === nowS ? (acct.data().freeUsed | 0) : 0;
  const batch = db.batch();
  if (sub) {   // 무료 사용 횟수만 남긴다 (스토어 계정 번호 기준) — 같은 계정으로 다시 가입해도 3회가 다시 생기지 않게
    const bRef = db.collection('burned').doc(String(sub));
    const b = await bRef.get();
    batch.set(bRef, { freeUsed: Math.min(3, Math.max(used, b.exists && (b.data().fs | 0) === nowS ? (b.data().freeUsed | 0) : 0)), fs: nowS });
  }
  const prof = await db.collection('profiles').doc(uid).get();
  if (prof.exists && prof.data().name) {
    const nRef = db.collection('names').doc(String(prof.data().name).toLowerCase());
    const n = await nRef.get(); if (n.exists && n.data().uid === uid) batch.delete(nRef);
  }
  batch.delete(db.collection('profiles').doc(uid));
  batch.delete(db.collection('accounts').doc(uid));
  // 시즌 개인 기록(닉네임이 보이는 문서)은 모든 시즌에서 지운다. 점령전 점수(이름 없음)는 세력 합계라 남긴다
  for (let n = 1; n <= seasonOf(Date.now()); n++) batch.delete(db.collection('oc_best_s' + n).doc(uid));
  await batch.commit();
  await admin.auth().deleteUser(uid);
  return { ok: true };
});

// ═════════════ 탱크럼블 (2026-12-12) — 위 두 함수와 같은 일, 탱크럼블 기록(tk_ 컬렉션)만 ═════════════
//  · tankClaimPass : RevenueCat 'tank_season_pass' 결제 확인 → tk_passes/{uid}_s{시즌}
//  · tankDeleteMe  : 탱크럼블 닉네임·프로필·시즌 기록 지움 + 무료 횟수만 tk_burned 에 남김 (오션럼블 기록이 없으면 로그인 계정도 지움)
const TANK_PRODUCT = 'tank_season_pass';
exports.tankClaimPass = onCall({ ...OPTS, secrets: [RC_SECRET] }, async req => {
  const uid = storeUser(req).uid, now = seasonOf(Date.now());
  const res = await fetch('https://api.revenuecat.com/v1/subscribers/' + encodeURIComponent(uid), {
    headers: { authorization: 'Bearer ' + RC_SECRET.value(), 'content-type': 'application/json' }
  });
  if (!res.ok) throw new HttpsError('unavailable', 'RevenueCat ' + res.status);
  const sub = (await res.json()).subscriber || {};
  const list = (sub.non_subscriptions && sub.non_subscriptions[TANK_PRODUCT]) || [];
  const granted = [];
  for (const tx of list) {
    const at = Date.parse(tx.purchase_date); if (!at || tx.refunded_at) continue;
    const n = seasonOf(at); if (n < 1) continue;
    const txId = String(tx.store_transaction_id || tx.id);
    const txRef = db.collection('tk_pass_tx').doc(txId.replace(/[\/.]/g, '_'));
    const ref = db.collection('tk_passes').doc(uid + '_s' + n);
    await db.runTransaction(async t => {
      const old = await t.get(txRef);
      if (old.exists && old.data().uid !== uid) return;
      t.set(txRef, { uid, season: n, store: tx.store || '', at: admin.firestore.Timestamp.fromMillis(at) });
      t.set(ref, { season: n, txId, at: admin.firestore.Timestamp.fromMillis(at) }, { merge: true });
    });
    granted.push(n);
  }
  const pass = granted.includes(now) || (await db.collection('tk_passes').doc(uid + '_s' + now).get()).exists;
  return { season: now, pass, granted };
});

exports.tankDeleteMe = onCall(OPTS, async req => {
  const a = storeUser(req), uid = a.uid;
  const prov = a.token.firebase.sign_in_provider, sub = ((a.token.firebase.identities || {})[prov] || [])[0];
  const acct = await db.collection('tk_accounts').doc(uid).get();
  const nowS = seasonOf(Date.now());   // 무료 3회는 시즌마다 (2026-12-15) — 이번 시즌에 쓴 횟수만 남긴다
  const used = acct.exists && (acct.data().fs | 0) === nowS ? (acct.data().freeUsed | 0) : 0;
  const batch = db.batch();
  if (sub) {
    const bRef = db.collection('tk_burned').doc(String(sub));
    const b = await bRef.get();
    batch.set(bRef, { freeUsed: Math.min(3, Math.max(used, b.exists && (b.data().fs | 0) === nowS ? (b.data().freeUsed | 0) : 0)), fs: nowS });
  }
  const prof = await db.collection('tk_profiles').doc(uid).get();
  if (prof.exists && prof.data().name) {
    const nRef = db.collection('tk_names').doc(String(prof.data().name).toLowerCase());
    const n = await nRef.get(); if (n.exists && n.data().uid === uid) batch.delete(nRef);
  }
  batch.delete(db.collection('tk_profiles').doc(uid));
  batch.delete(db.collection('tk_accounts').doc(uid));
  for (let n = 1; n <= seasonOf(Date.now()); n++) batch.delete(db.collection('tk_best_s' + n).doc(uid));
  await batch.commit();
  // 같은 Firebase 프로젝트라 오션럼블도 같은 로그인 계정을 쓴다 → 오션럼블 기록이 없을 때만 로그인 계정까지 지운다
  const [op, oa, sp, sa] = await Promise.all([db.collection('profiles').doc(uid).get(), db.collection('accounts').doc(uid).get(), db.collection('sp_profiles').doc(uid).get(), db.collection('sp_accounts').doc(uid).get()]);
  if (!op.exists && !oa.exists && !sp.exists && !sa.exists) await admin.auth().deleteUser(uid);   // 오션·스페이스럼블 기록도 없을 때만
  return { ok: true };
});

// ═════════════ 스페이스럼블 (2026-12-12) — 탱크럼블과 같은 일, 스페이스럼블 기록(sp_ 컬렉션)만 ═════════════
//  · spaceClaimPass : RevenueCat 'space_season_pass' 결제 확인 → sp_passes/{uid}_s{시즌}
//  · spaceDeleteMe  : 스페이스럼블 닉네임·프로필·시즌 기록 지움 + 무료 횟수만 sp_burned 에 남김 (오션·탱크럼블 기록이 없으면 로그인 계정도 지움)
const SPACE_PRODUCT = 'space_season_pass';
exports.spaceClaimPass = onCall({ ...OPTS, secrets: [RC_SECRET] }, async req => {
  const uid = storeUser(req).uid, now = seasonOf(Date.now());
  const res = await fetch('https://api.revenuecat.com/v1/subscribers/' + encodeURIComponent(uid), {
    headers: { authorization: 'Bearer ' + RC_SECRET.value(), 'content-type': 'application/json' }
  });
  if (!res.ok) throw new HttpsError('unavailable', 'RevenueCat ' + res.status);
  const sub = (await res.json()).subscriber || {};
  const list = (sub.non_subscriptions && sub.non_subscriptions[SPACE_PRODUCT]) || [];
  const granted = [];
  for (const tx of list) {
    const at = Date.parse(tx.purchase_date); if (!at || tx.refunded_at) continue;
    const n = seasonOf(at); if (n < 1) continue;
    const txId = String(tx.store_transaction_id || tx.id);
    const txRef = db.collection('sp_pass_tx').doc(txId.replace(/[\/.]/g, '_'));
    const ref = db.collection('sp_passes').doc(uid + '_s' + n);
    await db.runTransaction(async t => {
      const old = await t.get(txRef);
      if (old.exists && old.data().uid !== uid) return;
      t.set(txRef, { uid, season: n, store: tx.store || '', at: admin.firestore.Timestamp.fromMillis(at) });
      t.set(ref, { season: n, txId, at: admin.firestore.Timestamp.fromMillis(at) }, { merge: true });
    });
    granted.push(n);
  }
  const pass = granted.includes(now) || (await db.collection('sp_passes').doc(uid + '_s' + now).get()).exists;
  return { season: now, pass, granted };
});

exports.spaceDeleteMe = onCall(OPTS, async req => {
  const a = storeUser(req), uid = a.uid;
  const prov = a.token.firebase.sign_in_provider, sub = ((a.token.firebase.identities || {})[prov] || [])[0];
  const acct = await db.collection('sp_accounts').doc(uid).get();
  const nowS = seasonOf(Date.now());   // 무료 3회는 시즌마다 (2026-12-15) — 이번 시즌에 쓴 횟수만 남긴다
  const used = acct.exists && (acct.data().fs | 0) === nowS ? (acct.data().freeUsed | 0) : 0;
  const batch = db.batch();
  if (sub) {
    const bRef = db.collection('sp_burned').doc(String(sub));
    const b = await bRef.get();
    batch.set(bRef, { freeUsed: Math.min(3, Math.max(used, b.exists && (b.data().fs | 0) === nowS ? (b.data().freeUsed | 0) : 0)), fs: nowS });
  }
  const prof = await db.collection('sp_profiles').doc(uid).get();
  if (prof.exists && prof.data().name) {
    const nRef = db.collection('sp_names').doc(String(prof.data().name).toLowerCase());
    const n = await nRef.get(); if (n.exists && n.data().uid === uid) batch.delete(nRef);
  }
  batch.delete(db.collection('sp_profiles').doc(uid));
  batch.delete(db.collection('sp_accounts').doc(uid));
  for (let n = 1; n <= seasonOf(Date.now()); n++) batch.delete(db.collection('sp_best_s' + n).doc(uid));
  await batch.commit();
  // 같은 Firebase 프로젝트라 오션·탱크럼블도 같은 로그인 계정을 쓴다 → 그쪽 기록이 없을 때만 로그인 계정까지 지운다
  const r = await Promise.all(['profiles', 'accounts', 'tk_profiles', 'tk_accounts'].map(c => db.collection(c).doc(uid).get()));
  if (r.every(d => !d.exists)) await admin.auth().deleteUser(uid);
  return { ok: true };
});


// ───────── 요금 안전장치 (2026-12-20 홍균님 요청) ─────────
//  예산(₩10,000) 알림이 Pub/Sub 주제 'budget-stop' 으로 오면, 실제 쓴 돈이 예산을 넘었을 때
//  이 프로젝트(save-the-ocean-a96f1)에서만 결제 계정을 떼어 낸다 → 유료 기능이 멈추고 더 이상 돈이 안 나감.
//  · 크림톡 등 같은 결제 계정의 다른 프로젝트는 건드리지 않는다 (프로젝트 이름을 고정해 둠)
//  · 필요 권한: 이 함수의 서비스 계정에 프로젝트 '프로젝트 결제 관리자(roles/billing.projectManager)'
//  · 되살리기: Firebase 콘솔 → 요금제 → 결제 계정 다시 연결 (오늘_할일_1220.md 3-1번)
const { onMessagePublished } = require('firebase-functions/v2/pubsub');
const { GoogleAuth } = require('google-auth-library');
const BILLING_PROJECT = 'projects/save-the-ocean-a96f1';
exports.budgetStop = onMessagePublished({ topic: 'budget-stop', region: 'asia-northeast3', maxInstances: 1 }, async ev => {
  const d = (ev.data && ev.data.message && ev.data.message.json) || {};
  console.log('예산 알림', JSON.stringify({ cost: d.costAmount, budget: d.budgetAmount, name: d.budgetDisplayName }));
  if (!(typeof d.costAmount === 'number' && typeof d.budgetAmount === 'number' && d.costAmount > d.budgetAmount)) return;
  const client = await new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-billing'] }).getClient();
  const url = `https://cloudbilling.googleapis.com/v1/${BILLING_PROJECT}/billingInfo`;
  const info = await client.request({ url });
  if (!info.data.billingEnabled) { console.log('이미 결제가 끊겨 있음'); return; }
  await client.request({ url, method: 'PUT', data: { billingAccountName: '' } });
  console.warn(`예산 초과 (${d.costAmount} > ${d.budgetAmount}) — ${BILLING_PROJECT} 결제 계정을 떼어 냄`);
});

// ───────── 결제 계정 전체 차단 (2026-12-20 홍균님 제안: "다 묶어 2만원쯤") ─────────
//  예산(결제 계정 전체 합계, ₩20,000) 알림이 주제 'budget-stop-all' 로 오면, 실제 쓴 돈이 예산을 넘었을 때
//  같은 결제 계정에 붙은 프로젝트를 모두 결제 계정에서 떼어 낸다 (크림톡 등 다른 서비스도 멈춤).
//  · 켜는 조건: 홍균님이 "다른 서비스도 같이 멈춰도 된다"고 한 번 확인 + 예산을 이 주제에 연결
//  · 필요 권한: 이 함수의 서비스 계정에 결제 계정 '결제 계정 뷰어' + 각 프로젝트 '프로젝트 결제 관리자'
//  · 권한이 없는 프로젝트는 건너뛰고 기록만 남긴다. 오션은 맨 마지막에 끊는다.
exports.budgetStopAll = onMessagePublished({ topic: 'budget-stop-all', region: 'asia-northeast3', maxInstances: 1 }, async ev => {
  const d = (ev.data && ev.data.message && ev.data.message.json) || {};
  console.log('전체 예산 알림', JSON.stringify({ cost: d.costAmount, budget: d.budgetAmount, name: d.budgetDisplayName }));
  if (!(typeof d.costAmount === 'number' && typeof d.budgetAmount === 'number' && d.costAmount > d.budgetAmount)) return;
  const client = await new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-billing'] }).getClient();
  const api = 'https://cloudbilling.googleapis.com/v1/';
  const own = await client.request({ url: `${api}${BILLING_PROJECT}/billingInfo` });
  const account = own.data.billingAccountName;
  let names = [];
  if (account) {
    let pageToken = '';
    do {
      const r = await client.request({ url: `${api}${account}/projects`, params: pageToken ? { pageToken } : {} });
      for (const p of r.data.projectBillingInfo || []) if (p.billingEnabled) names.push(p.name);
      pageToken = r.data.nextPageToken || '';
    } while (pageToken);
  }
  names = names.filter(n => n !== BILLING_PROJECT);
  if (own.data.billingEnabled) names.push(BILLING_PROJECT);
  for (const n of names) {
    try {
      await client.request({ url: `${api}${n}/billingInfo`, method: 'PUT', data: { billingAccountName: '' } });
      console.warn(`전체 예산 초과 (${d.costAmount} > ${d.budgetAmount}) — ${n} 결제 계정을 떼어 냄`);
    } catch (e) { console.error(`${n} 결제 끊기 실패: ${e.message}`); }
  }
});
