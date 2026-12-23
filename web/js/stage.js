// The stage: everything that moves. It holds the pieces, the columns they stand on, particles, the
// camera and the clock, and turns them into the renderer's lists each frame.
import { SLOTS, CELLS, COORDS, GEMS, JELLY } from './render.js';
import { WATER_Y } from './shaders.js';
import { clamp, lerp, smooth, smoother, leanQuat, hash, norm, cross, mul, perspective, lookAt } from './gl.js';

const TAU = Math.PI * 2, R0 = 0.46;
export const SHARD = 0, BLOB = 1;
let TINT, SPARK, MOTE, SHAFT, POOL, CAUSTIC, FLASH; // the theme's colours
const SUN_XZ = [0.64, 0.76]; // where shadows fall
const NEAR = CELLS.map(([x, z]) => CELLS.map((c, j) => [j, Math.hypot(c[0] - x, c[1] - z)]).filter(([, d]) => d > 0.1 && d < 1.1).map(([j]) => j));
const dist = (a, b) => Math.hypot(CELLS[a][0] - CELLS[b][0], CELLS[a][1] - CELLS[b][1]);
const pick = (a) => a[(Math.random() * a.length) | 0];
const rand = (a, b) => a + Math.random() * (b - a);
const back = (t) => { t = clamp(t); const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }; // overshoots, then settles

export function createStage(R, { calm = false } = {}) {
  // calm: no camera shake, hit-stop or slow-motion close-ups
  const L = R.lists, N = R.counts;
  const dress = () => { ({ tint: TINT, spark: SPARK, mote: MOTE, shaft: SHAFT, pool: POOL, caustic: CAUSTIC, flash: FLASH } = R.theme); }; dress();
  const S = { time: 0, eye: [0, 9, 9], look: [0, 0, 0], roll: 0, fov: 0.62, dim: 1, flash: [0, 0, 0], flashAt: [0, 1, 0], focus: 12, blur: 1, bloom: 0.065, vig: 0.5, sat: 1.08, fade: 0, night: 0, ripples: new Float32Array(32) };
  let snd = new Proxy({}, { get: () => () => {} });
  let onCine = () => {}, beat = () => 0;

  // ---------------------------------------------------------------- the clock
  let now = 0, rate = 1, rateTo = 1, hold = 0, epoch = 0, fast = 1;
  let queue = [];
  const at = (s, fn) => { queue.push({ t: now + s, fn, e: epoch }); };
  const wait = (s) => new Promise((ok) => queue.push({ t: now + s, fn: ok, e: epoch, always: true }));
  const fx = []; // running effects: (dt) => still going?
  const run = (dur, fn) => new Promise((ok) => { let t = 0; const e = epoch; fx.push((dt) => { t += dt; if (e !== epoch) { ok(); return false; } fn(clamp(t / dur), dt); if (t < dur) return true; ok(); return false; }); });

  // ---------------------------------------------------------------- columns
  const cells = CELLS.map(([x, z], i) => ({ i, x, z, y: -1.4, v: 0, base: -1.4, on: false, tint: [0, 0, 0], amt: 0, wash: 1, kind: 0, mark: 0, markTo: 0, hot: 0, hotTo: 0, dot: 1, rnd: hash(i * 5.7) }));
  const thump = (i, v) => { cells[i].v -= v; };
  function stepColumns(dt) {
    for (const c of cells) { let n = 0; for (const j of NEAR[c.i]) if (cells[j].on) n += (cells[j].y - cells[j].base) - (c.y - c.base); c.f = c.on ? n * 55 : 0; }
    for (const c of cells) { c.v += (-(c.y - c.base) * 170 + c.f) * dt; c.v *= Math.exp(-dt * 9); c.y += c.v * dt; }
  }

  // ---------------------------------------------------------------- pieces
  const pieces = new Array(61).fill(null), loose = new Set(); // loose: leaving, or not yet arrived
  const slots = Array.from({ length: SLOTS }, (_, i) => SLOTS - 1 - i);
  function crystalSet(seed) {
    const c0 = (hash(seed * 3.1) * 5) | 0;
    // inkfold: a single crane (the other five parts are only ever felt)
    if (R.theme.id === 'inkfold') return Array.from({ length: 6 }, (_, k) => ({ yaw: k * 1.2566, lean: 0, spin: -0.75 + (hash(seed) - 0.5) * 1.5, h: k ? 0 : 0.80, r: k ? 0 : 0.70, off: 0, bird: true, col: GEMS[(c0 + k) % 5], seed: hash(seed * 7 + k) * 9 + 0.01 }));
    // synthwave: one tall diamond, hovering, with a ring of small ones in orbit
    if (R.theme.id === 'synthwave') return Array.from({ length: 6 }, (_, k) => ({ yaw: k * 1.2566 + hash(seed) * 6, lean: 0, spin: hash(seed + k * 7) * 6, h: k ? 0.26 : 1.0, r: k ? 0.085 : 0.335, off: k ? 0.39 : 0, hover: k ? 0.20 + 0.16 * (k % 2) : 0.09, orbit: k ? 0.55 : 0, whirl: k ? 1.6 : 0.7, col: GEMS[(c0 + (k ? 1 + (k % 2) : 0)) % 5], seed: hash(seed * 7 + k) * 9 + 0.01 }));
    return Array.from({ length: 6 }, (_, k) => {
      const yaw = k * 1.2566 + hash(seed + k) * 0.7 + hash(seed) * 6, h = k ? 0.44 + 0.26 * hash(seed * 5 + k) : 0.98 + 0.14 * hash(seed + 4), r = k ? 0.098 + 0.036 * hash(seed + k * 3) : 0.165;
      return { yaw, lean: k ? 0.30 + 0.2 * hash(seed * 2 + k) : 0.05, spin: hash(seed + k * 7) * 6, h, r, off: k ? 0.135 : 0, col: GEMS[(c0 + k) % 5], seed: hash(seed * 7 + k) * 9 + 0.01 };
    });
  }
  let serial = 1;
  function piece(side, cell, { scale = 1 } = {}) {
    const seed = serial++ * 1.37, c = cells[cell];
    const p = { side, cell, seed, x: c.x, y: 0, z: c.z, ride: 1, scale, scaleTo: 1, sv: 0, glow: 0, glowTo: 0, lift: 0, liftTo: 0, turn: 0, turnV: 0, shiver: 0, sad: 0, sadTo: 0, dead: false };
    if (side === SHARD) { p.set = crystalSet(seed); p.grow = p.set.map(() => scale); p.growTo = 1; p.wob = [0, 0]; p.wv = [0, 0]; }
    else { p.slot = slots.pop() ?? 0; p.lean = [0, 0]; p.lv = [0, 0]; p.sq = 1; p.sqv = 0; p.vx = p.vy = p.vz = 0; p.px = p.x; p.pz = p.z; p.link = 1; p.linkTo = 1; p.nuc = [0, 0]; p.nt = [0, 0]; p.frost = 0; p.stretch = 0; }
    return p;
  }
  const drop = (p) => { if (p.dead) return; p.dead = true; if (p.side === BLOB) slots.push(p.slot); loose.delete(p); };
  const jiggle = (p, x, z, s = 0) => { if (p.side === BLOB) { p.lv[0] += x; p.lv[1] += z; p.sqv += s; } else { p.wv[0] += x * 0.6; p.wv[1] += z * 0.6; } };

  let focus = null; // the cell the colony is paying attention to
  function stepPieces(dt) {
    const all = [...pieces, ...loose].filter(Boolean), jelly = all.filter((p) => p.side === BLOB);
    for (const p of jelly) { p.near = []; }
    for (let a = 0; a < jelly.length; a++) for (let b = a + 1; b < jelly.length; b++) { const p = jelly[a], q = jelly[b], d = (p.x - q.x) ** 2 + (p.z - q.z) ** 2; if (d < 1.55) { p.near.push([d, q]); q.near.push([d, p]); } }
    for (const p of all) {
      p.sv += ((p.scaleTo - p.scale) * 190 - p.sv * 17) * dt; p.scale = Math.max(0, p.scale + p.sv * dt);
      p.glow += (p.glowTo - p.glow) * Math.min(1, dt * 7); p.lift += (p.liftTo - p.lift) * Math.min(1, dt * 9); p.sad += (p.sadTo - p.sad) * Math.min(1, dt * 1.6);
      if (p.side === SHARD) {
        p.turn += p.turnV * dt; p.turnV *= Math.exp(-dt * 2.2);
        for (let k = 0; k < 2; k++) { p.wv[k] += (-p.wob[k] * 210 - p.wv[k] * 6) * dt; p.wob[k] += p.wv[k] * dt; }
        continue;
      }
      // Jelly: each blob is a damped mass-spring in its softest modes (lean and squash), driven by its
      // own acceleration and coupled to the blobs it has fused with, so a knock travels through the colony.
      p.near.sort((a, b) => a[0] - b[0]); p.near.length = Math.min(6, p.near.length);
      const vx = (p.x - p.px) / dt, vz = (p.z - p.pz) / dt; p.px = p.x; p.pz = p.z;
      const ax = clamp((vx - p.vx) / dt, -60, 60), az = clamp((vz - p.vz) / dt, -60, 60); p.vx = vx; p.vz = vz;
      let cx = 0, cz = 0, cs = 0; for (const [d, q] of p.near) if (d < 1.2) { cx += q.lean[0] - p.lean[0]; cz += q.lean[1] - p.lean[1]; cs += q.sq - p.sq; }
      const wx = p.cell >= 0 ? -cells[p.cell].v * 1.5 : 0;
      p.lv[0] += (-p.lean[0] * 190 - p.lv[0] * 4.6 + cx * 42 - ax * 0.55) * dt; p.lv[1] += (-p.lean[1] * 190 - p.lv[1] * 4.6 + cz * 42 - az * 0.55) * dt;
      p.sqv += ((1 + p.stretch - 0.16 * p.sad - p.sq) * 230 - p.sqv * 5 + cs * 38 + wx * 9) * dt;
      p.lean[0] = clamp(p.lean[0] + p.lv[0] * dt, -0.42, 0.42); p.lean[1] = clamp(p.lean[1] + p.lv[1] * dt, -0.42, 0.42); p.sq = clamp(p.sq + p.sqv * dt, 0.45, 1.75);
      p.link += (p.linkTo - p.link) * Math.min(1, dt * 5);
      if (Math.random() < dt * 0.5) p.nt = [rand(-0.09, 0.09), rand(-0.09, 0.09)];
      let [tx, tz] = p.nt; if (focus) { const dx = focus[0] - p.x, dz = focus[1] - p.z, l = Math.hypot(dx, dz) || 1, k = 0.17 * Math.min(1, l * 2) / (1 + l * 0.12); tx = (dx / l) * k; tz = (dz / l) * k; }
      p.nuc[0] += (tx - p.nuc[0]) * Math.min(1, dt * 5); p.nuc[1] += (tz - p.nuc[1]) * Math.min(1, dt * 5);
    }
  }

  // ---------------------------------------------------------------- particles
  const sparks = [], drops = [], chips = [], shafts = [];
  const spark = (x, y, z, vx, vy, vz, col, life = 0.7, size = 0.03, o = {}) => { if (sparks.length < 1700) sparks.push({ x, y, z, vx, vy, vz, col, life, t: 0, size, g: o.g ?? 5, drag: o.drag ?? 1.6, len: o.len ?? 0.045, soft: o.soft ?? 1, tw: o.tw || 0 }); };
  const burst = (x, y, z, cols, n, sp, o = {}) => { for (let k = 0; k < n; k++) { const a = Math.random() * TAU, u = rand(o.low ?? -0.2, 1), r = Math.sqrt(1 - u * u), v = sp * rand(0.45, 1); spark(x, y, z, Math.cos(a) * r * v, u * v + (o.up || 0), Math.sin(a) * r * v, pick(cols), rand(0.6, 1.2) * (o.life || 0.7), rand(0.6, 1.3) * (o.size || 0.028), o); } };
  const droplet = (x, y, z, vx, vy, vz, r, col = JELLY, life = 1.6) => { if (drops.length < 600) drops.push({ x, y, z, vx, vy, vz, r, col, life, t: 0 }); };
  const splash = (x, y, z, n, sp, col, size = 0.05) => { for (let k = 0; k < n; k++) { const a = Math.random() * TAU, v = rand(0.4, 1) * sp; droplet(x, y, z, Math.cos(a) * v, rand(1.2, 3.4) * Math.sqrt(sp), Math.sin(a) * v, rand(0.4, 1.2) * size, col); } };
  const chip = (x, y, z, vx, vy, vz, r, h, col, life = 1.3) => { if (chips.length < 240) chips.push({ x, y, z, vx, vy, vz, r, h, col, life, t: 0, a: Math.random() * 6, b: Math.random() * 6, w: rand(-9, 9), s: Math.random() * 9 }); };
  const shatter = (x, y, z, n, sp, cols = GEMS) => { for (let k = 0; k < n; k++) { const a = Math.random() * TAU, v = rand(0.4, 1) * sp; chip(x + Math.cos(a) * 0.12, y + rand(0, 0.5), z + Math.sin(a) * 0.12, Math.cos(a) * v, rand(1.2, 3.6), Math.sin(a) * v, rand(0.022, 0.055), rand(2.6, 5), pick(cols)); } };
  let ripple = 0;
  const wet = (x, z, a) => { S.ripples.set([x, z, 0.001, a], (ripple++ % 8) * 4); };
  const flash = (x, y, z, col, k = 1) => { S.flashAt = [x, y, z]; S.flash = col.map((c) => c * k * (calm ? 0.4 : 1)); };
  let glowN = 0;
  function glow(ax, ay, az, bx, by, bz, w, col, k = 1, soft = 1, kind = 0) {
    if (glowN >= L.glows.capacity) return; const d = L.glows.data, i = glowN++ * 12;
    d[i] = ax; d[i + 1] = ay; d[i + 2] = az; d[i + 3] = w; d[i + 4] = bx; d[i + 5] = by; d[i + 6] = bz; d[i + 7] = soft; d[i + 8] = col[0] * k; d[i + 9] = col[1] * k; d[i + 10] = col[2] * k; d[i + 11] = kind;
  }
  const lights = []; // extra pools of light on the board: x z r colour strength, for one frame
  const motes = Array.from({ length: 90 }, (_, i) => ({ x: rand(-7, 7), y: rand(0, 6), z: rand(-7, 7), s: hash(i) }));

  function stepParticles(dt) {
    for (let i = sparks.length - 1; i >= 0; i--) { const p = sparks[i]; p.t += dt; if (p.t > p.life) { sparks[i] = sparks[sparks.length - 1]; sparks.pop(); continue; } const k = Math.exp(-dt * p.drag); p.vx *= k; p.vy = p.vy * k - p.g * dt; p.vz *= k; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < 0.02 && p.vy < 0 && Math.hypot(p.x, p.z) < 4.6) { p.y = 0.02; p.vy *= -0.4; } }
    for (let i = drops.length - 1; i >= 0; i--) { const p = drops[i]; p.t += dt; p.vy -= 11 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const land = Math.hypot(p.x, p.z) < 4.7;
      if (land && p.y < p.r * 0.4 && p.vy < 0) { p.y = p.r * 0.4; p.vy *= -0.15; p.vx *= 0.2; p.vz *= 0.2; p.t += dt * 3; } if (!land && p.y < WATER_Y) { if (p.r > 0.04) wet(p.x, p.z, 0.35); p.t = 99; } if (p.t > p.life) { drops[i] = drops[drops.length - 1]; drops.pop(); } }
    for (let i = chips.length - 1; i >= 0; i--) { const p = chips[i]; p.t += dt; p.vy -= 11 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.a += p.w * dt; p.b += p.w * 0.7 * dt; if (p.y < 0.03 && p.vy < 0 && Math.hypot(p.x, p.z) < 4.7) { p.y = 0.03; p.vy *= -0.38; p.vx *= 0.6; p.vz *= 0.6; p.w *= 0.5; } if (p.t > p.life || p.y < -1) { chips[i] = chips[chips.length - 1]; chips.pop(); } }
    for (let i = 0; i < 8; i++) if (S.ripples[i * 4 + 3] > 0) { S.ripples[i * 4 + 2] += dt; if (S.ripples[i * 4 + 2] > 5) S.ripples[i * 4 + 3] = 0; }
    const f = Math.exp(-dt * 5.5); S.flash = S.flash.map((v) => v * f);
  }

  // ---------------------------------------------------------------- moving a piece
  const height = (p) => (p.cell >= 0 && p.ride ? cells[p.cell].y : 0) + p.y;
  async function travel(side, from, to, step) {
    const src = pieces[from], a = cells[from], b = cells[to], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l;
    snd.move(side, step);
    if (side === SHARD) {
      const p = step ? piece(SHARD, to, { scale: 1 }) : src;
      if (step) { src.turnV += 5; jiggle(src, ux * 5, uz * 5); src.glow = 1.4; } else { pieces[from] = null; thump(from, -0.9); burst(a.x, a.y + 0.1, a.z, SPARK[0], 10, 1.4, { life: 0.4 }); }
      loose.add(p); p.cell = to; p.x = b.x; p.z = b.z; p.glow = 1.2;
      // the crystals travel one after another, and drive into the stone
      const dur = step ? 0.34 : 0.46, gap = 0.042; p.fly = { fx: a.x - b.x, fz: a.z - b.z, t: p.set.map(() => 0), step, arc: step ? 0.7 : 1.5 };
      p.grow = p.set.map(() => (step ? 0.3 : 1));
      await run(dur + gap * 5, (u) => { const t = u * (dur + gap * 5); p.set.forEach((c, k) => { const o = p.fly.t[k], v = clamp((t - (step ? k : 5 - k) * gap) / dur); p.fly.t[k] = v; if (step) p.grow[k] = lerp(0.3, 1, v);
        if (v > 0 && v < 1 && Math.random() < 0.6) { const q = crystalAt(p, k); spark(q[0], q[1] + 0.1, q[2], rand(-0.2, 0.2), rand(-0.1, 0.3), rand(-0.2, 0.2), c.col.map((x) => x * 2), 0.45, 0.022, { g: 0.6, len: 0 }); }
        if (o < 1 && v >= 1) { snd.stick(k); thump(to, 0.35); burst(b.x + Math.cos(c.yaw) * c.off, b.y + 0.05, b.z + Math.sin(c.yaw) * c.off, [c.col.map((x) => x * 2.4)], 5, 1.7, { life: 0.35 }); } }); });
      p.fly = null; loose.delete(p); pieces[to] = p; p.turnV = 1.5;
    } else {
      const p = step ? piece(BLOB, to, { scale: 0.62 }) : src;
      if (step) { // it swells, leans, and pinches in two
        jiggle(src, ux * 5, uz * 5, -5); p.x = p.px = a.x; p.z = p.pz = a.z; loose.add(p); p.ride = 0; p.scaleTo = 1;
        await run(0.44, (u) => { const e = smoother(u); p.x = lerp(a.x, b.x, e); p.z = lerp(a.z, b.z, e); p.y = lerp(a.y, b.y, e) + Math.sin(u * Math.PI) * 0.13; });
        jiggle(src, -ux * 6, -uz * 6, 4);
      } else { // crouch, spring, and splat
        src.stretch = -0.34; await wait(0.13); pieces[from] = null; loose.add(p); p.cell = -1; p.ride = 0; p.stretch = 0.34; p.linkTo = 0; p.link *= 0.5; thump(from, -1.2); splash(a.x, a.y + 0.1, a.z, 5, 0.8, JELLY, 0.045); wet(a.x, a.z, 0.4);
        await run(0.44, (u) => { p.x = lerp(a.x, b.x, u); p.z = lerp(a.z, b.z, u); p.y = lerp(a.y, b.y, u) + 4 * u * (1 - u) * 1.05; p.stretch = 0.34 * Math.cos(u * Math.PI) ** 2 - 0.05; if (Math.random() < 0.4) droplet(p.x + rand(-0.1, 0.1), p.y + 0.1, p.z + rand(-0.1, 0.1), rand(-0.3, 0.3), rand(-0.5, 0.3), rand(-0.3, 0.3), rand(0.015, 0.035)); });
      }
      p.cell = to; p.ride = 1; p.y = 0; p.x = b.x; p.z = b.z; p.stretch = 0; p.linkTo = 1; p.sqv -= step ? 7 : 13; loose.delete(p); pieces[to] = p;
      splash(b.x, b.y + 0.08, b.z, step ? 5 : 11, step ? 1 : 1.5, JELLY, 0.045);
    }
    thump(to, step ? 1.5 : 2.8); snd.land(side, step); wet(b.x, b.z, step ? 0.5 : 0.9); shake(step ? 0.05 : 0.12);
    for (const j of NEAR[to]) if (pieces[j]) { const c = cells[j]; jiggle(pieces[j], (c.x - b.x) * 3, (c.z - b.z) * 3, 1.5); }
    lights.push({ x: b.x, z: b.z, r: 2.4, col: TINT[side], k: 1.6, life: 0.5, t: 0 });
  }

  // ---------------------------------------------------------------- changing sides
  /** Swap the piece on a cell for the other side's. `how` flavours the moment itself. */
  function turn(i, side, how = 'burst') {
    const old = pieces[i], c = cells[i]; if (!old || old.side === side) return;
    const y = c.y;
    if (side === SHARD) { // jelly gives way as crystal erupts through it
      splash(c.x, y + 0.25, c.z, how === 'soft' ? 6 : 15, how === 'soft' ? 0.9 : 1.7, old.frost > 0.4 ? [0.7, 0.95, 1] : JELLY, 0.062);
      flash(c.x, y + 0.7, c.z, FLASH[0], 1.6); burst(c.x, y + 0.3, c.z, SPARK[0], 22, 3.2, { up: 1 });
      old.scaleTo = 0; old.sv = -4; old.linkTo = 0; loose.add(old); at(0.16, () => drop(old));
      const p = piece(SHARD, i, { scale: 1 }); p.grow = p.set.map(() => 0); p.erupt = 0; p.glow = 2.2; p.turnV = 2; pieces[i] = p;
      run(0.52, (u) => { p.grow = p.set.map((_, k) => back((u * 0.52 - k * 0.028) / 0.34)); });
    } else { // crystal founders as jelly wells up around it
      shatter(c.x, y + 0.1, c.z, how === 'soft' ? 5 : 11, how === 'soft' ? 1 : 2, old.set.map((s) => s.col));
      flash(c.x, y + 0.7, c.z, FLASH[1], 1.6); burst(c.x, y + 0.3, c.z, SPARK[1], 18, 2.8, { up: 1 }); splash(c.x, y + 0.2, c.z, 9, 1.4, JELLY, 0.055);
      loose.add(old); const g = old.grow.slice(); run(0.24, (u) => { old.grow = g.map((v) => v * (1 - smooth(u))); old.y = -0.25 * u; }).then(() => drop(old));
      const p = piece(BLOB, i, { scale: 0.12 }); p.sv = 5; p.sqv = 9; p.glow = 1; pieces[i] = p;
    }
    thump(i, 1.3); snd.turn(side); wet(c.x, c.z, 0.5);
    for (const j of NEAR[i]) if (pieces[j]) jiggle(pieces[j], (cells[j].x - c.x) * 4, (cells[j].z - c.z) * 4);
    lights.push({ x: c.x, z: c.z, r: 2, col: TINT[side], k: 2, life: 0.45, t: 0 });
    onTurn?.(i, side);
  }
  let onTurn = null;

  const col3 = (side) => pick(SPARK[side]);
  const bolt = (a, b, col, dur = 0.26, w = 0.05) => { // jagged, forking, re-struck a few times
    let pts = [], k = 0; const strike = () => { pts = [a]; const n = 9; for (let i = 1; i < n; i++) { const u = i / n, j = 0.17 * Math.sin(u * Math.PI); pts.push([lerp(a[0], b[0], u) + rand(-j, j), lerp(a[1], b[1], u) + Math.sin(u * Math.PI) * 0.35 + rand(-j, j), lerp(a[2], b[2], u) + rand(-j, j)]); } pts.push(b); }; strike();
    return run(dur, (u) => { if (++k % 3 === 0) strike(); const f = (1 - u) * 3.4; for (let i = 1; i < pts.length; i++) { glow(...pts[i - 1], ...pts[i], w, col, f, 1.4); if (i % 3 === 1) { const p = pts[i]; glow(...p, p[0] + rand(-0.25, 0.25), p[1] + rand(0, 0.3), p[2] + rand(-0.25, 0.25), w * 0.6, col, f * 0.6, 1); } } });
  };
  const ring = (x, y, z, r1, dur, col, w = 0.06) => run(dur, (u) => { const r = r1 * (1 - (1 - u) ** 2), n = 40; for (let i = 0; i < n; i++) { const a = (i / n) * TAU, b = ((i + 1) / n) * TAU; glow(x + Math.cos(a) * r, y, z + Math.sin(a) * r, x + Math.cos(b) * r, y, z + Math.sin(b) * r, w * (1 - u * 0.5), col, (1 - u) * 1.1, 0.5); } });
  const top = (i, h = 0.5) => [cells[i].x, cells[i].y + h, cells[i].z];
  const quake = (i, v) => { for (const c of cells) if (c.on) { const d = dist(i, c.i); if (d < 4.6) at(d * 0.075, () => { c.v += v / (1 + d * 0.8); if (pieces[c.i]) jiggle(pieces[c.i], 0, 0, 2); }); } };

  // ---------------------------------------------------------------- takeovers
  // One is drawn at random for each capture. Every one has a wind-up, a strike and an aftermath, and
  // each piece turns at the moment it's struck.
  const TAKEOVERS = {
    async bolt(src, list, side) { const p = pieces[src]; p.glow = 2.4; await wait(0.16); for (const i of list) { snd.fx('zap'); bolt(top(src, 0.9), top(i, 0.5), col3(side)); shake(0.12); turn(i, side); await wait(0.10); } },
    async wave(src, list, side) { snd.fx('boom'); thump(src, 3); ring(cells[src].x, 0.06, cells[src].z, 3.2, 0.8, col3(side), 0.09); quake(src, 2.6); wet(cells[src].x, cells[src].z, 1.2); await Promise.all(list.map(async (i, k) => { await wait(0.12 + k * 0.05); turn(i, side); })); },
    async meteor(src, list, side) {
      await Promise.all(list.map(async (i, k) => { await wait(k * 0.13); const c = cells[i], a = rand(0, TAU), o = [Math.cos(a) * 2.2, 6.5, Math.sin(a) * 2.2]; snd.fx('fall'); const g = pick(GEMS);
        await run(0.36, (u) => { const e = u * u, x = c.x + o[0] * (1 - e), y = c.y + 0.3 + o[1] * (1 - e), z = c.z + o[2] * (1 - e); glow(x, y, z, x + o[0] * 0.13, y + o[1] * 0.13, z + o[2] * 0.13, 0.13, side ? SPARK[1][0] : g.map((v) => v * 2.6), 1.1, 1);
          if (side === BLOB) frameDrops.push([x, y, z, 0.17, ...JELLY]); else frameChips.push([x, y, z, 0.09, 6, g, 0, Math.PI]); if (Math.random() < 0.7) spark(x, y, z, rand(-0.4, 0.4), 0.6, rand(-0.4, 0.4), col3(side), 0.5, 0.03, { g: 1 }); });
        snd.fx('boom'); shake(0.22); quake(i, 1.2); ring(c.x, 0.06, c.z, 1.2, 0.45, col3(side)); turn(i, side); })); },
    async prism(src, list, side) { // sunlight falls on the attacker and splits
      const s = cells[src]; snd.fx('shine'); pieces[src].glow = 3; run(1.0, (u) => { const k = Math.sin(Math.min(1, u * 1.3) * Math.PI) * 1.6 + 0.01; glow(s.x + 0.5, 8, s.z - 0.6, s.x, s.y + 0.9, s.z, 0.16, [1.6, 1.5, 1.3], k, 1); }); await wait(0.22);
      for (let k = 0; k < list.length; k++) { const i = list[k], g = GEMS[k % 5].map((v) => v * 2.4); snd.fx('laser'); run(0.5, (u) => glow(...top(src, 0.75), ...top(i, 0.35), 0.075 * (1 - u * 0.6), g, (1 - u) * 2.2, 1.2)); turn(i, side); await wait(0.09); } },
    async spikes(src, list, side) { // a line of crystal bursts through the rock
      await Promise.all(list.map(async (i) => { const a = cells[src], b = cells[i]; for (let k = 0; k < 5; k++) { const u = (k + 1) / 5.5, x = lerp(a.x, b.x, u) + rand(-0.05, 0.05), z = lerp(a.z, b.z, u) + rand(-0.05, 0.05), g = pick(GEMS), h = 0.25 + 0.12 * k, ln = rand(0.1, 0.4), yw = Math.atan2(b.z - a.z, b.x - a.x); snd.fx('crack'); run(0.7, (v) => { const s = v < 0.25 ? back(v * 4) : 1 - smooth((v - 0.45) / 0.55); if (s > 0.01) frameChips.push([x, a.y - 0.05, z, 0.055 * s, h / 0.055, g, yw, ln]); }); burst(x, a.y, z, [g.map((v) => v * 2)], 3, 1.6, { life: 0.3 }); await wait(0.035); } shake(0.1); turn(i, side); })); },
    async freeze(src, list, side) { snd.fx('freeze'); const e = list.map((i) => pieces[i]); ring(cells[src].x, 0.2, cells[src].z, 1.7, 0.5, [0.7, 1.4, 1.8]);
      await run(0.42, (u) => { e.forEach((p, k) => { p.frost = smooth(u); p.sqv = 0; p.lv = [0, 0]; if (Math.random() < 0.4) { const c = cells[list[k]]; spark(c.x + rand(-0.4, 0.4), c.y + rand(0, 0.8), c.z + rand(-0.4, 0.4), 0, 0.2, 0, [1, 1.8, 2.2], 0.5, 0.02, { g: -0.3, len: 0 }); } }); });
      for (const i of list) { snd.fx('smash'); shatter(cells[i].x, cells[i].y + 0.1, cells[i].z, 8, 2.4, [[0.75, 0.93, 1], [0.6, 0.85, 1]]); shake(0.1); turn(i, side); await wait(0.07); } },
    async resonate(src, list, side) { // it rings until the jelly can't hold together
      const s = cells[src]; pieces[src].glow = 2.5; for (let k = 0; k < 3; k++) { snd.fx('ring', k); ring(s.x, 0.35 + k * 0.12, s.z, 1.5, 0.5, SPARK[0][k], 0.045); for (const i of list) { const p = pieces[i]; if (p?.lv) { p.lv[0] += rand(-9, 9); p.lv[1] += rand(-9, 9); p.sqv += 7; } } await wait(0.15); } for (const i of list) { turn(i, side); await wait(0.05); } },
    async plunge(src, list, side) { // the columns drop into the lake and come back changed
      await Promise.all(list.map(async (i, k) => { await wait(k * 0.09); const c = cells[i]; snd.fx('sink'); c.base = -2.1; await wait(0.30); wet(c.x, c.z, 1.4); for (let q = 0; q < 16; q++) droplet(c.x + rand(-0.4, 0.4), -0.5, c.z + rand(-0.4, 0.4), rand(-0.9, 0.9), rand(2.5, 5), rand(-0.9, 0.9), rand(0.02, 0.05), [0.35, 0.62, 0.68]); turn(i, side, 'soft'); snd.fx('splash'); c.base = 0; c.v = 6.5; await wait(0.12); shake(0.1); })); },
    async vortex(src, list, side) { snd.fx('spin'); const e = list.map((i) => pieces[i]); run(0.85, (u) => list.forEach((i) => { const c = cells[i]; for (let k = 0; k < 3; k++) { const a = u * 22 + k * 2.09, r = 0.5 * (1 - u * 0.4), y = c.y + ((u * 2.2 + k * 0.33) % 1) * 1.3; glow(c.x + Math.cos(a) * r, y, c.z + Math.sin(a) * r, c.x + Math.cos(a - 0.7) * r, y - 0.12, c.z + Math.sin(a - 0.7) * r, 0.05, SPARK[side][k % 3], 1.5 * Math.sin(u * Math.PI), 1); } }));
      await run(0.42, (u) => e.forEach((p, k) => { p.y = 0.55 * smooth(u); if (p.side === SHARD) p.turnV = 24 * u; else { p.lv[0] = Math.cos(u * 30) * 5; p.lv[1] = Math.sin(u * 30) * 5; p.stretch = 0.3 * u; } })); for (const i of list) { turn(i, side); shake(0.07); await wait(0.05); } },
    async comet(src, list, side) { // a spark ricochets from one to the next
      let from = src; const order = [...list]; pieces[src].glow = 2; while (order.length) { order.sort((a, b) => dist(from, a) - dist(from, b)); const i = order.shift(), a = top(from, 0.6), b = top(i, 0.45), g = col3(side); snd.fx('whoosh', list.length - order.length); let last = a; await run(0.15, (u) => { const p = [lerp(a[0], b[0], u), lerp(a[1], b[1], u) + Math.sin(u * Math.PI) * 0.6, lerp(a[2], b[2], u)]; glow(...last, ...p, 0.12, g, 2.6, 1.5); glow(...p, ...p, 0.3, g, 1, 0.3); spark(...p, rand(-0.6, 0.6), rand(-0.2, 0.8), rand(-0.6, 0.6), g, 0.5, 0.03); last = p; }); turn(i, side); shake(0.08); from = i; } },
    async tendril(src, list, side) { // an arm reaches out of the colony and takes hold
      await Promise.all(list.map(async (i, k) => { await wait(k * 0.06); const a = top(src, 0.35), b = top(i, 0.35); snd.fx('slurp'); jiggle(pieces[src], (b[0] - a[0]) * 6, (b[2] - a[2]) * 6); const arm = (g, back_) => { for (let q = 0; q < 30; q++) { const u = q / 29; if (u > g) break; frameDrops.push([lerp(a[0], b[0], u), lerp(a[1], b[1], u) + Math.sin(u * Math.PI) * 0.75 + Math.sin(u * 9 + now * 14) * 0.03, lerp(a[2], b[2], u), lerp(0.13, 0.065, u) + (u > g - 0.1 ? 0.03 : 0), ...JELLY]); } };
        await run(0.24, (u) => arm(smooth(u) * 1.05)); shake(0.08); turn(i, side); await run(0.26, (u) => arm(1.05 - smooth(u) * 1.05)); })); },
    async rain(src, list, side) { snd.fx('rain'); await Promise.all(list.map(async (i, k) => { const c = cells[i]; for (let q = 0; q < 12; q++) { droplet(c.x + rand(-0.35, 0.35), 4.5 + q * 0.45, c.z + rand(-0.35, 0.35), 0, -6, 0, rand(0.035, 0.08)); } await wait(0.46 + k * 0.07); turn(i, side); })); },
    async bubble(src, list, side) { // it's carried up in a bubble; the bubble pops
      const e = list.map((i) => pieces[i]); snd.fx('bubble'); await run(0.6, (u) => e.forEach((p, k) => { const c = cells[list[k]]; p.y = smooth(u) * 0.95; p.turnV = 3; const r = 0.62 * back(Math.min(1, u * 2.5)), y = c.y + p.y + 0.42; for (let q = 0; q < 16; q++) { const t = (q / 16) * TAU, v = ((q + 1) / 16) * TAU, [X, Y] = camAxes(); glow(c.x + (X[0] * Math.cos(t) + Y[0] * Math.sin(t)) * r, y + (X[1] * Math.cos(t) + Y[1] * Math.sin(t)) * r, c.z + (X[2] * Math.cos(t) + Y[2] * Math.sin(t)) * r, c.x + (X[0] * Math.cos(v) + Y[0] * Math.sin(v)) * r, y + (X[1] * Math.cos(v) + Y[1] * Math.sin(v)) * r, c.z + (X[2] * Math.cos(v) + Y[2] * Math.sin(v)) * r, 0.05, [0.5, 1.5, 0.6], 0.9, 0.5); } })); for (let k = 0; k < list.length; k++) { snd.fx('pop'); burst(...top(list[k], 1.3), SPARK[1], 16, 2.6); turn(list[k], side); const p = pieces[list[k]]; p.y = 0.9; let v = 0; run(0.4, (_, dt) => { v -= 14 * dt; p.y = Math.max(0, p.y + v * dt); }).then(() => { p.y = 0; }); await wait(0.07); } },
    async geyser(src, list, side) { snd.fx('rumble'); for (const i of list) cells[i].base = -0.16; shake(0.15); await wait(0.24); await Promise.all(list.map(async (i, k) => { await wait(k * 0.07); const c = cells[i]; snd.fx('splash'); c.base = 0; c.v = 7.5; for (let q = 0; q < 22; q++) { const a = rand(0, TAU); droplet(c.x + Math.cos(a) * 0.5, -0.1, c.z + Math.sin(a) * 0.5, Math.cos(a) * rand(0.2, 0.9), rand(3.5, 6.5), Math.sin(a) * rand(0.2, 0.9), rand(0.02, 0.055), side ? JELLY : [0.45, 0.72, 0.8]); } wet(c.x, c.z, 1); turn(i, side); })); },
    async rockets(src, list, side) { await Promise.all(list.map(async (i, k) => { await wait(k * 0.08); const c = cells[i], g = col3(side); snd.fx('launch'); turn(i, side); await run(0.42, (u) => { const y = c.y + 0.6 + 2.6 * (1 - (1 - u) ** 2); glow(c.x, y, c.z, c.x, y - 0.5 * (1 - u), c.z, 0.09, g, 2, 1.2); }); firework(c.x, c.y + 3.2, c.z, side, 0.6); })); },
    async crush(src, list, side) { // everything is drawn inwards, then let go
      snd.fx('suck'); const s = cells[src], e = list.map((i) => pieces[i]), o = e.map((p) => [p.x, p.z]); run(0.36, () => { const a = rand(0, TAU), r = rand(1.4, 2); spark(s.x + Math.cos(a) * r, rand(0.1, 1), s.z + Math.sin(a) * r, -Math.cos(a) * r * 3, 0, -Math.sin(a) * r * 3, col3(side), 0.34, 0.035, { g: 0, drag: 0 }); }); await run(0.34, (u) => e.forEach((p, k) => { const v = u * u * 0.3; p.x = lerp(o[k][0], s.x, v); p.z = lerp(o[k][1], s.z, v); })); snd.fx('boom'); shake(0.3); flash(s.x, 1, s.z, SPARK[side][0], 2); ring(s.x, 0.2, s.z, 2.6, 0.5, col3(side), 0.12); e.forEach((p, k) => { [p.x, p.z] = o[k]; }); for (const i of list) turn(i, side); quake(src, 1.6); },
  };
  const DECK = { [SHARD]: ['bolt', 'wave', 'meteor', 'prism', 'spikes', 'freeze', 'resonate', 'plunge', 'vortex', 'comet', 'geyser', 'rockets', 'crush'], [BLOB]: ['bolt', 'wave', 'meteor', 'tendril', 'rain', 'bubble', 'plunge', 'vortex', 'comet', 'geyser', 'rockets', 'crush'] };
  const hand = { [SHARD]: [], [BLOB]: [] };
  const draw = (side) => { // shuffled like a deck, so you see them all before any repeats
    if (!hand[side].length) hand[side] = [...DECK[side]].map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map((v) => v[1]); return hand[side].pop(); };

  /** A firework: a hanging sphere of sparks with crackle. */
  function firework(x, y, z, side, size = 1) {
    const a = pick(SPARK[side]), b = pick(SPARK[side]), n = Math.round(80 * size) + 20; flash(x, y, z, a, 1.6 * size); snd.fx('burst');
    for (let k = 0; k < n; k++) { const u = rand(-1, 1), t = rand(0, TAU), r = Math.sqrt(1 - u * u), v = rand(3.9, 4.7) * size; spark(x, y, z, Math.cos(t) * r * v, u * v + 0.4, Math.sin(t) * r * v, k % 3 ? a : b, rand(1, 1.7), 0.034, { g: 1.0, drag: 1.7, len: 0.13, tw: k % 4 === 0 ? 1 : 0 }); }
    lights.push({ x, z, r: 6, col: a.map((v) => v * 0.4), k: 1.4 * size, life: 0.8, t: 0 });
  }

  // ---------------------------------------------------------------- camera
  // The camera lives in spherical coordinates around what it's looking at and is pulled towards the
  // current shot by a spring, so every change of view is a smooth move that can't cut through the board.
  const orbit = { yaw: 0, el: 0.86, zoom: 1, vy: 0, ve: 0, held: false, free: false };
  const cam = { yaw: 0.5, el: 0.35, d: 20, x: 0, y: 1, z: 0, fov: 0.62 }, camV = { yaw: 0, el: 0, d: 0, x: 0, y: 0, z: 0, fov: 0 };
  let shot = { name: 'title' }, stiff = 3, radius = 4.6, pad = { top: 0, bottom: 0 }, trauma = 0;
  const shake = (v) => { if (!calm) trauma = Math.min(0.8, trauma + v); };
  function fit() { // how far back must we be to see the whole board, between the bars?
    const fov = R.aspect < 0.8 ? 0.78 : 0.62, free = 1 - pad.top - pad.bottom, tv = Math.tan(fov / 2), th = tv * R.aspect, el = orbit.el;
    const wide = (radius + 0.1) / th + radius * 0.42 * Math.cos(el), tall = (radius * Math.sin(el) + 0.45) / (tv * free) + radius * 0.42 * Math.cos(el);
    const d = Math.max(wide, tall); return { fov, d, shift: (pad.top - pad.bottom) * tv * d * 0.55 / Math.max(0.5, Math.sin(el)) };
  }
  function target() {
    const f = fit();
    if (shot.name === 'title') { const w = R.aspect < 0.8; return { yaw: 0.40 + Math.sin(now * 0.05) * 0.32, el: 0.115 + Math.sin(now * 0.07) * 0.03, d: w ? 15 : 11.5, x: 0, y: 0.1, z: 0, fov: w ? 0.92 : 0.70, blur: R.theme.id === 'synthwave' ? 0.3 : 0.9 }; }
    if (shot.name === 'close') { const t = now - shot.t; return { yaw: shot.yaw + t * 0.42, el: 0.56, d: R.aspect < 0.8 ? 7.4 : 5.4, x: shot.x, y: 0.35, z: shot.z, fov: 0.62, blur: 2.0 }; }
    const aside = (pad.side || 0) * Math.tan(f.fov / 2) * R.aspect; // (a panel on the right pushes the view left)
    if (shot.name === 'rest') { const t = now - shot.t, tall = R.aspect < 0.9, yaw = Math.sin(t * 0.12) * 0.3, d = f.d * (tall ? 1.1 : 1), o = aside * d; return { yaw, el: 0.34, d, x: Math.cos(yaw) * o, y: tall ? -d * 0.17 : 0.8, z: -Math.sin(yaw) * o, fov: f.fov, blur: 0.4 }; }
    if (shot.name === 'win') { const t = now - shot.t; return { yaw: 0.12 + Math.sin(t * 0.22) * 0.38, el: 0.19, d: f.d * (R.aspect < 0.8 ? 0.9 : 0.98), x: 0, y: R.aspect < 0.8 ? 2.6 : 2.3, z: 0, fov: f.fov + 0.08, blur: 0.4 }; }
    if (shot.name === 'lose') { const t = now - shot.t; return { yaw: shot.yaw + t * 0.03, el: 0.30, d: f.d * 0.72, x: shot.x, y: 0.5, z: shot.z, fov: f.fov, blur: 1.6 }; }
    const s = f.shift, d = f.d * orbit.zoom * (aside ? 1.12 : 1), o = aside * d; return { yaw: orbit.yaw, el: orbit.el, d, x: -Math.sin(orbit.yaw) * s + Math.cos(orbit.yaw) * o, y: 0, z: -Math.cos(orbit.yaw) * s - Math.sin(orbit.yaw) * o, fov: f.fov, blur: 0.45 };
  }
  const go = (name, o = {}, k = 3) => { shot = { name, t: now, yaw: cam.yaw, x: 0, z: 0, ...o }; stiff = k; };
  function stepCamera(dt) {
    if (!orbit.held) { orbit.yaw += orbit.vy * dt; orbit.el = clamp(orbit.el + orbit.ve * dt, 0.32, 1.42); const k = Math.exp(-dt * 3.5); orbit.vy *= k; orbit.ve *= k; }
    const t = target(), hard = shot.name === 'play' && orbit.held ? 14 : stiff; if (shot.name === 'play') stiff = Math.min(9, stiff + dt * 2.5);
    for (const k of ['yaw', 'el', 'd', 'x', 'y', 'z', 'fov']) { let e = t[k] - cam[k]; if (k === 'yaw') e = Math.atan2(Math.sin(e), Math.cos(e)); camV[k] += (e * hard * hard - camV[k] * 2 * hard) * dt; cam[k] += camV[k] * dt; }
    S.blur = lerp(S.blur, t.blur, Math.min(1, dt * 3)); S.focus = cam.d; S.fov = cam.fov;
    trauma = Math.max(0, trauma - dt * 1.3); const q = trauma * trauma, n = (a) => Math.sin(real * a) * Math.sin(real * a * 0.61 + a);
    S.look = [cam.x + n(31) * q * 0.22, cam.y + n(37) * q * 0.22, cam.z + n(29) * q * 0.22]; S.roll = n(23) * q * 0.045;
    S.eye = [cam.x + Math.sin(cam.yaw) * Math.cos(cam.el) * cam.d, Math.max(cam.y + Math.sin(cam.el) * cam.d, 0.4), cam.z + Math.cos(cam.yaw) * Math.cos(cam.el) * cam.d];
  }
  const camAxes = () => { const z = norm([S.eye[0] - S.look[0], S.eye[1] - S.look[1], S.eye[2] - S.look[2]]), x = norm(cross([0, 1, 0], z)); return [x, cross(z, x)]; };

  // ---------------------------------------------------------------- filling the renderer's lists
  const frameDrops = [], frameChips = [];
  function crystalAt(p, k) {
    const c = p.set[k], a = c.yaw + p.turn + (c.orbit ? now * c.orbit : 0), g = cells[p.cell], y = height(p) + p.lift;
    let x = p.x + Math.cos(a) * c.off + p.wob[0] * 0.1, z = p.z + Math.sin(a) * c.off + p.wob[1] * 0.1, h = y - 0.03, tilt = c.lean + (p.wob[0] * Math.cos(a) + p.wob[1] * Math.sin(a)) * 0.12, spin = c.spin;
    if (c.whirl) { spin += now * c.whirl + p.turn; h += (c.hover + 0.025 * Math.sin(now * 1.7 + p.seed + k)) * (1 - p.sad); }
    if (c.bird) { spin += p.turn; if (p.fly) { const u = p.fly.t[k], o = 1 - smooth(u), head = Math.atan2(p.fly.fz, -p.fly.fx) - p.turn, da = Math.atan2(Math.sin(head - c.spin), Math.cos(head - c.spin)); if (u >= 1) c.spin = head; return [x + p.fly.fx * o, h + Math.sin(u * Math.PI) * p.fly.arc * 0.75, z + p.fly.fz * o, a, 0, spin + (u >= 1 ? 0 : da * clamp(u * 4)), g ? g.y : 0]; } }
    else if (p.fly) { const u = p.fly.t[k], e = smooth(u), o = 1 - e; x += p.fly.fx * o; z += p.fly.fz * o; h += Math.sin(u * Math.PI) * p.fly.arc * (1 + k * 0.05); tilt += Math.sin(u * Math.PI) * 2.6; spin += u * 9; }
    if (p.sad) { tilt += p.sad * (0.25 + 0.5 * hash(c.seed)); h -= p.sad * 0.1; }
    if (p.shiver) { x += Math.sin(real * 47 + k) * 0.012 * p.shiver; z += Math.cos(real * 53 + k) * 0.012 * p.shiver; }
    return [x, h, z, a, tilt, spin, g ? g.y : 0];
  }
  function build() {
    glowN = 0; let nc = 0, nj = 0, nd = 0, ns = 0; const C = L.crystals.data, J = L.jelly.data, D = L.drops.data, Z = L.splats.data, B = R.blobs;
    const splat = (x, z, r, st, cr, cg, cb, sh, dir, kind) => { if (ns >= L.splats.capacity) return; Z.set([x, z, r, st, cr, cg, cb, sh, dir ? SUN_XZ[0] : 1, dir ? SUN_XZ[1] : 0, kind, 0], ns++ * 12); };
    const gem = (x, y, z, r, q, col, gl, h, seed, clear, gy) => { if (nc >= L.crystals.capacity || r < 0.004) return; const i = nc++ * 16; C[i] = x; C[i + 1] = y; C[i + 2] = z; C[i + 3] = r; C[i + 4] = q[0]; C[i + 5] = q[1]; C[i + 6] = q[2]; C[i + 7] = q[3]; C[i + 8] = col[0]; C[i + 9] = col[1]; C[i + 10] = col[2]; C[i + 11] = gl; C[i + 12] = h; C[i + 13] = seed; C[i + 14] = clear; C[i + 15] = gy; };
    for (const c of cells) {
      const p = pieces[c.i], want = p ? 1 : 0, t = p ? TINT[p.side] : c.tint; for (let k = 0; k < 3; k++) c.tint[k] += (t[k] - c.tint[k]) * 0.2; c.amt += (want * c.wash - c.amt) * 0.14; c.mark += (c.markTo - c.mark) * 0.25; c.hot += (c.hotTo - c.hot) * 0.3;
      L.board.data.set([c.x, c.z, c.y, 1, ...c.tint, c.on ? Math.max(0, c.amt) : -1, c.kind + clamp(c.mark) * 0.985, c.hot, c.dot, c.rnd], c.i * 12);
    }
    for (const p of [...pieces, ...loose]) {
      if (!p) continue; const y = height(p), glowUp = 1 + p.glow * 0.5, live = 1 - 0.85 * p.sad;
      if (p.side === SHARD) {
        let mass = 0; const br = 0.10 + 0.04 * Math.sin(now * 1.3 + p.seed);
        p.set.forEach((c, k) => { const g = p.grow[k] * p.scale; mass += g / 6; if (g < 0.02) return; const [x, h, z, a, tilt, spin, gy] = crystalAt(p, k); gem(x, h, z, c.r * Math.min(1.1, 0.35 + 0.65 * g) * Math.min(1, g * 3), leanQuat(a, tilt, spin), c.col.map((v) => v * (1 - p.sad * 0.45)), (br + p.glow * 0.30) * live, (c.h * g) / Math.max(1e-6, c.r * Math.min(1.1, 0.35 + 0.65 * g)), c.seed, 0.5, p.fly ? -9 : gy + p.y + p.lift - 0.02); });
        const c1 = p.set[0].col, c2 = p.set[3].col, m = mass * live, hi = 1 / (1 + p.y * 1.4 + p.lift), [px, , pz] = p.fly ? crystalAt(p, 0) : [p.x, 0, p.z];
        splat(px, pz, 1.5, 1, POOL[0][0] * m * glowUp, POOL[0][1] * m * glowUp, POOL[0][2] * m * glowUp, 0, false, 0);
        splat(px + 0.42, pz + 0.5, 0.66, 1.5, (c1[0] * 0.8 + c2[0] * 0.2) * 0.9 * m * hi, (c1[1] * 0.8 + c2[1] * 0.2) * 0.9 * m * hi, (c1[2] * 0.8 + c2[2] * 0.2) * 0.9 * m * hi, 0, true, 1);
        splat(px + 0.18, pz + 0.21, 0.55, 1.35, 0, 0, 0, 1.15 * mass * hi, true, 0);
      } else {
        const i = p.slot, f = p.frost, lv = live; J[nj++ * 4] = i; const r = R0 * p.scale;
        B[i * 4] = p.x; B[i * 4 + 1] = y + p.lift; B[i * 4 + 2] = p.z; B[i * 4 + 3] = r;
        const b = (SLOTS + i) * 4; B[b] = p.lean[0]; B[b + 1] = p.lean[1]; B[b + 2] = p.sq * (0.95 + 0.02 * Math.sin(now * 1.9 + p.seed * 3)); B[b + 3] = p.glow * 0.9 + p.shiver * 0.8;
        const q = (SLOTS * 2 + i) * 4; B[q] = lerp(JELLY[0], 0.72, f) * (1 - p.sad * 0.5); B[q + 1] = lerp(JELLY[1], 0.90, f) * (1 - p.sad * 0.5); B[q + 2] = lerp(JELLY[2], 0.98, f) * (1 - p.sad * 0.35); B[q + 3] = p.link;
        const n1 = (SLOTS * 3 + i) * 4, n2 = (SLOTS * 4 + i) * 4, near = p.near || []; for (let k = 0; k < 6; k++) B[(k < 4 ? n1 + k : n2 + k - 4)] = near[k] && !near[k][1].dead ? near[k][1].slot : -1; B[n2 + 2] = p.nuc[0]; B[n2 + 3] = p.nuc[1];
        const hi = p.scale / (1 + p.y * 1.5 + p.lift); splat(p.x, p.z, 1.45, 1, POOL[1][0] * hi * lv * glowUp, POOL[1][1] * hi * lv * glowUp, POOL[1][2] * hi * lv * glowUp, 0, false, 0); splat(p.x + 0.36, p.z + 0.42, 0.52, 1.25, CAUSTIC[0] * hi * lv, CAUSTIC[1] * hi * lv, CAUSTIC[2] * hi * lv, 0, true, 1); splat(p.x + 0.16, p.z + 0.18, 0.62, 1.25, 0, 0, 0, 0.85 * hi, true, 0);
      }
    }
    for (let i = lights.length - 1; i >= 0; i--) { const l = lights[i]; const k = l.k * (1 - l.t / l.life) ** 2; splat(l.x, l.z, l.r, 1, l.col[0] * k, l.col[1] * k, l.col[2] * k, 0, false, 0); }
    for (const p of chips) { const s = 1 - smooth((p.t / p.life - 0.6) / 0.4); gem(p.x, p.y, p.z, p.r * s, leanQuat(p.a, p.b, p.a), p.col, 0.25, p.h, p.s, 0.2, -9); }
    for (const [x, y, z, r, h, col, yaw, lean] of frameChips) gem(x, y, z, r, leanQuat(yaw, lean, 0), col, 0.5, h, 1, 0.3, -9);
    const ball = (x, y, z, r, cr, cg, cb) => { if (nd < L.drops.capacity) D.set([x, y, z, r, cr, cg, cb, 0], nd++ * 8); };
    for (const p of drops) ball(p.x, p.y, p.z, p.r * (1 - smooth((p.t / p.life - 0.6) / 0.4)), ...p.col); for (const d of frameDrops) ball(...d);
    for (const p of sparks) { const f = 1 - p.t / p.life, tw = p.tw ? (Math.random() < 0.5 ? 1.8 : 0.1) : 1; glow(p.x, p.y, p.z, p.x - p.vx * p.len, p.y - p.vy * p.len, p.z - p.vz * p.len, p.size * (0.5 + 0.5 * f) * 2, p.col, f * f * tw * 1.3, p.soft); }
    // dust in the light, and the light itself
    for (const m of motes) { const x = m.x + Math.sin(now * 0.11 + m.s * 40) * 0.8, y = (m.y + now * 0.06 * (0.4 + m.s)) % 6, z = m.z + Math.cos(now * 0.09 + m.s * 70) * 0.8; glow(x, y, z, x, y, z, 0.014 + 0.014 * m.s, MOTE, 0.5 * Math.sin((y / 6) * Math.PI) * (0.5 + 0.5 * Math.sin(now * (0.5 + m.s) + m.s * 90)) * S.dim, 1); }
    for (let k = 0; k < 5; k++) { const x = -2.4 + k * 1.35, z = -1.2 + Math.sin(k * 2.1) * 1.4, w = 0.75 + 0.35 * hash(k); glow(x - 3.4, 6.6, z - 4.0, x + 0.4, -0.5, z + 0.5, w, SHAFT, (0.040 + 0.018 * Math.sin(now * 0.31 + k * 1.7)) * S.dim * shaftK, 0, 2); }
    N.crystals = nc; N.jelly = nj; N.drops = nd; N.splats = ns; N.glows = glowN; frameDrops.length = 0; frameChips.length = 0;
  }
  let shaftK = 1;

  // ---------------------------------------------------------------- the frame
  let real = 0, nightTo = 0, dimTo = 1, fadeTo = 1, satTo = 1.08, last = 0;
  function step(dtReal) {
    const d = Math.min(0.05, dtReal); real += d; if (hold > 0) { hold -= d; }
    rate += (rateTo - rate) * Math.min(1, d * 9); let dt = hold > 0 ? 0 : d * rate * fast; now += dt; S.time = now; S.scroll = ((S.scroll || 0) + (calm ? 0 : dt * 0.55)) % 1.4; const bt = calm ? 0 : beat(); S.beat = bt > (S.beat || 0) ? bt : (S.beat || 0) * Math.exp(-d * 5);
    glowN = 0; for (const e of [...queue]) if (e.e !== epoch && !e.always) e.x = true; else if (now >= e.t || e.e !== epoch) { e.x = true; e.fn(); } queue = queue.filter((e) => !e.x);
    // effects draw their glows straight into the list; keep them behind the frame's own
    const steps = Math.max(1, Math.ceil(dt / 0.0085)); if (dt > 0) for (let i = 0; i < steps; i++) { stepColumns(dt / steps); stepPieces(dt / steps); } stepParticles(dt);
    for (let i = lights.length - 1; i >= 0; i--) { lights[i].t += dt; if (lights[i].t > lights[i].life) lights.splice(i, 1); }
    stepCamera(d); S.dim += (dimTo - S.dim) * Math.min(1, d * 1.6); S.fade += (fadeTo - S.fade) * Math.min(1, d * 2.6); S.night += (nightTo - S.night) * Math.min(1, d * 1.7); S.sat += (satTo - S.sat) * Math.min(1, d * 1.5);
    hand2.length = 0; const g0 = L.glows.data; glowN = 0; for (let i = fx.length - 1; i >= 0; i--) if (!fx[i](dt)) fx.splice(i, 1); const kept = glowN; const save = g0.slice(0, kept * 12);
    build(); if (kept && glowN + kept <= L.glows.capacity) { g0.set(save, glowN * 12); N.glows = glowN += kept; }
    R.draw(S);
  }
  const hand2 = [];

  // ---------------------------------------------------------------- what the game asks for
  const api = {
    set calm(v) { calm = v; }, get shot() { return shot.name; },
    S, cells, orbit, cam, step, wait, TAKEOVERS, DECK,
    get now() { return now; },
    set sound(v) { snd = v || new Proxy({}, { get: () => () => {} }); }, set onCine(v) { onCine = v; }, set beat(v) { beat = v; }, set onTurn(v) { onTurn = v; }, set speed(v) { fast = v; }, get speed() { return fast; },
    set radius(v) { radius = v; }, set pad(v) { pad = v; }, set focusOn(i) { focus = i == null ? null : CELLS[i]; },
    view: go,
    /** Change worlds: the board and everything on it stay put. */
    theme(id) { R.setTheme(id); dress(); for (const p of [...pieces, ...loose]) if (p?.set) p.set = crystalSet(p.seed); },
    reset() { epoch++; queue.forEach((e) => { if (e.always) e.fn(); }); queue = []; fx.length = 0; rateTo = rate = 1; hold = 0; dimTo = 1; satTo = 1.08; nightTo = 0; shaftK = 1; focus = null; onCine(false); for (const p of [...pieces, ...loose]) if (p) drop(p); pieces.fill(null); loose.clear(); for (const c of cells) { c.markTo = 0; c.hotTo = 0; c.wash = 1; } },
    /** Raise a board (`on`: which cells exist) and set its pieces out; `quick` skips the show. */
    setBoard(on, owner, quick = false) {
      api.reset(); let far = 0;
      for (const c of cells) { c.on = on(c.i); c.base = c.on ? 0 : Math.hypot(c.x, c.z) > 3.2 ? -0.5 - c.rnd * 0.7 : -1.5; if (c.on) far = Math.max(far, Math.hypot(c.x, c.z)); if (quick) { c.y = c.base; c.v = 0; } }
      radius = far + 0.55;
      for (const c of cells) { const s = owner(c.i); if (s < 0) continue; const e = epoch, d = quick ? 0 : 0.5 + Math.hypot(c.x, c.z) * 0.06; at(d, () => { if (e === epoch) api.put(c.i, s, quick); }); }
    },
    put(i, s, quick) { if (pieces[i]) drop(pieces[i]); if (s < 0) { pieces[i] = null; return; } const p = pieces[i] = piece(s, i, { scale: quick || s === SHARD ? 1 : 0.05 }); if (quick) return; if (s === SHARD) { p.grow = p.set.map(() => 0); run(0.7, (u) => { p.grow = p.set.map((_, k) => back((u * 0.7 - k * 0.05) / 0.4)); }); } thump(i, 1); },
    owner: (i) => pieces[i]?.side ?? -1,
    /** Play a move and everything that follows from it. */
    async move({ from, to, step: st, flips, side, effect, plain = false }) {
      const e = epoch; for (const p of pieces) if (p) p.liftTo = 0; await travel(side, from, to, st); if (e !== epoch) return;
      if (flips.length) {
        const big = flips.length >= 4 && !plain, name = effect || draw(side); api.lastEffect = name; hold = calm ? 0 : Math.min(0.09, 0.03 + flips.length * 0.012);
        if (big && !calm) { rateTo = 0.34; go('close', { x: cells[to].x, z: cells[to].z, yaw: cam.yaw + 0.35 }, 5); onCine(true, name, flips.length); await wait(0.14); }
        const order = [...flips].sort((a, b) => Math.atan2(cells[a].z - cells[to].z, cells[a].x - cells[to].x) - Math.atan2(cells[b].z - cells[to].z, cells[b].x - cells[to].x));
        try { await TAKEOVERS[name](to, order, side); } catch (x) { if (e === epoch) console.error(name, x); } if (e !== epoch) return; // (a show cut short by a new game may trip over missing pieces)
        for (const i of flips) if (pieces[i]?.side !== side) { turn(i, side, 'soft'); } // (whatever the show did, the rules have the last word)
        await wait(big ? 0.32 : 0.22); if (e !== epoch) return; for (const i of flips) { cells[i].base = 0; if (pieces[i]) pieces[i].glowTo = 0; }
        if (big && !calm) { rateTo = 1; go('play', {}, 3.2); onCine(false); }
      } else await wait(0.1);
    },
    async fill(list, side) { const o = [...list].sort((a, b) => Math.hypot(...CELLS[a]) - Math.hypot(...CELLS[b])); for (const [k, i] of o.entries()) { api.put(i, side); snd.fill(k); await wait(Math.min(0.07, 1.2 / o.length)); } await wait(0.3); },
    /** Marks on the stone: kind 1 step, 2 leap, 3 chosen, 4 hint, 5 last move. */
    marks(map) { for (const c of cells) { const m = map.get(c.i); c.markTo = m ? m[1] ?? 1 : 0; if (m) c.kind = m[0]; c.hotTo = m?.[2] || 0; } },
    choose(i) { for (const p of pieces) if (p) { const on = p === pieces[i]; p.liftTo = on && p.side === SHARD ? 0.22 : on ? 0.05 : 0; p.glowTo = on ? 1.3 : 0; if (on) { p.turnV = 5; jiggle(p, 0, 0, 6); } } },
    fear(list) { const s = new Set(list); pieces.forEach((p, i) => { if (p) { p.shiver = s.has(i) ? 1 : 0; if (s.has(i)) p.glowTo = 0.5; else if (p.glowTo === 0.5) p.glowTo = 0; } }); },
    think(side) { pieces.forEach((p) => { if (p && p.side === side && Math.random() < 0.5) { if (p.side === SHARD) p.glow = Math.max(p.glow, 0.9); else jiggle(p, rand(-1.4, 1.4), rand(-1.4, 1.4), rand(-1, 1)); } }); },
    nudge(i) { const p = pieces[i]; if (p) { jiggle(p, rand(-5, 5), rand(-5, 5), 5); if (p.side === SHARD) p.turnV = 2; } },
    /** The end. kind: 'win' | 'lose' | 'draw'; side: who won. Resolves when it has had its moment. */
    async finale(kind, side) {
      const e = epoch, mine = pieces.map((p, i) => (p ? i : -1)).filter((i) => i >= 0), won = mine.filter((i) => kind === 'draw' || pieces[i].side === side), lost = mine.filter((i) => !won.includes(i));
      const cx = (kind === 'lose' ? lost : won).reduce((s, i, _, a) => [s[0] + CELLS[i][0] / a.length, s[1] + CELLS[i][1] / a.length], [0, 0]);
      go(kind === 'lose' ? 'lose' : 'win', { x: cx[0] * 0.5, z: cx[1] * 0.5 }, 1.7); shaftK = 0.25; if (kind !== 'lose') nightTo = kind === 'win' ? 1 : 0.8;
      if (kind === 'lose') { dimTo = 0.5; satTo = 0.72; }
      // the losing side's lights go out and its columns settle; the winners' rise into a hill
      lost.sort(() => Math.random() - 0.5).forEach((i, k) => at(0.4 + k * Math.min(0.09, 1.5 / lost.length), () => { const p = pieces[i]; if (!p) return; p.sadTo = 1; cells[i].wash = 0.12; cells[i].base = kind === 'lose' ? -0.12 : -0.2; snd.fx('out', k); }));
      won.forEach((i) => { const d = Math.hypot(...CELLS[i]); at(0.5 + d * 0.12, () => { cells[i].base = kind === 'win' ? 0.55 * Math.exp(-d * d * 0.06) : 0; cells[i].v += 2; }); });
      const waves = kind === 'lose' ? 1 : 4; for (let w = 0; w < waves; w++) won.forEach((i) => { const d = Math.hypot(...CELLS[i]); at(0.7 + w * 0.95 + d * 0.10, () => { const p = pieces[i]; if (!p) return; cells[i].v += 2.4; p.glow = 2; if (p.side === SHARD) p.turnV = 9; else p.sqv += 12; let v = 3.1; run(0.6, (_, dt) => { v -= 10.5 * dt; p.y = Math.max(0, p.y + v * dt); }).then(() => { p.y = 0; }); }); });
      if (kind === 'lose') { for (let k = 0; k < 90; k++) at(k * 0.04, () => { const a = rand(0, TAU), r = Math.sqrt(Math.random()) * 5; spark(Math.cos(a) * r, rand(3, 5.5), Math.sin(a) * r, rand(-0.1, 0.1), -0.5, rand(-0.1, 0.1), [0.30, 0.34, 0.42], 4.2, 0.02, { g: 0.05, drag: 0.1, len: 0 }); }); await wait(3.9); return; }
      const T = kind === 'draw' ? [0.8, 1.5, 2.3, 3] : [0.6, 0.95, 1.3, 1.9, 2.2, 2.55, 3.1, 3.4, 3.55, 3.7, 3.82, 3.94];
      T.forEach((t, k) => at(t, async () => { if (!won.length) return; const c = { x: rand(-3.6, 3.6), z: rand(-3.5, 0.5) }, s = kind === 'draw' ? k % 2 : side, g = pick(SPARK[s]), h = rand(2.4, 4.0), ox = rand(-0.5, 0.5); snd.fx('launch'); await run(0.55, (u) => { const v = 1 - (1 - u) ** 2, y = 0.8 + h * v, x = c.x + ox * v; glow(x, y, c.z, x - ox * 0.1, y - 0.7 * (1 - u) - 0.05, c.z, 0.08, g, 2.2, 1.3); if (Math.random() < 0.5) spark(x, y, c.z, rand(-0.2, 0.2), -0.6, rand(-0.2, 0.2), g, 0.4, 0.02); }); if (e === epoch) firework(c.x + ox, 0.8 + h, c.z, s, k > 8 ? 1.15 : 0.9); }));
      await wait(kind === 'draw' ? 4 : 5);
    },
    fade(v, now_) { fadeTo = v; if (now_) S.fade = v; },
    /** Which cell is under a point of the canvas (0..1 from the top left)? */
    hit(u, v) {
      const m = mul(perspective(S.fov, R.aspect, 0.3, 90), lookAt(S.eye, S.look, 0)), f = norm([S.look[0] - S.eye[0], S.look[1] - S.eye[1], S.look[2] - S.eye[2]]), x = norm(cross(f, [0, 1, 0])), y = cross(x, f), t = Math.tan(S.fov / 2), a = (u * 2 - 1) * t * R.aspect, b = (1 - v * 2) * t;
      const d = [f[0] + x[0] * a + y[0] * b, f[1] + x[1] * a + y[1] * b, f[2] + x[2] * a + y[2] * b]; let best = -1;
      // pieces stand tall: try their bodies first, then the stone
      let bd = 0.36, bt = 1e9; for (const c of cells) if (c.on && pieces[c.i]) { const o = [c.x - S.eye[0], c.y + 0.33 - S.eye[1], c.z - S.eye[2]], l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, k = (o[0] * d[0] + o[1] * d[1] + o[2] * d[2]) / l2, r = Math.hypot(o[0] - d[0] * k, o[1] - d[1] * k, o[2] - d[2] * k); if (r < bd && k < bt) { best = c.i; bt = k; } }
      const k = -S.eye[1] / d[1], gx = S.eye[0] + d[0] * k, gz = S.eye[2] + d[2] * k; let g = -1, gd = 0.56; if (d[1] < 0) for (const c of cells) if (c.on) { const r = Math.hypot(c.x - gx, c.z - gz); if (r < gd) { gd = r; g = c.i; } }
      if (best >= 0 && g >= 0 && g !== best && !pieces[g] && cells[g].markTo > 0 && k < bt * 1.02) return g; return best >= 0 ? best : g; },
    /** Where a cell is on screen (0..1 from the top left). */
    project(i, h = 0.2) { const m = mul(perspective(S.fov, R.aspect, 0.3, 90), lookAt(S.eye, S.look, 0)), x = CELLS[i][0], y = cells[i].y + h, z = CELLS[i][1], w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / w) * 0.5 + 0.5, 0.5 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * 0.5]; },
    /** The two pieces as pictures, for the scoreboard. */
    /** Pictures of the two pieces for the scoreboard. Borrows the stage for a moment and puts everything back. */
    portraits(size = 192) {
      const out = [], held = [...pieces], away = [...loose], bits_ = chips.splice(0), c = cells[30], at0 = [c.y, c.base]; pieces.fill(null); loose.clear(); c.y = c.base = 0;
      for (const s of [SHARD, BLOB]) { const p = pieces[30] = piece(s, 30); p.near = []; p.glow = 0.4; if (s === BLOB) p.nuc = [0.06, 0.12]; const bird = p.set?.[0].bird; if (bird) p.set[0].spin = -0.55; build(); N.drops = N.glows = 0; out.push(R.portrait({ ...S, eye: bird ? [0.3, 1.9, 2.8] : [0.3, 1.35, 3.1], look: [0, s ? 0.31 : 0.45, 0], fov: s ? 0.34 : bird ? 0.38 : 0.40, dim: 1, time: 1, night: 0, flash: [0, 0, 0] }, size)); drop(p); pieces[30] = null; }
      held.forEach((p, i) => { pieces[i] = p; }); away.forEach((p) => loose.add(p)); chips.push(...bits_); [c.y, c.base] = at0; build(); return out; },
  };
  return api;
}
