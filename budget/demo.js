// 체험 계정(앱 심사용)에 보여 주는 예시 가계부. 실제 숫자와 아무 관계 없는 지어낸 값이며, 날짜는 오늘 기준으로 만든다.
window.BUDGET_DEMO=function(){
  const pad=n=>String(n).padStart(2,"0"),f=d=>d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());
  const now=new Date(),t=new Date(now.getFullYear(),now.getMonth(),now.getDate());
  const s1=t.getDate()>=21?new Date(t.getFullYear(),t.getMonth(),21):new Date(t.getFullYear(),t.getMonth()-1,21);
  const e1=new Date(s1.getFullYear(),s1.getMonth()+1,20),s0=new Date(s1.getFullYear(),s1.getMonth()-1,21),e0=new Date(s1.getFullYear(),s1.getMonth(),20);
  const ago=n=>f(new Date(t.getFullYear(),t.getMonth(),t.getDate()-n));
  const rows=a=>a.map(([name,icon,rec,spent])=>({name,icon,rec,spent}));
  const month=(s,e,asOf,L,A,lb,ab,fills)=>({key:f(s).slice(0,7),start:f(s),end:f(e),asOf,
    living:{title:"생활비",budget:1000000,balance:lb,rows:rows(L),fills:[]},
    allowance:{title:"용돈",budget:400000,balance:ab,rows:rows(A),fills:fills||[]}});
  return {
    assets:{baseMonth:f(t).slice(0,7),apt:{name:"아파트",purchase:480000000,price:600000000},housingCost:800000,
      loans:[{bank:"예시은행",type:"주택담보대출",group:"mortgage",rate:4.1,balance:310000000,monthlyPayment:1650000},
             {bank:"예시캐피탈",type:"자동차 할부",group:"installment",rate:5.9,balance:12000000,monthlyPayment:420000}],otherDebts:[]},
    months:[
      month(s0,e0,f(e0),
        [["배달·외식","🍜",150000,188000],["카페·간식","☕",80000,95000],["생활용품","🧻",70000,48000],["장보기","🛒",450000,402000],["주유비","⛽",250000,231000]],
        [["취미","🎮",100000,173000],["술자리","🍺",100000,148000],["식사·외식·편의점","🍱",100000,82000],["구독·주차·예비비","📦",30000,21000],["교통","🚌",70000,66000]],
        36000,0,[{code:"할부",amount:90000}]),
      month(s1,e1,f(t),
        [["배달·외식","🍜",150000,96000],["카페·간식","☕",80000,41000],["생활용품","🧻",70000,22000],["장보기","🛒",450000,268000],["주유비","⛽",250000,120000]],
        [["취미","🎮",100000,64000],["술자리","🍺",100000,52000],["식사·외식·편의점","🍱",100000,47000],["구독·주차·예비비","📦",30000,9900],["교통","🚌",70000,70000]],
        null,null)],
    cards:{asOf:f(t),tx:[{card:"현대",date:ago(1),amount:18500,name:"예시 마트"},{card:"삼성",date:ago(3),amount:120000,inst:3,name:"예시 가전"},{card:"농협",date:ago(6),amount:32000,name:"예시 주유소"}]}
  };
};
