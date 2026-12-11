/* TANK RUMBLE — 쉬운 탱크 시험판 v7 (2026-10-14)
   ① 내려오는 적은 탱크뿐(생명 1). 블록을 놓을 때마다 한 칸씩 내려옴, 나오는 열은 랜덤
   ② 끝줄에 도착한 적 탱크는 정차 → 내 판에 한 칸짜리 블록을 쏨 → 20초 리로드(작은 바) → 다시 쏨
   ③ 정차한 탱크가 있는 열로는 새 탱크가 안 내려옴
   ④ 줄을 깨면 내 탱크가 자기 세로줄로 미사일 → 그 열 맨 앞 적 탱크 격파 (여러 줄이면 옆 열까지)
   ⑤ 한 칸만 비어 있는 줄은 빨갛게 깜빡여 내 탱크를 부름. 내 탱크도 블록 한 칸
   ⑥ 내 탱크가 채워서 줄을 깨면 6초 동안 1.5배 빨라짐(잔상) + 특별 연출
   ⑦ 무한 점수. 블록 놓을 곳이 없으면 끝
   v8 (2026-10-15): 블록을 톡 누르면 왼쪽으로 90° 회전, 끌어서 놓기는 따로 / 기 게이지(줄 1개 = 1칸, 4칸 차면 다음 발사 3발)
      / 여러 줄 동시 = 보너스 점수(줄 하나 더할 때마다 +500), 여러 줄 3갈래 발사는 없앰
   v182 (2026-11-13, 홍균님): 점수는 내 탱크 미사일로 적을 부술 때만 1대 100점. 6초 안에 또 부수면 콤보 → N콤보 = +N×100 보너스.
      줄 지우기·블록 놓기·아이템·비행기·세력 기술은 점수 없음. 명중 별빛 + 콤보 도장·콤보 바·화면 테두리 빛
   v183 (2026-12-12, 홍균님): 튜토리얼 없앰 → 판마다 "출격" 오프닝(한 칸 빈 줄 + 적 3대, 탱크로 메우면 바로 발사하며 시작).
      탱크로 메운 줄 = 곡사포 3발이 어디든 날아가 적 3대 격파(기 게이지·드릴탄 없앰). 탱크 없이 깬 줄 = 탱크 세로줄 맨 앞 적에게 일직선 1발 */
(function () {
  'use strict';
  var SOLAR_MS = 5000, TAP_MOVE = 10, TAP_MS = 350, CHARGE_MAX = 4;   // 톡(회전) 판정: 10px 안에서 0.35초 안에 뗌 / 기 게이지 칸 수
  var COLS = 9, ROWS = 10, EROWS = 4, RELOAD = 18000, BOOST = 6000, STEP = 110, ROW_MS = 3200;   // 적 탱크: 한 칸 내려오는 데 3.2초, 멈추지 않고 계속
  var FAC = { surge: { col: '#4fd8ff' }, gale: { col: '#c58bff' }, solar: { col: '#ffd451' } };
  var SHAPES = [
    [[0, 0]], [[0, 0], [1, 0]], [[0, 0], [0, 1]], [[0, 0], [1, 0], [2, 0]], [[0, 0], [0, 1], [0, 2]],
    [[0, 0], [1, 0], [0, 1], [1, 1]], [[0, 0], [0, 1], [1, 1]], [[1, 0], [0, 1], [1, 1]], [[0, 0], [1, 0], [1, 1]], [[0, 0], [1, 0], [0, 1]],
    [[0, 0], [1, 0], [2, 0], [1, 1]], [[0, 0], [0, 1], [0, 2], [1, 2]], [[1, 0], [1, 1], [1, 2], [0, 2]], [[0, 0], [1, 0], [2, 0], [3, 0]], [[0, 0], [0, 1], [0, 2], [0, 3]]
  ];
  var SHAPES_1MIN = [[[0, 0], [1, 0], [0, 1], [0, 2], [1, 2]], [[[0, 0], [1, 0], [1, 1], [1, 2], [2, 2]], [[1, 0], [2, 0], [1, 1], [1, 2], [0, 2]]]];   // 1분부터 추가: ㄷ 모양(5칸), ㄹ 모양(5칸, 그대로/뒤집은 것 반반) — ㄷ과 ㄹ은 같은 빈도
  var TINT = ['#ffcf4a', '#4fd8ff', '#9be37a', '#ff8a5a', '#c58bff'];
  var ROCK = 'rock';
  var CLK = { off: 0, paused: false, pAt: 0 };                       // 튜토리얼에서 '잠깐 멈춤'을 위한 게임 시계
  function now() { return (CLK.paused ? CLK.pAt : performance.now()) - CLK.off; }
  function clockPause() { if (!CLK.paused) { CLK.paused = true; CLK.pAt = performance.now(); } }
  function clockResume() { if (CLK.paused) { CLK.off += performance.now() - CLK.pAt; CLK.paused = false; } }
  function rnd(n) { return Math.floor(Math.random() * n); }
  function rr(a, b) { return a + Math.random() * (b - a); }
  function sfx(k, a) { try { if (window.SFX && SFX[k]) SFX[k](a); } catch (e) { } }

  // ---------- 그림 ----------
  var IM = {}, LIST = ['bg_mine.jpg', 'bg_enemy.jpg', 'b_plain.png', 'b_scout.png', 'm_up.png', 'm_down.png', 'm_drill.png', 'sera_full.png', 'ui_dialog.png'];
  ['surge', 'gale', 'solar'].forEach(function (f) { LIST.push('t_' + f + '.png', 't_' + f + '_dead.png', 'f_' + f + '.png', 'p_' + f + '.png'); });
  for (var i = 1; i <= 8; i++) LIST.push('x_b' + i + '.png');
  LIST.forEach(function (n) { var im = new Image(); im.onload = function () { IM[n.replace(/\.(png|jpg)$/, '')] = im; }; im.src = 'assets/v2/' + n + '?v=6'; });

  // ---------- 화면 ----------
  var cv = document.getElementById('c'), ctx = cv.getContext('2d'), W = 0, H = 0, S = 40, OX = 0, HUD = 54, BOT = 14, EY = 0, BY = 0, TY = 0, TH = 0, ER = 36;
  function layout() {
    var dpr = Math.min(3, window.devicePixelRatio || 1), rc = cv.getBoundingClientRect(); W = Math.round(rc.width) || window.innerWidth; H = Math.round(rc.height) || window.innerHeight;   // 실제 화면에 보이는 캔버스 크기 기준
    cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    S = Math.floor(Math.min(W / COLS, (H - HUD - BOT - 8) / (ROWS + EROWS * 0.9 + 2.8)));
    OX = Math.floor((W - S * COLS) / 2); ER = S * 0.9; TH = S * 2.8;
    TY = H - BOT - TH; BY = TY - ROWS * S; EY = BY - EROWS * ER;
  }
  window.addEventListener('resize', layout); layout();
  ['orientationchange', 'pageshow', 'focusout'].forEach(function (ev) { window.addEventListener(ev, function () { setTimeout(function () { window.scrollTo(0, 0); layout(); }, 120); }); });
  if (window.visualViewport) window.visualViewport.addEventListener('resize', function () { setTimeout(layout, 60); });
  function pt(e) { var r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * (W / (r.width || W)), y: (e.clientY - r.top) * (H / (r.height || H)) }; }   // 손가락 좌표를 그림 좌표로 정확히 변환
  function freshScreen() { try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) { } window.scrollTo(0, 0); layout(); }   // 이름 입력 키보드 등으로 틀어진 화면 바로잡기
  function bx(x) { return OX + x * S; } function by(y) { return BY + y * S; }
  function ey(r) { return EY + r * ER; }

  // ---------- 상태 ----------
  var G = null, fac = 'solar', best = 0;
  try { fac = localStorage.getItem('tank_fac') || 'solar'; best = +localStorage.getItem('tank_easy_best2') || 0; } catch (e) { }
  function newPiece() { var pool = G && !G.over && !G.tut && gsec() >= 60 ? SHAPES.concat(SHAPES_1MIN) : SHAPES, sh = pool[rnd(pool.length)]; if (Array.isArray(sh[0][0])) sh = sh[rnd(sh.length)];   // ㄹ 묶음이면 둘 중 하나
    if (G && !G.over && !G.tut && G.board && Math.random() < helpRate()) sh = goodShape(pool, sh);   // 몰래 돕기: 들어가고 줄을 깰 수 있는 모양을 골라 줌
    var pc = { cells: sh, tint: TINT[rnd(TINT.length)] };
    var ir = itemRate(), pPlane = ir * planeRate() * 1.1, pMark = ir * (1 - planeRate()) * (MARK_BOOST[fac] || 1) * (G && !G.tut && G.en.length >= FIELD * 0.75 ? 1.5 : 1), rv = Math.random();   // 아이템 블록: 비행기 / 내 세력 마크 (마크 빈도는 세 세력 같음, 적이 75% 넘게 차면 마크 1.5배)
    if (rv < pPlane + pMark) pc.item = { i: rnd(sh.length), kind: rv < pPlane ? 'plane' : 'mark' };
    pc.sym = sameShape(sh, rotCells(sh));   // 돌려도 같은 모양(한 칸·네모)은 회전 표시 안 함
    return pc; }
  var MARK_BOOST = { surge: 1.15, gale: 1.15, solar: 1.15 };   // 특수기술(세력 마크) 빈도: 세 세력 모두 같게 (가장 높던 솔라 기준 +15%)
  var rotN = 0; try { rotN = +localStorage.getItem('tank_rot_n') || 0; } catch (e) { }   // 블록을 돌려 본 횟수: 3번 넘으면 '돌릴 수 있어요' 흔들기 안 함
  function sameShape(a, b) { var k = function (c) { return c.map(function (q) { return q[0] + ',' + q[1]; }).sort().join(' '); }; return k(a) === k(b); }
  function rotCells(cells) {                                  // 왼쪽(반시계)으로 90° 회전: (x, y) → (y, -x) 후 0부터 다시 맞춤. 칸 순서는 그대로라 아이템 칸도 따라감
    var r = cells.map(function (c) { return [c[1], -c[0]]; }), mx = Math.min.apply(null, r.map(function (c) { return c[0]; })), my = Math.min.apply(null, r.map(function (c) { return c[1]; }));
    return r.map(function (c) { return [c[0] - mx, c[1] - my]; }); }
  function rotatePiece(i) { var pc = G.tray[i]; if (!pc) return; var t = now();
    pc.cells = rotCells(pc.cells); pc.rotAt = performance.now(); if (!G.tut && rotN < 99) { rotN++; try { localStorage.setItem('tank_rot_n', rotN); } catch (e) { } }
    var rc = slotRect(i), cx = rc.x + rc.w / 2, cy = rc.y + rc.h / 2;
    ring(cx, cy, S * 0.4, S * 1.5, 'rgba(160,230,255,', 320, 4);
    burst(cx, cy, 10, ['#ffffff', '#bff4ff', '#ffe066'], 3.5, 3, 0, 380);
    sfx('rotate'); if (!G.tut) checkFit(); }
  function start() { freshScreen();
    var efs = ['surge', 'gale', 'solar'].filter(function (f) { return f !== fac; });
    G = { score: 0, shown: 0, scoreAt: 0, kc: 0, kcAt: 0, kcMax: 0, combo: 0, moves: 0, kills: 0, fac: fac, efac: efs[rnd(2)], board: [], tank: { x: 4, y: 9, fx: 4, fy: 9, path: [], at: 0, trail: [] },
      tray: [newPiece(), newPiece(), newPiece()], en: [], dying: [], items: {}, loot: {}, planes: [], fx: [], parts: [], shots: [], shells: [], drag: null, over: false, banner: null, shake: 0, boostUntil: 0, charge: 0, chargeAt: 0 };
    for (var y = 0; y < ROWS; y++) { G.board.push([]); for (var x = 0; x < COLS; x++) G.board[y].push(0); }
    G.prevBest = LUCK.best;   // 이번 판이 넘어야 할 최고 생존 기록
    openingSetup();
  }
  // v183 오프닝(튜토리얼 대신): 탱크 바로 위 줄이 한 칸만 비어 있고 적 3대가 들어와 선다 → 빈칸을 누르면 탱크가 들어가 줄이 깨지며
  // 곡사포 3발로 적 3대를 부수고 게임 시작. 그동안 적은 안 쏘고, 시간도 안 가고, 블록 칸은 잠김.
  var OPEN_ROW = 8, OPEN_X = 4;
  function openingSetup() {
    G.opening = { at: now() }; G.t0 = null; G.spawnAt = Infinity;
    for (var x = 0; x < COLS; x++) if (x !== OPEN_X) G.board[OPEN_ROW][x] = TINT[(x + rnd(2)) % TINT.length];
    var cols = [0, 1, 2, 3, 5, 6, 7, 8].sort(function () { return Math.random() - 0.5; }).slice(0, 2).concat([OPEN_X]);
    cols.forEach(function (x, i) { G.en.push({ x: x, r: -1.2 - i * 0.35, enterTo: [EROWS - 1, EROWS - 2, EROWS - 1][i], hp: 1, parked: false, queued: false, ang: Math.PI, aimAng: Math.PI, reloadAt: Infinity, recoil: 0 }); });
  }
  function openingUpdate(t, dt) {                             // 적 3대가 줄지어 들어와 멈춤 (쏘지 않음)
    G.en.forEach(function (e) { if (e.enterTo == null) return; e.r = Math.min(e.enterTo, e.r + dt / 650); if (e.r >= e.enterTo) { e.parked = e.enterTo === EROWS - 1; e.queued = !e.parked; } });
  }
  function openingEnd(t) {                                    // 첫 발사 = 게임 시작
    G.opening = null; G.t0 = t; G.spawnAt = t + 4200;
    G.en.forEach(function (e) { delete e.enterTo; e.queued = false; if (e.parked) e.reloadAt = t + RELOAD; });
    var g0 = G; setTimeout(function () { if (G === g0 && !G.over) banner('줄을 깨면 미사일 발사!', '#ffe066'); }, 1900);
    if (rotN < 3) setTimeout(function () { if (G === g0 && !G.over) banner('블록을 톡 누르면 돌아가요', '#bfe9ff'); }, 4200);   // 아직 안 돌려 본 사람에게만
  }
  function banner(t, col) { G.banner = { t: t, col: col || '#fff', at: now() }; }
  function pop(t, x, y, col, big) { G.fx.push({ k: 'pop', t: t, x: x, y: y, col: col || '#fff', big: big, at: now() }); }
  function fnum(t, x, y, size, pal, sub, life, subPal, rot, delay) {             // 보너스 점수: 금빛 그라데이션 + 빛 번짐 + 반짝이 큰 숫자
    var hw = size * (0.38 * t.length + 0.5); G.fx.push({ k: 'fnum', t: t, x: Math.max(hw, Math.min(W - hw, x)), y: Math.max(HUD + size * 0.9, y), size: size, pal: pal || 'gold', sub: sub, life: life || 1500, at: now() + (delay || 0), seed: Math.random() * 6, subPal: subPal, rot: rot || 0 });
    var bxx = x, byy = y; setTimeout(function () { if (G) burst(bxx, byy, 8, [facCol(), '#ffffff'], 3.5, 3, 0.1, 500); }, delay || 0); }
  try { document.fonts && document.fonts.load('800 30px Orbitron'); } catch (e) { }   // 캔버스에 쓰기 전에 각진 숫자 글꼴 미리 받기
  var FPAL = { gold: ['#ffffff', '#ffe066', '#ff9a1f', '#ffb13d'], tank: ['#ffffff', '#7fe8ff', '#ffd451', '#4fd8ff'], drill: ['#fff6c0', '#ffb13d', '#ff4a2a', '#ff7a1f'], gale: ['#ffffff', '#c58bff', '#9b5bff', '#c58bff'] };
  function shake(n) { G.shake = Math.max(G.shake, n); }
  function burst(x, y, n, cols, sp, sz, grav, life) {   // 파편·불꽃 입자
    for (var i = 0; i < n; i++) { var a = Math.random() * 6.283, v = rr(0.3, 1) * sp;
      G.parts.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - sp * 0.3, g: grav == null ? 0.25 : grav, s: rr(0.5, 1) * sz, c: cols[rnd(cols.length)], at: now(), life: life || rr(450, 800), sq: Math.random() < 0.5 }); }
  }
  function ring(x, y, r0, r1, col, life, w) { G.fx.push({ k: 'ring', x: x, y: y, r0: r0, r1: r1, col: col, life: life || 450, w: w || 4, at: now() }); }

  // ---------- 적 탱크 ----------
  function colEnemies(x) { return G.en.filter(function (e) { return e.x === x; }); }
  function parkedCol(x) { return G.en.some(function (e) { return e.x === x && e.parked; }); }
  function spawn(r) {
    var free = []; for (var x = 0; x < COLS; x++) if (!G.en.concat(G.dying.map(function (d) { return d.e; })).some(function (e) { return e.x === x && e.r < r + 1.05; })) free.push(x);   // 줄 서기: 위 입구가 비어 있는 세로줄이면 OK (한도 없음, 겹치지 않음)
    if (!free.length) return;
    var x2 = free[rnd(free.length)];
    G.en.push({ x: x2, r: r, hp: 1, parked: false, queued: false, ang: Math.PI, aimAng: Math.PI, reloadAt: 0, recoil: 0 });
  }
  function bestCall() {                                      // 최고 기록 다가옴/넘음 알림 (긴장 → 터짐)
    var b = G.prevBest || 0, s = gsec(); if (G.tut || G.over || b < 30) return;
    if (!G.nbWarn && s >= b - 10 && s < b) { G.nbWarn = true; banner('최고 기록까지 10초!', '#ffd451'); }
    if (!G.nbPass && s >= b) { G.nbPass = true; banner('최고 기록 돌파!', '#9be37a'); shake(6); sfx('ultReady'); fnum('신기록!', W / 2, BY + ROWS * S * 0.35, Math.round(S * 1.1), 'gold', null, 1600); }
  }
  function moveEnemies(t, dt) {                             // 멈추지 않고 천천히 계속 내려옴
    bestCall();
    if (t < (G.frozenUntil || 0)) return;                     // 솔라 무력화 중: 적 전장 정지
    G.en.sort(function (a, b) { return b.r - a.r; });
    G.en.forEach(function (e) {
      if (e.parked) return;
      var rm = rowMs(), nr = e.r + dt / rm, ahead = null;
      G.en.forEach(function (o) { if (o !== e && o.x === e.x && o.r > e.r && (!ahead || o.r < ahead.r)) ahead = o; });
      e.queued = false;
      if (ahead && nr > ahead.r - 1) { nr = Math.max(e.r, ahead.r - 1); e.queued = true; }   // 앞 탱크 뒤에 붙으면 대기
      e.r = nr;
      if (e.r >= EROWS - 1) { e.r = EROWS - 1; e.parked = true; e.reloadAt = t + 450; }   // 끝줄 도착 → 정차, 곧 첫 발사
    });
    G.dying.forEach(function (d) { if (!d.e.parked) d.e.r = Math.min(EROWS - 1, d.e.r + dt / rowMs()); });
    var sc0 = gsec();
    if (breather(sc0)) G.waveNext = true;                                         // 숨 고르기: 이 동안은 새 탱크 없음
    else if (t >= G.spawnAt) { var room = fieldCap(sc0) - G.en.length, cnt = Math.min(room, waveCount(sc0) + (G.waveNext ? 2 : 0));   // 정원이 차 있으면 안 나옴
      if (cnt > 0) { for (var si = 0; si < cnt; si++) spawn(-1); if (G.waveNext && sc0 >= 20) banner('적 증원!', '#ff9a8a'); G.waveNext = false; G.spawnAt = t + spawnGap(t); } else G.spawnAt = t + 400; }
  }
  // 난이도 v174 (v178부터 아래 표의 시간 × 5/3 = 실제 시간, DSTRETCH): "전장 정원"(살아 있는 적 수 한도)으로 언제 꽉 찰지 정함 → 2분30초에 꽉 차고, 3분 벽
  //   시간      정원(36칸 중)  한 번에  입구→앞줄  앞줄 발사  뒷줄 발사
  //   0~20초    2대            1대      12.8초     18초       -
  //   20초~1분  9대 (25%)      2대      →8초       13초       -
  //   1~2분     18대 (50%)     2~3대    →5초       9초        1분30초부터 둘째 줄 16초
  //   2~2분30초 27대 (75%)     3대      →4초       6.5초      둘째 줄 12초 (포탄도 20% 빨라짐)
  //   2분30초~  36대 (꽉 참)   4대      →3초       6초        네 줄 모두 10초
  //   3분~      36대           5대      3초        발사 간격만 1분마다 15%씩 계속 짧아짐
  //   숨 고르기: 30초마다 3초(27~30초, 57~60초 …) 등장 멈춤 → 다음 등장은 +2대 웨이브("적 증원!")
  //   간발의 차: 전장이 90% 넘게 차면 아이템 블록 확률 +15%
  var FIELD = COLS * EROWS;
  function gsec() { return G && G.t0 != null ? (now() - G.t0) / 1000 : 0; }   // 이번 판 경과 초
  var DSTRETCH = 5 / 3;   // v178: 위 표의 시간을 5/3배로 늘림 (3분 벽 → 5분 벽, 2분30초 꽉 참 → 4분10초). 표의 초 × 5/3 = 실제 초
  function dsec() { return gsec() / DSTRETCH; }   // 난이도용 시계 (실제보다 느리게 감)
  function lerpT(sec, pts) { if (sec <= pts[0][0]) return pts[0][1]; for (var i = 1; i < pts.length; i++) if (sec < pts[i][0]) { var a = pts[i - 1], b = pts[i]; return a[1] + (b[1] - a[1]) * (sec - a[0]) / (b[0] - a[0]); } return pts[pts.length - 1][1]; }
  function late(sec) { return sec > 180 ? 1 / (1 + 0.15 * (sec - 180) / 60) : 1; }   // 3분 이후 간격 배율
  function fieldCap(sec) { sec = sec / DSTRETCH; return sec < 20 ? 2 : sec < 60 ? 9 : sec < 120 ? 18 : sec < 150 ? 27 : FIELD; }
  function waveCount(sec) { sec = sec / DSTRETCH; return sec < 20 ? 1 : sec < 60 ? 2 : sec < 120 ? 2 + rnd(2) : sec < 150 ? 3 : sec < 180 ? 4 : 5; }
  function breather(sec) { return !G.tut && sec >= 27 && sec % 30 >= 27; }
  function spawnGap(t) { var sec = (t - G.t0) / 1000 / DSTRETCH; return (sec < 20 ? 7500 : 2400 * late(sec)) * rr(0.85, 1.15); }   // ±15% 무작위
  function reloadMs() { var sec = dsec(); return sec < 20 ? RELOAD : sec < 60 ? 13000 : sec < 120 ? 9000 : sec < 150 ? 6500 : 6000 * late(sec); }
  function rowMs() { var sec = dsec(); return sec < 20 ? ROW_MS : lerpT(sec, [[20, ROW_MS], [60, 2000], [120, 1250], [150, 1000], [180, 750]]); }   // 한 칸 내려오는 시간 (×4 = 입구→맨 앞줄)
  function backReload() { var sec = dsec(); return sec < 120 ? 16000 : sec < 150 ? 12000 : 10000 * late(sec); }
  function backRows() { var sec = dsec(); return sec >= 150 ? 3 : sec >= 90 ? 1 : 0; }   // 지금 쏘는 뒷줄 수 (0~3)
  function shellK() { return dsec() >= 120 ? 0.8 : 1; }                                  // 2분부터 포탄이 20% 빨리 날아옴
  function row2(e) { if (G.tut || e.parked || !e.queued || e.r < -0.001 || Math.abs(e.r - Math.round(e.r)) > 0.001) return false;   // 앞 탱크 뒤에 줄 서서 멈춘 뒷줄 탱크
    var k = Math.round(EROWS - 1 - e.r); return k >= 1 && k <= backRows(); }
  function gunner(e) { return e.parked || row2(e); }
  function itemRate() { var sec = gsec(); return (sec < 20 ? 0.36 : 0.40) + (G && !G.tut && G.en.length >= FIELD * 0.9 ? 0.15 : 0) + 0.06 * luck(); }   // 몰래 돕기: 운이 좋을 때 아이템 조금 더   // 간발의 차: 꽉 차면 아이템 더 잘 나옴       // 아이템 블록 확률: 후반엔 돌덩이가 섞여 아이템이 덜 터지므로 확률을 올려 초반만큼 나오게
  function planeRate() { var sec = gsec(); return sec < 60 ? 0.55 : 0.65; }
  // ---------- 몰래 돕기 v181 (캔디크러시식 '한 판 더') ----------
  //   ① 연패(최고 생존 기록을 못 넘긴 판)가 쌓일수록 블록 운이 좋아짐: 줄을 깰 수 있는 모양이 더 잘 나오고 아이템도 조금 더
  //   ② 처음 3판은 조금 도와줌 (첫인상)
  //   ③ 최고 기록 20초 전 ~ 3초 뒤: 크게 도와서 기록을 넘기게 → 넘기고 15초 뒤부터는 도움을 줄여 아슬아슬하게 끝남
  //   ④ 판이 60% 넘게 차면 누구나 조금 도움 (역전 맛). 적 수·속도는 모두 같음(순위 공정)
  //   판 끝: 기록을 넘기면 연패 0, 못 넘기면 연패 +1 (localStorage tank_lose_streak)
  var LUCK = { streak: 0, plays: 0, best: 0 };
  try { LUCK.streak = +localStorage.getItem('tank_lose_streak') || 0; LUCK.plays = +localStorage.getItem('tank_plays') || 0; LUCK.best = +localStorage.getItem('tank_best_sec') || 0; } catch (e) { }
  function luck() {                                           // 0~1: 이번 순간 얼마나 몰래 도울지
    if (!G || G.tut || G.over) return 0;
    var L = Math.min(0.8, LUCK.streak * 0.2) + (LUCK.plays < 3 ? 0.3 : 0), s = gsec(), b = G.prevBest || 0;
    if (b >= 30) { if (s >= b - 20 && s < b + 3) L += 0.5; else if (s >= b + 15) L -= 0.4; }
    return Math.max(0, Math.min(1, L));
  }
  function fillRate() { var n = 0; for (var y = 0; y < ROWS; y++) for (var x = 0; x < COLS; x++) if (G.board[y][x]) n++; return n / (COLS * ROWS); }
  function helpRate() { return 0.6 * luck() + (fillRate() > 0.6 ? 0.2 : 0); }   // 좋은 모양을 골라 줄 확률
  function shapeValue(cells) {                               // 0 = 안 들어감, 1 = 들어감, 2 = 넣으면 줄이 깨짐 (네 방향 돌려 봄)
    var v = 0, c = cells;
    for (var r = 0; r < 4; r++) { var q = { cells: c };
      for (var y = 0; y < ROWS; y++) for (var x = 0; x < COLS; x++) if (canPlace(q, x, y)) { v = Math.max(v, 1);
        var rows = {}, cols = {}; c.forEach(function (k) { rows[y + k[1]] = 1; cols[x + k[0]] = 1; });
        var on = function (xx, yy) { return filled(xx, yy) || c.some(function (k) { return x + k[0] === xx && y + k[1] === yy; }); }, i, ok;
        for (var ry in rows) { ok = true; for (i = 0; i < COLS; i++) if (!on(i, +ry)) { ok = false; break; } if (ok) return 2; }
        for (var cx in cols) { ok = true; for (i = 0; i < ROWS; i++) if (!on(+cx, i)) { ok = false; break; } if (ok) return 2; } }
      c = rotCells(c); }
    return v; }
  function goodShape(pool, sh) {                             // 후보 6개 중 가장 좋은 모양 (같으면 처음 것 = 원래 뽑힌 모양)
    var best = sh, bv = shapeValue(sh); if (bv === 2) return sh;
    for (var i = 0; i < 6; i++) { var c = pool[rnd(pool.length)]; if (Array.isArray(c[0][0])) c = c[rnd(c.length)]; var v = shapeValue(c); if (v > bv) { best = c; bv = v; if (v === 2) break; } }
    return best; }
  function advance() { var t = now(); moveEnemies(t, rowMs()); }   // 시험용: 한 칸 빨리 감기
  function emptyCells() { var a = []; for (var y = 0; y < ROWS; y++) for (var x = 0; x < COLS; x++) if (!G.board[y][x] && !G.loot[x + ',' + y] && !(G.tank.x === x && G.tank.y === y) && !G.shells.some(function (s) { return s.tx === x && s.ty === y; })) a.push([x, y]); return a; }
  function wouldClear(cx, cy, skip) {                      // 이 칸을 채우면 가로줄이나 세로줄이 완성되나 (탱크 칸·날아가는 포탄 자리도 찬 것으로 침)
    function f(x, y) { return (x === cx && y === cy) || filled(x, y) || G.shells.some(function (s) { return s !== skip && s.tx === x && s.ty === y; }); }
    var r = true, c = true, i; for (i = 0; i < COLS; i++) if (!f(i, cy)) { r = false; break; } for (i = 0; i < ROWS; i++) if (!f(cx, i)) { c = false; break; } return r || c; }
  function safeCells(skip) { return emptyCells().filter(function (c) { return !wouldClear(c[0], c[1], skip); }); }   // 적이 쏴도 되는 빈칸
  function enemyFire(e, t) {                                // 정차한 적 탱크가 한 칸짜리 블록을 쏨
    var cells = safeCells();
    if (!e.parked && cells.length) { var tk = G.tank, dmin = 1e9; cells.forEach(function (c) { dmin = Math.min(dmin, Math.abs(c[0] - tk.x) + Math.abs(c[1] - tk.y)); }); cells = cells.filter(function (c) { return Math.abs(c[0] - tk.x) + Math.abs(c[1] - tk.y) === dmin; }); }   // 뒷줄(2~4번째): 내 탱크에 가장 가까운 빈칸을 노림 (옆이 막혀도 그다음 가까운 칸)
    if (!cells.length) { e.hold = true; e.reloadAt = t + 500; return; }   // 쏠 곳이 없으면 장전한 채 대기
    e.hold = false;
    var c = cells[rnd(cells.length)], sx = bx(e.x) + S / 2, sy = ey(e.r) + ER / 2, tx = bx(c[0]) + S / 2, ty = by(c[1]) + S / 2;
    e.aimAng = Math.atan2(tx - sx, -(ty - sy));
    e.fireAt = t + 260; e.target = c; e.reloadAt = Infinity;
  }
  function enemyShoot(e, t) {
    var c = e.target, sx = bx(e.x) + S / 2, sy = ey(e.r) + ER / 2, mx = sx + Math.sin(e.ang) * S * 0.5, my = sy - Math.cos(e.ang) * S * 0.5;
    var tx = bx(c[0]) + S / 2, ty = by(c[1]) + S / 2, dist = Math.hypot(tx - mx, ty - my);
    G.shells.push({ tx: c[0], ty: c[1], x0: mx, y0: my, x1: tx, y1: ty, at: t, dur: (420 + dist * 0.9) * shellK(), arc: S * 1.2 + dist * 0.25, last: [] });
    e.recoil = 1; e.rl = e.parked ? reloadMs() : backReload(); e.reloadAt = G.tut ? Infinity : t + e.rl; e.fireAt = 0;
    G.fx.push({ k: 'muzzle', x: mx, y: my, ang: e.ang, at: t });
    burst(mx, my, 10, ['#fff3c0', '#ffb13d', '#ff6a2a'], 4, 4, 0.05, 350);
    shake(4); sfx('launch');
  }
  function shellLand(s) {
    var x = s.tx, y = s.ty, t = now();
    if (G.board[y][x] || (G.tank.x === x && G.tank.y === y) || wouldClear(x, y, s)) {   // 그새 막혔거나 떨어지면 줄이 완성되면 → 가까운 안전한 빈칸 (없으면 불발)
      var best2 = null, bd = 1e9; safeCells(s).forEach(function (c) { var d = Math.abs(c[0] - x) + Math.abs(c[1] - y); if (d < bd) { bd = d; best2 = c; } }); if (!best2) return; x = best2[0]; y = best2[1];
    }
    G.board[y][x] = ROCK; var px = bx(x) + S / 2, py = by(y) + S / 2;
    if (G.loot[x + ',' + y]) { delete G.loot[x + ',' + y]; pop('아이템 파괴!', px, py - S * 0.4, '#ff8a7a'); burst(px, py, 10, ['#ffffff', '#cccccc', '#9be37a'], 3.5, 3, 0.1, 450); }   // 바닥 아이템 위에 돌덩이가 떨어지면 아이템은 부서짐
    G.fx.push({ k: 'thud', x: x, y: y, at: t });
    ring(px, py, S * 0.3, S * 1.6, 'rgba(255,170,90,', 420, 5);
    burst(px, py, 16, ['#8a7a66', '#b7a07a', '#5b4d3d', '#ffcf8a'], 4.5, 5, 0.3, 700); smoke(px, py + S * 0.2, 4, S * 0.4, 'rgba(150,130,105,.6)');   // 흙먼지
    shake(7); sfx('boom', false);
    lineCheck(); checkFit();
  }

  // ---------- 판 규칙 ----------
  function tankAt(x, y) { var t = G.tank; return !t.path.length && t.x === x && t.y === y; }
  function filled(x, y) { return G.board[y][x] || tankAt(x, y); }
  function canPlace(p, gx, gy, noTank) { for (var i = 0; i < p.cells.length; i++) { var x = gx + p.cells[i][0], y = gy + p.cells[i][1]; if (x < 0 || x >= COLS || y < 0 || y >= ROWS) return false; if (G.board[y][x] || (!noTank && G.tank.x === x && G.tank.y === y)) return false; } return true; }
  function anyFit(p, noTank) {                              // 네 방향 회전 중 하나라도 들어가면 OK (돌려서 놓을 수 있으니까)
    var c = p.cells; for (var r = 0; r < 4; r++) { var q = { cells: c }; for (var y = 0; y < ROWS; y++) for (var x = 0; x < COLS; x++) if (canPlace(q, x, y, noTank)) return true; c = rotCells(c); } return false; }
  function place(i, gx, gy) {
    var p = G.tray[i], t = now(); p.cells.forEach(function (c, ci) { var X = gx + c[0], Y = gy + c[1]; G.board[Y][X] = p.tint; delete G.loot[X + ',' + Y]; if (p.item && p.item.i === ci) G.items[X + ',' + Y] = p.item.kind; G.fx.push({ k: 'land', x: X, y: Y, at: t }); });
    G.tray[i] = null; if (!G.tray.some(Boolean) && !G.tut) G.tray = [newPiece(), newPiece(), newPiece()];
    sfx('place'); G.moves++;
    if (!lineCheck()) G.combo = 0;
    checkFit();
  }
  function lineCheck() {
    var rows = [], cols = [], x, y, full, tk = G.tank, tankUsed = false;
    for (y = 0; y < ROWS; y++) { full = true; for (x = 0; x < COLS; x++) if (!filled(x, y)) { full = false; break; } if (full) { rows.push(y); if (tankAt(tk.x, y)) tankUsed = true; } }
    for (x = 0; x < COLS; x++) { full = true; for (y = 0; y < ROWS; y++) if (!filled(x, y)) { full = false; break; } if (full) { cols.push(x); if (tankAt(x, tk.y)) tankUsed = true; } }
    var n = rows.length + cols.length; if (!n) return false;
    var t = now(), gold = tankUsed;
    function clr(x, y) { var v = G.board[y][x]; if (!v) return; G.board[y][x] = 0; dropItem(x, y, t);
      var d = rows.indexOf(y) >= 0 ? Math.abs(x - tk.x) : Math.abs(y - tk.y);
      G.fx.push({ k: 'cell', x: x, y: y, at: t + d * 35, tint: v, gold: gold });
      setTimeout(function () { if (!G) return; burst(bx(x) + S / 2, by(y) + S / 2, gold ? 9 : 6, gold ? ['#fff6c0', '#ffd451', '#ffb13d'] : (v === ROCK ? ['#8a7a66', '#5b4d3d', '#cdbb9a'] : [v, '#fff', '#ffe9a8']), gold ? 6 : 4.5, gold ? 5 : 4, 0.22, 650); }, d * 35); }
    rows.forEach(function (y) { for (var x = 0; x < COLS; x++) clr(x, y); });
    cols.forEach(function (x) { for (var y = 0; y < ROWS; y++) clr(x, y); });
    G.fx.push({ k: 'beam', rows: rows, cols: cols, at: t, gold: gold, ox: tk.x, oy: tk.y });
    G.combo++; var mult = Math.min(5, G.combo), bonus = n > 1;   // v182: 줄 지우기는 점수 없음 (연속 줄 지우기는 소리만 높아짐)
    var tpx = bx(tk.x) + S / 2, tpy = by(tk.y) + S / 2;
    var sideR = tk.x < COLS / 2, nfs = Math.round(S * 0.75), nx = tpx + (sideR ? 1 : -1) * S * 1.4, nrot = (sideR ? -1 : 1) * Math.PI / 9;   // 보너스 숫자: 블록 1.5칸 크기, 탱크를 가리지 않게 옆에 20도 기울여서
    sfx('clear', n + mult - 1);
    if (bonus) {                                              // 보너스 연출: 금빛 햇살 + 큰 글씨 + 줄마다 금가루
      var bxs = cols.length ? cols.reduce(function (a, c) { return a + bx(c) + S / 2; }, 0) / cols.length : OX + S * COLS / 2,
        bys = rows.length ? rows.reduce(function (a, r) { return a + by(r) + S / 2; }, 0) / rows.length : BY + S * ROWS / 2;
      if (gold) { bxs = nx + (tk.x < COLS / 2 ? 1 : -1) * S * 0.3; bys = tpy - S * 2.2; }                                    // 탱크 점수 숫자 바로 위
      else if (Math.abs(bys - tpy) < S * 1.5 && Math.abs(bxs - tpx) < S * 2.5) bxs = nx;   // 내 탱크를 가리지 않게 옆으로
      fnum(n + '줄!', bxs, Math.max(HUD + S * 1.2, bys), nfs, 'gold', '동시 클리어', 1400, null, nrot, gold ? 350 : 80);
      rows.forEach(function (y) { for (var x = 0; x < COLS; x += 2) burst(bx(x) + S / 2, by(y) + S / 2, 5, ['#fff6c0', '#ffd451', '#ffffff'], 6, 4, 0.12, 900); });
      cols.forEach(function (x) { for (var y = 0; y < ROWS; y += 2) burst(bx(x) + S / 2, by(y) + S / 2, 5, ['#fff6c0', '#ffd451', '#ffffff'], 6, 4, 0.12, 900); });
      setTimeout(function () { sfx('bonus', n); }, gold ? 350 : 80); }
    if (G.tut) tutClear();
    if (gold) {                                               // 내 탱크로 채워 깸 → 1.5배 빨라짐
      G.boostUntil = t + BOOST; var px = bx(tk.x) + S / 2, py = by(tk.y) + S / 2;
      ring(px, py, S * 0.4, S * 4, 'rgba(255,214,80,', 600, 7); ring(px, py, S * 0.2, S * 2.4, 'rgba(255,255,255,', 380, 4);
      G.fx.push({ k: 'flashAll', at: t, col: '255,214,80' });
      G.banner = null; if (!G.tut) G.fx.push({ k: 'bigtext', t: 'TANK STRIKE!', sub: '곡사포 3연발 + 속도 ×1.5', at: t, y: BY + S * 1.5 });   // 점수 숫자들과 겹치지 않게 위쪽
      sfx('ultReady');
    }
    if (G.opening && gold) openingEnd(t);
    if (!(G.tut && tutHoldFire(n, gold))) fire(n, gold); shake(5 + n * 3); return true;
  }
  function fire(n, strike) {                                // v183: 탱크로 메운 줄 = 곡사포 3발(어디든) / 탱크 없이 깬 줄 = 탱크 세로줄 맨 앞 적에게 일직선 1발
    var t = now(), tx = G.tank.x, y0 = by(G.tank.y) + S * 0.2;
    sfx('launch');
    if (strike) { howitzer(t); return; }
    G.fx.push({ k: 'muzzle', x: bx(tx) + S / 2, y: y0, ang: 0, at: t + 120, big: true });
    var tgt = null; G.en.forEach(function (e) { if (e.x === tx && (!tgt || e.r > tgt.r)) tgt = e; });
    var s = { x: tx, at: t + 120, y0: y0, ty: tgt ? enemyY(tgt, t + 640) : EY - S * 2, dur: 520, tgt: tgt };
    if (tgt) { G.en.splice(G.en.indexOf(tgt), 1); G.dying.push({ e: tgt, until: s.at + s.dur }); G.kills++; }   // 점수는 맞는 순간(killScore)
    G.shots.push(s);
  }
  var HOW_N = 3;
  function howitzer(t) {                                    // 곡사포: 탱크에서 부채꼴로 솟아올라 적진 어디든 내리꽂힘. 맨 앞(가까운) 적부터 3대
    var tk = G.tank, cx = bx(tk.x) + S / 2, cy = by(tk.y) + S * 0.25;
    var pool = G.en.filter(function (e) { return e.r > -0.8; }).sort(function (a, b) { return b.r - a.r || Math.abs(a.x - tk.x) - Math.abs(b.x - tk.x); });
    var tg = pool.slice(0, HOW_N), slots = tg.map(function (e) { return { e: e, x: e.x }; });
    while (slots.length < HOW_N) slots.push({ e: null, x: rnd(COLS), r: rr(0.3, EROWS - 1) });   // 적이 모자라면 빈 땅에 떨어짐
    slots.sort(function (a, b) { return a.x - b.x; });                                            // 왼쪽 포탄은 왼쪽 적에게 (안 엇갈리게)
    slots.forEach(function (sl, i) { var d = i - (HOW_N - 1) / 2, at = t + 110 + i * 120;
      var s = { how: true, at: at, dur: 880 + i * 60, x0: cx + d * S * 0.22, y0: cy, dir: d, e: sl.e, gx: bx(sl.x) + S / 2, gy: sl.e ? 0 : ey(sl.r) + ER / 2, last: [] };
      if (sl.e) { G.en.splice(G.en.indexOf(sl.e), 1); s.dd = { e: sl.e, until: at + s.dur + 80 }; G.dying.push(s.dd); G.kills++; }
      G.shots.push(s);
      G.fx.push({ k: 'muzzle', x: s.x0, y: cy, ang: d * 0.55, at: at, big: true }); });
    ring(cx, cy + S * 0.2, S * 0.4, S * 3, 'rgba(255,214,80,', 520, 6); smoke(cx, cy + S * 0.3, 6, S * 0.6);
    setTimeout(function () { sfx('launch'); }, 230); setTimeout(function () { sfx('launch'); }, 350); sfx('ultReady');
  }
  function howPos(s, p) {                                   // 곡사포 궤적(3차 곡선): 위로 부채꼴 발사 → 높이 솟음 → 목표 위에서 내리꽂힘. 목표는 매 순간 따라감
    var tx = s.e ? bx(s.e.x) + S / 2 : s.gx, ty = s.e ? enemyY(s.e) : s.gy, apex = Math.max(HUD * 0.4, Math.min(ty, s.y0) - S * 3.2);
    var p1x = s.x0 + s.dir * S * 2.6, p1y = apex, p2x = tx, p2y = apex - S * 0.6, q = 1 - p;
    return { x: q * q * q * s.x0 + 3 * q * q * p * p1x + 3 * q * p * p * p2x + p * p * p * tx, y: q * q * q * s.y0 + 3 * q * q * p * p1y + 3 * q * p * p * p2y + p * p * p * ty, tx: tx, ty: ty };
  }
  function howLand(s) { var o = howPos(s, 1);
    if (s.e) { s.dd.until = 0; s.hit = true; explode(s.e.x, o.ty, s.e.ang, 0, null, true, false, true); killScore(o.tx, o.ty); return; }
    s.hit = true; boomFx(o.tx, o.ty, S * 1.2, now()); burst(o.tx, o.ty, 10, ['#8a7a66', '#b7a07a', '#ffcf8a'], 4, 4, 0.3, 600); smoke(o.tx, o.ty, 3, S * 0.4); shake(6); sfx('boom', false); }
  function shotLand(s) { if (!s.tgt) return; explode(s.x, s.ty, s.tgt.ang, 0, null, true, false, true); killScore(bx(s.x) + S / 2, s.ty); }
  // ---------- 점수: 내 탱크로 격파할 때만 (v182) ----------
  var COMBO_MS = 6000, CTIER = ['255,214,81', '255,214,81', '255,214,81', '255,150,40', '255,72,72', '255,90,210', '170,120,255'];   // 콤보 색: 2·3 금 → 4 주황 → 5 빨강 → 6 분홍 → 7+ 보라
  function ctier(n) { return CTIER[Math.min(CTIER.length - 1, n)]; }
  function comboLeft(t) { return G.kc >= 1 ? Math.max(0, 1 - (t - G.kcAt) / COMBO_MS) : 0; }
  function killScore(px, py) {                              // 1대 = 100점. 6초 안에 또 부수면 콤보: N콤보 = +N×100 보너스
    var t = now(); G.kc = G.kc && t - G.kcAt < COMBO_MS ? G.kc + 1 : 1; G.kcAt = t; G.kcMax = Math.max(G.kcMax, G.kc);
    var n = G.kc, bonus = n >= 2 ? n * 100 : 0; G.score += 100 + bonus; G.scoreAt = t;
    fnum('+100', px + rr(-S * 0.2, S * 0.2), py - ER * 0.6, Math.round(S * 0.62), 'gold', null, 950, null, rr(-0.14, 0.14));
    if (!bonus) return;
    G.fx = G.fx.filter(function (f) { return f.k !== 'combo'; });   // 콤보 도장은 하나만 (새 숫자로 쾅)
    var cx = OX + S * COLS / 2, cy = BY + S * 1.35, col = ctier(n), m = Math.min(6, n);
    G.fx.push({ k: 'combo', n: n, bonus: bonus, at: t, x: cx, y: cy, col: col, kx: px, ky: py });
    ring(cx, cy, S * 0.5, S * (2.4 + 0.3 * m), 'rgba(' + col + ',', 560, 6); ring(cx, cy, S * 0.3, S * 1.5, 'rgba(255,255,255,', 300, 3);
    sparks(cx, cy, 10 + 3 * m, ['#ffffff', 'rgb(' + col + ')', '#fff3c0'], 8 + m);
    for (var i = 0; i < 8; i++) { var q = i / 8; G.parts.push({ x: px + (cx - px) * q, y: py + (cy - py) * q, vx: rr(-0.6, 0.6), vy: rr(-0.6, 0.6), g: 0, s: rr(2, 3.5) * S / 40, c: i % 2 ? '#ffffff' : 'rgb(' + col + ')', at: t + i * 18, life: 360, gl: true, sq: true }); }   // 격파 자리 → 콤보 도장으로 빛 꼬리
    shake(6 + 2 * m); sfx('combo', n);
    if (n >= 4) G.fx.push({ k: 'flashAll', at: t, col: col, a: 0.1 + 0.02 * m });
  }
  function hitFx(px, py, t) {                               // 명중 순간: 하얀 별빛(도트) + 작은 빛줄기, 콤보가 쌓일수록 크게
    var m = Math.min(6, G.kc + 1); G.fx.push({ k: 'star', x: px, y: py, at: t, r: S * (1.15 + 0.14 * m), rot: rr(-0.2, 0.2) });
    sparks(px, py, 6 + m, ['#ffffff', '#fff3c0', '#ffe066'], 10 + m);
  }
  function explode(x, py, ang, pts, label, noPop, quiet, mine) {   // quiet: 한꺼번에 많이 터질 때 화면 번쩍임 생략 / mine: 내 탱크 미사일 명중 → 별빛 + 콤보만큼 더 묵직하게
    var px = bx(x) + S / 2, t = now(); if (G.tut) tutKill();
    if (mine) hitFx(px, py, t);
    G.fx.push({ k: 'ghost', x: px, y: py, ang: ang, at: t });                  // 맞은 적이 하얗게 번쩍 커지며 사라짐
    boomFx(px, py, S * (quiet ? 1.5 : 2.2), t);                                                 // 불덩이(코드로 그림, 도트)
    G.fx.push({ k: 'wreck', x: x, py: py, ang: ang, at: t });
    if (!quiet) { G.fx.push({ k: 'flashAll', at: t, col: '255,150,60', a: 0.18 }); hitStop(mine ? 0.06 + 0.014 * Math.min(6, G.kc + 1) : 0.06); }
    if (!quiet) ring(px, py, S * 0.3, S * 2.2, 'rgba(255,190,90,', 500, 5); ring(px, py, S * 0.2, S * 1.3, 'rgba(255,255,255,', 280, 3);
    burst(px, py, quiet ? 6 : 12, ['#3a3530', '#6b6055', '#4a3a2a'], 6, 5, 0.3, 900);   // 쇳조각
    sparks(px, py, quiet ? 6 : 12, ['#ffffff', '#fff3c0', '#ffb13d', '#ff7a2a'], 9);   // 빛줄기 불꽃
    smoke(px, py - S * 0.2, quiet ? 3 : 5, S * 0.45);
    if (!noPop) pop(label || '+' + pts, px, py - ER * 0.6, label ? '#ffe066' : '#ffb13d', true);
    shake(12); sfx('boom', true);
  }
  // ---------- 아이템 ----------
  function dropItem(x, y, t) { var k = x + ',' + y, kind = G.items[k]; if (!kind) return; delete G.items[k]; G.loot[k] = { kind: kind, at: t };
    pop('아이템!', bx(x) + S / 2, by(y) - S * 0.2, '#9be37a'); }
  function pickup(x, y, t) { var k = x + ',' + y, L = G.loot[k]; if (!L) return; delete G.loot[k];
    var px = bx(x) + S / 2, py = by(y) + S / 2; ring(px, py, S * 0.3, S * 1.8, 'rgba(160,255,140,', 420, 5); burst(px, py, 14, ['#fff', '#9be37a', '#ffe066'], 4, 4, 0.1, 500); sfx('gain');
    // v182: 아이템은 점수 없음 (점수는 내 탱크로 격파할 때만)
    if (L.kind === 'plane') callPlane(t); else useMark(t, L.fac); if (G.tut) tutPicked(L); }
  function callPlane(t) {                                   // 비행기: 적진을 돌며 랜덤으로 최대 3대 폭격
    var pl = { at: t, dur: 3800, left: 3, nextDrop: t + 850 };   // 상공을 도는 동안 그때 있는 적 탱크를 골라 투하 (나중에 나온 탱크도 맞음)
    G.planes.push(pl); if (!G.tut) G.fx.push({ k: 'bigtext', t: '공습!', sub: '적 탱크 최대 3대 폭격', at: t }); G.banner = null; sfx('scout');
  }
  function planePos(pl, t) { var q = Math.min(1, (t - pl.at) / pl.dur), cx = OX + S * COLS / 2, cy = EY + EROWS * ER * 0.5, rx = S * COLS * 0.38, ry = EROWS * ER * 0.42;
    if (q < 0.18) { var a = q / 0.18; return { x: cx + (1 - a) * W * 0.1, y: H + S * 2 - (H + S * 2 - (cy + ry)) * a, h: -Math.PI / 2 }; }      // 아래에서 날아 올라옴
    if (q < 0.85) { var b = (q - 0.18) / 0.67, ang = Math.PI / 2 - b * Math.PI * 2.2; return { x: cx + Math.cos(ang) * rx, y: cy + Math.sin(ang) * ry, h: ang - Math.PI / 2 }; }   // 적진을 돌며
    var c = (q - 0.85) / 0.15, endA = Math.PI / 2 - Math.PI * 2.2, ex = cx + Math.cos(endA) * rx, ey0 = cy + Math.sin(endA) * ry; return { x: ex + c * W * 0.6, y: ey0 - c * S * 6, h: -0.6 }; }
  function useMark(t, ff) {                                  // 세력 마크: 기술 바로 발동
    var f = ff || G.fac;
    if (f === 'surge') {                                     // 서지: 적이 쏜 블록 전부 사라짐
      skillStart('surge', t); G.fx.push({ k: 'flashAll', at: t, col: '120,230,255', a: 0.4 });
      var n = 0, top = BY - S * 1.2, bot = TY + S * 0.5;
      for (var y = 0; y < ROWS; y++) for (var x = 0; x < COLS; x++) if (G.board[y][x] === ROCK) { G.board[y][x] = 0; n++;   // 해일 물마루가 그 줄에 닿는 순간 부서져 쓸려 감
        var d = (1 - Math.sqrt(Math.max(0, 1 - (bot - by(y) - S / 2) / (bot - top)))) * SURGE_SWEEP; G.fx.push({ k: 'cell', x: x, y: y, at: t + d, tint: ROCK, wet: true });
        (function (x, y, d) { setTimeout(function () { if (!G) return; var px = bx(x) + S / 2, py = by(y) + S / 2; for (var k = 0; k < 10; k++) G.parts.push({ x: px + rr(-S, S) * 0.4, y: py + rr(-S, S) * 0.4, vx: rr(-2, 2), vy: rr(-6, -2) * S / 40, g: 0.25, s: rr(2.5, 5) * S / 40, c: ['#ffffff', '#c8f6ff', '#4fd8ff', '#2a2a2e', '#55555c'][rnd(5)], at: now(), life: rr(500, 850), sq: k % 2 === 0 }); }, d); })(x, y, d); }
      if (!G.tut) G.fx.push({ k: 'bigtext', t: '서지 해일!', sub: '적 블록 ' + n + '개 쓸어버림', at: t, col: '79,216,255' });
    } else if (f === 'gale') {                               // 게일: 적 진영 네 줄 모두에 보라 벼락 → 적 탱크 전멸 (v179, 홍균님)
      var allE = G.en.slice().sort(function (a, b) { return b.r - a.r || a.x - b.x; });
      skillStart('gale', t); pixRange();
      for (var lr = EROWS - 1; lr >= 0; lr--) { var ly = ey(lr) + ER / 2, k0 = EROWS - 1 - lr;   // 맨 앞줄부터 가로 번개 (두 번씩)
        bolt(PX0 - 10, ly + rr(-ER, ER) * 0.2, PX1 + 10, ly, { at: t + 40 + k0 * 80, life: 520, disp: ER * 0.55, w: S * 0.11, nb: 4 });
        bolt(PX1 + 10, ly, PX0 - 10, ly + rr(-ER, ER) * 0.2, { at: t + 330 + k0 * 60, life: 420, disp: ER * 0.5, w: S * 0.08 }); }
      G.fx.push({ k: 'flashAll', at: t + 80, col: '210,170,255', a: 0.4 });
      var lastZ = null;
      allE.forEach(function (e, i) { G.en.splice(G.en.indexOf(e), 1); var dd = { e: e, until: t + 3000 }; G.dying.push(dd); G.kills++;
        setTimeout(function () { if (!G) return; var py = enemyY(e), px = bx(e.x) + S / 2, tz = now(); dd.until = 0;   // 차례로 내리꽂힘 + 바로 전 벼락과 사슬로 이어짐
          bolt(px + rr(-S, S), EY - S * 1.2, px, py, { life: 280, w: S * 0.1 }); if (lastZ && tz - lastZ.at < 350) bolt(lastZ.x, lastZ.y, px, py, { life: 240, w: S * 0.06, nb: 1 }); lastZ = { x: px, y: py, at: tz };
          if (G.sk) G.sk.cf = 1; sparks(px, py, 6, ['#ffffff', '#e0ccff', '#a070ff'], 6); ring(px, py, S * 0.2, S * 1.4, 'rgba(200,160,255,', 360, 4);
          explode(e.x, py, e.ang, 0, null, true, i > 0); }, 200 + i * 45); });
      if (!G.tut) G.fx.push({ k: 'bigtext', t: '게일 낙뢰!', sub: allE.length ? '적 탱크 ' + allE.length + '대 전멸' : '적이 없다', at: t, col: '197,139,255' });
    } else {                                                 // 솔라: 적 전장에 빛이 내려 적 탱크 5초 무력화 (움직임·발사 멈춤, 날아오던 돌덩이도 사라짐)
      G.frozenUntil = t + SOLAR_MS; G.frozenAt = t;
      G.en.forEach(function (e) { if (isFinite(e.reloadAt)) e.reloadAt += SOLAR_MS; e.fireAt = 0; e.target = null; e.aimAng = Math.PI; });
      G.spawnAt += SOLAR_MS;
      G.shells.forEach(function (sh) { var q = Math.min(1, (t - sh.at) / sh.dur), px = sh.x0 + (sh.x1 - sh.x0) * q, py = sh.y0 + (sh.y1 - sh.y0) * q - Math.sin(q * Math.PI) * sh.arc; burst(px, py, 10, ['#fff6c0', '#ffd451', '#ffffff'], 3.5, 3, 0.1, 500); }); G.shells = [];
      skillStart('solar', t); G.fx.push({ k: 'flashAll', at: t, col: '255,230,150', a: 0.45 });
      if (!G.tut) G.fx.push({ k: 'bigtext', t: '솔라 플레어!', sub: '적 탱크 5초 무력화', at: t, col: '255,212,81' });
    }
    G.banner = null; shake(10); sfx('ultReady'); checkFit();
  }
  function checkFit() {
    if (G.over || G.tut) return;
    var live = G.tray.filter(Boolean); if (live.some(function (p) { return anyFit(p); })) return;
    if (live.some(function (p) { return anyFit(p, true); }) && canTankMove()) { banner('탱크를 옮겨 자리를 만드세요!', '#ffe066'); return; }
    over();
  }
  function canTankMove() { var t = G.tank; return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(function (d) { var x = t.x + d[0], y = t.y + d[1]; return x >= 0 && x < COLS && y >= 0 && y < ROWS && !G.board[y][x]; }); }
  function over() {
    G.over = true; G.endSec = gsec(); sfx('bad');
    if (!G.tut && G.endSec >= 5) { if (G.endSec > (G.prevBest || 0)) { LUCK.streak = 0; LUCK.best = Math.floor(G.endSec); } else LUCK.streak++; LUCK.plays++;   // 몰래 돕기: 연패 세기
      try { localStorage.setItem('tank_lose_streak', LUCK.streak); localStorage.setItem('tank_plays', LUCK.plays); } catch (e) { } }
    var nb = G.score > best; if (nb) { best = G.score; try { localStorage.setItem('tank_easy_best2', best); } catch (e) { } }
    banner('놓을 곳이 없다!', '#ff6a5a');
    // 마지막 연출: 전장의 적 탱크가 일제히 나를 조준·발사 → 내 탱크 폭파 (적이 없으면 서너 대가 한꺼번에 몰려옴)
    var t = now(), tk = G.tank, enter = 0;
    if (!G.en.length) { var cols = []; for (var x = 0; x < COLS; x++) cols.push(x); cols.sort(function () { return Math.random() - 0.5; });
      cols.slice(0, 3 + rnd(2)).forEach(function (x) { G.en.push({ x: x, r: -1, enterTo: rr(0.8, 2.2), hp: 1, parked: false, queued: false, ang: Math.PI, aimAng: Math.PI, reloadAt: Infinity, recoil: 0 }); }); enter = 750; }
    var tx = bx(tk.x) + S / 2, ty = by(tk.y) + S / 2, n = G.en.length, gap = Math.min(150, 1500 / Math.max(1, n)), aimAt = t + enter + 350;
    G.fin = { at: t, aimAt: aimAt, shots: [], blowAt: 0, nb: nb };
    G.en.forEach(function (e) { e.fireAt = 0; e.target = null; });
    G.en.slice().sort(function () { return Math.random() - 0.5; }).forEach(function (e, i) { G.fin.shots.push({ e: e, at: aimAt + 380 + i * gap, fired: false }); });
    G.fin.blowAt = aimAt + 380 + (n - 1) * gap + 330;
    G.shells = [];
  }
  function finale(t, dt) {
    var F = G.fin, tk = G.tank, tx = bx(tk.x) + S / 2, ty = by(tk.y) + S / 2;
    G.en.forEach(function (e) { if (e.enterTo != null && e.r < e.enterTo) { e.r = Math.min(e.enterTo, e.r + dt / 750 * (e.enterTo + 1)); }
      if (t >= F.aimAt) { var cy = enemyY(e); e.aimAng = Math.atan2(tx - (bx(e.x) + S / 2), -(ty - cy)); } });
    F.shots.forEach(function (sh) { if (sh.fired || t < sh.at) return; sh.fired = true; var e = sh.e, cx = bx(e.x) + S / 2, cy = enemyY(e), mx = cx + Math.sin(e.ang) * S * 0.5, my = cy - Math.cos(e.ang) * S * 0.5;
      e.recoil = 1; G.fx.push({ k: 'muzzle', x: mx, y: my, ang: e.ang, at: t }); burst(mx, my, 6, ['#fff3c0', '#ffb13d'], 3, 3, 0.05, 300);
      G.fx.push({ k: 'tracer', x0: mx, y0: my, x1: tx + rr(-S * 0.25, S * 0.25), y1: ty + rr(-S * 0.25, S * 0.25), at: t, dur: 240 }); sfx('launch'); });
    if (!F.blown && t >= F.blowAt) { F.blown = true; tk.dead = true;
      G.fx.push({ k: 'boom', px: tx, py: ty, at: t, big: true }); G.fx.push({ k: 'boom', px: tx + S * 0.4, py: ty - S * 0.3, at: t + 120 }); G.fx.push({ k: 'boom', px: tx - S * 0.4, py: ty + S * 0.2, at: t + 240 });
      G.fx.push({ k: 'flashAll', at: t, col: '255,120,60', a: 0.5 }); ring(tx, ty, S * 0.4, S * 4, 'rgba(255,170,80,', 700, 8); ring(tx, ty, S * 0.2, S * 2.4, 'rgba(255,255,255,', 400, 4);
      burst(tx, ty, 40, ['#fff3c0', '#ffb13d', '#ff6a2a', '#3a3530', '#6b6055', FAC[G.fac].col], 9, 7, 0.22, 1100);
      shake(22); sfx('boom', true); sfx('over');
      setTimeout(function () { showEnd(F.nb); }, 1500); }
    if (tk.dead && Math.random() < dt / 60) G.parts.push({ x: tx + rr(-S * 0.2, S * 0.2), y: ty - S * 0.2, vx: rr(-0.3, 0.3), vy: rr(-1.4, -0.6), g: 0, s: rr(6, 11), c: 'rgba(40,36,32,.6)', at: t, life: 1200, smoke: true });
  }
  // 한 칸만 비어 있는 줄 (내 탱크가 가서 채우면 깨짐)
  function lureLines() {
    var out = [], tk = G.tank, dst = tk.path.length ? tk.path[tk.path.length - 1] : [tk.x, tk.y];   // 움직이는 중에도 계속 표시 (도착할 칸 기준)
    function chk(cells, isRow, idx) { var emp = [], hasT = false; cells.forEach(function (c) { if (c[0] === dst[0] && c[1] === dst[1]) hasT = true; else if (!G.board[c[1]][c[0]]) emp.push(c); });
      if (emp.length === 1 && !hasT && pathTo(emp[0][0], emp[0][1])) out.push({ row: isRow, i: idx, c: emp[0] }); }
    for (var y = 0; y < ROWS; y++) { var a = []; for (var x = 0; x < COLS; x++) a.push([x, y]); chk(a, true, y); }
    for (var x2 = 0; x2 < COLS; x2++) { var b = []; for (var y2 = 0; y2 < ROWS; y2++) b.push([x2, y2]); chk(b, false, x2); }
    return out;
  }

  // ---------- 탱크 이동 ----------
  function pathTo(tx, ty, sx, sy) {
    if (sx == null) { sx = G.tank.x; sy = G.tank.y; }
    var prev = {}, q = [[sx, sy]], k0 = sx + ',' + sy; prev[k0] = null;
    while (q.length) { var c = q.shift(); if (c[0] === tx && c[1] === ty) break;
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) { var x = c[0] + d[0], y = c[1] + d[1], k = x + ',' + y; if (x < 0 || x >= COLS || y < 0 || y >= ROWS || G.board[y][x] || k in prev) return; prev[k] = c; q.push([x, y]); }); }
    var key = tx + ',' + ty; if (!(key in prev)) return null;
    var path = [], cur = [tx, ty]; while (cur && !(cur[0] === sx && cur[1] === sy)) { path.unshift(cur); cur = prev[cur[0] + ',' + cur[1]]; }
    return path;
  }
  function stepMs(t) { return t < G.boostUntil ? STEP / 1.5 : STEP; }

  // ---------- 입력 ----------
  function slotRect(i) { var w = S * COLS / 3; return { x: OX + i * w, y: TY + 6, w: w, h: TH - 12 }; }
  function inR(r, p) { return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h; }
  function pcSize(pc) { var w = 0, h = 0; pc.cells.forEach(function (c) { w = Math.max(w, c[0] + 1); h = Math.max(h, c[1] + 1); }); return { w: w, h: h }; }
  function dropRaw(p) { var z = pcSize(G.tray[G.drag.i]); var cx = p.x - z.w * S / 2, cy = p.y - S * 1.7 - z.h * S / 2; return { fx: (cx - OX) / S, fy: (cy - BY) / S }; }
  function dropCell(p) {                                    // 손가락 위치에서 가장 가까운 '놓을 수 있는' 자리로 살짝 맞춰 줌
    if (G.tut) { var tst = TUT[G.tut.i]; if (tst && tst.act === 'drag') return { gx: tst.tgt[0], gy: tst.tgt[1], ok: tutDropOk(p, G.drag && G.drag.p0) }; }   // 튜토리얼: 판 위 어디에 놓아도 정답 자리로
    var r = dropRaw(p), gx = Math.round(r.fx), gy = Math.round(r.fy), pc = G.tray[G.drag.i];
    if (canPlace(pc, gx, gy)) return { gx: gx, gy: gy, ok: true };
    var c = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]].map(function (d) { return { gx: gx + d[0], gy: gy + d[1], dd: Math.hypot(gx + d[0] - r.fx, gy + d[1] - r.fy) }; })
      .filter(function (q) { return q.dd < 1.05 && canPlace(pc, q.gx, q.gy); }).sort(function (a, b) { return a.dd - b.dd; });
    return c.length ? { gx: c[0].gx, gy: c[0].gy, ok: true } : { gx: gx, gy: gy, ok: false };
  }
  function tankGoal(p) {                                    // 손가락 아래 칸: 탱크가 갈 수 있으면 초록, 아니면 빨강
    var gx = Math.floor((p.x - OX) / S), gy = Math.floor((p.y - BY) / S), tk = G.tank;
    if (gx < 0 || gx >= COLS || gy < 0 || gy >= ROWS) return null;
    var from = tk.path.length ? tk.path[0] : [tk.x, tk.y];
    if (gx === from[0] && gy === from[1]) return { gx: gx, gy: gy, ok: true, path: tk.path.length ? [from] : [] };
    if (G.board[gy][gx]) return { gx: gx, gy: gy, ok: false };
    var path = pathTo(gx, gy, from[0], from[1]); if (!path) return { gx: gx, gy: gy, ok: false };
    return { gx: gx, gy: gy, ok: true, path: tk.path.length ? [from].concat(path) : path };
  }
  function tutDropOk(p, p0) {                                // 튜토리얼: 조금만 끌어 올려도(또는 판 위면) 정답 자리에 들어감
    if (p.y < TY) return true; if (!p0) return false; return p0.y - p.y > S * 0.5 || Math.hypot(p.x - p0.x, p.y - p0.y) > S * 1.1; }
  function trayHit(p) {                                     // 아래 조각 칸: 칸 사이·가장자리까지 넓게 잡힘
    if (p.y < TY) return -1; var i = Math.max(0, Math.min(2, Math.floor((p.x - OX) / (S * COLS / 3)))); return G.tray[i] ? i : -1;
  }
  // 터치 먹통 방지: 손가락 하나만 따라감. 손가락을 뗀 신호를 놓쳐 '잡고 있는 중' 상태가 남으면, 다음 터치 때 지우고 새로 시작
  var PID = null;
  function dropHold() { if (G) { G.drag = null; G.touch = null; } PID = null; }
  cv.addEventListener('pointerdown', function (e) {
    if (!G || G.over) return;
    var rc0 = cv.getBoundingClientRect(); if (Math.abs(rc0.width - W) > 1 || Math.abs(rc0.height - H) > 1) layout();   // 화면 크기가 몰래 바뀌었으면 터치 전에 바로 맞춤
    if (G.drag || G.touch) dropHold();                         // 남아 있던 잡기 상태(뗀 신호 놓침·두 번째 손가락)는 버림
    PID = e.pointerId; var p = pt(e);
    try { cv.setPointerCapture(e.pointerId); } catch (er) { }
    if (G.tut) { if (!tutDown(p)) return; }
    if (G.opening && p.y >= TY) { sfx('bad'); pop('먼저 탱크를 빈칸으로!', W / 2, TY - S * 0.5, '#ffe066', true); return; }   // 오프닝: 블록 칸 잠김
    var i = trayHit(p); if (i >= 0) { G.drag = { i: i, p: p, p0: p, at: performance.now(), moved: false }; G.touch = null; return; }   // 아직 '톡'인지 '끌기'인지 모름 → 움직이면 끌기
    G.touch = { p: p, g: tankGoal(p) };
  });
  cv.addEventListener('pointermove', function (e) { if (!G || (PID != null && e.pointerId !== PID)) return; var p = pt(e);
    if (G.drag) { G.drag.p = p; if (!G.drag.moved && Math.hypot(p.x - G.drag.p0.x, p.y - G.drag.p0.y) > TAP_MOVE) { G.drag.moved = true; sfx('pick'); } } else if (G.touch) { G.touch.p = p; G.touch.g = tankGoal(p); } });
  function release(e, cancel) {
    if (!G || (PID != null && e.pointerId !== PID)) return; PID = null; var p = pt(e);
    if (G.drag && !G.drag.moved) { var dg = G.drag; G.drag = null; if (cancel) return;   // 거의 안 움직이고 금방 뗐으면 = 톡 → 회전 (꾹 누르고만 있다 떼면 아무 일 없음)
      if (performance.now() - dg.at < TAP_MS && !G.over) { if (!G.tut) rotatePiece(dg.i); else tutTapPiece(dg.i); } return; }
    if (G.drag) { var r0p = G.drag.p0, d = dropCell(p), r0 = dropRaw(p), i = G.drag.i; G.drag = null; if (cancel) return;
      if (G.tut) { var stR = TUT[G.tut.i]; if (stR.rot && !G.tut.rotated) { sfx('bad'); pop('먼저 블록을 톡 눌러 돌려라!', W / 2, TY - S * 0.6, '#ffe066', true); return; } var st = TUT[G.tut.i]; if (st.act === 'drag' && tutDropOk(p, r0p)) { place(i, st.tgt[0], st.tgt[1]); G.tut.acted = true; } else sfx('bad'); return; }
      if (!G.over && d.ok) place(i, d.gx, d.gy); else if (p.y < TY) sfx('bad'); return; }
    if (G.touch && !G.over) { var g = cancel ? null : tankGoal(p); G.touch = null; if (cancel) return; if (!g && !G.tut) return;
      if (G.tut) { var st2 = TUT[G.tut.i]; if (!(st2.act === 'tap' || st2.act === 'mark')) return;    // 튜토리얼: 조준경 근처(2칸 안)만 눌러도 그 칸으로
        var tcx2 = bx(st2.tgt[0]) + S / 2, tcy2 = by(st2.tgt[1]) + S / 2;
        if (Math.hypot(p.x - tcx2, p.y - tcy2) > S * 2.2) { sfx('bad'); pop('조준경 칸을 눌러라!', tcx2, tcy2 - S, '#ffe066'); return; }
        g = tankGoal({ x: tcx2, y: tcy2 }); if (!g || !g.ok) return; G.tut.acted = true; }
      if (g.ok && g.path.length) { var tk = G.tank; if (!tk.path.length) tk.at = now(); tk.path = g.path; sfx('step'); G.fx.push({ k: 'goal', x: g.gx, y: g.gy, at: now() }); }
      else if (!g.ok) { sfx('bad'); pop('갈 수 없어요', bx(g.gx) + S / 2, by(g.gy), '#ff8a7a'); } }
  }
  cv.addEventListener('pointerup', function (e) { release(e, false); });
  cv.addEventListener('pointercancel', function (e) { release(e, true); });
  cv.addEventListener('lostpointercapture', function (e) { if (PID != null && e.pointerId === PID) release(e, true); });   // 손가락을 놓쳤으면 잡기 상태 정리
  document.addEventListener('visibilitychange', function () { if (document.hidden) dropHold(); else setTimeout(layout, 60); });
  window.addEventListener('blur', dropHold);

  // ---------- 진행 ----------
  var lastT = 0;
  function update(t) {
    if (!G) return;
    var dt = Math.min(50, t - (lastT || t)); lastT = t;
    var tk = G.tank, sm = stepMs(t);
    if (!G.over && tk.path.length && tk.path.some(function (c) { return G.board[c[1]][c[0]]; })) {   // 가는 길에 블록(적 포탄·내가 놓은 블록)이 생기면 뚫고 가지 않음
      var dest = tk.path[tk.path.length - 1], nb = G.board[tk.path[0][1]][tk.path[0][0]];
      var np = null, ok = dest && !G.board[dest[1]][dest[0]], n0 = tk.path[0];
      if (nb) { tk.at = t; if (ok) np = pathTo(dest[0], dest[1]); }                             // 바로 앞 칸이 막힘 → 제자리에서 다시 길 찾기
      else if (ok) { var rest = (n0[0] === dest[0] && n0[1] === dest[1]) ? [] : pathTo(dest[0], dest[1], n0[0], n0[1]); if (rest) np = [n0].concat(rest); }   // 더 앞이 막힘 → 지금 가던 한 칸은 마저 가고 돌아감
      if (np && np.length) tk.path = np; else { tk.path = []; pop('길이 막혔다!', bx(tk.x) + S / 2, by(tk.y) - S * 0.2, '#ff8a7a'); sfx('bad'); lineCheck(); checkFit(); }
    }
    if (!G.over && tk.path.length && t - tk.at >= sm) { var c = tk.path.shift(); tk.x = c[0]; tk.y = c[1]; tk.at = t; pickup(tk.x, tk.y, t); if (!tk.path.length) { lineCheck(); checkFit(); } }
    // 탱크 머리 방향: 탱크대전처럼 가는 쪽으로 돌면서 이동, 멈추면 다시 정면(위)
    var angT = 0; if (tk.path.length) { var nx = tk.path[0][0] - tk.x, ny = tk.path[0][1] - tk.y; if (nx || ny) angT = Math.atan2(nx, -ny); }
    if (tk.ang == null) tk.ang = 0; var dA = angT - tk.ang; while (dA > Math.PI) dA -= Math.PI * 2; while (dA < -Math.PI) dA += Math.PI * 2; var stepA = 0.22 * dt / 16.7; tk.ang += Math.max(-stepA, Math.min(stepA, dA)); if (Math.abs(dA) < 0.01) tk.ang = angT;
    if (tk.path.length) { var q = Math.min(1, (t - tk.at) / sm); tk.fx = tk.x + (tk.path[0][0] - tk.x) * q; tk.fy = tk.y + (tk.path[0][1] - tk.y) * q; } else { tk.fx = tk.x; tk.fy = tk.y; }
    if (t < G.boostUntil && tk.path.length) { tk.trail.push({ x: tk.fx, y: tk.fy, at: t }); }
    tk.trail = tk.trail.filter(function (p) { return t - p.at < 260; });
    if (G.tut) tutUpdate(t); else if (G.opening) openingUpdate(t, dt); else if (!G.over) moveEnemies(t, dt); else if (G.fin) finale(t, dt);
    // 적 탱크: 조준 회전, 발사, 리로드
    G.en.forEach(function (e) {
      var da = e.aimAng - e.ang; while (da > Math.PI) da -= 6.283; while (da < -Math.PI) da += 6.283; e.ang += da * Math.min(1, dt / 90);
      e.recoil = Math.max(0, e.recoil - dt / 260);
      if (driving(e) && e.r > -0.5 && Math.random() < dt / 70) { var dy0 = enemyY(e, t) - ER * 0.45, side = Math.random() < 0.5 ? -1 : 1;
        G.parts.push({ x: bx(e.x) + S / 2 + side * S * 0.3 + rr(-2, 2), y: dy0, vx: side * rr(0.1, 0.5), vy: rr(-0.6, -0.1), g: 0, s: rr(3, 6), c: 'rgba(170,150,120,.55)', at: t, life: 600, smoke: true }); }
      if (t < (G.frozenUntil || 0)) return;                   // 솔라 무력화 중: 발사도 멈춤
      var r2 = row2(e); if (r2 && !e.g2) { e.g2 = true; e.fireAt = 0; e.rl = backReload(); e.reloadAt = t + 1200 + Math.random() * 3000; } else if (!r2 && e.g2) { e.g2 = false; if (!e.parked) { e.fireAt = 0; e.reloadAt = Infinity; } }
      if (G.over || G.opening || !gunner(e)) return;
      if (e.fireAt && t >= e.fireAt) { enemyShoot(e, t); return; }
      if (!e.fireAt && t >= e.reloadAt) enemyFire(e, t);
      if (!e.fireAt && t > e.reloadAt - (e.rl || RELOAD) + 900) e.aimAng = Math.PI;     // 쏘고 나면 다시 정면
    });
    G.shells = G.shells.filter(function (s) { if (t - s.at >= s.dur) { if (!G.over) shellLand(s); return false; } return true; });
    G.planes = G.planes.filter(function (pl) {
      var q = (t - pl.at) / pl.dur;
      if (!G.over && pl.left > 0 && q > 0.2 && q < 0.86 && t >= pl.nextDrop) { var live = G.en.filter(function (e) { return e.r > -0.6 && (!G.tut || e.tplane); });
        if (live.length) { var e = live[rnd(live.length)], pp = planePos(pl, t); pl.left--; pl.nextDrop = t + 520;
          G.en.splice(G.en.indexOf(e), 1); G.dying.push({ e: e, until: t + 460 }); G.kills++;
          G.bombs = G.bombs || []; G.bombs.push({ x0: pp.x, y0: pp.y, e: e, at: t, dur: 460 }); sfx('launch'); } }
      return t - pl.at < pl.dur; });
    G.bombs = (G.bombs || []).filter(function (b) { if (t - b.at < b.dur) return true; explode(b.e.x, enemyY(b.e), b.e.ang, 0, null, true); return false; });
    G.shots = G.shots.filter(function (s) { if (t < s.at) return true;
      if (s.how) { var hp = Math.min(1, (t - s.at) / s.dur), ho = howPos(s, hp * hp * (1.35 - 0.35 * hp));   // 곡사포: 연기 꼬리
        if (Math.random() < 0.95) G.parts.push({ x: ho.x + rr(-2, 2), y: ho.y + rr(-2, 2), vx: rr(-0.3, 0.3), vy: rr(-0.3, 0.3), g: 0, s: rr(4, 7), c: Math.random() < 0.35 ? '#ffb13d' : 'rgba(200,190,180,.65)', at: t, life: 480, smoke: true });
        if (t - s.at >= s.dur) { howLand(s); return false; } return true; }
      if (s.pierce) { var pp = Math.min(1, (t - s.at) / s.dur), py2 = s.y0 + (s.ty - s.y0) * pp * pp * (0.6 + 0.4 * pp) / 1, xx2 = bx(s.x) + S / 2;
        s.tgts.forEach(function (dd) { if (dd.done) return; var ty2 = enemyY(dd.e); if (py2 - S * 0.5 <= ty2) { dd.done = true; dd.until = 0; s.hits++; explode(s.x, ty2, dd.e.ang, 0, null, true, s.hits > 1, true); killScore(bx(s.x) + S / 2 + (s.hits % 2 ? 1 : -1) * S * 0.9, ty2); } });   // 드릴탄: 한 대씩 맞을 때마다 100점 + 콤보
        for (var q = 0; q < 3; q++) G.parts.push({ x: xx2 + rr(-S * 0.25, S * 0.25), y: py2 + S * 0.5, vx: rr(-2.5, 2.5), vy: rr(0.5, 3), g: 0.15, s: rr(2, 4), c: ['#fff6c0', '#ffd451', '#ff9a1f'][rnd(3)], at: t, life: 380 });
        if (t - s.at >= s.dur) return false; return true; }
      if (t - s.at >= s.dur) { shotLand(s); return false; }
      var p = (t - s.at) / s.dur, yy = s.y0 + (s.ty - s.y0) * ease(p);
      if (Math.random() < 0.9) G.parts.push({ x: bx(s.x) + S / 2 + rr(-3, 3), y: yy + S * 0.45, vx: rr(-0.4, 0.4), vy: rr(0.5, 1.4), g: 0, s: rr(4, 8), c: Math.random() < 0.4 ? '#ffb13d' : 'rgba(200,190,180,.7)', at: t, life: 420, smoke: true });
      return true; });
    G.dying = G.dying.filter(function (d) { return t < d.until; });
    for (var lk2 in G.loot) if (!G.tut && t - G.loot[lk2].at > 5000) { var lq = lk2.split(','); burst(bx(+lq[0]) + S / 2, by(+lq[1]) + S / 2, 8, ['#ffffff', '#cccccc'], 2.5, 3, 0, 400); delete G.loot[lk2]; }
    G.parts = G.parts.filter(function (p) { var a = t - p.at; if (a > p.life) return false; if (a < 0) return true; p.vy += p.g * dt / 16; p.x += p.vx * dt / 16; p.y += p.vy * dt / 16; return true; });
    updateFx(t, dt);
  }
  function ease(p) { return p * p * (1.6 - 0.6 * p); }

  // =================== 도트 FX (오션 럼블 방식, 2026-11-11) ===================
  // 효과를 그림 파일 없이 코드로 매 프레임 그리고 → 작은 화면에 그린 뒤 색·투명도를 몇 단계로 줄여(바둑판 점) → 크게 키워 붙인다.
  // 탱크·블록 그림은 그대로(또렷하게), 폭발·불꽃·연기·벼락·물결·태양 같은 효과만 도트. 가늘고 섬세한 빛줄기·화면 번쩍임·글씨는 매끈하게.
  var PXS = 2, PX0 = 0, PX1 = 0;                                       // 도트 한 칸 = 화면 2칸 / 도트 화면 가로 범위(PC에서 너무 넓으면 판 둘레만)
  var pixCv = document.createElement('canvas'), pixCtx = pixCv.getContext('2d', { willReadFrequently: true });
  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];   // 4x4 바둑판 점 순서
  function pixRange() { var pad = S * 3.5; PX0 = Math.max(0, Math.floor(OX - pad)); PX1 = Math.min(W, Math.ceil(OX + S * COLS + pad)); }
  function pixLayer(fn, comp) {
    pixRange(); var pw = Math.ceil((PX1 - PX0) / PXS) + 1, ph = Math.ceil(H / PXS) + 1;
    if (pixCv.width !== pw || pixCv.height !== ph) { pixCv.width = pw; pixCv.height = ph; }
    pixCtx.setTransform(1, 0, 0, 1, 0, 0); pixCtx.globalCompositeOperation = 'source-over'; pixCtx.globalAlpha = 1; pixCtx.clearRect(0, 0, pw, ph);
    pixCtx.setTransform(1 / PXS, 0, 0, 1 / PXS, -PX0 / PXS, 0);          // 게임 좌표 그대로 쓰도록 맞춤
    var main = ctx, n = 0; ctx = pixCtx;
    try { n = fn(); } finally { ctx = main; }                             // fn 안의 그리기는 전부 작은 화면으로
    if (!n) return;                                                      // 그릴 게 없으면 건너뜀(성능)
    var im = pixCtx.getImageData(0, 0, pw, ph), d = im.data;
    for (var y = 0; y < ph; y++) for (var x = 0; x < pw; x++) {
      var i = (y * pw + x) * 4, a = d[i + 3]; if (!a) continue;
      var b = (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16, av = a / 255; if (av < 0.16) { d[i + 3] = 0; continue; }   // 아주 옅은 번짐은 버림
      d[i + 3] = Math.max(0.25, Math.floor(av * 4 + b) / 4) * 255;                                            // 투명도 4단계
      for (var c = 0; c < 3; c++) d[i + c] = Math.min(255, Math.round(Math.floor(d[i + c] / 255 * 9 + b * 0.8) * 28.3 + 6));   // 색 10단계
    }
    pixCtx.putImageData(im, 0, 0);
    ctx.save(); ctx.imageSmoothingEnabled = false; ctx.globalAlpha = 1; ctx.globalCompositeOperation = comp;
    ctx.drawImage(pixCv, PX0, 0, pw * PXS, ph * PXS); ctx.restore();     // 번짐 없이 크게
  }
  // ---- 타격감: 잠깐 멈춤(hitStop) · 화면 쿵(punch) ----
  var hsUntil = 0, lastReal = 0;
  function hitStop(sec) { hsUntil = Math.max(hsUntil, performance.now() + sec * 1000); }
  function slowClock() { var rn = performance.now(), rdt = Math.min(50, rn - (lastReal || rn)); lastReal = rn; if (rn < hsUntil && !CLK.paused) CLK.off += rdt * 0.92; }
  var WHC = {};
  function whiteOf(k) { var im = IM[k]; if (!im) return null; if (WHC[k]) return WHC[k];   // 맞은 적: 흰색으로 칠한 사본(한 번만 만듦)
    var c = document.createElement('canvas'); c.width = im.width; c.height = im.height; var g = c.getContext('2d'); g.drawImage(im, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); return (WHC[k] = c); }
  function wob(x, t, s) { return Math.sin(x * 0.021 + t * 0.004 + s) * 0.5 + Math.sin(x * 0.047 - t * 0.006 + s * 2) * 0.3 + Math.sin(x * 0.11 + t * 0.011 + s * 3) * 0.2; }
  // ---- 벼락: 중간점을 흔들어 쪼개기 + 곁가지, 0.045초마다 모양을 새로 ----
  var BCOL = { gale: ['150,90,255', '214,184,255'], surge: ['40,170,255', '170,240,255'], solar: ['255,170,40', '255,236,160'] };
  function zig(x0, y0, x1, y1, disp, it) { var pts = [[x0, y0], [x1, y1]];
    for (var k = 0; k < (it || 5); k++) { var np = [pts[0]]; for (var i = 1; i < pts.length; i++) { var a = pts[i - 1], b = pts[i], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, o = rr(-1, 1) * disp; np.push([(a[0] + b[0]) / 2 - dy / L * o, (a[1] + b[1]) / 2 + dx / L * o], b); } pts = np; disp *= 0.55; }
    return pts; }
  function mkBolt(b) { b.pts = zig(b.x0, b.y0, b.x1, b.y1, b.disp); b.br = [];
    var dx = b.x1 - b.x0, dy = b.y1 - b.y0, L = Math.hypot(dx, dy), nb = b.nb == null ? 2 + rnd(3) : b.nb;
    for (var i = 0; i < nb; i++) { var p = b.pts[4 + rnd(Math.max(1, b.pts.length - 8))], ang = Math.atan2(dy, dx) + rr(-0.9, 0.9), len = L * rr(0.08, 0.22); b.br.push(zig(p[0], p[1], p[0] + Math.cos(ang) * len, p[1] + Math.sin(ang) * len, len * 0.25, 4)); } }
  function bolt(x0, y0, x1, y1, o) { o = o || {}; if (!G.bolts) G.bolts = [];
    var b = { x0: x0, y0: y0, x1: x1, y1: y1, at: o.at || now(), life: o.life || 300, disp: o.disp == null ? Math.hypot(x1 - x0, y1 - y0) * 0.12 : o.disp, w: o.w || S * 0.09, col: BCOL[o.col || 'gale'], nb: o.nb, regen: 0 };
    mkBolt(b); G.bolts.push(b); return b; }
  function drawBolt(b, t) { var a = t - b.at; if (a < 0) return 0; var al = (a < 60 ? 1 : Math.pow(Math.max(0, 1 - (a - 60) / (b.life - 60)), 0.7)) * (0.7 + 0.3 * Math.random());
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    function line(p, w, col) { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]); for (var i = 1; i < p.length; i++) ctx.lineTo(p[i][0], p[i][1]); ctx.stroke(); }
    var all = [[b.pts, 1]].concat(b.br.map(function (q) { return [q, 0.55]; }));
    all.forEach(function (q) { line(q[0], b.w * 3.4 * q[1], 'rgba(' + b.col[0] + ',' + (0.32 * al) + ')'); });   // 번짐(굵게)
    all.forEach(function (q) { line(q[0], b.w * 1.4 * q[1], 'rgba(' + b.col[1] + ',' + (0.85 * al) + ')'); });   // 연한 색
    all.forEach(function (q) { line(q[0], Math.max(1.5, b.w * 0.55 * q[1]), 'rgba(255,255,255,' + al + ')'); });   // 흰 심
    ctx.restore(); return 1; }
  // ---- 폭발: 불덩이(여러 덩어리) + 충격파 고리 + 빛줄기 불꽃 + 연기 + 불씨 ----
  function boomFx(px, py, sz, at) { var lobes = []; for (var i = 0; i < 7; i++) lobes.push([rr(0, 6.283), i ? rr(0.25, 0.6) : 0, i ? rr(0.45, 0.7) : 0.85]);
    G.fx.push({ k: 'boom', px: px, py: py, at: at || now(), sz: sz, lobes: lobes }); }
  function sparks(x, y, n, cols, sp, life) { for (var i = 0; i < n; i++) { var a = Math.random() * 6.283, v = rr(0.45, 1) * sp; G.parts.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - sp * 0.15, g: 0.12, s: rr(1.5, 2.6) * S / 40, c: cols[rnd(cols.length)], at: now(), life: life || rr(260, 480), gl: true, ln: true }); } }
  function smoke(x, y, n, sz, col) { for (var i = 0; i < n; i++) G.parts.push({ x: x + rr(-sz, sz) * 0.5, y: y + rr(-sz, sz) * 0.4, vx: rr(-0.5, 0.5), vy: rr(-1.1, -0.3), g: -0.004, s: rr(0.7, 1.2) * sz, c: col || 'rgba(58,50,44,.72)', at: now() + rr(60, 180), life: rr(800, 1300), smoke: true }); }
  function drawBoom(f, a) { var life = f.sz > S * 2 ? 720 : f.sz > S * 1.2 ? 600 : 420; if (a > life) return false; var p = a / life, r = f.sz * 0.5 * (0.35 + 0.65 * (1 - Math.pow(1 - Math.min(1, p * 2.2), 3))), al = p < 0.2 ? 1 : Math.pow(1 - (p - 0.2) / 0.8, 1.3);
    ctx.save();
    if (a < 110) { var fl = 1 - a / 110, g0 = ctx.createRadialGradient(f.px, f.py, 0, f.px, f.py, f.sz * 0.75); g0.addColorStop(0, 'rgba(255,255,240,' + fl + ')'); g0.addColorStop(0.5, 'rgba(255,220,140,' + (0.6 * fl) + ')'); g0.addColorStop(1, 'rgba(255,160,60,0)'); ctx.fillStyle = g0; ctx.beginPath(); ctx.arc(f.px, f.py, f.sz * 0.75, 0, 7); ctx.fill(); }   // 첫 번쩍
    f.lobes.forEach(function (L, i) { var lx = f.px + Math.cos(L[0]) * L[1] * r, ly = f.py + Math.sin(L[0]) * L[1] * r - p * f.sz * 0.25 * (i ? 1 : 0.6), lr = r * L[2] * (1 + p * 0.3);
      var hot = Math.max(0, 1 - p * 1.6), g = ctx.createRadialGradient(lx, ly, 0, lx, ly, lr);
      g.addColorStop(0, 'rgba(255,' + Math.round(200 + 55 * hot) + ',' + Math.round(80 + 150 * hot) + ',' + al + ')'); g.addColorStop(0.45, 'rgba(255,' + Math.round(120 + 80 * hot) + ',30,' + (0.85 * al) + ')'); g.addColorStop(0.8, 'rgba(200,50,10,' + (0.5 * al) + ')'); g.addColorStop(1, 'rgba(120,20,0,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(lx, ly, lr, 0, 7); ctx.fill(); });
    ctx.restore(); return true; }
  // ---- 필살기 연출 (G.sk) ----
  var SURGE_SWEEP = 900, GALE_MS = 2000;
  var SOLAR_RAYS = []; for (var sri = 0; sri < 24; sri++) SOLAR_RAYS.push({ ang: Math.PI * (0.12 + 0.76 * (sri + Math.random() * 0.8) / 24), w: rr(4, 20), len: rr(0.55, 1.05), ph: Math.random() * 6.283 });
  function skillStart(f, t) { var sk = { f: f, at: t, dur: f === 'surge' ? 1700 : f === 'gale' ? GALE_MS : SOLAR_MS, nextZap: t + 120 };
    if (f === 'gale') { sk.clouds = []; for (var i = 0; i < 18; i++) sk.clouds.push({ x: rr(PX0 - S, PX1 + S), y: EY + rr(-S * 0.9, ER * 0.9), r: rr(1.1, 2.1) * S, vx: rr(0.02, 0.06) * (i % 2 ? 1 : -1), ph: Math.random() * 6 });
      sk.rain = []; for (var j = 0; j < 80; j++) sk.rain.push({ x: rr(PX0, PX1), y: rr(0, H), v: rr(0.9, 1.4), l: rr(0.5, 1) }); sk.cf = 0; }
    G.sk = sk; G.punch = 1; hitStop(0.12); }
  function skEnv(sk, t) { var a = t - sk.at; return Math.max(0, Math.min(1, a / 160, (sk.dur - a) / 600)); }
  function sunPos(sk, t) { var q = Math.min(1, (t - sk.at) / 900), e = 1 - Math.pow(1 - q, 3); return { x: OX + S * COLS / 2, y: EY - S * 2.2 + (S * 2.2 + ER * 0.2) * e, r: S * (0.75 + 0.15 * e) }; }
  function updateFx(t, dt) {
    if (G.punch) G.punch = Math.max(0, G.punch - dt * 0.004);
    if (G.bolts) { G.bolts = G.bolts.filter(function (b) { return t - b.at < b.life; }); G.bolts.forEach(function (b) { if (t >= b.at && t - b.regen > 45) { b.regen = t; mkBolt(b); } }); }
    var sk = G.sk; if (!sk) return; var a = t - sk.at; if (a > sk.dur) { G.sk = null; return; }
    if (sk.f === 'surge' && a < SURGE_SWEEP + 80) { var top = BY - S * 1.2, bot = TY + S * 0.5, q = Math.min(1, a / SURGE_SWEEP), fy = bot - (bot - top) * (1 - (1 - q) * (1 - q));   // 물마루에서 물보라가 튐
      for (var i = 0; i < 7; i++) { var x = rr(PX0, PX1); G.parts.push({ x: x, y: fy + wob(x, t, 0) * S * 0.45, vx: rr(-1.5, 1.5), vy: rr(-7, -2.5) * S / 40, g: 0.28, s: rr(2, 4.5) * S / 40, c: ['#ffffff', '#d8f8ff', '#8fe6ff', '#4fd8ff'][rnd(4)], at: t, life: rr(450, 800) }); }
      if (a >= SURGE_SWEEP && !sk.crash) { sk.crash = true; for (var cx = 0; cx < COLS; cx++) { burst(bx(cx) + S / 2, BY - S * 0.4, 9, ['#ffffff', '#c8f6ff', '#4fd8ff'], 6, 4, 0.3, 800); } shake(10); }   // 맨 위에서 부서짐
    }
    if (sk.f === 'gale') { sk.cf = Math.max(0, sk.cf - dt * 0.006);
      sk.clouds.forEach(function (c) { c.x += c.vx * dt; });
      sk.rain.forEach(function (r) { r.y += r.v * dt; r.x -= r.v * dt * 0.3; if (r.y > H) { r.y -= H + S; r.x = rr(PX0, PX1 + S * 2); } });
      if (a < GALE_MS - 400 && t >= sk.nextZap) { sk.nextZap = t + rr(110, 230); var nz = 1 + rnd(2);   // 빈 곳에도 계속 벼락
        for (var z = 0; z < nz; z++) { var zx = rr(OX, OX + S * COLS), zy = EY + rr(0, EROWS * ER); bolt(zx + rr(-S, S), EY - S * 1.1, zx, zy, { life: 220, col: 'gale' }); sk.cf = 1; sparks(zx, zy, 5, ['#ffffff', '#d6b8ff', '#a070ff'], 4); } }
    }
    if (sk.f === 'solar' && Math.random() < 0.7) { var mx = rr(OX, OX + S * COLS); G.parts.push({ x: mx, y: EY + rr(-S * 0.5, EROWS * ER), vx: rr(-0.2, 0.2), vy: rr(-0.5, 0.1), g: 0, s: rr(1.6, 3.2) * S / 40, c: ['#fff6c0', '#ffd451', '#ffe9a0'][rnd(3)], at: t, life: rr(700, 1200), gl: true }); }   // 떠다니는 금빛 반짝이
  }
  function fxTint(t) { var sk = G.sk; if (!sk) return; var e = skEnv(sk, t); if (!e) return;   // ① 색조(매끈): 배경에만 색을 살짝
    ctx.save();
    if (sk.f === 'gale') { ctx.fillStyle = 'rgba(26,10,54,' + (0.42 * e) + ')'; ctx.fillRect(-12, -12, W + 24, H + 24); if (sk.cf > 0) { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(120,80,200,' + (0.12 * sk.cf * e) + ')'; ctx.fillRect(-12, -12, W + 24, H + 24); } }
    else if (sk.f === 'surge') { ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = 'rgba(0,190,255,' + (0.55 * e) + ')'; ctx.fillRect(-12, -12, W + 24, H + 24); }
    else { var se = Math.min(1, (t - sk.at) / 900) * Math.max(0, Math.min(1, (sk.dur - (t - sk.at)) / 800)); ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = 'rgba(255,190,60,' + (0.4 * se) + ')'; ctx.fillRect(-12, -12, W + 24, H + 24);
      var sp = sunPos(sk, t), hg = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, sp.r * 5); hg.addColorStop(0, 'rgba(255,236,170,' + (0.5 * se) + ')'); hg.addColorStop(0.35, 'rgba(255,200,90,' + (0.18 * se) + ')'); hg.addColorStop(1, 'rgba(255,170,60,0)');   // 태양 둘레 번짐(매끈)
      ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(sp.x, sp.y, sp.r * 5, 0, 7); ctx.fill(); }
    ctx.restore(); }
  function fxBack(t) { var sk = G.sk; if (!sk) return;           // 적 탱크 뒤: 먹구름(도트), 태양 코로나(도트)
    if (sk.f === 'gale') pixLayer(function () { var e = skEnv(sk, t);
      sk.clouds.forEach(function (c) { var g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, c.r); g.addColorStop(0, 'rgba(46,34,72,' + (0.92 * e) + ')'); g.addColorStop(0.6, 'rgba(34,24,56,' + (0.7 * e) + ')'); g.addColorStop(1, 'rgba(24,16,40,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, 7); ctx.fill(); });
      if (sk.cf > 0) sk.clouds.forEach(function (c, i) { if (i % 3) return; var g = ctx.createRadialGradient(c.x, c.y + c.r * 0.2, 0, c.x, c.y + c.r * 0.2, c.r * 0.8); g.addColorStop(0, 'rgba(190,150,255,' + (0.55 * sk.cf * e) + ')'); g.addColorStop(1, 'rgba(120,80,220,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c.x, c.y + c.r * 0.2, c.r * 0.8, 0, 7); ctx.fill(); });   // 구름 속 번쩍
      return 1; }, 'source-over');
    if (sk.f === 'solar') pixLayer(function () { var a = t - sk.at, se = Math.min(1, a / 500) * Math.max(0, Math.min(1, (sk.dur - a) / 800)), sp = sunPos(sk, t);
      ctx.save(); ctx.translate(sp.x, sp.y); ctx.rotate(t / 5000);
      var cg = ctx.createRadialGradient(0, 0, sp.r * 0.8, 0, 0, sp.r * 1.9); cg.addColorStop(0, 'rgba(255,214,110,' + (0.85 * se) + ')'); cg.addColorStop(0.5, 'rgba(255,160,50,' + (0.45 * se) + ')'); cg.addColorStop(1, 'rgba(255,120,30,0)');
      for (var i = 0; i < 32; i++) { var ang = i / 32 * 6.283, len = sp.r * (1.3 + 0.28 * Math.sin(t / 180 + i * 1.7) + 0.16 * Math.sin(t / 97 + i * 2.9)), bw = sp.r * (i % 2 ? 0.1 : 0.16);   // 코로나 32갈래, 길이가 일렁임
        ctx.save(); ctx.rotate(ang); ctx.fillStyle = cg; ctx.beginPath(); ctx.moveTo(sp.r * 0.8, -bw); ctx.lineTo(len, 0); ctx.lineTo(sp.r * 0.8, bw); ctx.closePath(); ctx.fill(); ctx.restore(); }
      ctx.restore();
      var g = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, sp.r); g.addColorStop(0, 'rgba(255,255,240,' + se + ')'); g.addColorStop(0.55, 'rgba(255,236,150,' + se + ')'); g.addColorStop(0.85, 'rgba(255,180,60,' + se + ')'); g.addColorStop(1, 'rgba(255,120,30,' + (0.6 * se) + ')');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sp.x, sp.y, sp.r, 0, 7); ctx.fill(); return 1; }, 'lighter');
  }
  function fxMid(t) { var sk = G.sk; if (!sk || sk.f !== 'solar') return;   // ② 섬세한 빛(매끈): 태양에서 내려오는 가늘고 끝이 뾰족한 빛줄기 24갈래
    var a = t - sk.at, se = Math.min(1, a / 900) * (a < 1700 ? 1 : 0.6 + 0.4 * Math.max(0, 1 - (a - 1700) / 800)) * Math.max(0, Math.min(1, (sk.dur - a) / 800)), sp = sunPos(sk, t), reach = BY + S * 2.5 - sp.y, wk = S / 40;
    if (se <= 0) return; ctx.save(); ctx.globalCompositeOperation = 'lighter';
    SOLAR_RAYS.forEach(function (r) { var ang = r.ang + 0.035 * Math.sin(t / 700 + r.ph), len = reach * r.len / Math.max(0.35, Math.sin(ang)) * Math.min(1, a / 600), w = r.w * wk * (0.8 + 0.2 * Math.sin(t / 300 + r.ph * 2)), al = (0.24 + 0.12 * Math.sin(t / 420 + r.ph * 3)) * se;
      var ca = Math.cos(ang), sa = Math.sin(ang), nx = -sa, ny = ca, x0 = sp.x + ca * sp.r * 0.7, y0 = sp.y + sa * sp.r * 0.7, xm = x0 + ca * len * 0.3, ym = y0 + sa * len * 0.3, x1 = x0 + ca * len, y1 = y0 + sa * len;
      var g = ctx.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, 'rgba(255,246,200,' + al + ')'); g.addColorStop(0.5, 'rgba(255,220,130,' + (al * 0.7) + ')'); g.addColorStop(1, 'rgba(255,190,80,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(xm + nx * w / 2, ym + ny * w / 2); ctx.lineTo(x1, y1); ctx.lineTo(xm - nx * w / 2, ym - ny * w / 2); ctx.closePath(); ctx.fill(); });
    var lf = ctx.createLinearGradient(sp.x - W * 0.5, 0, sp.x + W * 0.5, 0); lf.addColorStop(0, 'rgba(255,230,160,0)'); lf.addColorStop(0.5, 'rgba(255,250,220,' + (0.75 * se) + ')'); lf.addColorStop(1, 'rgba(255,230,160,0)');   // 가로 렌즈 빛(가늘게)
    ctx.fillStyle = lf; ctx.beginPath(); ctx.moveTo(sp.x - W * 0.5, sp.y); ctx.lineTo(sp.x, sp.y - 2); ctx.lineTo(sp.x + W * 0.5, sp.y); ctx.lineTo(sp.x, sp.y + 2); ctx.closePath(); ctx.fill();
    ctx.restore(); }
  var PRE_K = { wreck: 1, cell: 1, ghost: 1 }, PIX_K = { boom: 1, ring: 1, muzzle: 1, beam: 1, tracer: 1, star: 1 };
  function drawPre(t) {                                        // 효과 아래에 깔리는 그림(부서지는 블록, 격파된 탱크, 흰 번쩍 사본)
    G.fx.forEach(function (f) { var a = t - f.at;
      if (f.k === 'cell') { if (a < 0) { block(bx(f.x), by(f.y), S, f.tint); return; } if (a > 380) return; var p = a / 380, s2 = S * (1 + 0.3 * p);
        ctx.save(); ctx.globalAlpha = 1 - p; block(bx(f.x) + (S - s2) / 2, by(f.y) + (S - s2) / 2, s2, f.gold ? '#ffd451' : '#fff'); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = f.gold ? 'rgba(255,214,80,.45)' : f.wet ? 'rgba(140,230,255,.35)' : 'rgba(255,255,255,.3)'; ctx.fillRect(bx(f.x) + (S - s2) / 2, by(f.y) + (S - s2) / 2, s2, s2); ctx.restore(); return; }
      if (f.k === 'wreck') { if (a < 0 || a > 1200) return; ctx.save(); ctx.globalAlpha = 1 - a / 1200; ctx.filter = 'brightness(.25)'; fit(IM['t_' + G.efac], bx(f.x) + S / 2, f.py, S * 0.95, ER * 1.1, null, f.ang + a / 900); ctx.restore(); return; }
      if (f.k === 'ghost') { if (a < 0 || a > 200) return; var gq = a / 200, gs = 1 + 0.4 * gq; fit(whiteOf('t_' + G.efac), f.x, f.y, S * 0.95 * gs, ER * 1.1 * gs, 1 - gq, f.ang); } }); }
  function drawPixFx(t, glow) {                                // ③ 효과 본체(도트). glow=false: 연기·파편·물(덮어 그리기) / true: 불·빛·벼락(빛 더하기)
    var n = 0, sk = G.sk;
    if (!glow && sk && sk.f === 'surge') { var a = t - sk.at, top = BY - S * 1.2, bot = TY + S * 0.5, q = Math.min(1, a / SURGE_SWEEP), fy = bot - (bot - top) * (1 - (1 - q) * (1 - q)), fade = a < SURGE_SWEEP ? 1 : Math.max(0, 1 - (a - SURGE_SWEEP) / 450);
      if (fade > 0) { n++; var steps = 40, pts = []; for (var i = 0; i <= steps; i++) { var x = PX0 - 10 + (PX1 - PX0 + 20) * i / steps; pts.push([x, fy + wob(x, t, 0) * S * 0.5 - (a >= SURGE_SWEEP ? (a - SURGE_SWEEP) * 0.08 : 0)]); }
        var g = ctx.createLinearGradient(0, fy - S * 0.6, 0, fy + S * 5); g.addColorStop(0, 'rgba(245,255,255,' + (0.95 * fade) + ')'); g.addColorStop(0.07, 'rgba(150,236,255,' + (0.85 * fade) + ')'); g.addColorStop(0.3, 'rgba(40,170,230,' + (0.55 * fade) + ')'); g.addColorStop(1, 'rgba(10,80,140,0)');   // 해일 벽: 물마루는 하얗고 아래로 갈수록 투명
        ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); pts.forEach(function (p) { ctx.lineTo(p[0], p[1]); }); ctx.lineTo(PX1 + 10, fy + S * 6); ctx.lineTo(PX0 - 10, fy + S * 6); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,' + (0.9 * fade) + ')'; pts.forEach(function (p, i) { var r = S * (0.16 + 0.14 * (0.5 + 0.5 * Math.sin(i * 1.7 + t / 70))); ctx.beginPath(); ctx.arc(p[0], p[1] - r * 0.3, r, 0, 7); ctx.fill(); });   // 물거품
        ctx.strokeStyle = 'rgba(210,250,255,' + (0.45 * fade) + ')'; ctx.lineWidth = S * 0.08; for (var s2 = 1; s2 <= 3; s2++) { ctx.beginPath(); for (var j = 0; j <= steps; j++) { var x2 = PX0 + (PX1 - PX0) * j / steps, y2 = fy + S * (0.7 * s2) + wob(x2 * 1.3, t * 1.2, s2) * S * 0.35; if (j) ctx.lineTo(x2, y2); else ctx.moveTo(x2, y2); } ctx.stroke(); } } }   // 물살 줄무늬
    if (!glow && sk && sk.f === 'gale') { var e = skEnv(sk, t); ctx.save(); ctx.strokeStyle = 'rgba(200,190,255,' + (0.4 * e) + ')'; ctx.lineWidth = 1.5; ctx.beginPath(); sk.rain.forEach(function (r) { ctx.moveTo(r.x, r.y); ctx.lineTo(r.x - S * 0.15 * r.l, r.y + S * 0.5 * r.l); }); ctx.stroke(); ctx.restore(); n++; }   // 비
    G.fx.forEach(function (f) { var a = t - f.at; if (a < 0) return;
      if (!glow) return;
      if (f.k === 'star') { if (a > 260) return; var sq3 = a / 260, sr = f.r * (a < 60 ? 0.5 + 0.5 * a / 60 : 1 - 0.35 * (sq3 - 0.23)), sal = 1 - sq3 * sq3;   // 명중 별빛: 긴 십자 4갈래 + 짧은 대각 4갈래
        ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.rot);
        for (var si = 0; si < 8; si++) { var len = si % 2 ? sr * 0.45 : sr, bw = (si % 2 ? 0.07 : 0.1) * f.r; ctx.save(); ctx.rotate(si * Math.PI / 4); var sg = ctx.createLinearGradient(0, 0, len, 0); sg.addColorStop(0, 'rgba(255,255,255,' + sal + ')'); sg.addColorStop(0.5, 'rgba(255,236,160,' + (0.8 * sal) + ')'); sg.addColorStop(1, 'rgba(255,190,80,0)');
          ctx.fillStyle = sg; ctx.beginPath(); ctx.moveTo(0, -bw); ctx.lineTo(len, 0); ctx.lineTo(0, bw); ctx.closePath(); ctx.fill(); ctx.restore(); }
        var cg2 = ctx.createRadialGradient(0, 0, 0, 0, 0, f.r * 0.32); cg2.addColorStop(0, 'rgba(255,255,255,' + sal + ')'); cg2.addColorStop(1, 'rgba(255,230,150,0)'); ctx.fillStyle = cg2; ctx.beginPath(); ctx.arc(0, 0, f.r * 0.32, 0, 7); ctx.fill();
        ctx.restore(); n++; return; }
      if (f.k === 'combo') { if (a > 760) return; var cq = a / 760, cal = cq < 0.15 ? 1 : 1 - (cq - 0.15) / 0.85, m2 = Math.min(6, f.n), clen = S * (2.1 + 0.28 * m2) * (0.4 + 0.6 * Math.min(1, a / 160));   // 콤보 도장 뒤 빛살(도트), 콤보 색
        ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(a / 1400);
        for (var ci = 0; ci < 16; ci++) { var cl = clen * (ci % 2 ? 0.62 : 1), cw = S * (ci % 2 ? 0.12 : 0.2); ctx.save(); ctx.rotate(ci * Math.PI / 8); var cg = ctx.createLinearGradient(0, 0, cl, 0); cg.addColorStop(0, 'rgba(255,255,255,' + (0.85 * cal) + ')'); cg.addColorStop(0.35, 'rgba(' + f.col + ',' + (0.75 * cal) + ')'); cg.addColorStop(1, 'rgba(' + f.col + ',0)');
          ctx.fillStyle = cg; ctx.beginPath(); ctx.moveTo(S * 0.3, -cw); ctx.lineTo(cl, 0); ctx.lineTo(S * 0.3, cw); ctx.closePath(); ctx.fill(); ctx.restore(); }
        ctx.restore(); n++; return; }
      if (f.k === 'boom') { if (!f.lobes) { f.sz = S * (f.big ? 2.4 : f.small ? 0.9 : 1.4); f.lobes = []; for (var i = 0; i < 7; i++) f.lobes.push([rr(0, 6.283), i ? rr(0.25, 0.6) : 0, i ? rr(0.45, 0.7) : 0.85]); } if (drawBoom(f, a)) n++; return; }
      if (f.k === 'ring') { if (a > f.life) return; var p3 = a / f.life, rad = f.r0 + (f.r1 - f.r0) * (1 - (1 - p3) * (1 - p3)); ctx.save(); ctx.strokeStyle = f.col + (1 - p3) + ')'; ctx.lineWidth = f.w * (1 - p3) + 1.5; ctx.beginPath(); ctx.arc(f.x, f.y, rad, 0, 7); ctx.stroke(); ctx.restore(); n++; return; }
      if (f.k === 'muzzle') { var life = f.big ? 200 : 160; if (a > life) return; var p4 = a / life, ml = S * (f.big ? 1.1 : 0.9) * (1 - p4 * 0.5);
        ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.ang); var g4 = ctx.createRadialGradient(0, -ml * 0.3, 0, 0, -ml * 0.3, ml); g4.addColorStop(0, 'rgba(255,255,220,' + (1 - p4) + ')'); g4.addColorStop(0.4, 'rgba(255,190,60,' + (0.8 * (1 - p4)) + ')'); g4.addColorStop(1, 'rgba(255,90,20,0)');
        ctx.fillStyle = g4; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-ml * 0.35, -ml * 0.5); ctx.lineTo(0, -ml * 1.2); ctx.lineTo(ml * 0.35, -ml * 0.5); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.arc(0, -ml * 0.2, ml * 0.45, 0, 7); ctx.fill(); ctx.restore(); n++; return; }
      if (f.k === 'beam') { if (a > 520) return; var p2 = a / 520, th = S * 0.38 * (1 - p2) * (f.gold ? 1.3 : 1) + 1, al = 1 - p2;   // 줄 지울 때: 끝이 뾰족한 빛 띠
        ctx.save(); function lens(x0, y0, x1, y1, w, col) { var mx = (x0 + x1) / 2, my = (y0 + y1) / 2, vx = y0 === y1 ? 0 : 1, vy = y0 === y1 ? 1 : 0; ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(mx + vx * w * 2, my + vy * w * 2, x1, y1); ctx.quadraticCurveTo(mx - vx * w * 2, my - vy * w * 2, x0, y0); ctx.fill(); }
        f.rows.forEach(function (y) { var cy = by(y) + S / 2, x0 = OX - S * 1.2, x1 = OX + S * (COLS + 1.2); lens(x0, cy, x1, cy, th, f.gold ? 'rgba(255,200,70,' + (0.6 * al) + ')' : 'rgba(255,220,140,' + (0.5 * al) + ')'); lens(x0 + S, cy, x1 - S, cy, th * 0.3, 'rgba(255,255,235,' + al + ')'); });
        f.cols.forEach(function (x) { var cx = bx(x) + S / 2, y0 = BY - S * 1.2, y1 = TY + S * 0.2; lens(cx, y0, cx, y1, th, f.gold ? 'rgba(255,200,70,' + (0.6 * al) + ')' : 'rgba(255,220,140,' + (0.5 * al) + ')'); lens(cx, y0 + S, cx, y1 - S, th * 0.3, 'rgba(255,255,235,' + al + ')'); });
        ctx.restore(); n++; return; }
      if (f.k === 'tracer') { if (a > f.dur) return; var q = a / f.dur, hx = f.x0 + (f.x1 - f.x0) * q, hy = f.y0 + (f.y1 - f.y0) * q, q0 = Math.max(0, q - 0.35), tx0 = f.x0 + (f.x1 - f.x0) * q0, ty0 = f.y0 + (f.y1 - f.y0) * q0;
        ctx.save(); ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(255,120,60,.8)'; ctx.lineWidth = S * 0.14; ctx.beginPath(); ctx.moveTo(tx0, ty0); ctx.lineTo(hx, hy); ctx.stroke(); ctx.strokeStyle = 'rgba(255,240,200,.95)'; ctx.lineWidth = S * 0.05; ctx.stroke(); ctx.restore(); n++; return; } });
    if (glow && G.bolts) G.bolts.forEach(function (b) { n += drawBolt(b, t); });
    G.parts.forEach(function (p) { if (!!p.gl !== glow || t < p.at) return; var a = 1 - (t - p.at) / p.life; if (a <= 0) return; n++; ctx.save(); ctx.globalAlpha = Math.min(1, a * (p.smoke ? 1.2 : 1)); ctx.fillStyle = p.c; ctx.strokeStyle = p.c;
      if (p.ln) { ctx.lineCap = 'round'; ctx.lineWidth = p.s; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 2.6, p.y - p.vy * 2.6); ctx.stroke(); }
      else if (p.smoke) { ctx.beginPath(); ctx.arc(p.x, p.y, p.s * (1.6 - a), 0, 7); ctx.fill(); } else if (p.sq) ctx.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s); else { ctx.beginPath(); ctx.arc(p.x, p.y, p.s / 2, 0, 7); ctx.fill(); }
      ctx.restore(); });
    return n; }
  function skillBanner(f, t) {                                  // ④ 이름 배너 뒤 빛(매끈): 세력 색 납작 타원 번짐 + 화면을 가로지르는 가는 흰 빛줄기
    var a = t - f.at, al = Math.min(1, a / 120) * Math.min(1, (1300 - a) / 300), cy = f.y || BY + S * 4.2, col = f.col || '255,154,31';
    ctx.save(); ctx.globalAlpha = al; ctx.globalCompositeOperation = 'lighter'; ctx.translate(W / 2, cy); ctx.scale(1, 0.22);
    var g = ctx.createRadialGradient(0, 0, 0, 0, 0, W * 0.6); g.addColorStop(0, 'rgba(' + col + ',.55)'); g.addColorStop(0.5, 'rgba(' + col + ',.18)'); g.addColorStop(1, 'rgba(' + col + ',0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, W * 0.6, 0, 7); ctx.fill(); ctx.restore();
    var sw = W * Math.min(1, a / 220); ctx.save(); ctx.globalAlpha = al; ctx.globalCompositeOperation = 'lighter';
    [[cy - S * 0.62, 1.6], [cy + S * 1.18, 1.2]].forEach(function (L) { var lg = ctx.createLinearGradient(W / 2 - sw / 2, 0, W / 2 + sw / 2, 0); lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.5, 'rgba(255,255,255,.9)'); lg.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = lg; ctx.beginPath(); ctx.moveTo(W / 2 - sw / 2, L[0]); ctx.lineTo(W / 2, L[0] - L[1]); ctx.lineTo(W / 2 + sw / 2, L[0]); ctx.lineTo(W / 2, L[0] + L[1]); ctx.closePath(); ctx.fill(); });
    ctx.restore(); }

  // ---------- 그리기 ----------
  function cover(im, x, y, w, h) { if (!im) return; var r = Math.max(w / im.width, h / im.height), dw = im.width * r, dh = im.height * r; ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.drawImage(im, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh); ctx.restore(); }
  function fit(im, cx, cy, w, h, a, rot) { if (!im) return; var r = Math.min(w / im.width, h / im.height); ctx.save(); if (a != null) ctx.globalAlpha = a; ctx.translate(cx, cy); if (rot) ctx.rotate(rot); ctx.drawImage(im, -im.width * r / 2, -im.height * r / 2, im.width * r, im.height * r); ctx.restore(); }
  function text(t, x, y, size, col, align, stroke) { ctx.save(); ctx.font = size + 'px "Black Han Sans", "Do Hyeon", sans-serif'; ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.lineWidth = stroke == null ? Math.max(3, size * 0.22) : stroke; ctx.strokeStyle = '#000'; if (ctx.lineWidth) ctx.strokeText(t, x, y); ctx.fillStyle = col || '#fff'; ctx.fillText(t, x, y); ctx.restore(); }
  function facCol() { return (FAC[G && G.fac] || FAC.solar).col; }   // 보너스 숫자 색: 내가 고른 세력 색
  function fancy(str, x, y, size, pal, alpha, age, sc, rot) {   // 보너스 숫자: 또렷하게 (검은 테두리 + 위아래 그라데이션 + 살짝 빛)
    ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, y); if (rot) ctx.rotate(rot); if (sc && sc !== 1) ctx.scale(sc, sc);
    ctx.font = '800 ' + size + 'px Orbitron, "Black Han Sans", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'miter'; ctx.miterLimit = 3;   // 각진 숫자 (Orbitron + 뾰족한 테두리)
    ctx.lineWidth = Math.max(3, size * 0.2); ctx.strokeStyle = '#000'; ctx.strokeText(str, 0, 0); ctx.fillStyle = facCol(); ctx.fillText(str, 0, 0);
    ctx.restore(); }
  function block(x, y, s, tint, a) {
    ctx.save(); if (a != null) ctx.globalAlpha = a;
    if (tint === ROCK) {                                    // 적이 쏜 블록: 어두운 쇳덩이 + 금
      if (IM.b_plain) ctx.drawImage(IM.b_plain, x, y, s, s); else { ctx.fillStyle = '#555'; ctx.fillRect(x + 1, y + 1, s - 2, s - 2); }
      ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = '#2a2a2e'; ctx.globalAlpha = (a == null ? 1 : a) * 0.72; ctx.fillRect(x, y, s, s);
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = a == null ? 1 : a; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = Math.max(1.5, s * 0.05);
      ctx.beginPath(); ctx.moveTo(x + s * 0.25, y + s * 0.2); ctx.lineTo(x + s * 0.45, y + s * 0.5); ctx.lineTo(x + s * 0.35, y + s * 0.8); ctx.moveTo(x + s * 0.45, y + s * 0.5); ctx.lineTo(x + s * 0.75, y + s * 0.6); ctx.stroke();
      ctx.restore(); return;
    }
    if (IM.b_plain) ctx.drawImage(IM.b_plain, x, y, s, s); else { ctx.fillStyle = '#7a6a4a'; ctx.fillRect(x + 1, y + 1, s - 2, s - 2); }
    if (tint === '#fff' || tint === '#ffd451') { ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = tint; ctx.globalAlpha = (a == null ? 1 : a) * 0.32; ctx.fillRect(x, y, s, s); }   // 블록은 탱크대전 블록 그림 그대로 (깨질 때 번쩍임만 색)
    ctx.restore();
  }
  function driving(e) { return !e.parked && !e.queued; }
  function enemyY(e, t) { var r = e.r; if (t != null && driving(e)) r = Math.min(EROWS - 1, r + Math.max(0, t - now()) / rowMs()); return ey(r) + ER / 2; }
  function itemIcon(x, y, s, kind, t, a) {                   // 블록 안 아이템: 비행기 상자 / 세력 마크
    ctx.save(); if (a != null) ctx.globalAlpha = a;
    if (kind === 'plane') { if (IM.b_scout) ctx.drawImage(IM.b_scout, x, y, s, s); }
    else { ctx.shadowColor = FAC[G.fac].col; ctx.shadowBlur = 8 + 6 * Math.sin(t / 200); fit(IM['f_' + G.fac], x + s / 2, y + s / 2, s * 0.74, s * 0.74, a); }
    ctx.restore(); }
  function drawEnemy(e, t, cy, dark) {
    var frz = !dark && t < (G.frozenUntil || 0), mvg = !frz && !dark && driving(e), cx = bx(e.x) + S / 2 + (mvg ? Math.sin(t / 23 + e.x) * 0.9 : 0) + (frz ? Math.sin(t / 17 + e.x * 2.3 + e.r) * S * 0.05 : 0), rc = e.recoil * S * 0.18, ox = -Math.sin(e.ang) * rc, oy = Math.cos(e.ang) * rc;
    ctx.save(); ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(cx, cy + ER * 0.36, S * 0.4, S * 0.12, 0, 0, 7); ctx.fill(); ctx.restore();
    if (frz) cy += Math.sin(t / 13 + e.x * 1.7) * S * 0.03;   // 솔라: 벌벌 떨기
    if (e.parked && !dark && !mvg && !frz) { ctx.save(); ctx.globalAlpha = 0.25 + 0.1 * Math.sin(t / 200); ctx.fillStyle = '#ff3b2a'; ctx.beginPath(); ctx.arc(cx, cy, S * 0.55, 0, 7); ctx.fill(); ctx.restore(); }
    fit(IM['t_' + G.efac], cx + ox, cy + oy + (mvg ? Math.sin(t / 31) * 0.8 : 0), S * 0.95, ER * 1.1, 1, e.ang);
  }
  function drawBar(e, t, cy) {                               // 리로드 바 + 글씨: 뒤 탱크에 가리지 않게 탱크를 다 그린 뒤 따로 그림
    var mvg = driving(e), cx = bx(e.x) + S / 2;
    if (gunner(e) && !mvg && isFinite(e.reloadAt)) {           // 리로드 바 (2분부터 두 번째 줄도)
      var f = e.hold ? 1 : Math.max(0, Math.min(1, 1 - (e.reloadAt - t) / (e.rl || RELOAD))), bw = S * 0.8, bh = Math.max(5, S * 0.12), x0 = cx - bw / 2, y0 = cy - ER * 0.62;
      ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(x0 - 1, y0 - 1, bw + 2, bh + 2);
      ctx.fillStyle = e.hold ? '#ff6a3a' : f > 0.85 ? (Math.floor(t / 120) % 2 ? '#ff3b2a' : '#ffd451') : '#ff8a3a'; ctx.fillRect(x0, y0, bw * f, bh);
      var rdy = f > 0.85 && !e.hold, rfs = Math.round(S * 0.38), ra = rdy ? (Math.floor(t / 120) % 2 ? 1 : 0.55) : 0.55 + 0.45 * Math.abs(Math.sin(t / 380 + e.x));
      ctx.save(); ctx.globalAlpha = ra; ctx.font = rfs + 'px "Black Han Sans", "Do Hyeon", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.lineWidth = Math.max(3, rfs * 0.22); ctx.strokeStyle = 'rgba(0,0,0,.85)'; var rt = e.hold ? '장전 완료' : rdy ? '발사!' : '리로드';
      ctx.strokeText(rt, cx, y0 - 2); ctx.fillStyle = rdy ? '#ff5a3a' : '#ffd451'; ctx.fillText(rt, cx, y0 - 2); ctx.restore();
    }
  }
  function drawCombo(f, a) {                                  // 콤보 도장: "N COMBO" 쾅 찍히고(크게 → 살짝 작게 → 제자리) 아래 "+보너스"
    var al = Math.min(1, (1300 - a) / 300), sc = a < 110 ? 2.3 - 1.45 * (a / 110) : a < 210 ? 0.85 + 0.2 * ((a - 110) / 100) : 1.05 - 0.05 * Math.min(1, (a - 210) / 120),
      big = Math.round(S * (1.25 + 0.06 * Math.min(6, f.n))), y = f.y - Math.max(0, a - 700) * 0.02, col = f.col;
    ctx.save(); ctx.globalAlpha = al; ctx.translate(f.x, y); ctx.rotate(-0.07); ctx.scale(sc, sc);
    var ns = String(f.n); ctx.font = '900 ' + big + 'px Orbitron, "Black Han Sans", sans-serif'; var nw = ctx.measureText(ns).width;
    var ls = Math.round(big * 0.46); ctx.font = '800 ' + ls + 'px Orbitron, "Black Han Sans", sans-serif'; var lw = ctx.measureText('COMBO').width, gap = big * 0.12, x0 = -(nw + gap + lw) / 2;
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.lineJoin = 'miter'; ctx.miterLimit = 3;
    function stamp(str, x, yy, fs, wgt) { ctx.font = wgt + ' ' + fs + 'px Orbitron, "Black Han Sans", sans-serif';
      ctx.lineWidth = Math.max(4, fs * 0.24); ctx.strokeStyle = '#000'; ctx.strokeText(str, x, yy);
      var g = ctx.createLinearGradient(0, yy - fs * 0.5, 0, yy + fs * 0.5); g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, 'rgb(' + col + ')'); g.addColorStop(1, 'rgb(' + col.split(',').map(function (v) { return Math.round(v * 0.62); }).join(',') + ')');
      ctx.fillStyle = g; ctx.shadowColor = 'rgba(' + col + ',.9)'; ctx.shadowBlur = fs * 0.35; ctx.fillText(str, x, yy); ctx.shadowBlur = 0;
      if (a < 160) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = al * (1 - a / 160); ctx.fillStyle = '#fff'; ctx.fillText(str, x, yy); ctx.restore(); } }   // 찍히는 순간 하얗게 번쩍
    stamp(ns, x0, 0, big, '900'); stamp('COMBO', x0 + nw + gap, big * 0.14, ls, '800');
    if (a > 120) { var ba = Math.min(1, (a - 120) / 140), bs = Math.round(S * 0.58) * (a < 260 ? 1.25 - 0.25 * ba : 1); ctx.globalAlpha = al * ba; ctx.textAlign = 'center';
      ctx.font = '800 ' + Math.round(bs) + 'px Orbitron, "Black Han Sans", sans-serif'; ctx.lineWidth = Math.max(3, bs * 0.22); ctx.strokeStyle = '#000'; ctx.strokeText('+' + f.bonus, 0, big * 0.88); ctx.fillStyle = '#fff3a0'; ctx.fillText('+' + f.bonus, 0, big * 0.88);
      ctx.font = Math.round(bs * 0.62) + 'px "Black Han Sans", sans-serif'; ctx.lineWidth = Math.max(3, bs * 0.15); ctx.strokeText('콤보 보너스', 0, big * 0.88 + bs * 0.85); ctx.fillStyle = '#fff'; ctx.fillText('콤보 보너스', 0, big * 0.88 + bs * 0.85); }
    ctx.restore(); }
  var CS = (location.search.match(/cs=([abc])/) || [])[1] || 'a';
  function comboHud(t) {                                       // 시안 확인용: 콤보 시한폭탄 A/B/C
    var left = comboLeft(t); if (!left || G.over) return; var kc0 = Math.max(1, G.kc), col = ctier(Math.max(2, G.kc)), secL = left * COMBO_MS / 1000, nxt = (kc0 + 1) * 100;
    var hot = left < 0.34, beat = 1 + (hot ? 0.12 : 0.05) * Math.max(0, Math.sin(t / (hot ? 55 : 130))), red = hot ? '255,70,60' : col;
    function tx(str, x, y, sz, fill, al, font) { ctx.font = (font || '900 ') + Math.round(sz) + 'px "Black Han Sans", Orbitron, sans-serif'; ctx.textAlign = al || 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(3, sz * 0.2); ctx.strokeStyle = '#000'; ctx.strokeText(str, x, y); ctx.fillStyle = fill; ctx.fillText(str, x, y); }
    ctx.save();
    if (CS === 'a') {                                         // A: 폭탄 + 타들어 가는 심지 (점수 아래 가운데)
      var by0 = HUD + S * 0.95, bw = S * 5.2, bxL = W / 2 - bw / 2 + S * 0.5, br = S * 0.62 * beat, fx = bxL + br + 4 + (bw - br) * left, sh = hot ? rr(-2, 2) : 0;
      ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.lineWidth = S * 0.22; ctx.beginPath(); ctx.moveTo(bxL, by0); ctx.lineTo(bxL + br + 4 + bw - br, by0); ctx.stroke();
      ctx.strokeStyle = '#c9a46a'; ctx.lineWidth = S * 0.12; ctx.setLineDash([S * 0.16, S * 0.08]); ctx.beginPath(); ctx.moveTo(bxL, by0); ctx.lineTo(fx, by0); ctx.stroke(); ctx.setLineDash([]);
      ctx.globalCompositeOperation = 'lighter'; var sg = ctx.createRadialGradient(fx, by0, 0, fx, by0, S * 0.7); sg.addColorStop(0, 'rgba(255,255,220,1)'); sg.addColorStop(0.3, 'rgba(255,190,60,.9)'); sg.addColorStop(1, 'rgba(255,80,20,0)'); ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(fx, by0, S * 0.7, 0, 7); ctx.fill();
      for (var k = 0; k < 6; k++) { var a = rr(0, 7), d = rr(S * 0.15, S * 0.55); ctx.fillStyle = Math.random() < 0.5 ? '#fff6c0' : '#ffb13d'; ctx.fillRect(fx + Math.cos(a) * d, by0 + Math.sin(a) * d, 3, 3); }
      ctx.globalCompositeOperation = 'source-over';
      var bg = ctx.createRadialGradient(bxL - br * 0.3 + sh, by0 - br * 0.3, br * 0.1, bxL + sh, by0, br); bg.addColorStop(0, hot ? '#ff7a6a' : '#5b5b66'); bg.addColorStop(1, hot ? '#7a0d08' : '#15151c'); ctx.fillStyle = bg; ctx.strokeStyle = 'rgb(' + red + ')'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(bxL + sh, by0, br, 0, 7); ctx.fill(); ctx.stroke();
      tx(kc0 >= 2 ? '' + kc0 : '1', bxL + sh, by0 + 1, br * 1.15, '#fff');
      tx(secL.toFixed(1) + '초', fx, by0 - S * 0.62, S * 0.42, hot ? '#ff6a5a' : '#fff3c0');
      tx(kc0 >= 2 ? kc0 + ' COMBO' : 'COMBO', W / 2 + S * 0.4, by0 + S * 0.72, S * 0.38, 'rgb(' + col + ')');
      tx('다음 격파 +' + nxt, W / 2 + S * 0.4, by0 + S * 1.2, S * 0.34, '#ffffff', 'center', '800 ');
    } else if (CS === 'b') {                                  // B: 판 가운데 큰 원형 시계 (반투명)
      var cx = W / 2, cy = BY + S * 3.4, R = S * 1.25 * beat;
      ctx.globalAlpha = 0.92; ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.arc(cx, cy, R + S * 0.18, 0, 7); ctx.fill();
      ctx.lineWidth = S * 0.24; ctx.strokeStyle = 'rgba(255,255,255,.15)'; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
      ctx.strokeStyle = 'rgb(' + red + ')'; ctx.shadowColor = 'rgb(' + red + ')'; ctx.shadowBlur = 16; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left); ctx.stroke(); ctx.shadowBlur = 0;
      for (var q = 0; q < 12; q++) { var qa = q / 12 * Math.PI * 2; ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(cx + Math.cos(qa) * (R - S * 0.36) - 1.5, cy + Math.sin(qa) * (R - S * 0.36) - 1.5, 3, 3); }
      tx(kc0 >= 2 ? '' + kc0 : '1', cx, cy - S * 0.18, S * 1.05, 'rgb(' + col + ')');
      tx('COMBO', cx, cy + S * 0.5, S * 0.3, '#fff');
      tx(secL.toFixed(1), cx, cy - R - S * 0.55, S * 0.46, hot ? '#ff6a5a' : '#fff3c0');
      tx('다음 격파 +' + nxt, cx, cy + R + S * 0.55, S * 0.36, '#ffffff', 'center', '800 ');
    } else {                                                  // C: 판 위쪽 끝에서 끝까지 줄어드는 긴 바 + 큰 초 숫자
      var y1 = HUD + S * 0.35, bw2 = S * COLS, hw = bw2 / 2 * left, bh2 = S * 0.42;
      ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(OX - 3, y1 - 3, bw2 + 6, bh2 + 6);
      var g2 = ctx.createLinearGradient(W / 2 - hw, 0, W / 2 + hw, 0); g2.addColorStop(0, 'rgb(' + red + ')'); g2.addColorStop(0.5, '#fff6c0'); g2.addColorStop(1, 'rgb(' + red + ')'); ctx.fillStyle = g2; ctx.fillRect(W / 2 - hw, y1, hw * 2, bh2);
      ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(255,220,120,.9)'; [W / 2 - hw, W / 2 + hw].forEach(function (ex) { ctx.beginPath(); ctx.arc(ex, y1 + bh2 / 2, S * 0.28 * beat, 0, 7); ctx.fill(); }); ctx.globalCompositeOperation = 'source-over';
      tx(secL.toFixed(1), W / 2, y1 + bh2 + S * 0.62, S * 0.78 * beat, hot ? '#ff6a5a' : '#fff3c0');
      tx(kc0 >= 2 ? kc0 + ' COMBO' : 'COMBO', OX + S * 0.2, y1 + bh2 + S * 0.62, S * 0.4, 'rgb(' + col + ')', 'left');
      tx('다음 +' + nxt, OX + bw2 - S * 0.2, y1 + bh2 + S * 0.62, S * 0.4, '#ffffff', 'right');
    }
    ctx.restore();
    if (G.kc >= 3) { var pa = (0.18 + 0.08 * Math.min(4, G.kc - 3)) * (0.65 + 0.35 * Math.sin(t / 140)) * Math.min(1, left * 3), ew = S * 1.1, kc = ctier(G.kc);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      [[0, 0, ew, 0, 0, 0, ew, H], [W, 0, W - ew, 0, W - ew, 0, ew, H]].forEach(function (e) { var gg = ctx.createLinearGradient(e[0], 0, e[2], 0); gg.addColorStop(0, 'rgba(' + kc + ',' + pa + ')'); gg.addColorStop(1, 'rgba(' + kc + ',0)'); ctx.fillStyle = gg; ctx.fillRect(e[4], e[5], e[6], e[7]); });
      ctx.restore(); }
  }
  function draw(t) {
    ctx.clearRect(0, 0, W, H);
    var sh = G && G.shake > 0.3 ? (G.shake *= 0.88, G.shake) : 0; ctx.save(); if (sh) ctx.translate((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh);
    if (G && G.punch) { var pk = 1 + 0.05 * G.punch * G.punch; ctx.translate(W / 2, H / 2); ctx.scale(pk, pk); ctx.translate(-W / 2, -H / 2); }   // 필살기 순간 화면 쿵
    cover(IM.bg_enemy, -12, -12, W + 24, BY + 14); cover(IM.bg_mine, -12, BY, W + 24, H - BY + 12);
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(-12, TY, W + 24, H - TY + 12);
    if (!G) { ctx.restore(); return; }
    // 적 지역
    ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(OX, EY, S * COLS, EROWS * ER);
    ctx.fillStyle = 'rgba(255,60,40,.12)'; ctx.fillRect(OX, ey(EROWS - 1), S * COLS, ER);
    for (var cx0 = 0; cx0 < COLS; cx0++) if (parkedCol(cx0)) { ctx.fillStyle = 'rgba(255,40,30,.08)'; ctx.fillRect(bx(cx0), EY, S, (EROWS - 1) * ER); }
    // 격자
    ctx.strokeStyle = 'rgba(255,230,170,.30)'; ctx.lineWidth = 1.5; ctx.beginPath();
    for (var gx = 0; gx <= COLS; gx++) { ctx.moveTo(bx(gx), BY); ctx.lineTo(bx(gx), TY); } for (var gy = 0; gy <= ROWS; gy++) { ctx.moveTo(OX, by(gy)); ctx.lineTo(OX + S * COLS, by(gy)); } ctx.stroke();
    ctx.strokeStyle = 'rgba(255,90,70,.7)'; ctx.lineWidth = 3; ctx.setLineDash([10, 8]); ctx.beginPath(); ctx.moveTo(OX, BY); ctx.lineTo(OX + S * COLS, BY); ctx.stroke(); ctx.setLineDash([]);
    fxTint(t); fxBack(t);                                     // 필살기: 색조(매끈) + 먹구름·태양(도트, 탱크 뒤)
    // 한 칸 남은 줄 → 빨갛게 깜빡 (내 탱크 부르기)
    if (!G.over && (!G.tut || (G.tut.lure && !G.tut.paused && !G.tut.acted))) { var lp = 0.5 + 0.5 * Math.sin(t / 140);
      var seen = {};
      lureLines().forEach(function (L) { ctx.fillStyle = 'rgba(255,40,40,' + (0.16 + 0.14 * lp) + ')';   // 꺼지지 않고 계속 깜빡 (가장 어두울 때도 보임)
        if (L.row) ctx.fillRect(OX, by(L.i), S * COLS, S); else ctx.fillRect(bx(L.i), BY, S, S * ROWS);
        var key = L.c[0] + ',' + L.c[1]; if (seen[key]) return; seen[key] = 1;
        var cx1 = bx(L.c[0]), cy1 = by(L.c[1]), fp = 0.5 + 0.5 * Math.sin(t / 90);           // 주차 칸: 더 빠르게 깜빡
        ctx.fillStyle = 'rgba(255,60,50,' + (0.4 + 0.3 * lp) + ')'; ctx.fillRect(cx1 + 2, cy1 + 2, S - 4, S - 4);
        fit(IM['t_' + G.fac], cx1 + S / 2, cy1 + S / 2, S * 0.95, S * 1.05, 0.3 + 0.45 * fp);     // 탱크 그림자 깜빡
        ctx.save(); ctx.strokeStyle = 'rgba(255,224,80,' + (0.55 + 0.45 * fp) + ')'; ctx.lineWidth = 3; ctx.setLineDash([7, 5]); ctx.lineDashOffset = -t / 40;
        ctx.shadowColor = '#ffd451'; ctx.shadowBlur = 10 * fp; ctx.strokeRect(cx1 + 3, cy1 + 3, S - 6, S - 6); ctx.restore(); }); }
    // 블록
    for (var y = 0; y < ROWS; y++) for (var x = 0; x < COLS; x++) if (G.board[y][x]) {
      var lf = null; for (var q = 0; q < G.fx.length; q++) { var f0 = G.fx[q]; if ((f0.k === 'land' || f0.k === 'thud') && f0.x === x && f0.y === y && t - f0.at < 220) { lf = f0; break; } }
      if (lf) { var la = (t - lf.at) / 220, sc = lf.k === 'thud' ? 1 + 0.35 * (1 - la) : 1 + 0.12 * Math.sin(la * Math.PI); var ss = S * sc; block(bx(x) + (S - ss) / 2, by(y) + (S - ss) / 2, ss, G.board[y][x]); }
      else block(bx(x), by(y), S, G.board[y][x]); }
    for (var ik in G.items) { var ip = ik.split(','); if (G.board[+ip[1]][+ip[0]]) itemIcon(bx(+ip[0]), by(+ip[1]), S, G.items[ik], t); }
    // 떨어진 아이템 (둥둥 + 빛)
    for (var lk in G.loot) { var lp2 = lk.split(','), lx = +lp2[0], ly = +lp2[1], L = G.loot[lk], bob = Math.sin(t / 260 + lx * 1.7 + ly) * S * 0.08, lcx = bx(lx) + S / 2, lcy = by(ly) + S * 0.45 + bob, pul = 0.75 + 0.25 * Math.sin(t / 180 + lx), lc = L.kind === 'plane' ? '#9be37a' : FAC[L.fac || G.fac].col;
      var age = t - L.at, spawnA = Math.min(1, age / 300); if (!G.tut && age > 3000 && Math.floor(age / (age > 4200 ? 70 : 150)) % 2) spawnA *= 0.15;   // 3초 뒤부터 깜빡, 5초에 사라짐
      ctx.save(); ctx.globalAlpha = spawnA;
      ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(lcx, by(ly) + S * 0.88, S * 0.28, S * 0.08, 0, 0, 7); ctx.fill();
      var gr = ctx.createRadialGradient(lcx, lcy, S * 0.15, lcx, lcy, S * 0.8); gr.addColorStop(0, lc + 'cc'); gr.addColorStop(0.5, lc + '55'); gr.addColorStop(1, lc + '00'); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.9 * pul * spawnA; ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(lcx, lcy, S * 0.8, 0, 7); ctx.fill(); ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = spawnA; ctx.strokeStyle = lc; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(lcx, lcy, S * (0.48 + 0.05 * Math.sin(t / 150 + lx)), 0, 7); ctx.stroke();
      for (var sp = 0; sp < 3; sp++) { var sa = t / 500 + sp * 2.1 + lx; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(lcx + Math.cos(sa) * S * 0.42, lcy + Math.sin(sa) * S * 0.42, 2.2, 0, 7); ctx.fill(); }
      if (L.kind === 'plane') fit(IM['p_' + G.fac], lcx, lcy, S * 0.72, S * 0.72); else fit(IM['f_' + (L.fac || G.fac)], lcx, lcy, S * 0.7, S * 0.7);
      ctx.restore(); }
    // 손가락이 닿은 칸 (탱크 이동): 초록 = 갈 수 있음 / 빨강 = 못 감
    if (G.touch && G.touch.g && !G.over) { var tg = G.touch.g, okc = tg.ok, tp = 0.6 + 0.4 * Math.sin(t / 70);
      if (okc && tg.path) { ctx.fillStyle = 'rgba(155,240,120,.75)'; tg.path.forEach(function (c, i) { if (i === tg.path.length - 1) return; ctx.beginPath(); ctx.arc(bx(c[0]) + S / 2, by(c[1]) + S / 2, S * 0.09, 0, 7); ctx.fill(); }); }
      ctx.fillStyle = okc ? 'rgba(120,255,100,' + (0.3 * tp) + ')' : 'rgba(255,60,50,' + (0.35 * tp) + ')'; ctx.fillRect(bx(tg.gx), by(tg.gy), S, S);
      ctx.strokeStyle = okc ? '#8dff6a' : '#ff4a3a'; ctx.lineWidth = 3.5; ctx.strokeRect(bx(tg.gx) + 2, by(tg.gy) + 2, S - 4, S - 4); }
    // 놓을 자리 미리보기
    if (G.drag && G.drag.moved && G.tray[G.drag.i]) { var d = dropCell(G.drag.p), pc = G.tray[G.drag.i], ok = d.ok;
      pc.cells.forEach(function (c) { var X = d.gx + c[0], Y = d.gy + c[1]; if (X < 0 || X >= COLS || Y < 0 || Y >= ROWS) return; ctx.fillStyle = ok ? 'rgba(155,227,122,.35)' : 'rgba(255,90,70,.3)'; ctx.fillRect(bx(X) + 2, by(Y) + 2, S - 4, S - 4); }); }
    var tk = G.tank, boosted = t < G.boostUntil;
    // 조준선
    if (!G.over) { var aim = null; G.en.forEach(function (e) { if (e.x === tk.x && (!aim || e.r > aim.r)) aim = e; });
      var ax = bx(tk.fx) + S / 2; ctx.strokeStyle = aim ? 'rgba(255,90,60,.25)' : 'rgba(255,230,120,.14)'; ctx.lineWidth = S * 0.5; ctx.beginPath(); ctx.moveTo(ax, by(tk.fy)); ctx.lineTo(ax, aim ? enemyY(aim) : EY); ctx.stroke();
      if (aim && !tk.path.length) { var ay = enemyY(aim), r0 = S * 0.55 + Math.sin(t / 120) * 2; ctx.strokeStyle = '#ff5a3c'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(ax, ay, r0, 0, 7); ctx.moveTo(ax - r0 - 5, ay); ctx.lineTo(ax - r0 + 5, ay); ctx.moveTo(ax + r0 - 5, ay); ctx.lineTo(ax + r0 + 5, ay); ctx.stroke(); } }
    // 적 탱크
    G.en.forEach(function (e) { drawEnemy(e, t, enemyY(e)); });
    G.en.forEach(function (e) { drawBar(e, t, enemyY(e)); });
    G.dying.forEach(function (dd) { drawEnemy(dd.e, t, enemyY(dd.e), true); });
    fxMid(t);                                                 // 솔라: 가늘고 끝이 뾰족한 빛줄기(매끈)
    if (t < (G.frozenUntil || 0)) {                            // 솔라 무력화: 적 전장에 금빛이 내려앉고, 탱크마다 빛 고리 + 남은 시간 막대
      var fr = (G.frozenUntil - t) / SOLAR_MS, fin = Math.min(1, (t - G.frozenAt) / 500), fo = Math.min(1, (G.frozenUntil - t) / 400), fa = fin * fo, fpul = 0.5 + 0.5 * Math.sin(t / 160);
      var bw2 = S * 5.4, bh2 = Math.max(10, S * 0.36), bcx2 = W / 2, bcy2 = EY + EROWS * ER * 0.5, br2 = bh2 * 1.05, bx2 = bcx2 - bw2 / 2 + br2, bl2 = bw2 - br2, warn = fr < 0.3 && Math.floor(t / 110) % 2;   // 솔라 남은 시간: 시한폭탄 심지처럼 줄어드는 금빛 바
      ctx.save(); ctx.globalAlpha = fa;
      ctx.fillStyle = 'rgba(0,0,0,.7)'; ctx.strokeStyle = '#b8862a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(bx2, bcy2 - bh2 / 2, bl2, bh2, bh2 / 2) : ctx.rect(bx2, bcy2 - bh2 / 2, bl2, bh2); ctx.fill(); ctx.stroke();
      var fw = Math.max(0, (bl2 - 4) * fr), bg2 = ctx.createLinearGradient(0, bcy2 - bh2 / 2, 0, bcy2 + bh2 / 2); bg2.addColorStop(0, warn ? '#fff0b0' : '#fff3a0'); bg2.addColorStop(0.5, warn ? '#ff9a3a' : '#ffd451'); bg2.addColorStop(1, warn ? '#d24a1a' : '#e09a1f');
      ctx.fillStyle = bg2; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(bx2 + 2, bcy2 - bh2 / 2 + 2, fw, bh2 - 4, (bh2 - 4) / 2) : ctx.rect(bx2 + 2, bcy2 - bh2 / 2 + 2, fw, bh2 - 4); ctx.fill();
      var spx = bx2 + 2 + fw, fl = 0.6 + 0.4 * Math.sin(t / 37); ctx.globalCompositeOperation = 'lighter'; var sg2 = ctx.createRadialGradient(spx, bcy2, 0, spx, bcy2, bh2 * 1.3 * fl); sg2.addColorStop(0, 'rgba(255,255,220,1)'); sg2.addColorStop(0.4, 'rgba(255,190,60,.8)'); sg2.addColorStop(1, 'rgba(255,120,0,0)'); ctx.fillStyle = sg2; ctx.beginPath(); ctx.arc(spx, bcy2, bh2 * 1.3 * fl, 0, 7); ctx.fill(); ctx.globalCompositeOperation = 'source-over';   // 타들어가는 불꽃
      if (Math.random() < 0.5) G.parts.push({ x: spx, y: bcy2, vx: rr(-1.5, 2.5), vy: rr(-2.5, 0.5), g: 0.12, s: rr(1.5, 3), c: ['#fff6c0', '#ffd451', '#ff9a1f'][rnd(3)], at: t, life: 320 });
      var bmx = bcx2 - bw2 / 2 + br2 * 0.8; ctx.fillStyle = '#2b2118'; ctx.strokeStyle = '#ffd451'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(bmx, bcy2, br2, 0, 7); ctx.fill(); ctx.stroke();   // 폭탄 몸통
      text(Math.ceil(fr * SOLAR_MS / 1000) + '', bmx, bcy2 + 1, Math.round(br2 * 1.2), warn ? '#ff7a4a' : '#ffd451');
      ctx.restore(); }
    // 내 탱크 잔상 (빨라졌을 때)
    var timg = IM['t_' + G.fac];
    if (boosted) { tk.trail.forEach(function (p, i) { var a = 1 - (t - p.at) / 260; fit(timg, bx(p.x) + S / 2, by(p.y) + S / 2, S * 0.95, S * 1.05, a * 0.35, tk.ang || 0);
        ctx.save(); ctx.globalAlpha = a * 0.5; ctx.fillStyle = FAC[G.fac].col; ctx.fillRect(bx(p.x) + S * 0.15, by(p.y) + S / 2 - 1, S * 0.7, 2); ctx.restore(); });
      if (tk.path.length) { var dx = tk.path[0][0] - tk.x, dy = tk.path[0][1] - tk.y; ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2;
        for (var wl = 0; wl < 4; wl++) { var off = (wl - 1.5) * S * 0.2, px0 = bx(tk.fx) + S / 2 - dy * off, py0 = by(tk.fy) + S / 2 + dx * off, len = S * rr(0.6, 1.2);
          ctx.beginPath(); ctx.moveTo(px0 - dx * S * 0.5, py0 - dy * S * 0.5); ctx.lineTo(px0 - dx * (S * 0.5 + len), py0 - dy * (S * 0.5 + len)); ctx.stroke(); } ctx.restore(); } }
    // 내 탱크
    var mv = tk.path.length ? 1 : 0; ctx.save(); ctx.translate(bx(tk.fx) + S / 2, by(tk.fy) + S / 2);
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(0, S * 0.36, S * 0.4, S * 0.12, 0, 0, 7); ctx.fill();
    if (boosted) { ctx.fillStyle = 'rgba(255,214,80,' + (0.25 + 0.15 * Math.sin(t / 70)) + ')'; ctx.beginPath(); ctx.arc(0, 0, S * 0.62, 0, 7); ctx.fill(); }
    if (tk.dead) { fit(IM['t_' + G.fac + '_dead'] || timg, 0, 0, S * 0.95, S * 1.05, 1, 0.25); } else { var hitShake = G.fin && t > G.fin.aimAt + 380 ? Math.sin(t / 17) * 2 : 0; ctx.shadowColor = G.fin ? '#ff3b2a' : boosted ? '#ffd451' : FAC[G.fac].col; ctx.shadowBlur = G.fin ? 20 : boosted ? 22 : 10; fit(timg, hitShake, mv ? Math.sin(t / 40) * 1.5 : 0, S * 0.95, S * 1.05, null, tk.ang || 0); } ctx.restore();
    // 내 미사일
    G.shots.forEach(function (s) { if (t < s.at) return;
      if (s.how) { var hp = Math.min(1, (t - s.at) / s.dur), he = hp * hp * (1.35 - 0.35 * hp), ho = howPos(s, he), hn = howPos(s, Math.min(1, he + 0.02)), ha = Math.atan2(hn.x - ho.x, -(hn.y - ho.y));
        s.last.push([ho.x, ho.y]); if (s.last.length > 12) s.last.shift();
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
        for (var hk = 1; hk < s.last.length; hk++) { var hq = hk / s.last.length; ctx.strokeStyle = 'rgba(255,' + Math.round(150 + 80 * hq) + ',70,' + (hq * 0.75) + ')'; ctx.lineWidth = S * 0.22 * hq; ctx.beginPath(); ctx.moveTo(s.last[hk - 1][0], s.last[hk - 1][1]); ctx.lineTo(s.last[hk][0], s.last[hk][1]); ctx.stroke(); }
        var hg = ctx.createRadialGradient(ho.x, ho.y, 0, ho.x, ho.y, S * 0.55); hg.addColorStop(0, 'rgba(255,245,200,.9)'); hg.addColorStop(1, 'rgba(255,140,40,0)'); ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(ho.x, ho.y, S * 0.55, 0, 7); ctx.fill(); ctx.restore();
        fit(IM.m_up, ho.x, ho.y, S * 0.5, S * 0.92, null, ha);
        if (hp > 0.55) { var tp = 0.5 + 0.5 * Math.sin(t / 50); ctx.save(); ctx.strokeStyle = 'rgba(255,90,60,' + (0.45 + 0.45 * tp) + ')'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(ho.tx, ho.ty, S * (0.4 + 0.25 * (1 - hp)), 0, 7); ctx.stroke(); ctx.restore(); }   // 떨어질 자리 조준 원
        return; }
      if (s.pierce) { var pp = Math.min(1, (t - s.at) / s.dur), py2 = s.y0 + (s.ty - s.y0) * pp * pp * (0.6 + 0.4 * pp), xx2 = bx(s.x) + S / 2;
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; var gl = ctx.createLinearGradient(0, py2, 0, s.y0); gl.addColorStop(0, 'rgba(255,220,100,.55)'); gl.addColorStop(1, 'rgba(255,140,40,0)'); ctx.fillStyle = gl; ctx.fillRect(xx2 - S * 0.3, py2, S * 0.6, s.y0 - py2); ctx.restore();
        var im = IM.m_drill; if (im) { var dw = S * 0.62, dh = dw * im.height / im.width; ctx.save(); ctx.translate(xx2, py2); ctx.rotate(Math.PI); ctx.scale(1 + 0.08 * Math.sin(t / 18), 1); ctx.shadowColor = '#ffb13d'; ctx.shadowBlur = 18; ctx.drawImage(im, -dw / 2, -dh / 2, dw, dh); ctx.restore(); }
        return; }
      var p = (t - s.at) / s.dur, yy = s.y0 + (s.ty - s.y0) * ease(p), xx = bx(s.x) + S / 2;
      ctx.save(); var gr = ctx.createRadialGradient(xx, yy + S * 0.4, 0, xx, yy + S * 0.4, S * 0.5); gr.addColorStop(0, 'rgba(255,240,180,.9)'); gr.addColorStop(1, 'rgba(255,120,30,0)'); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(xx, yy + S * 0.4, S * 0.5, 0, 7); ctx.fill(); ctx.restore();
      fit(IM.m_up, xx, yy, S * 0.55, S * 1.0); });
    // 적이 쏜 블록 (포물선 + 꼬리)
    G.shells.forEach(function (s) { var p = Math.min(1, (t - s.at) / s.dur), x1 = s.x0 + (s.x1 - s.x0) * p, y1 = s.y0 + (s.y1 - s.y0) * p - Math.sin(p * Math.PI) * s.arc, sz = S * (0.55 + 0.35 * Math.sin(p * Math.PI));
      s.last.push([x1, y1]); if (s.last.length > 10) s.last.shift();
      ctx.save(); ctx.lineCap = 'round'; for (var k = 1; k < s.last.length; k++) { ctx.strokeStyle = 'rgba(255,150,70,' + (k / s.last.length * 0.6) + ')'; ctx.lineWidth = sz * 0.35 * k / s.last.length; ctx.beginPath(); ctx.moveTo(s.last[k - 1][0], s.last[k - 1][1]); ctx.lineTo(s.last[k][0], s.last[k][1]); ctx.stroke(); } ctx.restore();
      // 떨어질 자리 표시
      ctx.save(); ctx.strokeStyle = 'rgba(255,90,60,' + (0.4 + 0.4 * Math.sin(t / 60)) + ')'; ctx.lineWidth = 2; ctx.setLineDash([4, 4]); ctx.strokeRect(bx(s.tx) + 3, by(s.ty) + 3, S - 6, S - 6); ctx.restore();
      ctx.save(); ctx.translate(x1, y1); ctx.rotate(p * 7); block(-sz / 2, -sz / 2, sz, ROCK); ctx.restore(); });
    // 효과: 깔리는 그림 → 도트(연기·파편·물, 덮어 그리기) → 도트(불·빛·벼락, 빛 더하기) → 매끈(글씨·번쩍임)
    drawPre(t);
    pixLayer(function () { return drawPixFx(t, false); }, 'source-over');
    pixLayer(function () { return drawPixFx(t, true); }, 'lighter');
    G.fx = G.fx.filter(function (f) { var a = t - f.at; if (a < 0) return true;
      if (f.k === 'tracer' && a > f.dur && !f.hit) { f.hit = true; G.fx.push({ k: 'boom', px: f.x1, py: f.y1, at: t, small: true }); burst(f.x1, f.y1, 6, ['#fff3c0', '#ff6a2a'], 3, 3, 0.1, 400); sparks(f.x1, f.y1, 6, ['#ffffff', '#ffb13d'], 6); shake(5); sfx('boom', false); }
      if (PRE_K[f.k] || PIX_K[f.k]) return a < ({ wreck: 1200, cell: 380, ghost: 200, ring: f.life, muzzle: 200, beam: 520, tracer: f.dur + 1, boom: 760, star: 260 })[f.k];
      if (f.k === 'land' || f.k === 'thud') return a < 240;
      if (f.k === 'cell') { if (a > 380) return false; var p = a / 380, s2 = S * (1 + 0.3 * p);
        ctx.save(); ctx.globalAlpha = 1 - p; block(bx(f.x) + (S - s2) / 2, by(f.y) + (S - s2) / 2, s2, f.gold ? '#ffd451' : '#fff'); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = f.gold ? 'rgba(255,214,80,.8)' : 'rgba(255,255,255,.7)'; ctx.fillRect(bx(f.x) + (S - s2) / 2, by(f.y) + (S - s2) / 2, s2, s2); ctx.restore(); return true; }
      if (f.k === 'beam') { if (a > 520) return false; var p2 = a / 520, th = S * (1 - p2) * (f.gold ? 1.3 : 1);
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        f.rows.forEach(function (y) { var cyy = by(y) + S / 2, g2 = ctx.createLinearGradient(0, cyy - th, 0, cyy + th); g2.addColorStop(0, 'rgba(255,200,80,0)'); g2.addColorStop(0.5, f.gold ? 'rgba(255,230,120,.95)' : 'rgba(255,255,230,.85)'); g2.addColorStop(1, 'rgba(255,200,80,0)'); ctx.fillStyle = g2; ctx.fillRect(OX - S, cyy - th, S * (COLS + 2), th * 2); });
        f.cols.forEach(function (x) { var cxx = bx(x) + S / 2, g3 = ctx.createLinearGradient(cxx - th, 0, cxx + th, 0); g3.addColorStop(0, 'rgba(255,200,80,0)'); g3.addColorStop(0.5, f.gold ? 'rgba(255,230,120,.95)' : 'rgba(255,255,230,.85)'); g3.addColorStop(1, 'rgba(255,200,80,0)'); ctx.fillStyle = g3; ctx.fillRect(cxx - th, BY - S, th * 2, S * (ROWS + 2)); });
        if (f.gold) { ctx.strokeStyle = 'rgba(255,250,200,' + (1 - p2) + ')'; ctx.lineWidth = 3; f.rows.forEach(function (y) { var cyy = by(y) + S / 2; ctx.beginPath(); ctx.moveTo(OX, cyy); for (var k = 1; k <= 12; k++) ctx.lineTo(OX + S * COLS * k / 12, cyy + rr(-S * 0.3, S * 0.3)); ctx.stroke(); });
          f.cols.forEach(function (x) { var cxx = bx(x) + S / 2; ctx.beginPath(); ctx.moveTo(cxx, BY); for (var k = 1; k <= 12; k++) ctx.lineTo(cxx + rr(-S * 0.3, S * 0.3), BY + S * ROWS * k / 12); ctx.stroke(); }); }
        ctx.restore(); return true; }
      if (f.k === 'ring') { if (a > f.life) return false; var p3 = a / f.life, rad = f.r0 + (f.r1 - f.r0) * (1 - (1 - p3) * (1 - p3)); ctx.save(); ctx.strokeStyle = f.col + (1 - p3) + ')'; ctx.lineWidth = f.w * (1 - p3) + 1; ctx.beginPath(); ctx.arc(f.x, f.y, rad, 0, 7); ctx.stroke(); ctx.restore(); return true; }
      if (f.k === 'muzzle') { var life = f.big ? 200 : 160; if (a > life) return false; var p4 = a / life, ml = S * (f.big ? 1.1 : 0.9) * (1 - p4 * 0.5);
        ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.ang); ctx.globalCompositeOperation = 'lighter'; var g4 = ctx.createRadialGradient(0, -ml * 0.3, 0, 0, -ml * 0.3, ml); g4.addColorStop(0, 'rgba(255,255,220,' + (1 - p4) + ')'); g4.addColorStop(0.4, 'rgba(255,190,60,' + (0.8 * (1 - p4)) + ')'); g4.addColorStop(1, 'rgba(255,90,20,0)');
        ctx.fillStyle = g4; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-ml * 0.35, -ml * 0.5); ctx.lineTo(0, -ml * 1.2); ctx.lineTo(ml * 0.35, -ml * 0.5); ctx.closePath(); ctx.fill(); ctx.beginPath(); ctx.arc(0, -ml * 0.2, ml * 0.45, 0, 7); ctx.fill(); ctx.restore(); return true; }
      if (f.k === 'boom') { var life2 = f.big ? 900 : 520; if (a > life2) return false; var fr = Math.min(8, 1 + Math.floor(a / life2 * 8)), sz = S * (f.big ? 2.4 : f.small ? 0.9 : 1.4); fit(IM['x_b' + fr], f.px, f.py - sz * 0.15, sz, sz); return true; }
      if (f.k === 'wreck') { if (a > 1200) return false; ctx.save(); ctx.globalAlpha = 1 - a / 1200; ctx.filter = 'brightness(.25)'; fit(IM['t_' + G.efac], bx(f.x) + S / 2, f.py, S * 0.95, ER * 1.1, null, f.ang + a / 900); ctx.restore(); return true; }
      if (f.k === 'flashAll') { if (a > 180) return false; ctx.fillStyle = 'rgba(' + f.col + ',' + ((f.a || 0.3) * (1 - a / 180)) + ')'; ctx.fillRect(-12, -12, W + 24, H + 24); return true; }
      if (f.k === 'bonus') { if (a > 1500) return false;          // 여러 줄 보너스: 돌아가는 금빛 햇살 + 툭 튀어나오는 큰 글씨
        var bq = a / 1500, bal = Math.min(1, (1500 - a) / 350), bsc = a < 220 ? 1.8 - 0.8 * (1 - Math.pow(1 - a / 220, 3)) : 1 + 0.03 * Math.sin(a / 60), bcy = f.y, bfs = Math.round(S * 1.8), bhw = bfs * (0.38 * (String(f.pts).length + 1) + 0.5), bcx = Math.max(bhw, Math.min(W - bhw, f.x));
        ctx.save(); ctx.globalAlpha = bal * 0.55; ctx.translate(bcx, bcy); ctx.rotate(a / 900); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(255,214,80,.5)';
        for (var bi = 0; bi < 14; bi++) { ctx.rotate(Math.PI / 7); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-S * 0.35, -S * 5 * Math.min(1, a / 260)); ctx.lineTo(S * 0.35, -S * 5 * Math.min(1, a / 260)); ctx.closePath(); ctx.fill(); } ctx.restore();
        fancy('+' + f.pts, bcx, bcy, bfs, 'gold', bal, a, bsc);
        ctx.save(); ctx.globalAlpha = bal * Math.min(1, a / 150); ctx.shadowColor = '#ffb13d'; ctx.shadowBlur = 20; text(f.n + '줄 보너스!', bcx, bcy - bfs * 0.78, Math.round(S * 0.62), '#fff3a0'); ctx.restore(); return true; }
      if (f.k === 'bigtext') { if (a > 1300) return false; skillBanner(f, t); var sc2 = a < 160 ? 1.6 - 0.6 * a / 160 : 1, al = Math.min(1, (1300 - a) / 300); ctx.save(); ctx.globalAlpha = al; ctx.translate(W / 2, f.y || BY + S * 4.2); ctx.scale(sc2, sc2); ctx.shadowColor = '#ff9a1f'; ctx.shadowBlur = 24; text(f.t, 0, 0, Math.round(S * 0.95), '#ffe066'); ctx.shadowBlur = 0; text(f.sub, 0, S * 0.85, Math.round(S * 0.55), '#fff'); ctx.restore(); return true; }
      if (f.k === 'wave') { if (a > 900) return false; var wq = a / 900, wy = TY - (TY - BY + S * 2) * wq; ctx.save(); var wg = ctx.createLinearGradient(0, wy - S * 2, 0, wy + S); wg.addColorStop(0, 'rgba(79,216,255,0)'); wg.addColorStop(0.7, 'rgba(120,230,255,.55)'); wg.addColorStop(1, 'rgba(255,255,255,.8)'); ctx.fillStyle = wg; ctx.fillRect(OX - S, wy - S * 2, S * (COLS + 2), S * 3); ctx.restore(); return true; }
      if (f.k === 'sun') { if (a > 1000) return false; var sq = a / 1000, sx0 = bx(G.tank.x) + S / 2, sy0 = by(G.tank.y) + S / 2; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 1 - sq; ctx.translate(sx0, sy0); ctx.rotate(sq * 1.2); ctx.fillStyle = 'rgba(255,220,120,.45)'; for (var ri = 0; ri < 12; ri++) { ctx.rotate(Math.PI / 6); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-S * 0.25, -H); ctx.lineTo(S * 0.25, -H); ctx.closePath(); ctx.fill(); } ctx.restore(); return true; }
      if (f.k === 'bolt') { if (a > 450) return false; var bxp = bx(f.x) + S / 2; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = 'rgba(220,190,255,' + (1 - a / 450) + ')'; ctx.shadowColor = '#c58bff'; ctx.shadowBlur = 20; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(bxp + rr(-8, 8), 0); for (var k2 = 1; k2 <= 7; k2++) ctx.lineTo(bxp + rr(-S * 0.35, S * 0.35), f.py * k2 / 7); ctx.stroke(); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,' + (1 - a / 450) + ')'; ctx.stroke(); ctx.restore(); if (a < 60) { ctx.fillStyle = 'rgba(200,170,255,.25)'; ctx.fillRect(-12, -12, W + 24, H + 24); } return true; }
      if (f.k === 'tracer') { if (a > f.dur) { if (!f.hit) { f.hit = true; G.fx.push({ k: 'boom', px: f.x1, py: f.y1, at: t, small: true }); burst(f.x1, f.y1, 6, ['#fff3c0', '#ff6a2a'], 3, 3, 0.1, 400); shake(5); sfx('boom', false); } return false; }
        var q = a / f.dur, hx = f.x0 + (f.x1 - f.x0) * q, hy = f.y0 + (f.y1 - f.y0) * q, q0 = Math.max(0, q - 0.35), tx0 = f.x0 + (f.x1 - f.x0) * q0, ty0 = f.y0 + (f.y1 - f.y0) * q0;
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(255,120,60,.8)'; ctx.lineWidth = S * 0.14; ctx.beginPath(); ctx.moveTo(tx0, ty0); ctx.lineTo(hx, hy); ctx.stroke(); ctx.strokeStyle = 'rgba(255,240,200,.95)'; ctx.lineWidth = S * 0.05; ctx.stroke(); ctx.restore(); return true; }
      if (f.k === 'goal') { if (a > 350) return false; var gq = a / 350; ctx.save(); ctx.strokeStyle = 'rgba(141,255,106,' + (1 - gq) + ')'; ctx.lineWidth = 3; var gs = S * (0.6 + 0.6 * gq); ctx.strokeRect(bx(f.x) + S / 2 - gs / 2, by(f.y) + S / 2 - gs / 2, gs, gs); ctx.restore(); return true; }
      if (f.k === 'vbolt') { if (a > 520) return false; var vx2 = f.x, al2 = 1 - a / 520, vtop = EY - S, vbot = f.y0 + S;   // 게일 세로 벼락: 내 탱크 열을 따라 위로
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; var vg = ctx.createLinearGradient(vx2 - S, 0, vx2 + S, 0); vg.addColorStop(0, 'rgba(197,139,255,0)'); vg.addColorStop(0.5, 'rgba(210,170,255,' + (0.55 * al2) + ')'); vg.addColorStop(1, 'rgba(197,139,255,0)'); ctx.fillStyle = vg; ctx.fillRect(vx2 - S, vtop, S * 2, vbot - vtop);
        for (var vb = 0; vb < 3; vb++) { ctx.beginPath(); ctx.moveTo(vx2 + rr(-S * 0.3, S * 0.3), vtop); for (var vk = 1; vk <= 18; vk++) ctx.lineTo(vx2 + rr(-S * 0.45, S * 0.45), vtop + (vbot - vtop) * vk / 18);
          ctx.strokeStyle = 'rgba(200,160,255,' + al2 + ')'; ctx.shadowColor = '#c58bff'; ctx.shadowBlur = 22; ctx.lineWidth = vb ? 2.5 : 5; ctx.stroke(); ctx.strokeStyle = 'rgba(255,255,255,' + al2 + ')'; ctx.lineWidth = vb ? 1 : 2; ctx.stroke(); }
        ctx.restore(); return true; }
      if (f.k === 'solarRain') { if (a > 900) return false; var sq2 = a / 900;   // 솔라: 하늘에서 빛기둥이 적 전장으로 내리꽂힘
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (var rb = 0; rb < COLS; rb++) { var rx2 = bx(rb) + S / 2, d0 = Math.min(1, Math.max(0, (a - rb * 35) / 300)), rlen = (BY - (EY - S * 2)) * d0;
          var rg2 = ctx.createLinearGradient(0, EY - S * 2, 0, EY - S * 2 + rlen); rg2.addColorStop(0, 'rgba(255,250,210,0)'); rg2.addColorStop(1, 'rgba(255,230,140,' + (0.55 * (1 - sq2)) + ')'); ctx.fillStyle = rg2; ctx.fillRect(rx2 - S * 0.3, EY - S * 2, S * 0.6, rlen); }
        ctx.restore(); return true; }
      if (f.k === 'hbolt') { if (a > 520) return false; var hy = f.y, al = 1 - a / 520, c1 = f.cy ? '79,216,255' : '197,139,255', c2 = f.cy ? '160,238,255' : '210,170,255';   // cy: 서지 하늘색 벼락
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; var hg = ctx.createLinearGradient(0, hy - ER, 0, hy + ER); hg.addColorStop(0, 'rgba(' + c1 + ',0)'); hg.addColorStop(0.5, 'rgba(' + c2 + ',' + (0.55 * al) + ')'); hg.addColorStop(1, 'rgba(' + c1 + ',0)'); ctx.fillStyle = hg; ctx.fillRect(-12, hy - ER, W + 24, ER * 2);
        for (var bl = 0; bl < 3; bl++) { ctx.beginPath(); ctx.moveTo(-10, hy + rr(-ER * 0.3, ER * 0.3)); for (var bk = 1; bk <= 16; bk++) ctx.lineTo(W * bk / 16, hy + rr(-ER * 0.45, ER * 0.45));
          ctx.strokeStyle = 'rgba(' + c2 + ',' + al + ')'; ctx.shadowColor = f.cy ? '#4fd8ff' : '#c58bff'; ctx.shadowBlur = 22; ctx.lineWidth = bl ? 2.5 : 5; ctx.stroke(); ctx.strokeStyle = 'rgba(255,255,255,' + al + ')'; ctx.lineWidth = bl ? 1 : 2; ctx.stroke(); }
        for (var bv = 0; bv < 6; bv++) { var vx = rr(0, W); ctx.beginPath(); ctx.moveTo(vx, hy); for (var bk2 = 1; bk2 <= 4; bk2++) ctx.lineTo(vx + rr(-S * 0.3, S * 0.3), hy - ER * 0.9 * bk2 / 4 * (bv % 2 ? 1 : -1)); ctx.strokeStyle = 'rgba(' + c2 + ',' + (al * 0.7) + ')'; ctx.lineWidth = 1.5; ctx.stroke(); }
        ctx.restore(); if (a < 70) { ctx.fillStyle = 'rgba(' + c2 + ',.22)'; ctx.fillRect(-12, -12, W + 24, H + 24); } return true; }
      if (f.k === 'combo') { if (a > 1300) return false; drawCombo(f, a); return true; }
      if (f.k === 'fnum') { if (a > f.life) return false;        // 보너스 큰 숫자: 크게 튀어나왔다가 통통 → 천천히 떠오르며 사라짐
        if (a < 0) return true; var fsc = a < 140 ? 0.3 + 0.95 * (a / 140) : a < 260 ? 1.25 - 0.25 * ((a - 140) / 120) : 1, fal = Math.min(1, (f.life - a) / 380), fy = f.y - Math.max(0, a - 400) * 0.012;   // 짜잔: 작게 → 크게 툭 → 제자리
        fancy(f.t, f.x, fy, f.size, f.pal, fal, a, fsc, f.rot);
        if (f.sub) { ctx.save(); ctx.globalAlpha = fal * Math.min(1, a / 200); ctx.translate(f.x, fy); ctx.rotate(f.rot); var sfs2 = Math.max(11, Math.round(f.size * 0.5)); ctx.font = sfs2 + 'px "Black Han Sans", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'miter'; ctx.miterLimit = 3; ctx.lineWidth = Math.max(3, sfs2 * 0.22); ctx.strokeStyle = '#000'; ctx.strokeText(f.sub, 0, f.size * 0.8); ctx.fillStyle = facCol(); ctx.fillText(f.sub, 0, f.size * 0.8); ctx.restore(); }
        return true; }
      if (f.k === 'pop') { if (a > 1100) return false; ctx.save(); ctx.globalAlpha = Math.min(1, (1100 - a) / 300); text(f.t, f.x, f.y - a * 0.03, Math.round(S * (f.big ? 0.62 : 0.46)), f.col); ctx.restore(); return true; }
      return false; });
    // 입자
    // (입자는 위 도트 레이어에서 그림)
    // 공습 비행기 + 폭탄
    (G.bombs || []).forEach(function (b) { var q = (t - b.at) / b.dur, tx = bx(b.e.x) + S / 2, ty = enemyY(b.e), xx = b.x0 + (tx - b.x0) * q, yy = b.y0 + (ty - b.y0) * q, sz = S * (0.5 - 0.2 * q);
      var im = IM.m_down, ang = Math.atan2(-(tx - b.x0), ty - b.y0);   // 탱크대전 미사일(아래 향함)을 목표 쪽으로 돌려서
      if (Math.random() < 0.8) G.parts.push({ x: xx - Math.sin(-ang) * S * 0.3, y: yy - Math.cos(ang) * S * 0.3, vx: rr(-0.3, 0.3), vy: rr(-0.3, 0.3), g: 0, s: rr(3, 6), c: Math.random() < 0.4 ? '#ffb13d' : 'rgba(200,190,180,.6)', at: t, life: 360, smoke: true });
      if (im) { var mw = S * 0.5, mh = mw * im.height / im.width; ctx.save(); ctx.translate(xx, yy); ctx.rotate(ang); ctx.drawImage(im, -mw / 2, -mh / 2, mw, mh); ctx.restore(); } });
    G.planes.forEach(function (pl) { var pp = planePos(pl, t), im = IM['p_' + G.fac]; if (!im) return; var q = (t - pl.at) / pl.dur, sc = 1.25 - 0.25 * Math.sin(Math.min(1, q) * Math.PI);
      ctx.save(); ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(pp.x + S * 0.6, pp.y + S * 1.4, S * 0.7 * sc, S * 0.25 * sc, 0, 0, 7); ctx.fill(); ctx.restore();
      ctx.save(); ctx.translate(pp.x, pp.y); ctx.rotate(pp.h + Math.PI / 2); var bank = Math.cos(q * Math.PI * 4) * 0.25; ctx.scale(1 - Math.abs(bank), 1); var pw = S * 1.9 * sc, ph = pw * im.height / im.width; ctx.drawImage(im, -pw / 2, -ph / 2, pw, ph); ctx.restore(); });
    // HUD
    ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(-12, -12, W + 24, HUD + 12);
    var hfs = Math.max(12, Math.min(20, Math.floor(W / 20))), sfs = Math.max(20, Math.min(30, Math.floor(W / 13)));   // 작은 폰에서도 글씨가 겹치거나 삐져나가지 않게
    function tw(str, fs) { ctx.font = fs + 'px "Black Han Sans", "Do Hyeon", sans-serif'; return ctx.measureText(str).width; }
    function fitFs(str, fs, mw) { var w0 = tw(str, fs); return w0 > mw ? Math.max(9, Math.floor(fs * mw / w0)) : fs; }
    if (G.shown < G.score) G.shown = Math.min(G.score, G.shown + Math.max(7, Math.ceil((G.score - G.shown) * 0.16)));   // 점수가 또르르 올라감
    var scS = Math.round(G.shown).toLocaleString(), bsS = '최고 ' + Math.max(best, G.score).toLocaleString(), kS = '격파 ' + G.kills;
    sfs = fitFs(scS, sfs, W * 0.42); var side = W / 2 - tw(scS, sfs) / 2 - 18;            // 가운데 점수와 양옆 글씨가 안 겹치게 줄임
    text(bsS, 10, HUD / 2, fitFs(bsS, hfs, side), '#ffd451', 'left');
    var sa = t - (G.scoreAt || -1e9), sbump = sa < 260 ? 1 + 0.28 * Math.sin(Math.PI * sa / 260) : 1;   // 점수 오를 때 통 튀고 금빛
    ctx.save(); ctx.translate(W / 2, HUD / 2); ctx.scale(sbump, sbump); if (sa < 400) { ctx.shadowColor = '#ffb13d'; ctx.shadowBlur = 14 * (1 - sa / 400); } text(scS, 0, 0, sfs, sa < 300 ? '#ffe066' : '#fff'); ctx.restore();
    text(kS, W - 10, HUD * 0.3, fitFs(kS, hfs, side), '#ff9a8a', 'right');               // 격파: 조금 위로
    var ps = Math.floor(G.over && G.endSec != null ? G.endSec : gsec()); text(ps < 60 ? ps + '초' : Math.floor(ps / 60) + '분 ' + (ps % 60) + '초', W - 10, HUD * 0.72, Math.round(hfs * 0.85), '#cfe3ff', 'right');   // 그 아래 플레이 시간(초, 숫자만)
    comboHud(t);
    if (boosted) { var bl = (G.boostUntil - t) / BOOST; ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(OX, HUD + 2, S * COLS, 6); ctx.fillStyle = '#ffd451'; ctx.fillRect(OX, HUD + 2, S * COLS * bl, 6); }
    // 트레이
    for (var i = 0; i < 3; i++) { var rc = slotRect(i); ctx.fillStyle = 'rgba(255,255,255,.04)'; ctx.fillRect(rc.x + 4, rc.y, rc.w - 8, rc.h); ctx.strokeStyle = 'rgba(214,170,70,.45)'; ctx.lineWidth = 1.5; ctx.strokeRect(rc.x + 4, rc.y, rc.w - 8, rc.h);
      var pc2 = G.tray[i]; if (!pc2 || (G.drag && G.drag.moved && G.drag.i === i)) continue; var z = pcSize(pc2);
      var cs = Math.min(S * 0.62, (rc.w - 20) / z.w, (rc.h - 14) / z.h), ox = rc.x + (rc.w - z.w * cs) / 2, oy = rc.y + (rc.h - z.h * cs) / 2, fitAny = !G.opening && (G.tut || anyFit(pc2));
      var ra = pc2.rotAt ? (performance.now() - pc2.rotAt) / 200 : 1, held = G.drag && !G.drag.moved && G.drag.i === i;   // 회전 애니메이션: 원래 방향(시계 90°)에서 0°로 휙 + 살짝 커졌다 돌아옴
      var hint = !G.tut && !pc2.sym && fitAny && ra >= 1 && !held, wq = ((performance.now() + i * 650) % 4200) / 520, wig = hint && rotN < 3 && wq < 1 ? Math.sin(Math.PI * wq) : 0;   // 돌릴 수 있다는 표시: 가끔 왼쪽으로 살짝 까딱 (몇 번 돌려 보면 그만)
      if (hint) { var hx = rc.x + rc.w - S * 0.42, hy = rc.y + S * 0.38, hr = S * 0.2; ctx.save(); ctx.globalAlpha = 0.38 + 0.4 * wig; ctx.strokeStyle = '#ffe9a8'; ctx.fillStyle = '#ffe9a8'; ctx.lineWidth = Math.max(1.5, S * 0.05); ctx.lineCap = 'round';   // 칸 오른쪽 위 작은 ↺
        ctx.beginPath(); ctx.arc(hx, hy, hr, -0.4, Math.PI * 1.25, true); ctx.stroke(); var ax0 = hx + Math.cos(Math.PI * 1.25) * hr, ay0 = hy + Math.sin(Math.PI * 1.25) * hr;
        ctx.beginPath(); ctx.moveTo(ax0 + hr * 0.55, ay0 - hr * 0.05); ctx.lineTo(ax0 - hr * 0.1, ay0 - hr * 0.55); ctx.lineTo(ax0 - hr * 0.2, ay0 + hr * 0.35); ctx.closePath(); ctx.fill(); ctx.restore(); }
      ctx.save(); if (wig) { var wcx = rc.x + rc.w / 2, wcy = rc.y + rc.h / 2; ctx.translate(wcx, wcy); ctx.rotate(-0.16 * wig); ctx.translate(-wcx, -wcy); }
      if (ra < 1 || held) { var re = ra < 1 ? 1 - Math.pow(1 - ra, 3) : 1, rcx = rc.x + rc.w / 2, rcy = rc.y + rc.h / 2, sc = (ra < 1 ? 1 + 0.18 * Math.sin(Math.PI * ra) : 1) * (held ? 1.06 : 1); ctx.translate(rcx, rcy); ctx.rotate(Math.PI / 2 * (1 - re)); ctx.scale(sc, sc); ctx.translate(-rcx, -rcy); }
      pc2.cells.forEach(function (c, ci) { block(ox + c[0] * cs, oy + c[1] * cs, cs, pc2.tint, fitAny ? 1 : 0.35); if (pc2.item && pc2.item.i === ci) itemIcon(ox + c[0] * cs, oy + c[1] * cs, cs, pc2.item.kind, t, fitAny ? 1 : 0.35); });
      ctx.restore(); ctx.restore(); }
    if (G.drag && G.drag.moved && G.tray[G.drag.i]) { var pd = G.tray[G.drag.i], z2 = pcSize(pd);
      var gx0 = G.drag.p.x - z2.w * S / 2, gy0 = G.drag.p.y - S * 1.7 - z2.h * S / 2; pd.cells.forEach(function (c, ci) { block(gx0 + c[0] * S, gy0 + c[1] * S, S, pd.tint, 0.9); if (pd.item && pd.item.i === ci) itemIcon(gx0 + c[0] * S, gy0 + c[1] * S, S, pd.item.kind, t, 0.9); }); }
    if (G.opening && !G.tank.path.length && !(G.tank.x === OPEN_X && G.tank.y === OPEN_ROW)) {   // 오프닝 안내: 빈칸 위로 통통 튀는 화살표 + 한 줄
      var oa = t - G.opening.at, oal = Math.min(1, oa / 400), ocx = bx(OPEN_X) + S / 2, ocy = by(OPEN_ROW), ob = Math.abs(Math.sin(t / 220)) * S * 0.35;
      ctx.save(); ctx.globalAlpha = oal; ctx.fillStyle = '#ffe066'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.shadowColor = '#ff9a1f'; ctx.shadowBlur = 14;
      ctx.beginPath(); ctx.moveTo(ocx, ocy - S * 0.1 - ob); ctx.lineTo(ocx - S * 0.42, ocy - S * 0.62 - ob); ctx.lineTo(ocx - S * 0.16, ocy - S * 0.62 - ob); ctx.lineTo(ocx - S * 0.16, ocy - S * 1.15 - ob); ctx.lineTo(ocx + S * 0.16, ocy - S * 1.15 - ob); ctx.lineTo(ocx + S * 0.16, ocy - S * 0.62 - ob); ctx.lineTo(ocx + S * 0.42, ocy - S * 0.62 - ob); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore();
      ctx.save(); ctx.globalAlpha = oal; ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(-12, BY + S * 4.2, W + 24, S * 1.5);
      text('빈칸을 눌러 탱크 출격!', W / 2, BY + S * 4.95, Math.round(Math.min(S * 0.78, W / 13)), '#ffe066'); ctx.restore(); }
    // 배너
    if (G.banner) { var ba = t - G.banner.at; if (ba > 1800) G.banner = null; else { ctx.save(); ctx.globalAlpha = Math.min(1, ba / 120) * Math.min(1, (1800 - ba) / 300); ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(-12, BY + S * 3.4, W + 24, S * 1.3); text(G.banner.t, W / 2, BY + S * 4.05, Math.round(S * 0.62), G.banner.col); ctx.restore(); } }
    ctx.restore();
  }
  // =================== 튜토리얼 ===================
  // 실제 게임판에서 상황을 만들어 두고, 해야 할 곳만 밝게 + 손가락이 움직이며 안내 → 플레이어가 직접 함 → 결과 순간에 잠깐 멈추고 설명
  var TUT = [                                                   // 대사: 홍균님 대본(2026-10-15) 1~20번
    { act: 'drag', piece: [[0, 0], [0, 1]], rot: true, holdFire: true, tgt: [6, 8], text: '협력자여, 들어라!\n블록을 누르면\n회전시킬 수 있다', text2: '좋다!\nDrag & Drop으로\n한 줄을 지워 보자', kills: 1, focus: [[4, 'col']],
      after: '줄을 지우면 탱크가\n적 진영으로 미사일을 쏜다\n미사일은 블록을 넘어서\n발사된다' },
    { act: 'tap', tgt: [2, 8], text: '탱크는 이동이 가능하다\n원하는 곳을 터치하면 이동한다\n폭격 아이템을 손에 넣자', kills: 3, after: '공습 폭격 지원이다!\n전투기가 적 탱크 3대를 격파한다' },
    { act: 'tap', tgt: [7, 7], lure: true, holdFire: true, text: '테트리스 빈 공간을\n탱크가 채울 수 있다\n이동해서 탱크로 직접 메우자!', kills: 3, focus: [[7, 'col']],
      after: '탱크로 테트리스 줄을 지우면\n드릴탄이 발사된다\n적진의 탱크 한 줄을\n모두 격파한다\n추가로 이동 속도가\n잠시 빨라진다' },
    { act: 'drag', piece: [[0, 0], [0, 1]], tgt: [3, 5], text: '블록을 이동해\n두 줄을 한 번에 지워 보자', clear: true,
      after: '두 줄을 한 번에 지우면\n기가 2칸 모인다\n점수는 적을 부술 때만!\n연달아 부수면 콤보 보너스' },
    { act: 'drag', piece: [[0, 0], [1, 0]], tgt: [3, 4], fill: 4, charge: CHARGE_MAX, holdFire: true, text: '테트리스 줄을 제거할 때마다\n탱크 게이지가 오른다\n게이지가 가득 찼다\n3연발을 발사하자', kills: 2, focus: [[6, 'col'], [7, 'col'], [8, 'col']],
      after: '줄을 지울 때마다 기가 1칸 모인다\n4칸이 차면 다음 발사는\n미사일 3발이 나간다!' },
    { act: 'volley', after: '적 탱크가 블록을 쏘아 올린다\n테트리스 줄과 같이\n파괴할 수 있다' },
    { act: 'mark', fac: 'surge', tgt: [4, 8], text: '세력 마크를 손에 넣어라!\n얻는 즉시 기술이 발동한다', after: '서지 해일!\n적의 블록을 모두\n쓸어버릴 수 있다' },
    { act: 'mark', fac: 'gale', tgt: [2, 8], text: '다음 마크도 손에 넣어라!', after: '게일 낙뢰!\n네 줄 모두 벼락이 내리쳐\n적 진영의 탱크를\n모두 쓸어버린다' },
    { act: 'mark', fac: 'solar', tgt: [6, 8], text: '마지막 마크다!', after: '솔라 플레어!\n하늘에서 빛이 쏟아진다\n적 탱크를 5초 동안\n움직이지도 쏘지도\n못하게 만든다' },
    { act: 'note', after: '실전에서는\n선택한 세력의 마크만\n획득 가능하다' },
    { act: 'end', after: '훈련 끝!\n협력자의 실력을 기대한다' }
  ];
  var TUTC = null;
  function startTut() { freshScreen();
    clockResume(); start(); var t = now(); G.banner = null; G.spawnAt = Infinity; G.en = []; G.tray = [null, null, null];
    G.tut = { i: -1, kills: 0, acted: false, paused: false, pauseAt: 0, lure: false, shownAt: 0 };
    for (var y = 0; y < ROWS; y++) for (var x = 0; x < COLS; x++) G.board[y][x] = 0;
    [0, 1, 5, 6, 8].forEach(function (x) { G.board[9][x] = '#fff0'; });                       // 맨 아래줄 일부
    for (var x2 = 0; x2 < COLS; x2++) { if (x2 !== 6 && x2 !== 7) G.board[8][x2] = '#fff0'; if (x2 !== 7) G.board[7][x2] = '#fff0'; if (x2 !== 3) { G.board[6][x2] = '#fff0'; G.board[5][x2] = '#fff0'; } }
    G.items['2,8'] = 'plane';
    G.tank.x = 4; G.tank.y = 9; G.tank.fx = 4; G.tank.fy = 9; G.tank.path = [];
    function tank(x, r, extra) { var e = { x: x, r: r, hp: 1, parked: r >= EROWS - 1, queued: false, ang: Math.PI, aimAng: Math.PI, reloadAt: Infinity, recoil: 0 }; for (var k in extra) e[k] = extra[k]; G.en.push(e); }
    for (var c = 0; c < COLS; c++) tank(c, EROWS - 1);                                            // 경계선에 적 탱크 가득
    tank(7, EROWS - 2); tank(7, EROWS - 3);                                                       // 7번 줄: 3대 줄 서기 (드릴용)
    [0, 2, 5].forEach(function (c) { tank(c, EROWS - 3, { tplane: true }); });                    // 비행기 표적
    $('tutExit').classList.remove('hidden');
    tutNext();
  }
  function tutNext() {
    var T = G.tut; T.i++; T.kills = 0; T.acted = false; T.pauseAt = 0; T.held = null; T.firedHeld = false; T.nextAt = 0; var st = TUT[T.i]; T.lure = !!st.lure; T.shownAt = performance.now();
    T.rotated = false; if (st.piece) G.tray = [null, { cells: st.piece, tint: '#fff0' }, null];
    if (st.fill != null) { var ft = now(); for (var fx = 0; fx < COLS; fx++) if (!(fx >= st.tgt[0] && fx < st.tgt[0] + 2) && !G.board[st.fill][fx] && !tankAt(fx, st.fill)) { G.board[st.fill][fx] = '#fff0'; G.fx.push({ k: 'land', x: fx, y: st.fill, at: ft + fx * 40 }); } }
    if (st.charge != null) { G.charge = st.charge; G.chargeAt = now(); }
    if (st.act === 'mark') G.loot[st.tgt[0] + ',' + st.tgt[1]] = { kind: 'mark', fac: st.fac, at: now() };
    if (st.fac === 'gale') { for (var gc = 0; gc < COLS; gc++) if (!G.en.some(function (e) { return e.x === gc && e.r >= EROWS - 1.5; })) G.en.push({ x: gc, r: EROWS - 1, hp: 1, parked: true, queued: false, ang: Math.PI, aimAng: Math.PI, reloadAt: Infinity, recoil: 0 }); for (var gr = 0; gr < EROWS - 1; gr++) [1, 4, 7].forEach(function (gc2) { if (!G.en.some(function (e) { return e.x === gc2 && Math.abs(e.r - gr) < 0.5; })) G.en.push({ x: gc2, r: gr, hp: 1, parked: false, queued: true, ang: Math.PI, aimAng: Math.PI, reloadAt: Infinity, recoil: 0 }); }); }   // 게일: 네 줄 벼락이 보이게 맨 앞줄 + 뒷줄에도 적을 세움
    if (st.fac === 'solar') [1, 3, 5, 7].forEach(function (c) { if (!G.en.some(function (e) { return e.x === c && e.r >= EROWS - 1.5; })) G.en.push({ x: c, r: EROWS - 1, hp: 1, parked: true, queued: false, ang: Math.PI, aimAng: Math.PI, reloadAt: Infinity, recoil: 0 }); });   // 솔라: 멈춰 세울 적 탱크를 다시 세움
    if (st.act === 'volley') {                                                                      // 남은 적 탱크 일제 사격 → 돌덩이
      var cells = []; for (var y = 1; y <= 4; y++) for (var x = 0; x < COLS; x++) cells.push([x, y]); cells.sort(function () { return Math.random() - 0.5; });
      var t = now(); G.en.filter(function (e) { return e.parked; }).forEach(function (e, i) { var c = cells[i], sx = bx(e.x) + S / 2, sy = ey(e.r) + ER / 2;
        e.aimAng = Math.atan2(bx(c[0]) + S / 2 - sx, -(by(c[1]) + S / 2 - sy)); e.target = c; e.fireAt = t + 500 + i * 160; });
      T.volley = true; }
    if (st.act === 'end' || st.act === 'note') { tutPause(); }   // 설명만 하는 단계: 바로 멈추고 대사
  }
  function tutKill() { var T = G.tut, st = TUT[T.i]; T.kills++; if (st.kills && T.kills >= st.kills && !T.pauseAt && !T.nextAt) { if (st.holdFire) T.nextAt = now() + 1000; else T.pauseAt = now() + 170; } }   // 먼저 설명한 발사 단계: 격파 뒤엔 멈추지 않고 다음으로
  function tutHoldFire(n, gold) { var T = G.tut, st = TUT[T.i]; if (!st.holdFire || T.held) return false; T.held = { n: n, gold: gold }; T.pauseAt = now() + 450; return true; }   // 줄을 지우면 발사 전에 멈추고 설명 → 누르면 발사
  function tutClear() { var T = G.tut, st = TUT[T.i]; if (st && st.clear && !T.pauseAt) T.pauseAt = now() + 1500; }   // 보너스 연출을 다 본 뒤 멈춤
  function tutTapPiece(i) { var T = G.tut, st = TUT[T.i]; if (st.act === 'drag' && st.rot && !T.rotated && !T.acted && !T.pauseAt) { rotatePiece(i); T.rotated = true; T.shownAt = performance.now(); } }
  function tutPicked(L) { var T = G.tut, st = TUT[T.i]; if (st.act === 'mark') T.pauseAt = now() + 1300; }
  function tutPause() { G.tut.paused = true; G.tut.shownAt = performance.now(); clockPause(); sfx('ding'); }
  function tutUpdate(t) { var T = G.tut, st = TUT[T.i]; if (T.paused) return;
    if (T.pauseAt && t >= T.pauseAt) { T.pauseAt = 0; tutPause(); return; }
    if (T.nextAt && t >= T.nextAt) { T.nextAt = 0; tutNext(); return; }
    if (st.act === 'volley' && T.volley && !T.pauseAt && !G.shells.length && !G.en.some(function (e) { return e.fireAt; }) && t > 0) { T.volley = false; T.pauseAt = t + 500; } }
  function tutDown(p) {                                         // true = 이 터치를 게임에 넘김
    var T = G.tut, st = TUT[T.i];
    if (T.paused) { if (performance.now() - T.shownAt < 450) return false; T.paused = false; clockResume();
      if (T.held && !T.firedHeld) { T.firedHeld = true; fire(T.held.n, T.held.gold); return false; }
      if (st.act === 'end') { tutFinish(); return false; } tutNext(); return false; }
    if (T.acted || T.pauseAt) return false;
    if (st.act === 'drag') { if (p.y >= TY - S * 0.3) { G.drag = { i: 1, p: p, p0: p, at: performance.now(), moved: false }; G.touch = null; } return false; }   // 아래 조각 칸 어디를 눌러도 집힘 (톡 = 회전, 끌기 = 놓기)
    if (st.act === 'tap' || st.act === 'mark') return true;
    return false;
  }
  function tutFinish() { try { localStorage.setItem('tank_tut_done', '1'); } catch (e) { } $('tutExit').classList.add('hidden'); clockResume(); sfx('go'); start(); }
  function tutExit() { $('tutExit').classList.add('hidden'); clockResume(); G = null; $('end').classList.add('hidden'); $('title').classList.remove('hidden'); }
  function finger(x, y, t, press) { ctx.save(); ctx.translate(x, y); var sc = press ? 1 - 0.12 * Math.max(0, Math.sin(t / 160)) : 1; ctx.scale(sc, sc);
    ctx.font = Math.round(S * 1.15) + 'px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.shadowColor = 'rgba(0,0,0,.7)'; ctx.shadowBlur = 10; ctx.fillText('👆', 0, -S * 0.05); ctx.restore();
    if (press) { var rp = (t % 900) / 900; ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,' + (1 - rp) + ')'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, S * (0.2 + 0.5 * rp), 0, 7); ctx.stroke(); ctx.restore(); } }
  function reticle(x, y, rt) {                               // 누를 칸: 조준경이 조여들며 고정(좌표 찍는 느낌)
    var q = (rt % 1400) / 1400, lock = Math.min(1, q / 0.45), e = 1 - Math.pow(1 - lock, 3), r = S * (1.25 - 0.62 * e), arm = S * 0.28, col = '#ffffff';
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; var gg = ctx.createRadialGradient(x, y, S * 0.1, x, y, S * 0.9); gg.addColorStop(0, 'rgba(255,255,255,' + (0.18 + 0.2 * e) + ')'); gg.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = gg; ctx.fillRect(x - S, y - S, S * 2, S * 2); ctx.restore();
    ctx.save(); ctx.strokeStyle = col; ctx.shadowColor = '#9fe8ff'; ctx.shadowBlur = 12; ctx.lineWidth = Math.max(3, S * 0.07); ctx.lineCap = 'round';
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (k) { var cx = x + k[0] * r, cy = y + k[1] * r; ctx.beginPath(); ctx.moveTo(cx, cy - k[1] * arm); ctx.lineTo(cx, cy); ctx.lineTo(cx - k[0] * arm, cy); ctx.stroke(); });   // 네 모서리 꺾쇠
    ctx.lineWidth = Math.max(2, S * 0.045); ctx.globalAlpha = 0.85; var g0 = S * 0.18, g1 = S * 0.42;                    // 가운데 십자선
    ctx.beginPath(); ctx.moveTo(x - g1, y); ctx.lineTo(x - g0, y); ctx.moveTo(x + g0, y); ctx.lineTo(x + g1, y); ctx.moveTo(x, y - g1); ctx.lineTo(x, y - g0); ctx.moveTo(x, y + g0); ctx.lineTo(x, y + g1); ctx.stroke();
    ctx.globalAlpha = 1; ctx.fillStyle = lock >= 1 ? '#ff4a3a' : col; ctx.beginPath(); ctx.arc(x, y, S * 0.07, 0, 7); ctx.fill();
    if (lock >= 1) { var rp = (q - 0.45) / 0.55; ctx.globalAlpha = 1 - rp; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, S * (0.3 + 0.55 * rp), 0, 7); ctx.stroke(); }
    ctx.restore(); }
  function dialogBox(x, y, w, h) {                            // 대화 상자 테두리(9칸 늘이기: 네 모서리 고정, 위 가운데 장식 고정, 나머지 늘림)
    var im = IM.ui_dialog; if (!im) { ctx.save(); ctx.fillStyle = 'rgba(10,8,4,.88)'; ctx.strokeStyle = '#d6aa46'; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, 12) : ctx.rect(x, y, w, h); ctx.fill(); ctx.stroke(); ctx.restore(); return 10; }
    var iw = im.width, ih = im.height, cs = 82, k = Math.min(S * 0.34 / 29, h / (cs * 2), w / (cs * 2.4)), d = cs * k, cm = 30, dm = cm * k;
    function p(sx, sy, sw, sh, dx, dy, dw, dh) { if (dw > 0 && dh > 0) ctx.drawImage(im, sx, sy, sw, sh, dx, dy, dw, dh); }
    var sw2 = (iw - cs * 2 - cm) / 2, dw2 = (w - d * 2 - dm) / 2;
    p(0, 0, cs, cs, x, y, d, d); p(iw - cs, 0, cs, cs, x + w - d, y, d, d); p(0, ih - cs, cs, cs, x, y + h - d, d, d); p(iw - cs, ih - cs, cs, cs, x + w - d, y + h - d, d, d);
    p(cs, 0, sw2, cs, x + d, y, dw2, d); p(cs + sw2, 0, cm, cs, x + d + dw2, y, dm, d); p(cs + sw2 + cm, 0, sw2, cs, x + d + dw2 + dm, y, dw2, d);   // 위 (가운데 장식 고정)
    p(cs, ih - cs, iw - cs * 2, cs, x + d, y + h - d, w - d * 2, d);
    p(0, cs, cs, ih - cs * 2, x, y + d, d, h - d * 2); p(iw - cs, cs, cs, ih - cs * 2, x + w - d, y + d, d, h - d * 2);
    p(cs, cs, iw - cs * 2, ih - cs * 2, x + d, y + d, w - d * 2, h - d * 2);
    return 34 * k + 4; }
  function caption(txt, cy, big, shownAt) {                     // 설명 상자 + 왼쪽에 전신 지휘관 세라(뻗은 손이 상자 위에서 상자를 가리킴)
    var im = IM.sera_full, fs = Math.round(S * (big ? 0.52 : 0.5)), font = fs + 'px "Black Han Sans", "Do Hyeon", sans-serif';
    var sh = Math.min(H * 0.33, S * 6.8), sw = im ? sh * im.width / im.height : 0, x0 = im ? 4 + sw * 0.6 : 8, w = W - x0 - 8;
    ctx.save(); ctx.font = font; var lines = [];                  // 상자 폭에 맞게 줄바꿈 (글씨는 줄이지 않음)
    txt.split('\n').forEach(function (para, pi) { var cur = ''; para.split(' ').forEach(function (wd) { var tr = cur ? cur + ' ' + wd : wd; if (ctx.measureText(tr).width > w - S * 1.2 && cur) { lines.push([cur, pi]); cur = wd; } else cur = tr; }); lines.push([cur, pi]); });
    ctx.restore();
    var bpad = S * 0.34 / 29 * 34 + 4, lh = fs * 1.3, h = lines.length * lh + fs * 0.6 + bpad * 2, top = cy - h / 2, sTop = top - sh * 0.275 - S * 0.4;
    if (sTop < HUD + 4) { top += HUD + 4 - sTop; sTop = HUD + 4; }
    var ap = shownAt ? Math.min(1, (performance.now() - shownAt) / 260) : 1, slide = (1 - ap) * -sw * 0.35;
    if (im) { ctx.save(); ctx.globalAlpha = ap; ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 14; ctx.drawImage(im, 2 + slide, sTop, sw, sh); ctx.restore(); }
    dialogBox(x0, top, w, h);
    var nh = S * 0.78, nfs = Math.round(S * 0.46), sfs = Math.round(S * 0.4);          // 이름표: 세라 · 소속 불명
    ctx.save(); ctx.font = nfs + 'px "Black Han Sans", "Do Hyeon", sans-serif'; var nw1 = ctx.measureText('세라').width; ctx.font = sfs + 'px "Black Han Sans", "Do Hyeon", sans-serif'; var nw2 = ctx.measureText('소속 불명').width; ctx.restore();
    var nw = nw1 + nw2 + S * 1.1, nx = x0 + S * 0.35, ny = top - nh * 0.62;
    ctx.save(); var ng = ctx.createLinearGradient(0, ny, 0, ny + nh); ng.addColorStop(0, '#24365a'); ng.addColorStop(1, '#0f1a30'); ctx.fillStyle = ng; ctx.strokeStyle = '#dfe8f5'; ctx.lineWidth = 2; ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(nx, ny, nw, nh, 8) : ctx.rect(nx, ny, nw, nh); ctx.fill(); ctx.shadowBlur = 0; ctx.stroke(); ctx.restore();
    text('세라', nx + S * 0.4 + nw1 / 2, ny + nh / 2, nfs, '#ffffff', 'center', Math.max(2, nfs * 0.14));
    text('소속 불명', nx + S * 0.7 + nw1 + nw2 / 2, ny + nh / 2 + 1, sfs, '#9fb3cc', 'center', Math.max(2, sfs * 0.14));
    lines.forEach(function (l, i) { ctx.save(); if (l[1] === 0) { ctx.shadowColor = 'rgba(160,210,255,.85)'; ctx.shadowBlur = 10; } text(l[0], x0 + w / 2, top + bpad + fs * 0.3 + lh * (i + 0.5), fs, l[1] === 0 ? '#eaf4ff' : '#ffffff', 'center', Math.max(3, fs * 0.16)); ctx.restore(); });
    return h; }
  function drawTut(t) {
    var T = G && G.tut; if (!T || T.i < 0) return; var st = TUT[T.i], rt = performance.now(), holes = [], lanes = [];
    function cellR(x, y, pad) { pad = pad || 4; return [bx(x) - pad, by(y) - pad, S + pad * 2, S + pad * 2]; }
    var tp = (G.tray[1] && G.tray[1].cells) || st.piece, needRot = st.act === 'drag' && st.rot && !T.rotated;
    if (T.paused) {
      if (st.act === 'end' || st.act === 'note') holes = [];
    } else if (!T.acted && !T.pauseAt) {
      if (st.act === 'drag') { var sr = slotRect(1); holes.push([sr.x, sr.y - 4, sr.w, sr.h + 8]);
        if (!needRot) { tp.forEach(function (c) { holes.push(cellR(st.tgt[0] + c[0], st.tgt[1] + c[1])); });
          var pz = { w: 0, h: 0 }; tp.forEach(function (c) { pz.w = Math.max(pz.w, c[0] + 1); pz.h = Math.max(pz.h, c[1] + 1); });
          lanes.push([sr.x + sr.w / 2, sr.y + sr.h / 2, bx(st.tgt[0]) + pz.w * S / 2, by(st.tgt[1]) + pz.h * S / 2, S * 1.25]); } }   // 손가락이 지나가는 길
      if (st.act === 'tap' || st.act === 'mark') { holes.push(cellR(st.tgt[0], st.tgt[1], 6)); T.tapHole = true; } else T.tapHole = false;   // 누를 칸만 밝게
    }
    var shotHelp = T.paused && st.focus && st.act !== 'end';   // 발사 설명: 어둡게 가리지 않고 밝게, 탱크에서 앞으로 곧장 나가는 화살표만
    var dim = (T.paused && !shotHelp) || (!T.acted && !T.pauseAt && st.act !== 'volley');
    if (dim) {                                                   // 어둡게 깔고 구멍(할 곳 + 지나가는 길)만 지움 — 겹쳐도 다시 어두워지지 않게 따로 그림
      var oc = TUTC || (TUTC = document.createElement('canvas')); if (oc.width !== cv.width || oc.height !== cv.height) { oc.width = cv.width; oc.height = cv.height; }
      var g = oc.getContext('2d'), dpr = cv.width / W; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, oc.width, oc.height); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.fillStyle = T.paused ? 'rgba(0,0,0,.5)' : 'rgba(0,0,0,.58)'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000';
      holes.forEach(function (h) { g.fillRect(h[0], h[1], h[2], h[3]); });
      lanes.forEach(function (l) { g.globalAlpha = 0.85; g.lineCap = 'round'; g.lineWidth = l[4]; g.beginPath(); g.moveTo(l[0], l[1]); g.lineTo(l[2], l[3]); g.strokeStyle = '#000'; g.stroke(); g.globalAlpha = 1; });
      g.globalCompositeOperation = 'source-over'; ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(oc, 0, 0); ctx.restore();
      lanes.forEach(function (l) { ctx.save(); ctx.strokeStyle = 'rgba(255,224,80,' + (0.35 + 0.3 * Math.sin(rt / 160)) + ')'; ctx.lineWidth = 3; ctx.setLineDash([10, 10]); ctx.lineDashOffset = -rt / 25; ctx.beginPath(); ctx.moveTo(l[0], l[1]); ctx.lineTo(l[2], l[3]); ctx.stroke(); ctx.restore(); });
      if (!T.tapHole || T.paused) holes.forEach(function (h) { ctx.save(); ctx.strokeStyle = 'rgba(255,224,80,' + (0.5 + 0.5 * Math.sin(rt / 160)) + ')'; ctx.lineWidth = 3; ctx.setLineDash([8, 6]); ctx.lineDashOffset = -rt / 40; ctx.strokeRect(h[0], h[1], h[2], h[3]); ctx.restore(); });
      if ((st.act === 'tap' || st.act === 'mark') && !T.paused) reticle(bx(st.tgt[0]) + S / 2, by(st.tgt[1]) + S / 2, rt); }
    if (shotHelp) st.focus.forEach(function (f) { var ax = bx(f[0]) + S / 2, ay0 = by(G.tank.y) - S * 0.1, ay1 = EY + ER * 0.3, len = ay0 - ay1, sp = S * 1.1, off = (rt / 6) % sp;
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; var lg = ctx.createLinearGradient(0, ay1, 0, ay0); lg.addColorStop(0, 'rgba(255,224,80,.35)'); lg.addColorStop(1, 'rgba(255,224,80,.05)'); ctx.fillStyle = lg; ctx.fillRect(ax - S * 0.18, ay1, S * 0.36, len); ctx.restore();
      ctx.save(); ctx.strokeStyle = '#ffe066'; ctx.lineWidth = Math.max(3, S * 0.09); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.shadowColor = '#ff9a1f'; ctx.shadowBlur = 10;
      for (var yy = ay0 - off; yy > ay1 + S * 0.3; yy -= sp) { ctx.globalAlpha = Math.min(1, (ay0 - yy) / S) * Math.min(1, (yy - ay1) / S); ctx.beginPath(); ctx.moveTo(ax - S * 0.28, yy + S * 0.2); ctx.lineTo(ax, yy - S * 0.08); ctx.lineTo(ax + S * 0.28, yy + S * 0.2); ctx.stroke(); }
      ctx.globalAlpha = 1; ctx.fillStyle = '#ffe066'; ctx.beginPath(); ctx.moveTo(ax, ay1 - S * 0.1); ctx.lineTo(ax - S * 0.36, ay1 + S * 0.45); ctx.lineTo(ax + S * 0.36, ay1 + S * 0.45); ctx.closePath(); ctx.fill(); ctx.restore(); });
    if (T.paused) { var cy = (st.act === 'end' || st.act === 'note') ? H * 0.42 : BY + S * 2.6; var chh = caption(st.after, cy, true, T.shownAt); var ky = Math.min(TY - S * 0.7, cy + chh / 2 + S * 0.95), kp = 0.5 + 0.5 * Math.sin(rt / 180), kw = Math.min(W - 24, S * 6.4), kh = S * 1.15;   // 크게 강조한 '화면을 눌러 계속'
      ctx.save(); ctx.translate(W / 2, ky); ctx.scale(1 + 0.04 * kp, 1 + 0.04 * kp); ctx.shadowColor = '#ffd451'; ctx.shadowBlur = 18 + 10 * kp; ctx.fillStyle = 'rgba(20,16,6,.92)'; ctx.strokeStyle = '#ffe066'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-kw / 2, -kh / 2, kw, kh, kh / 2) : ctx.rect(-kw / 2, -kh / 2, kw, kh); ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0;
      text('👆 화면을 눌러 계속 ▶', 0, 0, Math.round(S * 0.62), '#ffe066'); ctx.restore(); return; }
    if (T.acted || T.pauseAt || !st.text) return;
    caption(st.rot && T.rotated && st.text2 ? st.text2 : st.text, BY + S * 2.4, false, T.shownAt);
    if (needRot) { var rs = slotRect(1), rcx = rs.x + rs.w / 2, rcy = rs.y + rs.h / 2, fq2 = (rt % 1100) / 1100;   // 회전 안내: 블록 위에서 손가락이 톡톡 + 왼쪽으로 도는 화살표
      ctx.save(); ctx.translate(rcx, rcy); ctx.rotate(-fq2 * Math.PI * 0.5); ctx.strokeStyle = '#ffe066'; ctx.lineWidth = Math.max(3, S * 0.08); ctx.shadowColor = '#ff9a1f'; ctx.shadowBlur = 10; var rr2 = S * 1.05;
      ctx.beginPath(); ctx.arc(0, 0, rr2, -0.3, -Math.PI + 0.3, true); ctx.stroke(); ctx.fillStyle = '#ffe066'; var ex = Math.cos(-Math.PI + 0.3) * rr2, ey2 = Math.sin(-Math.PI + 0.3) * rr2;
      ctx.beginPath(); ctx.moveTo(ex - S * 0.2, ey2 - S * 0.05); ctx.lineTo(ex + S * 0.2, ey2 - S * 0.05); ctx.lineTo(ex, ey2 + S * 0.28); ctx.closePath(); ctx.fill(); ctx.restore();
      finger(rcx + S * 0.1, rcy - S * 0.1 + (fq2 < 0.3 ? 0 : S * 0.25), rt, fq2 < 0.3); return; }
    if (st.act === 'drag' && G.drag && G.drag.moved && G.tray[G.drag.i]) {                 // 잡은 블록은 어둡게 덮이지 않게 맨 위에 또렷하게 (본게임과 같은 모습)
      var pd = G.tray[G.drag.i], zz = pcSize(pd), gx0 = G.drag.p.x - zz.w * S / 2, gy0 = G.drag.p.y - S * 1.7 - zz.h * S / 2, dc = dropCell(G.drag.p);
      if (dc.ok) pd.cells.forEach(function (c) { var X = dc.gx + c[0], Y = dc.gy + c[1]; ctx.fillStyle = 'rgba(155,227,122,.45)'; ctx.fillRect(bx(X) + 2, by(Y) + 2, S - 4, S - 4); });
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 12; pd.cells.forEach(function (c) { block(gx0 + c[0] * S, gy0 + c[1] * S, S, pd.tint, 1); }); ctx.restore(); return; }
    if (st.act === 'drag') { var s0 = slotRect(1), q = (rt % 1800) / 1800, e2 = Math.min(1, q / 0.7), ee = e2 * e2 * (3 - 2 * e2), x0 = s0.x + s0.w / 2, y0 = s0.y + s0.h / 2, x1 = bx(st.tgt[0]) + S, y1 = by(st.tgt[1]) + S * 0.5 + S * 1.7;
      if (q < 0.85) { ctx.save(); ctx.globalAlpha = 0.55; tp.forEach(function (c) { block(x0 + (x1 - x0) * ee - S + c[0] * S, y0 + (y1 - y0) * ee - S * 1.7 - S * 0.5 + c[1] * S, S, '#fff0'); }); ctx.restore(); finger(x0 + (x1 - x0) * ee, y0 + (y1 - y0) * ee, rt, false); } }
    if (st.act === 'tap' || st.act === 'mark') { var fq = (rt % 1400) / 1400, fb = fq < 0.45 ? (1 - fq / 0.45) : 0; finger(bx(st.tgt[0]) + S / 2, by(st.tgt[1]) + S * 0.5 + fb * S * 0.4, rt, false); }   // 조준이 잠기는 순간 손가락이 콕
  }
  var LERR = null;
  var szN = 0;
  function loop() { requestAnimationFrame(loop); slowClock(); var t = now();
    if (++szN % 20 === 0) { var rc2 = cv.getBoundingClientRect(); if (Math.abs(rc2.width - W) > 1 || Math.abs(rc2.height - H) > 1) layout(); }   // 화면 크기가 몰래 바뀌면(주소창·키보드) 바로 맞춤           // 한 프레임에서 오류가 나도 게임이 멈추지 않게
    try { update(t); } catch (er) { LERR = LERR || ('U ' + er.message); }
    try { draw(t); drawTut(t); } catch (er) { LERR = LERR || ('D ' + er.message); try { ctx.restore(); } catch (e2) { } }
    if (LERR) { ctx.save(); ctx.setTransform(cv.width / W, 0, 0, cv.width / W, 0, 0); ctx.font = '14px sans-serif'; ctx.fillStyle = 'rgba(0,0,0,.7)'; ctx.fillRect(0, H - 22, W, 22); ctx.fillStyle = '#ff8a7a'; ctx.fillText('오류: ' + LERR.slice(0, 60), 6, H - 6); ctx.restore(); } }
  loop();

  // ---------- 시작/끝 화면 ----------
  var $ = function (id) { return document.getElementById(id); };
  function selFac(f) { fac = f; try { localStorage.setItem('tank_fac', f); } catch (e) { } document.querySelectorAll('.fac').forEach(function (b) { b.classList.toggle('on', b.dataset.f === f); }); }
  document.querySelectorAll('.fac').forEach(function (b) { b.addEventListener('click', function () { selFac(b.dataset.f); sfx('click'); }); }); selFac(fac);
  $('go').addEventListener('click', function () { $('title').classList.add('hidden'); sfx('bgmStart'); sfx('go'); start(); });
  if ($('tutBtn')) $('tutBtn').addEventListener('click', function () { $('title').classList.add('hidden'); sfx('bgmStart'); startTut(); });
  if ($('tutExit')) $('tutExit').addEventListener('click', tutExit);
  function showEnd(nb) {
    var e = $('end'); e.classList.toggle('lose', !nb);
    $('endT').textContent = nb ? 'NEW BEST!' : 'GAME OVER';
    $('endS').textContent = '적 탱크 ' + G.kills + '대 격파';
    var es = Math.floor(G.endSec || 0), bs = 0; try { bs = +localStorage.getItem('tank_best_sec') || 0; if (es > bs) { bs = es; localStorage.setItem('tank_best_sec', es); } } catch (er) { bs = Math.max(bs, es); }
    function mmss(v) { return v < 60 ? v + '초' : Math.floor(v / 60) + '분 ' + (v % 60) + '초'; }
    var pb = Math.floor(G.prevBest || 0), gap = pb - es, close = pb >= 30 && gap >= 0 && gap <= 15, beat = pb >= 30 && es > pb;   // 아깝다 / 신기록
    var msg = beat ? '<b>최고 기록 +' + mmss(es - pb) + '!</b>' : close ? '<b>최고까지 단 ' + mmss(Math.max(1, gap)) + '!</b>' : es >= 300 ? '<b>5분 벽 돌파!</b>' : '<b>5분까지 ' + mmss(300 - es) + '!</b>';
    if ($('endTime')) $('endTime').innerHTML = '생존 ' + mmss(es) + ' · ' + msg + '<br><small>최고 생존 ' + mmss(bs) + '</small>';
    $('endB').textContent = '최고 기록!';
    $('endScore').textContent = '점수 ' + G.score.toLocaleString() + (G.kcMax >= 2 ? ' · 최고 ' + G.kcMax + '콤보' : '');
    $('endBtn').textContent = close || beat ? '한 판 더!' : '다시 하기';
    if (beat && !nb) $('endT').textContent = '생존 신기록!';
    sfx('resultMusic', nb);   // 탱크대전과 같은 결과 음악(최고 기록 = 승리 음악, 아니면 패배 음악)
    e.classList.remove('hidden');
    try { if (window.TR_RANK) TR_RANK.onEnd(G.score, G.fac); } catch (er) { }
  }
  $('endBtn').addEventListener('click', function () { $('end').classList.add('hidden'); sfx('bgmStart'); sfx('go'); start(); });
  window.__next = { pause: clockPause, cell: function (x, y) { return { x: bx(x) + S / 2, y: by(y) + S / 2 }; }, slot: slotRect, get: function () { return G; }, start: start, place: place, canPlace: canPlace, piece: newPiece, luck: function () { return LUCK; }, advance: advance, lineCheck: lineCheck, lure: lureLines, pickup: pickup, useMark: useMark, fire: function (n, p) { fire(n || 1, p); }, skill: function (f) { useMark(now(), f); }, err: function () { return LERR; }, callPlane: callPlane, over: over };
})();
