/* 점령전 지도 — 탱크럼블(땅) · 스페이스럼블(우주) 공용 (2026-12-15)
   오션럼블 war.js 와 같은 방식: 세 세력이 시즌 누적 점수 비율만큼 전장을 나눠 갖고, 부대가 자기 땅을 돌며 서로 쏜다(장식용, 점수와 무관).
   · 그림은 통합 홈(hub/a)의 전장 에셋을 줄여서 씀: war_bg.jpg + 큰 부대(war_tank / war_ship) + 작은 부대(war_inf / 빛의 점)
   · 설정: window.WARMAP_CFG = { kind:'land'|'sky', bg, big, small, base, fmt(total), mine(), onPick(key) }
   · 데이터: LB.warTotals() · LB.seasonInfo() · LB.FACTIONS (tlb.js / slb.js)
   · tank/warmap.js 와 sky/warmap.js 는 같은 파일 (앱 포장이 게임 폴더만 복사해서 각각 둠) */
(function () {
  'use strict';
  var CFG = window.WARMAP_CFG || {}, SKY = CFG.kind === 'sky', WM = {};
  var HOME = { 1: [0.13, 0.80], 2: [0.50, 0.14], 3: [0.87, 0.80] };
  var rgbOf = function (c) { return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]; };
  WM.FACTIONS = LB.FACTIONS.map(function (f) { return { id: f.id, key: f.key, name: f.name, color: f.color, rgb: rgbOf(f.color), home: HOME[f.id], icon: f.icon }; });
  WM.byId = function (id) { return WM.FACTIONS.filter(function (f) { return f.id === Number(id); })[0] || null; };
  var loadImg = function (src) { return new Promise(function (res) { if (!src) return res(null); var im = new Image(); im.onload = function () { res(im); }; im.onerror = function () { res(null); }; im.src = src; }); };
  // 부대 그림의 파란 불빛을 세력 색으로 바꾼 사본
  function tint(im, rgb) {
    if (!im) return null;
    try {
      var c = document.createElement('canvas'); c.width = im.width; c.height = im.height; var x = c.getContext('2d'); x.drawImage(im, 0, 0);
      var d = x.getImageData(0, 0, c.width, c.height), p = d.data;
      for (var i = 0; i < p.length; i += 4) { var r = p[i], g = p[i + 1], b = p[i + 2]; if (p[i + 3] > 20 && b > 70 && b > r * 1.35 && b > g * 1.05) { var l = Math.min(1, b / 215); p[i] = rgb[0] * l; p[i + 1] = rgb[1] * l; p[i + 2] = rgb[2] * l; } }
      x.putImageData(d, 0, 0); return c;
    } catch (e) { return im; }
  }
  var bgImg = loadImg(CFG.bg), art = { big: {}, small: {} };
  WM.FACTIONS.forEach(function (f) { f.ready = loadImg(f.icon).then(function (im) { f.im = im; }); });
  WM.assets = Promise.all([bgImg, loadImg(CFG.big), loadImg(CFG.small)].concat(WM.FACTIONS.map(function (f) { return f.ready; }))).then(function (r) {
    WM.FACTIONS.forEach(function (f) { art.big[f.id] = tint(r[1], f.rgb); art.small[f.id] = tint(r[2], f.rgb); });
  });

  // ---- 구역(셀): 고정된 씨앗 (오션럼블과 같은 배치) ----
  var COLS = 24, ROWS = 15, N = COLS * ROWS, GW = 352, GH = 220;
  var seed = 20261005, rnd = function () { return (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296; };
  var SEEDS = [];
  for (var r0 = 0; r0 < ROWS; r0++) for (var c0 = 0; c0 < COLS; c0++) SEEDS.push([(c0 + 0.5 + (rnd() - 0.5) * 0.9) / COLS, (r0 + 0.5 + (rnd() - 0.5) * 0.9) / ROWS]);
  var CELL = null;
  function cells() {
    if (CELL) return CELL;
    CELL = new Uint16Array(GW * GH);
    for (var y = 0; y < GH; y++) for (var x = 0; x < GW; x++) {
      var u = (x + 0.5) / GW + Math.sin(y * 0.11) * 0.006 + Math.sin(y * 0.31 + x * 0.07) * 0.003, v = (y + 0.5) / GH + Math.sin(x * 0.09) * 0.009 + Math.sin(x * 0.27 + y * 0.05) * 0.004;
      var gc = Math.floor(u * COLS), gr = Math.floor(v * ROWS), best = 0, bd = 9;
      for (var r = gr - 2; r <= gr + 2; r++) for (var c = gc - 2; c <= gc + 2; c++) {
        if (r < 0 || c < 0 || r >= ROWS || c >= COLS) continue;
        var i = r * COLS + c, dx = (u - SEEDS[i][0]) * 1.6, dy = v - SEEDS[i][1], d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; }
      }
      CELL[y * GW + x] = best;
    }
    return CELL;
  }
  // 누적 점수 비율만큼 구역 배분 (각 세력은 본거지에서 가까운 구역부터)
  WM.allocate = function (totals) {
    var owner = new Array(N).fill(0), sum = totals.reduce(function (a, t) { return a + t.w; }, 0);
    if (!sum) return owner;
    var q = totals.map(function (t) { var x = t.w / sum * N; return { f: t.f, n: Math.floor(x), r: x - Math.floor(x), has: t.w > 0 }; });
    var left = N - q.reduce(function (a, b) { return a + b.n; }, 0);
    q.slice().sort(function (a, b) { return b.r - a.r; }).forEach(function (o) { if (left > 0) { o.n++; left--; } });
    q.forEach(function (o) { if (o.has && o.n === 0) { var big = q.slice().sort(function (a, b) { return b.n - a.n; })[0]; big.n--; o.n = 1; } });
    var order = q.map(function (o) { var h = WM.byId(o.f).home; return SEEDS.map(function (s, i) { return [i, Math.hypot((s[0] - h[0]) * 1.6, s[1] - h[1])]; }).sort(function (a, b) { return a[1] - b[1]; }).map(function (a) { return a[0]; }); });
    var moved = true;
    while (moved) { moved = false; q.forEach(function (o, k) { if (o.n <= 0) return; var i = order[k].filter(function (j) { return !owner[j]; })[0]; if (i === undefined) return; owner[i] = o.f; o.n--; moved = true; }); }
    return owner;
  };

  WM.draw = function (canvas, totals, hFix) {
    return Promise.all([bgImg, WM.assets]).then(function (res) {
      var bg = res[0], dpr = Math.min(window.devicePixelRatio || 1, 3), w = canvas.clientWidth || 320, h = Math.round(hFix || w * GH / GW);
      canvas.width = w * dpr; canvas.height = h * dpr; canvas.style.height = h + 'px';
      var c = canvas.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (bg) { var s0 = Math.max(w / bg.width, h / bg.height); c.drawImage(bg, (w - bg.width * s0) / 2, (h - bg.height * s0) / 2, bg.width * s0, bg.height * s0); }
      else { var g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, SKY ? '#0b1030' : '#3a2f24'); g.addColorStop(1, SKY ? '#05030f' : '#16110c'); c.fillStyle = g; c.fillRect(0, 0, w, h); }
      var owner = WM.allocate(totals || []), cell = cells();
      var off = document.createElement('canvas'); off.width = GW; off.height = GH;
      var oc = off.getContext('2d'), im = oc.createImageData(GW, GH), d = im.data;
      var own = function (x, y) { return owner[cell[Math.min(GH - 1, Math.max(0, y)) * GW + Math.min(GW - 1, Math.max(0, x))]]; };
      for (var y = 0; y < GH; y++) for (var x = 0; x < GW; x++) {
        var p = (y * GW + x) * 4, o = own(x, y);
        var front = own(x + 1, y) !== o || own(x, y + 1) !== o || own(x - 1, y) !== o || own(x, y - 1) !== o;
        var near = !front && (own(x + 3, y) !== o || own(x - 3, y) !== o || own(x, y + 3) !== o || own(x, y - 3) !== o);
        if (front) { d[p] = d[p + 1] = d[p + 2] = 255; d[p + 3] = 205; }
        else if (o) { var f = WM.byId(o).rgb; d[p] = f[0]; d[p + 1] = f[1]; d[p + 2] = f[2]; d[p + 3] = near ? 140 : (SKY ? 62 : 74); }
        else d[p + 3] = 0;
      }
      oc.putImageData(im, 0, 0); c.imageSmoothingEnabled = true; c.drawImage(off, 0, 0, w, h);
      var sum = (totals || []).reduce(function (a, t) { return a + t.w; }, 0);
      var s = Math.max(30, Math.min(w * 0.155, h * 0.36)), fs = Math.max(12, Math.min(w * 0.046, h * 0.12));
      WM.FACTIONS.forEach(function (f) {
        var x = f.home[0] * w, y = Math.max(s / 2 + 3, Math.min(f.home[1] * h, h - s / 2 - fs - 5));
        c.save(); c.shadowColor = f.color; c.shadowBlur = s * 0.35; if (f.im) c.drawImage(f.im, x - s / 2, y - s / 2, s, s); c.restore();
        c.save(); c.shadowColor = 'rgba(0,0,0,.7)'; c.shadowBlur = 5; if (f.im) c.drawImage(f.im, x - s / 2, y - s / 2, s, s); c.restore();
        if (sum) { var tt = ((totals.filter(function (t) { return t.f === f.id; })[0]) || {}).w || 0; c.font = '800 ' + fs + 'px Orbitron, system-ui, sans-serif'; c.textAlign = 'center'; c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.8)'; var txt = Math.round(tt / sum * 100) + '%'; c.strokeText(txt, x, y + s / 2 + fs); c.fillStyle = '#fff'; c.fillText(txt, x, y + s / 2 + fs); }
      });
      var keep = document.createElement('canvas'); keep.width = canvas.width; keep.height = canvas.height; keep.getContext('2d').drawImage(canvas, 0, 0);
      var sig = (totals || []).map(function (t) { return t.f + ':' + Math.round((t.w || 0) / (sum || 1) * 100); }).join(','), old = canvas._war;
      canvas._war = { base: keep, w: w, h: h, dpr: dpr, owner: owner, sum: sum, totals: totals || [], sig: sig, units: old && old.sig === sig && old.w === w ? old.units : null, minis: old && old.sig === sig && old.w === w ? old.minis : null, shots: old && old.sig === sig ? old.shots : [], fx: [] };
    });
  };

  // ---------- 전장 위 부대 애니메이션 (장식용: 점수와 무관) ----------
  var ownerAt = function (st, u, v) { if (u < 0 || v < 0 || u >= 1 || v >= 1) return -1; return st.owner[cells()[Math.min(GH - 1, Math.floor(v * GH)) * GW + Math.min(GW - 1, Math.floor(u * GW))]]; };
  function findSpot(st, f, near, loose) {
    var home = WM.byId(f).home, best = null, bs = -1e9;
    for (var i = 0; i < 70; i++) {
      var u = near ? near[0] + (Math.random() - 0.5) * 0.18 : 0.06 + Math.random() * 0.88, v = near ? near[1] + (Math.random() - 0.5) * 0.2 : 0.12 + Math.random() * 0.78;
      if (ownerAt(st, u, v) !== f) continue;
      if (Math.hypot((u - home[0]) * 1.6, v - home[1]) < (loose ? 0.2 : 0.3)) continue;                    // 세력 문장을 가리지 않게
      var m = loose ? 0.025 : 0.05;
      if ([[m, 0], [-m, 0], [0, m * 1.4], [0, -m * 1.4]].some(function (o) { return ownerAt(st, u + o[0], v + o[1]) !== f; })) continue;   // 경계선에서 조금 안쪽
      var sc = -Math.hypot(u - 0.5, v - 0.5) * (near ? 0 : loose ? 0.35 : 1) + Math.random() * 0.25;        // 전선(가운데) 쪽을 선호
      if (!loose) (st.units || []).forEach(function (o) { if (Math.hypot((u - o.x) * 1.6, v - o.y) < 0.17) sc -= 2; });
      else if (!near) (st.minis || []).forEach(function (o) { if (Math.hypot((u - o.x) * 1.6, v - o.y) < 0.09) sc -= 1; });   // 작은 부대끼리 뭉치지 않게
      if (sc > bs) { bs = sc; best = [u, v]; }
    }
    return best;
  }
  function makeArmy(st) {
    st.units = []; st.minis = [];
    st.totals.forEach(function (t) {
      var share = st.sum ? t.w / st.sum : 0, n = share >= 0.4 ? 3 : share >= 0.24 ? 2 : share > 0 ? 1 : 0, i, p;
      for (i = 0; i < n; i++) { p = findSpot(st, t.f); if (p) st.units.push({ f: t.f, x: p[0], y: p[1], ax: p[0], ay: p[1], tx: p[0], ty: p[1], dir: p[0] < 0.5 ? 1 : -1, hp: 2, cd: 0.5 + Math.random() * 2.5, dead: 0, born: 0, hit: 0, ph: Math.random() * 6.28 }); }
      var m = share > 0 ? Math.max(2, Math.min(8, Math.round(share * 16))) : 0;                              // 작은 부대는 쪽수로 세력 크기를 보여 준다
      for (i = 0; i < m; i++) { p = findSpot(st, t.f, null, true); if (p) st.minis.push({ f: t.f, x: p[0], y: p[1], ax: p[0], ay: p[1], tx: p[0], ty: p[1], dir: p[0] < 0.5 ? 1 : -1, cd: 1 + Math.random() * 4, wait: Math.random() * 2, ph: Math.random() * 6.28, sp: 0.6 + Math.random() * 0.5, rx: 0.04 + Math.random() * 0.05, ry: 0.035 + Math.random() * 0.04, trail: [] }); }
    });
  }
  function nearestFoe(st, s, range) {
    var best = null, bd = range || 9;
    st.units.forEach(function (o) { if (o.f === s.f || o.dead || o.born < 0.6) return; var d = Math.hypot(o.x - s.x, o.y - s.y); if (d < bd) { bd = d; best = o; } });
    return best;
  }
  function stepArmy(st, dt) {
    if (!st.units) makeArmy(st);
    st.units.forEach(function (s) {
      if (s.dead > 0) { s.dead += dt; if (s.dead > 4.5) { var p = findSpot(st, s.f) || [s.ax, s.ay]; s.x = s.ax = s.tx = p[0]; s.y = s.ay = s.ty = p[1]; s.hp = 2; s.dead = 0; s.born = 0; s.cd = 1 + Math.random() * 2; } return; }
      s.born += dt; s.hit = Math.max(0, s.hit - dt); s.ph += dt;
      if (Math.hypot(s.tx - s.x, s.ty - s.y) < 0.012) { var q = findSpot(st, s.f, [s.ax, s.ay]); if (q) { s.tx = q[0]; s.ty = q[1]; } }
      var dx = s.tx - s.x, dy = s.ty - s.y, d = Math.hypot(dx, dy) || 1, sp = SKY ? 0.026 : 0.015;
      s.x += dx / d * sp * dt; s.y += dy / d * sp * dt; if (Math.abs(dx) > 0.01) s.dir = dx > 0 ? 1 : -1;
      s.cd -= dt;
      if (s.cd <= 0) {
        var foes = st.units.filter(function (o) { return o.f !== s.f && !o.dead && o.born > 0.6; }).sort(function (a, b) { return Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y); });
        var tg = foes[Math.random() < 0.75 ? 0 : Math.floor(Math.random() * foes.length)];
        s.cd = 1.2 + Math.random() * 2.4;
        if (tg) {
          var hit = Math.random() < 0.34, mx = hit ? 0 : (Math.random() - 0.5) * 0.1, my = hit ? 0 : (Math.random() - 0.5) * 0.12;
          s.dir = tg.x > s.x ? 1 : -1;
          st.shots.push({ f: s.f, x0: s.x + s.dir * 0.03, y0: s.y - 0.015, x1: tg.x + mx, y1: tg.y + my, t: 0, dur: (SKY ? 0.3 : 0.6) + Math.hypot(tg.x - s.x, tg.y - s.y) * (SKY ? 0.7 : 1.15), tg: hit ? tg : null });
          st.fx.push({ k: 'muzzle', f: s.f, x: s.x + s.dir * 0.035, y: s.y - 0.015, t: 0, dur: 0.18 });
        }
      }
    });
    st.minis.forEach(function (m) {
      if (SKY) {                                             // 빛의 점: 자기 자리 주변을 돌며 싸운다 (가로로 넓게, 천천히)
        m.ph += dt * m.sp;
        if (Math.random() < dt * 0.08) { var p = findSpot(st, m.f, null, true); if (p) { m.tx = p[0]; m.ty = p[1]; } }
        m.ax += (m.tx - m.ax) * dt * 0.25; m.ay += (m.ty - m.ay) * dt * 0.25;
        var nx = m.ax + Math.cos(m.ph) * m.rx * 1.7, ny = m.ay + Math.sin(m.ph * 1.31 + 1) * m.ry;
        m.dir = nx > m.x ? 1 : -1; m.x = nx; m.y = ny;
        m.trail.push([m.x, m.y]); if (m.trail.length > 9) m.trail.shift();
      } else {                                               // 보병: 조금 걷다 멈춰서 쏜다
        if (m.wait > 0) m.wait -= dt;
        else {
          var dx = m.tx - m.x, dy = m.ty - m.y, d = Math.hypot(dx, dy);
          if (d < 0.01) { m.wait = 0.8 + Math.random() * 2.5; var q = findSpot(st, m.f, [m.x, m.y], true); if (q) { m.tx = q[0]; m.ty = q[1]; } }
          else { m.x += dx / d * 0.02 * dt; m.y += dy / d * 0.02 * dt; if (Math.abs(dx) > 0.004) m.dir = dx > 0 ? 1 : -1; m.ph += dt * 9; }
        }
      }
      m.cd -= dt;
      if (m.cd <= 0) { m.cd = 1.4 + Math.random() * 3.5; var tg = nearestFoe(st, m, 0.42); if (tg) { if (!SKY) m.dir = tg.x > m.x ? 1 : -1; st.fx.push({ k: 'tracer', f: m.f, x: m.x, y: m.y - (SKY ? 0 : 0.02), x1: tg.x + (Math.random() - 0.5) * 0.06, y1: tg.y + (Math.random() - 0.5) * 0.06, t: 0, dur: 0.22 }); } }
    });
    for (var i = st.shots.length - 1; i >= 0; i--) {
      var b = st.shots[i]; b.t += dt;
      if (b.t >= b.dur) {
        st.shots.splice(i, 1);
        if (b.tg && !b.tg.dead) { b.tg.hp--; b.tg.hit = 0.5; st.fx.push({ k: 'boom', f: b.f, x: b.x1, y: b.y1, t: 0, dur: 0.6 }); if (b.tg.hp <= 0) { b.tg.dead = 0.001; st.fx.push({ k: 'boom', f: b.f, x: b.x1, y: b.y1, t: 0, dur: 1.0, big: 1 }); } }
        else st.fx.push({ k: 'miss', f: b.f, x: b.x1, y: b.y1, t: 0, dur: 0.6 });
      }
    }
    for (i = st.fx.length - 1; i >= 0; i--) { st.fx[i].t += dt; if (st.fx[i].t >= st.fx[i].dur) st.fx.splice(i, 1); }
  }
  // 도트(네모) 파편 — 폭발·흙먼지를 픽셀 질감으로
  function bits(c, x, y, r, k, n, cols, px, up) {
    for (var i = 0; i < n; i++) {
      var a = i * 2.399 + 0.7, d = r * (0.25 + ((i * 37) % 10) / 10 * 0.9) * (0.3 + k), bx = x + Math.cos(a) * d, by = y + Math.sin(a) * d * (up ? 0.6 : 1) - (up ? Math.sin(k * 3.14) * r * 0.9 * (0.4 + (i % 4) / 4) : 0);
      c.fillStyle = cols[i % cols.length]; c.globalAlpha = Math.max(0, 1 - k * k); c.fillRect(Math.round(bx / px) * px, Math.round(by / px) * px, px, px);
    }
    c.globalAlpha = 1;
  }
  function drawArmy(canvas, st) {
    var c = canvas.getContext('2d'), w = st.w, h = st.h, L = Math.max(17, Math.min(w * 0.078, h * 0.165)), px = Math.max(2, Math.round(L / 10));
    c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(st.base, 0, 0); c.setTransform(st.dpr, 0, 0, st.dpr, 0, 0);
    var all = (st.minis || []).map(function (m) { return { m: m, y: m.y }; }).concat((st.units || []).map(function (s) { return { s: s, y: s.y }; })).sort(function (a, b) { return a.y - b.y; });
    all.forEach(function (o) {
      var f, x, y, im, iw, ih;
      if (o.m) {
        var m = o.m; f = WM.byId(m.f); x = m.x * w; y = m.y * h;
        if (SKY) {
          c.lineCap = 'round';
          for (var i = 1; i < m.trail.length; i++) { c.strokeStyle = f.color; c.globalAlpha = i / m.trail.length * 0.55; c.lineWidth = Math.max(1, L * 0.07 * i / m.trail.length); c.beginPath(); c.moveTo(m.trail[i - 1][0] * w, m.trail[i - 1][1] * h); c.lineTo(m.trail[i][0] * w, m.trail[i][1] * h); c.stroke(); }
          c.globalAlpha = 1; c.save(); c.shadowColor = f.color; c.shadowBlur = 6; c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, Math.max(1.3, L * 0.07), 0, 6.283); c.fill(); c.restore();
        } else {
          im = art.small[m.f]; ih = L * 0.62; iw = im ? ih * im.width / im.height : ih * 0.7;
          var hop = m.wait > 0 ? 0 : Math.abs(Math.sin(m.ph)) * L * 0.06;
          c.fillStyle = f.color; c.globalAlpha = 0.55; c.beginPath(); c.ellipse(x, y, iw * 0.36, ih * 0.11, 0, 0, 6.283); c.fill(); c.globalAlpha = 1;   // 발밑 세력 색
          c.save(); c.translate(x, y - hop); c.scale(m.dir, 1); c.shadowColor = f.color; c.shadowBlur = 4;
          if (im) c.drawImage(im, -iw / 2, -ih, iw, ih); else { c.fillStyle = f.color; c.fillRect(-2, -ih, 4, ih); }
          c.restore();
        }
        return;
      }
      var s = o.s; f = WM.byId(s.f); x = s.x * w; y = s.y * h; im = art.big[s.f];
      iw = L * (SKY ? 2.6 : 2.6); ih = im ? iw * im.height / im.width : iw * 0.35;
      var dk = s.dead > 0 ? Math.min(1, s.dead / 1.8) : 0, bob = SKY ? Math.sin(s.ph * 1.6) * L * 0.05 : 0;
      if (s.dead > 1.8) return;
      if (!SKY) { c.fillStyle = 'rgba(0,0,0,.4)'; c.beginPath(); c.ellipse(x, y, iw * 0.46, ih * 0.16, 0, 0, 6.283); c.fill(); }
      c.strokeStyle = f.color; c.globalAlpha = 0.75 * (1 - dk); c.lineWidth = 1.6; c.beginPath(); c.ellipse(x, y + (SKY ? ih * 0.42 : 0), iw * 0.5, ih * (SKY ? 0.1 : 0.2), 0, 0, 6.283); c.stroke(); c.globalAlpha = 1;   // 세력 색 표식
      c.save(); c.translate(x, y + bob + (SKY ? dk * L * 0.5 : 0)); c.scale(s.dir, 1); if (SKY) c.rotate(dk * 0.5);
      c.globalAlpha = Math.min(1, s.born / 0.6) * (1 - dk * 0.9); c.shadowColor = f.color; c.shadowBlur = 7;
      var oy = SKY ? -ih / 2 : -ih * 0.92;
      if (im) { c.drawImage(im, -iw / 2, oy, iw, ih); if (s.hit > 0) { c.globalCompositeOperation = 'lighter'; c.globalAlpha *= 0.7; c.drawImage(im, -iw / 2, oy, iw, ih); c.globalCompositeOperation = 'source-over'; } }
      else { c.fillStyle = s.hit > 0 ? '#fff' : '#cfd8e3'; c.fillRect(-iw / 2, oy + ih * 0.3, iw, ih * 0.5); c.fillStyle = f.color; c.fillRect(-iw * 0.2, oy + ih * 0.1, iw * 0.4, ih * 0.3); }
      c.restore();
      if (dk) bits(c, x, y - ih * 0.5, L * 0.9, dk, 7, SKY ? ['#fff', f.color, '#ffd27a'] : ['#2a2622', '#5a4a3a', '#ff9a3a'], px, true);   // 부서지는 중: 연기·파편
    });
    st.shots.forEach(function (b) {
      var k = b.t / b.dur, f = WM.byId(b.f), arc = SKY ? 0 : h * 0.09, at = function (q) { return [(b.x0 + (b.x1 - b.x0) * q) * w, (b.y0 + (b.y1 - b.y0) * q) * h - Math.sin(q * Math.PI) * arc]; };
      var p1 = at(k), p0 = at(Math.max(0, k - (SKY ? 0.22 : 0.14)));
      c.save(); c.shadowColor = SKY ? f.color : '#ff9a3a'; c.shadowBlur = 6; c.strokeStyle = SKY ? f.color : '#ffb04a'; c.lineWidth = SKY ? 2 : 2.2; c.lineCap = 'round'; c.beginPath(); c.moveTo(p0[0], p0[1]); c.lineTo(p1[0], p1[1]); c.stroke();
      c.fillStyle = '#fff6d0'; c.fillRect(Math.round(p1[0] / px) * px - px / 2, Math.round(p1[1] / px) * px - px / 2, px, px); c.restore();
    });
    st.fx.forEach(function (e) {
      var k = e.t / e.dur, x = e.x * w, y = e.y * h, f = WM.byId(e.f);
      if (e.k === 'boom') {
        var r = L * (e.big ? 1.25 : 0.7);
        var g = c.createRadialGradient(x, y, 0, x, y, r * (0.4 + k)); g.addColorStop(0, 'rgba(255,246,208,' + (1 - k) + ')'); g.addColorStop(0.45, SKY ? 'rgba(' + f.rgb.join(',') + ',' + (0.8 * (1 - k)) + ')' : 'rgba(255,150,50,' + (0.85 * (1 - k)) + ')'); g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g; c.beginPath(); c.arc(x, y, r * (0.4 + k), 0, 6.283); c.fill();
        bits(c, x, y, r * 1.3, k, e.big ? 16 : 9, SKY ? ['#ffffff', f.color, '#ffe9a8'] : ['#ffe9a8', '#ff9a3a', '#ff5a2a', '#3a2c20'], px, !SKY);
        if (SKY) { c.strokeStyle = 'rgba(255,255,255,' + (0.7 * (1 - k)) + ')'; c.lineWidth = 1.4; c.beginPath(); c.ellipse(x, y, r * (0.5 + k * 1.4), r * (0.2 + k * 0.5), 0, 0, 6.283); c.stroke(); }
      }
      else if (e.k === 'miss') { if (SKY) { c.fillStyle = 'rgba(255,255,255,' + (0.6 * (1 - k)) + ')'; c.fillRect(x - px / 2, y - px / 2, px, px); } else bits(c, x, y, L * 0.75, k, 8, ['#6a5540', '#3a2c20', '#8a7458'], px, true); }   // 빗나감: 흙이 튄다
      else if (e.k === 'tracer') { var q = Math.min(1, k * 1.6), x1 = e.x1 * w, y1 = e.y1 * h, ax = x + (x1 - x) * Math.max(0, q - 0.35), ay = y + (y1 - y) * Math.max(0, q - 0.35); c.strokeStyle = SKY ? f.color : '#ffe9a8'; c.globalAlpha = 0.85 * (1 - k); c.lineWidth = 1.1; c.beginPath(); c.moveTo(ax, ay); c.lineTo(x + (x1 - x) * q, y + (y1 - y) * q); c.stroke(); c.globalAlpha = 1; }
      else { c.fillStyle = SKY ? 'rgba(' + f.rgb.join(',') + ',' + (1 - k) + ')' : 'rgba(255,220,150,' + (1 - k) + ')'; c.beginPath(); c.arc(x, y, L * 0.26 * (0.6 + k), 0, 6.283); c.fill(); }
    });
  }
  var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches, lastTick = 0, mounts = [], last;
  function tick(now) {
    requestAnimationFrame(tick);
    if (now - lastTick < 33 || document.hidden) return;                 // 초당 30장이면 충분
    var dt = Math.min(0.1, (now - lastTick) / 1000); lastTick = now;
    mounts.forEach(function (el) {
      var cv = el.querySelector('.war-map'), st = cv && cv._war;
      if (!st || !st.sum || !cv.offsetParent || !cv.clientWidth) return;   // 보이는 지도만
      stepArmy(st, dt); drawArmy(cv, st);
    });
  }
  if (!calm) requestAnimationFrame(tick);

  // 카드 하나(제목 + 지도 + 세력별 누적 점수)를 el 안에 만든다
  WM.mount = function (el) {
    el.innerHTML = '<div class="war-title"></div><canvas class="war-map"></canvas><div class="war-pick">' + (CFG.pick || '세력을 선택하세요') + '</div><div class="war-rows"></div><div class="note war-note"></div>';
    el.querySelector('.war-rows').addEventListener('click', function (e) { var b = e.target.closest('.war-row'); if (b && CFG.onPick) { CFG.onPick(WM.byId(b.dataset.f).key); WM.repaint(); } });
    mounts.push(el); paint(el);
  };
  function paint(el) {
    if (!el.clientWidth) return;   // 숨겨진 탭은 건너뜀
    var s = LB.seasonInfo(), sum = last ? last.reduce(function (a, t) { return a + t.w; }, 0) : 0, mine = CFG.mine ? CFG.mine() : 0;
    var title = el.querySelector('.war-title'), rows = el.querySelector('.war-rows'), cv = el.querySelector('.war-map'), note = el.querySelector('.war-note'), pick = el.querySelector('.war-pick');
    title.textContent = '시즌 ' + s.n + ' 점령전 · ' + s.start + ' – ' + s.end;
    rows.innerHTML = WM.FACTIONS.map(function (f) {
      var row = last ? last.filter(function (x) { return x.f === f.id; })[0] || {} : {}, tt = row.total || 0, w = row.w || 0;
      return '<div class="war-row' + (mine === f.id ? ' mine' : '') + '" data-f="' + f.id + '" style="--fc:' + f.color + '"><img src="' + f.icon + '" alt=""><div class="wr-txt"><b style="color:' + f.color + '">' + f.name + '</b><span class="pct">' + (sum ? Math.round(w / sum * 100) + '%' : '–') + '</span><span class="pts">' + (last ? (CFG.fmt ? CFG.fmt(tt) : LB.num(tt)) : '…') + '</span></div></div>';
    }).join('');
    note.textContent = last === null ? '점령전 현황을 불러오지 못했어요.' : (typeof CFG.hint === 'function' ? CFG.hint() : CFG.hint || '');
    var cs = getComputedStyle(el), padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight), padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    var availW = el.clientWidth - padX;
    cv.style.width = availW + 'px';
    // 지도 높이 = 칸 높이 − (제목·세력 문구·세력 줄·안내 줄). 작은 폰에서 모자라면 안내 줄을 숨긴다 (위 제목·아래 줄이 잘리지 않게) — 2026-12-20
    var outer = function (k) { if (!k || k.style.display === 'none') return 0; var ks = getComputedStyle(k); return k.offsetHeight + parseFloat(ks.marginTop) + parseFloat(ks.marginBottom); };
    note.style.display = '';
    var free = function () { return el.clientHeight - padY - outer(title) - outer(pick) - outer(rows) - outer(note) - 4; };
    var availH = free();
    if (el.clientHeight && availH < 80 && note.offsetHeight) { note.style.display = 'none'; availH = free(); }
    WM.draw(cv, last || [], el.clientHeight ? Math.max(48, Math.min(availH, availW * 0.95)) : availW * GH / GW);
  }
  WM.repaint = function () { mounts.forEach(paint); };
  // 시즌은 3등분에서 시작: 세력마다 기본 점수(BASE)를 깔고, 올라온 점수만큼 전선이 밀린다
  var BASE = CFG.base || 30000;
  WM.refresh = function () { return LB.warTotals().then(function (r) { last = r; if (last) last.forEach(function (x) { x.w = x.total + BASE; }); WM.repaint(); return last; }); };
  window.addEventListener('resize', function () { WM.repaint(); });
  WM.assets.then(function () { WM.repaint(); });
  window.WARMAP = WM;
})();
