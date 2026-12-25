// 순위판 (웹 · 앱 공용) — 시즌제 (2026-12-07 지침)
//  · 시즌: 3개월(1~3월·4~6월·7~9월·10~12월) 연 4번, 한국 시간. 시즌 1만 2026-12-01 ~ 2027-03-31
//  · oc_best_sN/{uid}        : 시즌 개인 기록 — 한 사람 한 문서 (최고 점수 · 누적 점수 · 판 수)
//  · oc_war_sN_{세력}/{자동}  : 시즌 점령전 — 올린 점수 전부, 세력 합계는 집계 쿼리
//  · profiles/{uid} · names/{소문자 닉네임} : 닉네임(중복 금지)·국기·세력 — 계정에 저장
//  · accounts/{uid}          : 무료 등록 횟수(평생 3회) · 마지막 등록 시각(20초에 1번)
//  · passes/{uid}_sN         : 시즌 이용권 (결제 확인 서버만 씀)
//  · 지난 시즌 기록(scores_*, 월간 점령전)은 서버에 보관만 하고 읽지 않는다 (규칙으로도 막힘)
//  서버 규칙: firestore.rules — 이 파일과 같은 규칙을 검사한다
(function () {
  const LB = {};
  const LOCAL_KEY = 'savetheocean_best';
  const P = 'savetheocean_oc_';
  const FREE = 3;                 // 무료 등록 (시즌마다 3회 — 2026-12-15, 예전엔 계정당 평생)
  const COOLDOWN_SEC = 20;        // 연속 등록 최소 간격(초) — firestore.rules 와 같은 값
  const MAX_SCORE = 3000000;      // 점수 상한 — firestore.rules 와 같은 값
  let db = null;

  LB.ready = false;
  try {
    const cfg = window.FIREBASE_CONFIG || {};
    if (cfg.apiKey && cfg.projectId && window.firebase) {
      firebase.initializeApp(cfg);
      db = firebase.firestore();
      try { db.settings({ experimentalAutoDetectLongPolling: true, useFetchStreams: false, merge: true }); } catch (e) {}
      LB.ready = true;
    }
  } catch (e) { console.warn('Firebase init failed', e); }

  const timeout = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]);
  const z = n => String(n).padStart(2, '0');
  const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(P + k) || 'null'); return v === null ? d : v; } catch (e) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(P + k, JSON.stringify(v)); } catch (e) {} };

  // ───────── 시즌 ─────────
  //  한국 시간 기준. 2026년 12월 = 시즌 1 (2027년 1~3월과 합침), 그 뒤 3개월마다 +1
  LB.seasonOf = function (ms) {
    const k = new Date((ms === undefined ? Date.now() : ms) + 9 * 3600 * 1000), y = k.getUTCFullYear(), m = k.getUTCMonth() + 1;
    if (y === 2026 && m === 12) return 1;
    return (y - 2027) * 4 + Math.floor((m - 1) / 3) + 1;
  };
  LB.seasonInfo = function (n) {
    if (n === undefined) n = LB.seasonOf();
    const q = (n - 1) % 4, y = 2027 + Math.floor((n - 1) / 4), m1 = q * 3 + 1, m3 = m1 + 2;
    const last = new Date(Date.UTC(y, m3, 0)).getUTCDate();
    const start = n === 1 ? '2026.12.01' : y + '.' + z(m1) + '.01';
    return { n, start, end: y + '.' + z(m3) + '.' + z(last), sfx: '_s' + n,
      endMs: Date.UTC(y, m3, 1) - 9 * 3600 * 1000 };   // 다음 시즌 시작 순간(한국 시간 0시)
  };
  const SEASON = () => LB.seasonInfo();
  const bestCol = n => 'oc_best_s' + n;
  const warCol = (n, f) => 'oc_war_s' + n + '_' + f;
  // war.js 가 제목에 쓰는 값 (예전 월간 → 지금은 시즌)
  LB.warMonth = function () { const s = SEASON(); return { season: s, key: 's' + s.n }; };

  // ───────── 한 줄 순위판 (2026-12-25 지침 15) ─────────
  //  세력 점유율·탭 없이 1등부터 10등까지 + 맨 아래 내 최고 기록의 등수. 켜는 법:
  //   · 미리보기: 주소 뒤에 ?preview=board (예시 점수로만 보여 주고 서버는 읽지 않음)
  //   · 정식 반영: index.html 의 STO_CONFIG 에 BOARD: 'simple'
  LB.demo = !!window.PREVIEW_BOARD || new URLSearchParams(location.search).get('preview') === 'board';
  if (LB.demo) LB.ready = true;
  LB.simple = LB.demo || (window.STO_CONFIG || {}).BOARD === 'simple';
  const DEMO_ROWS = [['파도사냥꾼', 'KR', 48200, '12.24'], ['DeepBlue', 'US', 45900, '12.23'], ['심해왕', 'KR', 41350, '12.25'], ['Kaito7', 'JP', 38800, '12.22'], ['바다거북', 'KR', 36100, '12.24'],
    ['Nemo', 'CA', 33450, '12.21'], ['잠수함킬러', 'KR', 31200, '12.25'], ['Marlin', 'FR', 29700, '12.20'], ['돌고래', 'KR', 27900, '12.23'], ['Sailor', 'GB', 26500, '12.22']]
    .map((r, i) => ({ id: 'demo' + i, uid: 'demo' + i, name: r[0], flag: r[1], score: r[2], total: r[2], plays: 1, date: '2026.' + r[3], faction: 0 }));
  const DEMO_BEST = 8000;   // 예시의 내 최고 점수 = 100등
  const demoRank = s => { const up = DEMO_ROWS.filter(r => r.score > s).length; return up < 10 ? up + 1 : s >= DEMO_BEST ? 11 + Math.round((26500 - s) / (26500 - DEMO_BEST) * 89) : 100 + Math.round((DEMO_BEST - s) / DEMO_BEST * 148); };
  const demoMe = () => { const s = Math.max(DEMO_BEST, LB.localBest()); return { score: s, total: s, plays: 1, rank: demoRank(s) }; };
  const demoTop = () => { const m = demoMe(); if (m.rank > 10) return DEMO_ROWS; const p = LB.profile() || {}; const r = DEMO_ROWS.slice(); r.splice(m.rank - 1, 0, { id: 'me', uid: 'me', mine: true, name: p.name || t('sb.you'), flag: p.flag || 'KR', score: m.score, date: LB.formatToday() }); return r.slice(0, 10); };

  LB.formatToday = function () { const d = new Date(); return d.getFullYear() + '.' + z(d.getMonth() + 1) + '.' + z(d.getDate()); };
  const isoToday = () => { const d = new Date(); return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); };

  LB.localBest = function () { return Number(localStorage.getItem(LOCAL_KEY) || 0); };
  LB.saveLocal = function (score) { if (score > LB.localBest()) localStorage.setItem(LOCAL_KEY, String(score)); };

  // ───────── 로그인 계정 ─────────
  const authUser = () => { try { return (window.AUTH && AUTH.user()) || null; } catch (e) { return null; } };
  const authUid = () => (authUser() || {}).uid || '';
  LB.canPost = () => !!(window.AUTH && AUTH.required());   // 앱에서만 기록 등록 (웹은 보기만)

  // ───────── 닉네임 검사 (서버 규칙과 같은 조건 + 더 넓은 금칙어) ─────────
  //  2~8자, 한글·영어·숫자만, 운영자 사칭·욕설 금지. 결과: '' = 통과, 아니면 에러 코드
  const IMPERSONATE = /(admin|운영|관리자|^gm[0-9]*$|official|공식|system|시스템|genesis|제네시스|moderator|staff|스태프|support|고객센터|매니저|manager|개발자|developer|claude|클로드)/i;
  const BAD = /(시발|씨발|씨빨|ㅅㅂ|ㅆㅂ|병신|븅신|ㅂㅅ|좆|존나|졸라|지랄|ㅈㄹ|개새|새끼|ㅅㄲ|미친놈|미친년|엠창|애미|애비|느금|니미|창녀|걸레|호로|fuck|fck|shit|bitch|asshole|dick|pussy|cunt|nigg|sex|섹스|보지|자지|porn|야동|자살|hitler|nazi|일베|한남|김치녀)/i;
  LB.checkName = function (name) {
    name = String(name || '').trim();
    if (!name) return 'name-empty';
    if (/\s/.test(name)) return 'name-space';
    if (!/^[가-힣A-Za-z0-9]+$/.test(name)) return /[ㄱ-ㅎㅏ-ㅣ]/.test(name) ? 'name-jamo' : 'name-chars';
    if (name.length < 2) return 'name-short';
    if (name.length > 8) return 'name-long';
    if (IMPERSONATE.test(name)) return 'name-admin';
    if (BAD.test(name)) return 'name-bad';
    return '';
  };

  // ───────── 프로필 · 계정 상태 ─────────
  //  로그인 전(웹 포함): 이 기기에만 저장 / 로그인 후: 서버(profiles)가 기준, 기기는 사본
  let acct = lsGet('acct', null);   // { uid, freeUsed, fs: 무료 횟수를 센 시즌, pass: 시즌번호|0, best: {score,total,plays} }
  LB.profile = function () { const p = lsGet('profile', null); return p && p.name && p.flag && p.faction ? p : null; };
  const setProfileLocal = p => { lsSet('profile', p); };
  LB.clearLocal = function () { ['profile', 'acct', 'lastsub'].forEach(k => localStorage.removeItem(P + k)); acct = null; };
  LB.factionLocked = () => false;   // 세력 선택은 제한 없음 (2026-12-07)

  // 로그인 직후·앱을 켤 때: 서버에서 프로필·무료 횟수·이용권·내 시즌 기록을 읽어 온다 (읽기 4건)
  LB.loadAccount = async function () {
    const uid = authUid(); if (!uid || !db) return null;
    const s = SEASON();
    try {
      const r = await timeout(Promise.all([
        db.collection('profiles').doc(uid).get(),
        db.collection('accounts').doc(uid).get(),
        db.collection('passes').doc(uid + s.sfx).get(),
        db.collection(bestCol(s.n)).doc(uid).get()
      ]), 12000);
      if (!r) return null;
      const [pf, ac, ps, bs] = r;
      if (pf.exists) { const v = pf.data(); setProfileLocal({ name: v.name, flag: v.flag, faction: v.faction, uid, server: true }); }
      else { const lp = LB.profile(); if (lp) setProfileLocal(Object.assign({}, lp, { uid, server: false })); }
      const b = bs.exists ? bs.data() : null;
      acct = { uid, freeUsed: ac.exists && (ac.data().fs | 0) === s.n ? (ac.data().freeUsed | 0) : 0, fs: s.n, hasAcct: ac.exists, pass: ps.exists ? s.n : 0,
        best: b ? { score: b.score | 0, total: b.total | 0, plays: b.plays | 0 } : null };
      lsSet('acct', acct);
      return acct;
    } catch (e) { console.warn('account load failed', e); return null; }
  };
  const myAcct = () => (acct && acct.uid === authUid()) ? acct : null;
  LB.hasPass = () => { const a = myAcct(); return !!(a && a.pass === SEASON().n); };
  LB.setPass = n => { const a = myAcct(); if (a) { a.pass = n; lsSet('acct', a); } };
  const usedNow = a => (a && a.fs === SEASON().n ? a.freeUsed | 0 : 0);   // 시즌이 바뀌면 무료 횟수는 0부터 다시
  LB.freeLeft = function () { const a = myAcct(); return a ? Math.max(0, FREE - usedNow(a)) : FREE; };
  LB.FREE = FREE;
  // 등록 현황 한 줄: { kind: 'pass'|'free'|'none'|'web', left, end }
  LB.status = function () {
    if (!LB.canPost()) return { kind: 'web' };
    if (LB.hasPass()) return { kind: 'pass', end: SEASON().end };
    const left = LB.freeLeft();
    return left > 0 ? { kind: 'free', left, total: FREE } : { kind: 'none', end: SEASON().end };
  };

  // 프로필 저장: 닉네임 검사 → (로그인했으면) 서버에 이름표와 함께 저장 → 결과 { ok } 또는 { ok:false, reason }
  LB.saveProfile = async function (p) {
    const name = String(p.name || '').trim(), bad = LB.checkName(name);
    if (bad) return { ok: false, reason: bad };
    if (!/^[A-Z]{2}$/.test(p.flag || '')) return { ok: false, reason: 'flag' };
    if (!(p.faction >= 1 && p.faction <= 3)) return { ok: false, reason: 'faction' };
    const old = LB.profile() || {}, uid = authUid();
    const out = { name, flag: p.flag, faction: Number(p.faction), uid: uid || old.uid || '', server: false };
    if (!uid || !db) { setProfileLocal(out); return { ok: true, local: true }; }   // 웹·로그인 전: 이 기기에만
    try {
      const key = name.toLowerCase();
      // 이미 다른 사람이 쓰는 이름인지 먼저 확인 (읽기 1건)
      const owner = await timeout(db.collection('names').doc(key).get(), 8000);
      if (owner === null) return { ok: false, reason: 'offline' };
      if (owner.exists && owner.data().uid !== uid) return { ok: false, reason: 'name-taken' };
      const b = db.batch();
      b.set(db.collection('profiles').doc(uid), { name, flag: out.flag, faction: out.faction });
      if (!owner.exists) b.set(db.collection('names').doc(key), { uid });
      const oldKey = old.server && old.name ? String(old.name).toLowerCase() : '';
      if (oldKey && oldKey !== key) b.delete(db.collection('names').doc(oldKey));
      const r = await timeout(b.commit().then(() => true), 12000);
      if (!r) return { ok: false, reason: 'offline' };
      out.server = true; setProfileLocal(out);
      return { ok: true };
    } catch (e) {
      console.warn('profile save failed', e);
      // 동시에 같은 이름을 잡은 경우 등 → 서버 규칙이 거절
      return { ok: false, reason: e && e.code === 'permission-denied' ? 'name-taken' : 'offline' };
    }
  };

  // ── 읽기 절약: 순위판·합계는 몇 분 동안 기기에 기억 ──
  const ttlMs = () => { const v = Number(localStorage.getItem(P + 'ttl')) || Number((window.STO_CONFIG || {}).CACHE_MIN) || 10; return Math.max(1, Math.min(v, 240)) * 60000; };
  const cget = k => { const c = lsGet('c_' + k, null); return c && Date.now() - c.t < ttlMs() && Date.now() >= c.t ? c.v : null; };
  const cset = (k, v) => lsSet('c_' + k, { t: Date.now(), v });

  // 집계 쿼리(REST, 로그인 없이 읽기 1건 / 1000문서): 합계·개수
  async function aggregate(collectionId, aggs, where) {
    const cfg = window.FIREBASE_CONFIG || {};
    const url = 'https://firestore.googleapis.com/v1/projects/' + cfg.projectId + '/databases/(default)/documents:runAggregationQuery';
    const sq = { from: [{ collectionId }] };
    if (where) sq.where = where;
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ structuredAggregationQuery: { structuredQuery: sq, aggregations: aggs } }) });
    if (!res.ok) throw new Error('agg ' + res.status);
    const a = ((await res.json())[0] || {}).result, g = a && a.aggregateFields || {};
    const num = v => v ? Number(v.integerValue || v.doubleValue || 0) : 0;
    const out = {}; Object.keys(g).forEach(k => { out[k] = num(g[k]); }); return out;
  }
  const scoreAbove = s => ({ fieldFilter: { field: { fieldPath: 'score' }, op: 'GREATER_THAN', value: { integerValue: String(s | 0) } } });

  // ───────── 시즌 TOP 10 ─────────
  const rowOf = (d, v) => ({ id: d.id, uid: v.uid || d.id, name: v.name || '', score: v.score | 0, total: v.total | 0, plays: v.plays | 0, date: v.date || '', flag: v.flag || '', faction: v.faction | 0 });
  async function topOf(n, k) {
    const ck = 'top' + n; const c = cget(ck); if (c) return c.slice(0, k);
    const snap = await timeout(db.collection(bestCol(n)).orderBy('score', 'desc').limit(10).get(), 15000);
    if (!snap) return null;
    const rows = []; snap.forEach(d => rows.push(rowOf(d, d.data()))); cset(ck, rows); return rows.slice(0, k);
  }
  LB.top = async function (k) { if (LB.demo) return demoTop(); if (!LB.ready) return null; try { return await topOf(SEASON().n, k || 10); } catch (e) { console.warn('top failed', e); return null; } };
  // 이 점수가 이번 시즌 전체 몇 등인지 (나보다 높은 기록 수 + 1) — 읽기 1건
  LB.rank = async function (score) {
    if (LB.demo) return score > 0 ? demoRank(score) : null;
    if (!LB.ready || !(score > 0)) return null;
    try { const r = await timeout(aggregate(bestCol(SEASON().n), [{ alias: 'n', count: {} }], scoreAbove(score)), 10000); return r ? r.n + 1 : null; }
    catch (e) { console.warn('rank failed', e); return null; }
  };
  // 내 시즌 기록: { score, total, plays, rank } 또는 null (로그인 + 기록이 있을 때)
  LB.me = async function () {
    if (LB.demo) return demoMe();
    const a = myAcct();
    if (!a || !a.best) {
      // 한 줄 순위판: 아직 안 올린 기록도 이 기기의 최고 점수로 몇 등인지 알려 준다
      const s = LB.simple ? Math.floor(LB.localBest()) : 0; if (!(s > 0)) return null;
      const k = 'merank' + SEASON().n + '_' + s; let r = cget(k);
      if (r === null) { r = await LB.rank(s); if (r) cset(k, r); }
      return { score: s, rank: r, pending: true };
    }
    const ck = 'merank' + SEASON().n + '_' + a.best.score; let rank = cget(ck);
    if (rank === null) { rank = await LB.rank(a.best.score); if (rank) cset(ck, rank); }
    return Object.assign({ rank }, a.best);
  };

  // ───────── 기록 올리기 ─────────
  //  결과 { ok, best } 또는 { ok:false, reason: login|no-profile|limit|cooldown|zero|offline|timeout|denied|max }
  LB.submit = async function (score, date) {
    score = Number(score) | 0;
    if (!LB.ready) return { ok: false, reason: 'offline' };
    if (score <= 0) return { ok: false, reason: 'zero' };
    if (score > MAX_SCORE) return { ok: false, reason: 'max' };
    const uid = authUid(); if (!uid) return { ok: false, reason: 'login' };
    let a = myAcct(); if (!a) a = await LB.loadAccount(); if (!a) return { ok: false, reason: 'offline' };
    const p = LB.profile(); if (!p || !p.server) return { ok: false, reason: 'no-profile' };
    const paid = LB.hasPass();
    const used = usedNow(a);
    if (!paid && used >= FREE) return { ok: false, reason: 'limit' };
    const lastAt = lsGet('lastsub', 0);
    if (Date.now() - lastAt < COOLDOWN_SEC * 1000) return { ok: false, reason: 'cooldown' };
    const s = SEASON(), fv = firebase.firestore.FieldValue;
    const old = a.best || { score: 0, total: 0, plays: 0 };
    const nb = { score: Math.max(old.score, score), total: old.total + score, plays: old.plays + 1 };
    try {
      const b = db.batch();
      b.set(db.collection('accounts').doc(uid), { freeUsed: used + (paid ? 0 : 1), fs: s.n, last: fv.serverTimestamp(), lastScore: score });
      b.set(db.collection(bestCol(s.n)).doc(uid), { uid, name: p.name, flag: p.flag, faction: p.faction, score: nb.score, total: nb.total, plays: nb.plays, date });
      b.set(db.collection(warCol(s.n, p.faction)).doc(), { uid, score, faction: p.faction, date });
      const r = await timeout(b.commit().then(() => true), 15000);
      if (!r) return { ok: false, reason: 'timeout' };
      lsSet('lastsub', Date.now());
      a.freeUsed = used + (paid ? 0 : 1); a.fs = s.n; a.hasAcct = true; a.best = nb; lsSet('acct', a);
      const isBest = score > old.score;
      // 기억해 둔 순위판·점령전 합계에 바로 반영 (다시 읽지 않음)
      try {
        const top = cget('top' + s.n);
        if (top && isBest) { const rows = top.filter(x => x.uid !== uid); rows.push({ id: uid, uid, name: p.name, score: nb.score, total: nb.total, plays: nb.plays, date, flag: p.flag, faction: p.faction }); rows.sort((x, y) => y.score - x.score); cset('top' + s.n, rows.slice(0, 10)); }
        const w = cget('war' + s.n); if (w) { w.forEach(x => { if (x.f === p.faction) { x.total += score; x.n += 1; } }); cset('war' + s.n, w); }
      } catch (e) {}
      return { ok: true, best: isBest };
    } catch (e) {
      console.warn('submit failed', e);
      if (e && e.code === 'permission-denied') {   // 서버가 거절: 다른 기기에서 횟수를 썼거나 20초 안 지남 → 최신 상태 다시 읽기
        lsSet('lastsub', Date.now()); const wasNew = !a.hasAcct; await LB.loadAccount();
        // 새 계정인데 거절 = 예전에 지운 같은 스토어 계정 (무료 3회를 이미 씀)
        if (wasNew && acct && !acct.hasAcct && !LB.hasPass()) { acct.freeUsed = FREE; acct.fs = SEASON().n; lsSet('acct', acct); }
        return { ok: false, reason: !LB.hasPass() && LB.freeLeft() <= 0 ? 'limit' : 'denied' };
      }
      return { ok: false, reason: 'offline' };
    }
  };
  LB.recordPlay = function () {};

  // ───────── 점령전: 이번 시즌 세력별 합계 → [{f, total, n}] ─────────
  async function warOf(n, cacheForever) {
    const ck = 'war' + n; const c = cacheForever ? lsGet('h_' + ck, null) : cget(ck); if (c) return c;
    const r = await timeout(Promise.all([1, 2, 3].map(f => aggregate(warCol(n, f), [{ alias: 'total', sum: { field: { fieldPath: 'score' } } }, { alias: 'n', count: {} }]).then(g => ({ f, total: g.total || 0, n: g.n || 0 })))), 15000);
    if (r) { if (cacheForever) lsSet('h_' + ck, r); else cset(ck, r); }
    return r;
  }
  LB.warTotals = async function () { if (!(window.FIREBASE_CONFIG || {}).projectId) return null; try { return await warOf(SEASON().n, false); } catch (e) { console.warn('war failed', e); return null; } };

  // ───────── 명예의 전당: 끝난 시즌마다 개인 1등 + 점령전 1등 세력 ─────────
  //  끝난 시즌은 바뀌지 않으니 한 번 읽으면 기기에 계속 기억 (시즌 1은 2027-04-01에 처음 기록됨)
  LB.hall = async function () {
    const cur = SEASON().n, out = [];
    for (let n = cur - 1; n >= 1 && out.length < 8; n--) {
      let h = lsGet('hall' + n, null);
      if (!h && LB.ready) {
        try {
          const [top, war] = await Promise.all([db.collection(bestCol(n)).orderBy('score', 'desc').limit(1).get(), warOf(n, true)]);
          const t1 = top && !top.empty ? top.docs[0].data() : null;
          const w = (war || []).slice().sort((a, b) => b.total - a.total)[0];
          h = { n, top: t1 ? { name: t1.name, flag: t1.flag, faction: t1.faction, score: t1.score } : null, war: w && w.total > 0 ? { f: w.f, total: w.total } : null };
          if (war) lsSet('hall' + n, h);
        } catch (e) { h = null; }
      }
      out.push(h || { n, top: null, war: null, fail: true });
    }
    return out;
  };

  // 방문자 수: 한 기기에서 하루 한 번만 센다 (쓰기 사용량 절약)
  LB.visit = async function () {
    if (!LB.ready) return null;
    try { if (localStorage.getItem(P + 'visited') === isoToday()) return null; localStorage.setItem(P + 'visited', isoToday()); } catch (e) {}
    try {
      const inc = firebase.firestore.FieldValue.increment(1), key = isoToday();
      const tRef = db.collection('visits').doc('total'), dRef = db.collection('visits').doc(key);
      await timeout(Promise.all([tRef.set({ count: inc }, { merge: true }), dRef.set({ count: inc, date: key }, { merge: true })]), 10000);
      return { ok: true };
    } catch (e) { return null; }
  };
  // 공지: visits/notice 문서 (앱은 visits/notice_app) → 없으면 DEFAULT_NOTICE
  LB.notice = async function () {
    let def = window.DEFAULT_NOTICE || null;
    if (def && window.I18N && def[I18N.lang]) def = Object.assign({}, def, def[I18N.lang]);
    if (!LB.ready) return def;
    try {
      const d = await timeout(db.collection('visits').doc(window.NOTICE_DOC || 'notice').get(), 8000);
      if (d && d.exists) {
        const v = d.data(), L = window.I18N ? I18N.lang : 'ko', sfx = L === 'ko' ? '' : '_' + L;
        try { if (Number(v.cacheMin) > 0) localStorage.setItem(P + 'ttl', String(Number(v.cacheMin))); else localStorage.removeItem(P + 'ttl'); } catch (e) {}
        if ((window.NOTICE_REPLACES || []).indexOf(v.title) >= 0) return def;   // 옛 공지면 기본 공지로 대체
        return { active: !!v.active, title: v['title' + sfx] || v.title || '', body: v['body' + sfx] || v.body || '', button: v['button' + sfx] || v.button || t('notice.ok') };
      }
    } catch (e) {}
    return def;
  };

  LB.fmtCount = n => n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'K' : String(n);
  LB.escape = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nameHtml = r => { const fc = window.WAR && WAR.byId(r.faction); return (fc ? '<i class="fdot" style="background:' + fc.color + '"></i>' : '') + (window.WAR ? WAR.flagEmoji(r.flag) + ' ' : '') + LB.escape(r.name); };

  // 한 줄 순위판: 1등부터 쭉(국기·이름·점수·날짜) + 맨 아래 내 최고 기록. 줄 높이는 남는 자리에 맞춰 스크롤 없이
  function renderSimple(el, rows, me) {
    const s = SEASON(), myUid = authUid() || (LB.profile() || {}).uid;
    const li = (r, i) => r
      ? '<li class="r' + (i + 1) + (r.mine || (myUid && r.uid === myUid) ? ' me' : '') + '"><span class="sb-n">' + (i + 1) + '</span><span class="sb-f">' + (window.WAR ? WAR.flagEmoji(r.flag) : '') + '</span><span class="sb-name">' + LB.escape(r.name) + '</span><span class="sb-s">' + I18N.num(r.score) + '</span><span class="sb-d">' + LB.escape(r.date.slice(5)) + '</span></li>'
      : '<li class="empty"><span class="sb-n">' + (i + 1) + '</span><span class="sb-f"></span><span class="sb-name">–</span><span class="sb-s"></span><span class="sb-d"></span></li>';
    const list = rows === null ? '<div class="note sb-note">' + (LB.ready ? t('lb.fail') : t('lb.notset')) + '</div>'
      : '<ul class="sb-list">' + Array.from({ length: 10 }, (_, i) => li(rows[i], i)).join('') + '</ul>';
    const mine = me
      ? '<span class="sb-mt">' + t('lb.me.best') + (me.pending ? '<small>' + t('sb.pending') + '</small>' : '') + '</span><span class="sb-ms">' + t('lb.pts', { n: I18N.num(me.score) }) + '</span><b class="sb-mr">' + (me.rank ? t('sb.rank', { n: I18N.num(me.rank) }) : '–') + '</b>'
      : '<span class="sb-mt none">' + t('sb.none') + '</span>';
    el.innerHTML = '<div class="sb-head"><b>' + t('lb.season', { n: s.n }) + '</b><span>' + (LB.demo ? t('sb.demo') : t('sb.until', { d: s.end.slice(5) })) + '</span></div>' + list + '<div class="sb-me">' + mine + '</div>';
    fitSimple(el);
  }
  // 명예의 전당: 끝난 시즌마다 1등 한 명 (세력 상관없이)
  async function renderSimpleHall(el) {
    const cur = SEASON(), head = '<div class="sb-head"><b>' + t('sb.hall') + '</b></div>';
    el.innerHTML = head + '<div class="note sb-note">' + t('loading') + '</div>';
    const list = await LB.hall();
    if (!list.length) { el.innerHTML = head + '<div class="note sb-note">' + t('sb.hallFirst', { n: cur.n, d: cur.end }) + '</div>'; return; }
    el.innerHTML = head + '<ul class="sb-list sb-hall">' + list.map(h => '<li class="r1"><span class="sb-n">S' + h.n + '</span><span class="sb-f">' + (h.top && window.WAR ? WAR.flagEmoji(h.top.flag) : '') + '</span><span class="sb-name">' + (h.top ? '👑 ' + LB.escape(h.top.name) : h.fail ? t('lb.fail') : t('lb.season.none')) + '</span><span class="sb-s">' + (h.top ? I18N.num(h.top.score) : '') + '</span><span class="sb-d"></span></li>').join('') + '</ul>';
  }
  function fitSimple(el) { const ul = el.querySelector('.sb-list'); if (ul && ul.clientHeight) ul.style.setProperty('--rh', ul.clientHeight / 10 + 'px'); }
  if (LB.simple) {
    document.body.classList.add('simple-board');
    // 칸은 두 개: 순위(처음에 열림) · 명예의 전당
    document.querySelectorAll('.tabs').forEach(tb => {
      tb.querySelectorAll('.tabbar button').forEach(b => { b.classList.toggle('on', b.dataset.tab === 'top'); if (b.dataset.tab === 'top') { b.setAttribute('data-i18n', 'sb.tab'); b.textContent = t('sb.tab'); } });
      tb.querySelectorAll('.pane').forEach(p => p.classList.toggle('on', p.dataset.pane === 'top'));
    });
    document.querySelectorAll('[data-i18n="pb.b2"]').forEach(e => { e.setAttribute('data-i18n', 'sb.b2'); e.textContent = t('sb.b2'); });
    if (window.ResizeObserver) { const ro = new ResizeObserver(es => es.forEach(e => fitSimple(e.target))); ['top3', 'top10'].forEach(id => ro.observe(document.getElementById(id))); }
  }

  // 시즌 TOP 10 + 내 기록(누적 · 최고 · 전체 등수)
  LB.renderList = function (el, rows, me) {
    if (LB.simple) return renderSimple(el, rows, me);
    const s = SEASON();
    const head = '<div class="lb-head">' + t('lb.seasonHead', { n: s.n, a: s.start, b: s.end }) + '</div>';
    let body;
    if (rows === null) body = '<div class="note">' + (LB.ready ? t('lb.fail') : t('lb.notset')) + '</div>';
    else if (!rows.length) body = '<div class="note">' + t('lb.empty') + '</div>';
    else {
      const myUid = authUid() || (LB.profile() || {}).uid;
      body = '<ul class="lb">' + rows.map((r, i) =>
        '<li' + (myUid && r.uid === myUid ? ' class="me"' : '') + '><span class="lb-rank">' + t('lb.rank', { n: i + 1 }) + '</span><span class="lb-name">' + nameHtml(r) + '</span><span class="lb-score">' + t('lb.pts', { n: I18N.num(r.score) }) + '</span><span class="lb-date">' + LB.escape(r.date.slice(5)) + '</span></li>'
      ).join('') + '</ul>';
    }
    let mine;
    if (me) mine = '<div class="lb-me"><div><b>' + t('lb.me.best') + '</b> ' + t('lb.pts', { n: I18N.num(me.score) }) + (me.rank ? ' · ' + t('lb.me.rank', { n: I18N.num(me.rank) }) : '') + '</div><div><b>' + t('lb.me.total') + '</b> ' + t('lb.pts', { n: I18N.num(me.total) }) + ' · ' + t('lb.me.plays', { n: me.plays }) + '</div></div>';
    else mine = '<div class="lb-me none">' + (LB.canPost() ? (authUid() ? t('lb.me.none') : t('lb.me.login')) : t('lb.me.app')) + '</div>';
    el.innerHTML = head + body + mine;
  };

  // 명예의 전당: 시즌별 개인 1등 + 점령전 1등 세력
  LB.renderSeasons = async function (el) {
    if (LB.simple) return renderSimpleHall(el);
    el.innerHTML = '<div class="note">' + t('loading') + '</div>';
    const list = await LB.hall(), cur = SEASON();
    if (!list.length) { el.innerHTML = '<div class="hall-h">' + t('hall.title') + '</div><div class="note">' + t('hall.first', { n: cur.n, d: cur.end }) + '</div>'; return; }
    el.innerHTML = '<div class="hall-h">' + t('hall.title') + '</div><ul class="lb seasons">' + list.map(h => {
      const info = LB.seasonInfo(h.n), f = h.war && window.WAR && WAR.byId(h.war.f);
      return '<li><span class="lb-rank">' + t('lb.season', { n: h.n }) + '</span><span class="lb-name">' + (h.top ? '👑 ' + nameHtml(h.top) : t('lb.season.none')) + '</span><span class="lb-score">' + (h.top ? I18N.num(h.top.score) : '') + '</span>'
        + '<span class="lb-date">' + (f ? '<img class="hall-ic" src="' + f.icon + '" alt=""> <b style="color:' + f.color + '">' + t('f.' + f.key) + '</b>' : LB.escape(info.start.slice(2, 7) + '~' + info.end.slice(2, 7))) + '</span></li>';
    }).join('') + '</ul>';
  };

  window.LB = LB;
})();
