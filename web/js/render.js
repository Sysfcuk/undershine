// The renderer: turns lists of columns, crystals, blobs and lights into a frame. It knows nothing
// about the game; stage.js fills the lists.
import { program, instanced, texture, target, mul, perspective, lookAt, invert, norm, cross, dot, clamp, seeded, leanQuat } from './gl.js';
import * as S from './shaders.js';
import * as RF from './ringfall.js';
import * as EW from './everwild.js';
import * as GW from './glimmer.js';
import { themeOf } from './themes.js';

export const SLOTS = 64; // blobs the data texture can hold
export const COORDS = []; // axial cell coordinates, in the rules engine's order
for (let r = -4; r <= 4; r++) for (let q = -4; q <= 4; q++) if (Math.abs(q + r) <= 4) COORDS.push([q, r]);
export const place = (q, r) => [q + r / 2, r * 0.8660254];
export const CELLS = COORDS.map(([q, r]) => place(q, r));
// The same 61 cells as rings: ring r is a circle cut into 6r equal arcs. Arcs that touch are exactly
// the cells that are neighbours in the hexagon, and stay so however far each ring turns.
const DIRS = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
export const LOOP = [0, 1, 2, 3, 4].map((r) => Array.from({ length: r ? 6 * r : 1 }, (_, k) => { const s = r ? Math.floor(k / r) : 0, j = r ? k % r : 0, a = DIRS[s], b = DIRS[(s + 2) % 6]; return COORDS.findIndex(([q, w]) => q === a[0] * r + b[0] * j && w === a[1] * r + b[1] * j); }));
export const RINGOF = COORDS.map((_, i) => { for (let r = 0; r < 5; r++) { const k = LOOP[r].indexOf(i); if (k >= 0) return [r, k]; } });
export const GAP = 0.55; // how much further out each ring sits, to leave room for the hole in the middle

const TIERS = [
  { name: 'lowest', px: 0.42e6, dpr: 1, msaa: 0, mirror: 0, steps: 18, bounces: 2 },
  { name: 'low', px: 0.75e6, dpr: 1.25, msaa: 0, mirror: 0, steps: 20, bounces: 2 },
  { name: 'medium', px: 1.0e6, dpr: 1.75, msaa: 0, mirror: 0.33, steps: 24, bounces: 3 },
  { name: 'high', px: 1.7e6, dpr: 2, msaa: 0, mirror: 0.4, steps: 28, bounces: 4 },
  { name: 'highest', px: 2.8e6, dpr: 2, msaa: 4, mirror: 0.5, steps: 34, bounces: 5 },
];
export const TOP_TIER = TIERS.length - 1;

// ---------------------------------------------------------------- meshes
function columnMesh() {
  // a hexagonal prism with a chamfered rim; the skirt reaches far down (the shader stretches it)
  const P = [], N = [], ring = (r, y) => [...Array(6)].map((_, k) => { const a = (k / 6) * Math.PI * 2 + Math.PI / 6; return [Math.cos(a) * r, y, Math.sin(a) * r]; });
  const R = 0.5 / Math.cos(Math.PI / 6) * 0.965, a = ring(R - 0.045, 0), b = ring(R, -0.04), c = ring(R, -2);
  const tri = (x, y, z, n) => { for (const v of [x, y, z]) { P.push(...v); N.push(...n); } };
  for (let k = 0; k < 6; k++) {
    const j = (k + 1) % 6, an = ((k + 0.5) / 6) * Math.PI * 2 + Math.PI / 6, out = [Math.cos(an), 0, Math.sin(an)];
    tri([0, 0, 0], a[j], a[k], [0, 1, 0]);
    const bev = norm([out[0], 0.9, out[2]]);
    tri(a[k], a[j], b[k], bev); tri(a[j], b[j], b[k], bev);
    tri(b[k], b[j], c[k], out); tri(b[j], c[j], c[k], out);
  }
  return { attribs: [[new Float32Array(P), 3], [new Float32Array(N), 3]] };
}
function crystalMesh() {
  // the hull of the planes the shader traces (at height 4; the shader moves the tip)
  const planes = [], NY = 0.56, NX = 0.8285;
  for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; planes.push([[Math.cos(a), 0, Math.sin(a)], 0.8660254]); }
  for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; planes.push([[Math.cos(a) * NX, NY, Math.sin(a) * NX], NY * (4 + S.TIPS[i])]); }
  planes.push([[0, -1, 0], 0]);
  const faces = planes.map(() => []);
  for (let i = 0; i < 13; i++) for (let j = i + 1; j < 13; j++) for (let k = j + 1; k < 13; k++) {
    const [a, b, c] = [planes[i], planes[j], planes[k]], bc = cross(b[0], c[0]), d = dot(a[0], bc);
    if (Math.abs(d) < 1e-6) continue;
    const ca = cross(c[0], a[0]), ab = cross(a[0], b[0]), p = [0, 1, 2].map((x) => (a[1] * bc[x] + b[1] * ca[x] + c[1] * ab[x]) / d);
    if (planes.some((q) => dot(q[0], p) > q[1] + 1e-4)) continue;
    for (const f of [i, j, k]) if (!faces[f].some((v) => Math.hypot(v[0] - p[0], v[1] - p[1], v[2] - p[2]) < 1e-4)) faces[f].push(p);
  }
  const P = [], F = [];
  faces.forEach((vs, f) => {
    if (vs.length < 3) return;
    const n = planes[f][0], c = [0, 1, 2].map((x) => vs.reduce((s, v) => s + v[x], 0) / vs.length), u = norm(cross(Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], n)), w = cross(n, u);
    const ang = (v) => Math.atan2(dot(w, v.map((x, i) => x - c[i])), dot(u, v.map((x, i) => x - c[i])));
    vs.sort((a, b) => ang(a) - ang(b));
    for (let i = 1; i + 1 < vs.length; i++) for (const v of [vs[0], vs[i], vs[i + 1]]) { P.push(...v); F.push(f); }
  });
  return { attribs: [[new Float32Array(P), 3], [new Float32Array(F), 1]] };
}
function diamondMesh() {
  // two four-sided pyramids base to base; the shader stretches them (heights here are fractions)
  const P = [], F = [], w = S.WAIST, c = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4], A = [a[0], w, a[1]], B = [b[0], w, b[1]]; P.push(...A, 0, 1, 0, ...B, ...A, ...B, 0, 0, 0); F.push(i, i, i, i + 4, i + 4, i + 4); }
  return { attribs: [[new Float32Array(P), 3], [new Float32Array(F), 1]] };
}
function craneMesh() {
  // an origami crane, wings along z, both faces of every fold. F: 0 body, 1 neck, 2 head, 3 tail, 4 wing
  const T = [], t = (f, ...v) => T.push([f, v]), B = [0, 0.05, 0], X = [0.30, 0.27, 0], K = [-0.30, 0.27, 0], U = [0, 0.50, 0];
  for (const s of [1, -1]) {
    const S1 = [0, 0.30, 0.17 * s]; for (const e of [X, K]) { t(0, B, e, S1); t(0, U, e, S1); }
    const N0 = [0.20, 0.32, 0.06 * s], N1 = [0.32, 0.22, 0], NT = [0.70, 0.90, 0]; t(1, N0, N1, NT); t(2, NT, [0.66, 0.80, 0.045 * s], [0.98, 0.72, 0]);
    const A0 = [-0.20, 0.32, 0.06 * s], A1 = [-0.32, 0.22, 0], AT = [-0.92, 0.86, 0]; t(3, A0, A1, AT);
    const F1 = [0.36, 0.34, 0.06 * s], M = [0.02, 0.47, 0.09 * s], K1 = [-0.36, 0.34, 0.06 * s], W = [0.04, 0.50, 1.0 * s], W2 = [-0.26, 0.47, 0.80 * s]; t(4, F1, M, W); t(4, M, W2, W); t(4, M, K1, W2);
  }
  const P = [], F = []; for (const back of [0, 1]) for (const [f, v] of T) for (const k of back ? [0, 2, 1] : [0, 1, 2]) { P.push(...v[k]); F.push(f); }
  return { attribs: [[new Float32Array(P), 3], [new Float32Array(F), 1]] };
}
// Ringfall's tile, star and rock. A tile is a slab in the shader's own terms (across the arc, up, outwards);
// the vertex shader bends it round its ring.
function arcMesh() {
  const P = [], N = [], I = [], nu = 14, nv = 5, quad = (a, b, c, d) => { for (const [p, n, i] of [a, b, c, a, c, d]) { P.push(...p); N.push(...n); I.push(i); } }, U = (i) => (i / nu) * 2 - 1, V = (j) => (j / nv) * 2 - 1, C = 0.032, D = -0.15;
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) quad(...[[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]].map(([a, b]) => [[U(a), 0, V(b)], [0, 1, 0], C]));
  const side = (n, at, m) => { const bev = norm([n[0], 0.9, n[1]]), s = norm([n[0], -0.1, n[1]]); for (let i = 0; i < m; i++) { const a = at(i / m), b = at((i + 1) / m), p = (q, y) => [q[0], y, q[1]]; quad([p(a, 0), bev, C], [p(b, 0), bev, C], [p(b, -C), bev, 0], [p(a, -C), bev, 0]); quad([p(a, -C), s, 0], [p(b, -C), s, 0], [p(b, D), s, 0.05], [p(a, D), s, 0.05]); } };
  side([0, 1], (t) => [t * 2 - 1, 1], nu); side([0, -1], (t) => [t * 2 - 1, -1], nu); side([1, 0], (t) => [1, t * 2 - 1], nv); side([-1, 0], (t) => [-1, t * 2 - 1], nv);
  return { attribs: [[new Float32Array(P), 3], [new Float32Array(N), 3], [new Float32Array(I), 1]] };
}
function ballMesh(nu, nv) {
  const P = [], at = (i, j) => { const a = (i / nu) * Math.PI * 2, b = (j / nv) * Math.PI; return [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)]; };
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]; if (j) P.push(...a, ...b, ...c); if (j < nv - 1) P.push(...a, ...c, ...d); }
  return { attribs: [[new Float32Array(P), 3]] };
}
const QUAD = { attribs: [[new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), 2]] };
const BOX = (() => { const o = []; for (const [a, b, c] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) for (const s of [-1, 1]) for (const [u, v] of (s > 0 ? [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] : [[-1, -1], [1, 1], [1, -1], [-1, -1], [-1, 1], [1, 1]])) { const p = [0, 0, 0]; p[a] = s; p[b] = u; p[c] = v; o.push(...p); } return { attribs: [[new Float32Array(o), 3]] }; })();

// The theme's piece colours. Changed in place, so pieces already on the board take the new ones.
export const GEMS = [0, 1, 2, 3, 4].map(() => [0, 0, 0]), JELLY = [0, 0, 0];
const paint = (to, from) => from.forEach((v, i) => { if (Array.isArray(v)) paint(to[i], v); else to[i] = v; });

export function createRenderer(canvas, themeId) {
  let theme = themeOf(themeId), neon = theme.id === 'synthwave', paper = theme.id === 'inkfold', rings = !!theme.rings, wild = !!theme.wild, glim = !!theme.glim; paint(GEMS, theme.gems); paint(JELLY, theme.jelly);
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  if (!gl) throw new Error('webgl2');
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('webgl2-float');
  gl.getExtension('OES_texture_float_linear');
  const HDR = [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT];
  const maxSamples = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES)?.[0] || 0;

  const programs = {}; // one set per theme, compiled the first time it's shown
  const compile = () => programs[theme.id] ||= ((prog, S) => ({
    env: prog(gl, S.QUAD_VS, S.ENV_FS, 'env'), noise: prog(gl, S.QUAD_VS, S.NOISE_FS, 'noise'), splat: prog(gl, S.SPLAT_VS, S.SPLAT_FS, 'splat'),
    ...(!wild && { column: prog(gl, S.COLUMN_VS, S.COLUMN_FS, 'column') }), crystal: prog(gl, S.CRYSTAL_VS, S.CRYSTAL_FS, 'crystal'), ...(!wild && !glim && { jelly: prog(gl, S.JELLY_VS, S.JELLY_FS, 'jelly') }),
    water: prog(gl, S.WATER_VS, S.WATER_FS, 'water'), back: prog(gl, S.QUAD_VS, S.BACK_FS, 'back'), glow: prog(gl, S.GLOW_VS, S.GLOW_FS, 'glow'), drop: prog(gl, S.DROP_VS, S.DROP_FS, 'drop'),
    down: prog(gl, S.QUAD_VS, S.DOWN_FS, 'down'), up: prog(gl, S.QUAD_VS, S.UP_FS, 'up'), final: prog(gl, S.QUAD_VS, S.FINAL_FS, 'final'),
    ...(glim && Object.fromEntries(['LAND', 'LIMB', 'ROPE', 'FIELD', 'PIECE'].map((k) => [k.toLowerCase(), prog(gl, S[k + '_VS'], S[k + '_FS'], k)]))),
    ...(rings && { rock: prog(gl, S.ROCK_VS, S.ROCK_FS, 'rock'), lens: prog(gl, S.QUAD_VS, S.LENS_FS, 'lens') }),
    ...(wild && Object.fromEntries(['LAND', 'GRASS', 'TRUNK', 'LEAF', 'FLOWER', 'FLAKE', 'MOUND', 'CLOUD'].map((k) => [k.toLowerCase(), prog(gl, S[k + '_VS'], S[k === 'FLOWER' ? 'LEAF_FS' : k + '_FS'], k)]))),
  }))((g, ...src) => { const name = src.pop(); return program(g, ...src.map((s) => theme.id !== 'lake' ? s.trimStart().replace('\n', `\n#define ${neon ? 'NEON' : paper ? 'PAPER' : wild ? 'WILD' : glim ? 'GLIM' : 'COSMOS'}\n`) : s), name); }, rings ? { ...S, ...RF } : wild ? { ...S, ...EW } : glim ? { ...S, ...GW } : S);
  let P = compile();
  const empty = gl.createVertexArray();
  const tri = () => { gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  const bind = (unit, tex, kind = gl.TEXTURE_2D) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, tex); };

  // ---- baked once: environment cube, noise
  const env = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, env);
  for (let f = 0; f < 6; f++) gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, 0, HDR[0], 256, 256, 0, HDR[1], HDR[2], null);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const tmp = gl.createFramebuffer();
  function bakeEnv() {
  gl.bindFramebuffer(gl.FRAMEBUFFER, tmp); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.activeTexture(gl.TEXTURE0);
  gl.useProgram(P.env.p); gl.viewport(0, 0, 256, 256);
  for (let f = 0; f < 6; f++) { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, env, 0); gl.uniform1i(P.env.u.uFace, f); tri(); }
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, env); gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
  }
  bakeEnv();
  // the noise is kept twice: 8-bit for the stone (quick to sample), 16-bit for the water, whose long
  // smooth slopes would show the steps
  const grain = (...fmt) => { const n = texture(gl, 512, 512, ...fmt, { min: gl.LINEAR_MIPMAP_LINEAR, wrap: gl.REPEAT }); gl.bindFramebuffer(gl.FRAMEBUFFER, target(gl, n)); gl.viewport(0, 0, 512, 512); gl.useProgram(P.noise.p); tri(); gl.bindTexture(gl.TEXTURE_2D, n); gl.generateMipmap(gl.TEXTURE_2D); return n; };
  const fine = grain(...HDR), noise = grain(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic'); if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  const light = texture(gl, 160, 160, ...HDR), lightFb = target(gl, light);
  const blobTex = texture(gl, SLOTS, 5, gl.RGBA32F, gl.RGBA, gl.FLOAT, { filter: gl.NEAREST });
  const blobs = new Float32Array(SLOTS * 5 * 4).fill(0); blobs.fill(-1, SLOTS * 3 * 4);

  // ---- instance buffers
  const col = columnMesh(), cry = crystalMesh();
  const L = {
    board: instanced(gl, col, 3, 61), cave: instanced(gl, col, 3, 1700, gl.STATIC_DRAW), crystals: instanced(gl, cry, 4, 900), decor: instanced(gl, cry, 4, 260, gl.STATIC_DRAW),
    jelly: instanced(gl, BOX, 1, SLOTS), splats: instanced(gl, QUAD, 3, 400), glows: instanced(gl, QUAD, 3, 2600), drops: instanced(gl, QUAD, 2, 700), water: instanced(gl, QUAD, 1, 1, gl.STATIC_DRAW),
  };
  const boards_ = { hex: L.board, rings: instanced(gl, arcMesh(), 3, 61) }, rocks = instanced(gl, ballMesh(7, 5), 2, 1500, gl.STATIC_DRAW); let nRocks = 0;
  { const rnd = seeded(5), d = rocks.data; for (; nRocks < 1500; nRocks++) { const k = rnd(), r = 5.45 + Math.pow(k, 0.85) * 12, thin = Math.abs(r - 8.3) < 0.75 ? 0.25 : 1; d.set([r, rnd() * 6.2832, -0.22 + (rnd() - 0.5) * 0.14 * (1 + k), thin * (0.016 + 0.085 * Math.pow(rnd(), 7) + 0.022 * rnd()), rnd(), rnd(), 0, 0], nRocks * 8); } rocks.upload(nRocks); }
  L.board = boards_[rings ? 'rings' : 'hex'];
  const solids_ = { ringfall: instanced(gl, ballMesh(30, 18), 4, 900), lake: L.crystals, synthwave: instanced(gl, diamondMesh(), 4, 900), inkfold: instanced(gl, craneMesh(), 4, 900) }; solids_.everwild = solids_.glimmerwood = solids_.lake; const drops_ = [L.drops, instanced(gl, QUAD, 2, 2200)]; let W3 = null, tier = 3; const world = () => { if (!W3) { W3 = EW.createWild(gl, COORDS, place); W3.tier = tier; } }; let wood = null; const thicket = () => { if (!wood) { wood = GW.createGlim(gl); wood.tier = tier; } }; if (glim) thicket(); if (wild) { L.drops = drops_[1]; world(); } L.crystals = solids_[theme.id];
  const N = { board: 61, cave: 0, crystals: 0, decor: 0, jelly: 0, splats: 0, glows: 0, drops: 0 };

  /** The cave: a skirt of broken columns, stepping stones, and walls that open towards the light. */
  function cave() {
    if (rings || wild || glim) { N.cave = N.decor = 0; return; }
    const rnd = seeded(77), d = L.cave.data; let n = 0;
    const mouth = Math.atan2(-0.42, -1);
    for (let r = -26; r <= 26; r++) for (let q = -26; q <= 26; q++) {
      const hd = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)); if (hd <= 4 || hd > 26 || n >= 1690) continue;
      const [x, z] = place(q, r), R = Math.hypot(x, z), a = Math.atan2(x, z), rn = rnd(), wave = Math.sin(x * 0.55 + 1.3) * Math.cos(z * 0.47 - 0.6) + 0.5 * Math.sin(x * 1.3 - z * 1.1);
      let da = Math.abs(((a - mouth + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      let h;
      if (hd === 5) h = -0.18 - rn * 0.42 - (rnd() < 0.3 ? 0.6 : 0);
      else if (hd === 6) h = -0.42 - rn * 0.55 + wave * 0.12;
      else if (R < 11.5) h = -0.95 + wave * 0.42 + rn * 0.22;
      else {
        const open = clamp((da - 0.36) / 0.55), w = clamp((R - 11.5) / 9);
        h = -0.9 + open * (Math.pow(w, 0.8) * (6.5 + wave * 1.6) + rn * 1.1 * w + 0.3) + (1 - open) * wave * 0.25;
      }
      if (paper && R >= 11.5) h = h < 0 ? h : h * 0.62; // low, stepped hills
      if (neon) { // a few loose tiles, then open floor, then the city: towers with streets between, parting for the sun
        const w = clamp((R - 12.5) / 10), open = clamp((da - 0.34) / 0.45), keep = rnd();
        if (hd <= 6 ? keep > 0.14 : R < 12.5 || keep < 0.42 || !open) continue;
        h = hd <= 6 ? -0.36 - rn * 0.2 : -0.3 + open * (0.5 + Math.pow(rn, 2.4) * (3.5 + 8.5 * w));
      }
      if (h < -0.72) continue;
      d.set([x, h, z, 1], n * 12); [d[n * 12 + 1], d[n * 12 + 2]] = [z, h];
      d.set([0, 0, 0, -1, 0, 0, 0, rnd()], n * 12 + 4); n++;
    }
    N.cave = n; L.cave.upload(n);
    // wild crystals growing out of the rock
    const e = L.decor.data; let m = 0;
    const cluster = (x, y, z, size, k, tint) => { for (let i = 0; i < k && m < 258; i++) {
      const c = GEMS[(tint + (i % 3 === 2 ? 1 : 0)) % 5], yaw = rnd() * 6.28, lean = i ? 0.25 + rnd() * 0.55 : rnd() * 0.12, s = size * (i ? 0.45 + rnd() * 0.45 : 1);
      e.set([x + Math.cos(yaw) * lean * size * 0.25, y - 0.12, z + Math.sin(yaw) * lean * size * 0.25, s * 0.17, ...leanQuat(yaw, lean, rnd() * 6), ...c.map((v) => v * 0.9), 0.05, 4.2 + rnd() * 3.5, -0.1 - rnd() * 9, 0.7, y - 0.15], m * 16); m++; } };
    if (!neon && !paper) for (const near of [true, false]) for (let i = 0; i < n; i++) {
      const x = d[i * 12], z = d[i * 12 + 1], h = d[i * 12 + 2], R = Math.hypot(x, z);
      if (near && R > 4.9 && R < 8.6 && h > -0.7 && rnd() < 0.2) cluster(x, h, z, 0.42 + rnd() * 0.5, 4, (rnd() * 5) | 0);
      if (!near && !neon && R > 11 && h > 0 && rnd() < 0.05) cluster(x, h, z, 1.2 + rnd() * 1.7, 5, (rnd() * 5) | 0);
    }
    N.decor = m; if (m) L.decor.upload(m);
  }
  cave();

  // ---- frame buffers, rebuilt when the size or quality changes
  let W = 0, H = 0, FB = null, mips = [];
  function free(f) { if (!f) return; for (const t of f.tex) gl.deleteTexture(t); for (const b of f.fb) gl.deleteFramebuffer(b); for (const r of f.rb) gl.deleteRenderbuffer(r); }
  const mirrorOf = (q) => theme.matte ? 0 : glim ? Math.max(q.mirror, 0.28) : q.mirror; // (the wood is nothing without its reflection)
  function resize(force) {
    const q = TIERS[tier], cw = canvas.clientWidth || innerWidth, ch = canvas.clientHeight || innerHeight;
    const s = Math.min(Math.min(devicePixelRatio || 1, q.dpr), Math.sqrt(q.px / (cw * ch)));
    const w = Math.max(2, Math.round(cw * s)), h = Math.max(2, Math.round(ch * s));
    if (!force && w === W && h === H) return;
    W = canvas.width = w; H = canvas.height = h; free(FB);
    const f = FB = { tex: [], fb: [], rb: [] }, T = (...a) => { const t = texture(gl, ...a); f.tex.push(t); return t; }, F = (...a) => { const b = target(gl, ...a); f.fb.push(b); return b; };
    f.color = T(W, H, ...HDR); if (rings) f.lensed = T(W, H, ...HDR); f.depth = T(W, H, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, { filter: gl.NEAREST }); f.main = F(f.color, f.depth); if (rings) { f.lensFb = F(f.lensed); f.lit = F(f.lensed, f.depth); }
    const n = Math.min(q.msaa, maxSamples);
    if (n) {
      f.ms = gl.createFramebuffer(); f.fb.push(f.ms); gl.bindFramebuffer(gl.FRAMEBUFFER, f.ms);
      for (const [fmt, at] of [[gl.RGBA16F, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) { const r = gl.createRenderbuffer(); f.rb.push(r); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, fmt, W, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r); }
    }
    const mi = mirrorOf(q); if (mi) { f.mw = Math.round(W * mi); f.mh = Math.round(H * mi); f.mirror = T(f.mw, f.mh, ...HDR); const d = T(f.mw, f.mh, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, { filter: gl.NEAREST }); f.mfb = F(f.mirror, d); }
    mips = []; let mw = W, mh = H;
    for (let i = 0; i < 6 && Math.min(mw, mh) > 12; i++) { mw = Math.max(1, mw >> 1); mh = Math.max(1, mh >> 1); const a = T(mw, mh, ...HDR), b = T(mw, mh, ...HDR); mips.push({ w: mw, h: mh, a, fa: F(a), b, fb: F(b) }); }
  }

  const NEAR = 0.3, FAR = 90; let flat = null;
  function common(p, v) {
    const u = p.u; gl.useProgram(p.p);
    gl.uniformMatrix4fv(u.uVP, false, v.vp); gl.uniform3fv(u.uCam, v.eye);
    if (u.uTime) gl.uniform1f(u.uTime, v.s.time); if (u.uClip) gl.uniform1f(u.uClip, v.clip ? 1 : 0); if (u.uDim) gl.uniform1f(u.uDim, v.s.dim);
    if (u.uNight) gl.uniform1f(u.uNight, v.s.night || 0); if (u.uBeat) gl.uniform1f(u.uBeat, v.s.beat || 0); if (u.uScroll) gl.uniform1f(u.uScroll, v.s.scroll || 0); if (u.uHole) gl.uniform1f(u.uHole, v.s.hole ?? 0.19); if (u.uFeed) gl.uniform1f(u.uFeed, v.s.feed || 0);
    if (u.uFlash) { gl.uniform3fv(u.uFlash, v.s.flash); gl.uniform3fv(u.uFlashAt, v.s.flashAt); }
    if (u.uEye) gl.uniform3fv(u.uEye, v.s.eye);
    if (glim) { const s = v.s; if (u.uRipples) gl.uniform4fv(u.uRipples, s.ripples); if (u.uPx) gl.uniform1f(u.uPx, 2 * Math.tan(s.fov / 2) / v.h); if (u.uShare) gl.uniform1f(u.uShare, s.share); if (u.uSolo) gl.uniform1f(u.uSolo, v.solo ? 1 : 0); if (u.uLit) gl.uniform1f(u.uLit, s.lit); if (u.uGems) gl.uniform3fv(u.uGems, GEMS.flat()); }
    if (wild) { // the ball, and the time of day
      const s = v.s, k = s.sky; if (u.uMid) gl.uniform2fv(u.uMid, s.mid); if (u.uBend) gl.uniform1f(u.uBend, s.bend); if (u.uShift) gl.uniform2f(u.uShift, 0, 0); if (u.uLone) gl.uniform1f(u.uLone, s.lone ? 1 : 0); if (u.uSeason) gl.uniform1f(u.uSeason, s.season); if (u.uMist) gl.uniform1f(u.uMist, s.mist); if (u.uFlashAt) gl.uniform3fv(u.uFlashAt, EW.bendAt(s.flashAt, s.mid, s.bend));
      for (const [n, c] of [['uSun', k.sun], ['uSunC', k.c], ['uAmb', k.amb], ['uZen', k.zen], ['uHor', k.hor], ['uHaze', k.haze]]) if (u[n]) gl.uniform3fv(u[n], c); if (u.uList) gl.uniform1i(u.uList, 5); if (u.uCells) gl.uniform1i(u.uCells, 6); }
    if (u.uEnv) gl.uniform1i(u.uEnv, 0); if (u.uLight) gl.uniform1i(u.uLight, 1); if (u.uNoise) gl.uniform1i(u.uNoise, 2); if (u.uBlobs) gl.uniform1i(u.uBlobs, 3);
  }
  /** Draw something at every copy of the board near enough to see (it's kept only once). */
  function copies(p, v, f) { const m = v.s.mid; for (const [i, [x, z]] of EW.LATTICE.entries()) { if (i && (v.solo || v.s.lone || Math.hypot(x + v.s.anchor[0] - m[0], z + v.s.anchor[1] - m[1]) > 9.5)) continue; gl.uniform2f(p.u.uShift, x, z); f(); } }
  function solids(v, q) {
    if (wild) {
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); W3.solids(P, common, v, GEMS.flat()); common(P.crystal, v); if (N.crystals) copies(P.crystal, v, () => L.crystals.draw(N.crystals));
      common(P.drop, v); if (v.msaa) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); if (N.drops) copies(P.drop, v, () => L.drops.draw(N.drops)); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); return;
    }
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE); gl.frontFace(v.clip ? gl.CW : gl.CCW);
    common(P.crystal, v); gl.uniform1i(P.crystal.u.uBounces, v.clip ? 2 : q.bounces); L.crystals.draw(N.crystals); if (!v.solo) L.decor.draw(N.decor);
    if (glim) { if (!v.solo) { common(P.column, v); L.board.draw(N.board); wood.solids(P, common, v); } common(P.drop, v); if (v.msaa) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); L.drops.draw(N.drops); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); if (v.solo) wood.lights(P, common, v); return; }
    common(P.jelly, v); gl.uniform1f(P.jelly.u.uPixel, 2 * Math.tan(v.s.fov / 2) / v.h); gl.uniform1i(P.jelly.u.uSteps, v.clip ? 12 : q.steps);
    if (v.msaa) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    L.jelly.draw(N.jelly);
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    if (!v.solo) { common(P.column, v); if (rings) gl.disable(gl.CULL_FACE); L.board.draw(N.board); L.cave.draw(N.cave); if (rings) { common(P.rock, v); rocks.draw(tier > 1 ? nRocks : 700); } }
    gl.disable(gl.CULL_FACE); gl.frontFace(gl.CCW);
    common(P.drop, v); if (v.msaa) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); L.drops.draw(N.drops); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
  }
  function glows(v, late = 0) { if (glim) wood.lights(P, common, v); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); common(P.glow, v); gl.uniform1f(P.glow.u.uLate, late); if (wild) copies(P.glow, v, () => L.glows.draw(N.glows)); else L.glows.draw(N.glows); gl.depthMask(true); gl.disable(gl.BLEND); }
  const view = (s, eye, w, h, extra) => { const pr = perspective(s.fov, w / h, NEAR, FAR); return { s, eye, w, h, pr, vp: mul(pr, lookAt(eye, s.look, s.roll || 0)), ...extra }; };

  function uploads() {
    gl.bindTexture(gl.TEXTURE_2D, blobTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, SLOTS, 5, gl.RGBA, gl.FLOAT, blobs);
    for (const k of ['board', 'crystals', 'jelly', 'splats', 'glows', 'drops']) { N[k] = Math.min(N[k], L[k].capacity); if (N[k]) L[k].upload(N[k]); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, lightFb); gl.viewport(0, 0, 160, 160); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); if (wild) { // (the board's edges meet, so what's shed near one shows at the other)
      W3.upload(); W3.bind(); common(P.splat, flat); for (const [x, z] of EW.LATTICE.slice(0, flat.s.lone ? 1 : 7)) { gl.uniform2f(P.splat.u.uShift, x, z); L.splats.draw(N.splats); } } else { gl.useProgram(P.splat.p); L.splats.draw(N.splats); } gl.disable(gl.BLEND);
    if (glim) wood.upload(); bind(0, env, gl.TEXTURE_CUBE_MAP); bind(1, light); bind(2, noise); bind(3, blobTex);
  }

  // Nearest columns first, so the ones they hide are never shaded (half the frame's cost on small GPUs).
  let sortedAt = [1e9, 0]; const order = [], packed = new Float32Array(1700 * 12);
  function sortCave(e) {
    if (Math.hypot(e[0] - sortedAt[0], e[2] - sortedAt[1]) < 1.5) return; sortedAt = [e[0], e[2]];
    const d = L.cave.data; order.length = 0; for (let i = 0; i < N.cave; i++) order.push([(d[i * 12] - e[0]) ** 2 + (d[i * 12 + 1] - e[2]) ** 2, i]); order.sort((a, b) => a[0] - b[0]);
    order.forEach(([, i], k) => packed.set(d.subarray(i * 12, i * 12 + 12), k * 12)); d.set(packed.subarray(0, N.cave * 12)); L.cave.upload(N.cave);
  }

  /** Draw a frame. `s`: eye, look, roll, fov, time, dim, flash, focus, blur, bloom, vig, sat, fade, ripples. */
  function draw(s) {
    const q = { ...TIERS[tier], mirror: mirrorOf(TIERS[tier]) }; /* paper has no reflections */ const v = view(s, s.eye, W, H, { msaa: !!FB.ms }), Y = S.WATER_Y; flat = v; uploads(); if (!wild) sortCave(s.eye);
    if (q.mirror) {
      const e = [s.eye[0], 2 * Y - s.eye[1], s.eye[2]], flip = new Float32Array([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 2 * Y, 0, 1]);
      const m = { ...v, eye: e, vp: mul(v.vp, flip), clip: true, msaa: false, h: FB.mh };
      gl.bindFramebuffer(gl.FRAMEBUFFER, FB.mfb); gl.viewport(0, 0, FB.mw, FB.mh); gl.disable(gl.DEPTH_TEST);
      common(P.back, m); gl.uniformMatrix4fv(P.back.u.uInv, false, invert(m.vp)); tri(); gl.clear(gl.DEPTH_BUFFER_BIT); solids(m, q); glows(m);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, FB.ms || FB.main); gl.viewport(0, 0, W, H); gl.disable(gl.DEPTH_TEST);
    common(P.back, v); gl.uniformMatrix4fv(P.back.u.uInv, false, invert(v.vp)); tri(); gl.clear(gl.DEPTH_BUFFER_BIT);
    solids(v, q);
    if (wild) { W3.water(P, common, v, invert(v.vp), s.ripples); W3.clouds(P, common, v); }
    else { common(P.water, v); gl.uniform1i(P.water.u.uMirror, 4); gl.uniform1f(P.water.u.uMirrorOn, q.mirror ? 1 : 0); gl.uniform2f(P.water.u.uRes, W, H); gl.uniform4fv(P.water.u.uRipples, s.ripples);
    if (rings) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); }
    if (q.mirror) bind(4, FB.mirror); bind(2, fine); L.water.draw(1); bind(2, noise); }
    glows(v);
    if (FB.ms) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, FB.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, FB.main); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST); }
    if (rings) { // bend what's been drawn round the hole, then add the lights on top
      gl.disable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, FB.lensFb); common(P.lens, v); const u = P.lens.u; bind(4, FB.color); bind(5, FB.depth); gl.uniform1i(u.uTex, 4); gl.uniform1i(u.uDepth, 5); gl.uniformMatrix4fv(u.uInv, false, invert(v.vp)); gl.uniform1f(u.uReach, s.reach); gl.uniform1f(u.uInner, s.inner); gl.uniform1i(u.uSteps, [30, 38, 48, 58, 72][tier]); tri(); bind(5, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, FB.lit); gl.enable(gl.DEPTH_TEST); glows(v, 1);
    } const drawn = rings ? FB.lensed : FB.color;
    // ---- finishing: a chain of blurs gives both the glow and the depth of field
    gl.disable(gl.DEPTH_TEST); gl.useProgram(P.down.p); gl.uniform1i(P.down.u.uTex, 0);
    let src = drawn, sw = W, sh = H;
    mips.forEach((m, i) => { bind(0, src); gl.uniform2f(P.down.u.uPx, 1 / sw, 1 / sh); gl.uniform1f(P.down.u.uFirst, i ? 0 : 1); gl.bindFramebuffer(gl.FRAMEBUFFER, m.fa); gl.viewport(0, 0, m.w, m.h); tri(); src = m.a; sw = m.w; sh = m.h; });
    gl.useProgram(P.up.p); gl.uniform1i(P.up.u.uTex, 0); gl.uniform1i(P.up.u.uBase, 1);
    let prev = mips[mips.length - 1].a;
    for (let i = mips.length - 2; i >= 0; i--) { const m = mips[i], n = mips[i + 1]; bind(0, prev); bind(1, m.a); gl.uniform2f(P.up.u.uPx, 1 / n.w, 1 / n.h); gl.uniform1f(P.up.u.uMix, 0.62); gl.bindFramebuffer(gl.FRAMEBUFFER, m.fb); gl.viewport(0, 0, m.w, m.h); tri(); prev = m.b; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); const u = P.final.u; gl.useProgram(P.final.p);
    [['uTex', drawn], ['uBloom', mips[0].b], ['uSoft', mips[1].a], ['uSofter', mips[2].a], ['uDepth', FB.depth]].forEach(([k, t], i) => { bind(i, t); gl.uniform1i(u[k], i); });
    gl.uniform1f(u.uTime, s.time % 100); gl.uniform1f(u.uFocus, s.focus); gl.uniform1f(u.uBlur, s.blur); gl.uniform1f(u.uBloomAmt, s.bloom); gl.uniform1f(u.uVig, s.vig); gl.uniform1f(u.uSat, s.sat); gl.uniform1f(u.uFade, s.fade); gl.uniform1f(u.uSmooth, FB.ms ? 0 : 1); gl.uniform2f(u.uNF, NEAR, FAR); if (u.uRes) gl.uniform2f(u.uRes, W, H);
    tri();
  }

  /** Render whatever is in the lists on its own, on a clear background, and return it as an image URL. */
  function portrait(s, size = 192) {
    const n = size * 2, t = texture(gl, n, n, ...HDR), d = texture(gl, n, n, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, { filter: gl.NEAREST }), f = target(gl, t, d);
    const v = view(s, s.eye, n, n, { solo: true }); flat = v; uploads(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(0, 0, n, n); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    solids(v, TIERS[TOP_TIER]);
    const px = new Float32Array(n * n * 4); gl.readPixels(0, 0, n, n, gl.RGBA, gl.FLOAT, px); gl.deleteTexture(t); gl.deleteTexture(d); gl.deleteFramebuffer(f);
    const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'), im = g.createImageData(n, n);
    const tone = (x) => { x *= 1.05; return 255 * Math.pow(clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)), 1 / 2.2); };
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = ((n - 1 - y) * n + x) * 4, j = (y * n + x) * 4; for (let k = 0; k < 3; k++) im.data[j + k] = tone(px[i + k]); im.data[j + 3] = 255 * clamp(px[i + 3]); }
    g.putImageData(im, 0, 0);
    const o = document.createElement('canvas'); o.width = o.height = size; const og = o.getContext('2d'); og.imageSmoothingQuality = 'high'; og.drawImage(c, 0, 0, size, size);
    return o.toDataURL();
  }

  function setTheme(id) { const t = themeOf(id); if (t === theme) return; theme = t; neon = t.id === 'synthwave'; paper = t.id === 'inkfold'; const was = [rings, glim, FB.mirror ? 1 : 0]; rings = !!t.rings; wild = !!t.wild; glim = !!t.glim; if (wild) world(); if (glim) thicket(); L.drops = drops_[wild ? 1 : 0]; paint(GEMS, t.gems); paint(JELLY, t.jelly); P = compile(); L.crystals = solids_[t.id]; L.board = boards_[rings ? 'rings' : 'hex']; if (was[0] !== rings || was[1] !== glim || was[2] !== (mirrorOf(TIERS[tier]) ? 1 : 0)) resize(true); bakeEnv(); sortedAt = [1e9, 0]; cave(); }

  resize(true);
  return { setTheme, get world() { return W3; }, get wood() { return wood; }, get theme() { return theme; }, gl, lists: L, counts: N, blobs, draw, resize, portrait, get aspect() { return W / H; }, get size() { return [W, H]; }, get tier() { return tier; }, setTier(t) { t = clamp(t, 0, TOP_TIER); if (t !== tier) { tier = t; if (W3) W3.tier = t; if (wood) wood.tier = t; resize(true); } }, view: (s) => view(s, s.eye, W, H) };
}
