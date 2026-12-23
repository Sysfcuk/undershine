// The stage: everything that moves. It holds the pieces, the columns they stand on, particles, the
// camera and the clock, and turns them into the renderer's lists each frame.
import { SLOTS, CELLS, COORDS, GEMS, JELLY, LOOP, RINGOF, GAP } from './render.js';
import { WATER_Y } from './shaders.js';
import { LATTICE, bendAt, groundAt, nearest, light } from './everwild.js';
import { groundY, KINDS } from './glimmer.js';
import { clamp, lerp, smooth, smoother, leanQuat, hash, norm, cross, mul, perspective, lookAt } from './gl.js';

const TAU = Math.PI * 2, R0 = 0.46;
export const SHARD = 0, BLOB = 1;
let TINT, SPARK, MOTE, SHAFT, POOL, CAUSTIC, FLASH; // the theme's colours
const SUN_XZ = [0.64, 0.76]; // where shadows fall
const NEAR = CELLS.map(([x, z]) => CELLS.map((c, j) => [j, Math.hypot(c[0] - x, c[1] - z)]).filter(([, d]) => d > 0.1 && d < 1.1).map(([j]) => j));
const WRAPPED = CELLS.map(([x, z]) => CELLS.map((c, j) => j).filter((j) => { const [a, b] = nearest(CELLS[j], [x, z]), d = Math.hypot(a - x, b - z); return d > 0.1 && d < 1.1; })); // the same where there's no edge
const WORLDS = [[0.30, 0.72, 0.68], [0.86, 0.42, 0.26], [0.92, 0.80, 0.58], [0.46, 0.52, 0.95], [0.62, 0.80, 0.42], [0.80, 0.50, 0.70]]; // the planets round each sun
const pick = (a) => a[(Math.random() * a.length) | 0];
const rand = (a, b) => a + Math.random() * (b - a);
const back = (t) => { t = clamp(t); const c = 1.9; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }; // overshoots, then settles

export function createStage(R, { calm = false } = {}) {
  // calm: no camera shake, hit-stop or slow-motion close-ups
  const L = R.lists, N = R.counts;
  const dress = () => { ({ tint: TINT, spark: SPARK, mote: MOTE, shaft: SHAFT, pool: POOL, caustic: CAUSTIC, flash: FLASH } = R.theme); }; dress();
  const S = { time: 0, eye: [0, 9, 9], look: [0, 0, 0], roll: 0, fov: 0.62, dim: 1, flash: [0, 0, 0], flashAt: [0, 1, 0], focus: 12, blur: 1, bloom: 0.065, vig: 0.5, sat: 1.08, fade: 0, night: 0, hole: 0.19, inner: 1.05, reach: 1.4, feed: 0, share: 0.5, lit: 1, mid: [0, 0], anchor: [0, 0], bend: 0.118, mist: 0.66, lone: true, season: 0, day: 0.3, sky: light(0.3, 0, 0), ripples: new Float32Array(32) };
  let snd = new Proxy({}, { get: () => () => {} });
  let onCine = () => {}, beat = () => 0;

  // ---------------------------------------------------------------- the clock
  let now = 0, rate = 1, rateTo = 1, hold = 0, epoch = 0, fast = 1;
  let queue = [];
  const at = (s, fn) => { queue.push({ t: now + s, fn, e: epoch }); };
  const wait = (s) => new Promise((ok) => queue.push({ t: now + s, fn: ok, e: epoch, always: true }));
  const fx = []; // running effects: (dt) => still going?
  const run = (dur, fn) => new Promise((ok) => { let t = 0; const e = epoch; fx.push((dt) => { t += dt; if (e !== epoch) { ok(); return false; } fn(clamp(t / dur), dt); if (t < dur) return true; ok(); return false; }); });

  // Everwild: `mid` is the spot on the endless plane that you're looking at, and the board's cells are taken
  // to be whichever copies are nearest the `anchor`, so that everything round a move is in one piece.
  const wild = () => !!R.theme.wild, round = () => wild() && !S.lone, near_ = (i) => (round() ? WRAPPED : NEAR)[i];
  // Glimmerwood: strings of lights lie across the board, and the current runs along them.
  const glim = () => !!R.theme.glim, strings = { list: [], hot: new Map() }, ghosts = []; let litTo = 1, shareTo = -1, chase = null;
  let midTo = null, midV = [0, 0], moving = 0, sweep = null;
  const out = (x, z) => Math.hypot(x - S.anchor[0], z - S.anchor[1]);
  /** Take the board from round a different spot. Nothing looks any different: every copy is drawn. */
  function anchor(x, z) { S.anchor = round() ? [x, z] : [0, 0]; for (const c of cells) { const ox = c.x, oz = c.z; lay(c); const p = pieces[c.i]; if (p) { p.x += c.x - ox; p.z += c.z - oz; p.px = p.x; p.pz = p.z; } } }
  const rollTo = (x, z) => { if (round()) midTo = [x, z]; };

  // ---------------------------------------------------------------- columns
  const cells = CELLS.map(([x, z], i) => ({ i, x, z, off: 0, ang: 0, fall: 0, spin: 1, doom: 0, doomTo: 0, urge: 0, urgeTo: 0, y: -1.4, v: 0, base: -1.4, on: false, tint: [0, 0, 0], amt: 0, wash: 1, kind: 0, mark: 0, markTo: 0, hot: 0, hotTo: 0, dot: 1, rnd: hash(i * 5.7) }));
  const pos = (i) => [cells[i].x, cells[i].z], dist = (a, b) => Math.hypot(cells[a].x - cells[b].x, cells[a].z - cells[b].z);
  /** Put a cell where it belongs: in the hexagon, or on its ring. `off`: how far round it has turned, in places. */
  function lay(c) {
    const [r, k] = RINGOF[c.i], n = 6 * r;
    if (R.theme.rings) { c.ang = r ? ((k + c.off) / n) * TAU : 0; const d = r ? r + GAP : 0; c.x = Math.cos(c.ang) * d; c.z = Math.sin(c.ang) * d; return; }
    if (round() && !c.off) { [c.x, c.z] = nearest(CELLS[c.i], S.anchor); return; }
    const a = CELLS[c.i]; if (!c.off) { [c.x, c.z] = a; return; } const b = CELLS[LOOP[r][(k + Math.sign(c.off) + n) % n]], u = Math.abs(c.off); c.x = lerp(a[0], b[0], u); c.z = lerp(a[1], b[1], u);
  }
  cells.forEach(lay);
  const seat = (i) => { const p = pieces[i]; if (p) { p.x = cells[i].x; p.z = cells[i].z; } };
  const plunge = (r0, inner, f, dir) => { const s = clamp(f * 1.55 - 0.55 * clamp(r0 - inner), 0, 0.9995); return [r0 * Math.pow(1 - s, 0.6) + 0.015, dir * 1.7 * (1 / Math.sqrt(1 - s * 0.985) - 1)]; }; // (as in the shader)
  const thump = (i, v) => { cells[i].v -= v; };
  function stepColumns(dt) {
    for (const c of cells) { let n = 0; for (const j of near_(c.i)) if (cells[j].on) n += (cells[j].y - cells[j].base) - (c.y - c.base); c.f = c.on ? n * 55 : 0; }
    for (const c of cells) { c.v += (-(c.y - c.base) * 170 + c.f) * dt; c.v *= Math.exp(-dt * 9); c.y += c.v * dt; }
  }

  // ---------------------------------------------------------------- pieces
  const pieces = new Array(61).fill(null), loose = new Set(); // loose: leaving, or not yet arrived
  const slots = Array.from({ length: SLOTS }, (_, i) => SLOTS - 1 - i);
  function crystalSet(seed) {
    const c0 = (hash(seed * 3.1) * 5) | 0;
    // everwild: six clumps of blossom, or six arms of a snowflake (all that's kept here is their colour)
    if (wild()) return Array.from({ length: 6 }, (_, k) => ({ yaw: k * 1.2566, lean: 0, spin: 0, h: 0.8, r: 0.1, off: 0, c0, col: GEMS[(c0 + k) % 5], seed: hash(seed * 7 + k) * 9 + 0.01 }));
    if (glim()) { const kind = (hash(seed * 5.3) * KINDS) | 0; return Array.from({ length: 6 }, (_, k) => ({ yaw: k * 1.2566, lean: 0, spin: 0, h: 0.8, r: 0.1, off: 0, c0, kind, col: GEMS[(c0 + (k % 2 ? 2 : 0)) % 5], seed: hash(seed * 7 + k) * 9 + 0.01 })); }
    // inkfold: a single crane (the other five parts are only ever felt)
    if (R.theme.id === 'inkfold') return Array.from({ length: 6 }, (_, k) => ({ yaw: k * 1.2566, lean: 0, spin: -0.75 + (hash(seed) - 0.5) * 1.5, h: k ? 0 : 0.80, r: k ? 0 : 0.70, off: 0, bird: true, col: GEMS[(c0 + k) % 5], seed: hash(seed * 7 + k) * 9 + 0.01 }));
    // ringfall: a small sun, its worlds going round it on tilted orbits
    if (R.theme.rings) return Array.from({ length: 6 }, (_, k) => { const s = hash(seed * 7 + k), r = k ? 0.030 + 0.034 * s * (k > 4 ? 0.4 : 1) : 0.27 + 0.03 * hash(seed); return { yaw: k * 2.4 + hash(seed) * 6, lean: 0, spin: 0, h: r * 2, r, off: k ? 0.355 + 0.024 * k : 0, hover: k ? 0.36 - r : 0.09, orbit: k ? 2.3 / Math.sqrt(k + 1) : 0, incl: k ? 0.10 * (hash(seed + 3) - 0.3) + 0.03 * s : 0, ph: hash(seed) * 6, star: !k, col: k ? WORLDS[(k + ((seed * 10) | 0)) % 6] : GEMS[c0], seed: k ? s * 9 + 0.01 : 100 + hash(seed) * 60 }; });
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
    else { p.slot = slots.pop() ?? 0; p.lean = [0, 0]; p.lv = [0, 0]; p.sq = 1; p.sqv = 0; p.vx = p.vy = p.vz = 0; p.px = p.x; p.pz = p.z; p.link = 1; p.linkTo = 1; p.nuc = [0, 0]; p.nt = [0, 0]; p.frost = 0; p.stretch = 0; p.grow = Array(6).fill(1); p.yaw = p.yawTo = aside(seed); p.gait = 0; p.ph = 0; p.pitch = 0; }
    return p;
  }
  const aside = (s, dx = hash(s * 9.1) - 0.5) => (dx < 0 ? Math.PI : 0) + (hash(s * 4.7) - 0.5) * 0.9; // reindeer stand side-on, more or less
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
      if (glim()) p.yaw += Math.atan2(Math.sin(p.yawTo - p.yaw), Math.cos(p.yawTo - p.yaw)) * Math.min(1, dt * 7);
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
  const droplet = (x, y, z, vx, vy, vz, r, col = JELLY, life = 1.6) => { if (drops.length < (wild() ? 1500 : 600)) drops.push({ x, y, z, vx, vy, vz, r, col, life, t: 0, k: 0 }); };
  // petals, leaves and flakes: they drift rather than drop. kind: 1 petal, 3 leaf, 5 flake
  const flutter = (kind, x, y, z, vx, vy, vz, r, col, life = 2.4) => { if (drops.length < 1500) drops.push({ x, y, z, vx, vy, vz, r, col, life, t: 0, k: kind + 0.02 + Math.random() * 0.95 }); };
  const petals = (x, y, z, n, sp, cols, up = 1.2) => { for (let k = 0; k < n; k++) { const a = rand(0, TAU), v = rand(0.3, 1) * sp, leaf = Math.random() < 0.2; flutter(leaf ? 3 : 1, x + Math.cos(a) * 0.2, y + rand(-0.15, 0.25), z + Math.sin(a) * 0.2, Math.cos(a) * v, rand(0.2, 1) * up, Math.sin(a) * v, rand(0.035, 0.062), leaf ? [0.34, 0.58, 0.10] : pick(cols), rand(1.5, 3)); } };
  const flurry = (x, y, z, n, sp, up = 1) => { for (let k = 0; k < n; k++) { const a = rand(0, TAU), v = rand(0.3, 1) * sp; flutter(5, x + Math.cos(a) * 0.15, y + rand(-0.1, 0.3), z + Math.sin(a) * 0.15, Math.cos(a) * v, rand(0.2, 1) * up, Math.sin(a) * v, rand(0.022, 0.05), [0.95, 1.05, 1.2], rand(1.2, 2.4)); } };
  const puff = (x, y, z, n, sp) => { for (let k = 0; k < n; k++) { const a = rand(0, TAU), v = rand(0.4, 1) * sp; droplet(x, y, z, Math.cos(a) * v, rand(1, 2.6), Math.sin(a) * v, rand(0.02, 0.055), [0.85, 0.92, 1], 1.1); } };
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
    for (let i = sparks.length - 1; i >= 0; i--) { const p = sparks[i]; p.t += dt; if (p.t > p.life) { sparks[i] = sparks[sparks.length - 1]; sparks.pop(); continue; } const k = Math.exp(-dt * p.drag); p.vx *= k; p.vy = p.vy * k - p.g * dt; p.vz *= k; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < 0.02 && p.vy < 0 && (wild() || Math.hypot(p.x, p.z) < 4.6)) { p.y = 0.02; p.vy *= -0.4; } }
    for (let i = drops.length - 1; i >= 0; i--) { const p = drops[i]; p.t += dt; if (p.k) { const f = Math.exp(-dt * 2.2), g = 0.5 + 0.5 * Math.sin(now * 1.3 + p.x); p.vx = p.vx * f + (0.9 * g + Math.sin(now * 5 + p.k * 90) * 0.8) * dt; p.vz = p.vz * f + (0.4 * g + Math.cos(now * 4 + p.k * 70) * 0.8) * dt; p.vy = Math.max(-0.75, p.vy - 3.4 * dt); if (p.y < 0.05) { p.y = 0.05; p.vx *= 0.8; p.vz *= 0.8; p.vy = 0; } } else p.vy -= 11 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const land = wild() || Math.hypot(p.x, p.z) < 4.7; if (p.k) { if (p.t > p.life) { drops[i] = drops[drops.length - 1]; drops.pop(); } continue; }
      if (land && p.y < p.r * 0.4 && p.vy < 0) { p.y = p.r * 0.4; p.vy *= -0.15; p.vx *= 0.2; p.vz *= 0.2; p.t += dt * 3; } if (!land && p.y < WATER_Y) { if (p.r > 0.04) wet(p.x, p.z, 0.35); p.t = 99; } if (p.t > p.life) { drops[i] = drops[drops.length - 1]; drops.pop(); } }
    for (let i = chips.length - 1; i >= 0; i--) { const p = chips[i]; p.t += dt; p.vy -= 11 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.a += p.w * dt; p.b += p.w * 0.7 * dt; if (p.y < 0.03 && p.vy < 0 && (wild() || Math.hypot(p.x, p.z) < 4.7)) { p.y = 0.03; p.vy *= -0.38; p.vx *= 0.6; p.vz *= 0.6; p.w *= 0.5; } if (p.t > p.life || p.y < -1) { chips[i] = chips[chips.length - 1]; chips.pop(); } }
    for (let i = 0; i < 8; i++) if (S.ripples[i * 4 + 3] > 0) { S.ripples[i * 4 + 2] += dt; if (S.ripples[i * 4 + 2] > 5) S.ripples[i * 4 + 3] = 0; }
    const f = Math.exp(-dt * 5.5); S.flash = S.flash.map((v) => v * f);
  }

  // ---------------------------------------------------------------- moving a piece
  const height = (p) => (p.cell >= 0 && p.ride ? cells[p.cell].y : 0) + p.y;
  /** In the wood: a flower's light runs through the grass and a new one catches; a reindeer simply jumps. */
  async function walkOver(side, from, to, step, src, a, b, ux, uz) {
    const p = step ? piece(side, to) : src;
    if (side === SHARD) {
      const cols = p.set.map((s) => s.col.map((v) => v * 2)), px = -uz, pz = ux, wig = (u, k) => [lerp(a.x, b.x, u) + px * Math.sin(u * 9 + k * 2.1) * 0.10 * Math.sin(u * Math.PI), 0.06, lerp(a.z, b.z, u) + pz * Math.sin(u * 9 + k * 2.1) * 0.10 * Math.sin(u * Math.PI)];
      if (step) {
        src.glow = 1.6; jiggle(src, ux * 5, uz * 5); await run(0.30, (u) => { for (let k = 0; k < 3; k++) { const hd = smooth(u * 1.15 - k * 0.05), tl = Math.max(0, hd - 0.45), P = []; for (let q = 0; q <= 8; q++) P.push(wig(lerp(tl, hd, q / 8), k)); path(P, 0.05, k ? cols[k] : [0.2, 2.2, 0.6], 1.1); } });
        p.grow = p.grow.map(() => 0); loose.add(p); p.glow = 1.6; run(0.62, (u) => { p.grow = p.grow.map((_, k) => (k ? back((u * 0.62 - 0.12 - k * 0.055) / 0.24) : smooth(u * 3.4))); p.turn = (1 - smooth(u)) * -1.5; }).then(() => { p.grow = p.grow.map(() => 1); p.turn = 0; }); burst(b.x, b.y + 0.1, b.z, cols, 14, 1.7, { up: 0.6 }); await wait(0.16);
      } else { // it folds, flies, and opens again
        p.glow = 1.6; await run(0.14, (u) => { p.grow = p.grow.map((_, k) => 1 - (k ? 0.45 : 0.5) * smooth(u)); }); pieces[from] = null; loose.add(p); p.cell = -1; p.ride = 0; burst(a.x, a.y + 0.2, a.z, cols, 12, 1.6);
        await run(0.46, (u) => { p.x = lerp(a.x, b.x, u); p.z = lerp(a.z, b.z, u); p.y = lerp(a.y, b.y, u) + 4 * u * (1 - u) * 1.25; p.turn = u * TAU * 2; for (let k = 0; k < 3; k++) spark(p.x + rand(-0.1, 0.1), p.y + 0.3 + rand(-0.1, 0.1), p.z, rand(-0.4, 0.4), rand(-0.6, 0.2), rand(-0.4, 0.4), pick(cols), 0.55, 0.026, { g: 0.8 }); });
        run(0.34, (u) => { p.turn = (1 - smooth(u)) * -1.2; p.grow = p.grow.map((_, k) => lerp(k ? 0.55 : 0.5, 1, back(u))); }).then(() => { p.turn = 0; p.grow = p.grow.map(() => 1); }); burst(b.x, b.y + 0.3, b.z, cols, 18, 2.2, { up: 0.8 });
      }
    } else {
      const H = step ? 0.62 : 1.35, T = step ? 0.42 : 0.56, gold = SPARK[1], dir = Math.atan2(uz, ux); if (step) { p.scale = 0.55; p.scaleTo = 1; p.x = p.px = a.x; p.z = p.pz = a.z; p.yaw = src.yaw; loose.add(p); p.ride = 0; jiggle(src, -ux * 4, -uz * 4, 3); }
      p.yawTo = dir; p.stretch = -0.22; await wait(step ? 0.06 : 0.15); p.yaw = dir; if (!step) { pieces[from] = null; loose.add(p); p.cell = -1; p.ride = 0; thump(from, -1.2); } p.stretch = 0.10; burst(a.x, a.y + 0.08, a.z, gold, 8, 1.2);
      await run(T, (u) => { p.x = lerp(a.x, b.x, u); p.z = lerp(a.z, b.z, u); p.y = lerp(a.y, b.y, u) + 4 * u * (1 - u) * H; p.gait = Math.sin(Math.min(1, u * 1.25) * Math.PI) * 0.95; p.ph = lerp(-1.5, 2.2, u); p.pitch = Math.cos(u * Math.PI) * (step ? 0.38 : 0.55); if (Math.random() < 0.9) spark(p.x - ux * 0.25, p.y + rand(0.1, 0.5), p.z - uz * 0.25, -ux * 0.4 + rand(-0.2, 0.2), rand(-0.4, 0.2), -uz * 0.4 + rand(-0.2, 0.2), pick(gold), 0.7, 0.024, { g: 0.7, tw: 1 }); });
      p.gait = p.pitch = 0; p.stretch = 0; p.sqv -= step ? 5 : 9; p.yawTo = aside(p.seed, ux || 0.1); burst(b.x, b.y + 0.06, b.z, gold, step ? 9 : 18, step ? 1.4 : 2.1);
    }
    p.cell = to; p.ride = 1; p.y = 0; p.x = b.x; p.z = b.z; loose.delete(p); pieces[to] = p;
  }
  async function travel(side, from, to, step) {
    const src = pieces[from], a = cells[from], b = cells[to], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l;
    snd.move(side, step);
    if (glim()) await walkOver(side, from, to, step, src, a, b, ux, uz);
    else if (wild()) { // a seed on the wind, or a snowball; to leap, up come the roots and over it goes
      const p = step ? piece(side, to) : src, cols = src.set?.map((s) => s.col) || GEMS, w = side === BLOB;
      if (step) {
        p.grow = p.grow.map(() => 0); p.scale = p.scaleTo = 1; jiggle(src, ux * 6, uz * 6, 4); src.glow = 1;
        await run(0.36, (u) => { const e = smooth(u), x = lerp(a.x, b.x, e), z = lerp(a.z, b.z, e), y = lerp(a.y, b.y, e) + 0.12 + Math.sin(u * Math.PI) * (w ? 0.35 : 0.8); frameDrops.push([x, y, z, w ? 0.09 + 0.06 * u : 0.06, ...(w ? [0.9, 0.96, 1] : pick(cols))]); if (Math.random() < 0.7) (w ? flurry : petals)(x, y, z, 1, 0.4, w ? 0.3 : cols, 0.3); });
        loose.add(p); run(0.62, (u) => { p.grow = p.grow.map((_, k) => back((u * 0.62 - k * 0.045) / 0.36)); }).then(() => { p.grow = p.grow.map(() => 1); });
        thump(to, 1.4); (w ? puff(b.x, b.y + 0.1, b.z, 8, 1) : petals(b.x, b.y + 0.4, b.z, 9, 0.9, cols)); await wait(0.10);
      } else {
        if (w) p.stretch = -0.3; else run(0.13, (u) => { p.scale = p.scaleTo = 1 - 0.14 * smooth(u); }); await wait(0.13); pieces[from] = null; loose.add(p); p.cell = -1; p.ride = 0; p.scaleTo = 1; thump(from, -1); (w ? puff : (...q) => petals(...q, cols))(a.x, a.y + 0.2, a.z, 9, 1.1);
        const t0 = p.turn; await run(0.5, (u) => { const e = u; p.x = lerp(a.x, b.x, e); p.z = lerp(a.z, b.z, e); p.y = lerp(a.y, b.y, e) + 4 * u * (1 - u) * 1.25; p.turn = t0 + smooth(u) * TAU; if (w) p.stretch = 0.25 * Math.cos(u * Math.PI) ** 2; else p.wob = [-ux * 2.2 * Math.cos(u * Math.PI) * 0.14, -uz * 2.2 * Math.cos(u * Math.PI) * 0.14]; if (Math.random() < 0.8) (w ? flurry : petals)(p.x, p.y + 0.5, p.z, 1, 0.3, w ? 0.2 : cols, 0.2); }); p.turn = t0;
        (w ? puff(b.x, b.y + 0.1, b.z, 12, 1.5) : petals(b.x, b.y + 0.5, b.z, 14, 1.3, cols));
      }
      p.cell = to; p.ride = 1; p.y = 0; p.x = b.x; p.z = b.z; p.stretch = 0; loose.delete(p); pieces[to] = p; if (w) p.sqv -= 9; else jiggle(p, ux * 7, uz * 7);
    } else if (side === SHARD) {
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
    for (const j of near_(to)) if (pieces[j] && dist(j, to) < 1.2) { const c = cells[j]; jiggle(pieces[j], (c.x - b.x) * 3, (c.z - b.z) * 3, 1.5); }
    lights.push({ x: b.x, z: b.z, r: 2.4, col: TINT[side], k: 1.6, life: 0.5, t: 0 });
  }

  // ---------------------------------------------------------------- changing sides
  /** Swap the piece on a cell for the other side's. `how` flavours the moment itself. */
  function turn(i, side, how = 'burst') {
    const old = pieces[i], c = cells[i]; if (!old || old.side === side) return;
    const y = c.y;
    if (glim()) {
      const p = piece(side, i), few = how === 'soft' ? 0.5 : 1, cols = side ? SPARK[1] : p.set.map((s) => s.col.map((v) => v * 2.2)); p.glow = 1.8; pieces[i] = p; loose.add(old); const g = old.grow.slice(); run(0.20, (u) => { old.grow = g.map((v) => v * (1 - smooth(u))); }).then(() => drop(old));
      if (side === SHARD) { p.grow = p.grow.map(() => 0); run(0.66, (u) => { p.grow = p.grow.map((_, k) => (k ? back((u * 0.66 - 0.08 - k * 0.06) / 0.26) : smooth(u * 3.6))); p.turn = (1 - smooth(u)) * -2.4; }).then(() => { p.grow = p.grow.map(() => 1); p.turn = 0; }); }
      else { p.grow = p.grow.map(() => 0); let v = 3.4; p.ph = 0.4; run(0.62, (u, dt) => { p.grow = p.grow.map((_, k) => smooth((u * 0.62 - k * 0.03) / 0.22)); v -= 11 * dt; p.y = Math.max(0, p.y + v * dt); p.gait = p.y > 0.02 ? 0.8 : 0; p.pitch = clamp(v * 0.13, -0.4, 0.45); }).then(() => { p.grow = p.grow.map(() => 1); p.y = p.gait = p.pitch = 0; p.sqv -= 5; }); }
      burst(c.x, y + 0.45, c.z, cols, 24 * few, 2.8, { up: 0.8, g: 3 }); burst(c.x, y + 0.45, c.z, SPARK[1 - side], 8 * few, 1.6); if (how !== 'soft') ring(c.x, 0.08, c.z, 0.62, 0.4, cols[0], 0.05); flash(c.x, y + 0.7, c.z, FLASH[side], 1.1);
    } else if (wild()) {
      const p = piece(side, i); p.grow = p.grow.map(() => 0); p.glow = 1.4; pieces[i] = p; old.dead_ = true; loose.add(old); const g = old.grow.slice(); run(0.22, (u) => { old.grow = g.map((v) => v * (1 - smooth(u))); if (old.side === BLOB) old.scaleTo = 0; }).then(() => drop(old));
      run(0.72, (u) => { p.grow = p.grow.map((_, k) => back((u * 0.72 - k * 0.05) / 0.42)); }).then(() => { p.grow = p.grow.map(() => 1); }); const few = how === 'soft' ? 0.5 : 1;
      if (side === SHARD) { for (let k = 0; k < 9 * few; k++) { const a = rand(0, TAU), v = rand(0.6, 2); chip(c.x + Math.cos(a) * 0.1, y + rand(0.2, 0.7), c.z + Math.sin(a) * 0.1, Math.cos(a) * v, rand(1, 3), Math.sin(a) * v, rand(0.014, 0.03), rand(4, 7), [0.55, 0.85, 1]); } puff(c.x, y + 0.15, c.z, 8 * few, 1.3); petals(c.x, y + 0.6, c.z, 16 * few, 1.6, p.set.map((s) => s.col), 1.8); jiggle(p, rand(-5, 5), rand(-5, 5)); }
      else { petals(c.x, y + 0.6, c.z, 26 * few, 2, old.set.map((s) => s.col), 1.6); flurry(c.x, y + 0.5, c.z, 12 * few, 1.6, 1.8); puff(c.x, y + 0.1, c.z, 9 * few, 1.5); p.sqv = 9; }
      flash(c.x, y + 0.8, c.z, FLASH[side], 0.8);
    } else if (side === SHARD) { // jelly gives way as crystal erupts through it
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
    for (const j of near_(i)) if (pieces[j] && dist(i, j) < 1.2) jiggle(pieces[j], (cells[j].x - c.x) * 4, (cells[j].z - c.z) * 4);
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
  const path = (pts, w, col, k) => { for (let i = 1; i < pts.length; i++) glow(...pts[i - 1], ...pts[i], w, col, k, 1.3); };
  const top = (i, h = 0.5) => [cells[i].x, cells[i].y + h, cells[i].z];
  const quake = (i, v) => { for (const c of cells) if (c.on) { const d = dist(i, c.i); if (d < 4.6) at(d * 0.075, () => { c.v += v / (1 + d * 0.8); if (pieces[c.i]) jiggle(pieces[c.i], 0, 0, 2); }); } };

  // ---------------------------------------------------------------- takeovers
  // One is drawn at random for each capture. Every one has a wind-up, a strike and an aftermath, and
  // each piece turns at the moment it's struck.
  const TAKEOVERS = {
    async loop(src, list, side) { // a loop of fire lifts off one sun and comes down on the next
      pieces[src].glow = 3; await Promise.all(list.map(async (i, k) => { await wait(k * 0.09); const a = top(src, 0.4), b = top(i, 0.35), at_ = (u) => [lerp(a[0], b[0], u), lerp(a[1], b[1], u) + Math.sin(u * Math.PI) * 1.25, lerp(a[2], b[2], u)], g = col3(side); snd.fx('flare', k);
        run(0.85, (v) => { const head = smooth(v * 2.2), tail = smooth((v - 0.45) * 1.9), P = []; for (let q = 0; q <= 18; q++) { const p = at_(lerp(tail, head, q / 18)); P.push([p[0] + Math.sin(q * 1.3 + now * 19) * 0.03, p[1] + Math.cos(q * 1.7 + now * 17) * 0.03, p[2]]); } path(P, 0.10, g, 1.7 * (1 - v * 0.5)); path(P, 0.035, [2.6, 2.2, 1.6], 1.6 * (1 - v)); if (head < 1) spark(...P.at(-1), rand(-0.7, 0.7), rand(0, 1), rand(-0.7, 0.7), g, 0.6, 0.032, { g: 1 }); });
        await wait(0.40); burst(...b, SPARK[0], 18, 2.6); shake(0.12); turn(i, side); })); },
    async nova(src, list, side) { // it draws breath, and goes off
      const s = cells[src], p = pieces[src]; snd.fx('suck'); p.scaleTo = 0.55; await run(0.34, () => { const a = rand(0, TAU), r = rand(1, 1.7); spark(s.x + Math.cos(a) * r, rand(0, 1.2), s.z + Math.sin(a) * r, -Math.cos(a) * r * 3, 0, -Math.sin(a) * r * 3, col3(side), 0.32, 0.03, { g: 0, drag: 0 }); });
      p.scaleTo = 1; p.sv = 9; p.glow = 5; snd.fx('boom'); snd.fx('shine'); flash(s.x, 1.1, s.z, SPARK[side][0], 3); shake(0.35); quake(src, 2); const A = [[1, 0, 0, 0, 0, 1], [1, 0, 0, 0, 1, 0], [0, 0, 1, 0, 1, 0]], g = A.map(() => col3(side));
      run(0.75, (u) => { const r = 2.6 * (1 - (1 - u) ** 3); A.forEach((m, q) => { const P = []; for (let i = 0; i <= 36; i++) { const t = (i / 36) * TAU, c = Math.cos(t) * r, d = Math.sin(t) * r; P.push([s.x + m[0] * c + m[3] * d, Math.max(0.04, 0.4 + m[1] * c + m[4] * d), s.z + m[2] * c + m[5] * d]); } path(P, 0.10 * (1 - u * 0.6), g[q], (1 - u) * 1.8); }); }); burst(s.x, 0.6, s.z, SPARK[side], 60, 5.5, { up: 1, g: 1, life: 1 });
      const o = [...list].sort((a, b) => dist(src, a) - dist(src, b)); await wait(0.10); for (const i of o) { turn(i, side); await wait(0.035); } },
    async siphon(src, list, side) { // the void pulls the sun apart, and what's left of it goes dark
      const s = cells[src]; jiggle(pieces[src], 0, 0, 9); await Promise.all(list.map(async (i, k) => { await wait(k * 0.10); const p = pieces[i], c = cells[i], g = (p.set?.[0].col || JELLY).map((v) => v * 2.2), dx = s.x - c.x, dz = s.z - c.z; snd.fx('slurp'); snd.fx('siphon', k);
        await run(0.62, (u) => { p.scale = 1 - 0.75 * smooth(u); p.scaleTo = p.scale; p.sv = 0; p.turnV = 30 * u; const P = []; for (let q = 0; q <= 16; q++) { const v = q / 16, r = 1 - v, a = v * 3.4 + now * 3; if (v > u * 2.4) break; P.push([c.x + dx * v + Math.cos(a) * 0.34 * r * v * 3, c.y + 0.42 + Math.sin(v * Math.PI) * 0.34, c.z + dz * v + Math.sin(a) * 0.34 * r * v * 3]); } path(P, 0.13 * (1 - u * 0.4), g, 1.5 * Math.sin(Math.min(1, u * 1.2) * Math.PI) + 0.1); if (Math.random() < 0.7) spark(c.x, c.y + 0.4, c.z, dx * 2.2, 0.5, dz * 2.2, g, 0.4, 0.03, { g: 0, drag: 0.2 }); });
        pieces[src].glow = 1.6; shake(0.10); p.scale = 1; turn(i, side); })); },
    async warp(src, list, side) { // two things colliding far away: space itself rings
      const s = cells[src]; snd.fx('warp'); S.feedTo = 0.35; for (let w = 0; w < 3; w++) at(w * 0.17, () => { ring(s.x, 0.10 + w * 0.05, s.z, 5.4, 1.1, SPARK[side][w], 0.05); wet(s.x, s.z, 1.5); for (const c of cells) if (c.on) { const d = dist(src, c.i); at(d * 0.10, () => { c.v += (w % 2 ? -1 : 1) * 2.2 / (1 + d * 0.25); if (pieces[c.i]) jiggle(pieces[c.i], (c.x - s.x) * 2.2, (c.z - s.z) * 2.2, w % 2 ? -3 : 3); }); } });
      await wait(0.42); for (const i of list) { turn(i, side); await wait(0.07); } S.feedTo = 0; },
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
  Object.assign(TAKEOVERS, {
    // ------------ spring
    async petals(src, list, side) { // a storm of blossom winds out from the tree and round each of them
      const s = cells[src], cols = pieces[src].set?.map((q) => q.col) || GEMS; snd.fx('spin'); jiggle(pieces[src], 14, 9); for (const i of list) jiggle(pieces[i], rand(-6, 6), rand(-6, 6), 4);
      run(1.15, (u) => { for (let k = 0; k < 8; k++) { const a = u * 15 + (k / 8) * TAU, r = 0.35 + 1.5 * smooth(u * 1.4) + rand(-0.25, 0.25), y = 0.15 + rand(0, 1.3) * (1 - u * 0.4); flutter(Math.random() < 0.15 ? 3 : 1, s.x + Math.cos(a) * r, y, s.z + Math.sin(a) * r, -Math.sin(a) * 4.2, 0.7, Math.cos(a) * 4.2, rand(0.04, 0.075), pick(cols), rand(0.7, 1.6)); } for (let k = 0; k < 3; k++) { const a = u * 13 + k * 2.09, r = 0.4 + 1.3 * smooth(u * 1.4); glow(s.x + Math.cos(a) * r, 0.5, s.z + Math.sin(a) * r, s.x + Math.cos(a - 0.6) * r, 0.42, s.z + Math.sin(a - 0.6) * r, 0.10, [1.6, 0.7, 1.0], 0.8 * Math.sin(u * Math.PI), 0.4); } });
      await wait(0.34); for (const i of list) { turn(i, side); shake(0.06); await wait(0.09); } },
    async thaw(src, list, side) { // the sun comes out, just here
      const s = cells[src]; snd.fx('shine'); pieces[src].glow = 2; run(1.3, (u) => { const m = Math.sin(Math.min(1, u * 1.15) * Math.PI) * 0.9 + 0.01, [ax, ay, az] = S.sky.sun; glow(s.x + ax * 9, ay * 9, s.z + az * 9, s.x, 0.2, s.z, 0.95, [1.5, 1.1, 0.55], m * 0.6, 0.1); }); ring(s.x, 0.12, s.z, 1.9, 1.0, [1.9, 1.2, 0.3], 0.12);
      const e = list.map((i) => pieces[i]); await run(0.62, (u) => e.forEach((p, k) => { const c = cells[list[k]]; p.stretch = -0.45 * smooth(u); p.sadTo = 0.5; p.grow = p.grow.map(() => 1 - 0.55 * smooth(u)); if (Math.random() < 0.6) droplet(c.x + rand(-0.3, 0.3), c.y + rand(0.2, 0.8), c.z + rand(-0.3, 0.3), rand(-0.2, 0.2), 0, rand(-0.2, 0.2), rand(0.015, 0.035), [0.35, 0.7, 0.9], 0.8); }));
      for (const i of list) { snd.fx('splash'); wet(cells[i].x, cells[i].z, 1); turn(i, side); await wait(0.08); } },
    async vines(src, list, side) { // roots run under the turf and come up in flower
      snd.fx('rumble'); await Promise.all(list.map(async (i, k) => { await wait(k * 0.07); const a = cells[src], b = cells[i], px = -(b.z - a.z), pz = b.x - a.x, ph = rand(0, 6), at_ = (u) => { const w = Math.sin(u * 9 + ph) * 0.13 * Math.sin(u * Math.PI); return [lerp(a.x, b.x, u) + px * w, 0.07 + Math.abs(Math.sin(u * 7 + ph)) * 0.13 * Math.sin(u * Math.PI), lerp(a.z, b.z, u) + pz * w]; }, buds = [0.3, 0.45, 0.6, 0.75].map((u) => [u, pick(GEMS)]);
        const vine = (g, th) => { for (let q = 0; q < 34; q++) { const u = q / 33; if (u > g) break; frameDrops.push([...at_(u), lerp(0.055, 0.03, u) * th, 0.22, 0.42, 0.08]); } for (const [u, c] of buds) if (g > u + 0.05) { const p = at_(u); frameDrops.push([p[0], p[1] + 0.07, p[2], 0.10 * th * back((g - u - 0.05) * 5), ...c, 1.3]); } };
        await run(0.38, (u) => { vine(smooth(u) * 1.05, 1); if (Math.random() < 0.4) snd.fx('crack'); }); const p = pieces[i], c = cells[i]; run(0.30, (u) => { for (let v = 0; v < 2; v++) for (let q = 0; q < 16; q++) { const t = q / 16; if (t > u * 1.3) break; const w = t * 9 + v * Math.PI, r = 0.33 * (1 - t * 0.35); frameDrops.push([c.x + Math.cos(w) * r, c.y + t * 0.85, c.z + Math.sin(w) * r, 0.032, 0.25, 0.48, 0.09]); } }); p.shiver = 1; await wait(0.28); shake(0.08); turn(i, side); await run(0.5, (u) => vine(1.05, 1 - smooth(u))); })); },
    async rainbow(src, list, side) { // sun and rain together
      snd.fx('shine'); const C = [[2.2, 0.3, 0.3], [2.2, 1.0, 0.2], [2.0, 1.8, 0.2], [0.4, 1.9, 0.5], [0.3, 0.9, 2.2], [1.1, 0.4, 2.1]]; await Promise.all(list.map(async (i, k) => { await wait(k * 0.10); snd.fx('ring', k); const a = cells[src], b = cells[i], l = dist(src, i), arc = (u, r) => [lerp(a.x, b.x, u), 0.45 + Math.sin(u * Math.PI) * (1.15 + r) + 0.02, lerp(a.z, b.z, u)];
        run(1.05, (u) => { const head = smooth(u * 2.8), tail = smooth((u - 0.55) * 2.2); C.forEach((g, q) => { const P = []; for (let v = 0; v <= 14; v++) P.push(arc(lerp(tail, head, v / 14), (5 - q) * 0.058)); path(P, 0.052, g, 1.0); }); }); await wait(0.36); burst(b.x, 0.5, b.z, C, 16, 2.2); turn(i, side); })); },
    async butterflies(src, list, side) { // they lift off the tree in a cloud, and where they settle it's spring
      snd.fx('whoosh', 3); const s = cells[src], n = 11, fl = list.flatMap((i, k) => Array.from({ length: n }, () => ({ i, k, d: rand(0, 0.25), h: rand(0.7, 1.7), w: rand(-0.6, 0.6), ph: rand(0, 6), c: pick(GEMS), r: rand(0, 0.35), a: rand(0, 6) })));
      run(1.7, (u) => { for (const f of fl) { const c = cells[f.i], v = clamp((u * 1.7 - f.d - f.k * 0.05) / 0.75), e = smooth(v), gone = smooth((u - 0.72) / 0.28), px = -(c.z - s.z), pz = c.x - s.x, w = Math.sin(e * Math.PI) * f.w; if (v <= 0) continue; const x = lerp(s.x, c.x + Math.cos(f.a) * f.r, e) + px * w, z = lerp(s.z, c.z + Math.sin(f.a) * f.r, e) + pz * w, y = lerp(0.6, 0.55 + f.r, e) + Math.sin(e * Math.PI) * f.h * 0.8 + Math.sin(now * 9 + f.ph) * 0.05 + gone * 2.4, fold = 0.25 + 0.75 * Math.abs(Math.sin(now * 21 + f.ph)), [X, , ] = [camAxes()[0]]; for (const m of [-1, 1]) frameDrops.push([x + X[0] * m * 0.045 * fold, y, z + X[2] * m * 0.045 * fold, 0.055 * (0.55 + 0.45 * fold) * (1 - gone), ...f.c.map((q) => q * 1.15), 3.02 + (f.ph / 7)]); } });
      await wait(0.66); for (const i of list) { snd.fx('ring', 2); turn(i, side); await wait(0.08); } await wait(0.3); },
    // ------------ winter
    async blizzard(src, list, side) { // it comes in sideways
      snd.fx('spin'); snd.fx('freeze'); const s = cells[src], a = cam.yaw + 1.2, wx = Math.cos(a), wz = -Math.sin(a); shake(0.12);
      run(1.35, (u) => { const m = Math.sin(u * Math.PI); for (let k = 0; k < 13; k++) { const q = rand(-2.6, 2.6), h = rand(0.05, 1.9), t = rand(-3.2, 1); const x = s.x + wx * t - wz * q, z = s.z + wz * t + wx * q; spark(x, h, z, wx * 8, rand(-0.5, 0.2), wz * 8, [0.9, 1.0, 1.2], 0.42, 0.035 * m, { g: 0, drag: 0, len: 0.06 }); if (k < 5) flutter(5, x, h, z, wx * 6, 0.2, wz * 6, rand(0.03, 0.06), [1, 1.1, 1.25], 0.8); } for (const i of list) { const p = pieces[i]; if (p?.wv && p.side !== side) { p.wv[0] += wx * 2.4 * m; p.wv[1] += wz * 2.4 * m; if (Math.random() < 0.35) flutter(1, cells[i].x, cells[i].y + rand(0.4, 0.9), cells[i].z, wx * 5, 0.6, wz * 5, 0.05, pick(p.set).col, 1.3); } } });
      await wait(0.5); for (const i of [...list].sort((p, q) => (cells[p].x - cells[q].x) * wx + (cells[p].z - cells[q].z) * wz)) { turn(i, side); shake(0.05); await wait(0.10); } },
    async snowball(src, list, side) { // one snowball, getting bigger all the way round
      const o = [...list].sort((a, b) => Math.atan2(cells[a].z - cells[src].z, cells[a].x - cells[src].x) - Math.atan2(cells[b].z - cells[src].z, cells[b].x - cells[src].x)); let from = src, r = 0.13; snd.fx('rumble');
      for (const i of o) { const a = cells[from], b = cells[i], r0 = r, r1 = Math.min(0.42, r + 0.05); await run(from === src ? 0.26 : 0.19, (u) => { r = lerp(r0, r1, u); const x = lerp(a.x, b.x, u), z = lerp(a.z, b.z, u), y = lerp(a.y, b.y, u) + r * 0.92 + Math.abs(Math.sin(u * Math.PI)) * 0.18; frameDrops.push([x, y, z, r, 0.92, 0.97, 1.05]); for (let k = 0; k < 3; k++) { const t = now * 14 + k * 2.1; frameDrops.push([x + Math.cos(t) * r * 0.7, y + Math.sin(t) * r * 0.7, z + Math.sin(k * 2) * r * 0.5, r * 0.42, 0.80, 0.90, 1.02]); } if (Math.random() < 0.8) puff(x, y, z, 1, 0.8); }); snd.fx('smash'); shake(0.13); puff(b.x, b.y + 0.3, b.z, 12, 2); turn(i, side); from = i; }
      const c = cells[from]; puff(c.x, c.y + 0.4, c.z, 30, 2.8); flurry(c.x, 0.6, c.z, 20, 2.4, 2.4); snd.fx('boom'); },
    async icicles(src, list, side) { // they form in the air, hang there, and drop
      snd.fx('freeze'); await Promise.all(list.map(async (i, k) => { await wait(k * 0.07); const c = cells[i], n = 5, P = Array.from({ length: n }, (_, q) => [q ? Math.cos(q * 1.57) * 0.22 : 0, q ? Math.sin(q * 1.57) * 0.22 : 0, q ? 0.034 : 0.062, rand(8, 11), rand(0, 0.1)]), show = (y, g) => P.forEach(([x, z, r, h, d]) => frameChips.push([c.x + x, y + d + 0.3, c.z + z, r * g, h, [0.60, 0.88, 1.05], 0, Math.PI]));
        await run(0.42, (u) => { show(c.y + 2.3 + 0.1 * Math.sin(u * 9), back(u)); if (Math.random() < 0.5) flutter(5, c.x + rand(-0.3, 0.3), 2.2, c.z + rand(-0.3, 0.3), 0, 0, 0, 0.03, [1, 1.1, 1.2], 0.6); }); await run(0.17, (u) => show(c.y + lerp(2.3, 0.25, u * u), 1)); snd.fx('smash'); shake(0.15); quake(i, 0.8); for (let q = 0; q < 8; q++) chip(c.x, c.y + 0.2, c.z, rand(-2, 2), rand(1.5, 3.5), rand(-2, 2), rand(0.014, 0.03), rand(4, 7), [0.65, 0.9, 1.05]); turn(i, side); })); },
    async aurora(src, list, side) { // a curtain of light comes down and brushes over them
      const s = cells[src], [X] = camAxes(); snd.fx('siphon', 2); snd.fx('shine'); const was = nightTo; nightTo = Math.max(nightTo, 0.62); run(1.9, (u) => { const m = Math.sin(u * Math.PI); for (let b = 0; b < 3; b++) for (let q = 0; q < 24; q++) { const v = q / 23 - 0.5, w = Math.sin(v * 9 + now * 2.2 + b * 2) * 0.35 + (b - 1) * 0.55, x = s.x + X[0] * v * 4.6 - X[2] * w, z = s.z + X[2] * v * 4.6 + X[0] * w, g = 0.5 + 0.5 * Math.sin(v * 14 + now * 3 + b), lo = lerp(3, 0.15, smooth(u * 2.4)); glow(x, lo + 0.1, z, x, lo + 1.3 + g * 0.9, z, 0.15, b === 1 ? [0.5, 0.35, 1.7] : [0.15, 1.7, 0.95], 0.34 * m * (0.35 + g) * (1 - Math.abs(v) * 1.5), 0.15); } }).then(() => { if (nightTo === Math.max(was, 0.62)) nightTo = was; });
      await wait(0.62); for (const i of list) { snd.fx('ring', 1); turn(i, side); await wait(0.11); } },
    async frostbite(src, list, side) { // hoarfrost races over the ground and up the trunk
      snd.fx('freeze'); await Promise.all(list.map(async (i, k) => { await wait(k * 0.05); const a = cells[src], b = cells[i], yaw = Math.atan2(b.z - a.z, b.x - a.x); for (let q = 0; q < 7; q++) { const u = (q + 1) / 7.5; for (const m of [-1, 0, 1]) { const x = lerp(a.x, b.x, u) - Math.sin(yaw) * m * 0.10 * (1 + q * 0.2) + rand(-0.04, 0.04), z = lerp(a.z, b.z, u) + Math.cos(yaw) * m * 0.10 * (1 + q * 0.2) + rand(-0.04, 0.04), h = rand(5, 9), r = rand(0.018, 0.034), ln = m * 0.5; run(1.1, (v) => { const g = v < 0.16 ? back(v / 0.16) : 1 - smooth((v - 0.6) / 0.4); if (g > 0.01) frameChips.push([x, a.y - 0.02, z, r * g, h, [0.62, 0.88, 1.05], yaw + Math.PI / 2, ln]); }); } if (q % 2) snd.fx('crack'); await wait(0.028); } if (pieces[i]) pieces[i].shiver = 1; await wait(0.1); shake(0.08); turn(i, side); })); },
  });
  // ---------------------------------------------------------------- the wood's own
  const hue = (h, k = 1) => [0, 2 / 3, 1 / 3].map((o) => { const v = clamp(Math.abs((((h + o) % 1) + 1) % 1 * 6 - 3) - 1); return (v * v * 2.3 + 0.12) * k; });
  const flat3 = (c, y) => { const [X, Y] = camAxes(); return (u, v) => [c.x + X[0] * u + Y[0] * v, y + X[1] * u + Y[1] * v, c.z + X[2] * u + Y[2] * v]; };
  /** The current: it leaves `to` along every string at once, and everything it passes changes hands. */
  async function current(to, runs, flips, side) {
    const cols = side ? [[2.6, 1.8, 0.9], [2.6, 2.3, 1.7]] : [[2.7, 0.6, 1.9], [1.3, 0.8, 2.8]], left = new Set(flips), long = Math.max(...runs.map((r) => r.length)), each = Math.max(0.055, Math.min(0.12, 1.5 / long)); snd.fx('zap'); flash(cells[to].x, 0.8, cells[to].z, FLASH[side], 1.6);
    await Promise.all(runs.map(async (r) => { const P = [to, ...r].map((i) => [cells[i].x, 0.10, cells[i].z]), last = r.findLastIndex((i) => flips.includes(i)); if (last < 0) return; const n = last + 1, spot = (u) => { const k = Math.min(P.length - 1.001, Math.max(0, u)), i = Math.floor(k); return P[i].map((v, q) => lerp(v, P[i + 1][q], k - i)); }; let hit = 0;
      await run(n * each, (u) => { const hd = u * n, S_ = []; for (let q = 0; q <= 12; q++) { const p = spot(hd - (q / 12) * 2.6); S_.push([p[0] + rand(-0.03, 0.03), p[1] + rand(0, 0.06), p[2] + rand(-0.03, 0.03)]); } path(S_, 0.10, cols[0], 1.5); path(S_, 0.035, [2.6, 2.6, 2.6], 1.3); const h = spot(hd); glow(...h, ...h, 0.55, cols[1], 1.1, 0.6); if (r.length === long) chase = [h[0], h[2]];
        for (let k = 0; k < 2; k++) spark(h[0], h[1], h[2], rand(-1.6, 1.6), rand(0.4, 2.6), rand(-1.6, 1.6), pick(cols), 0.5, 0.026); lights.push({ x: h[0], z: h[2], r: 1.7, col: FLASH[side], k: 0.13, life: 0.35, t: 0 });
        while (hit < n && hd >= hit + 0.85) { const i = r[hit++]; if (left.delete(i)) { snd.fx('ring', hit); turn(i, side, long > 5 ? 'wire' : 'burst'); shake(0.05); } else if (pieces[i]) { pieces[i].glow = 1.4; jiggle(pieces[i], 0, 0, 3); } } }); }));
    for (const i of left) turn(i, side, 'soft'); chase = null;
  }
  Object.assign(TAKEOVERS, {
    async mistletoe(src, list, side) { // a sprig comes down on a thread, and nobody can resist
      snd.fx('shine'); await Promise.all(list.map(async (i, k) => { await wait(k * 0.10); const c = cells[i], G = [0.25, 2.1, 0.55], leaf = (at, a, l) => { const P = []; for (let j = 0; j <= 8; j++) { const t = (j / 8) * TAU, e = l * 0.5 * (1 + Math.cos(t)), o = Math.sin(t) * l * 0.17; P.push(at(Math.cos(a) * e - Math.sin(a) * o, Math.sin(a) * e + Math.cos(a) * o)); } path(P, 0.036, G, 1); };
        run(1.25, (u) => { const y = c.y + 1.18 + 3.4 * (1 - back(u * 2.6)) + 4 * smooth((u - 0.72) / 0.28), m = 1 - smooth((u - 0.8) / 0.2), sw = Math.sin(now * 5 + k) * 0.10, at = flat3({ x: c.x + sw, z: c.z }, y); if (m < 0.02) return; path([at(0, 3), at(0, 0.05)], 0.018, [1.4, 1.3, 1.1], 0.5 * m); for (const [a, l] of [[-0.35, 0.42], [3.5, 0.42], [-1.05, 0.40], [4.2, 0.40]]) leaf(at, a + sw, l); for (const [a, b] of [[0.06, -0.06], [-0.07, -0.05], [0, -0.15]]) { const p = at(a, b); glow(...p, ...p, 0.10, [2.2, 2.1, 1.9], 1.1, 1.4); } });
        await wait(0.46); snd.fx('ring', 2 + k); run(0.85, (u) => { for (let q = 0; q < 3; q++) { const at = flat3({ x: c.x + (q - 1) * 0.22, z: c.z }, c.y + 0.7 + u * (0.7 + q * 0.25)), s = 0.10 * back(u * 4) * (1 + q * 0.2), P = []; for (let j = 0; j <= 12; j++) { const t = (j / 12) * TAU; P.push(at(s * Math.sin(t) ** 3, s * (0.81 * Math.cos(t) - 0.31 * Math.cos(2 * t) - 0.13 * Math.cos(3 * t)))); } path(P, 0.03, [2.7, 0.35, 0.9], (1 - u) * 1.4); } }); turn(i, side); shake(0.05); })); await wait(0.35); },
    async ribbons(src, list, side) { // a curtain of ribbons blows in, winds itself round them and pulls tight
      snd.fx('spin'); await Promise.all(list.map(async (i, k) => { await wait(k * 0.07); const c = cells[i]; run(1.0, (u) => { const grip = smooth((u - 0.30) / 0.28), m = Math.min(1, u * 6) * (1 - smooth((u - 0.68) / 0.32)); for (let b = 0; b < 7; b++) { const P = [], r = lerp(0.62, 0.16, grip) + 0.6 * smooth((u - 0.62) / 0.3), a0 = (b / 7) * TAU + u * 7; for (let q = 0; q <= 9; q++) { const v = q / 9, a = a0 + v * (0.5 + 2.6 * grip) + 0.2 * Math.sin(v * 7 + now * 6 + b); P.push([c.x + Math.cos(a) * r, c.y + 0.05 + v * 1.25, c.z + Math.sin(a) * r]); } for (let q = 1; q < P.length; q++) glow(...P[q - 1], ...P[q], 0.055, hue(b / 7 + q * 0.05 - now * 0.5), 1.1 * m, 1.1); } });
        await wait(0.56); snd.fx('pop'); burst(c.x, c.y + 0.5, c.z, [0, 1, 2, 3, 4].map((q) => hue(q / 5)), 26, 2.8); turn(i, side); shake(0.07); })); },
    async spiral(src, list, side) { // neon unwinds across the grass
      const s = cells[src], spin = 7.5; snd.fx('whoosh', 2); run(1.35, (u) => { const m = 1 - smooth((u - 0.6) / 0.4), R_ = 2.7 * smooth(u * 1.5); for (let arm = 0; arm < 3; arm++) { const P = []; for (let q = 0; q <= 26; q++) { const v = q / 26, r = v * R_, a = v * 6.5 - now * spin + arm * 2.094; P.push([s.x + Math.cos(a) * r, 0.10 + 0.25 * Math.sin(v * Math.PI) * m, s.z + Math.sin(a) * r]); } for (let q = 1; q < P.length; q++) glow(...P[q - 1], ...P[q], 0.075, side ? SPARK[1][arm] : GEMS[(arm * 2) % 5].map((v) => v * 2.3), 1.15 * m, 1.2); } });
      await wait(0.42); for (const i of list) { snd.fx('ring', 1); turn(i, side); shake(0.05); await wait(0.07); } },
    async sign(src, list, side) { // a neon sign buzzes, stutters, catches
      await Promise.all(list.map(async (i, k) => { await wait(k * 0.09); const c = cells[i], col = side ? [2.6, 1.7, 0.6] : pick(GEMS).map((v) => v * 2.4), n = 5; let on = 0; snd.fx('zap'); await run(0.52, (u) => { on = Math.random() < 0.18 + u * u * 1.1 ? 1 : 0.07; const at = flat3(c, c.y + 0.52), P = [], Q = []; for (let q = 0; q <= n * 2; q++) { const a = (q / (n * 2)) * TAU + Math.PI / 2, r = q % 2 ? 0.27 : 0.62; P.push(at(Math.cos(a) * r, Math.sin(a) * r)); Q.push(at(Math.cos(a) * r * 1.22, Math.sin(a) * r * 1.22)); } path(P, 0.05, col, 1.5 * on); path(Q, 0.035, hue(k * 0.2 + 0.55), 1.1 * on); });
        run(0.42, (u) => { const at = flat3(c, c.y + 0.52), P = [], g = 1 + u * 0.9; for (let q = 0; q <= n * 2; q++) { const a = (q / (n * 2)) * TAU + Math.PI / 2, r = (q % 2 ? 0.27 : 0.62) * g; P.push(at(Math.cos(a) * r, Math.sin(a) * r)); } path(P, 0.06, col, (1 - u) * 2.4); }); snd.fx('shine'); turn(i, side); shake(0.08); })); },
    async blackout(src, list, side) { // every light in the wood goes out. Then, one by one…
      snd.fx('suck'); litTo = 0; const was = dimTo; dimTo = 0.16; for (let k = 0; k < 9; k++) { const a = rand(0, TAU); spark(cells[src].x, 0.5, cells[src].z, Math.cos(a) * 2, rand(1, 3), Math.sin(a) * 2, [2.4, 2, 1.4], 0.7, 0.03); } await wait(0.62);
      for (const [k, i] of list.entries()) { const c = cells[i]; snd.fx('ring', k); lights.push({ x: c.x, z: c.z, r: 2.6, col: TINT[side], k: 3, life: 0.7, t: 0 }); glow(c.x, 0.5, c.z, c.x, 0.5, c.z, 1.2, FLASH[side], 1.5, 0.4); turn(i, side); await wait(0.14); } await wait(0.12); litTo = 1; dimTo = was; S.lit = 0.6; S.dim = Math.max(S.dim, 0.8); snd.fx('boom'); wet(cells[src].x, cells[src].z, 2); quake(src, 1.6); shake(0.15); },
    async baubles(src, list, side) { // glass baubles, tossed; they don't bounce for long
      const s = cells[src]; await Promise.all(list.map(async (i, k) => { await wait(k * 0.08); const c = cells[i], g = side ? pick([[1, 0.62, 0.16], [1, 0.12, 0.10], [0.95, 0.85, 0.7]]) : pick(GEMS), mx = lerp(s.x, c.x, 0.55), mz = lerp(s.z, c.z, 0.55), r = 0.17, ball = (x, y, z) => { frameDrops.push([x, y + r, z, r, ...g]); frameDrops.push([x, y + r * 2.05, z, 0.045, 0.9, 0.7, 0.3]); }; snd.fx('whoosh', k); await run(0.30, (u) => ball(lerp(s.x, mx, u), 0.5 * (1 - u) + 4 * u * (1 - u) * 1.0, lerp(s.z, mz, u))); snd.fx('ring', 3); burst(mx, 0.08, mz, [g.map((v) => v * 2)], 5, 1); await run(0.24, (u) => ball(lerp(mx, c.x, u), 0.35 * u + 4 * u * (1 - u) * 0.5, lerp(mz, c.z, u)));
        snd.fx('smash'); shatter(c.x, c.y + 0.4, c.z, 12, 2.6, [g, g.map((v) => v * 0.6), [0.9, 0.9, 1]]); turn(i, side); shake(0.1); })); },
    async stampede(src, list, side) { // the rest of the herd comes through
      const s = cells[src], mx = list.reduce((t, i) => t + cells[i].x, 0) / list.length - s.x, mz = list.reduce((t, i) => t + cells[i].z, 0) / list.length - s.z, a = Math.hypot(mx, mz) > 0.2 ? Math.atan2(mz, mx) : cam.yaw * -1, dx = Math.cos(a), dz = Math.sin(a), herd = Array.from({ length: 9 }, (_, k) => ({ d: -k * 0.42 - rand(0, 0.3), o: ((k * 5) % 9 - 4) * 0.36, s: rand(0.8, 1.1), ph: rand(0, 6), sd: rand(0, 1) })), D = 1.45, far = 9.5; snd.fx('rumble'); let front = -9; const due = new Set(list), along = (i) => (cells[i].x - s.x) * dx + (cells[i].z - s.z) * dz;
      await run(D, (u) => { front = -4.2 + u * far; shake(0.012); for (const h of herd) { const t = front + h.d * 1.0 + 0.4, x = s.x + dx * t - dz * h.o, z = s.z + dz * t + dx * h.o, k = clamp((t + 4.4) * 1.2) * clamp((4.9 - t) * 1.2), hop = Math.abs(Math.sin(now * 8 + h.ph)); if (k < 0.02) continue; ghosts.push({ x, y: 0.05 + hop * 0.22, z, scale: h.s * 1.06, yaw: a, seed: h.sd, ph: now * 16 + h.ph, gait: 0.95, pitch: Math.cos(now * 8 + h.ph) * 0.10, fade: 0.75 * k }); if (Math.random() < 0.5) spark(x, 0.1, z, -dx + rand(-0.6, 0.6), rand(0.3, 1.4), -dz + rand(-0.6, 0.6), pick(SPARK[1]), 0.55, 0.024); }
        for (const i of due) if (front > along(i)) { due.delete(i); snd.fx('ring', list.length - due.size); turn(i, side); cells[i].v -= 1.5; } }); },
    async flake(src, list, side) { // a great snowflake of light, turning as it comes down
      snd.fx('freeze'); await Promise.all(list.map(async (i, k) => { await wait(k * 0.10); const c = cells[i], W_ = [1.9, 2.1, 2.6], draw_ = (y, r, a0, m) => { for (let q = 0; q < 6; q++) { const a = a0 + (q / 6) * TAU, at = (u, o) => [c.x + (Math.cos(a) * u - Math.sin(a) * o) * r, y, c.z + (Math.sin(a) * u + Math.cos(a) * o) * r]; glow(...at(0, 0), ...at(1, 0), 0.05, W_, m, 1.3); for (const o of [1, -1]) { glow(...at(0.5, 0), ...at(0.74, 0.24 * o), 0.042, W_, m, 1.2); glow(...at(0.74, 0), ...at(0.92, 0.18 * o), 0.036, W_, m, 1.2); } } };
        await run(0.46, (u) => { draw_(c.y + 0.12 + 3 * (1 - u * u), 0.72, u * 5, 0.3 + u); if (Math.random() < 0.6) spark(c.x + rand(-0.6, 0.6), c.y + 3 * (1 - u * u), c.z + rand(-0.6, 0.6), 0, 0.2, 0, W_, 0.6, 0.02, { g: 0.6, tw: 1 }); }); snd.fx('smash'); run(0.7, (u) => draw_(c.y + 0.10, 0.72 * (1 + u * 0.35), 5 + u * 0.5, (1 - u) * 1.8)); burst(c.x, c.y + 0.2, c.z, [W_], 18, 2.6); quake(i, 0.7); shake(0.12); turn(i, side); })); },
    async lasso(src, list, side) { // a string of fairy lights is thrown, loops over, and is pulled in
      await Promise.all(list.map(async (i, k) => { await wait(k * 0.08); const s = cells[src], c = cells[i], C = [[2.6, 1.7, 0.8], [2.6, 0.5, 0.4], [0.7, 2.2, 0.8], [0.6, 1.1, 2.7]]; snd.fx('whoosh', k); run(1.0, (u) => { const reach = smooth(u * 3.4), grip = smooth((u - 0.32) / 0.25), m = 1 - smooth((u - 0.7) / 0.3), r = lerp(0.62, 0.20, grip), pt = (v) => { if (v < 0.35) { const w = v / 0.35; return [lerp(s.x, c.x, w * reach), 0.75 + Math.sin(w * Math.PI) * 0.55 * (1 - grip * 0.8), lerp(s.z, c.z, w * reach)]; } const w = (v - 0.35) / 0.65, a = w * TAU * 3 + now * 7; return [c.x + Math.cos(a) * r * reach, c.y + lerp(1.0, 0.12, w), c.z + Math.sin(a) * r * reach]; }; let o = null; for (let q = 0; q < 34; q++) { const p = pt(q / 33); if (o) glow(...o, ...p, 0.016, [1, 0.8, 0.5], 0.5 * m, 1); if (q % 1 === 0) glow(...p, ...p, 0.075, C[q % 4], (0.7 + 0.5 * Math.sin(now * 14 + q)) * m, 1.5); o = p; } }); await wait(0.55); turn(i, side); snd.fx('ring', k + 1); shake(0.06); })); },
  });
  const LAMPLIT = { [SHARD]: ['mistletoe', 'ribbons', 'spiral', 'sign', 'mistletoe', 'ribbons', 'blackout', 'baubles', 'rockets', 'comet', 'prism', 'bolt'], [BLOB]: ['stampede', 'flake', 'lasso', 'stampede', 'flake', 'lasso', 'blackout', 'baubles', 'sign', 'rockets', 'comet', 'spiral'] };
  const DECK = { [SHARD]: ['bolt', 'wave', 'meteor', 'prism', 'spikes', 'freeze', 'resonate', 'plunge', 'vortex', 'comet', 'geyser', 'rockets', 'crush'], [BLOB]: ['bolt', 'wave', 'meteor', 'tendril', 'rain', 'bubble', 'plunge', 'vortex', 'comet', 'geyser', 'rockets', 'crush'] };
  const COSMIC = { [SHARD]: ['loop', 'nova', 'warp', 'loop', 'nova'], [BLOB]: ['siphon', 'warp', 'siphon'] }; // only out here
  const SEASONS = { [SHARD]: ['petals', 'butterflies', 'vines', 'thaw', 'rainbow', 'petals', 'butterflies', 'vines', 'wave', 'prism', 'comet', 'rockets', 'geyser'], [BLOB]: ['blizzard', 'snowball', 'icicles', 'aurora', 'frostbite', 'blizzard', 'snowball', 'icicles', 'wave', 'comet', 'crush', 'plunge'] };
  const deck = (side) => glim() ? LAMPLIT[side] : wild() ? SEASONS[side] : R.theme.rings ? [...DECK[side].filter((n) => n !== 'geyser' && n !== 'spikes'), ...COSMIC[side]] : DECK[side];
  const hand = { [SHARD]: [], [BLOB]: [] };
  const draw = (side) => { // shuffled like a deck, so you see them all before any repeats
    if (!hand[side].length) hand[side] = [...deck(side)].map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map((v) => v[1]); return hand[side].pop(); };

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
    const d = Math.max(wide, tall * (R.theme.rings ? (pad.bottom < 0.05 ? 1.02 : 0.89) : 1)); return { fov, d, shift: (pad.top - pad.bottom) * tv * d * 0.55 / Math.max(0.5, Math.sin(el)) };
  }
  function target() {
    const f = fit();
    if (wild()) { // the ball stays put and turns; the shots only change how near you are, and how small it seems
      const t = now - shot.t, tall = R.aspect < 0.8, aside = (pad.side || 0) * Math.tan(f.fov / 2) * R.aspect;
      if (shot.name === 'title') return { yaw: 0.25 + Math.sin(now * 0.05) * 0.2, el: 0.40, d: tall ? 26 : 18.5, x: 0, y: tall ? -4.6 : -3.6, z: 0, fov: tall ? 0.74 : 0.60, blur: 0.15, bend: 0.215, mist: 0.12 };
      if (shot.name === 'close') return { yaw: shot.yaw + t * 0.34, el: 0.58, d: tall ? 7.4 : 5.6, x: 0, y: 0.3, z: 0, fov: 0.62, blur: 1.5, bend: 0.118, mist: 0.5 };
      if (shot.name === 'rest') { const d = f.d * (tall ? 1.25 : 1.12), o = aside * d; return { yaw: 0, el: 0.62, d, x: o, y: tall ? -d * 0.20 : -0.9, z: 0, fov: f.fov, blur: 0.2, bend: 0.15, mist: 0.2 }; }
      if (shot.name === 'win') return { yaw: Math.sin(t * 0.2) * 0.3, el: 0.42, d: f.d * (tall ? 1.35 : 1.15), x: 0, y: tall ? -0.4 : 0.4, z: 0, fov: f.fov + 0.06, blur: 0.25, bend: 0.155, mist: 0.1 };
      if (shot.name === 'lose') return { yaw: shot.yaw + t * 0.03, el: 0.44, d: f.d * 0.9, x: 0, y: -0.2, z: 0, fov: f.fov, blur: 0.8, bend: 0.13, mist: 0.4 };
      const d = f.d * orbit.zoom * (aside ? 1.12 : 1) * 1.04, s = f.shift - 0.35 * orbit.zoom; return { yaw: orbit.yaw, el: orbit.el, d, x: -Math.sin(orbit.yaw) * s + Math.cos(orbit.yaw) * aside * d, y: -0.75 * orbit.zoom, z: -Math.cos(orbit.yaw) * s - Math.sin(orbit.yaw) * aside * d, fov: f.fov, blur: 0.3, bend: S.lone ? 0.105 : 0.118, mist: 0.66 };
    }
    if (shot.name === 'title' && R.theme.rings) { const w = R.aspect < 0.8; return { yaw: 0.40 + now * 0.035, el: 0.235 + Math.sin(now * 0.09) * 0.035, d: w ? 15.5 : 10.6, x: 0, y: w ? -1.2 : -0.35, z: 0, fov: w ? 0.88 : 0.72, blur: 0.35, reach: 4.6 }; }
    if (shot.name === 'hole') { const t = now - shot.t, w = R.aspect < 0.8; return { yaw: shot.yaw + t * 0.16, el: 0.36 + 0.05 * t, d: w ? 13 : 8.8, x: 0, y: 0.15, z: 0, fov: w ? 0.80 : 0.66, blur: 0.5, reach: 4.2 }; }
    if (shot.name === 'title' && glim()) { const w = R.aspect < 0.8; return { yaw: 0.10 + Math.sin(now * 0.05) * 0.30, el: 0.17 + Math.sin(now * 0.07) * 0.03, d: w ? 15.5 : 12.5, x: 0, y: w ? 1.2 : 1.5, z: 0, fov: w ? 0.95 : 0.78, blur: 0.25 }; }
    if (shot.name === 'title') { const w = R.aspect < 0.8; return { yaw: 0.40 + Math.sin(now * 0.05) * 0.32, el: 0.115 + Math.sin(now * 0.07) * 0.03, d: w ? 15 : 11.5, x: 0, y: 0.1, z: 0, fov: w ? 0.92 : 0.70, blur: R.theme.id === 'synthwave' ? 0.3 : 0.9 }; }
    if (shot.name === 'chase') { const t = now - shot.t, [x, z] = chase ? (shot.last = chase) : shot.last || [shot.x, shot.z]; return { yaw: shot.yaw + t * 0.16, el: 0.60, d: R.aspect < 0.8 ? 9.5 : 7.2, x, y: 0.3, z, fov: 0.62, blur: 1.2 }; } // (after the current as it runs)
    if (shot.name === 'close') { const t = now - shot.t; return { yaw: shot.yaw + t * 0.42, el: 0.56, d: R.aspect < 0.8 ? 7.4 : 5.4, x: shot.x, y: 0.35, z: shot.z, fov: 0.62, blur: 2.0 }; }
    const aside = (pad.side || 0) * Math.tan(f.fov / 2) * R.aspect; // (a panel on the right pushes the view left)
    if (shot.name === 'rest') { const t = now - shot.t, tall = R.aspect < 0.9, yaw = Math.sin(t * 0.12) * 0.3, d = f.d * (tall ? 1.1 : 1), o = aside * d; return { yaw, el: 0.34, d, x: Math.cos(yaw) * o, y: tall ? -d * 0.17 : 0.8, z: -Math.sin(yaw) * o, fov: f.fov, blur: 0.4 }; }
    if (shot.name === 'win') { const t = now - shot.t; return { yaw: 0.12 + Math.sin(t * 0.22) * 0.38, el: 0.19, d: f.d * (R.aspect < 0.8 ? 0.9 : 0.98), x: 0, y: R.aspect < 0.8 ? 2.6 : 2.3, z: 0, fov: f.fov + 0.08, blur: 0.4 }; }
    if (shot.name === 'lose') { const t = now - shot.t; return { yaw: shot.yaw + t * 0.03, el: 0.30, d: f.d * 0.72, x: shot.x, y: 0.5, z: shot.z, fov: f.fov, blur: 1.6 }; }
    const s = f.shift, d = f.d * orbit.zoom * (aside ? 1.12 : 1), o = aside * d; return { yaw: orbit.yaw, el: orbit.el, d, x: -Math.sin(orbit.yaw) * s + Math.cos(orbit.yaw) * o, y: 0, z: -Math.cos(orbit.yaw) * s - Math.sin(orbit.yaw) * o, fov: f.fov, blur: 0.45 };
  }
  const go = (name, o = {}, k = 3) => { shot = { name, t: now, yaw: cam.yaw, x: 0, z: 0, ...o }; stiff = k; if (wild() && (o.x !== undefined || o.z !== undefined) && name !== 'win') rollTo(o.x, o.z); };
  function stepCamera(dt) {
    if (!orbit.held) { orbit.yaw += orbit.vy * dt; orbit.el = clamp(orbit.el + orbit.ve * dt, 0.32, 1.42); const k = Math.exp(-dt * 3.5); orbit.vy *= k; orbit.ve *= k; }
    if (wild()) { // rolling
      const free = shot.name === 'title' ? [0.42, 0.13] : shot.name === 'win' ? [0.75, 0.2] : shot.name === 'rest' && !orbit.held ? [0.22, 0.05] : null, m = S.mid; if (S.lone) { midTo = [0, 0]; }
      if (orbit.held) midTo = null; else if (midTo) { const k = 4.2; for (const j of [0, 1]) { midV[j] += ((midTo[j] - m[j]) * k * k - midV[j] * 2 * k) * dt; m[j] += midV[j] * dt; } if (Math.hypot(midTo[0] - m[0], midTo[1] - m[1]) < 0.01 && Math.hypot(...midV) < 0.02) midTo = null; }
      else for (const j of [0, 1]) { m[j] += midV[j] * dt; midV[j] += ((free ? free[j] : 0) - midV[j]) * Math.min(1, dt * 2.4); }
      if (round() && !moving && out(...m) > 2.5) anchor(...m);
    }
    const t = target(), hard = shot.name === 'play' && orbit.held ? 14 : stiff; if (shot.name === 'play') stiff = Math.min(9, stiff + dt * 2.5);
    for (const k of ['yaw', 'el', 'd', 'x', 'y', 'z', 'fov']) { let e = t[k] - cam[k]; if (k === 'yaw') e = Math.atan2(Math.sin(e), Math.cos(e)); camV[k] += (e * hard * hard - camV[k] * 2 * hard) * dt; cam[k] += camV[k] * dt; }
    if (wild()) { S.bend = lerp(S.bend, t.bend, Math.min(1, dt * 2.6)); S.mist = lerp(S.mist, t.mist, Math.min(1, dt * 2.6)); }
    S.blur = lerp(S.blur, t.blur, Math.min(1, dt * 3)); S.reach = centre ? 0 : lerp(S.reach, t.reach || S.inner * (shot.name === 'win' || shot.name === 'rest' ? 2.6 : 1.42), Math.min(1, dt * 2.5)); S.focus = cam.d; S.fov = cam.fov;
    trauma = Math.max(0, trauma - dt * 1.3); const q = trauma * trauma, n = (a) => Math.sin(real * a) * Math.sin(real * a * 0.61 + a);
    S.look = [cam.x + n(31) * q * 0.22, cam.y + n(37) * q * 0.22, cam.z + n(29) * q * 0.22]; S.roll = n(23) * q * 0.045;
    S.eye = [cam.x + Math.sin(cam.yaw) * Math.cos(cam.el) * cam.d, Math.max(cam.y + Math.sin(cam.el) * cam.d, wild() ? -9 : 0.4), cam.z + Math.cos(cam.yaw) * Math.cos(cam.el) * cam.d];
  }
  const camAxes = () => { const z = norm([S.eye[0] - S.look[0], S.eye[1] - S.look[1], S.eye[2] - S.look[2]]), x = norm(cross([0, 1, 0], z)); return [x, cross(z, x)]; };

  // ---------------------------------------------------------------- filling the renderer's lists
  const frameDrops = [], frameChips = [];
  function crystalAt(p, k) {
    const c = p.set[k], a = c.yaw + p.turn + (c.orbit ? now * c.orbit : 0), g = cells[p.cell], y = height(p) + p.lift;
    let x = p.x + Math.cos(a) * c.off + p.wob[0] * 0.1, z = p.z + Math.sin(a) * c.off + p.wob[1] * 0.1, h = y - 0.03, tilt = c.lean + (p.wob[0] * Math.cos(a) + p.wob[1] * Math.sin(a)) * 0.12, spin = c.spin;
    if (c.star !== undefined) { h += (c.hover + (c.star ? 0.02 * Math.sin(now * 1.3 + p.seed) : c.incl * Math.sin(a + c.ph))) * (1 - 0.6 * p.sad); if (!c.star && !p.fly) spin = Math.PI - a; }
    if (c.whirl) { spin += now * c.whirl + p.turn; h += (c.hover + 0.025 * Math.sin(now * 1.7 + p.seed + k)) * (1 - p.sad); }
    if (c.bird) { spin += p.turn; if (p.fly) { const u = p.fly.t[k], o = 1 - smooth(u), head = Math.atan2(p.fly.fz, -p.fly.fx) - p.turn, da = Math.atan2(Math.sin(head - c.spin), Math.cos(head - c.spin)); if (u >= 1) c.spin = head; return [x + p.fly.fx * o, h + Math.sin(u * Math.PI) * p.fly.arc * 0.75, z + p.fly.fz * o, a, 0, spin + (u >= 1 ? 0 : da * clamp(u * 4)), g ? g.y : 0]; } }
    else if (p.fly) { const u = p.fly.t[k], e = smooth(u), o = 1 - e; x += p.fly.fx * o; z += p.fly.fz * o; h += Math.sin(u * Math.PI) * p.fly.arc * (1 + k * 0.05); tilt += Math.sin(u * Math.PI) * 2.6; spin += u * 9; }
    if (p.sad) { tilt += p.sad * (0.25 + 0.5 * hash(c.seed)); h -= p.sad * 0.1; }
    if (p.shiver) { x += Math.sin(real * 47 + k) * 0.012 * p.shiver; z += Math.cos(real * 53 + k) * 0.012 * p.shiver; }
    return [x, h, z, a, tilt, spin, g ? g.y : 0];
  }
  /** The wood's pieces, and the strings on the ground between them. */
  function woodland(solo) {
    const w = R.wood; let n = 0; const put = (p, side, x, y, z, fade) => { if (n >= w.PIECES) return; const g = p.grow, ln = side ? p.lean : p.wob, s0 = p.set?.[0], lifted = p.liftTo > 0 && !p.gait; w.put(n, 0, x, y, z, p.scale); w.put(n, 1, ln[0], ln[1], side ? p.sq : 1, p.glow); w.put(n, 2, hash(p.seed), side ? p.yaw : p.turn, p.sad, p.shiver); w.put(n, 3, g[0], g[1], g[2], g[3]); w.put(n, 4, g[4], g[5], lifted ? now * 9 : p.ph || 0, lifted ? 0.22 : p.gait || 0); w.put(n++, 5, s0?.c0 || 0, side ? KINDS : s0.kind, fade, p.pitch || 0); };
    for (const side of [SHARD, BLOB]) { for (const p of [...pieces, ...loose]) if (p && p.side === side && p.scale > 0.01) { const y = height(p) + p.lift; put(p, side, p.x, y, p.z, 1); if (!solo) { const c = side ? JELLY : p.set[0].col, m = p.scale * clamp(p.grow[1]) * (1 - 0.9 * p.sad) * (1 + p.glow * 0.6); glow(p.x, y + 0.45, p.z, p.x, y + 0.45, p.z, 0.62, c, (side ? 0.045 : 0.09) * m, 0); } } if (side === SHARD) w.N.blooms = n; }
    for (const q of ghosts) { if (n >= w.PIECES) break; w.put(n, 0, q.x, q.y, q.z, q.scale); w.put(n, 1, 0, 0, 1, 0.6); w.put(n, 2, q.seed, q.yaw, 0, 0); w.put(n, 3, 1, 1, 1, 1); w.put(n, 4, 1, 1, q.ph, q.gait); w.put(n++, 5, 0, KINDS, q.fade, q.pitch); } w.N.deer = n - w.N.blooms; ghosts.length = 0; if (solo) return;
    let on = [0, 0]; for (const p of pieces) if (p) on[p.side] += 1; S.share += ((shareTo >= 0 ? shareTo : on[0] + on[1] ? on[0] / (on[0] + on[1]) : 0.5) - S.share) * 0.03;
  }
  /** Strings of lights: a stretch is alive when there's a piece at both ends of it. */
  function cables() {
    strings.list.forEach((s, k) => { for (let j = 1; j < s.length; j++) { const a = cells[s[j - 1]], b = cells[s[j]], p = pieces[a.i], q = pieces[b.i], live = p && q && p.sad < 0.5 && q.sad < 0.5, hot = strings.hot.get(Math.min(a.i, b.i) * 64 + Math.max(a.i, b.i)) || 0, col = !live ? [0.72, 0.86, 1.25] : p.side === q.side ? (p.side ? [1.5, 0.95, 0.38] : [1.5, 0.28, 1.05]) : [1.15, 1.05, 0.95], nx = -(b.z - a.z), nz = b.x - a.x, N_ = 6;
      let o = null; for (let i = 0; i <= N_; i++) { const u = i / N_, wv = Math.sin(u * TAU) * 0.055 * (j % 2 ? 1 : -1), x = lerp(a.x, b.x, u) + nx * wv, z = lerp(a.z, b.z, u) + nz * wv, y = Math.max(-0.4, lerp(a.y, b.y, u)) + 0.045, f = (j + u) * 1.0, run_ = live ? 0.55 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(f * 2.2 - now * 4 + k), 3) : 0.62; if (o) glow(...o, x, y, z, 0.034, col, live ? 0.60 : 0.30, 1); o = [x, y, z]; if (i === N_ && j < s.length - 1) continue; const h = hot ? hot * (0.9 + 0.9 * Math.pow(0.5 + 0.5 * Math.sin(f * 3 - now * 11), 2)) : 0; glow(x, y + 0.012, z, x, y + 0.012, z, 0.092 + h * 0.04, h ? [2.2, 2.0, 1.5] : col, (hot ? h : run_) * S.dim, 1.3); } } });
  }
  /** Everwild's own lists: every cell and piece in sight, however many copies of it that is. */
  function wildlife(solo) {
    const w = R.world, k = S.bend, rr = 1 / k, [mx, mz] = S.mid, [ex, ey, ez] = S.eye, F = norm([S.look[0] - ex, S.look[1] - ey, S.look[2] - ez]), wide = Math.atan(Math.tan(S.fov / 2) * Math.hypot(1, R.aspect)) + 0.10, cosw = Math.cos(Math.min(1.5, wide)), shifts = S.lone ? LATTICE.slice(0, 1) : LATTICE;
    const seen = (x, z, lim = -0.26) => { const dx = x - mx, dz = z - mz, d = Math.hypot(dx, dz) || 1e-6, a = d * k; if (a > 2.4) return false; const s = Math.sin(a), nx = (dx / d) * s, ny = Math.cos(a), nz = (dz / d) * s, vx = ex - nx * rr, vy = ey + rr - ny * rr, vz = ez - nz * rr, l = Math.hypot(vx, vy, vz); return (nx * vx + ny * vy + nz * vz) / l > lim && -(vx * F[0] + vy * F[1] + vz * F[2]) / l > cosw - 1.2 / l; };
    let n = 0, full = 0, on = 0, sway = 0; w.N.cells = 0;
    for (const c of cells) {
      const p = pieces[c.i]; if (c.on) { on++; if (p) { full++; sway += p.side ? -1 : 1; } } const force = sweep && out(c.x, c.z) < sweep.r ? sweep.side : -1, own = force >= 0 ? force : p && p.sad < 0.5 ? p.side : -1, sp = own === SHARD ? 1 : 0, wi = own === BLOB ? 1 : 0;
      c.spring = (c.spring || 0) + (sp - (c.spring || 0)) * (sp ? 0.055 : 0.03); c.winter = (c.winter || 0) + (wi - (c.winter || 0)) * (wi ? 0.055 : 0.03); c.mark += (c.markTo - c.mark) * 0.25; c.hot += (c.hotTo - c.hot) * 0.3; w.cell(c.i, c.y, c.on, c.spring, c.winter);
      if (!solo && (c.on || c.y > -1.2)) for (const [sx, sz] of shifts) { const x = c.x + sx, z = c.z + sz; if (n < w.LIST && seen(x, z, -0.02)) { w.put(n, 0, x, z, c.y, c.rnd); w.put(n++, 1, c.spring, c.winter, c.kind + clamp(c.mark) * 0.985, c.hot); } }
    }
    w.N.cells = n; n = 0;
    for (const side of [SHARD, BLOB]) { for (const p of [...pieces, ...loose]) { if (!p || p.side !== side || p.scale < 0.01) continue; const y = height(p) + p.lift, g = p.grow, ln = side ? p.lean : p.wob; for (const [sx, sz] of solo ? [[0, 0]] : shifts) { const x = p.x + sx, z = p.z + sz; if (n >= w.LIST || (!solo && !seen(x, z))) continue; w.put(n, 2, x, y, z, p.scale); w.put(n, 3, ln[0], ln[1], side ? p.sq : 1, p.glow); w.put(n, 4, hash(p.seed), p.turn, p.sad, p.shiver); w.put(n, 5, g[0], g[1], g[2], g[3]); w.put(n++, 6, g[4], g[5], p.set?.[0].c0 || 0, 0); } } if (side === SHARD) w.N.trees = n; else w.N.flakes = n - w.N.trees; }
    if (!solo) { S.season += ((sweep ? (sweep.side ? -1 : 1) : full ? sway / full : 0) - S.season) * 0.02; S.day += ((shot.name === 'title' ? 0.5 + 0.45 * Math.sin(now * 0.045) : on ? full / on : 0) - S.day) * 0.02; S.sky = light(S.day, S.night, S.season); }
  }
  function build(solo) {
    glowN = 0; let nc = 0, nj = 0, nd = 0, ns = 0; const C = L.crystals.data, J = L.jelly.data, D = L.drops.data, Z = L.splats.data, B = R.blobs;
    const splat = (x, z, r, st, cr, cg, cb, sh, dir, kind) => { if (ns >= L.splats.capacity) return; Z.set([x, z, r, st, cr, cg, cb, sh, dir ? SUN_XZ[0] : 1, dir ? SUN_XZ[1] : 0, kind, 0], ns++ * 12); };
    const gem = (x, y, z, r, q, col, gl, h, seed, clear, gy) => { if (nc >= L.crystals.capacity || r < 0.004) return; const i = nc++ * 16; C[i] = x; C[i + 1] = y; C[i + 2] = z; C[i + 3] = r; C[i + 4] = q[0]; C[i + 5] = q[1]; C[i + 6] = q[2]; C[i + 7] = q[3]; C[i + 8] = col[0]; C[i + 9] = col[1]; C[i + 10] = col[2]; C[i + 11] = gl; C[i + 12] = h; C[i + 13] = seed; C[i + 14] = clear; C[i + 15] = gy; };
    if (glim()) woodland(solo); if (!solo && strings.list.length) cables(); if (wild()) wildlife(solo); else for (const c of cells) {
      const p = pieces[c.i], want = p ? 1 : 0, t = p ? TINT[p.side] : c.tint; for (let k = 0; k < 3; k++) c.tint[k] += (t[k] - c.tint[k]) * 0.2; c.amt += (want * c.wash - c.amt) * 0.14; c.mark += (c.markTo - c.mark) * 0.25; c.hot += (c.hotTo - c.hot) * 0.3;
      if (R.theme.rings) { c.doom += (c.doomTo - c.doom) * 0.05; c.urge += (c.urgeTo - c.urge) * 0.06; const gone = !c.on && c.fall === 0; L.board.data.set([c.ang, c.spin, c.y, RINGOF[c.i][0] + Math.min(0.999, c.fall), ...c.tint, gone ? -1 : Math.max(0, c.amt), c.kind + clamp(c.mark) * 0.985, c.hot, c.urge * c.spin, c.rnd * 0.9 + Math.floor(clamp(c.doom) * 8)], c.i * 12); continue; }
      L.board.data.set([c.x, c.z, c.y, 1, ...c.tint, c.on ? Math.max(0, c.amt) : -1, c.kind + clamp(c.mark) * 0.985, c.hot, c.dot, c.rnd], c.i * 12);
    }
    if (wild()) for (const p of [...pieces, ...loose]) { if (!p) continue; const [ax, , az] = S.sky.sun, l = Math.hypot(ax, az), m = p.scale * clamp(p.grow[0]), hi = m / (1 + (p.y + p.lift) * 1.6), q = p.side ? 0.45 : 1, o = 0.16 + (p.y + p.lift) * 0.5; if (ns < L.splats.capacity) Z.set([p.x - (ax / l) * o * 1.2, p.z - (az / l) * o * 1.2, p.side ? 0.42 : 0.60, 1.25, 0, 0, 0, 1.05 * q * hi, -ax / l, -az / l, 0, 0], ns++ * 12); if (p.glow > 0.05) splat(p.x, p.z, 1.2, 1, ...TINT[p.side].map((v) => v * 0.35 * p.glow * m), 0, false, 0); }
    else if (glim()) for (const p of [...pieces, ...loose]) { if (!p) continue; const c = p.side ? TINT[1] : p.set[0].col, m = p.scale * clamp(p.grow[1]) * (1 - 0.92 * p.sad) * (1 + p.glow * 0.5) / (1 + (p.y + p.lift) * 0.9); splat(p.x, p.z, 1.35, 1, c[0] * 0.30 * m, c[1] * 0.30 * m, c[2] * 0.30 * m, 0, false, 0); splat(p.x, p.z, 0.62, 1, c[0] * 0.30 * m, c[1] * 0.30 * m, c[2] * 0.30 * m, 0, false, 1); }
    else for (const p of [...pieces, ...loose]) {
      if (!p) continue; const y = height(p), glowUp = 1 + p.glow * 0.5, live = 1 - 0.85 * p.sad;
      if (p.side === SHARD) {
        let mass = 0; const br = 0.10 + 0.04 * Math.sin(now * 1.3 + p.seed);
        p.set.forEach((c, k) => { const g = p.grow[k] * p.scale; mass += g / 6; if (g < 0.02) return; const [x, h, z, a, tilt, spin, gy] = crystalAt(p, k);
          if (c.star) { const rr = c.r * Math.min(1.1, 0.35 + 0.65 * g) * Math.min(1, g * 3), t = p.stream || 0, m = (0.80 + p.glow * 0.35) * live * Math.min(1, g) * (1 - t); glow(x, h + rr, z, x, h + rr, z, rr / 0.46, c.col, m, now * 1.1 + p.seed * 9, 3); glow(x, h + rr, z, x, h + rr, z, rr * 4.2, c.col, 0.16 * m, 0); if (t) { gem(x, h + rr, z, rr * (1 - t * 0.7), leanQuat(Math.atan2(-z, -x) + 0.5, Math.PI / 2 * smooth(t * 3), 0), c.col, 0.6, 2 + t * 9, c.seed, 0.5, -9); return; } } gem(x, h, z, c.r * Math.min(1.1, 0.35 + 0.65 * g) * Math.min(1, g * 3), leanQuat(a, tilt, spin), c.col.map((v) => v * (1 - p.sad * 0.45)), (br + p.glow * 0.30) * live, (c.h * g) / Math.max(1e-6, c.r * Math.min(1.1, 0.35 + 0.65 * g)), c.seed, 0.5, p.fly ? -9 : gy + p.y + p.lift - 0.02); });
        if (R.theme.rings) { const c = p.set[0].col, m = 0.62 * mass * live * glowUp / (1 + p.y * 0.8 + p.lift), [px, , pz] = p.fly ? crystalAt(p, 0) : [p.x, 0, p.z]; splat(px, pz, 1.75, 1, c[0] * m, c[1] * m, c[2] * m, 0, false, 1); splat(px, pz, 0.8, 1, c[0] * m * 0.6, c[1] * m * 0.6, c[2] * m * 0.6, 0, false, 0); continue; }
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
    const ball = (x, y, z, r, cr, cg, cb, k = 0) => { if (nd < L.drops.capacity) D.set([x, y, z, r, cr, cg, cb, k], nd++ * 8); };
    for (const p of drops) ball(p.x, p.y, p.z, p.r * (1 - smooth((p.t / p.life - 0.6) / 0.4)), ...p.col, p.k); for (const d of frameDrops) ball(...d);
    for (const p of sparks) { const f = 1 - p.t / p.life, tw = p.tw ? (Math.random() < 0.5 ? 1.8 : 0.1) : 1; glow(p.x, p.y, p.z, p.x - p.vx * p.len, p.y - p.vy * p.len, p.z - p.vz * p.len, p.size * (0.5 + 0.5 * f) * 2, p.col, f * f * tw * 1.3, p.soft); }
    // dust in the light, and the light itself
    if (wild()) { // weather: petals while spring's ahead, snow while winter is
      const [mx, mz] = S.mid; if (!solo) motes.forEach((m, i) => { const snow = m.s > 0.5 + S.season * 0.75, sp = snow ? 0.42 + 0.3 * m.s : 0.22 + 0.2 * m.s, x = mx + ((((m.x + now * (0.35 + 0.3 * m.s) + Math.sin(now * 0.8 + i) * 0.25 - mx) % 14) + 21) % 14) - 7, z = mz + ((((m.z + now * 0.14 + Math.cos(now * 0.6 + i) * 0.25 - mz) % 14) + 21) % 14) - 7, y = 3.6 - ((now * sp + m.y) % 3.6); ball(x, y, z, (snow ? 0.022 + 0.02 * ((i * 7) % 5) / 5 : 0.034) * smooth(y * 3) * smooth((3.6 - y) * 2), ...(snow ? [0.95, 1.02, 1.15] : GEMS[i % 5]), (snow ? 5 : 1) + ((i * 0.37) % 0.9) + 0.02); });
    } else if (glim()) { if (!solo) for (const m of motes) { const y = 6 - ((now * (0.22 + 0.2 * m.s) + m.y) % 6), x = m.x + Math.sin(now * 0.35 + m.s * 40) * 0.6, z = m.z + Math.cos(now * 0.3 + m.s * 70) * 0.6; glow(x, y, z, x, y, z, 0.020 + 0.016 * m.s, MOTE, 0.55 * Math.sin((y / 6) * Math.PI) * S.dim, 0.7); } // (a little snow)
    } else { for (const m of motes) { const x = m.x + Math.sin(now * 0.11 + m.s * 40) * 0.8, y = (m.y + now * 0.06 * (0.4 + m.s)) % 6, z = m.z + Math.cos(now * 0.09 + m.s * 70) * 0.8; glow(x, y, z, x, y, z, 0.014 + 0.014 * m.s, MOTE, 0.5 * Math.sin((y / 6) * Math.PI) * (0.5 + 0.5 * Math.sin(now * (0.5 + m.s) + m.s * 90)) * S.dim, 1); }
    for (let k = 0; k < 5; k++) { const x = -2.4 + k * 1.35, z = -1.2 + Math.sin(k * 2.1) * 1.4, w = 0.75 + 0.35 * hash(k); glow(x - 3.4, 6.6, z - 4.0, x + 0.4, -0.5, z + 0.5, w, SHAFT, (0.040 + 0.018 * Math.sin(now * 0.31 + k * 1.7)) * S.dim * shaftK, 0, 2); } }
    N.crystals = nc; N.jelly = nj; N.drops = nd; N.splats = ns; N.glows = glowN; frameDrops.length = 0; frameChips.length = 0;
  }
  let shaftK = 1;

  // ---------------------------------------------------------------- the frame
  let holeTo = 0.19, innerTo = 1.05, centre = false; S.feedTo = 0;
  let real = 0, nightTo = 0, dimTo = 1, fadeTo = 1, satTo = 1.08, last = 0;
  function step(dtReal) {
    const d = Math.min(0.05, dtReal); real += d; if (hold > 0) { hold -= d; }
    rate += (rateTo - rate) * Math.min(1, d * 9); let dt = hold > 0 ? 0 : d * rate * fast; now += dt; S.time = now; S.scroll = ((S.scroll || 0) + (calm ? 0 : dt * 0.55)) % 1.4; const bt = calm ? 0 : beat(); S.beat = bt > (S.beat || 0) ? bt : (S.beat || 0) * Math.exp(-d * 5);
    glowN = 0; for (const e of [...queue]) if (e.e !== epoch && !e.always) e.x = true; else if (now >= e.t || e.e !== epoch) { e.x = true; e.fn(); } queue = queue.filter((e) => !e.x);
    // effects draw their glows straight into the list; keep them behind the frame's own
    const steps = Math.max(1, Math.ceil(dt / 0.0085)); if (dt > 0) for (let i = 0; i < steps; i++) { stepColumns(dt / steps); stepPieces(dt / steps); } stepParticles(dt);
    for (let i = lights.length - 1; i >= 0; i--) { lights[i].t += dt; if (lights[i].t > lights[i].life) lights.splice(i, 1); }
    stepCamera(d); S.dim += (dimTo - S.dim) * Math.min(1, d * 1.6); S.fade += (fadeTo - S.fade) * Math.min(1, d * 2.6); S.lit += (litTo - S.lit) * Math.min(1, d * (litTo < S.lit ? 7 : 4)); S.night += (nightTo - S.night) * Math.min(1, d * 1.7); S.sat += (satTo - S.sat) * Math.min(1, d * 1.5);
    S.hole += (holeTo - S.hole) * Math.min(1, dt * 2.4); S.inner += (innerTo - S.inner) * Math.min(1, dt * 2.4); S.feed += (S.feedTo - S.feed) * Math.min(1, dt * (S.feedTo > S.feed ? 5 : 1.1));
    const g0 = L.glows.data; glowN = 0; for (let i = fx.length - 1; i >= 0; i--) if (!fx[i](dt)) fx.splice(i, 1); const kept = glowN; const save = g0.slice(0, kept * 12);
    build(); if (kept && glowN + kept <= L.glows.capacity) { g0.set(save, glowN * 12); N.glows = glowN += kept; }
    R.draw(S);
  }

  // ---------------------------------------------------------------- rings that turn, and rings that fall
  const CARRY = ['on', 'tint', 'amt', 'y', 'v', 'base', 'kind', 'mark', 'markTo', 'hot', 'hotTo', 'rnd', 'wash', 'doom', 'doomTo'];
  /** How big the hole is: it fills whatever room the rings leave it. */
  function mouth(now_) { const r = Math.min(...cells.filter((c) => c.on).map((c) => RINGOF[c.i][0])); centre = r === 0; innerTo = Math.max(1, Math.min(4, r)) + GAP - 0.5; holeTo = centre ? 0.001 : innerTo * 0.181; if (now_) { S.hole = holeTo; S.inner = innerTo; } }
  function jets(k = 1) { snd.fx('jet'); run(1.9, (u) => { const m = Math.min(1, u * 9) * (1 - u) ** 1.3 * k, h = 11 * (1 - (1 - Math.min(1, u * 3)) ** 3); for (const s of [1, -1]) { const y0 = s > 0 ? S.hole * 1.5 : S.inner; for (let q = 0; q < 7; q++) { const A = q / 7, B = (q + 1.2) / 7, w = 0.05 + 0.30 * A, f = (1 - A) ** 1.4 * smooth(A * 4 + 0.25) * m; glow(0, s * (y0 + A * h), 0, 0, s * (y0 + B * h), 0, w * 2.2, [0.4, 0.6, 2.0], 0.55 * f, 0.3, 8); glow(0, s * (y0 + A * h), 0, 0, s * (y0 + B * h), 0, w * 0.55, [1.6, 1.9, 2.8], 1.0 * f, 0.8, 8); } for (let q = 0; q < 2; q++) spark(rand(-0.06, 0.06), s * rand(0.3, 1), rand(-0.06, 0.06), rand(-0.5, 0.5), s * rand(6, 13), rand(-0.5, 0.5), pick([[0.6, 0.9, 2.6], [2.2, 2.2, 2.8], [1.4, 0.6, 2.4]]), 0.9, 0.05 * m + 0.01, { g: 0, drag: 0.4 }); } }); }
  async function devour(r, dir) {
    const e = epoch, list = LOOP[r].filter((i) => cells[i].on), n = LOOP[r].length, D = 2.5; const near = shot.name === 'play' && !calm && R.theme.rings; if (R.theme.rings) S.feedTo = 0.55; if (near) go('hole', {}, 3.4); snd.fx('devour'); shake(0.2); for (const i of list) { cells[i].doomTo = 1; if (pieces[i]) pieces[i].shiver = 1; }
    await wait(0.55); if (e !== epoch) return; const o = list.map((i) => ({ i, d: (RINGOF[i][1] / n) * 0.34 }));
    await run(D, (u) => { for (const { i, d } of o) {
      const c = cells[i], f = clamp((u - d) / 0.66), p = pieces[i]; if (!R.theme.rings) { c.base = -9 * f * f; c.y = c.base; if (p) p.scale = p.scaleTo = 1 - smooth(f * 1.4); if (f > 0.35) c.on = false; continue; }
      c.fall = Math.max(0.0001, f); const [rr, da] = plunge(r + GAP, r + GAP - 0.5, f, dir), a = c.ang + da; if (p) { p.x = p.px = Math.cos(a) * rr; p.z = p.pz = Math.sin(a) * rr; p.ride = f > 0.02 ? 0 : 1; p.y = f > 0.02 ? 0.02 : 0; p.stream = smooth(f * 1.5); if (p.side === BLOB) p.scale = p.scaleTo = Math.max(0.01, 1 - smooth(f * 1.35)); else if (f > 0.93) p.scale = 0; }
      if (f > 0.02 && f < 0.95 && Math.random() < 0.5) { const s = Math.sin(a), k = Math.cos(a), v = 1.6 / Math.sqrt(rr + 0.2), j = rand(-0.4, 0.4); spark(k * (rr + j), rand(-0.1, 0.25), s * (rr + j), -s * dir * v - k * 0.9, 0, k * dir * v - s * 0.9, pick([[2.8, 1.2, 0.3], [2.6, 0.6, 0.15], ...(p ? SPARK[p.side] : [])]), 0.55, 0.035, { g: 0, drag: 0.3 }); }
    } if (u > 0.3 && u < 0.9) { S.feedTo = 1; if (Math.random() < 0.08) shake(0.10); } });
    if (e !== epoch) return; for (const i of list) { const c = cells[i]; c.on = false; c.fall = 0; c.doom = c.doomTo = 0; c.amt = c.mark = c.markTo = 0; if (pieces[i]) { drop(pieces[i]); pieces[i] = null; } }
    mouth(); S.feedTo = 0; if (R.theme.rings) { jets(); flash(0, 1, 0, [1.4, 1.6, 2.6], 2.2); } snd.fx('boom'); shake(0.4); wet(0, 0, 2); for (const c of cells) if (c.on) at(Math.hypot(c.x, c.z) * 0.07, () => { c.v += 2.6; if (pieces[c.i]) jiggle(pieces[c.i], c.x * 1.4, c.z * 1.4, 4); });
    await wait(calm ? 0.3 : 0.95); if (e !== epoch) return; if (near) go('play', {}, 3);
  }


  // ---------------------------------------------------------------- what the game asks for
  const api = {
    set calm(v) { calm = v; }, get shot() { return shot.name; },
    S, cells, orbit, cam, step, wait, TAKEOVERS, get DECK() { return { [SHARD]: [...new Set(deck(SHARD))], [BLOB]: [...new Set(deck(BLOB))] }; }, jets,
    get now() { return now; },
    set sound(v) { snd = v || new Proxy({}, { get: () => () => {} }); }, set onCine(v) { onCine = v; }, set beat(v) { beat = v; }, set onTurn(v) { onTurn = v; }, set speed(v) { fast = v; }, get speed() { return fast; },
    /** Does the board run on for ever (everwild only)? */
    set edgeless(v) { S.lone = !v; }, get edgeless() { return round(); },
    /** Roll the planet by so many cells (across, away from you), as fast as that's happening. */
    roll(dx, dz, dt) { if (!round()) return; const c = Math.cos(cam.yaw), s = Math.sin(cam.yaw), x = dx * c + dz * s, z = -dx * s + dz * c; S.mid[0] += x; S.mid[1] += z; midV = [midV[0] * 0.6 + (x / dt) * 0.4, midV[1] * 0.6 + (z / dt) * 0.4]; const l = Math.hypot(...midV); if (l > 16) midV = midV.map((v) => (v * 16) / l); }, stopRoll() { midV = [0, 0]; }, get scale() { return 2 * Math.tan(cam.fov / 2) * cam.d; },
    /** Bring a cell round to where it can be seen well. */
    show(i, k = 2.3) { if (!round()) return; const [x, z] = nearest(CELLS[i], S.mid), d = Math.hypot(x - S.mid[0], z - S.mid[1]); if (d > k) midTo = [lerp(x, S.mid[0], (k - 0.5) / d), lerp(z, S.mid[1], (k - 0.5) / d)]; },
    /** The strings of lights on this board, and which of their stretches to light up (as the current would run). */
    set strings(v) { strings.list = v || []; strings.hot.clear(); }, foresee(to, runs) { strings.hot.clear(); for (const r of runs || []) { let a = to; for (const b of r) { strings.hot.set(Math.min(a, b) * 64 + Math.max(a, b), 1); a = b; } } },
    set radius(v) { radius = v; }, set pad(v) { pad = v; }, set focusOn(i) { focus = i == null ? null : pos(i); },
    view: go,
    /** The rings turn (`spin`, by ring), after losing one (`gone`) to the hole. */
    async revolve({ spin, gone, toll }) {
      const e = epoch; for (const c of cells) { c.urgeTo = 0; c.doomTo = 0; c.spin = spin[RINGOF[c.i][0]] || 1; } if (gone > 0) { onCine(!calm, 'swallow', toll); await devour(gone, spin[gone] || 1); onCine(false); if (e !== epoch) return; }
      snd.fx('orbit'); const live = cells.filter((c) => c.on), flat = R.theme.rings; let ticked = 0;
      await run(0.95, (u) => { for (const c of live) { const r = RINGOF[c.i][0], v = smoother((u * 1.18 - (r - 1) * 0.06)); c.off = v * spin[r]; const up = Math.sin(v * Math.PI); c.base = flat ? 0.10 * up : 0.42 * (4 - r) * up; lay(c); seat(c.i); if (flat && Math.random() < 0.02 && v > 0.1 && v < 0.9) spark(c.x + rand(-0.4, 0.4), 0.05, c.z + rand(-0.4, 0.4), rand(-0.2, 0.2), 0.3, rand(-0.2, 0.2), [1.4, 1.2, 0.9], 0.6, 0.018, { g: 0.2 }); } if (u > 0.93 && !ticked++) { snd.fx('lock'); shake(0.06); } });
      if (e !== epoch) return; const old = cells.map((c) => { const o = {}; for (const k of CARRY) o[k] = c[k]; return o; }), was = [...pieces]; for (const c of cells) { c.off = 0; c.base = 0; }
      cells.forEach((c) => { const [r, k] = RINGOF[c.i], n = 6 * r, j = r ? LOOP[r][(k + spin[r] + n) % n] : c.i; Object.assign(cells[j], old[c.i]); if (cells[j].on) cells[j].base = 0; pieces[j] = was[c.i]; if (pieces[j]) pieces[j].cell = j; }); for (const c of cells) { lay(c); seat(c.i); if (c.on) c.v -= 0.8; }
    },
    /** Warn of what's coming: `urge` 0..1 shows which way each ring will go; `doomed` is the ring about to fall. */
    foretell(spin, urge, doomed) { for (const c of cells) { const r = RINGOF[c.i][0]; c.spin = spin?.[r] || 1; c.urgeTo = spin && r ? urge : 0; c.doomTo = r && r === doomed ? 0.62 : 0; if (c.doomTo && c.on) c.v -= 0.5; } },
    /** Light a cell for a moment, as its note sounds. */
    glint(i, k = 1) { const p = pieces[i], c = cells[i]; if (!p || p.fly) return; p.glow = Math.max(p.glow, 0.75 * k); if (p.side === BLOB) p.sqv += 1.6 * k; lights.push({ x: c.x, z: c.z, r: 1.3, col: TINT[p.side], k: 0.9 * k, life: 0.4, t: 0 }); },
    /** Change worlds: the board and everything on it stay put. */
    theme(id) { R.setTheme(id); dress(); S.anchor = round() ? [...S.mid] : [0, 0]; if (!round()) S.mid = [0, 0]; S.vig = wild() ? 0.2 : 0.5; cells.forEach((c, i) => { lay(c); seat(i); }); mouth(true); hand[0] = []; hand[1] = []; for (const p of [...pieces, ...loose]) if (p?.set) p.set = crystalSet(p.seed); },
    reset() { epoch++; queue.forEach((e) => { if (e.always) e.fn(); }); queue = []; fx.length = 0; rateTo = rate = 1; hold = 0; moving = 0; sweep = null; midTo = null; S.anchor = round() ? [...S.mid] : [0, 0]; if (!round()) S.mid = [0, 0]; dimTo = 1; satTo = 1.08; nightTo = 0; shaftK = 1; litTo = 1; shareTo = -1; chase = null; ghosts.length = 0; strings.hot.clear(); focus = null; onCine(false); for (const p of [...pieces, ...loose]) if (p) drop(p); pieces.fill(null); loose.clear(); for (const c of cells) { c.markTo = 0; c.hotTo = 0; c.wash = 1; c.off = c.fall = 0; c.urgeTo = c.doomTo = 0; lay(c); } S.feedTo = 0; },
    /** Raise a board (`on`: which cells exist) and set its pieces out; `quick` skips the show. */
    setBoard(on, owner, quick = false) {
      api.reset(); let far = 0;
      for (const c of cells) { c.on = on(c.i); c.base = c.on ? 0 : wild() ? -1.5 : Math.hypot(c.x, c.z) > 3.2 ? -0.5 - c.rnd * 0.7 : -1.5; if (c.on) far = Math.max(far, wild() ? 4 : Math.hypot(c.x, c.z)); if (quick) { const s = owner(c.i); c.spring = s === 0 ? 1 : 0; c.winter = s === 1 ? 1 : 0; } if (quick) { c.y = c.base; c.v = 0; } }
      radius = far + 0.55; mouth(quick); if (round() && !quick) rollTo(...nearest([0, 0], S.mid));
      for (const c of cells) { const s = owner(c.i); if (s < 0) continue; const e = epoch, d = quick ? 0 : 0.5 + out(c.x, c.z) * 0.06; at(d, () => { if (e === epoch) api.put(c.i, s, quick); }); }
    },
    put(i, s, quick) { if (pieces[i]) drop(pieces[i]); if (s < 0) { pieces[i] = null; return; } const p = pieces[i] = piece(s, i, { scale: quick || s === SHARD ? 1 : 0.05 }); if (quick) return; if (s === SHARD || wild() || glim()) { p.scale = p.scaleTo; p.grow = p.grow.map(() => 0); run(0.7, (u) => { p.grow = p.grow.map((_, k) => back((u * 0.7 - k * 0.05) / 0.4)); }); } thump(i, 1); },
    owner: (i) => pieces[i]?.side ?? -1,
    /** Play a move and everything that follows from it. */
    async move({ from, to, step: st, flips, runs, side, effect, plain = false }) {
      const e = epoch; for (const p of pieces) if (p) p.liftTo = 0; if (round()) { const [x, z] = nearest(CELLS[to], S.mid); anchor(x, z); api.show(to); moving++; } try { await travel(side, from, to, st); } finally { if (e === epoch) moving = 0; } if (e !== epoch) return; moving = 1;
      if (flips.length) {
        const wired = runs ? flips.filter((i) => runs.some((r) => r.includes(i))) : [], near = wired.length ? flips.filter((i) => !wired.includes(i)) : flips, live = wired.length > near.length, big = flips.length >= 4 && !plain, name = effect || (live && wired.length > 1 ? 'current' : draw(side)); api.lastEffect = name; hold = calm ? 0 : Math.min(0.09, 0.03 + flips.length * 0.012);
        if (big && !calm) { rateTo = live ? 0.62 : 0.34; go(live && wired.length > 3 ? 'chase' : 'close', { x: cells[to].x, z: cells[to].z, yaw: cam.yaw + (live ? 0.15 : 0.35) }, live ? 4 : 5); onCine(true, name, flips.length); await wait(0.14); }
        const order = [...flips].sort((a, b) => Math.atan2(cells[a].z - cells[to].z, cells[a].x - cells[to].x) - Math.atan2(cells[b].z - cells[to].z, cells[b].x - cells[to].x));
        try { const adj = order.filter((i) => near.includes(i)); await Promise.all([wired.length && current(to, runs, wired, side), adj.length && (async () => { if (wired.length) await wait(0.1); await TAKEOVERS[name === 'current' ? draw(side) : name](to, adj, side); })()]); } catch (x) { if (e === epoch) console.error(name, x); } if (e !== epoch) return; // (a show cut short by a new game may trip over missing pieces)
        for (const i of flips) if (pieces[i]?.side !== side) { turn(i, side, 'soft'); } // (whatever the show did, the rules have the last word)
        await wait(big ? 0.32 : 0.22); if (e !== epoch) return; for (const i of flips) { cells[i].base = 0; if (pieces[i]) pieces[i].glowTo = 0; }
        if (big && !calm) { rateTo = 1; go('play', {}, 3.2); onCine(false); }
      } else await wait(0.1);
      if (e === epoch) moving = 0;
    },
    /** Clearings that have been closed off grow in by themselves. */
    async grow(list, side) {
      const e = epoch; for (const [k, i] of list.entries()) { if (pieces[i]) continue; const c = cells[i]; snd.fx('ring', k); ring(c.x, 0.12, c.z, 0.75, 0.6, SPARK[side][0], 0.05); api.put(i, side); pieces[i].glow = 1.6; (side ? flurry : petals)(c.x, c.y + 0.4, c.z, 14, 1.2, side ? 1.4 : pieces[i].set.map((s) => s.col), 1.4); await wait(0.13); if (e !== epoch) return; } await wait(0.25);
    },
    async fill(list, side) { const o = [...list].sort((a, b) => out(...pos(a)) - out(...pos(b))); for (const [k, i] of o.entries()) { api.put(i, side); snd.fill(k); await wait(Math.min(0.07, 1.2 / o.length)); } await wait(0.3); },
    /** Marks on the stone: kind 1 step, 2 leap, 3 chosen, 4 hint, 5 last move. */
    marks(map) { for (const c of cells) { const m = map.get(c.i); c.markTo = m ? m[1] ?? 1 : 0; if (m) c.kind = m[0]; c.hotTo = m?.[2] || 0; } },
    choose(i) { for (const p of pieces) if (p) { const on = p === pieces[i]; p.liftTo = on && glim() ? 0.06 : on && wild() ? 0.07 : on && p.side === SHARD ? 0.22 : on ? 0.05 : 0; p.glowTo = on ? 1.3 : 0; if (on) { p.turnV = 5; jiggle(p, 0, 0, 6); } } },
    fear(list) { const s = new Set(list); pieces.forEach((p, i) => { if (p) { p.shiver = s.has(i) ? 1 : 0; if (s.has(i)) p.glowTo = 0.5; else if (p.glowTo === 0.5) p.glowTo = 0; } }); },
    think(side) { pieces.forEach((p) => { if (p && p.side === side && Math.random() < 0.5) { if (p.side === SHARD) p.glow = Math.max(p.glow, 0.9); else jiggle(p, rand(-1.4, 1.4), rand(-1.4, 1.4), rand(-1, 1)); } }); },
    nudge(i) { const p = pieces[i]; if (p) { jiggle(p, rand(-5, 5), rand(-5, 5), 5); if (p.side === SHARD) p.turnV = 2; } },
    /** The end. kind: 'win' | 'lose' | 'draw'; side: who won. Resolves when it has had its moment. */
    async finale(kind, side) {
      const e = epoch, mine = pieces.map((p, i) => (p ? i : -1)).filter((i) => i >= 0), won = mine.filter((i) => kind === 'draw' || pieces[i].side === side), lost = mine.filter((i) => !won.includes(i));
      const cx = (kind === 'lose' ? lost : won).reduce((s, i, _, a) => [s[0] + cells[i].x / a.length, s[1] + cells[i].z / a.length], [0, 0]);
      go(kind === 'lose' ? 'lose' : 'win', { x: cx[0] * 0.5, z: cx[1] * 0.5 }, 1.7); shaftK = 0.25; if (R.theme.rings && kind !== 'lose') { S.feedTo = 0.4; if (kind === 'win') { at(0.5, () => jets(1)); at(3.0, () => jets(1.1)); } } if (kind !== 'lose') nightTo = kind === 'win' ? 1 : 0.8; if (wild() && kind !== 'draw') { sweep = { side: kind === 'lose' ? 1 - (pieces[lost[0]]?.side ?? 1 - side) : side, r: 0 }; run(3.4, (u) => { if (sweep) sweep.r = 9 * u; }); }
      if (glim()) { shareTo = kind === 'draw' ? 0.5 : side ? 0 : 1; if (kind === 'lose') at(0.8, () => { litTo = 0.16; }); else { for (let k = 0; k < 6; k++) at(0.5 + k * 0.85, () => wet(rand(-3, 3), rand(-3, 1), 1.5));
        at(0.9, () => run(7.5, (u) => { for (let k = 0; k < 6; k++) { const t = u * 1.35 - k * 0.055 - 0.05; if (t < 0 || t > 1) continue; const a = lerp(-2.35, -0.75, t), r = 6.6, x = Math.cos(a) * r * 1.15, z = Math.sin(a) * r, y = 1.6 + 2.2 * Math.sin(t * Math.PI) + 0.12 * Math.sin(now * 5 + k), m = clamp(t * 8) * clamp((1 - t) * 8), up = 2.2 * Math.PI * Math.cos(t * Math.PI) / (1.6 * 7.1); ghosts.push({ x, y, z, scale: 1.35, yaw: a + Math.PI / 2, seed: k * 0.17, ph: now * 11 + k * 0.9, gait: 0.9, pitch: Math.atan(up), fade: m }); for (let q = 0; q < 2; q++) spark(x + rand(-0.4, 0.4), y + rand(0, 0.7), z, rand(-0.2, 0.2), rand(-0.5, 0), rand(-0.2, 0.2), pick(SPARK[1]), 1.3, 0.034, { g: 0.35, tw: 1, len: 0 }); } })); } } // (and over the trees they go)
      if (kind === 'lose') { dimTo = 0.5; satTo = 0.72; }
      // the losing side's lights go out and its columns settle; the winners' rise into a hill
      lost.sort(() => Math.random() - 0.5).forEach((i, k) => at(0.4 + k * Math.min(0.09, 1.5 / lost.length), () => { const p = pieces[i]; if (!p) return; p.sadTo = 1; cells[i].wash = 0.12; cells[i].base = kind === 'lose' ? -0.12 : -0.2; snd.fx('out', k); }));
      won.forEach((i) => { const d = out(...pos(i)); at(0.5 + d * 0.12, () => { cells[i].base = kind === 'win' ? 0.55 * Math.exp(-d * d * 0.06) : 0; cells[i].v += 2; }); });
      const waves = kind === 'lose' ? 1 : 4; for (let w = 0; w < waves; w++) won.forEach((i) => { const d = out(...pos(i)); at(0.7 + w * 0.95 + d * 0.10, () => { const p = pieces[i]; if (!p) return; cells[i].v += 2.4; p.glow = 2; if (p.side === SHARD) p.turnV = 9; else p.sqv += 12; let v = 3.1; run(0.6, (_, dt) => { v -= 10.5 * dt; p.y = Math.max(0, p.y + v * dt); }).then(() => { p.y = 0; }); }); });
      if (kind === 'lose') { for (let k = 0; k < 90; k++) at(k * 0.04, () => { const a = rand(0, TAU), r = Math.sqrt(Math.random()) * 5; spark(S.mid[0] + Math.cos(a) * r, rand(3, 5.5), S.mid[1] + Math.sin(a) * r, rand(-0.1, 0.1), -0.5, rand(-0.1, 0.1), [0.30, 0.34, 0.42], 4.2, 0.02, { g: 0.05, drag: 0.1, len: 0 }); }); await wait(3.9); return; }
      const T = kind === 'draw' ? [0.8, 1.5, 2.3, 3] : [0.6, 0.95, 1.3, 1.9, 2.2, 2.55, 3.1, 3.4, 3.55, 3.7, 3.82, 3.94];
      T.forEach((t, k) => at(t, async () => { if (!won.length) return; const c = { x: S.mid[0] + rand(-3.6, 3.6), z: S.mid[1] + rand(-3.5, 0.5) }, s = kind === 'draw' ? k % 2 : side, g = pick(SPARK[s]), h = rand(2.4, 4.0), ox = rand(-0.5, 0.5); snd.fx('launch'); await run(0.55, (u) => { const v = 1 - (1 - u) ** 2, y = 0.8 + h * v, x = c.x + ox * v; glow(x, y, c.z, x - ox * 0.1, y - 0.7 * (1 - u) - 0.05, c.z, 0.08, g, 2.2, 1.3); if (Math.random() < 0.5) spark(x, y, c.z, rand(-0.2, 0.2), -0.6, rand(-0.2, 0.2), g, 0.4, 0.02); }); if (e === epoch) firework(c.x + ox, 0.8 + h, c.z, s, k > 8 ? 1.15 : 0.9); }));
      await wait(kind === 'draw' ? 4 : 5);
    },
    fade(v, now_) { fadeTo = v; if (now_) S.fade = v; },
    /** Which cell is under a point of the canvas (0..1 from the top left)? */
    hit(u, v) {
      const m = mul(perspective(S.fov, R.aspect, 0.3, 90), lookAt(S.eye, S.look, 0)), f = norm([S.look[0] - S.eye[0], S.look[1] - S.eye[1], S.look[2] - S.eye[2]]), x = norm(cross(f, [0, 1, 0])), y = cross(x, f), t = Math.tan(S.fov / 2), a = (u * 2 - 1) * t * R.aspect, b = (1 - v * 2) * t;
      const d = [f[0] + x[0] * a + y[0] * b, f[1] + x[1] * a + y[1] * b, f[2] + x[2] * a + y[2] * b]; let best = -1;
      if (wild()) {
        const g = groundAt(S.eye, d, S.mid, S.bend); if (!g) return -1; let b = -1, bd = 0.36, bt = 1e9, br = 0, h = -1, hd = 0.56, bk = 1e9;
        for (const c of cells) { if (!c.on) continue; const [cx, cz] = S.lone ? [c.x, c.z] : nearest(CELLS[c.i], g), gd = Math.hypot(cx - g[0], cz - g[1]); if (gd < hd) { hd = gd; h = c.i; const p = bendAt([cx, 0, cz], S.mid, S.bend); bk = Math.hypot(p[0] - S.eye[0], p[1] - S.eye[1], p[2] - S.eye[2]); } if (!pieces[c.i] || gd > 2.2) continue; const p = bendAt([cx, c.y + 0.42, cz], S.mid, S.bend), o = p.map((q, j) => q - S.eye[j]), l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, k = (o[0] * d[0] + o[1] * d[1] + o[2] * d[2]) / l2, r = Math.hypot(o[0] - d[0] * k, o[1] - d[1] * k, o[2] - d[2] * k), t = k * Math.sqrt(l2); if (r < bd && t < bt) { b = c.i; bt = t; br = r; } }
        // a place you can go beats a tree that happens to stand in front of it, unless you clearly mean the tree and it's yours
        const held = pieces.find((p) => p && p.liftTo > 0); return b >= 0 && h >= 0 && h !== b && !pieces[h] && cells[h].markTo > 0 && (bk < bt * 1.03 || br > 0.2 || (held && pieces[b].side !== held.side)) ? h : b >= 0 ? b : h;
      }
      // pieces stand tall: try their bodies first, then the stone
      let bd = 0.36, bt = 1e9, br = 0; for (const c of cells) if (c.on && pieces[c.i]) { const o = [c.x - S.eye[0], c.y + 0.33 - S.eye[1], c.z - S.eye[2]], l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, k = (o[0] * d[0] + o[1] * d[1] + o[2] * d[2]) / l2, r = Math.hypot(o[0] - d[0] * k, o[1] - d[1] * k, o[2] - d[2] * k); if (r < bd && k < bt) { best = c.i; bt = k; br = r; } }
      const k = -S.eye[1] / d[1], gx = S.eye[0] + d[0] * k, gz = S.eye[2] + d[2] * k; let g = -1, gd = 0.56;
      if (R.theme.rings) { const rr = Math.hypot(gx, gz), r = Math.round(rr - GAP), n = 6 * r; if (d[1] < 0 && r >= 1 && r <= 4) { const i = LOOP[r][((Math.round((Math.atan2(gz, gx) / TAU) * n) % n) + n) % n]; if (cells[i].on) g = i; } else if (rr < 0.5 && cells[LOOP[0][0]].on) g = LOOP[0][0]; }
      else if (d[1] < 0) for (const c of cells) if (c.on) { const r = Math.hypot(c.x - gx, c.z - gz); if (r < gd) { gd = r; g = c.i; } }
      // a place you can go beats a piece that happens to stand in front of it, unless you clearly mean the piece and it's yours
      const held = pieces.find((p) => p && p.liftTo > 0); if (best >= 0 && g >= 0 && g !== best && !pieces[g] && cells[g].markTo > 0 && (k < bt * 1.02 || br > 0.2 || (held && pieces[best].side !== held.side))) return g; return best >= 0 ? best : g; },
    /** Where a cell is on screen (0..1 from the top left). */
    project(i, h = 0.2) { const m = mul(perspective(S.fov, R.aspect, 0.3, 90), lookAt(S.eye, S.look, 0)), [x, y, z] = wild() ? bendAt([...(S.lone ? pos(i) : nearest(CELLS[i], S.mid))].toSpliced(1, 0, cells[i].y + h), S.mid, S.bend) : [cells[i].x, cells[i].y + h, cells[i].z], w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / w) * 0.5 + 0.5, 0.5 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * 0.5]; },
    /** The two pieces as pictures, for the scoreboard. */
    /** Pictures of the two pieces for the scoreboard. Borrows the stage for a moment and puts everything back. */
    portraits(size = 192) {
      const out = [], held = [...pieces], away = [...loose], bits_ = chips.splice(0), c = cells[30], at0 = [c.y, c.base, c.x, c.z]; pieces.fill(null); loose.clear(); c.y = c.base = c.x = c.z = 0; const put_ = [S.mid, S.bend, S.lone, S.sky]; if (wild()) { S.mid = [0, 0]; S.bend = 0.01; S.lone = true; S.sky = light(0.45, 0, 0); }
      for (const s of [SHARD, BLOB]) { const p = pieces[30] = piece(s, 30); p.near = []; p.glow = 0.4; if (s === BLOB) p.nuc = [0.06, 0.12]; const bird = p.set?.[0].bird; if (bird) p.set[0].spin = -0.55; if (glim()) { p.yaw = Math.PI + 0.5; p.glow = s ? 2.2 : 0.8; if (p.set) p.set.forEach((q) => { q.kind = 0; q.c0 = 0; }); } build(true); N.drops = N.glows = 0; out.push(R.portrait({ ...S, eye: bird ? [0.3, 1.9, 2.8] : [0.3, 1.35, 3.1], look: [glim() && s ? -0.18 : 0, glim() ? (s ? 0.84 : 0.44) : wild() ? 0.47 : s ? 0.31 : 0.45, 0], lit: 1, fov: glim() ? (s ? 0.285 : 0.34) : wild() ? (s ? 0.36 : 0.40) : s ? 0.34 : bird ? 0.38 : 0.40, dim: 1, time: 1, night: 0, hole: 0.0001, feed: 0, flash: [0, 0, 0] }, size)); drop(p); pieces[30] = null; }
      held.forEach((p, i) => { pieces[i] = p; }); away.forEach((p) => loose.add(p)); chips.push(...bits_); [c.y, c.base, c.x, c.z] = at0; [S.mid, S.bend, S.lone, S.sky] = put_; build(); return out; },
  };
  return api;
}
