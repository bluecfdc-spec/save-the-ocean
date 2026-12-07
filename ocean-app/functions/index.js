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
const OPTS = { region: 'asia-northeast3', cors: true, maxInstances: 5 };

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
  const used = acct.exists ? (acct.data().freeUsed | 0) : 0;
  const batch = db.batch();
  if (sub) {   // 무료 사용 횟수만 남긴다 (스토어 계정 번호 기준) — 같은 계정으로 다시 가입해도 3회가 다시 생기지 않게
    const bRef = db.collection('burned').doc(String(sub));
    const b = await bRef.get();
    batch.set(bRef, { freeUsed: Math.min(3, Math.max(used, b.exists ? (b.data().freeUsed | 0) : 0)) });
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
