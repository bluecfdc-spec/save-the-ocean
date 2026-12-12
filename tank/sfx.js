/* TANK RUMBLE — 효과음 (Web Audio 합성, 음원 파일 없음)
   SFX.click / pick / place / bad / clear(n) / gain(kind) / step / scout / launch / boom(big) / warn / advance / retreat /
   sweepStart·sweepStop / send / inf / over / win / lose / count / go / ambientStart·ambientStop / mute(on)
*/
window.SFX = (function () {
  'use strict';
  var ctx = null, master, sfx, bgm, muted = false, bgmMuted = false, sfxMuted = false, ambient = null, sweepNode = null, engine = null;
  // iOS 무음 스위치 우회 + 첫 터치에 오디오 깨우기
  var silentEl = null, unmuted = false;
  function iosUnmute() {
    if (unmuted) return; unmuted = true;
    try { silentEl = document.createElement('audio'); silentEl.setAttribute('playsinline', ''); silentEl.loop = true; silentEl.volume = 0.01;
      silentEl.src = 'data:audio/wav;base64,UklGRmQGAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YUAGAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
      var p = silentEl.play(); if (p && p.catch) p.catch(function () { unmuted = false; }); } catch (e) { unmuted = false; }
  }
  function revive() { try { if (ctx && ctx.state !== 'running') { var p = ctx.resume(); if (p && p.catch) p.catch(function () { }); } } catch (e) { } }
  document.addEventListener('pointerdown', function () { iosUnmute(); ensure(); revive(); }, { passive: true });
  document.addEventListener('touchend', function () { iosUnmute(); revive(); }, { passive: true });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) revive(); });
  function ensure() {
    if (ctx) return true;
    var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.9; master.connect(ctx.destination);
    sfx = ctx.createGain(); sfx.gain.value = sfxMuted ? 0 : 1; sfx.connect(master);
    bgm = ctx.createGain(); bgm.gain.value = bgmMuted ? 0 : 1; bgm.connect(master);
    return true;
  }
  function noise(sec) { var n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; return b; }
  function env(g, t, a, peak, d, end) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(end || 0.0001, t + d); }
  function tone(type, f0, f1, dur, peak, t, dest, a) {           // 간단한 오실레이터 한 방
    var o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; t = t == null ? ctx.currentTime : t;
    o.frequency.setValueAtTime(f0, t); if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    env(g, t, a || 0.01, peak, dur); o.connect(g); g.connect(dest || sfx); o.start(t); o.stop(t + dur + 0.05); return o;
  }
  function burst(dur, peak, lp, hp, t, dest, q) {                 // 노이즈 한 방 (필터)
    var s = ctx.createBufferSource(); s.buffer = noise(dur + 0.05); t = t == null ? ctx.currentTime : t;
    var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp || 4000; f.Q.value = q || 0.7;
    var h = ctx.createBiquadFilter(); h.type = 'highpass'; h.frequency.value = hp || 60;
    var g = ctx.createGain(); env(g, t, 0.005, peak, dur);
    s.connect(f); f.connect(h); h.connect(g); g.connect(dest || sfx); s.start(t); s.stop(t + dur + 0.1); return { f: f, g: g };
  }
  var S = {};
  // 배경음악 (Suno 1번, 101초 이음새 없는 반복). 첫 터치 때 켜고, 화면을 내렸다 올리면 되살림. 결과 화면에선 멈추고 승리/패배 음악
  var bgmEl = null, bgmOn = false, bgmHold = false, BGM_VOL = 0.38, duckT = null, resEl = null;
  S.bgmStart = function () {
    bgmOn = true; bgmHold = false; sting = false; stopMusic();
    if (!bgmEl) { bgmEl = new Audio('assets/music/tank_loop.mp3?v=1'); bgmEl.loop = true; bgmEl.volume = BGM_VOL; bgmEl.setAttribute('playsinline', ''); bgmEl.preload = 'auto'; }
    if (resEl) { resEl.pause(); resEl = null; }
    bgmEl.muted = mm(); var p = bgmEl.play(); if (p && p.catch) p.catch(function () { });
  };
  S.bgmStop = function () { bgmOn = false; if (bgmEl) bgmEl.pause(); };
  var sting = false;
  function resPlaying(win) { return resEl && !resEl.paused && !resEl.ended && resEl._win === win; }
  var MBUF = {}, mLoading = {}, cur = null;                        // 승리/패배 음악은 Web Audio 로 재생 (아이폰은 나중에 새로 만든 <audio> 재생을 막음)
  function loadMusic() { if (!ensure()) return; ['win', 'lose'].forEach(function (k) { if (MBUF[k] || mLoading[k]) return; mLoading[k] = 1;
    fetch('assets/music/' + k + '.mp3?v=1').then(function (r) { return r.arrayBuffer(); }).then(function (ab) { return new Promise(function (ok, no) { ctx.decodeAudioData(ab, ok, no); }); }).then(function (b) { MBUF[k] = b; }).catch(function () { mLoading[k] = 0; }); }); }
  document.addEventListener('pointerdown', function () { loadMusic(); }, { passive: true });
  function stopMusic() { if (cur) { try { cur.src.onended = null; cur.src.stop(); } catch (e) { } cur = null; } }
  function musicOn(win) { return cur && cur.win === win; }
  function playMusic(win, onend) {
    if (!ensure() || !MBUF[win ? 'win' : 'lose']) return false; revive(); stopMusic();
    var src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = MBUF[win ? 'win' : 'lose']; g.gain.value = 0.75; src.connect(g); g.connect(bgm);
    var me = { src: src, win: win }; cur = me; src.onended = function () { if (cur === me) cur = null; if (onend) onend(); }; src.start(); return true;
  }
  S.stingMusic = function (win) {
    if (musicOn(win)) return; if (resEl) resEl.pause(); clearInterval(duckT); if (bgmEl) bgmEl.pause(); sting = true;
    if (playMusic(win, function () { sting = false; if (bgmOn && !bgmHold) S.bgmStart(); })) return;
    S.stingMusicEl(win);
  };
  S.stingMusicEl = function (win) {                                  // 교전 결과: 전선을 밀면 승리 음악, 밀리면 패배 음악 한 번 → 끝나면 배경음악 다시
    if (resPlaying(win)) return; if (resEl) resEl.pause(); clearInterval(duckT);
    if (bgmEl) bgmEl.pause(); sting = true;
    resEl = new Audio('assets/music/' + (win ? 'win' : 'lose') + '.mp3?v=1'); resEl._win = win; resEl.volume = 0.7; resEl.muted = mm(); resEl.setAttribute('playsinline', '');
    resEl.onended = function () { sting = false; if (bgmOn && !bgmHold) S.bgmStart(); };
    var p = resEl.play(); if (p && p.catch) p.catch(function () { sting = false; });
  };
  S.duck = function (ms) {                                         // 교전 등: 배경음악을 잠깐 줄였다가 되돌림
    if (!bgmEl) return; clearInterval(duckT); var lo = BGM_VOL * 0.4, t0 = Date.now(), hold = ms || 2500;
    duckT = setInterval(function () { var e = Date.now() - t0, v = e < 250 ? BGM_VOL - (BGM_VOL - lo) * e / 250 : e < hold ? lo : e < hold + 800 ? lo + (BGM_VOL - lo) * (e - hold) / 800 : BGM_VOL; bgmEl.volume = Math.max(0, Math.min(1, v)); if (e >= hold + 800) clearInterval(duckT); }, 40);
  };
  S.resultMusic = function (win) {                                 // 승리/패배: 배경음악 끄고, 효과음 뒤에 결과 음악 한 번
    bgmHold = true; S.bgmStop(); clearInterval(duckT);
    if (musicOn(win)) { var c0 = cur; c0.src.onended = function () { if (cur === c0) cur = null; sting = false; bgmHold = false; }; return; }   /* 같은 음악이 이미 나오는 중이면 이어서 */
    if (playMusic(win, function () { sting = false; bgmHold = false; })) return;   /* 승리·패배 화면: 바로 음악 */
    if (resPlaying(win)) { resEl.onended = function () { sting = false; bgmHold = false; }; return; }
    setTimeout(function () { if (!bgmHold) return; if (resEl) resEl.pause(); resEl = new Audio('assets/music/' + (win ? 'win' : 'lose') + '.mp3?v=1'); resEl.volume = 0.7; resEl.muted = mm(); resEl.setAttribute('playsinline', ''); resEl.onended = function () { bgmHold = false; }; var p = resEl.play(); if (p && p.catch) p.catch(function () { }); }, 2400);
  };
  document.addEventListener('pointerdown', function () { if (bgmHold || sting) return; if (!bgmOn) S.bgmStart(); else if (bgmEl && bgmEl.paused) S.bgmStart(); }, { passive: true });
  document.addEventListener('visibilitychange', function () { if (!bgmEl) return; if (document.hidden) { bgmEl.pause(); if (resEl) resEl.pause(); } else if (sting && resEl) { var ps = resEl.play(); if (ps && ps.catch) ps.catch(function () { }); } else if (bgmOn && !bgmHold) { var p = bgmEl.play(); if (p && p.catch) p.catch(function () { }); } });
  function mm() { return muted || bgmMuted; }   /* v187: 음악 끄기 버튼 */
  S.setBgmMuted = function (m) { bgmMuted = !!m; if (bgm) bgm.gain.value = m ? 0 : 1; if (bgmEl) bgmEl.muted = mm(); if (resEl) resEl.muted = mm(); };
  S.setSfxMuted = function (m) { sfxMuted = !!m; if (sfx) sfx.gain.value = m ? 0 : 1; };
  S.isBgmMuted = function () { return bgmMuted; }; S.isSfxMuted = function () { return sfxMuted; };
  S.mute = function (on) { muted = on; if (master) master.gain.value = on ? 0 : 0.9; if (bgmEl) bgmEl.muted = on; if (resEl) resEl.muted = on; };
  S.click = function () { if (!ensure()) return; tone('square', 900, 700, 0.06, 0.08); };
  S.rotate = function () {                                         // 블록 회전: 짧은 '휙' + 딸깍 두 번
    if (!ensure()) return; var t = ctx.currentTime;
    var b = burst(0.12, 0.16, 3000, 900, t); b.f.frequency.setValueAtTime(1500, t); b.f.frequency.exponentialRampToValueAtTime(6000, t + 0.1);
    tone('triangle', 620, 980, 0.08, 0.12, t); tone('square', 1800, 1800, 0.02, 0.05, t + 0.03); tone('square', 2400, 2400, 0.02, 0.05, t + 0.09);
  };
  S.bonus = function (n) {                                         // 여러 줄 보너스: 동전 쏟아지는 '띠리리링' + 팡파르, 줄 수만큼 길게
    if (!ensure()) return; var t = ctx.currentTime, k = 4 + (n || 2) * 2, notes = [1047, 1319, 1568, 2093, 1568, 2093, 2637, 3136, 2637, 3136, 4186];
    for (var i = 0; i < k && i < notes.length; i++) { tone('square', notes[i], notes[i], 0.09, 0.05, t + i * 0.045); tone('sine', notes[i], notes[i], 0.2, 0.12, t + i * 0.045); }
    [523, 659, 784].forEach(function (f) { tone('sawtooth', f, f, 0.5, 0.05, t + 0.02, null, 0.03); tone('triangle', f * 2, f * 2, 0.6, 0.08, t + 0.02); });
  };
  S.charged = function () {                                        // 기 충전 완료: 위로 차오르는 '우웅-띵'
    if (!ensure()) return; var t = ctx.currentTime;
    tone('sine', 220, 880, 0.35, 0.18, t, null, 0.05); tone('triangle', 330, 1320, 0.35, 0.08, t, null, 0.05); tone('sine', 1760, 1760, 0.4, 0.14, t + 0.33); tone('sine', 2637, 2637, 0.3, 0.06, t + 0.36);
  };
  S.pick = function () { if (!ensure()) return; tone('triangle', 500, 760, 0.07, 0.12); };
  S.place = function () {                                          // 묵직한 "쿵"
    if (!ensure()) return; var t = ctx.currentTime;
    tone('sine', 160, 55, 0.22, 0.6, t); burst(0.12, 0.35, 900, 80, t); burst(0.05, 0.25, 6000, 1500, t);
  };
  S.bad = function () { if (!ensure()) return; var t = ctx.currentTime; tone('sawtooth', 160, 120, 0.18, 0.12, t); tone('sawtooth', 165, 118, 0.18, 0.1, t + 0.02); };
  S.clear = function (n) {                                         // 금빛 아르페지오, 줄 수만큼 길어짐
    if (!ensure()) return; var t = ctx.currentTime, notes = [523, 659, 784, 1047, 1319, 1568];
    var k = Math.min(notes.length, 3 + (n || 1));
    for (var i = 0; i < k; i++) { tone('triangle', notes[i], notes[i], 0.35, 0.22, t + i * 0.07); tone('sine', notes[i] * 2, notes[i] * 2, 0.25, 0.08, t + i * 0.07); }
    var b = burst(0.5, 0.18, 8000, 1500, t); b.f.frequency.setValueAtTime(1200, t); b.f.frequency.exponentialRampToValueAtTime(9000, t + 0.4);
  };
  S.combo = function (n) {                                         // 콤보: 콤보가 오를수록 한 음씩 높아지는 '챙-챙-치잉' + 반짝 (v182)
    if (!ensure()) return; var t = ctx.currentTime, k = Math.min(9, n || 2), f = 523 * Math.pow(2, (k - 2) * 2 / 12);
    tone('square', f, f, 0.08, 0.07, t); tone('square', f * 1.335, f * 1.335, 0.09, 0.07, t + 0.055); tone('triangle', f * 2, f * 2, 0.4, 0.2, t + 0.11); tone('sine', f * 4, f * 4, 0.3, 0.06, t + 0.11);
    var b = burst(0.35, 0.1, 10000, 3000, t + 0.1); b.f.frequency.setValueAtTime(3000, t + 0.1); b.f.frequency.exponentialRampToValueAtTime(10000, t + 0.4);
  };
  S.gain = function (kind) {                                       // 자원 획득 '띠링' (종류별 음높이)
    if (!ensure()) return; var t = ctx.currentTime, f = { 2: 880, 3: 1175, 4: 1480, 5: 1760 }[kind] || 988;
    tone('sine', f, f, 0.18, 0.14, t); tone('sine', f * 1.5, f * 1.5, 0.22, 0.1, t + 0.06);
  };
  S.step = function () {                                           // 탱크 한 칸 이동: 엔진 부르릉 + 캐터필러 철컥
    if (!ensure()) return; var t = ctx.currentTime;
    tone('sawtooth', 70, 95, 0.14, 0.18, t); tone('square', 48, 60, 0.14, 0.1, t);
    burst(0.06, 0.12, 2500, 800, t + 0.03);
  };
  S.scout = function () {                                          // 레이더 핑 3번 + 스윕
    if (!ensure()) return; var t = ctx.currentTime;
    for (var i = 0; i < 3; i++) tone('sine', 1500, 1400, 0.5, 0.14, t + i * 0.28, sfx, 0.01);
    var o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(300, t); o.frequency.exponentialRampToValueAtTime(2400, t + 0.9);
    env(g, t, 0.05, 0.08, 1.0); o.connect(g); g.connect(sfx); o.start(t); o.stop(t + 1.1);
  };
  S.launch = function () {                                         // 미사일 발사 슈욱
    if (!ensure()) return; var t = ctx.currentTime;
    var b = burst(0.6, 0.35, 3000, 300, t, sfx, 2); b.f.frequency.setValueAtTime(400, t); b.f.frequency.exponentialRampToValueAtTime(5000, t + 0.5);
    tone('sawtooth', 220, 900, 0.5, 0.1, t);
  };
  S.boom = function (big) {                                        // 폭발
    if (!ensure()) return; var t = ctx.currentTime, d = big ? 1.1 : 0.55;
    tone('sine', big ? 110 : 150, 30, d * 0.8, big ? 0.6 : 0.4, t);
    var b = burst(d, big ? 0.5 : 0.35, 2500, 40, t); b.f.frequency.setValueAtTime(3000, t); b.f.frequency.exponentialRampToValueAtTime(150, t + d);
    burst(0.08, 0.4, 8000, 2000, t);
    if (big) tone('square', 60, 35, 0.9, 0.2, t + 0.05);
  };
  S.warn = function () {                                           // 진격 임박: 낮은 북 + 쇠붙이 긁힘 (엄숙하게)
    if (!ensure()) return; var t = ctx.currentTime;
    tone('sine', 110, 50, 0.4, 0.4, t); burst(0.08, 0.25, 700, 80, t);
    var m = burst(0.35, 0.08, 5000, 1800, t + 0.05, sfx, 6); m.f.frequency.setValueAtTime(2200, t + 0.05); m.f.frequency.exponentialRampToValueAtTime(900, t + 0.4);
  };
  S.radar = function () {                                          // 적 정찰기 출현: 부드러운 탐지기 핑 2번 (경보 아님)
    if (!ensure()) return; var t = ctx.currentTime;
    tone('sine', 1200, 1150, 0.35, 0.1, t, sfx, 0.01); tone('sine', 1200, 1150, 0.35, 0.07, t + 0.45, sfx, 0.01);
    tone('triangle', 600, 1400, 0.6, 0.04, t, sfx, 0.05);
  };
  S.siren = function () {                                          // 적 포격 경보: 공습 사이렌(오르내림) 두 번
    if (!ensure()) return; var t = ctx.currentTime;
    for (var i = 0; i < 2; i++) { var o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sawtooth'; var t0 = t + i * 0.55;
      o.frequency.setValueAtTime(500, t0); o.frequency.linearRampToValueAtTime(900, t0 + 0.28); o.frequency.linearRampToValueAtTime(520, t0 + 0.55);
      env(g, t0, 0.03, 0.05, 0.55); var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1500; o.connect(f); f.connect(g); g.connect(sfx); o.start(t0); o.stop(t0 + 0.65); }
  };
  S.ultReady = function () {                                       // 필살기 준비: 밝은 상승 아르페지오
    if (!ensure()) return; var t = ctx.currentTime; [523, 659, 784, 1047].forEach(function (fq, i) { tone('triangle', fq, fq, 0.35, 0.14, t + i * 0.09, sfx, 0.01); });
  };
  S.ult = function (k) {                                           // 발동: 세력별
    if (!ensure()) return; var t = ctx.currentTime;
    if (k === 'surge') { var b = burst(2.2, 0.35, 900, 200, t, sfx, 1); b.f.frequency.setValueAtTime(300, t); b.f.frequency.exponentialRampToValueAtTime(1800, t + 1.2); tone('sine', 60, 40, 1.5, 0.3, t); }
    else if (k === 'gale') { for (var i = 0; i < 3; i++) { var t0 = t + i * 0.22; burst(0.06, 0.5, 9000, 3000, t0); var c = burst(0.5, 0.3, 2500, 100, t0 + 0.03); c.f.frequency.setValueAtTime(4000, t0); c.f.frequency.exponentialRampToValueAtTime(120, t0 + 0.5); tone('sawtooth', 90, 40, 0.5, 0.2, t0 + 0.02); } }
    else { tone('sine', 440, 880, 0.6, 0.18, t, sfx, 0.02); tone('sine', 660, 1320, 0.6, 0.12, t + 0.1, sfx, 0.02); tone('triangle', 1760, 1760, 0.8, 0.08, t + 0.25, sfx, 0.05); }
  };
  S.ultIn = function () { if (!ensure()) return; var t = ctx.currentTime; tone('sawtooth', 220, 110, 0.5, 0.18, t); tone('sawtooth', 233, 117, 0.5, 0.12, t + 0.05); burst(0.3, 0.2, 1200, 200, t); };
  S.crash = function () {                                          // 정찰기 추락: 번개 + 엔진 꺼지며 하강
    if (!ensure()) return; var t = ctx.currentTime; burst(0.08, 0.5, 9000, 3000, t + 0.35); tone('sawtooth', 700, 120, 1.1, 0.16, t + 0.4, sfx, 0.02); var c = burst(0.6, 0.3, 2000, 100, t + 0.4); c.f.frequency.setValueAtTime(3000, t + 0.4); c.f.frequency.exponentialRampToValueAtTime(100, t + 1.0); tone('sine', 120, 35, 0.5, 0.35, t + 1.2);
  };
  S.shieldHit = function () { if (!ensure()) return; var t = ctx.currentTime; tone('sine', 1400, 900, 0.3, 0.2, t, sfx, 0.005); tone('triangle', 2100, 1500, 0.4, 0.1, t + 0.02, sfx, 0.01); burst(0.15, 0.15, 6000, 1500, t); };
  S.advance = function () {                                        // 적 진격: 전차가 밀고 지나가는 땅울림 + 캐터필러 + 낮은 단조 화음
    if (!ensure()) return; var t = ctx.currentTime;
    tone('sine', 60, 26, 1.6, 0.8, t, sfx, 0.03);                                                     // 지반 울림
    var r = burst(1.8, 0.45, 260, 30, t, sfx, 0.8); r.f.frequency.setValueAtTime(140, t); r.f.frequency.linearRampToValueAtTime(320, t + 0.9); r.f.frequency.linearRampToValueAtTime(120, t + 1.8);   // 구르는 소음
    for (var i = 0; i < 9; i++) burst(0.05, 0.14, 2200, 400, t + 0.15 + i * 0.17);                     // 캐터필러 철컥
    [[110, 0.0], [130.8, 0.05], [164.8, 0.1], [82.4, 0.0]].forEach(function (n) { tone('triangle', n[0], n[0] * 0.985, 1.7, 0.09, t + n[1], sfx, 0.25); tone('sawtooth', n[0] / 2, n[0] / 2 * 0.985, 1.7, 0.025, t + n[1], sfx, 0.3); });   // Am 저음 화음
  };
  function taiko(t, f, peak) {                                     // 큰 북: 낮은 몸통 + 가죽 타격음
    tone('sine', f, f * 0.42, 0.55, peak, t, sfx, 0.004);
    tone('triangle', f * 1.6, f * 0.6, 0.18, peak * 0.35, t, sfx, 0.003);
    burst(0.09, peak * 0.5, 1400, 90, t);
  }
  function brass(t, f, dur, peak) {                                // 낮은 금관 스탭: 톱니파 + 필터가 열렸다 닫힘
    [1, 1.5, 2].forEach(function (k, i) {
      var o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = f * k; o.detune.value = (i - 1) * 7;
      lp.type = 'lowpass'; lp.Q.value = 2; lp.frequency.setValueAtTime(180, t); lp.frequency.exponentialRampToValueAtTime(1600, t + 0.06); lp.frequency.exponentialRampToValueAtTime(260, t + dur);
      env(g, t, 0.02, peak / (i + 1), dur); o.connect(lp); lp.connect(g); g.connect(sfx); o.start(t); o.stop(t + dur + 0.05);
    });
  }
  S.retreat = function () {                                        // 적 후퇴: 전장 북 비트(둥-둥-둥 두둥!) + 낮은 금관 D 파워코드 + 심벌
    if (!ensure()) return; var t = ctx.currentTime;
    taiko(t, 70, 0.55); taiko(t + 0.16, 70, 0.4); taiko(t + 0.32, 74, 0.5);
    taiko(t + 0.56, 62, 0.7); taiko(t + 0.64, 62, 0.75);
    brass(t + 0.56, 73.4, 1.1, 0.16);                                // D2 + A2 + D3
    var c = burst(1.4, 0.16, 9000, 3000, t + 0.56); c.f.frequency.setValueAtTime(9000, t + 0.56); c.f.frequency.exponentialRampToValueAtTime(3500, t + 1.9);   // 심벌 크래시
    tone('sine', 36.7, 30, 1.3, 0.35, t + 0.56, sfx, 0.01);          // 서브 저음
  };
  S.sweepStart = function () {                                     // 놓을 곳 없음 → 쓸려 나가는 동안 경보 + 땅울림
    if (!ensure() || sweepNode) return; var t = ctx.currentTime;
    var o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = 50;
    var l = ctx.createOscillator(), lg = ctx.createGain(); l.type = 'sine'; l.frequency.value = 9; lg.gain.value = 20; l.connect(lg); lg.connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.3); o.connect(g); g.connect(sfx); o.start(t); l.start(t);
    var a = ctx.createOscillator(), ag = ctx.createGain(); a.type = 'square'; a.frequency.value = 700;
    var al = ctx.createOscillator(), alg = ctx.createGain(); al.type = 'square'; al.frequency.value = 4; alg.gain.value = 250; al.connect(alg); alg.connect(a.frequency);
    ag.gain.value = 0.06; a.connect(ag); ag.connect(sfx); a.start(t); al.start(t);
    sweepNode = { stop: function () { var e = ctx.currentTime; g.gain.exponentialRampToValueAtTime(0.0001, e + 0.3); ag.gain.setValueAtTime(0, e); setTimeout(function () { try { o.stop(); l.stop(); a.stop(); al.stop(); } catch (x) { } }, 400); } };
  };
  S.sweepStop = function () { if (sweepNode) { sweepNode.stop(); sweepNode = null; } };
  S.send = function () { if (!ensure()) return; var t = ctx.currentTime; tone('square', 440, 660, 0.18, 0.08, t); };   /* 대체음(파일 없을 때만) */
  S.inf = function () { if (!ensure()) return; var t = ctx.currentTime; tone('sawtooth', 220, 180, 0.3, 0.12, t); tone('square', 440, 440, 0.12, 0.06, t + 0.1); tone('square', 440, 440, 0.12, 0.06, t + 0.3); };
  S.over = function () {                                           // 패배/게임오버: 내려가는 화음
    if (!ensure()) return; var t = ctx.currentTime;
    [[392, 0], [311, 0.3], [262, 0.6], [196, 0.9]].forEach(function (p) { tone('triangle', p[0], p[0] * 0.97, 0.9, 0.2, t + p[1]); tone('sawtooth', p[0] / 2, p[0] / 2 * 0.97, 0.9, 0.06, t + p[1]); });
  };
  S.lose = S.over;
  S.win = function () {                                            // 승리 팡파르
    if (!ensure()) return; var t = ctx.currentTime, n = [523, 523, 523, 659, 784, 1047];
    n.forEach(function (f, i) { var d = i === 5 ? 0.9 : 0.16; tone('square', f, f, d, 0.14, t + i * 0.17); tone('triangle', f / 2, f / 2, d, 0.12, t + i * 0.17); tone('sine', f * 2, f * 2, d, 0.04, t + i * 0.17); });
    burst(0.8, 0.12, 8000, 2000, t + 0.85);
  };
  S.drum = function () { if (!ensure()) return; var t = ctx.currentTime; tone('sine', 95, 45, 0.35, 0.5, t); burst(0.12, 0.3, 900, 60, t); tone('sine', 95, 45, 0.3, 0.35, t + 0.22); };
  S.clash = function () {                                          // 전선 교전: 2.5초 총격·함성 느낌 (노이즈 따닥 + 낮은 북)
    if (!ensure()) return; var t = ctx.currentTime;
    for (var i = 0; i < 18; i++) { var tt = t + Math.random() * 2.2; burst(0.05, 0.16, 3500, 500, tt, sfx, 2); if (i % 3 === 0) tone('square', 160 + Math.random() * 60, 90, 0.08, 0.05, tt); }
    for (var k = 0; k < 5; k++) tone('sine', 80, 40, 0.3, 0.3, t + k * 0.5);
  };
  S.count = function () { if (!ensure()) return; tone('square', 660, 660, 0.12, 0.12); };
  S.ding = function () { if (!ensure()) return; var t = ctx.currentTime; tone('sine', 1175, 1175, 0.14, 0.22, t); tone('triangle', 1175, 1175, 0.14, 0.08, t); tone('sine', 1568, 1568, 0.38, 0.24, t + 0.11); tone('triangle', 3136, 3136, 0.25, 0.04, t + 0.11); };   /* 띠롱 — 확인 체크 */
  S.go = function () { if (!ensure()) return; var t = ctx.currentTime; tone('square', 1047, 1047, 0.45, 0.16, t); tone('square', 1319, 1319, 0.45, 0.1, t); };
  S.ambientStart = function () {                                   // 게임 시작: 배경음악을 처음부터 (옛 합성 바람 소리는 음악과 겹쳐서 끔)
    if (bgmEl) { try { bgmEl.currentTime = 0; } catch (e) { } } S.bgmStart(); return;
    if (!ensure() || ambient) return;
    var g = ctx.createGain(); g.gain.value = 0; g.connect(bgm);
    var s = ctx.createBufferSource(); s.buffer = noise(4); s.loop = true;
    var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400; f.Q.value = 0.8;
    var lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.type = 'sine'; lfo.frequency.value = 0.11; lg.gain.value = 220; lfo.connect(lg); lg.connect(f.frequency);
    var ng = ctx.createGain(); ng.gain.value = 0.35; s.connect(f); f.connect(ng); ng.connect(g);
    var dr = ctx.createOscillator(), dg = ctx.createGain(); dr.type = 'triangle'; dr.frequency.value = 55; dg.gain.value = 0.05; dr.connect(dg); dg.connect(g);
    s.start(); lfo.start(); dr.start(); g.gain.linearRampToValueAtTime(0.5, ctx.currentTime + 2);
    var timer = setInterval(function () { if (!ambient) return; if (Math.random() < 0.5) { var t = ctx.currentTime; tone('sine', 70, 35, 1.2, 0.18, t, bgm); burst(1.0, 0.1, 500, 40, t, bgm); } }, 5000);
    ambient = { stop: function () { clearInterval(timer); g.gain.linearRampToValueAtTime(0, ctx.currentTime + 1); setTimeout(function () { try { s.stop(); lfo.stop(); dr.stop(); } catch (e) { } }, 1200); } };
  };
  S.ambientStop = function () { if (ambient) { ambient.stop(); ambient = null; } };
  // ---------- 음원 파일(ElevenLabs 효과음, 2026-10-11) — 있으면 파일, 없으면 위 합성음 ----------
  var SAMPLES = { ui_click: 0.5, ui_confirm: 0.6, ui_back: 0.5, ui_bad: 0.55, go: 0.8, win: 0.9, lose: 0.8, ult_ready: 0.8, ult_solar: 0.9,
    pick: 0.5, place: 0.7, clear: 0.85, launch: 0.8, boom_s: 0.8, boom_b: 1.0, scout: 0.6, clash: 0.8, retreat: 0.9, warn: 0.3, count: 0.6, ult_gale: 0.9, gain: 0.6, ult_surge: 0.9, advance: 0.9, step: 0.7, deploy5: 0.9 };
  var BUF = {}, loading = {};
  function loadAll() { if (!ensure()) return; Object.keys(SAMPLES).forEach(function (k) { if (BUF[k] || loading[k]) return; loading[k] = 1;
    fetch('assets/sfx/' + k + '.mp3?v=3').then(function (r) { return r.arrayBuffer(); }).then(function (ab) { return ctx.decodeAudioData(ab); }).then(function (b) { BUF[k] = b; }).catch(function () { loading[k] = 0; }); }); }
  document.addEventListener('pointerdown', function () { loadAll(); }, { passive: true });
  try { loadAll(); loadMusic(); } catch (e) { }   /* 페이지 열리자마자 미리 받기 */
  function play(k, vol, rate) { if (!ensure() || !BUF[k]) return false; var src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = BUF[k]; if (rate) src.playbackRate.value = rate; g.gain.value = (vol == null ? 1 : vol) * SAMPLES[k]; src.connect(g); g.connect(sfx); src.start(); return true; }
  function wrap(name, key, volFn) { var synth = S[name]; S[name] = function (a) { if (play(key, volFn ? volFn(a) : 1, null)) return; if (synth) synth(a); }; }
  wrap('click', 'ui_click'); wrap('go', 'go'); wrap('bad', 'ui_bad'); wrap('win', 'retreat'); wrap('over', 'advance'); S.lose = S.over;   /* 게임 승리 = 전선 전진 음악(탱크_12), 패배 = 전선 밀림(탱크_13) */
  wrap('ultReady', 'ult_ready'); wrap('pick', 'pick'); wrap('place', 'place'); wrap('launch', 'launch'); wrap('scout', 'scout'); wrap('clash', 'clash'); wrap('retreat', 'retreat'); wrap('warn', 'warn'); wrap('count', 'count'); wrap('gain', 'gain'); wrap('advance', 'advance'); wrap('send', 'deploy5'); var synthStep = S.step, stepAt = 0; S.step = function () { var n = Date.now(); if (BUF.step) { if (n - stepAt > 1900) { stepAt = n; play('step', 1); } return; } if (synthStep) synthStep(); };
  var synthClear = S.clear; S.clear = function (n) { if (play('clear', Math.min(1.2, 0.8 + (n || 1) * 0.1), n > 2 ? 0.92 : 1)) return; synthClear(n); };
  var synthBoom = S.boom; S.boom = function (big) { if (play(big ? 'boom_b' : 'boom_s', 1, 0.95 + Math.random() * 0.1)) return; synthBoom(big); };
  var synthUlt = S.ult; S.ult = function (k) { if (k === 'solar' && play('ult_solar', 1)) return; if (k === 'gale' && play('ult_gale', 1)) return; if (k === 'surge' && play('ult_surge', 1)) return; synthUlt(k); };
  S.confirm = function () { if (!play('ui_confirm', 1)) S.click(); };
  S.back = function () { if (!play('ui_back', 1)) S.click(); };
  var winS = S.win, overS = S.over; S.win = function (a) { if (!MBUF.win && winS) winS(a); S.resultMusic(true); }; S.over = function (a) { if (!MBUF.lose && overS) overS(a); S.resultMusic(false); }; S.lose = S.over;   /* 음악이 준비돼 있으면 음악만 */
  var clashS = S.clash; S.clash = function (a) { S.duck(2600); if (clashS) clashS(a); };
  return S;
})();
