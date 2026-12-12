/* 스페이스럼블 앱: 기록 올리기 · 내 정보 — 탱크럼블 tui.js 를 그대로 본뜸 (2026-12-12)
   · 웹: 이 파일은 아무것도 안 함 (index.html 의 showRank 가 '📱 기록 등록은 앱에서' 를 보여 줌)
   · 앱: Apple/Google 로그인 → 닉네임·국기·세력 → 무료 3회 → 다 쓰면 시즌 이용권 → 등록
   · 데이터: slb.js (sp_ 컬렉션) · 로그인: auth.js · 결제: pass.js(앱만)
   · 기록은 1/100초 단위 정수 (45.32초 = 4532). 게임은 끝날 때 SR_RANK.onEnd(기록) 만 부른다
   · 순위판 탭은 index.html 이 그린다 (여기서는 내 정보 줄만) */
window.SR_RANK = (function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); }, t = LB.t, num = LB.num, sec = LB.sec;
  var PRICE = function () { return window.PASS ? PASS.price() : '₩2,900'; };
  var last = { score: 0, date: '', done: true }, toastT = 0;
  function toast(msg) { var el = $('toast'); el.textContent = msg; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(function () { el.classList.remove('show'); }, 2800); }
  var needLogin = function () { return !!(window.AUTH && AUTH.required() && !AUTH.user()); };
  function statusText() {
    var st = LB.status();
    if (st.kind === 'pass') return '🎫 시즌 이용권 사용 중 · ' + st.end + '까지 무제한 등록';
    if (st.kind === 'free') return '무료 등록 ' + st.left + '회 남음 (' + st.total + '회 중)';
    if (st.kind === 'none') return '무료 3회를 다 썼어요 · 시즌 이용권 ' + PRICE() + '이면 이번 시즌 무제한';
    return '📱 기록 등록은 앱에서 할 수 있어요';
  }
  function profHtml(p) { var f = p && LB.facById(p.faction); return p && f ? '<span>' + LB.flagImg(p.flag) + '</span><b>' + LB.escape(p.name) + '</b><span class="pf-fac" style="--fc:' + f.color + '"><img src="' + f.icon + '" alt="">' + f.name + '</span>' : ''; }

  // ───────── 끝 화면: 기록 올리기 ─────────
  function renderReg() {
    var p = LB.profile(), app = LB.canPost(), zero = !(last.score > 0);
    $('profLine').innerHTML = app ? profHtml(p) : '';
    $('profEdit').style.display = app && p ? '' : 'none';
    var regBtn = $('regBtn'), note = $('regNote');
    regBtn.style.display = last.done || !app ? 'none' : '';
    if (!app) { note.textContent = '📱 기록 등록은 앱에서 할 수 있어요'; return; }
    if (last.done || !needLogin()) $('loginBtn').style.display = 'none';
    var st = LB.status();
    regBtn.disabled = zero || !LB.ready || !!last.busy;
    regBtn.textContent = st.kind === 'none' && !needLogin() ? '🎫 시즌 이용권 ' + PRICE() : '🎖 기록 올리기';
    note.textContent = last.done ? '' : !LB.ready ? '인터넷에 연결되면 기록을 올릴 수 있어요.' : zero ? '0초는 올릴 수 없어요.' : needLogin() ? '로그인하면 무료로 ' + LB.FREE + '회 올릴 수 있어요' : statusText();
  }
  function onEnd(score) {
    last = { score: Math.max(0, score | 0), date: LB.formatToday(), done: false };
    $('regBox').hidden = false;
    $('loginBtn').style.display = 'none';
    $('recordMsg').textContent = LB.ready ? '순위 확인 중…' : '';
    renderReg();
    if (!LB.ready) return;
    var cur = last;
    LB.rank(cur.score).then(function (n) {
      if (cur !== last) return;
      if (!cur.done && !cur.msg) $('recordMsg').textContent = n ? '이번 시즌 ' + num(n) + '등 기록이에요!' : '';
    });
  }
  var ERR = { cooldown: '기록은 20초에 한 번만 올릴 수 있어요. 잠시 후 다시 해 주세요.', denied: '서버가 기록을 받지 않았어요. 잠시 후 다시 해 주세요.', offline: '인터넷 연결을 확인하고 다시 해 주세요.', timeout: '인터넷 연결을 확인하고 다시 해 주세요.', zero: '0초는 올릴 수 없어요.', max: '기록이 너무 커서 올릴 수 없어요.' };
  function doSubmit() {
    var cur = last; if (cur.done || cur.busy) return;
    cur.busy = true; $('regBtn').disabled = true; $('regBtn').textContent = '등록 중…';
    LB.submit(cur.score, cur.date).then(function (r) {
      cur.busy = false;
      if (r.ok) {
        cur.done = true; var f = LB.facById(LB.profile().faction);
        cur.msg = '✅ 등록 완료! ' + (f ? f.name : '') + ' +' + sec(cur.score) + '초' + (r.best ? ' 이번 시즌 내 최고 기록도 갱신했어요.' : '');
        $('recordMsg').textContent = cur.msg; renderReg();
        return LB.me().then(function (x) { if (x && x.rank) $('recordMsg').textContent = cur.msg + ' 지금 전체 ' + num(x.rank) + '등!'; });
      }
      renderReg();
      if (r.reason === 'login') { $('regBtn').click(); return; }
      if (r.reason === 'no-profile') { openProfile(doSubmit); return; }
      if (r.reason === 'limit') { buyPass(doSubmit); return; }
      toast(ERR[r.reason] || '등록에 실패했어요. 잠시 후 다시 해 주세요.');
    });
  }
  var PASS_ERR = { web: '앱에서만 살 수 있어요.', 'no-product': '스토어 상품을 불러오지 못했어요. 잠시 후 다시 해 주세요.', verify: '결제는 됐는데 확인이 늦어지고 있어요. 잠시 뒤 내 정보 → 구매 복원을 눌러 주세요.', login: '먼저 로그인해 주세요.', error: '결제가 완료되지 않았어요.' };
  function buyPass(then) {
    if (!window.PASS || !PASS.available()) { toast('앱에서만 구매할 수 있어요.'); return; }
    $('regBtn').disabled = true; $('regBtn').textContent = '결제 중…';
    PASS.buy().then(function (r) {
      renderReg();
      if (r.ok) { toast('🎫 이용권이 생겼어요! ' + LB.seasonInfo().end + '까지 무제한'); if (then) then(); }
      else if (r.reason !== 'cancelled') toast(PASS_ERR[r.reason] || PASS_ERR.error);
    });
  }
  function afterLogin() {
    $('loginBtn').style.display = 'none'; $('regNote').textContent = '불러오는 중…';
    LB.loadAccount().then(function () { renderReg(); var p = LB.profile(); if (p && p.server) doSubmit(); else openProfile(doSubmit); });
  }

  // ───────── 내 정보 (닉네임 · 국기 · 세력) ─────────
  var draft = null, afterProfile = null, delArmed = 0;
  function showNameErr(code) { var e = $('profErr'); e.textContent = code ? ({ 'name-empty': '닉네임을 입력해 주세요.', 'name-space': '닉네임에 띄어쓰기는 쓸 수 없어요.', 'name-chars': '한글·영어·숫자만 쓸 수 있어요. (특수문자·이모지 안 돼요)', 'name-jamo': 'ㄱ, ㅏ 같은 낱자는 쓸 수 없어요. 완성된 글자로 써 주세요.', 'name-short': '닉네임은 2자 이상이어야 해요.', 'name-long': '닉네임은 8자까지예요.', 'name-admin': '운영자로 오해할 수 있는 이름은 쓸 수 없어요.', 'name-bad': '쓸 수 없는 말이 들어 있어요.', 'name-taken': '이미 다른 사람이 쓰는 닉네임이에요. 다른 이름을 골라 주세요.' }[code] || code) : ''; e.style.display = code ? '' : 'none'; }
  function curFac() { var f = LB.facByKey(localStorage.getItem('tank_fac') || 'solar'); return f ? f.id : 3; }
  function openProfile(then) {
    var p = LB.profile() || {}; afterProfile = then || null;
    draft = { flag: p.flag || '', faction: p.faction || curFac() };
    $('profName').value = p.name || ''; showNameErr('');
    $('flagGrid').innerHTML = LB.FLAGS.map(function (c) { return '<button type="button" data-c="' + c + '"' + (c === draft.flag ? ' class="on"' : '') + '>' + LB.flagImg(c) + '</button>'; }).join('');
    $('facGrid').innerHTML = LB.FACTIONS.map(function (f) { return '<button type="button" data-f="' + f.id + '"' + (f.id === draft.faction ? ' class="on"' : '') + ' style="--fc:' + f.color + '"><img src="' + f.icon + '" alt="">' + f.name + '</button>'; }).join('');
    var inApp = LB.canPost() && !!AUTH.user();
    $('profStat').textContent = inApp ? statusText() : ''; $('profStat').style.display = inApp ? '' : 'none';
    $('passRestore').style.display = inApp && window.PASS && PASS.available() && !LB.hasPass() ? '' : 'none';
    delArmed = 0; $('acctDelete').textContent = '계정 삭제'; $('acctDelete').style.display = inApp ? '' : 'none';
    $('profile').classList.remove('hidden');
  }
  // 시작 화면에서 세력을 바꾸면 내 정보의 세력도 같이 (오션럼블과 같음 — 세력은 언제든 바꿀 수 있음)
  function syncFac(key) { var f = LB.facByKey(key), p = LB.profile(); if (f && p && p.server && p.faction !== f.id) LB.saveProfile(Object.assign({}, p, { faction: f.id })); }

  document.addEventListener('DOMContentLoaded', function () {
    $('regBtn').addEventListener('click', function () {
      if (needLogin()) { var pv = AUTH.provider(); $('loginBtn').textContent = pv === 'apple' ? ' Apple로 로그인' : 'G  Google로 로그인'; $('loginBtn').className = 'btn login ' + pv; $('loginBtn').style.display = ''; $('regBtn').style.display = 'none'; return; }
      var p = LB.profile(); if (p && p.server) doSubmit(); else openProfile(doSubmit);
    });
    $('loginBtn').addEventListener('click', function () {
      var b = $('loginBtn'); b.disabled = true;
      AUTH.signIn().then(function (r) { b.disabled = false; if (r.ok) afterLogin(); else toast('로그인이 취소되었거나 실패했어요.'); });
    });
    $('profEdit').addEventListener('click', function () { openProfile(null); });
    $('rankProf').addEventListener('click', function () { openProfile(null); });
    $('flagGrid').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; draft.flag = b.dataset.c; $('flagGrid').querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); }); });
    $('facGrid').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; draft.faction = Number(b.dataset.f); $('facGrid').querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); }); });
    $('profName').addEventListener('input', function () { var v = $('profName').value.trim(); showNameErr(v ? LB.checkName(v) : ''); });
    $('profCancel').addEventListener('click', function () { $('profile').classList.add('hidden'); afterProfile = null; });
    $('profOk').addEventListener('click', function () {
      var name = $('profName').value.trim(), ok = $('profOk');
      if (!name) { showNameErr('name-empty'); return; }
      var bad = LB.checkName(name); if (bad) { showNameErr(bad); return; }
      if (!draft.flag) { toast('국기를 골라 주세요.'); return; }
      ok.disabled = true; ok.textContent = '저장 중…';
      LB.saveProfile({ name: name, flag: draft.flag, faction: draft.faction }).then(function (r) {
        ok.disabled = false; ok.textContent = '저장';
        if (!r.ok) { if (/^name-/.test(r.reason)) showNameErr(r.reason); else toast(r.reason === 'flag' ? '국기를 골라 주세요.' : '인터넷 연결을 확인하고 다시 해 주세요.'); return; }
        var f = LB.facById(draft.faction); if (f) { try { localStorage.setItem('tank_fac', f.key); } catch (e) { } if (window.setFac) window.setFac(f.key); }
        $('profile').classList.add('hidden'); renderReg(); renderRankProf();
        var next = afterProfile; afterProfile = null; if (next) next();
      });
    });
    $('passRestore').addEventListener('click', function () {
      var b = $('passRestore'); b.disabled = true;
      PASS.restore().then(function (r) { b.disabled = false; toast(r.ok && r.found ? '구매 내역을 복원했어요!' : r.ok ? '복원할 구매 내역이 없어요.' : '결제가 완료되지 않았어요.'); $('profStat').textContent = statusText(); b.style.display = LB.hasPass() ? 'none' : ''; renderReg(); });
    });
    $('acctDelete').addEventListener('click', function () {
      var b = $('acctDelete');
      if (Date.now() - delArmed > 5000) { delArmed = Date.now(); b.textContent = '정말 삭제할까요? 한 번 더 누르면 삭제돼요'; return; }
      b.disabled = true; AUTH.deleteAccount().then(function (r) {
        b.disabled = false; delArmed = 0;
        if (r.ok) { LB.clearLocal(); $('profile').classList.add('hidden'); renderReg(); renderRankProf(); toast('계정을 삭제했어요.'); }
        else { b.textContent = '계정 삭제'; toast('삭제하지 못했어요. 잠시 후 다시 시도해 주세요.'); }
      });
    });
    // 순위판을 열면 내 정보 줄도 (앱에서 로그인했을 때만)
    $('rankB').addEventListener('click', renderRankProf);
    if (LB.canPost()) AUTH.ready.then(function (u) { if (u) LB.loadAccount().then(function () { renderReg(); renderRankProf(); }); });
  });
  function renderRankProf() { var p = LB.profile(), app = LB.canPost() && window.AUTH && AUTH.user(); $('rankProf').style.display = app && p ? '' : 'none'; $('rankProf').innerHTML = app && p ? profHtml(p) + ' <i>✎</i>' : ''; }
  return { onEnd: onEnd, syncFac: syncFac };
})();
