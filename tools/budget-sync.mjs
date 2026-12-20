// ============================================================================
//  가계부 숫자·구독 현황·정리할 것 → Firestore (genesis_tasks/budget_data · subs_data · clean_data) 반영
//  - 가계부 숫자와 구독 현황은 공개 저장소에 평문으로 두지 않는다. 로그인한 홍균·시뇽만 Firestore 에서 읽는다.
//  - Claude 가 갱신할 때: 가계부 JSON(assets·months) 또는 구독 JSON(items) 을 ops/budget/pubkey.pem(공개키)로 암호화해
//    ops/budget/<이름>.enc 로 올리면, 이 스크립트가 풀어서 Firestore 에 넣고 파일을 지운다.
//      .enc 형식(JSON): { k: RSA-OAEP(SHA-256)로 감싼 AES 키, iv, tag, ct }  — 모두 base64, 본문은 AES-256-GCM
//  - 푸는 열쇠는 GitHub 시크릿 FIREBASE_SA(서비스 계정 개인키)에만 있다. 채팅·코드에 쓰지 않는다.
//  - 로그에는 금액을 절대 찍지 않는다(Actions 로그도 공개라서).
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { summarize, kstToday } from './budget-summary.mjs';

const raw = process.env.FIREBASE_SA;
if (!raw) { console.error('FIREBASE_SA 시크릿이 없습니다. 반영을 건너뜁니다.'); process.exit(1); }
const sa = JSON.parse(raw);
initializeApp({ credential: cert(sa) });
const db = getFirestore();
const col = db.collection('genesis_tasks');
const DIR = 'ops/budget';
const LEGACY = ['plan/budget.json', 'plan/subs.json'];   // 옛 평문 파일 — 한 번 옮기고 나면 저장소에서 지운다

// 내용 모양으로 종류를 가린다: 가계부(assets·months) / 구독(items)
function kindOf(text) {
  const d = JSON.parse(text);
  if (d && typeof d === 'object' && d.assets && Array.isArray(d.months) && d.months.length) return { d, kind: 'budget_data', n: d.months.length + '개월치' };
  if (d && typeof d === 'object' && Array.isArray(d.items) && d.items.length && !d.months) return { d, kind: 'subs_data', n: d.items.length + '건' };
  // 정리할 것(보안·비용 정리 목록): { updated, clean: [{ id, order, title, risk, lose, how, url, hold }] } — plan/ 의 🧹 정리 탭이 읽는다
  if (d && typeof d === 'object' && Array.isArray(d.clean) && d.clean.length && !d.months && !d.items) return { d, kind: 'clean_data', n: d.clean.length + '건' };
  // 정리할 것에 '더하기': { updated, clean_add: [{ id, title, risk, lose, how, url, hold, group }], before? } — 지금 목록은 그대로 두고 id 가 같으면 바꾸고 없으면 더한다.
  //  (Claude 는 지금 목록을 읽을 수 없으므로, 통째로 바꾸지 않고 더할 때 쓴다.) before = 정규식 글자: 묶음·제목이 여기 맞는 첫 항목 바로 앞에 넣는다. 없으면 맨 뒤.
  if (d && typeof d === 'object' && Array.isArray(d.clean_add) && d.clean_add.length && !d.clean && !d.months && !d.items) return { d, kind: 'clean_add', n: d.clean_add.length + '건 더하기' };
  throw new Error('가계부·구독·정리 목록 형식이 아닙니다');
}
// 정리할 것 더하기: 지금 Firestore 목록에 합친 전체 목록을 돌려준다
async function mergeClean(d) {
  const cur = await col.doc('clean_data').get();
  const list = cur.exists ? (JSON.parse(cur.data().json).clean || []) : [];
  const ord = i => Number(i.order) || 0;
  const fresh = d.clean_add.filter(a => !list.some(i => i.id === a.id));
  let re = null; try { if (d.before) re = new RegExp(d.before); } catch { re = null; }
  const tail = re ? list.filter(i => re.test(String(i.group || '') + ' ' + String(i.title || ''))) : [];
  const max = list.reduce((m, i) => Math.max(m, ord(i)), 0);
  let base, step;
  if (tail.length) {                       // 맞는 항목들 가운데 가장 앞 것과 그 앞 항목 사이에 끼운다
    const first = Math.min(...tail.map(ord));
    const prev = list.filter(i => ord(i) < first).reduce((m, i) => Math.max(m, ord(i)), first - 1);
    step = (first - prev) / (fresh.length + 1); base = prev;
  } else { base = max; step = 1; }
  let n = 0;
  const out = list.map(i => { const a = d.clean_add.find(x => x.id === i.id); return a ? { ...i, ...a, order: a.order ?? i.order } : i; });
  for (const a of fresh) out.push({ ...a, order: a.order ?? base + step * (++n) });
  return { updated: String(d.updated || ''), clean: out };
}
const done = new Set();
async function put(text, from) {
  let { d, kind, n } = kindOf(text);
  if (kind === 'clean_add') { d = await mergeClean(d); kind = 'clean_data'; n = n + ' → 전체 ' + d.clean.length + '건'; }
  await col.doc(kind).set({ kind, json: JSON.stringify(d), updated: String(d.updated || ''), at: Date.now() });
  done.add(kind);
  console.log(`${from}: ${kind} 반영 완료 (${n}, 기준일 ${d.updated || '-'})`);
}
function decrypt(file) {
  const e = JSON.parse(fs.readFileSync(file, 'utf8'));
  const b = s => Buffer.from(s, 'base64');
  const key = crypto.privateDecrypt({ key: sa.private_key, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, b(e.k));
  const dec = crypto.createDecipheriv('aes-256-gcm', key, b(e.iv));
  dec.setAuthTag(b(e.tag));
  return Buffer.concat([dec.update(b(e.ct)), dec.final()]).toString('utf8');
}

fs.mkdirSync(DIR, { recursive: true });
// 암호화에 쓰는 공개키(공개해도 되는 값)를 항상 최신으로 둔다
const pub = crypto.createPublicKey(sa.private_key).export({ type: 'spki', format: 'pem' });
fs.writeFileSync(path.join(DIR, 'pubkey.pem'), pub);

const encs = fs.readdirSync(DIR).filter(f => f.endsWith('.enc')).sort();
for (const f of encs) {
  const p = path.join(DIR, f);
  await put(decrypt(p), f);
  fs.unlinkSync(p);
}
// 옛 평문 파일이 아직 있고, 새로 받은 암호화 파일이 없을 때만 한 번 옮긴다
if (!encs.length) for (const f of LEGACY) if (fs.existsSync(f)) await put(fs.readFileSync(f, 'utf8'), '옛 파일');
for (const f of fs.readdirSync(DIR)) if (f.endsWith('.flag')) fs.unlinkSync(path.join(DIR, f));

// 확인: 이번에 넣은 문서를 다시 읽어서 들어갔는지 본다(금액은 찍지 않음)
for (const kind of done) {
  const back = await col.doc(kind).get();
  if (!back.exists) { console.error(`Firestore 에 ${kind} 문서가 없습니다.`); process.exit(1); }
  console.log(`확인: ${kind} — ${kindOf(back.data().json).n} 저장됨, 글자 수 ${back.data().json.length}`);
}

// 위젯용 요약(genesis_tasks/budget_widget)도 여기서 같이 갱신한다 → 가계부 화면을 열지 않아도 폰 위젯 숫자가 바뀐다.
//  화면에서 넣은 메운 돈·카드 누적 수정까지 포함해서 계산한다. 금액은 로그에 찍지 않는다.
try {
  const bd = await col.doc('budget_data').get();
  if (bd.exists) {
    const bdj = JSON.parse(bd.data().json);
    // 하루 한 번 정리가 끝난 문자(data.smsThrough 이전)는 지운다 — 이미 가계부 줄에 들어갔으므로 두 번 세지 않게
    const foldT = bdj.smsThrough ? Date.parse(bdj.smsThrough) : 0;
    if (Number.isFinite(foldT) && foldT > 0) {
      const old = await col.where('kind', '==', 'budget_sms').get();
      let gone = 0; for (const d of old.docs) if (Number(d.data().at) <= foldT) { await d.ref.delete(); gone++; }
      if (gone) console.log(`정리된 문자 ${gone}건 삭제`);
    }
    const q = await col.where('kind', 'in', ['budget_fill', 'budget_add', 'budget_card_acc', 'budget_sms']).get();
    const sm = summarize(bdj, q.docs.map(d => ({ id: d.id, ...d.data() })), kstToday());
    if (sm) { await col.doc('budget_widget').set({ kind: 'budget_widget', json: JSON.stringify(sm), at: Date.now() }); console.log(`위젯 요약 갱신 완료 (기준일 ${sm.asOf}, 기간 ${sm.period})`); }
  }
} catch (e) { console.error('위젯 요약 갱신 실패:', e && e.message ? e.message : e); process.exitCode = 1; }
