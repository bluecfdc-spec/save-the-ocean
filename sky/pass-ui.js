/* 시즌 이용권 화면 — 오션럼블(game.js · index.html 2026-12-20)과 같은 구성을 탱크·스페이스에 (2026-12-20)
   · 오른쪽 위 이용권 메달: 숫자 = 남은 무료 등록, ∞ = 이용권 사용 중 → 누르면 결제 화면
   · 시작 화면 맨 아래 가로 이용권 버튼 ("Made with AI" 자리) → 누르면 결제 화면
   · 결제 화면: 시즌 · 가격 · 혜택 2줄 · 내 상태 · 구매 / 구매 복원 / 닫기 — 모든 줄 한 줄 맞춤(fitLines)
   · 색은 게임마다 다르게: 각 index.html 의 CSS 변수 --rp-*
   · tank/pass-ui.js 와 sky/pass-ui.js 는 같은 파일 (warmap.js 처럼) — 고치면 둘 다 고친다
   · 설정: window.RPASS_CFG = { medalIn: ['title', 'end'], barIn: 'title', barWidthOf: '#tabsStart', toast: fn } */
window.RPASS = (function () {
  'use strict';
  var CFG = window.RPASS_CFG || {}, $ = function (id) { return document.getElementById(id); };
  var FALLBACK = '₩3,900';
  var price = function () { return window.PASS ? PASS.price() : FALLBACK; };
  var LBX = function () { return window.LB; };
  function toast(msg) { if (CFG.toast) CFG.toast(msg); else { var el = $('toast'); if (el) { el.textContent = msg; el.classList.add('show'); setTimeout(function () { el.classList.remove('show'); }, 2800); } } }
  function inApp() { var L = LBX(); return !!(L && L.canPost() && window.AUTH && AUTH.user()); }

  var CSS = [
    '.rp-medal { position: absolute; top: max(10px, env(safe-area-inset-top)); right: 10px; z-index: 30; width: 40px; height: 40px; padding: 0; border-radius: 50%; border: 2px solid var(--rp-gold); background: var(--rp-medal-bg); box-shadow: inset 0 0 0 2px var(--rp-deep), inset 0 0 0 3px var(--rp-gold-dim), 0 2px 4px rgba(0,0,0,.55), 0 0 10px rgba(255,200,80,.35); font-size: 19px; line-height: 36px; color: #fff; cursor: pointer; -webkit-tap-highlight-color: transparent; }',
    '.rp-medal:active { transform: scale(.92); }',
    '.rp-medal .pm-badge { position: absolute; right: -5px; bottom: -4px; min-width: 18px; height: 18px; padding: 0 4px; box-sizing: border-box; border-radius: 9px; border: 1.5px solid #fff; background: var(--rp-badge); color: #fff; font: 800 11px/15px system-ui, sans-serif; text-align: center; box-shadow: 0 1px 3px rgba(0,0,0,.6); }',
    '.rp-medal.zero .pm-badge { background: linear-gradient(#ff6a5a, #c4271a); }',
    '.rp-medal.has .pm-badge { background: linear-gradient(#ffe08a, #d69a1c); color: #3a2400; font-size: 13px; }',
    '.rp-bar { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; width: min(100%, 440px); height: 42px; box-sizing: border-box; padding: 0 6px 0 12px; border-radius: 12px; border: 2px solid var(--rp-gold); background: var(--rp-bar-bg); box-shadow: inset 0 0 0 1px var(--rp-deep), 0 0 14px rgba(255,200,80,.28); color: #fff; font-family: system-ui, sans-serif; cursor: pointer; white-space: nowrap; overflow: hidden; -webkit-tap-highlight-color: transparent; }',
    '.rp-bar .pbr-ic { font-size: 18px; }',
    '.rp-bar .pbr-t { font-weight: 800; font-size: 14px; color: #ffe39a; }',
    '.rp-bar .pbr-m { flex: 1 1 auto; min-width: 0; font-size: 12px; color: var(--rp-soft); text-align: left; overflow: hidden; }',
    '.rp-bar .pbr-p { flex: 0 0 auto; height: 30px; line-height: 30px; padding: 0 12px; border-radius: 8px; background: linear-gradient(#ffc045, #d97a0c); color: #fff; font: 900 14px/30px "Orbitron", system-ui, sans-serif; text-shadow: 0 1px 0 #6a3500; box-shadow: 0 2px 0 #6a3500; }',
    '.rp-bar.has .pbr-p { background: linear-gradient(#3fd98a, #12904f); box-shadow: 0 2px 0 #0a4a28; font-family: system-ui, sans-serif; font-size: 12px; text-shadow: none; }',
    '.rp-bar:active { transform: translateY(1px); }',
    '.war-pick { display: block; align-self: center; width: max-content; max-width: 100%; margin: 7px auto 0; padding: 3px 16px; box-sizing: border-box; border-radius: 999px; border: 1.5px solid var(--rp-gold); background: var(--rp-plate); box-shadow: inset 0 0 0 1px var(--rp-deep), 0 0 10px rgba(255,200,80,.25); font: 800 11.5px system-ui, sans-serif; color: #ffe39a; letter-spacing: .04em; white-space: nowrap; text-align: center; }',
    '#rpBox { position: fixed; inset: 0; z-index: 90; display: none; align-items: center; justify-content: center; background: rgba(2,6,12,.85); padding: 14px; box-sizing: border-box; font-family: system-ui, sans-serif; }',
    '#rpBox.show { display: flex; }',
    '#rpBox .rp-card { width: min(100%, 340px); max-height: 100%; overflow-y: auto; box-sizing: border-box; background: var(--rp-card); border: 2px solid var(--rp-gold-hi); border-radius: 18px; padding: 18px 16px 14px; text-align: center; color: #fff; box-shadow: inset 0 0 0 2px var(--rp-deep), inset 0 0 0 3px var(--rp-gold-dim), 0 0 30px rgba(255,215,122,.27); }',
    '#rpBox .fit { white-space: nowrap; overflow: hidden; }',
    '#rpBox .pb-badge { font-size: 46px; line-height: 1; }',
    '#rpBox h3 { margin: 6px 0 2px; font: 400 22px var(--rp-font); color: var(--rp-gold-hi); }',
    '#rpBox .pb-season { font-size: 13px; color: var(--rp-soft); }',
    '#rpBox .pb-price { font: 900 40px "Orbitron", system-ui, sans-serif; color: #fff; margin: 10px 0 4px; text-shadow: 0 0 14px var(--rp-glow); }',
    '#rpBox .pb-once { font-weight: 700; font-size: 12px; color: #ffe7a8; }',
    '#rpBox ul { list-style: none; padding: 0; margin: 10px 0 6px; text-align: left; font-size: 14px; color: #f1f6ff; }',
    '#rpBox li { padding: 7px 10px; margin: 5px 0; border-radius: 10px; background: var(--rp-li); }',
    '#rpBox li b { color: #7dffb0; margin-right: 6px; }',
    '#rpBox .pb-stat { font-size: 12px; font-weight: 700; color: var(--rp-stat); margin: 2px 0 10px; }',
    '#rpBox button { -webkit-tap-highlight-color: transparent; cursor: pointer; }',
    '#rpBox .pb-buy { display: block; width: 100%; border: 2px solid var(--rp-gold-hi); border-radius: 14px; padding: 13px 10px; background: linear-gradient(#ffb02e, #d0700a); box-shadow: 0 5px 0 #6a3500, 0 0 18px rgba(255,176,46,.4); color: #fff; font: 400 20px var(--rp-font); text-shadow: 0 2px 0 #6a3500; }',
    '#rpBox .pb-buy:disabled { filter: grayscale(.4) brightness(.85); }',
    '#rpBox .pb-buy:active { transform: translateY(2px); }',
    '#rpBox .pb-row { display: flex; gap: 8px; margin-top: 12px; }',
    '#rpBox .pb-row button { flex: 1; min-width: 0; padding: 9px 6px; border-radius: 10px; border: 1.5px solid var(--rp-gold-dim); background: rgba(255,255,255,.08); color: #f1f6ff; font: 700 14px system-ui, sans-serif; }',
    '#rpBox .pb-row .red { border-color: #ff8a7a; background: rgba(200,50,40,.35); }',
    '#rpBox .pb-fine { font-size: 11px; color: var(--rp-dim); margin-top: 10px; }',
    '#rpBox .pb-demo { font-size: 12px; color: #ffcf6e; background: rgba(255,176,46,.14); border-radius: 8px; padding: 5px 8px; margin-bottom: 8px; display: none; }',
    '#rpBox.demo .pb-demo { display: block; }'
  ].join('\n');

  function el(html) { var d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstChild; }
  // 한 줄 맞춤: 줄 안 넘치게 글씨를 조금씩 줄인다 (한 단어가 다음 줄로 떨어지지 않게) — 오션럼블 fitLines 와 같음
  function fitLines(root) {
    root.querySelectorAll('.fit').forEach(function (e) {
      e.style.fontSize = ''; var fs = parseFloat(getComputedStyle(e).fontSize), n = 0;
      while (e.scrollWidth > e.clientWidth + 1 && fs > 9 && n++ < 30) { fs -= 0.5; e.style.fontSize = fs + 'px'; }
    });
  }
  function statusLine() {
    var L = LBX(); if (!L) return '';
    var st = L.status();
    if (!inApp()) return '무료 등록 ' + L.FREE + '회 · 앱에서';
    if (st.kind === 'pass') return '이용권 사용 중 · ' + st.end + '까지';
    if (st.kind === 'free') return '무료 등록 ' + st.left + '/' + st.total + '회 남음';
    return '무료 등록을 다 썼어요';
  }

  var box, buyB, afterPass = null, medals = [], bars = [];
  function open(then) {
    var L = LBX(); if (!L) return;
    afterPass = then || null;
    var live = !!(window.PASS && PASS.available()), si = L.seasonInfo(), p = price();
    box.classList.toggle('demo', !live);
    $('rpSeason').textContent = '시즌 ' + si.n + ' · ' + si.end + '까지';
    $('rpPrice').textContent = p;
    $('rpStat').textContent = statusLine();
    var has = L.hasPass();
    buyB.disabled = has; buyB.textContent = has ? '이용권 사용 중 · ' + si.end + '까지' : p + ' 구매';
    $('rpRestore').style.display = live ? '' : 'none';
    box.classList.add('show');
    fitLines(box);
  }
  function close() { box.classList.remove('show'); afterPass = null; render(); if (CFG.onChange) try { CFG.onChange(); } catch (e) { } }
  var PASS_ERR = { web: '앱에서만 살 수 있어요.', 'no-product': '스토어 상품을 불러오지 못했어요. 잠시 후 다시 해 주세요.', verify: '결제는 됐는데 확인이 늦어지고 있어요. 잠시 뒤 구매 복원을 눌러 주세요.', login: '먼저 로그인해 주세요.', error: '결제가 완료되지 않았어요.' };

  function render() {
    var L = LBX(); if (!L || !box) return;
    var st = L.status(), app = inApp();
    var has = app && st.kind === 'pass', left = !app ? L.FREE : st.kind === 'free' ? st.left : 0;
    medals.forEach(function (m) {
      m.querySelector('.pm-badge').textContent = has ? '∞' : String(left);
      m.classList.toggle('has', has); m.classList.toggle('zero', !has && left <= 0);
      m.setAttribute('aria-label', has ? '이용권 사용 중' : statusLine());
    });
    var wref = CFG.barWidthOf && document.querySelector(CFG.barWidthOf);
    bars.forEach(function (b) {
      b.querySelector('.pbr-t').textContent = has ? '이용권 사용 중' : '시즌 이용권';
      var m = b.querySelector('.pbr-m'); m.textContent = has ? '' : '기록 등록 무제한';
      b.querySelector('.pbr-p').textContent = has ? st.end + '까지' : price();
      b.classList.toggle('has', has);
      if (wref && wref.offsetWidth) b.style.width = wref.offsetWidth + 'px';
      m.style.display = ''; if (m.scrollWidth > m.clientWidth + 1) m.style.display = 'none';   // 다 안 들어가면 가운데 글은 숨김 (잘린 글자 안 보이게)
    });
  }

  function init() {
    var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    box = el('<div id="rpBox" role="dialog" aria-modal="true"><div class="rp-card">' +
      '<div class="pb-demo fit">보기용 화면 · 결제는 앱에서</div>' +
      '<div class="pb-badge">🎫</div>' +
      '<h3 class="fit">시즌 이용권</h3>' +
      '<div class="pb-season fit" id="rpSeason"></div>' +
      '<div class="pb-price"><span id="rpPrice">' + FALLBACK + '</span></div>' +
      '<div class="pb-once fit">한 번 결제 · 자동 결제 없음</div>' +
      '<ul><li class="fit"><b>✓</b><span>기록 등록 무제한</span></li><li class="fit"><b>✓</b><span>TOP 10·점령전 바로 반영</span></li></ul>' +
      '<div class="pb-stat fit" id="rpStat"></div>' +
      '<button type="button" class="pb-buy fit" id="rpBuy"></button>' +
      '<div class="pb-row"><button type="button" class="fit" id="rpRestore">구매 복원</button><button type="button" class="red fit" id="rpClose">닫기</button></div>' +
      '<div class="pb-fine fit">시즌이 끝나면 만료 · 다음 시즌은 새로 구매</div>' +
      '</div></div>');
    document.body.appendChild(box);
    buyB = $('rpBuy');
    box.addEventListener('click', function (e) { if (e.target === box) close(); });
    $('rpClose').addEventListener('click', close);
    buyB.addEventListener('click', function () {
      if (!window.PASS || !PASS.available()) { toast('보기용이라 결제되지 않아요'); return; }
      buyB.disabled = true; buyB.textContent = '결제 중…';
      PASS.buy().then(function (r) {
        buyB.disabled = false; buyB.textContent = price() + ' 구매';
        if (r.ok) { var next = afterPass; close(); toast('🎫 이용권이 생겼어요! ' + LB.seasonInfo().end + '까지 무제한'); if (next) next(); }
        else if (r.reason !== 'cancelled') toast(PASS_ERR[r.reason] || PASS_ERR.error);
      });
    });
    $('rpRestore').addEventListener('click', function (e) {
      var b = e.currentTarget; b.disabled = true;
      PASS.restore().then(function (r) {
        b.disabled = false;
        toast(r.ok && r.found ? '구매 내역을 복원했어요!' : r.ok ? '복원할 구매 내역이 없어요.' : '결제가 완료되지 않았어요.');
        if (LB.hasPass()) { var next = afterPass; close(); if (next) next(); } else open(afterPass);
      });
    });
    (CFG.medalIn || []).forEach(function (id) {
      var host = $(id); if (!host) return;
      var m = el('<button type="button" class="rp-medal" aria-label="시즌 이용권">🎫<span class="pm-badge">3</span></button>');
      m.addEventListener('click', function (e) { e.stopPropagation(); open(null); });
      host.appendChild(m); medals.push(m);
    });
    var bh = CFG.barIn && $(CFG.barIn);
    if (bh) {
      var b = el('<button type="button" class="rp-bar"><span class="pbr-ic">🎫</span><span class="pbr-t">시즌 이용권</span><span class="pbr-m">기록 등록 무제한</span><span class="pbr-p">' + FALLBACK + '</span></button>');
      b.addEventListener('click', function () { open(null); });
      var credit = bh.querySelector('.credit');
      if (credit) credit.replaceWith(b); else bh.appendChild(b);
      bars.push(b);
    }
    render();
    if (window.WARMAP) { WARMAP.repaint(); setTimeout(WARMAP.repaint, 500); }   // 아래 버튼이 들어와 게시판 칸이 줄었으니 지도를 다시 맞춘다
    window.addEventListener('resize', render);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(render);
    setTimeout(render, 400); setTimeout(render, 1500);
    setInterval(function () { if (!document.hidden) render(); }, 3000);
    if (window.AUTH && AUTH.ready) AUTH.ready.then(function () { setTimeout(render, 300); });
    if (new URLSearchParams(location.search).get('preview') === 'pass') setTimeout(function () { open(null); }, 600);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  return { open: open, render: render, price: price };
})();
