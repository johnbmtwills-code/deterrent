// DETERRENT v0.2: two players, one iPad. West (top) vs East (bottom).
// Airspace shields with charges, continuous missile flights, neutral territories to capture, supply economy.
(() => {
'use strict';
const VERSION = 'v1.1';
const LW = 820, LH = 1180, CX = 410, MID = 590;
const HOMEZ = { W: MAP.sides.W.home, E: MAP.sides.E.home };
const TV = { W: { near: 396, far: 560 }, E: { near: 784, far: 620 } };
const BAND = { y0: 566, y1: 614 };
const COL = { W: [54, 241, 255], E: [255, 79, 110], N: [138, 146, 160] };
const GREEN = [157, 255, 106];
const SHIELD_T = 2.0;      // seconds per shield charge
const CHARGE_T = 8;        // seconds to regain one charge
const HOLD_T = 0.2;        // press longer than this = shield
const COST_FIRE = 3, COST_ICPT = 2, SUPPLY_MAX = 40, SUPPLY_START = 9;
const RELOAD = 3.0, ICPT_T = 0.3;
const WIN0 = 0.55, WIN1 = 0.88;  // intercept zone, as a fraction of the flight
const FONT = '"Share Tech Mono", ui-monospace, Menlo, monospace';
const other = s => (s === 'W' ? 'E' : 'W');
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const halfOf = y => (y < MID ? 'W' : 'E');
const NAME = { W: 'WEST', E: 'EAST' };

const cv = document.getElementById('c'), ctx = cv.getContext('2d');
let scale = 1, ox = 0, oy = 0, dpr = 1;
const staticC = document.createElement('canvas');
let staticDirty = true;

// ---------- geometry
function depth(C, y) { const h = HOMEZ[C]; return C === 'E' ? (y - h.y0) / (h.y1 - h.y0) : (h.y1 - y) / (h.y1 - h.y0); }
// Project a point of continent C into the target view of the other player.
function tvp(C, x, y) {
  const V = other(C), d = clamp(depth(C, y), 0, 1);
  const z = 1 + d * 0.95, t = (1 - 1 / z) / (1 - 1 / 1.95), s = 1 / z;
  return { x: CX + (x - CX) * s, y: TV[V].near + (TV[V].far - TV[V].near) * t, s };
}
function pip(x, y, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
function bez(p0, c, p2, t) { const m = 1 - t; return [m * m * p0[0] + 2 * m * t * c[0] + t * t * p2[0], m * m * p0[1] + 2 * m * t * c[1] + t * t * p2[1]]; }
function pathOf(rings) {
  const p = new Path2D();
  for (const r of rings) { p.moveTo(r[0][0], r[0][1]); for (let i = 1; i < r.length; i++) p.lineTo(r[i][0], r[i][1]); p.closePath(); }
  return p;
}
// Where a map object appears on viewer V's half: real position on V's own continent, target view otherwise.
const disp = (V, o) => (o.terr.cont === V ? o : o.tv);

// ---------- state
let mode = 'title', vsCPU = false, winner = null, overAt = 0, readyT = 0, now = 0;
let terrs = [], players, missiles = [], intercepts = [], fx = [], lastBandTap = 0;
let rnow = 0;                         // real time, for reading touches
const SPEEDS = [1, 0.5, 0.25]; let speedI = 0; // test speed toggle
let solo = false; // vs computer: show only East's half
let tut = null;     // tutorial state

function makeWorld() {
  terrs = [];
  for (const C of ['W', 'E']) for (const t of MAP.sides[C].territories) {
    const rings = t.rings.map(r => { const a = []; for (let i = 0; i < r.length; i += 2) a.push([r[i], r[i + 1]]); return a; });
    const tvRings = rings.map(r => r.map(([x, y]) => { const p = tvp(C, x, y); return [p.x, p.y]; }));
    const terr = {
      key: t.key, name: t.name, cont: C, frac: t.areaFrac, cx: t.cx, cy: t.cy, home: !!t.home,
      owner: t.home ? C : null, rings, path: pathOf(rings), tvPath: pathOf(tvRings), flash: 0, tvc: tvp(C, t.cx, t.cy),
    };
    terr.cities = t.cities.map(c => ({ ...c, terr, alive: true, tv: tvp(C, c.x, c.y), dieT: -9 }));
    terr.silos = t.silos.map(s => ({ ...s, terr, cool: 0, tv: tvp(C, s.x, s.y), blink: 0 }));
    // radar point cloud: sample the land on a jittered grid, then project into the other player's radar
    let bx0 = 1e9, bx1 = -1e9, by0 = 1e9, by1 = -1e9;
    for (const r of rings) for (const [x, y] of r) { bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); by0 = Math.min(by0, y); by1 = Math.max(by1, y); }
    const dots = [], step = 5.2;
    for (let y = by0; y <= by1; y += step) for (let x = bx0; x <= bx1; x += step) {
      const jx = x + (Math.random() - 0.5) * step * 0.8, jy = y + (Math.random() - 0.5) * step * 0.8;
      if (rings.some(r => pip(jx, jy, r))) { const p = tvp(C, jx, jy); dots.push(p.x, p.y, Math.random() * 6.3); }
    }
    terr.tvDots = dots;
    terrs.push(terr);
  }
}
const mkPlayer = () => ({ ripples: [], supply: SUPPLY_START, charges: 1, prog: 0, shieldT: 0, holding: false, active: false, cpuHoldUntil: 0, said: 0 });
function newGame(cpu) {
  vsCPU = cpu; solo = cpu; tut = null; resize(); makeWorld(); cpuState.start = 0; players = { W: mkPlayer(), E: mkPlayer() };
  missiles = []; intercepts = []; fx = []; winner = null;
  mode = 'play'; readyT = 2.2; staticDirty = true; cpuState.fireT = 2;
  touches.clear();
}
const owned = S => terrs.filter(t => t.owner === S);
const income = S => owned(S).reduce((q, t) => q + (t.home ? 1.2 : 0.4 + 2 * t.frac), 0);
const readySilos = S => terrs.filter(t => t.owner === S).flatMap(t => t.silos).filter(s => s.cool <= 0);
const allSilos = S => terrs.filter(t => t.owner === S).flatMap(t => t.silos);
const homeOf = S => terrs.find(t => t.home && t.cont === S);

// ---------- audio
let AC = null, master, noiseBuf; const humNodes = {};
function audioInit() {
  if (AC) { if (AC.state === 'suspended') AC.resume(); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    master = AC.createGain(); master.gain.value = 0.5; master.connect(AC.destination);
    noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    for (const s of ['W', 'E']) {
      const o = AC.createOscillator(), f = AC.createBiquadFilter(), g = AC.createGain();
      o.type = 'sawtooth'; o.frequency.value = s === 'W' ? 55 : 62; f.type = 'lowpass'; f.frequency.value = 300; g.gain.value = 0;
      o.connect(f); f.connect(g); g.connect(master); o.start(); humNodes[s] = g;
    }
  } catch (e) { AC = null; }
}
function noise(dur, f0, f1, type, vol) {
  if (!AC) return;
  const t = AC.currentTime, src = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  src.buffer = noiseBuf; f.type = type; f.Q.value = 1.2;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f); f.connect(g); g.connect(master); src.start(t); src.stop(t + dur);
}
function tone(f0, f1, dur, type, vol) {
  if (!AC) return;
  const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur);
}
const sfx = {
  launch: () => noise(0.55, 2200, 260, 'bandpass', 0.4),
  boom: () => { noise(1.2, 1000, 50, 'lowpass', 0.8); tone(95, 28, 0.7, 'sine', 0.7); },
  pop: () => { noise(0.4, 3000, 400, 'bandpass', 0.35); tone(1200, 300, 0.2, 'triangle', 0.15); },
  shieldOn: () => { tone(220, 880, 0.25, 'sawtooth', 0.12); noise(0.3, 6000, 1500, 'highpass', 0.15); },
  warn: () => tone(880, 880, 0.07, 'square', 0.07),
  icpt: () => tone(500, 2600, 0.2, 'sawtooth', 0.12),
  deny: () => tone(160, 120, 0.12, 'square', 0.1),
  capture: () => { tone(440, 440, 0.12, 'square', 0.12); setTimeout(() => tone(660, 660, 0.12, 'square', 0.12), 120); setTimeout(() => tone(880, 880, 0.2, 'square', 0.12), 240); },
  ui: () => tone(660, 990, 0.08, 'triangle', 0.15),
};

// ---------- actions
function popup(x, y, str, col, orient) { fx.push({ k: 'text', O: orient || halfOf(y), x, y, str, col: col || [255, 255, 255], t: 0, dur: 1.2 }); }
function headOf(m) { const u = clamp(m.t / m.T, 0, 1); return { u, p: bez(m.p0, m.c, m.p2, u) }; }
// The stretch of a flight where the defender can intercept: inside the window and over the defender's half.
function cubeOf(m) {
  const D = m.city.terr.owner; if (!D || D === m.S) return null;
  let uA = null, uB = null;
  for (let i = 0; i <= 24; i++) { const u = WIN0 + (WIN1 - WIN0) * i / 24, p = bez(m.p0, m.c, m.p2, u); if (halfOf(p[1]) === D) { if (uA === null) uA = u; uB = u; } }
  if (uA === null || uB - uA < 0.03) return null;
  const pA = bez(m.p0, m.c, m.p2, uA), pB = bez(m.p0, m.c, m.p2, uB), pm = bez(m.p0, m.c, m.p2, (uA + uB) / 2);
  return { x: pm[0], y: pm[1], s: clamp(Math.hypot(pB[0] - pA[0], pB[1] - pA[1]) * 0.6, 18, 48), uA, uB, D };
}
// Solo view: where a missile flying over West's half shows up on East's target view (null if it is in East's half).
function proxyPos(m) {
  const h = headOf(m); if (halfOf(h.p[1]) !== 'W') return null;
  const lerp = (a, b, k) => [a.x + (b[0] - a.x) * k, a.y + (b[1] - a.y) * k];
  if (m.uX === null) return { p: lerp(m.silo.tv, [m.city.tv.x, m.city.tv.y], h.u), from: m.silo.tv };
  const X = bez(m.p0, m.c, m.p2, m.uX), xp = { x: X[0], y: X[1] };
  if (m.S === 'W') return { p: lerp(m.silo.tv, X, h.u / m.uX), from: m.silo.tv };
  return { p: lerp(xp, [m.city.tv.x, m.city.tv.y], (h.u - m.uX) / (1 - m.uX)), from: xp };
}

function fireAt(S, city) {
  const P = players[S];
  if (P.supply < COST_FIRE) return 'supply';
  const ready = readySilos(S);
  if (!ready.length) return 'reload';
  let silo = ready[0], bd = 1e9;
  for (const s of ready) { const d = Math.hypot(s.x - city.x, s.y - city.y); if (d < bd) { bd = d; silo = s; } }
  P.supply -= COST_FIRE; silo.cool = RELOAD; silo.blink = 0.8;
  const p0 = [silo.x, silo.y], p2 = [city.x, city.y];
  const dx = p2[0] - p0[0], dy = p2[1] - p0[1], len = Math.hypot(dx, dy) || 1;
  const bend = (Math.random() < 0.5 ? -1 : 1) * len * rand(0.1, 0.22);
  const c = [(p0[0] + p2[0]) / 2 - dy / len * bend, (p0[1] + p2[1]) / 2 + dx / len * bend];
  let uX = null;
  for (let i = 1; i <= 80; i++) { const q = bez(p0, c, p2, i / 80); if (halfOf(q[1]) !== halfOf(p0[1])) { uX = i / 80; break; } }
  if (tut && S === 'E') { if (!city.terr.owner) tut.firedNeutral = true; if (city.terr.cont === 'W') tut.firedRadar = true; }
  missiles.push({ S, city, silo, p0, c, p2, uX, seed: Math.random() * 6, cube: null, T: clamp(len / 240, 1.1, 3.8), t: 0, dead: false, doomed: false, warned: {} });
  sfx.launch();
  return 'ok';
}
function shieldUp(S) { return players[S].active; }
// An enemy missile heading for S's land that a tap at (x,y) should intercept: near its head, or on its intercept cube.
function findIntercept(S, x, y) {
  let best = null, bd = 1e9;
  for (const m of missiles) {
    if (m.S === S || m.dead || m.doomed || m.city.terr.owner !== S) continue;
    const h = headOf(m);
    let d = halfOf(h.p[1]) === S ? Math.hypot(h.p[0] - x, h.p[1] - y) : 1e9;
    if (d > 60) d = 1e9;
    if (m.cube && h.u <= m.cube.uB) { const dc = Math.hypot(m.cube.x - x, m.cube.y - y); if (dc < m.cube.s * 0.8 + 20) d = Math.min(d, dc); }
    if (d < bd) { bd = d; best = m; }
  }
  return best;
}
function findTarget(S, x, y) {
  let tgt = null, bd = 60;
  for (const t of terrs) if (t.owner !== S) for (const c of t.cities) if (c.alive) {
    const p = disp(S, c), d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; tgt = c; }
  }
  return tgt;
}
function tap(S, x, y) {
  const best = findIntercept(S, x, y);
  if (best) { doIntercept(S, best); return; }
  const tgt = findTarget(S, x, y);
  if (!tgt) return;
  if (shieldUp(S)) { popup(x, y, 'SHIELD UP - CANNOT FIRE', [255, 200, 80], S); sfx.deny(); return; }
  const r = fireAt(S, tgt);
  if (r === 'ok') { const p = disp(S, tgt); fx.push({ k: 'lock', O: S, x: p.x, y: p.y, col: COL[S], t: 0, dur: 0.45 }); }
  if (r === 'supply') { popup(x, y, 'NOT ENOUGH SUPPLY', [255, 200, 80], S); sfx.deny(); }
  else if (r === 'reload') { popup(x, y, 'RELOADING', [255, 200, 80], S); sfx.deny(); }
}
function doIntercept(S, m) {
  const h = headOf(m), P = players[S];
  if (P.supply < COST_ICPT) { popup(h.p[0], h.p[1], 'NOT ENOUGH SUPPLY', [255, 200, 80], S); sfx.deny(); return; }
  const ready = readySilos(S);
  if (!ready.length) { popup(h.p[0], h.p[1], 'NO MISSILES READY', [255, 200, 80], S); sfx.deny(); return; }
  let silo = ready[0], bd = 1e9;
  for (const s of ready) { const d = Math.hypot(s.x - h.p[0], s.y - h.p[1]); if (d < bd) { bd = d; silo = s; } }
  P.supply -= COST_ICPT; silo.cool = RELOAD;
  const cb = m.cube;
  const hit = !!cb && h.u >= cb.uA && h.u <= cb.uB;
  if (hit) m.doomed = true;
  intercepts.push({ S, x0: silo.x, y0: silo.y, m, t: 0, hit, early: !cb || h.u < cb.uA });
  sfx.icpt();
}
function activateShield(S) {
  const P = players[S];
  if (P.shieldT > 0) return true;
  if (P.charges < 1) return false;
  P.charges -= 1; P.shieldT = SHIELD_T; sfx.shieldOn();
  return true;
}

// ---------- input
const touches = new Map();
function toTitle() { mode = 'title'; solo = false; tut = null; resize(); }
function toLogical(e) { const r = cv.getBoundingClientRect(); return [((e.clientX - r.left) - ox) / scale, ((e.clientY - r.top) - oy) / scale]; }
const BTN = { two: { x: 230, y: 912, w: 360, h: 56, label: 'TWO PLAYERS' }, cpu: { x: 230, y: 982, w: 360, h: 56, label: 'VS COMPUTER' }, tut: { x: 230, y: 1052, w: 360, h: 56, label: 'TUTORIAL' } };
const SPEEDBTN = { x: LW - 78, y: BAND.y1 + 6, w: 68, h: 30 };
const inBtn = (b, x, y) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;

cv.addEventListener('pointerdown', e => {
  e.preventDefault(); audioInit();
  const [x, y] = toLogical(e);
  if (inBtn(SPEEDBTN, x, y)) { speedI = (speedI + 1) % SPEEDS.length; sfx.ui(); return; }
  if (mode === 'title') {
    if (inBtn(BTN.two, x, y)) { sfx.ui(); newGame(false); }
    else if (inBtn(BTN.cpu, x, y)) { sfx.ui(); newGame(true); }
    else if (inBtn(BTN.tut, x, y)) { sfx.ui(); startTutorial(); }
    return;
  }
  if (mode === 'play' && tut && TUT[tut.i].k === 'info') { sfx.ui(); tutNext(); return; }
  if (mode === 'ending') return;
  if (mode === 'over') { if (now - overAt > 1.5) toTitle(); return; }
  if (y > BAND.y0 && y < BAND.y1) {
    if (Math.abs(x - CX) < 44) { if (rnow - lastBandTap < 0.45) toTitle(); lastBandTap = rnow; }
    return;
  }
  const S = halfOf(y);
  if ((vsCPU && S === 'W') || readyT > 0) return;
  touches.set(e.pointerId, { S, x, y, t0: rnow, moved: false, held: false, shielding: false, icpt: findIntercept(S, x, y), aim: findTarget(S, x, y) });
  try { cv.setPointerCapture(e.pointerId); } catch (_) {}
}, { passive: false });
cv.addEventListener('pointermove', e => {
  const tc = touches.get(e.pointerId); if (!tc) return;
  const [x, y] = toLogical(e); if (Math.hypot(x - tc.x, y - tc.y) > 30) tc.moved = true;
});
function endTouch(e) {
  const tc = touches.get(e.pointerId); if (!tc) return;
  touches.delete(e.pointerId);
  if (mode === 'play' && !tc.held && !tc.moved && e.type === 'pointerup') tap(tc.S, tc.x, tc.y);
}
cv.addEventListener('pointerup', endTouch);
cv.addEventListener('pointercancel', endTouch);
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });

// ---------- computer opponent (plays West)
const cpuState = { fireT: 2, start: 0 };
function cpuPickTarget() {
  const inFlight = new Set(missiles.filter(m => m.S === 'W' && !m.dead).map(m => m.city));
  const live = t => t.cities.filter(c => c.alive && !inFlight.has(c));
  const near = terrs.filter(t => t.owner === null && t.cont === 'W' && live(t).length);
  let pool;
  const early = cpuState.start < 45;
  if (near.length && (early || Math.random() < 0.8)) pool = near;
  else if (early) pool = terrs.filter(t => t.owner === null && live(t).length);
  else {
    const eh = homeOf('E');
    if (eh.owner === 'E' && live(eh).length && Math.random() < 0.25) pool = [eh];
    else pool = terrs.filter(t => t.owner !== 'W' && live(t).length);
  }
  if (!pool.length) return null;
  pool.sort((a, b) => live(a).length - live(b).length);
  const t = Math.random() < 0.7 ? pool[0] : pick(pool);
  return pick(live(t));
}
function cpuUpdate(dt) {
  const P = players.W;
  cpuState.start += dt;
  const agg = clamp(0.35 + cpuState.start / 150, 0.35, 1); // aggression ramps up over about two minutes
  let threats = 0, homeThreat = false;
  for (const m of missiles) {
    if (m.S !== 'W' && !m.dead && !m.doomed && m.city.terr.owner === 'W') {
      const h = headOf(m); if (halfOf(h.p[1]) !== 'W') continue;
      threats++; if (m.city.terr.home) homeThreat = true;
      if (!m.cpu && m.cube) m.cpu = { at: rand(m.cube.uA - 0.06, m.cube.uB + 0.1), done: false };
      if (m.cpu && !m.cpu.done && h.u >= m.cpu.at) { m.cpu.done = true; if (Math.random() < 0.25 + 0.25 * agg) doIntercept('W', m); }
    }
  }
  if (!P.active && (threats >= 3 || (homeThreat && threats >= 2)) && Math.random() < dt * 3 * agg) {
    if (activateShield('W')) P.cpuHoldUntil = now + rand(1.2, 2);
  }
  cpuState.fireT -= dt;
  if (cpuState.fireT <= 0) {
    cpuState.fireT = rand(1.5, 3) / agg;
    if (!P.active && P.supply >= COST_FIRE) { const c = cpuPickTarget(); if (c) fireAt('W', c); }
  }
}

// ---------- update
function update(dt) {
  now += dt;
  for (const f of fx) f.t += dt;
  fx = fx.filter(f => f.t < f.dur);
  if (mode === 'ending') { endT += dt; if (endT >= END_T) { mode = 'over'; overAt = now; } setHum(); return; }
  if (mode !== 'play') { setHum(); return; }
  if (readyT > 0) { readyT -= dt; return; }
  if (tut) tutUpdate(dt); else if (vsCPU) cpuUpdate(dt);

  for (const tc of touches.values()) {
    if (!tc.held && !tc.moved && rnow - tc.t0 >= HOLD_T) {
      tc.held = true;
      if (activateShield(tc.S)) tc.shielding = true;
      else if (now - players[tc.S].said > 1) { players[tc.S].said = now; popup(tc.x, tc.y, 'NO SHIELD CHARGES', [255, 200, 80], tc.S); sfx.deny(); }
    }
  }
  for (const S of ['W', 'E']) {
    const P = players[S];
    P.holding = [...touches.values()].some(tc => tc.S === S && tc.shielding) || P.cpuHoldUntil > now;
    if (!P.holding) P.shieldT = 0;
    P.active = P.holding && P.shieldT > 0;
    if (P.active) P.shieldT = Math.max(0, P.shieldT - dt);
    const cap = owned(S).length;
    if (P.charges < cap) { P.prog += dt / CHARGE_T; if (P.prog >= 1) { P.prog = 0; P.charges++; } } else { P.charges = cap; P.prog = 0; }
    P.supply = Math.min(SUPPLY_MAX, P.supply + income(S) * dt);
  }
  for (const t of terrs) { t.flash = Math.max(0, t.flash - dt); for (const s of t.silos) { s.cool = Math.max(0, s.cool - dt); s.blink = Math.max(0, s.blink - dt); } }

  for (const m of missiles) {
    if (m.dead) continue;
    m.t += dt;
    m.cube = m.doomed ? null : cubeOf(m);
    const h = headOf(m), H = halfOf(h.p[1]);
    if (H !== m.S && players[H].active) {
      const pp = solo && H === 'W' ? proxyPos(m) : null;
      m.dead = true; if (tut && H === 'E') tut.kills++;
      players[H].ripples.push({ x: h.p[0], y: h.p[1], t: now });
      if (pp) fx.push({ k: 'boom', x: pp.p[0], y: pp.p[1], r: 12, col: COL[H], t: 0, dur: 0.5 });
      else fx.push({ k: 'boom', x: h.p[0], y: h.p[1], r: 22, col: COL[H], t: 0, dur: 0.5 });
      sfx.pop(); continue;
    }
    if (H !== m.S && !m.warned[H] && m.city.terr.owner === H) { m.warned[H] = true; if (!(vsCPU && H === 'W')) sfx.warn(); }
    if (h.u >= 1) impact(m);
  }
  for (const ic of intercepts) {
    ic.t += dt;
    if (ic.t >= ICPT_T && !ic.done) {
      ic.done = true;
      const h = headOf(ic.m);
      if (ic.hit && !ic.m.dead) {
        const pp = solo && ic.S === 'W' ? proxyPos(ic.m) : null;
        if (tut && ic.S === 'E') tut.icpt++;
        if (pp) fx.push({ k: 'boom', x: pp.p[0], y: pp.p[1], r: 12, col: GREEN, t: 0, dur: 0.6 });
        ic.m.dead = true;
        fx.push({ k: 'boom', x: h.p[0], y: h.p[1], r: 26, col: GREEN, t: 0, dur: 0.6 });
        popup(h.p[0], h.p[1] - 22, 'INTERCEPT', GREEN, ic.S); sfx.pop();
      } else if (!ic.hit) {
        fx.push({ k: 'boom', x: h.p[0], y: h.p[1], r: 10, col: [160, 160, 160], t: 0, dur: 0.35 });
        popup(h.p[0], h.p[1] - 22, ic.early ? 'TOO EARLY' : 'TOO LATE', [255, 200, 80], ic.S);
      }
    }
  }
  missiles = missiles.filter(m => !m.dead);
  intercepts = intercepts.filter(ic => ic.t < ICPT_T + 0.05);
  setHum();
}
function impact(m) {
  m.dead = true;
  const c = m.city, t = c.terr;
  sfx.boom();
  fx.push({ k: 'boom', x: c.x, y: c.y, r: 40, col: [255, 190, 90], t: 0, dur: 1.1, big: true });
  fx.push({ k: 'boom', x: c.tv.x, y: c.tv.y, r: 14, col: [255, 190, 90], t: 0, dur: 0.9 });
  if (t.owner) fx.push({ k: 'flash', S: t.cont, t: 0, dur: 0.25 });
  if (tut && m.S === 'W') { tut.fail = true; return; } // drill missiles do no damage
  if (!c.alive) return;
  c.alive = false; c.dieT = now;
  if (t.cities.some(q => q.alive)) return;
  // capture (homes too); a player is out only when they hold no territory at all
  const prev = t.owner;
  t.owner = m.S; t.flash = 1.2;
  for (const q of t.cities) q.alive = true;
  for (const s of t.silos) s.cool = RELOAD;
  staticDirty = true; sfx.capture();
  if (solo && t.cont === 'W') popup(t.tvc.x, t.tvc.y - 14, `${t.name.toUpperCase()} TAKEN BY ${m.S === 'W' ? 'COMPUTER' : 'YOU'}`, COL[m.S], 'E');
  else popup(t.cx, t.cy, `${t.name.toUpperCase()} TAKEN BY ${NAME[m.S]}`, COL[m.S], t.cont);
  if (prev && prev !== m.S && owned(prev).length === 0) startEnding(m.S);
}
function setHum() {
  if (!AC) return;
  for (const S of ['W', 'E']) humNodes[S].gain.setTargetAtTime(mode === 'play' && players && players[S].active ? 0.09 : 0, AC.currentTime, 0.05);
}

// ---------- drawing
function sideText(O, x, y, str, size, col, align) {
  ctx.save(); ctx.translate(x, y); if (O === 'W') ctx.rotate(Math.PI);
  ctx.font = `${size}px ${FONT}`; ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = col; ctx.fillText(str, 0, 0); ctx.restore();
}
const colOf = t => COL[t.owner || 'N'];

function buildStatic() {
  staticC.width = Math.round(LW * scale * dpr); staticC.height = Math.round(LH * scale * dpr);
  const g = staticC.getContext('2d');
  g.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
  g.fillStyle = '#020507'; g.fillRect(0, 0, LW, LH);
  g.strokeStyle = 'rgba(40,120,90,0.10)'; g.lineWidth = 1;
  for (let x = 10; x < LW; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, LH); g.stroke(); }
  for (let y = 6; y < LH; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(LW, y); g.stroke(); }
  for (const V of ['W', 'E']) {
    const tv = TV[V];
    g.strokeStyle = 'rgba(80,200,150,0.2)'; g.lineWidth = 1;
    for (let i = 0; i <= 6; i++) {
      const d = i / 6, z = 1 + d * 0.95, t = (1 - 1 / z) / (1 - 1 / 1.95), s = 1 / z, y = tv.near + (tv.far - tv.near) * t;
      g.beginPath(); g.moveTo(CX - 392 * s, y); g.lineTo(CX + 392 * s, y); g.stroke();
    }
    for (let i = -6; i <= 6; i++) { g.beginPath(); g.moveTo(CX + i * 392 / 6, tv.near); g.lineTo(CX + i * 392 / 6 / 1.95, tv.far); g.stroke(); }
    g.save(); g.translate(CX - 200, (tv.near + tv.far) / 2 - (V === 'W' ? -1 : 1) * 55); if (V === 'W') g.rotate(Math.PI);
    g.font = `10px ${FONT}`; g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(120,255,190,0.45)';
    g.fillText(V === 'W' ? 'RADAR - EUROPE / AFRICA' : 'RADAR - AMERICAS', 0, 0); g.restore();
  }
  // Pass 1: heavy territory borders. Each territory strokes a thick line, then an opaque fill covers the inner half,
  // which hides its internal country borders and leaves only the territory's outline.
  terrs.forEach((t, i) => {
    const col = colOf(t), neutral = !t.owner;
    const tint = neutral ? (i % 2 ? 0.07 : 0.035) : (i % 2 ? 0.17 : 0.1);
    g.shadowColor = rgba(col, 0.9); g.shadowBlur = neutral ? 0 : 9;
    g.lineJoin = 'round';
    g.strokeStyle = rgba(col, neutral ? 0.75 : 1); g.lineWidth = t.home ? 6 : 5; g.stroke(t.path);
    g.shadowBlur = 0;
    g.fillStyle = '#020507'; g.fill(t.path);
    g.fillStyle = rgba(col, tint); g.fill(t.path);
    g.strokeStyle = rgba(col, neutral ? 0.35 : 0.6); g.lineWidth = 3; g.stroke(t.tvPath);
    g.fillStyle = '#020507'; g.fill(t.tvPath);
  });
  // Pass 2: thin country borders and labels
  terrs.forEach(t => {
    const col = colOf(t), neutral = !t.owner;
    g.strokeStyle = rgba(col, neutral ? 0.3 : 0.4); g.lineWidth = 0.6; g.stroke(t.path);
    g.save(); g.translate(t.cx, t.cy + (t.cont === 'W' ? -16 : 16)); if (t.cont === 'W') g.rotate(Math.PI);
    g.font = `${t.home ? 11 : 10}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = rgba(col, neutral ? 0.5 : 0.75);
    g.fillText(t.name.toUpperCase() + (t.home ? ' ★ HOME' : ''), 0, 0); g.restore();
    for (const c of t.cities) if (c.n) {
      g.save(); g.translate(c.x, c.y); if (t.cont === 'W') g.rotate(Math.PI);
      g.font = `9px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.fillStyle = 'rgba(190,220,230,0.36)'; g.fillText(c.n, 6, 0); g.restore();
    }
  });
  g.fillStyle = '#04100c'; g.fillRect(0, BAND.y0, LW, BAND.y1 - BAND.y0);
  g.strokeStyle = 'rgba(120,255,190,0.5)'; g.lineWidth = 1;
  g.beginPath(); g.moveTo(0, BAND.y0); g.lineTo(LW, BAND.y0); g.moveTo(0, BAND.y1); g.lineTo(LW, BAND.y1); g.stroke();
  g.strokeStyle = 'rgba(120,255,190,0.18)'; g.beginPath(); g.moveTo(0, MID); g.lineTo(LW, MID); g.stroke();
  staticDirty = false;
}

const tvTrap = (() => { const p = new Path2D(), tv = TV.E; p.moveTo(CX - 392, tv.near); p.lineTo(CX + 392, tv.near); p.lineTo(CX + 392 / 1.95, tv.far); p.lineTo(CX - 392 / 1.95, tv.far); p.closePath(); return p; })();
function drawShields() {
  if (solo && players.W.active) {
    const c = COL.W, f = players.W.shieldT < 0.4 ? (Math.floor(now * 16) % 2 ? 0.4 : 1) : 1;
    ctx.fillStyle = rgba(c, 0.12 * f); ctx.fill(tvTrap);
    ctx.strokeStyle = rgba(c, 0.8 * f); ctx.lineWidth = 2; ctx.stroke(tvTrap);
  }
  for (const S of ['W', 'E']) {
    const P = players[S]; if (!P.active) continue;
    const c = COL[S], y0 = S === 'W' ? 0 : BAND.y1, y1 = S === 'W' ? BAND.y0 : LH;
    const fade = P.shieldT < 0.4 ? (Math.floor(now * 16) % 2 ? 0.4 : 1) : 1;
    ctx.fillStyle = rgba(c, 0.035 * fade); ctx.fillRect(0, y0, LW, y1 - y0);
    drawShieldDots(S, fade);
    const edge = S === 'W' ? BAND.y0 - 2 : BAND.y1 + 2;
    ctx.strokeStyle = rgba(c, 0.25 * fade); ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(0, edge); ctx.lineTo(LW, edge); ctx.stroke();
    ctx.strokeStyle = rgba(c, 0.95 * fade); ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(0, edge); ctx.lineTo(LW, edge); ctx.stroke();
  }
}
// Shield: a lattice of white points that flicker, with ripples spreading from each destroyed missile.
const shieldPts = {};
for (const S of ['W', 'E']) {
  const y0 = S === 'W' ? 0 : BAND.y1, y1 = S === 'W' ? BAND.y0 : LH, a = [];
  for (let y = y0 + 8; y < y1 - 4; y += 17) for (let x = 6; x < LW; x += 17) a.push([x + (Math.random() - 0.5) * 7, y + (Math.random() - 0.5) * 7, Math.random() * 6.3]);
  shieldPts[S] = a;
}
const RIP_V = 380, RIP_W = 46, RIP_T = 1.3;
function drawShieldDots(S, fade) {
  const P = players[S];
  P.ripples = P.ripples.filter(r => now - r.t < RIP_T);
  const scan = (now * 260) % (LH / 2 + 200) - 100, base = S === 'W' ? BAND.y0 : BAND.y1;
  for (const [bx, by, ph] of shieldPts[S]) {
    let x = bx, y = by, boost = 0;
    for (const r of P.ripples) {
      const age = now - r.t, dx = bx - r.x, dy = by - r.y, d = Math.hypot(dx, dy) || 1, k = Math.abs(d - age * RIP_V);
      if (k < RIP_W) { const w = (1 - k / RIP_W) * (1 - age / RIP_T); x += dx / d * 9 * w; y += dy / d * 9 * w; boost += w; }
      if (d < 30 && age < 0.25) boost += 1 - age / 0.25;
    }
    const fl = 0.5 + 0.5 * Math.sin(now * 9 + ph * 3);
    if (fl < 0.12 && boost < 0.1) continue; // dropout
    const dist = Math.abs(Math.abs(by - base) - scan);
    const a = Math.min(1, (0.18 + 0.32 * fl + (dist < 14 ? 0.35 : 0) + boost) * fade);
    const sz = 1.6 + boost * 2.2;
    ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.fillRect(x - sz / 2, y - sz / 2, sz, sz);
  }
}
function drawRadar() {
  for (const V of ['W', 'E']) {
    if (solo && V === 'W') continue;
    const tv = TV[V], cyc = (now * 0.45) % 1.15, scanY = tv.near + (tv.far - tv.near) * cyc;
    for (const t of terrs) {
      if (t.cont === V) continue;
      const c = colOf(t), d = t.tvDots, neutral = !t.owner;
      ctx.fillStyle = rgba(c, neutral ? 0.45 : 0.75);
      for (let i = 0; i < d.length; i += 3) {
        if (Math.sin(now * 4 + d[i + 2] * 7) < -0.55) continue; // dropout
        ctx.fillRect(d[i] - 0.5, d[i + 1] - 0.5, 1, 1);
      }
      ctx.fillStyle = rgba([235, 255, 245], 0.85);
      for (let i = 0; i < d.length; i += 3) if (Math.abs(d[i + 1] - scanY) < 4) ctx.fillRect(d[i] - 0.7, d[i + 1] - 0.7, 1.4, 1.4);
    }
    if (cyc <= 1) {
      const z = 1 / (1 + 0.95 * (1 - Math.sqrt(Math.max(0, 1 - cyc)) )); // approximate width at this depth
      ctx.strokeStyle = 'rgba(120,255,190,0.25)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(CX - 392 * z, scanY); ctx.lineTo(CX + 392 * z, scanY); ctx.stroke();
    }
  }
}
const hatch = (() => {
  const h = document.createElement('canvas'); h.width = h.height = 8;
  const x = h.getContext('2d'); x.strokeStyle = 'rgba(255,170,60,1)'; x.lineWidth = 1.6;
  x.beginPath(); x.moveTo(-2, 10); x.lineTo(10, -2); x.moveTo(-2, 2); x.lineTo(2, -2); x.moveTo(6, 10); x.lineTo(10, 6); x.stroke();
  return ctx.createPattern(h, 'repeat');
})();
function drawDamage() {
  const pulse = 0.5 + 0.5 * Math.sin(now * 6);
  for (const t of terrs) {
    const alive = t.cities.filter(c => c.alive), n = t.cities.length;
    if (alive.length === n || !alive.length) continue;
    const frac = 1 - alive.length / n, V = other(t.cont);
    ctx.save(); ctx.globalAlpha = 0.12 + 0.3 * frac; ctx.fillStyle = hatch;
    ctx.fill(t.path); if (!(solo && V === 'W')) ctx.fill(t.tvPath);
    ctx.restore();
    const label = alive.length === 1 ? 'LAST TARGET' : `${alive.length} OF ${n} LEFT`, A = [255, 200, 90];
    sideText(t.cont, t.cx, t.cy + (t.cont === 'W' ? 16 : -16), label, 11, rgba(A, 0.95));
    if (!(solo && V === 'W')) sideText(V, t.tvc.x, t.tvc.y + (V === 'W' ? 1 : -1) * 12, label, 10, rgba(A, 0.95));
    if (alive.length === 1) {
      const c = alive[0];
      ctx.strokeStyle = rgba(A, 0.5 + 0.5 * pulse); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(c.x, c.y, 11 + 5 * pulse, 0, 7); ctx.stroke();
      if (!(solo && V === 'W')) { ctx.beginPath(); ctx.arc(c.tv.x, c.tv.y, 8 + 4 * pulse, 0, 7); ctx.stroke(); }
    }
  }
}
function drawMapObjects() {
  drawDamage();
  for (const t of terrs) {
    const c = colOf(t), neutral = !t.owner;
    if (t.flash > 0) { ctx.fillStyle = rgba(c, 0.35 * t.flash); ctx.fill(t.path); ctx.fill(t.tvPath); }
    for (const city of t.cities) {
      if (city.alive) {
        const fresh = now - city.dieT < 0.6 ? 0 : 1;
        ctx.fillStyle = rgba(c, neutral ? 0.85 : 1); ctx.fillRect(city.x - 3, city.y - 3, 6, 6);
        ctx.strokeStyle = rgba(c, neutral ? 0.25 : 0.4 * fresh); ctx.lineWidth = 1; ctx.strokeRect(city.x - 6, city.y - 6, 12, 12);
        const s = Math.max(0.8, city.tv.s), w = 5.6 * s, hh = 4.6 * s;
        ctx.fillStyle = 'rgba(2,6,8,0.95)'; ctx.fillRect(city.tv.x - w / 2 - 2, city.tv.y - hh / 2 - 2, w + 4, hh + 4);
        ctx.fillStyle = rgba(c, 1); ctx.fillRect(city.tv.x - w / 2, city.tv.y - hh / 2, w, hh);
      } else {
        const ember = Math.max(0, 1 - (now - city.dieT) / 4);
        ctx.strokeStyle = `rgba(255,${120 + 80 * ember},60,${0.35 + 0.5 * ember})`; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(city.x - 5, city.y - 5); ctx.lineTo(city.x + 5, city.y + 5); ctx.moveTo(city.x + 5, city.y - 5); ctx.lineTo(city.x - 5, city.y + 5); ctx.stroke();
        ctx.strokeStyle = 'rgba(200,120,90,0.55)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(city.tv.x - 3, city.tv.y - 2); ctx.lineTo(city.tv.x + 3, city.tv.y + 2); ctx.moveTo(city.tv.x + 3, city.tv.y - 2); ctx.lineTo(city.tv.x - 3, city.tv.y + 2); ctx.stroke();
      }
    }
    for (const s of t.silos) {
      const ready = !neutral && s.cool <= 0, dir = t.cont === 'W' ? 1 : -1;
      ctx.beginPath(); ctx.moveTo(s.x, s.y + 7 * dir); ctx.lineTo(s.x - 6, s.y - 4 * dir); ctx.lineTo(s.x + 6, s.y - 4 * dir); ctx.closePath();
      ctx.fillStyle = rgba(c, neutral ? 0 : ready ? 1 : 0.18); ctx.fill();
      ctx.strokeStyle = rgba(c, neutral ? 0.45 : ready ? 1 : 0.6); ctx.lineWidth = 1; ctx.stroke();
      if (!neutral && s.cool > 0) {
        ctx.beginPath(); ctx.arc(s.x, s.y, 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - s.cool / RELOAD));
        ctx.strokeStyle = rgba(c, 0.7); ctx.lineWidth = 1.5; ctx.stroke();
      }
      const sc = Math.max(0.9, s.tv.s) * 1.25, blink = s.blink > 0 && Math.floor(now * 10) % 2 === 0;
      ctx.beginPath(); ctx.moveTo(s.tv.x, s.tv.y - 6.5 * dir * sc); ctx.lineTo(s.tv.x - 6.5 * sc, s.tv.y + 5 * dir * sc); ctx.lineTo(s.tv.x + 6.5 * sc, s.tv.y + 5 * dir * sc); ctx.closePath();
      ctx.fillStyle = 'rgba(2,6,8,0.95)'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(s.tv.x, s.tv.y - 4 * dir * sc); ctx.lineTo(s.tv.x - 4 * sc, s.tv.y + 3 * dir * sc); ctx.lineTo(s.tv.x + 4 * sc, s.tv.y + 3 * dir * sc); ctx.closePath();
      ctx.fillStyle = blink ? '#fff' : rgba(c, neutral ? 0.55 : 1); ctx.fill();
    }
  }
}
function curve(m, u0, u1) {
  ctx.beginPath(); const p = bez(m.p0, m.c, m.p2, u0); ctx.moveTo(p[0], p[1]);
  for (let i = 1; i <= 20; i++) { const q = bez(m.p0, m.c, m.p2, u0 + (u1 - u0) * i / 20); ctx.lineTo(q[0], q[1]); }
  ctx.stroke();
}
function drawMissiles() {
  for (const m of missiles) {
    if (m.dead) continue;
    const h = headOf(m), c = COL[m.S], D = m.city.terr.owner;
    const defended = D && D !== m.S;
    if (defended) {
      // path ahead and the intercept zone, drawn only where it crosses the defender's airspace
      ctx.setLineDash([3, 6]); ctx.strokeStyle = rgba(c, 0.3); ctx.lineWidth = 1; curve(m, h.u, 1); ctx.setLineDash([]);
      const cb = m.cube;
      if (cb && h.u <= cb.uB) {
        const inC = h.u >= cb.uA;
        ctx.strokeStyle = rgba(GREEN, inC ? 0.7 : 0.35); ctx.lineWidth = 2; curve(m, Math.max(cb.uA, h.u), cb.uB);
        drawCube(cb.x, cb.y, cb.s, inC ? 1 : 0.55, inC, m.seed);
      }
      const tc = m.city, p = 0.5 + 0.5 * Math.sin(now * 12);
      ctx.strokeStyle = rgba(c, 0.4 + 0.5 * p); ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(tc.x, tc.y, 10 + 4 * p, 0, 7); ctx.stroke();
    }
    const inWin = defended && m.cube && h.u >= m.cube.uA && h.u <= m.cube.uB;
    const col = inWin ? GREEN : c, size = 2.6;
    let prev = h.p;
    for (let k = 1; k <= 12; k++) {
      const uu = Math.max(0, h.u - k * 0.018), p = bez(m.p0, m.c, m.p2, uu);
      ctx.strokeStyle = rgba(col, 0.7 * (1 - k / 12)); ctx.lineWidth = size * (1 - k / 16);
      ctx.beginPath(); ctx.moveTo(prev[0], prev[1]); ctx.lineTo(p[0], p[1]); ctx.stroke(); prev = p;
    }
    ctx.fillStyle = rgba(col, 0.25); ctx.beginPath(); ctx.arc(h.p[0], h.p[1], size * 2.8, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(h.p[0], h.p[1], size * 0.85, 0, 7); ctx.fill();
  }
  if (solo) for (const m of missiles) {
    if (m.dead) continue;
    const pp = proxyPos(m); if (!pp) continue;
    const c = COL[m.S];
    ctx.strokeStyle = rgba(c, 0.45); ctx.lineWidth = 1; ctx.setLineDash([2, 4]);
    ctx.beginPath(); ctx.moveTo(pp.from.x, pp.from.y); ctx.lineTo(pp.p[0], pp.p[1]); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = rgba(c, 0.3); ctx.beginPath(); ctx.arc(pp.p[0], pp.p[1], 5, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(pp.p[0], pp.p[1], 1.8, 0, 7); ctx.fill();
  }
  for (const ic of intercepts) {
    const h = headOf(ic.m), k = clamp(ic.t / ICPT_T, 0, 1);
    const x = ic.x0 + (h.p[0] - ic.x0) * k, y = ic.y0 + (h.p[1] - ic.y0) * k;
    ctx.strokeStyle = rgba(GREEN, 0.8); ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(ic.x0, ic.y0); ctx.lineTo(x, y); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, 2.2, 0, 7); ctx.fill();
  }
}
// Intercept zone: a rotating cube made of flickering green points.
const cubePts = (() => {
  const a = [], E = [];
  for (let i = 0; i < 8; i++) for (const b of [1, 2, 4]) if (!(i & b)) E.push([i, i | b]);
  const v = i => [i & 4 ? 1 : -1, i & 2 ? 1 : -1, i & 1 ? 1 : -1];
  for (const [i, j] of E) { const A = v(i), B = v(j); for (let k = 0; k <= 9; k++) { const t = k / 9; a.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t, Math.random() * 6.3, 1]); } }
  for (let n = 0; n < 90; n++) { const f = Math.floor(Math.random() * 3), sg = Math.random() < 0.5 ? -1 : 1, p = [Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1]; p[f] = sg; a.push([p[0], p[1], p[2], Math.random() * 6.3, 0]); }
  for (let n = 0; n < 30; n++) a.push([Math.random() * 1.6 - 0.8, Math.random() * 1.6 - 0.8, Math.random() * 1.6 - 0.8, Math.random() * 6.3, 2]);
  return a;
})();
function drawCube(cx, cy, s, a, inside, seed) {
  const ang = now * 0.9 + seed, ax = 0.55, ca = Math.cos(ang), sa = Math.sin(ang), cx2 = Math.cos(ax), sx2 = Math.sin(ax);
  const scan = ((now * 1.3 + seed) % 2.4) - 1.2;
  for (const [x, y, z, ph, kind] of cubePts) {
    if (kind === 2 && !inside) continue;
    const X = x * ca + z * sa; let Z = -x * sa + z * ca; const Y = y * cx2 - Z * sx2; Z = y * sx2 + Z * cx2;
    const f = 4 / (4 + Z), px = cx + X * s * 0.5 * f, py = cy + Y * s * 0.5 * f;
    const fl = 0.5 + 0.5 * Math.sin(now * 11 + ph * 5);
    if (fl < 0.15) continue; // dropout
    const band = Math.abs(Y - scan) < 0.18 ? 0.45 : 0;
    const al = Math.min(1, a * (kind === 1 ? 0.75 : 0.4) * (0.5 + 0.5 * fl) + band * a + (inside ? 0.2 : 0));
    const sz = (kind === 1 ? 2 : 1.5) * (inside ? 1.4 : 1) * f;
    ctx.fillStyle = rgba(GREEN, al); ctx.fillRect(px - sz / 2, py - sz / 2, sz, sz);
  }
}
function gunsight(x, y, r, col, a, label, O, rot) {
  ctx.save(); ctx.translate(x, y); ctx.strokeStyle = rgba(col, a); ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, r * 0.3, 0, 7); ctx.stroke();
  ctx.beginPath();
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(dx * r * 0.5, dy * r * 0.5); ctx.lineTo(dx * r * 1.4, dy * r * 1.4); }
  ctx.stroke();
  ctx.lineWidth = 1; ctx.beginPath();
  for (let i = 0; i < 12; i++) { const an = i * Math.PI / 6; ctx.moveTo(Math.cos(an) * r * 0.86, Math.sin(an) * r * 0.86); ctx.lineTo(Math.cos(an) * r, Math.sin(an) * r); }
  ctx.stroke();
  ctx.rotate(rot); ctx.lineWidth = 2;
  const b = r * 1.2, l = r * 0.38;
  for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { ctx.beginPath(); ctx.moveTo(sx * b, sy * (b - l)); ctx.lineTo(sx * b, sy * b); ctx.lineTo(sx * (b - l), sy * b); ctx.stroke(); }
  ctx.restore();
  if (label) sideText(O, x, y + (O === 'W' ? 1 : -1) * (r * 1.4 + 12), label, 11, rgba(col, a));
}
const cityLabel = c => (c.n || c.terr.name).toUpperCase();
function drawReticles() {
  // targets already locked by missiles in flight
  for (const m of missiles) {
    if (m.dead || (solo && m.S === 'W') || !m.city.alive) continue;
    const p = disp(m.S, m.city);
    gunsight(p.x, p.y, 9, COL[m.S], 0.75, null, m.S, now * 2);
  }
  // finger down: preview the lock
  for (const tc of touches.values()) {
    if (tc.held || tc.moved || mode !== 'play') continue;
    if (tc.icpt) continue;
    if (tc.aim) { const p = disp(tc.S, tc.aim); gunsight(p.x, p.y, 20, [255, 230, 120], 1, cityLabel(tc.aim), tc.S, now * 3); }
    else gunsight(tc.x, tc.y, 16, [255, 230, 120], 0.35, null, tc.S, 0);
  }
}
function drawFx() {
  for (const f of fx) {
    const k = f.t / f.dur;
    if (f.k === 'boom') {
      ctx.strokeStyle = rgba(f.col, 1 - k); ctx.lineWidth = f.big ? 3 : 2;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.2 + k), 0, 7); ctx.stroke();
      if (f.big) {
        ctx.fillStyle = rgba([255, 240, 200], Math.max(0, 0.8 - k * 2)); ctx.beginPath(); ctx.arc(f.x, f.y, f.r * 0.5 * (1 - k * 0.5), 0, 7); ctx.fill();
        ctx.strokeStyle = rgba(f.col, (1 - k) * 0.6); ctx.beginPath(); ctx.arc(f.x, f.y, f.r * 0.6 * (0.2 + k), 0, 7); ctx.stroke();
      }
    } else if (f.k === 'lock') {
      gunsight(f.x, f.y, 40 - 28 * k, f.col, 1 - k * 0.5, k < 0.6 ? 'LOCKED' : null, f.O, k * 3);
    } else if (f.k === 'text') {
      sideText(f.O, f.x, f.y + (f.O === 'W' ? 1 : -1) * 18 * k, f.str, 13, rgba(f.col, 1 - k * k));
    } else if (f.k === 'flash') {
      ctx.fillStyle = `rgba(255,170,90,${0.16 * (1 - k)})`;
      if (f.S === 'W') ctx.fillRect(0, 0, LW, BAND.y0); else ctx.fillRect(0, BAND.y1, LW, LH - BAND.y1);
    }
  }
}
function drawHud() {
  for (const S of ['W', 'E']) {
    ctx.save();
    if (S === 'W') { ctx.translate(CX, MID); ctx.rotate(Math.PI); ctx.translate(-CX, -MID); }
    const P = players[S], c = COL[S], y = MID + 12;
    ctx.font = `13px ${FONT}`; ctx.textBaseline = 'middle';
    const T = (str, x, al, a) => { ctx.textAlign = al; ctx.fillStyle = rgba(c, a); ctx.fillText(str, x, y); };
    T(NAME[S], 14, 'left', 1);
    T(`TERR ${owned(S).length}`, 66, 'left', 0.8);
    // supply bar
    T('SUPPLY', 200, 'right', 0.6);
    ctx.strokeStyle = rgba(c, 0.6); ctx.lineWidth = 1; ctx.strokeRect(206, y - 5, 90, 10);
    ctx.fillStyle = rgba(c, 0.85); ctx.fillRect(207, y - 4, 88 * P.supply / SUPPLY_MAX, 8);
    ctx.fillStyle = rgba(c, 0.35); for (let v = COST_FIRE; v < SUPPLY_MAX; v += COST_FIRE) ctx.fillRect(206 + 90 * v / SUPPLY_MAX, y - 5, 1, 10);
    T(String(Math.floor(P.supply)), 302, 'left', 0.95);
    // shield charges
    const cap = owned(S).length;
    T('SHIELD', 386, 'right', 0.6);
    if (P.active) {
      ctx.fillStyle = rgba(c, 1); ctx.fillRect(392, y - 5, 70 * P.shieldT / SHIELD_T, 10);
      ctx.strokeStyle = rgba(c, 0.8); ctx.strokeRect(392, y - 5, 70, 10);
    } else T(`${P.charges}/${cap}`, 392, 'left', P.charges ? 0.95 : 0.4);
    if (!P.active && P.charges < cap) { ctx.fillStyle = rgba(c, 0.5); ctx.fillRect(432, y + 6, 30 * P.prog, 2); }
    const rs = readySilos(S).length, as = allSilos(S).length;
    T(`MSL ${rs}/${as}`, 484, 'left', 0.85);
    const h = homeOf(S), ha = h.cities.filter(q => q.alive).length;
    T(h.owner === S ? `HOME ${ha}/${h.cities.length}` : 'HOME LOST', 806, 'right', h.owner !== S || ha <= 2 ? 1 : 0.85);
    if (solo && S === 'E') { ctx.textAlign = 'left'; ctx.fillStyle = rgba(COL.W, 0.9); ctx.fillText(`CPU TERR ${owned('W').length}`, 590, y); }
    ctx.restore();
  }
}
function drawTitle() {
  ctx.fillStyle = 'rgba(2,5,7,0.74)'; ctx.fillRect(0, 0, LW, LH);
  for (const S of ['W', 'E']) {
    const top = S === 'W', c = COL[S];
    ctx.save();
    if (top) { ctx.translate(CX, MID); ctx.rotate(Math.PI); ctx.translate(-CX, -MID); }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `66px ${FONT}`; ctx.fillStyle = rgba(c, 0.25); ctx.fillText('DETERRENT', CX + 2, 672);
    ctx.fillStyle = rgba(c, 1); ctx.fillText('DETERRENT', CX, 669);
    ctx.font = `13px ${FONT}`; ctx.fillStyle = 'rgba(200,230,240,0.88)';
    const lines = [
      'TAP a target on your half to fire. Each launch costs supply.',
      'Destroy every target in a grey territory to capture it.',
      'Territories earn supply and add silos and shield charges.',
      'HOLD anywhere for a 2-second shield over your whole half.',
      'You cannot fire while your shield is up.',
      'TAP an incoming missile in its GREEN zone to intercept.',
      'You lose only when your colour is gone from the map.',
    ];
    lines.forEach((l, i) => ctx.fillText(l, CX, 728 + i * 21));
    ctx.font = `11px ${FONT}`; ctx.fillStyle = rgba(c, 0.65);
    ctx.fillText(top ? 'WEST - HOME: UNITED STATES' : `EAST - HOME: WESTERN EUROPE   ${VERSION}`, CX, 884);
    if (!top) for (const b of [BTN.two, BTN.cpu, BTN.tut]) {
      ctx.strokeStyle = rgba(c, 0.9); ctx.lineWidth = 1.5; ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = rgba(c, 0.1); ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.font = `22px ${FONT}`; ctx.fillStyle = rgba(c, 1); ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1);
    }
    ctx.restore();
  }
}
function overlayText(strW, strE, size, colW, colE, y) {
  ctx.save(); ctx.translate(CX, MID); ctx.rotate(Math.PI); ctx.translate(-CX, -MID);
  ctx.font = `${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = colW; ctx.fillText(strW, CX, y || 700);
  ctx.restore();
  ctx.font = `${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = colE; ctx.fillText(strE, CX, y || 700);
}
function draw() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.setTransform(scale * dpr, 0, 0, scale * dpr, ox * dpr, oy * dpr);
  if (staticDirty) buildStatic();
  ctx.drawImage(staticC, 0, 0, LW, LH);
  drawShields(); drawRadar(); drawMapObjects(); drawMissiles(); drawReticles(); drawFx();
  if (mode !== 'title') drawHud();
  if (mode === 'title') drawTitle();
  if (mode === 'play' && tut) drawTut();
  drawSpeedBtn();
  if (mode === 'play' && readyT > 0) { const s = readyT > 0.4 ? String(Math.ceil(readyT - 0.4)) : 'LAUNCH'; overlayText(s, s, 54, rgba(COL.W, 1), rgba(COL.E, 1)); }
  if (mode === 'ending' || mode === 'over') {
    const k = mode === 'ending' ? endT / END_T : 1;
    ctx.fillStyle = `rgba(2,5,7,${0.82 * Math.min(1, k * 1.6)})`; ctx.fillRect(0, 0, LW, LH);
    drawSwarm();
  }
  if (mode === 'over') {
    const [tw, te] = endTexts(), a = Math.min(1, (now - overAt) / 0.6);
    overlayText(tw, te, END_SIZE, rgba(COL[winner], 0.85 * a), rgba(COL[winner], 0.85 * a), endY());
    if (now - overAt > 1.5) overlayText('TAP TO CONTINUE', 'TAP TO CONTINUE', 13, 'rgba(200,230,240,0.8)', 'rgba(200,230,240,0.8)', endY() + 60);
  }
}

// ---------- tutorial (vs computer view, computer held back)
const TUT = [
  { k: 'info', hl: null, title: 'WELCOME TO DETERRENT', text: 'You command Europe and Africa. The computer commands the Americas. This drill shows you what each part of the screen is and how to fight. The computer will not attack until it is over.' },
  { k: 'info', hl: 'map', title: 'YOUR MAP', text: 'The lower part of the screen is your continent seen from above. Red is yours, and Western Europe is your home. Grey territories are neutral. Squares are targets. Triangles are silos.' },
  { k: 'info', hl: 'radar', title: 'THE RADAR', text: 'Above your map is the radar: the Americas seen in perspective, as if you were looking west from your own coast across the Atlantic. Blue is the computer. Its home is the United States.' },
  { k: 'info', hl: 'hud', title: 'STATUS STRIP', text: 'SUPPLY pays for launches (3 each) and intercepts (2). SHIELD counts your shield charges. MSL shows silos ready to fire. HOME counts the targets left in your home.' },
  { k: 'act', id: 'fire', hl: 'nafrica', text: 'Tap a grey target in NORTH AFRICA (highlighted). A gunsight locks on and a missile launches.' },
  { k: 'act', id: 'capture', text: 'Destroy every target in a territory to capture it. Keep firing at the same territory until it turns red.' },
  { k: 'info', hl: 'hud', title: 'TERRITORY TAKEN', text: 'Captured territory earns supply, adds its silos to yours and gives you another shield charge. Expand early: the computer will be doing the same.' },
  { k: 'act', id: 'icpt', text: 'INCOMING. A missile is heading for your home. Tap it while it passes through the spinning green cube to intercept it.' },
  { k: 'act', id: 'shield', text: 'SALVO. Three missiles inbound. Press and hold anywhere: a 2-second shield destroys every enemy missile over your half.' },
  { k: 'act', id: 'radar', hl: 'radar', text: 'STRIKE BACK. Targets on the radar can be hit too. Tap a target in the Americas.' },
  { k: 'info', hl: 'radar', title: 'YOU ARE READY', text: 'You cannot fire while your own shield is up. When the radar glows cyan, the computer\'s shield is up, so hold your fire. Losing your home hurts but is not fatal: you lose only when your colour is gone from the map. Tap to start a game.' },
];
function startTutorial() { newGame(true); readyT = 0; tut = { i: 0, t: 0, kills: 0, icpt: 0, fail: false, armed: false, queue: [], firedNeutral: false, firedRadar: false, msg: '' }; }
function tutNext() {
  if (tut.i >= TUT.length - 1) { newGame(true); return; }
  tut.i++; tut.t = 0; tut.armed = false; tut.fail = false; tut.kills = 0; tut.icpt = 0; tut.queue = []; tut.firedNeutral = false; tut.firedRadar = false; tut.msg = '';
}
function scriptFire(city, slow) {
  players.W.supply = 40; for (const s of allSilos('W')) s.cool = 0;
  if (fireAt('W', city) === 'ok') missiles[missiles.length - 1].T *= slow;
}
function tutUpdate(dt) {
  const st = TUT[tut.i]; tut.t += dt;
  players.E.supply = Math.max(players.E.supply, 15);
  const enemyInFlight = missiles.some(m => m.S === 'W' && !m.dead);
  const home = homeOf('E');
  if (st.id === 'fire' && tut.firedNeutral) tutNext();
  else if (st.id === 'capture' && owned('E').length >= 2) tutNext();
  else if (st.id === 'icpt') {
    if (!tut.armed && tut.t > 0.8) { tut.armed = true; tut.icpt = 0; tut.fail = false; scriptFire(pick(home.cities), 2.4); }
    else if (tut.armed && tut.icpt > 0) { tut.msg = ''; tutNext(); }
    else if (tut.armed && !enemyInFlight) { tut.msg = 'MISSED - WATCH FOR THE CUBE AND TRY AGAIN'; tut.armed = false; tut.t = 0; }
  } else if (st.id === 'shield') {
    players.E.charges = Math.max(players.E.charges, 1);
    if (!tut.armed && tut.t > 0.8) { tut.armed = true; tut.kills = 0; tut.queue = [0, 0.35, 0.7]; tut.qt = 0; }
    if (tut.armed && tut.queue.length) { tut.qt += dt; while (tut.queue.length && tut.qt >= tut.queue[0]) { tut.queue.shift(); scriptFire(pick(home.cities), 2.6); } }
    else if (tut.armed && !enemyInFlight) {
      if (tut.kills >= 2) { tut.msg = ''; tutNext(); }
      else { tut.msg = 'HOLD THE SHIELD WHILE THE MISSILES ARE OVER YOUR HALF'; tut.armed = false; tut.t = 0; }
    }
  } else if (st.id === 'radar' && tut.firedRadar) tutNext();
}
function wrapText(str, w) {
  const out = []; let line = '';
  for (const word of str.split(' ')) { const t = line ? line + ' ' + word : word; if (ctx.measureText(t).width > w && line) { out.push(line); line = word; } else line = t; }
  if (line) out.push(line); return out;
}
function drawTut() {
  const st = TUT[tut.i], pulse = 0.5 + 0.5 * Math.sin(now * 5), Y = [255, 215, 90];
  ctx.strokeStyle = rgba(Y, 0.5 + 0.5 * pulse); ctx.lineWidth = 3;
  if (st.hl === 'map') ctx.strokeRect(10, HOMEZ.E.y0 - 6, LW - 20, HOMEZ.E.y1 - HOMEZ.E.y0 + 10);
  else if (st.hl === 'radar') ctx.stroke(tvTrap);
  else if (st.hl === 'hud') ctx.strokeRect(4, MID + 1, LW - 8, BAND.y1 - MID - 2);
  else if (st.hl === 'nafrica') { const t = terrs.find(q => q.key === 'nafrica'); ctx.fillStyle = rgba(Y, 0.12 + 0.12 * pulse); ctx.fill(t.path); ctx.stroke(t.path); }
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  if (st.k === 'info') {
    ctx.font = `15px ${FONT}`;
    const lines = wrapText(st.text, 470), x = 160, y = 880, h = 70 + lines.length * 21;
    ctx.fillStyle = 'rgba(2,8,10,0.92)'; ctx.fillRect(x - 24, y - 24, 548, h);
    ctx.strokeStyle = rgba(Y, 0.9); ctx.lineWidth = 1.5; ctx.strokeRect(x - 24, y - 24, 548, h);
    ctx.font = `20px ${FONT}`; ctx.fillStyle = rgba(Y, 1); ctx.fillText(st.title, x, y - 6);
    ctx.font = `15px ${FONT}`; ctx.fillStyle = 'rgba(220,235,240,0.95)';
    lines.forEach((l, i) => ctx.fillText(l, x, y + 24 + i * 21));
    ctx.font = `12px ${FONT}`; ctx.fillStyle = rgba(Y, 0.5 + 0.5 * pulse); ctx.textAlign = 'right';
    ctx.fillText(tut.i === TUT.length - 1 ? 'TAP TO START A GAME' : 'TAP TO CONTINUE', x + 500, y + 24 + lines.length * 21 + 6);
  } else {
    ctx.font = `15px ${FONT}`;
    const lines = wrapText(st.text, 740), h = 26 + lines.length * 20 + (tut.msg ? 20 : 0), y = LH - h - 6;
    ctx.fillStyle = 'rgba(2,8,10,0.9)'; ctx.fillRect(14, y, LW - 28, h);
    ctx.strokeStyle = rgba(Y, 0.9); ctx.lineWidth = 1.5; ctx.strokeRect(14, y, LW - 28, h);
    ctx.fillStyle = rgba(Y, 1); lines.forEach((l, i) => ctx.fillText(l, 34, y + 12 + i * 20));
    if (tut.msg) { ctx.fillStyle = 'rgba(255,150,120,1)'; ctx.fillText(tut.msg, 34, y + 12 + lines.length * 20); }
  }
  ctx.font = `11px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillStyle = rgba(Y, 0.7);
  ctx.fillText(`TUTORIAL ${tut.i + 1}/${TUT.length}`, 16, BAND.y1 + 8);
}

function drawSpeedBtn() {
  const b = SPEEDBTN, sp = SPEEDS[speedI], slow = sp < 1, c = slow ? [255, 200, 80] : [150, 220, 190];
  ctx.fillStyle = 'rgba(2,8,10,0.85)'; ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.strokeStyle = rgba(c, slow ? 1 : 0.55); ctx.lineWidth = 1.2; ctx.strokeRect(b.x, b.y, b.w, b.h);
  ctx.font = `9px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = rgba(c, 0.7);
  ctx.fillText('SPEED', b.x + b.w / 2, b.y + 8);
  ctx.font = `13px ${FONT}`; ctx.fillStyle = rgba(c, 1);
  ctx.fillText(`${sp}\u00d7`, b.x + b.w / 2, b.y + 21);
}

// ---------- ending: a swarm of points in the winner's colour pours out of their territory and forms the win text
const END_T = 2.8, END_SIZE = 50;
let endT = 0, swarm = [];
const endY = () => (solo ? 885 : 700);
function endTexts() {
  const w = NAME[winner];
  return [`${w} DOMINATES`, vsCPU ? (winner === 'E' ? 'YOU WIN' : 'COMPUTER WINS') : `${w} DOMINATES`];
}
function sampleText(str, flip) {
  const c = document.createElement('canvas'); c.width = LW; c.height = 120;
  const g = c.getContext('2d');
  g.font = `${END_SIZE}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
  g.fillText(str, CX, 60);
  const d = g.getImageData(0, 0, LW, 120).data, out = [];
  for (let y = 0; y < 120; y += 2) for (let x = 0; x < LW; x += 2) if (d[(y * LW + x) * 4 + 3] > 120) {
    const lx = x, ly = endY() - 60 + y;
    out.push(flip ? [2 * CX - lx, 2 * MID - ly] : [lx, ly]);
  }
  return out;
}
function startEnding(S) {
  mode = 'ending'; winner = S; endT = 0; touches.clear();
  const [tw, te] = endTexts();
  let targets = sampleText(te, false);
  if (!solo) targets = targets.concat(sampleText(tw, true));
  // a loose field of points flooding the rest of the screen
  const yMin = solo ? MID : 0;
  for (let i = 0; i < (solo ? 1400 : 2200); i++) targets.push([Math.random() * LW, yMin + Math.random() * (LH - yMin), 1]);
  const sources = owned(S).flatMap(t => [...t.cities, ...t.silos]).map(o => [o.x, o.y]);
  if (solo && S === 'W') for (const t of owned('W')) for (const c of t.cities) sources.push([c.tv.x, c.tv.y]);
  const src = solo ? sources.filter(p => p[1] > MID) : sources;
  const from = src.length ? src : [[CX, solo ? MID + 20 : MID]];
  swarm = targets.map(([tx, ty, loose]) => {
    const f = from[Math.floor(Math.random() * from.length)];
    return { sx: f[0] + rand(-14, 14), sy: f[1] + rand(-14, 14), tx, ty, loose: !!loose, delay: rand(0, 0.9), dur: rand(1.1, 1.7), ph: Math.random() * 6.3, amp: rand(30, 120) };
  });
  sfx.capture(); setTimeout(() => sfx.boom(), 200);
}
function drawSwarm() {
  const c = COL[winner], t = mode === 'ending' ? endT : END_T + (now - overAt);
  for (const p of swarm) {
    const k = clamp((t - p.delay) / p.dur, 0, 1), e = 1 - Math.pow(1 - k, 3);
    const dx = p.tx - p.sx, dy = p.ty - p.sy, len = Math.hypot(dx, dy) || 1;
    const sw = Math.sin(k * Math.PI) * p.amp * Math.sin(p.ph);
    let x = p.sx + dx * e - dy / len * sw, y = p.sy + dy * e + dx / len * sw;
    if (k >= 1) { x += Math.sin(now * 3 + p.ph) * (p.loose ? 3 : 0.6); y += Math.cos(now * 2.6 + p.ph) * (p.loose ? 3 : 0.6); }
    const fl = 0.5 + 0.5 * Math.sin(now * 9 + p.ph * 4);
    if (p.loose && fl < 0.2) continue;
    const a = p.loose ? 0.35 + 0.45 * fl : 0.7 + 0.3 * fl, sz = p.loose ? 1.6 : 1.9;
    ctx.fillStyle = k < 1 ? rgba([255, 255, 255], a) : rgba(c, a);
    ctx.fillRect(x - sz / 2, y - sz / 2, sz, sz);
  }
}

// ---------- loop
function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth, h = window.innerHeight;
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  cv.style.width = w + 'px'; cv.style.height = h + 'px';
  const vy0 = solo ? MID : 0, vh = solo ? LH - MID : LH;
  scale = Math.min(w / LW, h / vh); ox = (w - LW * scale) / 2; oy = (h - vh * scale) / 2 - vy0 * scale;
  staticDirty = true;
}
window.addEventListener('resize', resize);
resize();
makeWorld(); players = { W: mkPlayer(), E: mkPlayer() };
if (document.fonts && document.fonts.load) document.fonts.load(`20px ${FONT}`).then(() => { staticDirty = true; }, () => {});
window.__deterrent = { startEnding, tut: () => tut, newGame, fireAt, tap, activateShield, terrs: () => terrs, players: () => players, state: () => ({ mode, winner, missiles: missiles.length }) };
let last = performance.now();
function frame(t) { const dt = Math.min(0.05, (t - last) / 1000); last = t; rnow += dt; update(dt * SPEEDS[speedI]); draw(); requestAnimationFrame(frame); }
requestAnimationFrame(frame);
})();
