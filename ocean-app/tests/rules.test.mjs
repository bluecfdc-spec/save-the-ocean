import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, writeBatch, serverTimestamp, getDoc } from 'firebase/firestore';
import fs from 'fs';
const env = await initializeTestEnvironment({ projectId: 'demo-oc', firestore: { rules: fs.readFileSync(process.argv[2], 'utf8'), host: '127.0.0.1', port: 8085 } });
const S = 1; // 2026-12 => season 1
// 게임별 칸 이름: 오션(앞 글자 없음, oc_) · 탱크(tk_) · 스페이스(sp_) — 셋 다 같은 규칙으로 시험
const G = { oc: { p: '', b: 'oc_', cap: 3000000 }, tk: { p: 'tk_', b: 'tk_', cap: 1000000 }, sp: { p: 'sp_', b: 'sp_', cap: 360000 } }[process.argv[3] || 'oc'];
const C = n => G.p + n;
const tok = (sub, prov='google.com') => ({ firebase: { sign_in_provider: prov, identities: { [prov]: [sub] } } });
let ok = 0, bad = 0; const t = async (name, p) => { try { await p; ok++; console.log('PASS', name); } catch (e) { bad++; console.log('FAIL', name, e.message); } };
async function setup(uid, name) {
  const db = env.authenticatedContext(uid, tok('sub_' + uid)).firestore();
  const b = writeBatch(db);
  b.set(doc(db, C('profiles'), uid), { name, flag: 'KR', faction: 1 });
  b.set(doc(db, C('names'), name.toLowerCase()), { uid });
  await b.commit(); return db;
}
async function submit(db, uid, used, score, isNew, prev) {
  const b = writeBatch(db);
  b.set(doc(db, C('accounts'), uid), { freeUsed: used, fs: S, last: serverTimestamp(), lastScore: score });
  b.set(doc(db, `${G.b}best_s${S}`, uid), prev ? { uid, name: prev.name, flag: 'KR', faction: 1, score: Math.max(prev.score, score), total: prev.total + score, plays: prev.plays + 1, date: '2026-12-20' }
    : { uid, name: 'Hong1', flag: 'KR', faction: 1, score, total: score, plays: 1, date: '2026-12-20' });
  b.set(doc(db, `${G.b}war_s${S}_1`, uid + '_' + Math.random()), { uid, score, faction: 1, date: '2026-12-20' });
  return b.commit();
}
const db = await setup('u1', 'Hong1');
await t('free #1', submit(db, 'u1', 1, 100, true));
// skip cooldown: rewrite last with admin
const back = async () => env.withSecurityRulesDisabled(async c => { const a = (await getDoc(doc(c.firestore(), C('accounts'), 'u1'))).data(); a.last = new Date(Date.now() - 60000); await setDoc(doc(c.firestore(), C('accounts'), 'u1'), a); });
await t('cooldown blocks', assertFails(submit(db, 'u1', 2, 200, false, { name: 'Hong1', score: 100, total: 100, plays: 1 })));
await back(); await t('free #2', submit(db, 'u1', 2, 200, false, { name: 'Hong1', score: 100, total: 100, plays: 1 }));
await back(); await t('free #3', submit(db, 'u1', 3, 50, false, { name: 'Hong1', score: 200, total: 300, plays: 2 }));
await back(); await t('#4 blocked w/o pass', assertFails(submit(db, 'u1', 4, 50, false, { name: 'Hong1', score: 200, total: 350, plays: 3 })));
await t('cheat freeUsed stays 3 blocked', assertFails(submit(db, 'u1', 3, 50, false, { name: 'Hong1', score: 200, total: 350, plays: 3 })));
await t('client cannot forge pass', assertFails(setDoc(doc(db, C('passes'), 'u1_s1'), { ok: true })));
await env.withSecurityRulesDisabled(async c => setDoc(doc(c.firestore(), C('passes'), 'u1_s1'), { ok: true }));
await t('#4 with pass ok', submit(db, 'u1', 3, 50, false, { name: 'Hong1', score: 200, total: 350, plays: 3 }));
await back(); await t('score over cap blocked', assertFails(submit(db, 'u1', 3, G.cap + 1, false, { name: 'Hong1', score: 200, total: 400, plays: 4 })));
await t('old season fs reset: prior season fs=0 counts from 0', (async () => {
  const d2 = await setup('u2', 'Sea2');
  await env.withSecurityRulesDisabled(async c => setDoc(doc(c.firestore(), C('accounts'), 'u2'), { freeUsed: 3, fs: 0, last: new Date(Date.now() - 60000), lastScore: 1 }));
  const b = writeBatch(d2);
  b.set(doc(d2, C('accounts'), 'u2'), { freeUsed: 1, fs: S, last: serverTimestamp(), lastScore: 10 });
  b.set(doc(d2, `${G.b}best_s${S}`, 'u2'), { uid: 'u2', name: 'Sea2', flag: 'KR', faction: 1, score: 10, total: 10, plays: 1, date: '2026-12-20' });
  await assertSucceeds(b.commit());
})());
await t('burned: re-signup same store sub keeps count', (async () => {
  await env.withSecurityRulesDisabled(async c => setDoc(doc(c.firestore(), C('burned'), 'sub_u3'), { freeUsed: 3, fs: S }));
  const d3 = await setup('u3', 'Re3');
  const b = writeBatch(d3);
  b.set(doc(d3, C('accounts'), 'u3'), { freeUsed: 1, fs: S, last: serverTimestamp(), lastScore: 10 });
  b.set(doc(d3, `${G.b}best_s${S}`, 'u3'), { uid: 'u3', name: 'Re3', flag: 'KR', faction: 1, score: 10, total: 10, plays: 1, date: '2026-12-20' });
  await assertFails(b.commit());
})());
await t('dup nickname blocked', assertFails(setup('u4', 'hong1')));
await t('bad nickname admin blocked', assertFails(setup('u5', 'admin12')));
await t('anon cannot submit', assertFails(setDoc(doc(env.authenticatedContext('a1', { firebase: { sign_in_provider: 'anonymous', identities: {} } }).firestore(), C('accounts'), 'a1'), { freeUsed: 1, fs: 1, last: serverTimestamp(), lastScore: 5 })));
await t('cannot read others account', assertFails(getDoc(doc(env.authenticatedContext('u2', tok('sub_u2')).firestore(), C('accounts'), 'u1'))));
await t('old season best hidden', assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'scores_2026w50', 'x'))));
await t('season top readable', assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), G.b + 'best_s1', 'u1'))));
console.log(`\n${ok} pass, ${bad} fail`); await env.cleanup(); process.exit(bad ? 1 : 0);
