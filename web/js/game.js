// The state of a game: boards, moves, endings, history. The rules themselves live in the WebAssembly core.
import { COORDS } from './render.js';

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
/** A new board every day, the same for everyone. */
export function daily(date = new Date()) {
  const key = date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate(); let s = key ^ 0x5bd1e995; const rnd = () => { s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d); s = Math.imul(s ^ (s >>> 12), 0x297a2d39); s ^= s >>> 15; return (s >>> 0) / 4294967296; };
  for (;;) {
    const holes = new Set(), n = 3 + Math.floor(rnd() * 5), start = rnd() < 0.7 ? CORNERS : [[-4, 4], [0, 4], [4, 0]]; while (holes.size < n * 2) { const [q, r] = COORDS[Math.floor(rnd() * 61)]; if (far(q, r) === 4 && (!q || !r || !(q + r))) continue; holes.add(at(q, r)); holes.add(at(-q, -r)); }
    const cells = board((q, r) => !holes.has(at(q, r))), all = bits(cells), seen = new Set([all[0]]), todo = [all[0]]; while (todo.length) { const [q, r] = COORDS[todo.pop()]; for (const j of all) if (!seen.has(j) && far(COORDS[j][0] - q, COORDS[j][1] - r) === 1) { seen.add(j); todo.push(j); } }
    if (seen.size === all.length) return { id: 'daily', key, name: 'Daily', about: date.toLocaleDateString(undefined, { day: 'numeric', month: 'long' }), cells, start };
  }
}

export class Game {
  /** `near`: the side that starts nearest the viewer (and moves first). */
  constructor(core, b, near = 0) {
    this.core = core; this.board = b; const a = mask(b.start.map((c) => at(...c))), z = mask(turnRound(b.start).map((c) => at(...c)));
    this.p = near ? [z, a] : [a, z]; this.turn = near; this.first = near; this.quiet = 0; this.over = false; this.log = []; this.snaps = [[...this.p]];
  }
  get empty() { return this.board.cells & ~(this.p[0] | this.p[1]); }
  score(s) { return count(this.p[s]); }
  owner(i) { return (this.p[0] >> BigInt(i)) & 1n ? 0 : (this.p[1] >> BigInt(i)) & 1n ? 1 : -1; }
  targets(i, s = this.turn) { return bits(U(this.core.targets(i, this.p[s], this.p[1 - s], this.board.cells))); }
  isStep(a, b) { return !!((U(this.core.near(a)) >> BigInt(b)) & 1n); }
  flips(to, s = this.turn) { return bits(U(this.core.near(to)) & this.p[1 - s]); }
  /** Play a move. Returns what the stage needs to show it. */
  play(from, to) {
    const s = this.turn, step = this.isStep(from, to), flips = this.flips(to), f = mask(flips); this.p[s] = (step ? this.p[s] : this.p[s] & ~bit(from)) | bit(to) | f; this.p[1 - s] &= ~f; this.quiet = step ? 0 : this.quiet + 1;
    const o = { from, to, step, flips, side: s, fill: null }; this.log.push([from, to]); this.turn = 1 - s;
    if (!this.empty) this.over = true; else if (this.core.stuck(this.p[1 - s], this.p[s], this.board.cells)) { o.fill = bits(this.empty); this.p[s] |= this.empty; this.over = true; } else if (this.quiet >= QUIET_LIMIT) { this.over = true; o.quiet = true; }
    this.snaps.push([...this.p]); return o;
  }
  /** Go back `n` turns. */
  undo(n) { const log = this.log.slice(0, Math.max(0, this.log.length - n)), g = new Game(this.core, this.board, this.first); for (const [a, b] of log) g.play(a, b); Object.assign(this, { p: g.p, turn: g.turn, quiet: g.quiet, over: false, log: g.log, snaps: g.snaps }); }
  get winner() { const d = this.score(0) - this.score(1); return d > 0 ? 0 : d < 0 ? 1 : -1; }
}
