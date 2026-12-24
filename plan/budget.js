// 가계부 탭: 자산현황 · 생활비 · 용돈 — Firestore(genesis_tasks/budget_data)에서 읽어 그리기만 함 (입력 없음)
// 숫자는 공개 저장소에 두지 않는다. 로그인한 홍균·시뇽만 읽을 수 있다. 갱신 방법은 tools/budget-sync.mjs 참고.
(function(){
  // 체험 계정(앱 심사용): 실제 자료를 읽지 않고, 예시 숫자(budget/demo.js)만 보여 준다. 고친 내용은 이 화면 안에서만 바뀌고 저장되지 않는다.
  const SRC=(document.currentScript&&document.currentScript.src)||"";
  const DEMO_EMAILS=["bluecfdc+demo@gmail.com"];
  let DEMO=false;
  function memDb(){let docs=[],subs=[],n=0;const fire=()=>subs.forEach(cb=>cb({docs:docs.map(d=>({id:d.id,data:()=>d.v}))}));
    const merge=(a,b)=>{for(const k in b)a[k]=b[k]&&typeof b[k]==="object"&&!Array.isArray(b[k])?merge({...(a[k]||{})},b[k]):b[k];return a};
    const col={doc:id=>({set:async(v,o)=>{let d=docs.find(x=>x.id===id);if(!d){d={id,v:{}};docs.push(d)}d.v=o&&o.merge?merge({...d.v},v):{...v};fire()},delete:async()=>{docs=docs.filter(x=>x.id!==id);fire()}}),
      add:async v=>{docs.push({id:"m"+(++n),v:{...v}});fire()},where:()=>({onSnapshot:cb=>{subs.push(cb);cb({docs:[]});return()=>{}}})};
    return {collection:()=>col}}
  const pad=n=>String(n).padStart(2,"0");
  const won=n=>Math.round(Number(n)||0).toLocaleString("ko-KR")+"원";
  const num=n=>Math.round(Number(n)||0).toLocaleString("ko-KR");
  const sgn=n=>(n<0?"−":"+")+won(Math.abs(n));
  const big=n=>{const v=Math.round(Number(n)||0),a=Math.abs(v),s=v<0?"−":"";
    if(a>=1e8){const eok=Math.floor(a/1e8),man=Math.round((a%1e8)/1e4);return s+eok+"억"+(man?" "+man.toLocaleString("ko-KR")+"만":"")}
    if(a>=1e4)return s+Math.round(a/1e4).toLocaleString("ko-KR")+"만";return s+a.toLocaleString("ko-KR")+"원"};
  const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  const parse=s=>{const [y,m,d]=String(s).split("-").map(Number);return new Date(y,m-1,d||1)};
  const md=s=>{const d=parse(s);return (d.getMonth()+1)+"/"+d.getDate()};
  const todayStr=()=>{const d=new Date();return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate())};
  const dayDiff=(a,b)=>Math.round((parse(b)-parse(a))/864e5);
  const ymLabel=ym=>{const [y,m]=ym.split("-");return `${y}년 ${Number(m)}월`};
  const monthsBetween=(a,b)=>{const [ay,am]=a.split("-").map(Number),[by,bm]=b.split("-").map(Number);return (by-ay)*12+(bm-am)};
  const nowYm=()=>todayStr().slice(0,7);
  const $=(el,q)=>el.querySelector(q);

  const curIdx=()=>DATA?Math.max(0,monthsBetween(DATA.assets.baseMonth,nowYm())):0;
  let DATA=null,root=null,FILLS=[],ADDS=[],ACC={},CACC={},SMS=[],fdb=null,fme=()=>"";
  // 방금 온 카드·계좌 문자(아이폰 자동화가 바로 넣은 것, kind=budget_sms) — 하루 한 번 정리되기 전까지 "방금 쓴 돈" 한 줄로 얹어 남은 돈을 즉시 맞춘다.
  //  DATA.smsThrough(정리된 시각) 뒤의 것만 센다. 끝번호→지갑 대응은 DATA.sms.tails.
  const smsFold=()=>{const t=DATA&&DATA.smsThrough?Date.parse(DATA.smsThrough):0;return isFinite(t)?t:0};
  const smsLive=()=>{const f=smsFold();return SMS.filter(x=>Number(x.at)>f&&Number(x.amount))};
  function applySms(){if(!DATA||!DATA.months)return;const t=todayStr(),m=DATA.months.find(x=>x.start<=t&&t<=x.end)||DATA.months[DATA.months.length-1];
    for(const mm of DATA.months)for(const wid of ["living","allowance"])if(mm[wid]&&mm[wid].rows)mm[wid].rows=mm[wid].rows.filter(r=>!r._sms);
    if(!m)return;const tails=(DATA.sms&&DATA.sms.tails)||{},live=smsLive();
    for(const wid of ["living","allowance"]){const it=live.filter(x=>tails[x.tail]===wid);if(!it.length||!m[wid])continue;
      m[wid].rows.push({name:"방금 쓴 돈 (정리 전 "+it.length+"건)",icon:"🕒",rec:0,spent:it.reduce((n,x)=>n+Number(x.amount),0),_sms:true})}}
const FILL_CODES=["할부","대출","시뇽 비상자금","야근 보너스","기타"];
  const st={price:null,simYm:null,simPrice:null,housing:null,mi:0};

  // ───── 자산현황 ─────
  // ───── 대출 시뮬레이션 (눈덩이) ─────
  // 매달 대출에 쓰는 돈(기준월 납입 총액)은 그대로 유지. 분할상환 대출은 정해진 납입액대로 갚고(이자↓ 원금↑),
  // 대출 하나가 끝나면 거기 들어가던 돈이 '추가 상환'으로 넘어감. 추가 상환 우선순위: 시뇽 명의 이자만 대출(잔액 작은 순)
  // → 홍균 명의 이자만 대출(잔액 작은 순) → 기타 채무(이자 없음) → 주담대. 이자만 대출을 갚으면 그 이자도 풀려서 더 빨라짐.
  const mr=l=>(l.rate||0)/100/12;
  let SIM=null;
  function simulate(a){
    const loans=a.loans.map((l,i)=>({id:"L"+i,name:(l.bank.includes(l.type)?l.bank:l.bank+" "+l.type)+" "+big(l.balance||0),bank:l.bank,type:l.type,group:l.group,owner:l.owner||"홍균",rate:l.rate||0,r:mr(l),bal:l.balance||0,P:l.monthlyPayment||0,closed:null}));
    const otherBal=(a.otherDebts||[]).reduce((n,d)=>n+(d.amount||0),0);
    const other={id:"OTHER",name:(a.otherDebts||[]).map(d=>d.name).join(", ")||"기타 채무",group:"other",r:0,bal:otherBal,closed:otherBal>0?null:0};
    const budget=loans.reduce((n,l)=>n+(l.group==="io"?l.bal*l.r:l.P),0);
    const ioOrder=g=>loans.filter(l=>l.group==="io"&&l.owner===g).sort((x,y)=>x.bal-y.bal);
    const priority=[...ioOrder("시뇽"),...ioOrder("홍균"),other,...loans.filter(l=>l.group==="mortgage")];
    const months=[],events=[];const ym=t=>addYm(a.baseMonth,t);
    for(let t=0;t<=1200;t++){
      const snap={t,ym:ym(t),loans:{},other:{start:other.bal,extra:0},spent:0,extra:0,interest:0,principal:0,events:[]};
      for(const l of loans){
        const start=l.bal;let interest=0,sched=0,principal=0;
        if(l.bal>0){interest=l.bal*l.r;
          if(l.group!=="io"){sched=Math.min(l.P,l.bal+interest);principal=sched-interest;l.bal=Math.max(0,l.bal-principal)}
          else sched=interest;}
        snap.loans[l.id]={start,interest,sched,principal,extra:0,end:l.bal};snap.spent+=sched;snap.interest+=interest;snap.principal+=principal;
      }
      let free=Math.max(0,budget-snap.spent);
      for(const tg of priority){if(free<=0)break;if(tg.bal<=0)continue;const pay=Math.min(free,tg.bal);tg.bal-=pay;free-=pay;snap.extra+=pay;
        if(tg===other){snap.other.extra=pay}else{snap.loans[tg.id].extra=pay;snap.loans[tg.id].end=tg.bal;snap.principal+=pay}}
      snap.other.end=other.bal;snap.spent+=snap.extra;
      for(const l of [...loans,other]){if(l.bal<=0.5&&l.closed===null){l.closed=t;l.bal=0;snap.events.push(l.id);events.push({t,ym:ym(t),id:l.id,name:l.name,group:l.group})}}
      snap.totalStart=Object.values(snap.loans).reduce((n,x)=>n+x.start,0)+snap.other.start;
      snap.totalEnd=Object.values(snap.loans).reduce((n,x)=>n+x.end,0)+snap.other.end;
      months.push(snap);
      if(snap.totalEnd<=0.5)break;
    }
    const closedAt=id=>{const l=[...loans,other].find(x=>x.id===id);return l&&l.closed!==null?l.closed:Infinity};
    return {loans,other,budget,months,events,closedAt,ym};
  }
  // 눈덩이 없이 정해진 납입액만으로 갚을 때의 만기
  function plainPayoff(l){const r=mr(l),B=l.balance||0,P=l.monthlyPayment||0;if(!P)return Infinity;if(!r)return Math.ceil(B/P);if(r*B>=P)return Infinity;return Math.ceil(-Math.log(1-r*B/P)/Math.log(1+r))}
  function addYm(ym,m){const [y,mo]=ym.split("-").map(Number);const d=new Date(y,mo-1+m,1);return d.getFullYear()+"-"+pad(d.getMonth()+1)}
  const yrs=n=>{if(!isFinite(n))return"—";const y=Math.floor(n/12),mo=n%12;return (y?y+"년 ":"")+(mo?mo+"개월":"")||"0개월"};
  function groupAt(sim,m,group){
    const snap=sim.months[Math.min(m,sim.months.length-1)],done=m>=sim.months.length;
    const z={start:0,end:0,interest:0,sched:0,extra:0,principal:0,n:0};
    if(group==="other"){if(done)return z;return {start:snap.other.start,end:snap.other.end,interest:0,sched:0,extra:snap.other.extra,principal:snap.other.extra,n:1}}
    for(const l of sim.loans)if(l.group===group){if(done)continue;const x=snap.loans[l.id];z.start+=x.start;z.end+=x.end;z.interest+=x.interest;z.sched+=x.sched;z.extra+=x.extra;z.principal+=x.principal+x.extra;if(x.start>0)z.n++}
    return z;
  }
  function totalsAt(sim,m){
    if(m>=sim.months.length)return {start:0,end:0,interest:0,sched:0,extra:0,principal:0,pay:0};
    const s=sim.months[m];return {start:s.totalStart,end:s.totalEnd,interest:s.interest,sched:s.spent-s.extra,extra:s.extra,principal:s.principal,pay:s.spent};
  }

  function renderAssets(){
    const a=DATA.assets;if(!SIM)SIM=simulate(a);const sim=SIM;
    const price=st.price??a.apt.price,simPrice=st.simPrice??price,m=Math.max(0,monthsBetween(a.baseMonth,st.simYm));
    const m0=Math.min(curIdx(),sim.months.length-1),now=totalsAt(sim,m0),at=totalsAt(sim,m),same=m===m0&&simPrice===price;
    const G=g=>groupAt(sim,m0,g),S=g=>groupAt(sim,m,g);
    const nowM=G("mortgage"),nowA=G("amort"),nowIo=G("io"),nowO=G("other"),simM=S("mortgage"),simA=S("amort"),simIo=S("io"),simO=S("other");
    const net=price-now.start,simNet=simPrice-at.start;
    const mort=a.loans.find(l=>l.group==="mortgage")||{},mortId="L"+a.loans.indexOf(mort);
    const mortMat=plainPayoff(mort),mortSnow=sim.closedAt(mortId);
    const amortMat=Math.max(...a.loans.filter(l=>l.group==="amort").map(plainPayoff));
    const hcMax=Math.floor(now.interest/10000)*10000,hc=Math.min(hcMax,st.housing??(a.housingCost||0));
    const delta=(v,good,f=big)=>{if(same||Math.abs(v)<1)return"";const g=good?v>0:v<0;return`<small class="${g?"good":"bad"}">${v>0?"+":"−"}${f(Math.abs(v))}</small>`};
    const pct=(x,t)=>t?Math.round(x/t*100):0;
    const ymL=t=>isFinite(t)?ymLabel(addYm(a.baseMonth,t)):"—";
    const matL=n=>isFinite(n)?ymLabel(addYm(a.baseMonth,n-1)):"—";
    const loanRow=(name,sub,bal,pay,payNote,extra)=>`<div class="bd-loan"><div class="bd-loan-h"><span>${name} <small>${sub}</small></span><b>${big(bal)}${extra?`<small>${extra}</small>`:""}</b></div><div class="bd-loan-r"><span>매달</span><b>${won(pay)}</b><small>${payNote}</small></div></div>`;
    const ev=sim.events.map(e=>{const s=sim.months[e.t],after=s.extra;const nextName=(()=>{const nx=sim.months[Math.min(e.t+1,sim.months.length-1)];const tg=[...sim.loans].find(l=>nx.loans[l.id]&&nx.loans[l.id].extra>0);return tg?tg.name:(nx.other.extra>0?sim.other.name:"")})();
      return`<li class="${e.t<=m?"past":""}"><b>${ymLabel(e.ym)}</b><span>${esc(e.name)} 완납</span>${nextName?`<small>→ 이후 추가 상환은 ${esc(nextName)}</small>`:`<small>🎉 모든 빚 상환 끝</small>`}</li>`}).join("");
    const el=$(root,"#bd-assets");
    el.innerHTML=`
      <div class="bd-h"><h2>자산현황</h2><small>${ymLabel(addYm(a.baseMonth,m0))} 기준 · 이자·원금은 매달 자동 계산</small></div>
      <div class="bd-apt">
        <div class="bd-apt-row"><span>${esc(a.apt.name)} 매입가</span><b>${big(a.apt.purchase)}</b></div>
        <div class="bd-apt-row main"><span>시세</span><b>${big(price)}</b></div>
        <label class="bd-price">✎ 시세 바꿔보기 <span><input type="number" step="1000" min="0" inputmode="numeric" data-act="price" value="${Math.round(price/1e4)}"> 만원</span><button type="button" class="btn" data-act="price-reset">${big(a.apt.price)}으로</button></label>
      </div>
      <div class="bd-debt"><div class="bd-debt-h"><span>총 부채</span><b>${big(now.start)}</b></div>
        <div class="bd-debt-l"><span>🏠 주담대 ${big(nowM.start)}</span><span>📉 분할상환 ${big(nowA.start)}</span><span>💳 이자만 ${big(nowIo.start)}</span><span>👤 기타 ${big(nowO.start)}</span></div></div>
      <div class="bd-net ${net<0?"neg":""}"><span>최종 순자산 <small>= 시세 − 부채</small></span><b>${big(net)}</b></div>

      <div class="bd-pay" id="bd-pay">
        <div class="bd-pay-h"><span>매달 대출로 나가는 돈</span><b>${won(now.pay)}</b></div>
        <div class="bd-pay-bar bd-drag" data-act="hbar" title="주거비 경계를 끌어서 조절"><i class="h"></i><i class="i"></i><i class="p" style="width:${pct(now.principal,now.pay)}%"></i><b class="knob" data-k="knob" aria-hidden="true"></b></div>
        <div class="bd-pay-l"><span><em class="h"></em>주거비 <b data-k="hc"></b> <small data-k="hcp"></small></span><span><em class="i"></em>이자 <b data-k="int"></b> <small data-k="intp"></small></span><span><em class="p"></em>원금 <b>${won(now.principal)}</b> <small>(${pct(now.principal,now.pay)}%)</small></span></div>
        <p class="bd-foot">✎ 막대의 <b style="color:var(--accent)">주황 경계</b>를 좌우로 끌면 주거비를 바꿀 수 있어요 (0 ~ 월 이자 ${won(now.interest)}, 기본 ${big(a.housingCost||0)}원). ※ 이자 ${won(now.interest)} 중 <b data-k="hc3"></b>은 월세 대신 내는 <b>주거비</b>로 봤어요. 순수 이자 부담은 <b data-k="int2"></b>.</p>
      </div>

      <div class="bd-loans">
        ${loanRow("🏠 주택담보대출",`${esc(mort.bank||"")} · ${mort.rate||0}%`,nowM.start,nowM.sched,`이자 ${won(nowM.interest)} + 원금 ${won(nowM.principal)}`,`(만기 ${matL(mortMat)} · ${yrs(mortMat-m0)} 남음)`)}
        ${loanRow("📉 분할상환 대출",`캐피탈·신용 ${nowA.n}건`,nowA.start,nowA.sched,`이자 ${won(nowA.interest)} + 원금 ${won(nowA.principal)}`,`(만기 ${matL(amortMat)} · ${yrs(amortMat-m0)} 남음)`)}
        ${loanRow("💳 이자만 내는 대출",`마이너스통장·신용 ${nowIo.n}건 · 연장 유지`,nowIo.start,nowIo.interest,"이자만 · 원금 상환 없음","")}
        ${loanRow("👤 기타 채무",esc(sim.other.name),nowO.start,0,"이자 없음","")}
      </div>

      <details class="bd-sim" ${st.simOpen?"open":""}>
        <summary>🔭 시점 시뮬레이션 <small>시점·시세를 바꿔 보세요</small></summary>
        <div class="bd-sim-ctl"><label>시점 <input type="month" data-act="sim" value="${st.simYm}"></label><label>아파트 시세 <input type="number" step="1000" min="0" inputmode="numeric" data-act="sim-price" value="${Math.round(simPrice/1e4)}"> 만원</label><button type="button" class="btn" data-act="sim-reset">지금으로</button></div>
        <p class="bd-foot bd-rule">매달 대출에 쓰는 돈 <b>${won(sim.budget)}</b>은 그대로 두고, 대출이 하나 끝나면 거기 들어가던 돈을 다음 빚의 <b>추가 상환</b>에 얹는다고 가정했어요. 순서: 시뇽 명의 이자만 대출(잔액 작은 순) → 홍균 명의 이자만 대출 → 기타 채무 → 주담대. 이자만 대출을 갚으면 그 이자도 풀려서 점점 빨라져요.</p>
        <table class="bd-cmp"><thead><tr><th></th><th>지금</th><th>${ymLabel(st.simYm)}</th></tr></thead><tbody>
          <tr class="bd-legend"><td colspan="3">🏠 주택담보대출 · 📉 분할상환(원금+이자) · 💳 이자만 내는 대출 · 👤 기타 채무(무이자)</td></tr>
          <tr><td>시세</td><td>${big(price)}</td><td>${big(simPrice)}${delta(simPrice-price,true)}</td></tr>
          <tr><td>🏠 주담대 잔액<small>만기 ${matL(mortMat)}${isFinite(mortSnow)&&mortSnow<mortMat?` → 추가 상환 시 ${ymL(mortSnow)}`:""}</small></td><td>${big(nowM.start)}</td><td>${simM.start>0?big(simM.start)+delta(simM.start-nowM.start,false):"0"}</td></tr>
          ${a.loans.filter(l=>l.group==="amort").map((l,i)=>{const id="L"+a.loans.indexOf(l),x0=sim.months[m0].loans[id],x=m<sim.months.length?sim.months[m].loans[id]:{start:0,sched:0,extra:0};
            return`<tr><td>📉 ${esc(l.bank.includes(l.type)?l.bank:l.bank+" "+l.type)}<small>만기 ${matL(plainPayoff(l))}</small></td><td>${big(x0.start)}</td><td>${x.start>0?big(x.start)+delta(x.start-x0.start,false):"0"}</td></tr>`}).join("")}
          ${sim.loans.filter(l=>l.group==="io").map(l=>{const x0=sim.months[m0].loans[l.id],x=m<sim.months.length?sim.months[m].loans[l.id]:{start:0,interest:0,extra:0};const c=sim.closedAt(l.id);
            return`<tr><td>💳 ${esc(l.bank)} ${esc(l.type)}<small>${esc(l.owner)} · ${l.rate}%${isFinite(c)?` · 추가 상환 시 ${ymL(c)} 완납`:""}</small></td><td>${big(x0.start)}</td><td>${x.start>0?big(x.start)+delta(x.start-x0.start,false):"0"}</td></tr>`}).join("")}
          <tr><td>👤 기타 채무<small>${isFinite(sim.closedAt("OTHER"))?`추가 상환 시 ${ymL(sim.closedAt("OTHER"))} 완납`:"이자 없음"}</small></td><td>${big(nowO.start)}</td><td>${simO.start>0?big(simO.start)+(simO.extra?`<small class="good">추가 상환 −${won(simO.extra)}</small>`:delta(simO.start-nowO.start,false)):"0"}</td></tr>
          <tr class="bd-sum"><td>부채 총액</td><td>${big(now.start)}</td><td>${big(at.start)}${delta(at.start-now.start,false)}</td></tr>
          <tr class="bd-sum"><td>매달 대출 지출</td><td>${won(now.pay)}</td><td>${won(at.pay)}<small>이자 ${won(at.interest)}<br>원금 ${won(at.principal)}</small>${at.extra?`<small class="good">추가 상환 ${won(at.extra)} 포함</small>`:""}</td></tr>
          <tr class="bd-sum"><td>순자산</td><td>${big(net)}</td><td>${big(simNet)}${delta(simNet-net,true)}</td></tr>
        </tbody></table>
        <h3 class="bd-ev-h">📅 이대로 가면 빚이 사라지는 순서</h3>
        <ol class="bd-ev">${ev}</ol>
        <p class="bd-foot">대출 내역은 금융관리 시트 기준. 금리·납입액이 바뀌면 시트를 고쳐 주세요.</p>
      </details>`;
    paintHousing(el,now,hc);
  }
  function paintHousing(el,now,hc){
    const pct=(x,t)=>t?Math.round(x/t*100):0,q=k=>el.querySelector(`[data-k=${k}]`);
    const int=now.interest-hc;
    el.querySelector(".bd-pay-bar .h").style.width=pct(hc,now.pay)+"%";el.querySelector(".bd-pay-bar .i").style.width=pct(int,now.pay)+"%";
    q("hc").textContent=won(hc);q("hcp").textContent=`(${pct(hc,now.pay)}%)`;q("int").textContent=won(int);q("intp").textContent=`(${pct(int,now.pay)}%)`;
    q("hc3").textContent=won(hc);q("int2").textContent=won(int);const k=q("knob");if(k)k.style.left=(hc/now.pay*100)+"%";
  }

  // ───── 생활비 · 용돈 표 ─────
  function wallet(w,m,wid){
    const spent=w.rows.reduce((n,r)=>n+(r.spent||0),0),rec=w.budget!=null?w.budget:w.rows.reduce((n,r)=>n+(r.rec||0),0); // 합계·남은 한도는 그달 실제 예산 기준
    // 채운 돈: 아래 '채운 금액' 칸(budget_fill) + 예전 위쪽 '추가 금액'(budget_add)도 같은 돈으로 합쳐서 봄
    const fills=(w.fills||[]).map(f=>({...f,fixed:true})).concat(FILLS.concat(ADDS.map(x=>({...x,code:x.code||"추가 금액"}))).filter(f=>f.month===m.key&&f.wallet===wid).sort((a,b)=>(a.at||0)-(b.at||0)));
    const carry=(w.carry||[]),carrySum=carry.reduce((n,c)=>n+(Number(c.amount)||0),0);
    const filled=fills.reduce((n,f)=>n+(Number(f.amount)||0),0),bud=(w.budget||0)+filled+carrySum;
    const asOf=m.asOf||todayStr(),total=dayDiff(m.start,m.end)+1,elapsed=Math.min(total,Math.max(1,dayDiff(m.start,asOf)+1)),left=Math.max(0,total-elapsed);
    // 가용 금액 = 예산 + 채운 돈 − 쓴 돈. 초과분은 채운 돈에서 먼저 빠지고(퉁치고) 남은 만큼만 가용으로 남음
    const remain=bud-spent,pct=bud?spent/bud:0,perDay=left&&remain>0?Math.floor(remain/left/100)*100:0;
    const level=pct>=1?"over":pct>=.9?"warn90":pct>=.7?"warn70":"ok";
    const LV={ok:["여유 있음","var(--c-game)"],warn70:["주의 · 70% 넘음","var(--accent)"],warn90:["위험 · 90% 넘음","var(--late)"],over:["예산 초과","var(--late)"]}[level];
    const past=m.end<todayStr();
    // 총액 기준 = 권장 합계 + 채운 돈 − 지출 합계. 초과 항목은 항상 −초과.
    // 총액이 남으면 초과 안 한 항목에 필수(아래쪽)부터 배분하고, 그래도 남는 돈은 '채운 금액' 줄에 여유로 표시
    const base=rec+carrySum-spent,tot=base+filled,minus=tot<0;
    const alloc=new Map();let pool=Math.max(0,tot);
    for(let i=w.rows.length-1;i>=0;i--){const r=w.rows[i],room=(r.rec||0)-(r.spent||0);if(room<=0)continue;const give=Math.min(room,pool);alloc.set(i,give);pool-=give}
    // 항목 권장 한도를 다 채우고도 남는 돈(pool)
    const rows=w.rows.map((r,i)=>{const diff=(r.rec||0)-(r.spent||0),over=diff<0;
      const last=over?`<td class="over">−${num(-diff)}</td>`:past?`<td class="left">${num(diff)}</td>`:`<td class="${alloc.get(i)?"left":"zero"}">${num(alloc.get(i)||0)}</td>`;
      return`<tr><td>${r.icon?esc(r.icon)+" ":""}${esc(r.name)}</td><td>${num(r.rec)}</td><td class="${over?"over":""}">${num(r.spent)}</td>${last}</tr>`}).join("");
    const sumLast=minus?`<td class="over">−${num(-tot)}</td>`:`<td class="left">${num(tot)}</td>`;
    const gap=minus?-tot:0;
    const fillBox=`<div class="bd-fill-box${minus?"":" ok"}" data-wallet="${wid}">
        <div class="bd-fill-h"><b class="${base<0?"":"nz"}">${base<0?"초과 −"+won(-base):"총액 초과 없음"}</b><span class="${minus?"":"ok"}">${minus?won(gap)+" 부족":filled?"✓ 메우고 "+won(tot)+" 남음":"✓ 예산 안"}</span></div>
        ${fills.length?`<ul class="bd-fill-list">${fills.map(f=>`<li><span>${esc(f.code)}</span><b>+${won(f.amount)}</b>${f.byName?`<small>${esc(f.byName)}</small>`:""}${fdb&&!f.fixed?`<button type="button" class="btn del" data-act="fill-del" data-id="${esc(f.id)}" aria-label="삭제">×</button>`:""}</li>`).join("")}</ul>`:""}
        ${fdb?`<div class="bd-fill-add"><select data-f="code">${FILL_CODES.map(c=>`<option>${c}</option>`).join("")}</select><input type="text" inputmode="numeric" data-f="amt" placeholder="${gap>0?gap:"금액"}"><button type="button" class="btn pri" data-act="fill-add">확인</button></div>
        <p class="bd-foot">초과가 없어도 언제든 돈을 채워 넣을 수 있어요. 넣은 돈은 초과분부터 메우고, 남는 만큼 위의 가용 금액이 늘어요.${gap>0?" 금액을 비우고 확인을 누르면 부족분이 그대로 들어가요.":""}</p>`:`<p class="bd-foot">돈을 채워 넣으려면 일정표 웹에 로그인하세요.</p>`}
      </div>`;
    return`
      <div class="bd-h"><h2>${esc(w.title)}</h2><small>${md(m.start)} ~ ${md(m.end)}${past?" · 마감":" · "+esc(asOf)+" 기준"}</small></div>
      <div class="count lc bd-cards3">
        <div class="cd"><b class="${spent>0?"out":""}">${num(spent)}</b><span>쓴 돈<br>예산 ${num(w.budget)}${carrySum?`<br><em class="bd-plus">${carrySum<0?"−":"+"}이월 ${num(Math.abs(carrySum))}</em>`:""}${filled?`<br><em class="bd-plus">+채움 ${num(filled)}</em>`:""}</span></div>
        <div class="cd"><b class="${remain<0?"out":""}">${remain<0?"−"+num(-remain):num(remain)}</b><span>${past?"남긴 돈":(w.cardDue?`가용 금액<br>= 통장 ${num(w.bank)}<br>− 카드값 예정 ${num(w.cardDue)}`:"가용 금액<br>= 통장 잔액")}</span></div>
        <div class="cd main"><b>${past?Math.round(pct*100)+"%":num(perDay)}</b><span>${past?"예산 대비 사용":"하루 한도<br>"+left+"일 남음"}</span></div>
      </div>
      <div class="bd-badge" style="--lv:${LV[1]}">${LV[0]}</div>
      <div class="bd-prog" aria-hidden="true"><i class="bd-fill" style="width:${Math.min(100,pct*100).toFixed(1)}%;background:${LV[1]}"></i>${past?"":`<b class="bd-pace" style="left:${(elapsed/total*100).toFixed(1)}%"></b>`}<em style="left:70%"></em><em style="left:90%"></em></div>
      <div class="bd-prog-t"><span>${filled?"채운 돈 포함 ":"예산 "}${Math.round(pct*100)}% 사용</span><span>${past?total+"일 마감":"기간 "+Math.round(elapsed/total*100)+"% 경과 · "+elapsed+"일째"}</span></div>
      <table class="bd-table"><thead><tr><th>항목 <small>↓ 아래로 갈수록 필수</small></th><th>월 권장<small>원</small></th><th>${past?"지출":"현재 지출"}<small>원</small></th><th>${past?"결과":"남은 한도"}<small>${past?"원":"총액 기준 · 원"}</small></th></tr></thead>
      <tbody>${rows}${carrySum?`<tr class="bd-addrow"><td>↪ 이월·조정<small class="bd-carry">${carry.map(c=>esc(c.name)+" "+(c.amount<0?"−":"+")+num(Math.abs(c.amount))).join(" · ")}</small></td><td>${carrySum<0?"−":"+"}${num(Math.abs(carrySum))}</td><td></td><td></td></tr>`:""}${filled?`<tr class="bd-addrow"><td>💰 채운 금액</td><td>+${num(filled)}</td><td></td><td></td></tr>`:""}${pool>0&&!past?`<tr class="bd-free"><td>🆓 항목 밖 여유<small>어느 항목에 써도 되는 돈</small></td><td></td><td></td><td class="left">${num(pool)}</td></tr>`:""}<tr class="bd-sum"><td>합계</td><td>${num(rec+filled+carrySum)}</td><td class="${spent>rec+filled+carrySum?"over":""}">${num(spent)}</td>${sumLast}</tr></tbody></table>${fillBox}`;
  }
  function renderMonths(){
    const ms=DATA.months,m=ms[st.mi];
    const nav=`<div class="mon bd-mon"><button type="button" class="btn" data-act="m-prev" aria-label="이전 달"${st.mi<=0?" disabled":""}>‹</button><b>${md(m.start)} ~ ${md(m.end)}</b><button type="button" class="btn" data-act="m-next" aria-label="다음 달"${st.mi>=ms.length-1?" disabled":""}>›</button></div>`;
    const ph=m.placeholder?`<p class="bd-ph">🕓 새 달이 시작됐어요. 이번 달 내역은 아직 반영 전이라 지출이 0으로 보여요.</p>`:"";
    $(root,"#bd-living").innerHTML=nav+ph+wallet(m.living,m,"living");
    $(root,"#bd-allowance").innerHTML=wallet(m.allowance,m,"allowance");
    renderAcc();renderCards();renderReport();publishSummary();
  }

  // ───── 위젯용 요약 ─────
  // 아이폰 위젯이 보여 줄 숫자 몇 개만 추려서 (1) 화면에 알리고(앱이 받아 위젯에 넘김) (2) genesis_tasks/budget_widget 에 적어 둔다(위젯이 앱을 열지 않아도 읽게).
  // 가용 금액·하루 한도 계산은 위 wallet() 과 같은 식.
  let sumLast="",sumTimer=null;
  function summaryNow(){
    const t=todayStr(),m=DATA.months.find(x=>x.start<=t&&t<=x.end)||DATA.months[DATA.months.length-1];if(!m)return null;
    const W=wid=>{const w=m[wid]||{rows:[]},spent=w.rows.reduce((n,r)=>n+(r.spent||0),0),rec=w.rows.reduce((n,r)=>n+(r.rec||0),0);
      const carry=(w.carry||[]).reduce((n,c)=>n+(Number(c.amount)||0),0),filled=fillsOf(m,wid).reduce((n,f)=>n+(Number(f.amount)||0),0),bud=(w.budget||0)+filled+carry;
      const asOf=m.asOf||t,total=dayDiff(m.start,m.end)+1,elapsed=Math.min(total,Math.max(1,dayDiff(m.start,asOf)+1)),left=Math.max(0,total-elapsed),remain=bud-spent;
      return {left:remain,pct:bud?Math.round(spent/bud*100):0,today:left&&remain>0?Math.floor(remain/left/100)*100:0,days:left,net:rec+carry-spent}};
    const L=W("living"),A=W("allowance"),ym=nowYm();
    const sl=smsLive(),fold=smsFold();return {asOf:m.asOf||t,period:md(m.start)+"~"+md(m.end),end:m.end,fold,/* +1: 서버의 at 은 소수점이 잘려 폰 시각보다 살짝 이르다 → 같은 문자를 위젯이 두 번 빼지 않게 */ through:sl.reduce((n,x)=>Math.max(n,Number(x.at)+1),fold),tails:(DATA.sms&&DATA.sms.tails)||{},daysLeft:L.days,living:{left:L.left,pct:L.pct,today:L.today},allowance:{left:A.left,pct:A.pct,today:A.today},
      cardNext:cardMonthSum(ym),cardMonth:Number(ym.slice(5)),total:L.net+A.net};
  }
  function publishSummary(){
    clearTimeout(sumTimer);sumTimer=setTimeout(()=>{let sm=null;try{sm=summaryNow()}catch{}if(!sm)return;
      try{window.dispatchEvent(new CustomEvent("budget-summary",{detail:sm}))}catch{}
      const j=JSON.stringify(sm);if(!fdb||j===sumLast)return;sumLast=j;
      fdb.collection("genesis_tasks").doc("budget_widget").set({kind:"budget_widget",json:j,at:Date.now()}).catch(()=>{})},1500);
  }

  // ───── 월별 리포트 ─────
  // 달마다(21일~다음 달 20일) 항목별 지출을 권장액과 막대로 비교하고, 생활비·용돈 각각의 결과와 둘을 합친 총 결과(+남김 / −초과)를 보여 준다.
  // 따로 저장하는 값 없이 budget_data 의 달별 숫자와 메움·카드 기록에서 바로 계산한다.
  const fillsOf=(m,wid)=>((m[wid]||{}).fills||[]).concat(FILLS.concat(ADDS).filter(f=>f.month===m.key&&f.wallet===wid));
  const cardMonthSum=ym=>cardNames().reduce((n,c)=>{const a=(CACC[ym]||{})[c]||{};return n+(Number(a.base)||0)+cardTx().filter(t=>t.card===c).map(t=>cardPart(t,ym)).filter(x=>x&&x.at>(Number(a.since)||0)).reduce((k,x)=>k+x.amount,0)},0);
  function renderReport(){
    const el=$(root,"#bd-report");if(!el||!DATA)return;
    const ms=DATA.months,today=todayStr();
    if(st.ri==null){let i=-1;ms.forEach((m,k)=>{if(m.end<today)i=k});st.ri=i<0?ms.length-1:i}
    st.ri=Math.max(0,Math.min(ms.length-1,st.ri));
    const m=ms[st.ri],prev=ms[st.ri-1],past=m.end<today;
    const stat=wid=>{const w=m[wid]||{rows:[]},pw=prev&&prev[wid];
      const rec=w.rows.reduce((n,r)=>n+(r.rec||0),0),spent=w.rows.reduce((n,r)=>n+(r.spent||0),0),carry=(w.carry||[]).reduce((n,c)=>n+(Number(c.amount)||0),0);
      const filled=fillsOf(m,wid).reduce((n,f)=>n+(Number(f.amount)||0),0),pSpent=pw?pw.rows.reduce((n,r)=>n+(r.spent||0),0):null;
      return {w,pw,rec,spent,carry,filled,net:rec+carry-spent,pSpent}};
    const L=stat("living"),A=stat("allowance"),tot=L.net+A.net;
    const dlt=v=>v>0?`<span class="up">▲ ${num(v)}</span>`:v<0?`<span class="dn">▼ ${num(-v)}</span>`:`<span class="eq">–</span>`;
    const res=(v,un="")=>v<0?`<b class="over">−${num(-v)}${un}</b>`:`<b class="ok">+${num(v)}${un}</b>`;
    const word=v=>v<0?won(-v)+" 초과":won(v)+" 남김";
    const bars=S=>S.w.rows.filter(r=>(r.rec||0)||(r.spent||0)).map(r=>{const rec=r.rec||0,sp=r.spent||0,mx=Math.max(rec,sp)*1.15||1,pr=S.pw&&S.pw.rows.find(x=>x.name===r.name);
      return`<div class="bd-rbar${sp>rec?" o":""}"><div class="l"><b>${r.icon?esc(r.icon)+" ":""}${esc(r.name)}</b><span>${num(sp)} / ${num(rec)}${pr?" "+dlt(sp-(pr.spent||0)):""}</span></div><div class="t"><i style="width:${(sp/mx*100).toFixed(1)}%"></i>${rec?`<em style="left:${(rec/mx*100).toFixed(1)}%"></em>`:""}</div></div>`}).join("");
    const box=(S,title)=>`<div class="bd-rbox"><h3>${title} <small>검은 선이 권장액${S.pw?" · ▲▼ 지난달 대비":""}</small></h3>${bars(S)}
        <div class="bd-rsum"><span>지출 ${num(S.spent)} / 권장 ${num(S.rec)}${S.carry?` <small>이월 ${S.carry<0?"−":"+"}${num(Math.abs(S.carry))}</small>`:""}${S.pSpent!=null?` <small>지난달보다 ${S.spent-S.pSpent>0?"+":"−"}${num(Math.abs(S.spent-S.pSpent))}</small>`:""}</span>${res(S.net)}</div></div>`;
    const codes={};for(const wid of ["living","allowance"])for(const f of fillsOf(m,wid)){const c=f.code||"추가 금액";codes[c]=(codes[c]||0)+(Number(f.amount)||0)}
    const filledAll=L.filled+A.filled,card=cardMonthSum(m.key),mo=Number(m.key.slice(5));
    const chips=[filledAll?`메운 돈 ${num(filledAll)} (${Object.keys(codes).map(esc).join("·")})`:"메운 돈 없음",`${mo}월 사용 카드값 ${num(card)}`];
    if(past&&m.living&&m.living.balance!=null)chips.push(`마감 잔액 생활비 ${num(m.living.balance)}${m.allowance&&m.allowance.balance!=null?" · 용돈 "+num(m.allowance.balance):""}`);
    el.innerHTML=`<div class="bd-h"><h2>월별 리포트</h2><small>${past?"마감":"진행 중 · "+esc(m.asOf||today)+" 기준"}</small></div>
      <div class="mon bd-mon"><button type="button" class="btn" data-act="r-prev" aria-label="이전 달"${st.ri<=0?" disabled":""}>‹</button><b>${md(m.start)} ~ ${md(m.end)}</b><button type="button" class="btn" data-act="r-next" aria-label="다음 달"${st.ri>=ms.length-1?" disabled":""}>›</button></div>
      ${m.placeholder?`<p class="bd-ph">🕓 이 달 내역은 아직 반영 전이에요.</p>`:""}
      <div class="bd-rsay ${tot<0?"neg":""}"><span>생활비 ${word(L.net)} · 용돈 ${word(A.net)}</span><b>합쳐서 ${tot<0?"−":"+"}${won(Math.abs(tot))}</b><small>${tot<0?"권장보다 더 쓴 달":"권장 안에서 쓴 달"}${past?"":" (아직 진행 중)"}</small></div>
      ${box(L,"생활비")}${box(A,"용돈")}
      <div class="bd-rtot"><div><span>생활비</span>${res(L.net)}</div><div><span>용돈</span>${res(A.net)}</div><div class="t"><span>토탈</span>${res(tot,"원")}</div></div>
      <div class="bd-rchips">${chips.map(c=>`<span>${c}</span>`).join("")}</div>`;
  }

  // ───── 신용카드 (다음 달 낼 카드값) ─────
  // 카드 사용 구간은 매월 1일~말일. 그달 사용분 = 다음 달에 낼 카드값.
  // 사용 내역은 Claude 가 budget_data 의 cards.tx[{card,date,at?,amount,name?,inst?}] 로 쌓는다(취소는 음수, inst=할부 개월 수 → 달마다 나눠 잡음).
  // 선결제 등으로 숫자를 고치거나 0으로 돌리면 genesis_tasks/budget_card_acc 에 {달:{카드:{base,since}}} 로 저장 →
  // 그달 금액 = base + since 이후에 쓴 돈. 쌓아 둔 사용 내역은 건드리지 않는다.
  const cardNames=()=>(DATA.cards&&DATA.cards.names)||["삼성","농협","현대"];
  const cardTx=()=>((DATA.cards&&DATA.cards.tx)||[]).filter(t=>t&&t.date&&Number(t.amount));
  function cardPart(t,ym){const n=Number(t.inst)>1?Number(t.inst):1,k=monthsBetween(String(t.date).slice(0,7),ym);if(k<0||k>=n)return null;
    const at=k>0?parse(ym+"-01").getTime():(t.at?new Date(t.at).getTime():parse(t.date).getTime()+86399999);
    return {amount:Math.round(Number(t.amount)/n),at,inst:n>1?(k+1)+"/"+n:""}}
  function renderCards(){
    const el=$(root,"#bd-cards");if(!el||!DATA)return;
    const ae=document.activeElement;if(ae&&ae.tagName==="INPUT"&&el.contains(ae))return;
    const names=cardNames(),tx=cardTx(),cur=nowYm();
    const first=tx.reduce((a,t)=>String(t.date).slice(0,7)<a?String(t.date).slice(0,7):a,addYm(cur,-1));
    if(!st.cym||st.cym>cur||st.cym<first)st.cym=cur;
    const ym=st.cym,mo=k=>Number(k.slice(5))+"월";
    const parts=(c,k)=>tx.filter(t=>t.card===c).map(t=>cardPart(t,k)).filter(Boolean);
    const rec=(c,k)=>parts(c,k).reduce((n,x)=>n+x.amount,0);
    const total=(c,k)=>{const a=(CACC[k]||{})[c]||{};return (Number(a.base)||0)+parts(c,k).filter(x=>x.at>(Number(a.since)||0)).reduce((n,x)=>n+x.amount,0)};
    const sum=k=>names.reduce((n,c)=>n+total(c,k),0);
    const rows=names.map(c=>{const a=(CACC[ym]||{})[c],r=rec(c,ym),cnt=parts(c,ym).length;
      const ed=a&&a.since?(()=>{const d=new Date(Number(a.since));return " · ✎ "+(d.getMonth()+1)+"/"+d.getDate()+" 고침"})():"";
      return`<tr><td>${esc(c)}카드<small>${cnt?"기록된 사용 "+cnt+"건 · "+won(r):"기록된 사용 없음"}${ed}</small></td><td>${fdb?`<input type="text" inputmode="numeric" data-act="card-amt" data-code="${esc(c)}" value="${num(total(c,ym))}" aria-label="${esc(c)}카드 ${mo(ym)} 사용 금액">`:num(total(c,ym))}</td><td>${fdb?`<button type="button" class="btn" data-act="card-zero" data-code="${esc(c)}">0으로</button>`:""}</td></tr>`}).join("");
    const months=[];for(let k=first;k<=cur;k=addYm(k,1))months.push(k);
    const hist=`<table class="bd-accm"><thead><tr><th>사용한 달</th>${names.map(c=>`<th>${esc(c)}</th>`).join("")}<th>낼 돈</th></tr></thead><tbody>${months.map(k=>`<tr><td>${mo(k)} → ${mo(addYm(k,1))} 결제</td>${names.map(c=>{const v=total(c,k);return v?`<td>${big(v)}</td>`:`<td class="z">·</td>`}).join("")}<td><b>${big(sum(k))}</b></td></tr>`).join("")}</tbody></table>`;
    el.innerHTML=`<div class="bd-h"><h2>신용카드</h2><small>사용 구간 매월 1일 ~ 말일${DATA.cards&&DATA.cards.asOf?" · "+esc(DATA.cards.asOf)+" 기준":""}</small></div>
      <div class="mon bd-mon"><button type="button" class="btn" data-act="c-prev" aria-label="이전 달"${ym<=first?" disabled":""}>‹</button><b>${mo(ym)} 사용분</b><button type="button" class="btn" data-act="c-next" aria-label="다음 달"${ym>=cur?" disabled":""}>›</button></div>
      <div class="bd-net bd-cardsum"><span>${mo(addYm(ym,1))}에 낼 카드값 <small>= ${mo(ym)} 1일~말일 사용분</small></span><b>${won(sum(ym))}</b></div>
      <div class="bd-acc"><table class="bd-acc-t"><thead><tr><th>카드</th><th>${mo(ym)} 사용 누적 (원)</th><th></th></tr></thead><tbody>${rows}<tr class="sum"><td>합계</td><td>${num(sum(ym))}</td><td></td></tr></tbody></table>
        <div class="bd-acc-f"><small>${fdb?"선결제했으면 숫자를 눌러 줄이거나 0으로.<br>고친 뒤에 쓴 돈은 그 위에 다시 쌓여요.":"고치려면 일정표 웹에 로그인하세요."}</small>${fdb?`<button type="button" class="btn del" data-act="card-reset">전체 초기화</button>`:""}</div>
        <details class="bd-accd bd-cardd" ${st.cardOpen?"open":""}><summary>달별 카드값 보기</summary>${hist}</details></div>
      ${tx.length?"":`<p class="bd-foot">카드 사용 내역은 월요일 업데이트 때 Claude가 채워요. 그 전에도 숫자를 직접 넣어 둘 수 있어요.</p>`}`;
  }

  // ───── 메운 돈 누적 ─────
  // 달별 메움 기록(budget_fill 등)은 그대로 두고(고정), 종류별 누적만 따로 보여 준다.
  // 누적 숫자를 고치거나 0으로 돌리면 genesis_tasks/budget_fill_acc 에 {종류:{base,since}} 로 저장 →
  // 누적 = base + since 이후에 메운 돈. 달별 기록과 가용 금액 계산은 건드리지 않는다.
  function accEntries(){
    const out=[],startOf=k=>{const m=DATA.months.find(x=>x.key===k);return m?parse(m.start).getTime():0};
    for(const m of DATA.months)for(const wid of ["living","allowance"])for(const f of ((m[wid]||{}).fills||[]))out.push({month:m.key,code:f.code,amount:Number(f.amount)||0,at:f.at||startOf(m.key)});
    for(const f of FILLS.concat(ADDS))out.push({month:f.month,code:f.code,amount:Number(f.amount)||0,at:f.at||startOf(f.month)});
    return out.filter(e=>e.amount).map(e=>({...e,code:FILL_CODES.includes(e.code)?e.code:"기타"}));
  }
  function renderAcc(){
    const el=$(root,"#bd-acc");if(!el||!DATA)return;
    const ae=document.activeElement;if(ae&&ae.tagName==="INPUT"&&el.contains(ae))return;
    const es=accEntries(),keys=[...new Set(DATA.months.map(m=>m.key).concat(es.map(e=>e.month)))].filter(Boolean).sort();
    const mLabel=k=>Number(String(k).slice(5))+"월";
    const byM=(c,k)=>es.filter(e=>e.code===c&&e.month===k).reduce((n,e)=>n+e.amount,0);
    const total=c=>{const a=ACC[c]||{};return (Number(a.base)||0)+es.filter(e=>e.code===c&&e.at>(Number(a.since)||0)).reduce((n,e)=>n+e.amount,0)};
    const sum=FILL_CODES.reduce((n,c)=>n+total(c),0);
    const rows=FILL_CODES.map(c=>{const a=ACC[c],hist=keys.filter(k=>byM(c,k)).map(k=>mLabel(k)+" "+big(byM(c,k))).join(" · ");
      const ed=a&&a.since?(()=>{const d=new Date(Number(a.since));return " · ✎ "+(d.getMonth()+1)+"/"+d.getDate()+" 고침"})():"";
      return`<tr><td>${esc(c)}<small>${hist||"기록 없음"}${ed}</small></td><td>${fdb?`<input type="text" inputmode="numeric" data-act="acc-amt" data-code="${esc(c)}" value="${num(total(c))}" aria-label="${esc(c)} 누적 금액">`:num(total(c))}</td><td>${fdb?`<button type="button" class="btn" data-act="acc-zero" data-code="${esc(c)}">0으로</button>`:""}</td></tr>`}).join("");
    const used=keys.filter(k=>FILL_CODES.some(c=>byM(c,k)));
    const hist=used.length?`<table class="bd-accm"><thead><tr><th>달</th>${FILL_CODES.map(c=>`<th>${esc(c.replace("시뇽 비상자금","비상금").replace("야근 보너스","보너스"))}</th>`).join("")}</tr></thead><tbody>${used.map(k=>`<tr><td>${mLabel(k)} 21일~</td>${FILL_CODES.map(c=>{const v=byM(c,k);return v?`<td>${big(v)}</td>`:`<td class="z">·</td>`}).join("")}</tr>`).join("")}</tbody></table>`:`<p class="bd-foot">아직 메운 기록이 없어요.</p>`;
    el.innerHTML=`<div class="bd-h"><h2>메운 돈 누적</h2><small>생활비 + 용돈 합산</small></div>
      <div class="bd-acc"><table class="bd-acc-t"><thead><tr><th>종류</th><th>누적 금액 (원)</th><th></th></tr></thead><tbody>${rows}<tr class="sum"><td>합계</td><td>${num(sum)}</td><td></td></tr></tbody></table>
        <div class="bd-acc-f"><small>${fdb?"숫자를 눌러 바로 고칠 수 있어요.<br>고쳐도 달별 기록은 그대로 남아요.":"고치려면 일정표 웹에 로그인하세요."}</small>${fdb?`<button type="button" class="btn del" data-act="acc-reset">전체 초기화</button>`:""}</div>
        <details class="bd-accd" ${st.accOpen?"open":""}><summary>달별 기록 보기 (고정)</summary>${hist}</details></div>`;
  }

  function renderAll(){renderAssets();renderMonths()}

  window.initBudget=async function(el){
    root=el;
    let tab="book";try{const t=localStorage.getItem("bd-tab");if(["book","assets","monthly"].includes(t))tab=t}catch(e){}
    const tb=(k,n)=>`<button type="button" role="tab" data-bdtab="${k}" aria-selected="${k===tab}">${n}</button>`;
    el.innerHTML=`<div class="bd-tabs" role="tablist">${tb("book","가계부")}${tb("assets","내 자산")}${tb("monthly","월별 누적")}</div>
      <div class="bd-page" data-bdpage="book"${tab==="book"?"":" hidden"}><section class="bd" id="bd-living"></section><section class="bd" id="bd-allowance"></section></div>
      <div class="bd-page" data-bdpage="assets"${tab==="assets"?"":" hidden"}><section class="bd" id="bd-assets"></section></div>
      <div class="bd-page" data-bdpage="monthly"${tab==="monthly"?"":" hidden"}><section class="bd" id="bd-report"></section><section class="bd" id="bd-cards"></section><section class="bd" id="bd-acc"></section></div>
      <p class="note" id="bd-note">숫자는 Claude가 내역을 분석할 때마다 갱신합니다. 홍균·시뇽 둘만 볼 수 있어요.</p>`;
    el.addEventListener("click",e=>{const b=e.target.closest&&e.target.closest("[data-bdtab]");if(!b)return;const k=b.dataset.bdtab;
      el.querySelectorAll("[data-bdtab]").forEach(x=>x.setAttribute("aria-selected",x===b));el.querySelectorAll("[data-bdpage]").forEach(x=>x.hidden=x.dataset.bdpage!==k);
      try{localStorage.setItem("bd-tab",k)}catch(e){}window.scrollTo(0,0)});
    try{
      // 로그인이 확인된 뒤에 Firestore 에서 읽는다 (로그인 전에는 권한이 없어 읽히지 않음)
      const au=firebase.auth();
      await new Promise(res=>{let off=null,ok=false;off=au.onAuthStateChanged(u=>{if(!u||ok)return;ok=true;if(off)off();res()});if(ok&&off)off()});
      const u0=au.currentUser;DEMO=!!(u0&&DEMO_EMAILS.includes(String(u0.email||"").toLowerCase()));
      if(DEMO){
        if(!window.BUDGET_DEMO)await new Promise((res,rej)=>{const sc=document.createElement("script");sc.src=new URL("../budget/demo.js?v="+Date.now(),SRC||location.href).href;sc.onload=res;sc.onerror=()=>rej(new Error("체험 자료를 받지 못했습니다"));document.head.appendChild(sc)});
        DATA=window.BUDGET_DEMO();const nt=$(el,"#bd-note");if(nt)nt.textContent="체험용 화면입니다. 보이는 숫자는 모두 예시이고, 고친 내용은 저장되지 않습니다.";
      }else{
      const d=await firebase.firestore().collection("genesis_tasks").doc("budget_data").get();
      if(!d.exists)throw 0;DATA=JSON.parse(d.data().json)}}
    catch(e){const why=e===0?"자료 없음":(e&&e.code)||(e&&e.message)||"알 수 없음";el.innerHTML=`<p class="empty">가계부 데이터를 아직 불러오지 못했습니다.<br><small style="font-size:11px;opacity:.7">사유: ${esc(why)}</small></p>`;try{window.dispatchEvent(new CustomEvent("budget-load-failed",{detail:why}))}catch{}return}
    DATA.months.sort((a,b)=>a.start.localeCompare(b.start));
    // 21일이 지나 새 달이 됐는데 아직 내역이 안 들어왔으면, 같은 권장 금액으로 빈 달을 자동으로 만들어 보여 줌
    const fmtD=d=>d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());
    for(let guard=0;guard<24&&DATA.months[DATA.months.length-1].end<todayStr();guard++){
      const prev=DATA.months[DATA.months.length-1],e=parse(prev.end),s0=new Date(e.getFullYear(),e.getMonth(),e.getDate()+1),en=new Date(s0.getFullYear(),s0.getMonth()+1,20);
      const blank=w=>({title:w.title,budget:w.budget,balance:null,rows:w.rows.map(r=>({name:r.name,icon:r.icon,rec:r.rec,spent:0}))});
      DATA.months.push({key:fmtD(s0).slice(0,7),start:fmtD(s0),end:fmtD(en),asOf:todayStr(),placeholder:true,living:blank(prev.living),allowance:blank(prev.allowance)});
    }
    const cur=nowYm();st.simYm=cur>DATA.assets.baseMonth?cur:DATA.assets.baseMonth;
    st.mi=Math.max(0,DATA.months.findIndex(m=>m.start<=todayStr()&&todayStr()<=m.end));
    if(st.mi<0)st.mi=DATA.months.length-1;
    try{if(window.firebase&&firebase.apps&&firebase.apps.length){fdb=DEMO?memDb():firebase.firestore();const au=firebase.auth();fme=()=>{if(DEMO)return "체험";const u=au.currentUser;return u?(u.displayName||u.email||"").split(" ")[0]:""};
      fdb.collection("genesis_tasks").where("kind","in",["budget_fill","budget_add","budget_fill_acc","budget_card_acc","budget_sms"]).onSnapshot(q=>{const all=q.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(a.at||0)-(b.at||0));FILLS=all.filter(x=>x.kind==="budget_fill");ADDS=all.filter(x=>x.kind==="budget_add");ACC=(all.find(x=>x.kind==="budget_fill_acc")||{}).codes||{};CACC=(all.find(x=>x.kind==="budget_card_acc")||{}).months||{};SMS=all.filter(x=>x.kind==="budget_sms");applySms();renderMonths()})}}catch{}
    renderAll();
    el.addEventListener("toggle",e=>{if(e.target.classList&&e.target.classList.contains("bd-sim"))st.simOpen=e.target.open;if(e.target.classList&&e.target.classList.contains("bd-cardd"))st.cardOpen=e.target.open;else if(e.target.classList&&e.target.classList.contains("bd-accd"))st.accOpen=e.target.open},true);
    // 메운 돈 누적: 숫자 수정 · 0으로 · 전체 초기화 (달별 기록은 건드리지 않음)
    const accSave=async codes=>{ACC={...ACC,...codes};try{await fdb.collection("genesis_tasks").doc("budget_fill_acc").set({kind:"budget_fill_acc",codes,byName:fme(),at:Date.now()},{merge:true})}catch{}};
    // 신용카드: 그달 카드별 금액 수정 · 0으로 · 전체 초기화 (쌓아 둔 사용 내역은 건드리지 않음)
    const cardSave=async cards=>{const k=st.cym;CACC={...CACC,[k]:{...(CACC[k]||{}),...cards}};try{await fdb.collection("genesis_tasks").doc("budget_card_acc").set({kind:"budget_card_acc",months:{[k]:cards},byName:fme(),at:Date.now()},{merge:true})}catch{}};
    el.addEventListener("change",e=>{const t=e.target;if(!t.dataset||t.dataset.act!=="card-amt"||!fdb)return;const v=Math.round(Number(String(t.value).replace(/[^0-9]/g,""))||0);cardSave({[t.dataset.code]:{base:v,since:Date.now()}})});
    el.addEventListener("focusout",e=>{if(e.target.dataset&&e.target.dataset.act==="card-amt")setTimeout(renderCards,0)});
    el.addEventListener("click",e=>{const b=e.target.closest("button[data-act^=card-]");if(!b||!fdb)return;
      if(b.dataset.confirm!=="1"){b.dataset.confirm="1";b.textContent=b.dataset.act==="card-reset"?"전부 0으로?":"0으로?";b.classList.add("del");return}
      const now=Date.now(),cards={};for(const c of (b.dataset.act==="card-reset"?cardNames():[b.dataset.code]))cards[c]={base:0,since:now};
      cardSave(cards).then(renderCards);renderCards()});
    el.addEventListener("click",e=>{const b=e.target.closest("button[data-act=r-prev],button[data-act=r-next]");if(!b)return;st.ri+=b.dataset.act==="r-prev"?-1:1;renderReport()});
    el.addEventListener("click",e=>{const b=e.target.closest("button[data-act=c-prev],button[data-act=c-next]");if(!b)return;st.cym=addYm(st.cym,b.dataset.act==="c-prev"?-1:1);renderCards()});
    el.addEventListener("focusin",e=>{if(e.target.dataset&&/^(acc|card)-amt$/.test(e.target.dataset.act||""))e.target.select()});
    el.addEventListener("keydown",e=>{if(e.key==="Enter"&&e.target.dataset&&/^(acc|card)-amt$/.test(e.target.dataset.act||""))e.target.blur()});
    el.addEventListener("change",e=>{const t=e.target;if(!t.dataset||t.dataset.act!=="acc-amt"||!fdb)return;const v=Math.round(Number(String(t.value).replace(/[^0-9]/g,""))||0);accSave({[t.dataset.code]:{base:v,since:Date.now()}})});
    el.addEventListener("focusout",e=>{if(e.target.dataset&&e.target.dataset.act==="acc-amt")setTimeout(renderAcc,0)});
    el.addEventListener("click",e=>{const b=e.target.closest("button[data-act^=acc-]");if(!b||!fdb)return;
      if(b.dataset.confirm!=="1"){b.dataset.confirm="1";b.textContent=b.dataset.act==="acc-reset"?"전부 0으로?":"0으로?";b.classList.add("del");return}
      const now=Date.now(),codes={};for(const c of (b.dataset.act==="acc-reset"?FILL_CODES:[b.dataset.code]))codes[c]={base:0,since:now};
      accSave(codes).then(renderAcc);renderAcc()});
    (()=>{let drag=false;const bar=()=>el.querySelector("[data-act=hbar]");
      const setFrom=(ev)=>{const b=bar();if(!b||!SIM)return;const r=b.getBoundingClientRect(),now=totalsAt(SIM,Math.min(curIdx(),SIM.months.length-1));let v=(ev.clientX-r.left)/r.width*now.pay;v=Math.round(Math.max(0,Math.min(now.interest,v))/10000)*10000;st.housing=v;paintHousing($(root,"#bd-assets"),now,v)};
      el.addEventListener("pointerdown",ev=>{if(!ev.target.closest("[data-act=hbar]"))return;drag=true;ev.preventDefault();setFrom(ev)});
      el.addEventListener("pointermove",ev=>{if(drag)setFrom(ev)});
      window.addEventListener("pointerup",()=>{drag=false});window.addEventListener("pointercancel",()=>{drag=false});})();
    el.addEventListener("click",async e=>{const b=e.target.closest("button[data-act^=add-]");if(!b||!fdb)return;const m=DATA.months[st.mi];
      if(b.dataset.act==="add-del"){if(b.dataset.confirm!=="1"){b.dataset.confirm="1";b.textContent="삭제?";return}try{await fdb.collection("genesis_tasks").doc(b.dataset.id).delete()}catch{}return}
      const box=b.closest(".bd-add"),inp=box.querySelector("[data-f=add-amt]"),amt=Math.round(Number(String(inp.value).replace(/[^0-9]/g,""))||0);if(!amt)return;
      b.disabled=true;try{await fdb.collection("genesis_tasks").add({kind:"budget_add",month:m.key,wallet:box.dataset.wallet,amount:amt,byName:fme(),at:Date.now()})}catch{}b.disabled=false});
    el.addEventListener("click",async e=>{const b=e.target.closest("button[data-act^=fill-]");if(!b||!fdb)return;const box=b.closest(".bd-fill-box"),m=DATA.months[st.mi];
      if(b.dataset.act==="fill-del"){if(b.dataset.confirm!=="1"){b.dataset.confirm="1";b.textContent="삭제?";return}try{await fdb.collection("genesis_tasks").doc(b.dataset.id).delete()}catch{}return}
      const code=box.querySelector("[data-f=code]").value,inp=box.querySelector("[data-f=amt]");let amt=Math.round(Number(String(inp.value).replace(/[^0-9]/g,""))||0);
      if(!amt)amt=Number(inp.placeholder)||0;if(!amt)return;
      b.disabled=true;try{await fdb.collection("genesis_tasks").add({kind:"budget_fill",month:m.key,wallet:box.dataset.wallet,code,amount:amt,byName:fme(),at:Date.now()})}catch{}b.disabled=false});
    el.addEventListener("input",e=>{const t=e.target;if(t.dataset.act==="price"){const v=Number(t.value)*1e4;if(v>0){st.price=v;st.simPrice=null;renderAssets();$(root,"[data-act=price]").focus()}}
      if(t.dataset.act==="sim"&&/^\d{4}-\d{2}$/.test(t.value)){st.simYm=t.value;renderAssets()}
      if(t.dataset.act==="sim-price"){const v=Number(t.value)*1e4;if(v>0){st.simPrice=v;renderAssets();$(root,"[data-act=sim-price]").focus()}}});
    el.addEventListener("click",e=>{const b=e.target.closest("button[data-act]");if(!b)return;const a=b.dataset.act;
      if(a==="price-reset"){st.price=null;renderAssets()}
      else if(a==="sim-reset"){st.simYm=addYm(DATA.assets.baseMonth,curIdx());st.simPrice=null;st.simOpen=true;renderAssets()}
      else if(a==="m-prev"&&st.mi>0){st.mi--;renderMonths()}
      else if(a==="m-next"&&st.mi<DATA.months.length-1){st.mi++;renderMonths()}});
  };
})();
