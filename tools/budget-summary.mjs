// 위젯용 요약 계산 — plan/budget.js 의 summaryNow() 와 같은 식. (화면을 열지 않아도 서버에서 같은 숫자를 만들기 위한 사본)
//  data: budget_data JSON, docs: genesis_tasks 의 budget_fill · budget_add · budget_card_acc 문서들, today: "YYYY-MM-DD"(한국 날짜)
const pad = n => String(n).padStart(2, '0');
const parse = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d || 1)); };
const fmt = d => d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
const dayDiff = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
const monthsBetween = (a, b) => { const [ay, am] = a.split('-').map(Number), [by, bm] = b.split('-').map(Number); return (by - ay) * 12 + (bm - am); };
const md = s => { const d = parse(s); return (d.getUTCMonth() + 1) + '/' + d.getUTCDate(); };
export const kstToday = (now = Date.now()) => fmt(new Date(now + 9 * 36e5));
// 거래 시각(at)은 화면과 같은 기준(한국 시각)으로 비교한다
const kstMs = s => parse(s).getTime() - 9 * 36e5;

export function summarize(data, docs, today) {
  const months = (data.months || []).map(m => m).sort((a, b) => a.start.localeCompare(b.start));
  if (!months.length) return null;
  // 새 달이 됐는데 내역이 아직 없으면 같은 권장 금액의 빈 달 (화면과 같은 규칙)
  for (let g = 0; g < 24 && months[months.length - 1].end < today; g++) {
    const prev = months[months.length - 1], e = parse(prev.end);
    const s0 = new Date(Date.UTC(e.getUTCFullYear(), e.getUTCMonth(), e.getUTCDate() + 1)), en = new Date(Date.UTC(s0.getUTCFullYear(), s0.getUTCMonth() + 1, 20));
    const blank = w => ({ title: w.title, budget: w.budget, balance: null, rows: w.rows.map(r => ({ name: r.name, icon: r.icon, rec: r.rec, spent: 0 })) });
    months.push({ key: fmt(s0).slice(0, 7), start: fmt(s0), end: fmt(en), asOf: today, placeholder: true, living: blank(prev.living), allowance: blank(prev.allowance) });
  }
  let m = months.find(x => x.start <= today && today <= x.end) || months[months.length - 1]; m = { ...m };
  // 방금 온 문자(budget_sms) — 정리된 시각(data.smsThrough) 뒤의 것만 "방금 쓴 돈"으로 얹는다 (화면의 applySms 와 같은 규칙)
  const foldT = data.smsThrough ? Date.parse(data.smsThrough) : 0, fold = Number.isFinite(foldT) ? foldT : 0;
  const tails = (data.sms && data.sms.tails) || {};
  const sms = docs.filter(x => x.kind === 'budget_sms' && Number(x.at) > fold && Number(x.amount));
  for (const wid of ['living', 'allowance']) {
    const it = sms.filter(x => tails[x.tail] === wid); if (!it.length || !m[wid]) continue;
    m[wid] = { ...m[wid], rows: m[wid].rows.filter(r => !r._sms).concat({ name: 'sms', rec: 0, spent: it.reduce((n, x) => n + Number(x.amount), 0), _sms: true }) };
  }
  const extra = docs.filter(x => x.kind === 'budget_fill' || x.kind === 'budget_add');
  const CACC = (docs.find(x => x.kind === 'budget_card_acc') || {}).months || {};
  const fillsOf = wid => ((m[wid] || {}).fills || []).concat(extra.filter(f => f.month === m.key && f.wallet === wid));
  const W = wid => {
    const w = m[wid] || { rows: [] }, spent = w.rows.reduce((n, r) => n + (r.spent || 0), 0), rec = w.rows.reduce((n, r) => n + (r.rec || 0), 0);
    const carry = (w.carry || []).reduce((n, c) => n + (Number(c.amount) || 0), 0), filled = fillsOf(wid).reduce((n, f) => n + (Number(f.amount) || 0), 0), bud = (w.budget || 0) + filled + carry;
    const asOf = m.asOf || today, total = dayDiff(m.start, m.end) + 1, elapsed = Math.min(total, Math.max(1, dayDiff(m.start, asOf) + 1)), left = Math.max(0, total - elapsed), remain = bud - spent;
    return { left: remain, pct: bud ? Math.round(spent / bud * 100) : 0, today: left && remain > 0 ? Math.floor(remain / left / 100) * 100 : 0, days: left, net: rec + carry - spent };
  };
  const names = (data.cards && data.cards.names) || ['삼성', '농협', '현대'];
  const tx = ((data.cards && data.cards.tx) || []).filter(t => t && t.date && Number(t.amount));
  const part = (t, ym) => {
    const n = Number(t.inst) > 1 ? Number(t.inst) : 1, k = monthsBetween(String(t.date).slice(0, 7), ym); if (k < 0 || k >= n) return null;
    const at = k > 0 ? kstMs(ym + '-01') : (t.at ? new Date(t.at).getTime() : kstMs(t.date) + 86399999);
    return { amount: Math.round(Number(t.amount) / n), at };
  };
  const ym = today.slice(0, 7);
  const cardNext = names.reduce((n, c) => { const a = (CACC[ym] || {})[c] || {}; return n + (Number(a.base) || 0) + tx.filter(t => t.card === c).map(t => part(t, ym)).filter(x => x && x.at > (Number(a.since) || 0)).reduce((k, x) => k + x.amount, 0); }, 0);
  const L = W('living'), A = W('allowance');
  return { asOf: m.asOf || today, period: md(m.start) + '~' + md(m.end), end: m.end, fold, /* +1: 서버의 at 은 소수점이 잘려 폰 시각보다 살짝 이르다 → 같은 문자를 위젯이 두 번 빼지 않게 */ through: sms.reduce((n, x) => Math.max(n, Number(x.at) + 1), fold), tails, daysLeft: L.days, living: { left: L.left, pct: L.pct, today: L.today }, allowance: { left: A.left, pct: A.pct, today: A.today },
    cardNext, cardMonth: Number(ym.slice(5)), total: L.net + A.net };
}
