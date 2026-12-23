// The state of a game: boards, moves, endings, history. The rules themselves live in the WebAssembly core.
import { COORDS, LOOP, RINGOF } from './render.js';

export const CORE = (async () => { const res = await fetch(new URL('../undershine.wasm', import.meta.url)); return (await WebAssembly.instantiate(await res.arrayBuffer(), {})).instance.exports; })();
export const QUIET_LIMIT = 24;
const at = (q, r) => COORDS.findIndex(([a, b]) => a === q && b === r), far = (q, r) => Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
const bit = (i) => 1n << BigInt(i), U = (x) => BigInt.asUintN(64, x);
export const bits = (m) => { const o = []; for (let i = 0; i < 61; i++) if ((m >> BigInt(i)) & 1n) o.push(i); return o; };
export const count = (m) => bits(m).length;
const mask = (list) => list.reduce((m, i) => m | bit(i), 0n);
const board = (keep) => mask(COORDS.map((c, i) => (keep(...c) ? i : -1)).filter((i) => i >= 0));
const turnRound = (list) => list.map(([q, r]) => [-q, -r]);

// Every board looks the same when turned half way round, and that swaps the two sides: so it's fair.
const CORNERS = [[-4, 4], [4, 0], [0, -4]];
export const BOARDS = [
  { id: 'shallows', name: 'Shallows', about: 'Small and quick', cells: board((q, r) => far(q, r) <= 3), start: [[-3, 3], [3, 0], [0, -3]] },
  { id: 'lagoon', name: 'Lagoon', about: 'A ring around open water', cells: board((q, r) => far(q, r) > 1), start: CORNERS },
  { id: 'petals', name: 'Petals', about: 'Six points, one deep centre', cells: board((q, r) => far(q, r) && !(far(q, r) === 4 && (Math.abs(q) === 2 || Math.abs(r) === 2) && (Math.abs(q + r) === 2 || Math.abs(q + r) === 4))), start: CORNERS },
  { id: 'narrows', name: 'Narrows', about: 'Two shores, three crossings', cells: board((q, r) => r !== 0 || [-2, 0, 2].includes(q)), start: [[-4, 4], [-2, 4], [0, 4]] },
  { id: 'expanse', name: 'Expanse', about: 'The whole board, no holes', cells: board(() => true), start: CORNERS },
];
// Boards that move. Rings turn one place (`spin`, by ring) after every third move, and a ring can be
// swallowed (`falls`: at which turning) with everything on it.
export const EVERY = 3;
const ring = (q, r) => far(q, r), arc = (q, r) => { const [n, k] = RINGOF[at(q, r)]; return n ? k / (6 * n) : 0; };
export const ORBITS = [
  { id: 'infall', name: 'Infall', about: 'The inner rings get swallowed', cells: board((q, r) => ring(q, r)), start: CORNERS, spin: [0, 1, 1, 1, 1], falls: [0, 4, 10, 0, 0] },
  { id: 'orrery', name: 'Orrery', about: 'Four full rings, all turning', cells: board((q, r) => ring(q, r)), start: CORNERS, spin: [0, 1, 1, 1, 1], falls: [0, 0, 0, 0, 0] },
  { id: 'counterspin', name: 'Counterspin', about: 'Every ring turns against the next', cells: board((q, r) => ring(q, r) && !(ring(q, r) === 3 && RINGOF[at(q, r)][1] % 3 === 1)), start: CORNERS, spin: [0, 1, -1, 1, -1], falls: [0, 0, 0, 0, 0] },
  { id: 'ferries', name: 'Ferries', about: 'Six ferries between two shores', cells: board((q, r) => [1, 2, 4].includes(ring(q, r)) || (ring(q, r) === 3 && RINGOF[at(q, r)][1] % 3 === 0)), start: CORNERS, spin: [0, 1, 1, -1, 1], falls: [0, 7, 0, 0, 0] },
  { id: 'spiral', name: 'Spiral', about: 'Two arms that wind themselves up', cells: board((q, r) => { const n = ring(q, r), a = (arc(q, r) * 2 + n * 0.11 + 0.08) % 1; return n && (n === 1 || a < 0.62); }), start: null, spin: [0, 1, 1, 1, 1], falls: [0, 0, 0, 0, 0] },
];
{ const b = ORBITS.at(-1), tips = bits(b.cells).filter((i) => RINGOF[i][0] === 4 && RINGOF[i][1] < 12).sort((x, y) => RINGOF[x][1] - RINGOF[y][1]); b.start = [tips[0], tips[2], tips.at(-1)].map((i) => COORDS[i]); }
// Boards with no edge: the hexagon wraps round on itself, so every cell has six neighbours. An empty cell
// with one side's pieces all round it fills in by itself.
const WRAP = [[0, 0], [9, -4], [4, 5], [-5, 9], [-9, 4], [-4, -5], [5, -9]], apart = (a, b) => Math.min(...WRAP.map(([x, y]) => far(a[0] - b[0] + x, a[1] - b[1] + y)));
const SPREAD = [[3, 0], [-3, 3], [0, -3]], lakes = (...cs) => { const h = cs.flatMap(([q, r]) => [[q, r], [-q, -r]]); return board((q, r) => !h.some(([a, b]) => a === q && b === r)); };
const thirds = (list) => list.flatMap(([q, r]) => [[q, r], [r, -q - r], [-q - r, q]]); // the same three ways round
// Nobody has a corner to hide in here, so everyone starts in pairs: a piece alone in the open is picked off
// before the game has begun. Each second piece goes beside its partner, as far from the other side as it can.
const paired = (cells) => {
  const on = new Set(bits(cells).map((i) => String(COORDS[i]))); let best = null, far_ = 0;
  for (const a of [[3, 0], [4, 0]]) for (const d of [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]]) {
    const own = [...thirds([a]), ...thirds([[a[0] + d[0], a[1] + d[1]]])], foe = turnRound(own); if (!own.every((c) => on.has(String(c)))) continue;
    const gap = own.reduce((t, c) => t + Math.min(...foe.map((f) => apart(c, f))), 0); if (gap > far_) { far_ = gap; best = own; }
  }
  return best;
};
export const WILDS = [
  { id: 'evermore', name: 'Evermore', about: 'No edges, no corners, no lakes', cells: board(() => true), wild: true },
  { id: 'greatlake', name: 'Great Lake', about: 'One wide water, land all round it', cells: board((q, r) => far(q, r) > 1), wild: true },
  { id: 'dewponds', name: 'Dewponds', about: 'Little ponds all over the place', cells: lakes([0, 0], ...thirds([[2, -1], [4, -1]]).slice(0, 6)), wild: true },
  { id: 'isthmus', name: 'Isthmus', about: 'Six lakes and the paths between', cells: lakes(...thirds([[2, 1], [3, 1]])), wild: true },
].map((b) => ({ ...b, start: paired(b.cells) }));
// Boards strung with lights, wired in series. Land on a string and the current runs from there both ways,
// turning every enemy on it, until it comes to a gap. (A string that ends where it began is a loop.)
const HEAD = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]], walk = (from, way) => [...way].reduce((p, d) => [...p, [p.at(-1)[0] + HEAD[d][0], p.at(-1)[1] + HEAD[d][1]]], [from]);
const sixth = (l, n) => { for (; n > 0; n--) l = l.map(([q, r]) => [-r, q + r]); return l; }, both = (l) => [l, turnRound(l)], wire = (ls) => ls.map((l) => l.map((c) => at(...c)));
const PAIRS = [...CORNERS, ...thirds([[3, 1]])]; // (in pairs, or a beginner is wiped out before the lights are up)
export const LIGHTS = [
  { id: 'pinwheel', name: 'Pinwheel', about: 'Six short strings, curling out', cells: board((q, r) => far(q, r)), strings: wire([0, 1, 2, 3, 4, 5].map((k) => sixth(walk([1, 0], '011'), k))) },
  { id: 'garlands', name: 'Garlands', about: 'Four long strings and three pools', cells: lakes([0, 0], [2, -1]), strings: wire([...both(walk([-3, 0], '505050')), ...both(walk([-3, 3], '050505'))]) },
  { id: 'snowflake', name: 'Snowflake', about: 'Three strings that cross in the middle', cells: board(() => true), strings: wire([0, 1, 2].map((k) => sixth(walk([-3, 0], '000000'), k))) },
  { id: 'carousel', name: 'Carousel', about: 'One loop, round a pool', cells: board((q, r) => far(q, r)), strings: wire([walk([2, 0], '223344550011')]) },
  { id: 'longwalk', name: 'Long Walk', about: 'One string of twenty-three lights', cells: board(() => true), strings: wire([walk([-2, -2], '0000001' + '2333333' + '2' + '1000000')]) },
].map((b) => ({ ...b, start: PAIRS }));
const dayRandom = (key) => { let s = key ^ 0x5bd1e995; return () => { s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d); s = Math.imul(s ^ (s >>> 12), 0x297a2d39); s ^= s >>> 15; return (s >>> 0) / 4294967296; }; };
const joined = (cells) => { const all = bits(cells), seen = new Set([all[0]]), todo = [all[0]]; while (todo.length) { const [q, r] = COORDS[todo.pop()]; for (const j of all) if (!seen.has(j) && far(COORDS[j][0] - q, COORDS[j][1] - r) === 1) { seen.add(j); todo.push(j); } } return seen.size === all.length; };
/** The day's moving board: its own gaps, its own spins, and perhaps a ring that won't last. */
export function dailyOrbit(date = new Date()) {
  const key = date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate(), rnd = dayRandom(key * 7 + 3);
  for (;;) {
    const holes = new Set(), n = Math.floor(rnd() * 6); while (holes.size < n * 2) { const r = 1 + Math.floor(rnd() * 4), k = Math.floor(rnd() * 6 * r); if (r === 4 && k % 4 === 0) continue; holes.add(LOOP[r][k]); holes.add(LOOP[r][(k + 3 * r) % (6 * r)]); }
    const cells = board((q, r) => ring(q, r) && !holes.has(at(q, r))), spin = [0, 1, 2, 3, 4].map((r) => (r ? (rnd() < 0.68 ? 1 : -1) : 0)), a = 4 + Math.floor(rnd() * 3); const falls = [0, rnd() < 0.6 ? a : 0, rnd() < 0.35 ? a + 4 + Math.floor(rnd() * 3) : 0, 0, 0];
    if (joined(cells)) return { id: 'daily-orbit', key, name: 'Daily', about: date.toLocaleDateString(undefined, { day: 'numeric', month: 'long' }), cells, start: CORNERS, spin, falls };
  }
}
/** The day's world: its own scatter of lakes, kept clear of where the sides begin. */
export function dailyWild(date = new Date()) {
  const key = date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate(), rnd = dayRandom(key * 11 + 5);
  for (;;) {
    const h = [], n = 3 + Math.floor(rnd() * 6), home = [...SPREAD, ...turnRound(SPREAD)]; while (h.length < n) { const c = COORDS[Math.floor(rnd() * 61)]; if (home.some((s) => apart(s, c) < 1) || h.some((s) => String(s) === String(c))) continue; h.push(c); }
    const cells = lakes(...h), start = paired(cells); if (start && joined(cells) && bits(cells).every((i) => bits(cells).filter((j) => apart(COORDS[i], COORDS[j]) === 1).length > 2)) return { id: 'daily-wild', key, name: 'Daily', about: date.toLocaleDateString(undefined, { day: 'numeric', month: 'long' }), cells, start, wild: true };
  }
}
/** The day's walk: two or three pairs of strings, wandering, and a pool or two between them. */
export function dailyLit(date = new Date()) {
  const key = date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate(), rnd = dayRandom(key * 13 + 1), home = new Set([...PAIRS, ...turnRound(PAIRS)].map(String));
  for (;;) {
    const used = new Set(), strings = [], n = rnd() < 0.5 ? 2 : 3; let tries = 0;
    while (strings.length < n * 2 && tries++ < 60) { // (each keeps off the others, and off itself)
      const len = 5 + Math.floor(rnd() * 4), p = [COORDS[Math.floor(rnd() * 61)]]; let d = Math.floor(rnd() * 6); const own = new Set();
      const free = (c) => far(...c) <= 4 && !home.has(String(c)) && !used.has(String(c)) && !own.has(String(c)) && !own.has(String(turnRound([c])[0])) && String(c) !== '0,0'; if (!free(p[0])) continue; own.add(String(p[0]));
      while (p.length < len) { const turn = [0, 1, 5, 0].map((t) => [(d + t) % 6, rnd()]).sort((a, b) => a[1] - b[1]).map(([t]) => t), g = turn.find((t) => free([p.at(-1)[0] + HEAD[t][0], p.at(-1)[1] + HEAD[t][1]])); if (g === undefined) break; d = g; p.push([p.at(-1)[0] + HEAD[g][0], p.at(-1)[1] + HEAD[g][1]]); own.add(String(p.at(-1))); }
      if (p.length < 5) continue; for (const c of [...p, ...turnRound(p)]) used.add(String(c)); strings.push(p, turnRound(p));
    }
    if (strings.length < 4) continue; const h = []; for (let k = Math.floor(rnd() * 4); k > 0; k--) { const c = COORDS[Math.floor(rnd() * 61)]; if (!used.has(String(c)) && !home.has(String(c))) h.push(c); }
    const cells = lakes(...h); if (joined(cells)) return { id: 'daily-lit', key, name: 'Daily', about: date.toLocaleDateString(undefined, { day: 'numeric', month: 'long' }), cells, start: PAIRS, strings: wire(strings) };
  }
}
/** A new board every day, the same for everyone. */
export function daily(date = new Date()) {
  const key = date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate(), rnd = dayRandom(key);
  for (;;) {
    const holes = new Set(), n = 3 + Math.floor(rnd() * 5), start = rnd() < 0.7 ? CORNERS : [[-4, 4], [0, 4], [4, 0]]; while (holes.size < n * 2) { const [q, r] = COORDS[Math.floor(rnd() * 61)]; if (far(q, r) === 4 && (!q || !r || !(q + r))) continue; holes.add(at(q, r)); holes.add(at(-q, -r)); }
    const cells = board((q, r) => !holes.has(at(q, r)));
    if (joined(cells)) return { id: 'daily', key, name: 'Daily', about: date.toLocaleDateString(undefined, { day: 'numeric', month: 'long' }), cells, start };
  }
}

export class Game {
  /** `near`: the side that starts nearest the viewer (and moves first). */
  constructor(core, b, near = 0) {
    this.core = core; this.board = b; const a = mask(b.start.map((c) => at(...c))), z = mask(turnRound(b.start).map((c) => at(...c)));
    this.p = near ? [z, a] : [a, z]; this.turn = near; this.first = near; this.quiet = 0; this.over = false; this.log = []; this.snaps = [[...this.p]];
    this.cells = b.cells; this.grounds = [this.cells]; this.lastAt = -1; this.spins = b.spin ? b.spin.slice(1).reduce((m, v, k) => m | ((v + 1) << (4 * k)), 0) : 0; this.falls = b.spin ? b.falls.slice(1).reduce((m, v, k) => m | (v << (8 * k)), 0) : 0;
  }
  get lit() { return !!this.board.strings; }
  /** Tell the rules about this board's strings (they remember only one board's at a time). */
  string() { if (Game.strung === this.board) return; Game.strung = this.board; this.core.lit_clear(); for (const s of this.board.strings) s.forEach((c, k) => this.core.lit_add(c, k ? 0 : 1)); }
  /** The way the current would run from `to`: along each string in each direction, up to the first gap. */
  runs(to, from = -1) {
    const o = [], full = (i) => this.owner(i) >= 0 && i !== from; for (const s of this.board.strings || []) { const loop = s.length > 3 && s[0] === s.at(-1), l = loop ? s.slice(0, -1) : s, n = l.length, k = l.indexOf(to); if (k < 0) continue;
      for (const d of [1, -1]) { const r = []; for (let j = 1; j < n; j++) { const p = k + d * j; if (!loop && (p < 0 || p >= n)) break; const c = l[(p + n) % n]; if (!full(c)) break; r.push(c); } if (r.length) o.push(r); } }
    return o;
  }
  get moving() { return !!this.board.spin; }
  get wild() { return !!this.board.wild; }
  /** Moves until the rings next turn (counting the one about to be played). */
  get until() { return EVERY - (this.log.length % EVERY); }
  /** Which ring goes at the coming turning, if any. */
  get doomed() { return this.moving ? this.board.falls.indexOf(Math.floor(this.log.length / EVERY) + 1, 1) : -1; }
  /** Where a cell is after one turning. */
  turned(i) { const [r, k] = RINGOF[i], n = 6 * r; return r ? LOOP[r][(k + this.board.spin[r] + n) % n] : i; }
  /** What the opponent needs to know to think. */
  ask(skill) { return { me: this.p[this.turn], foe: this.p[1 - this.turn], board: this.cells, skill: Math.round(skill), strings: this.board.strings || null, wild: this.wild, moving: this.moving, spins: this.spins, falls: this.falls, clock: this.log.length }; }
  revolve() { // the rings turn; one may fall
    const n = this.log.length / EVERY, gone = this.board.falls.indexOf(n, 1), lost = gone > 0 ? LOOP[gone].filter((i) => (this.cells >> BigInt(i)) & 1n) : [], toll = [0, 1].map((s) => lost.filter((i) => this.owner(i) === s).length), t = (m) => U(this.core.turned(m, this.spins, this.falls, n));
    this.p = [t(this.p[0]), t(this.p[1])]; this.cells = t(this.cells); this.lastAt = lost.includes(this.lastAt) ? -1 : this.turned(this.lastAt); return { spin: this.board.spin, gone, lost, toll };
  }
  get empty() { return this.cells & ~(this.p[0] | this.p[1]); }
  score(s) { return count(this.p[s]); }
  owner(i) { return (this.p[0] >> BigInt(i)) & 1n ? 0 : (this.p[1] >> BigInt(i)) & 1n ? 1 : -1; }
  targets(i, s = this.turn) { return bits(U((this.wild ? this.core.wild_targets : this.core.targets)(i, this.p[s], this.p[1 - s], this.cells))); }
  near(i) { return U((this.wild ? this.core.wild_near : this.core.near)(i)); }
  isStep(a, b) { return !!((this.near(a) >> BigInt(b)) & 1n); }
  /** What landing on `to` would turn (and where from: leaping off a string leaves a gap in it). */
  flips(to, s = this.turn, from = -1) { if (!this.lit) return bits(this.near(to) & this.p[1 - s]); this.string(); return bits(U(this.core.lit_turns(from < 0 ? to : from, to, this.p[s], this.p[1 - s]))); }
  /** Play a move. Returns what the stage needs to show it. */
  play(from, to) {
    const s = this.turn, step = this.isStep(from, to), flips = this.flips(to, s, from), runs = this.lit ? this.runs(to, step ? -1 : from) : null, f = mask(flips); this.p[s] = (step ? this.p[s] : this.p[s] & ~bit(from)) | bit(to) | f; this.p[1 - s] &= ~f; this.quiet = step ? 0 : this.quiet + 1;
    const o = { from, to, step, flips, runs, side: s, grown: [], fill: null, turning: null }; this.log.push([from, to]); this.lastAt = to; this.turn = 1 - s;
    if (this.wild) { const g = U(this.core.wild_enclosed(this.p[s], this.p[1 - s], this.cells)); this.p[s] |= g; o.grown = bits(g); if (g) this.quiet = 0; }
    if (this.empty && this.moving && this.log.length % EVERY === 0) o.turning = this.revolve();
    if (!this.empty) this.over = true; else if ((this.wild ? this.core.wild_stuck : this.core.stuck)(this.p[1 - s], this.p[s], this.cells)) { o.fill = bits(this.empty); this.p[s] |= this.empty; this.over = true; } else if (this.quiet >= QUIET_LIMIT) { this.over = true; o.quiet = true; }
    this.snaps.push([...this.p]); this.grounds.push(this.cells); return o;
  }
  /** Go back `n` turns. */
  undo(n) { const log = this.log.slice(0, Math.max(0, this.log.length - n)), g = new Game(this.core, this.board, this.first); for (const [a, b] of log) g.play(a, b); Object.assign(this, { p: g.p, turn: g.turn, quiet: g.quiet, over: false, log: g.log, snaps: g.snaps, cells: g.cells, grounds: g.grounds, lastAt: g.lastAt }); }
  get winner() { const d = this.score(0) - this.score(1); return d > 0 ? 0 : d < 0 ? 1 : -1; }
}
