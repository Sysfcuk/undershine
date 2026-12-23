// The game as you meet it: screens, input, turns, coaching and results.
import { createRenderer, COORDS, CELLS, LOOP, RINGOF, TOP_TIER } from './render.js';
import { createStage } from './stage.js';
import { createAudio } from './audio.js';
import { THEMES, themeOf } from './themes.js';
import { BOARDS, ORBITS, WILDS, LIGHTS, EVERY, CORE, Game, bits, daily, dailyOrbit, dailyWild, dailyLit } from './game.js';

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)], body = document.body, canvas = $('#view');
const KEY = 'undershine';
const S = Object.assign({ music: true, sfx: true, numbers: true, calm: matchMedia('(prefers-reduced-motion: reduce)').matches, brisk: false, gfx: 'auto', theme: 'lake', tier: matchMedia('(pointer: coarse)').matches ? 2 : 3, opp: 'even', board: 'lagoon', orbit: 'infall', orbited: 0, planet: 'evermore', wilded: 0, string: 'pinwheel', strung: 0, side: 0, rating: 14, taught: false, record: {}, save: null }, (() => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } })());
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* private mode */ } };

const LEVELS = [
  { id: 'even', name: 'Even match', about: 'Adjusts as you play, so it stays close' },
  { id: 'veryeasy', name: 'Very easy', about: 'Barely paying attention', skill: 0 },
  { id: 'easy', name: 'Easy', about: 'Still learning, and misses a lot', skill: 20 },
  { id: 'medium', name: 'Medium', about: 'Sees your next move coming', skill: 44 },
  { id: 'hard', name: 'Hard', about: 'Plans several moves ahead', skill: 70 },
  { id: 'expert', name: 'Expert', about: 'Very hard to beat', skill: 94 },
  { id: 'two', name: 'Two players', about: 'Take turns on this screen' },
];
const NAMES = { bolt: 'Lightning', wave: 'Shockwave', meteor: 'Meteor fall', prism: 'Prism', spikes: 'Crystal surge', freeze: 'Deep freeze', resonate: 'Resonance', plunge: 'Undertow', vortex: 'Whirlwind', comet: 'Ricochet', geyser: 'Geyser', rockets: 'Skyrockets', crush: 'Implosion', tendril: 'Tendrils', rain: 'Slime rain', bubble: 'Bubble up', loop: 'Ring of fire', nova: 'Supernova', siphon: 'Siphon', warp: 'Gravity wave', petals: 'Blossom storm', thaw: 'The thaw', vines: 'Wild vines', rainbow: 'Rainbow', butterflies: 'Butterflies', blizzard: 'Blizzard', snowball: 'Snowball', icicles: 'Icicles', aurora: 'Northern lights', frostbite: 'Frostbite', current: 'Lights up', mistletoe: 'Mistletoe', ribbons: 'Ribbons', spiral: 'Neon spiral', sign: 'Neon star', blackout: 'Lights out', baubles: 'Baubles', stampede: 'Stampede', flake: 'Snowflake', lasso: 'Fairy lights' };
let SIDE = themeOf(S.theme).sides, side = SIDE.map((s) => s.toLowerCase()); // what this theme calls the two sides
const level = () => LEVELS.find((l) => l.id === S.opp) || LEVELS[0];
const dayOf = (key) => key ? new Date(Math.floor(key / 1e4), Math.floor(key / 100) % 100 - 1, key % 100) : new Date();
const boardOf = (id, key) => id === 'daily' ? daily(dayOf(key)) : id === 'daily-orbit' ? dailyOrbit(dayOf(key)) : id === 'daily-wild' ? dailyWild(dayOf(key)) : id === 'daily-lit' ? dailyLit(dayOf(key)) : [...BOARDS, ...ORBITS, ...WILDS, ...LIGHTS].find((b) => b.id === id) || BOARDS[1];
const rings = () => S.theme === 'ringfall', wild = () => S.theme === 'everwild', glim = () => S.theme === 'glimmerwood', slot = () => rings() ? 'orbit' : wild() ? 'planet' : glim() ? 'string' : 'board', chosen = () => boardOf(S[slot()]), has = (m) => (i) => !!((m >> BigInt(i)) & 1n); // (ringfall, everwild and glimmerwood have boards of their own, and each remembers its own choice)

let R, st, core; const audio = createAudio(null, S.theme), neon = () => S.theme === 'synthwave', colour = (v) => getComputedStyle(body).getPropertyValue(v).trim();
let game = null, me = 0, two = false, opp = 'even', gen = 0, busy = false, sel = -1, tg = [], aim = -1, kb = -1, hinted = null, demo = false, skip = null;
const screen = (s) => { body.dataset.screen = s; };
const say = (t) => { $('#say').textContent = t; };
const mine = () => game && !busy && !demo && !game.over && body.dataset.screen === 'game' && (two || game.turn === me);

// ---------------------------------------------------------------- the opponent
const worker = new Worker(new URL('./ai-worker.js', import.meta.url)); let asked = 0; const waiting = new Map();
worker.onmessage = ({ data }) => { waiting.get(data.id)?.(data); waiting.delete(data.id); };
const think = (g, skill) => new Promise((ok) => { const id = ++asked; waiting.set(id, ok); worker.postMessage({ id, ...g.ask(skill) }); });
const skillOf = () => opp === 'even' ? S.rating : LEVELS.find((l) => l.id === opp)?.skill ?? 20;

// ---------------------------------------------------------------- scoreboard, labels, coach
const shown = [-1, -1];
function hud(live) {
  const n = [0, 1].map((s) => live ? CELLS.reduce((k, _, i) => k + (st.owner(i) === s), 0) : game.score(s)), all = bits(game.cells).length;
  for (const s of [0, 1]) { const w = $('#who' + s); $('#n' + s).textContent = n[s]; $('#t' + s).style.width = (n[s] / all) * 100 + '%'; if (shown[s] >= 0 && n[s] > shown[s]) { w.classList.remove('bump'); void w.offsetWidth; w.classList.add('bump'); } shown[s] = n[s]; w.classList.toggle('on', !game.over && game.turn === s && !live || (live && w.classList.contains('on'))); }
  const lead = (n[me] - n[1 - me]) / Math.max(8, n[0] + n[1]); audio.mood((n[0] + n[1]) / all, two ? 0 : lead * 1.6, (n[0] - n[1]) / Math.max(8, n[0] + n[1]));
  $('[data-do=undo]').disabled = !game.log.length || (!two && game.log.length < 2 && game.turn === me); $('[data-do=hint]').disabled = !mine(); dial(live);
}
/** The countdown to the next turning, and what it will do. */
function dial(live) {
  const el = $('#dial'); el.hidden = !game?.moving || demo; if (el.hidden) { st.foretell(null, 0, -1); return; } if (live) return;
  const n = game.until, gone = game.doomed, f = game.over ? 0 : n; [...el.querySelectorAll('i')].forEach((x, k) => x.classList.toggle('on', k < EVERY - f)); el.classList.toggle('now', n === 1); el.classList.toggle('fall', gone > 0);
  const next = game.board.falls.filter((t) => t && t > game.log.length / EVERY).sort((a, b) => a - b)[0], left = next ? next * EVERY - game.log.length : 0;
  $('#dial span').textContent = game.over ? '' : gone > 0 ? (n === 1 ? 'Inner ring falls after this move' : `Inner ring falls in ${n} moves`) : n === 1 ? 'Rings turn after this move' : left && left <= 9 ? `Inner ring falls in ${left} moves` : `Rings turn in ${n} moves`;
  st.foretell(game.board.spin, game.over ? 0 : n === 1 ? 1 : 0.16, gone);
}
const labels = $('#labels'), tags = new Map();
function numbers() { labels.querySelectorAll('b').forEach((b) => b.remove()); tags.clear(); if (sel < 0 || !S.numbers) return; for (const t of tg) { const n = game.flips(t, game.turn, sel).length; if (n) { const b = document.createElement('b'); b.textContent = '+' + n; labels.append(b); tags.set(t, b); } } place(); }
function place() { for (const [i, b] of tags) { const [x, y] = st.project(i, 0.12); b.style.transform = `translate(${x * innerWidth}px, ${y * innerHeight}px)`; b.classList.toggle('hot', i === aim); } }
function float(i, text, s) { const e = document.createElement('em'), [x, y] = st.project(i, 1.1); e.textContent = text; e.style.setProperty('--c', s ? 'var(--jelly)' : 'var(--shard)'); e.style.left = `calc(${x * 100}% - 24px)`; e.style.top = y * 100 + '%'; labels.append(e); setTimeout(() => e.remove(), 1200); }
const who = () => { const foe = LEVELS.find((l) => l.id === opp).name; [0, 1].forEach((s) => { $('#l' + s).textContent = two ? (game.turn === s && !game.over ? 'Your move' : SIDE[s]) : s === me ? 'You' : foe; }); };
let ran = false, coachT = 0; const coach = (t, ms = 0) => { clearTimeout(coachT); const c = $('#coach'); if (t) c.textContent = t; c.classList.toggle('on', !!t); if (t && ms) coachT = setTimeout(() => c.classList.remove('on'), ms); };
function teach(what) {
  if (demo) return; if (game.moving && what === 'turn' && S.orbited < 3) { // the rings need a word of their own, once each
    if (game.doomed > 0 && S.orbited < 3 && game.until <= 2) { S.orbited = 3; keep(); return coach('The inner ring is about to fall in, with everything on it. Get out while you can.', 7000); }
    if (S.orbited < 1 && game.until === 1) { S.orbited = 1; keep(); return coach('The rings turn after this move, so your neighbours will change. The arrows show which way.', 7000); } }
  if (game.wild && what === 'turn' && S.wilded < 1 && game.log.length > 1) { S.wilded = 1; keep(); return coach(`There’s no edge here. Go off one side and you come back round on the other.${wild() ? ' Drag to roll the planet.' : ''}`, 7000); }
  if (game.lit && S.strung < 2) {
    if (what === 'turn' && S.strung < 1 && game.log.length > 1) { S.strung = 1; keep(); return coach('The strings are wired together. Land on one and your light runs along it, turning everyone, until it meets a gap.', 8000); }
    if (what === 'took' && game.log.at(-1) && ran) { S.strung = 2; keep(); return coach('Your light ran along the string and stopped at the first gap.', 5000); } }
  if (S.taught || two) return; const turns = Math.floor(game.log.length / 2), cap = bits(game.p[me]).some((i) => game.targets(i).some((t) => game.flips(t, me, i).length));
  if (what === 'turn') { if (turns === 0) coach(`Your move. Tap one of your ${themeOf(S.theme).pieces[me]} to pick it up.`); else if (cap && !teach.took) coach('You can reach them. Land beside enemies to turn them to your side.'); else if (turns >= 5) { S.taught = true; keep(); coach(''); } else coach(''); }
  if (what === 'pick') coach(turns === 0 ? 'Gold cells are a step away: grow a new piece there. Blue cells are a leap: the whole piece moves.' : cap && !teach.took ? 'The number is how many you’ll turn.' : '');
  if (what === 'took' && !teach.took) { teach.took = true; coach('Every enemy touching your landing cell joins you.', 4200); }
}

// ---------------------------------------------------------------- picking and playing
function marks() {
  const m = new Map(), last = game?.lastAt ?? -1; if (last >= 0 && !demo && sel < 0) m.set(last, [5, 0.9]);
  if (sel >= 0) { for (const t of tg) m.set(t, [game.isStep(sel, t) ? 1 : 2, 1, t === aim ? 1 : 0]); m.set(sel, [3, 1]); }
  if (hinted && sel < 0) { m.set(hinted[0], [4, 1]); m.set(hinted[1], [4, 1]); }
  if (kb >= 0 && !m.has(kb)) m.set(kb, [3, 0.45]); else if (kb >= 0 && kb !== sel) m.set(kb, [m.get(kb)[0], 1, 1]);
  st.marks(m);
}
function pick(i) { sel = i; aim = -1; tg = i >= 0 ? game.targets(i) : []; st.choose(i); st.fear([]); st.foresee(-1, null); st.focusOn = null; if (i >= 0) { st.show(i, 1.9); audio.pick(game.turn); hinted = hinted && hinted[0] === i ? hinted : null; teach('pick'); if (hinted) aimAt(hinted[1]); } marks(); numbers(); }
function aimAt(i) { if (i === aim) return; aim = tg.includes(i) ? i : -1; st.fear(aim >= 0 ? game.flips(aim, game.turn, sel) : []); st.foresee(aim, aim >= 0 && game.lit ? game.runs(aim, game.isStep(sel, aim) ? -1 : sel) : null); st.focusOn = aim >= 0 ? aim : null; if (aim >= 0) audio.hover(); marks(); place(); }
/** Tap a cell: choose, play, or grow into it from next door. */
function tap(i, was = -1) {
  if (!mine()) return; if (i < 0) return pick(-1);
  if (sel >= 0 && tg.includes(i)) return void go(sel, i);
  if (game.owner(i) === game.turn) { if (was === i) return pick(-1); if (!game.targets(i).length) { st.nudge(i); audio.no(); return; } return pick(i); }
  if (game.owner(i) < 0) { const from = bits(game.p[game.turn]).find((k) => game.isStep(k, i)); if (from != null && sel < 0) return void go(from, i); }
  audio.no(); if (game.owner(i) >= 0) st.nudge(i); pick(-1);
}
async function go(from, to) {
  const g = gen, s = game.turn; if (sel >= 0) { sel = -1; tg = []; } aim = -1; hinted = null; kb = kb >= 0 ? to : -1; numbers(); st.fear([]); st.foresee(-1, null); st.choose(-1); st.focusOn = to; busy = true; const o = game.play(from, to); ran = !!o.runs?.some((r) => r.some((i, k) => k && o.flips.includes(i))); marks(); $('[data-do=hint]').disabled = true; if (!S.taught) coach('');
  if (!demo) save();
  const jump = o.flips.length ? setTimeout(() => {}, 0) : 0; clearTimeout(jump); st.calm = S.calm; await st.move({ ...o, plain: demo }); if (g !== gen) return;
  st.focusOn = null; if (o.flips.length && !demo) { float(to, '+' + o.flips.length, s); if (s === me && !two) teach('took'); }
  if (!demo) say(`${SIDE[s]} ${o.step ? 'steps' : 'leaps'}${o.flips.length ? ` and turns ${o.flips.length}` : ''}. ${SIDE[0]} ${game.score(0)}, ${side[1]} ${game.score(1)}.`);
  if (o.grown?.length) { await st.grow(o.grown, s); if (g !== gen) return; if (!demo) { hud(); say(`${o.grown.length > 1 ? 'Clearings grow' : 'A clearing grows'} in for ${side[s]}.`); if (S.wilded < 2) { S.wilded = 2; keep(); coach(`That gap had only ${side[s]} around it, so it filled in by itself.`, 6000); } } }
  if (o.turning) { const t = o.turning; if (!demo) { $('#dial').classList.add('spin'); if (t.gone > 0) say(`The inner ring falls in, with ${t.toll[0]} ${side[0]} and ${t.toll[1]} ${side[1]}. ${SIDE[0]} ${game.score(0)}, ${side[1]} ${game.score(1)}.`); else say('The rings turn.'); } await st.revolve(t); $('#dial').classList.remove('spin'); if (g !== gen) return; if (!demo) hud(); }
  if (o.fill) { if (!demo) coach(`${SIDE[1 - s]} can’t move, so ${side[s]} takes the rest.`, 3000); await st.wait(0.5); if (g !== gen) return; await st.fill(o.fill, s); if (g !== gen) return; }
  busy = false; next();
}
async function next() {
  const g = gen; if (demo) return demoTurn(g); hud(); marks(); if (game.over) return finish(); save();
  if (two || game.turn === me) { who(); teach('turn'); return; }
  const w = $('#who' + (1 - me)); w.classList.add('busy'); const [m] = await Promise.all([think(game, skillOf()), (async () => { await st.wait(0.35); if (g === gen) st.think(1 - me); await st.wait(0.4); })()]); w.classList.remove('busy'); if (g !== gen || m.from < 0) return; await go(m.from, m.to);
}
const save = () => { S.save = game && !game.over && game.log.length ? { board: game.board.id, key: game.board.key, log: game.log, first: game.first, me, opp } : null; keep(); };

// ---------------------------------------------------------------- starting, leaving, ending
const wide = () => innerWidth > 900 && innerWidth > innerHeight * 1.2;
const layout = () => { const h = innerHeight, low = h < 520; st.pad = body.dataset.screen === 'result' ? (wide() ? { top: 0.03, bottom: 0.03, side: 0.38 } : { top: 0.03, bottom: low ? 0.03 : Math.min(0.55, ($('#result').offsetHeight + 24) / h), side: low ? 0.5 : 0 }) : body.dataset.screen === 'game' || body.dataset.screen === 'finale' ? { top: Math.min(0.2, (low ? 64 : 92) / h), bottom: low ? 0.03 : Math.min(0.2, 118 / h) } : { top: 0, bottom: 0 }; };
function begin(b, o = {}) {
  gen++; demo = false; busy = false; sel = -1; tg = []; hinted = null; kb = -1; opp = o.opp ?? S.opp; two = opp === 'two'; me = o.me ?? S.side; shown.fill(-1); game = new Game(core, b, o.first ?? me); teach.took = false;
  for (const [f, t] of o.log || []) game.play(f, t);
  st.speed = S.brisk ? 1.6 : 1; st.sound = audio; $$('#labels > *').forEach((e) => e.remove()); tags.clear(); coach(''); skip = null; body.classList.remove('cine');
  who();
  screen('game'); layout(); st.orbit.yaw = 0; st.orbit.el = innerHeight > innerWidth * 1.2 ? 1.0 : rings() ? 0.76 : wild() ? 0.92 : glim() ? 0.62 : 0.86; st.orbit.zoom = 1; st.edgeless = game.wild; st.strings = b.strings; st.setBoard(has(game.cells), (i) => game.owner(i)); st.view('play', {}, 2.2); audio.scene('play'); hud(); canvas.focus({ preventScroll: true });
  const g = gen; busy = true; st.wait(o.log ? 0.8 : 1.25).then(() => { if (g === gen) { busy = false; next(); } });
}
function home() {
  gen++; busy = false; game = null; sel = -1; tg = []; hinted = null; kb = -1; dial(); numbers(); coach(''); body.classList.remove('cine'); screen('home'); layout(); audio.scene('title'); labelsHome(); attract();
}
function attract() { gen++; demo = true; const b = chosen(); game = new Game(core, b, 0); me = 0; st.sound = null; st.speed = 0.85; const g = gen; for (let k = 0; k < 14; k++) { const a = game.ask(26), r = (Math.random() * 1e9) >>> 0, m = a.strings ? (game.string(), core.lit_think(a.me, a.foe, a.board, 26, r)) : a.moving ? core.think_orbit(a.me, a.foe, a.board, 26, r, a.spins, a.falls, a.clock) : (a.wild ? core.wild_think : core.think)(a.me, a.foe, a.board, 26, r); if (m < 0 || game.over) break; game.play(m >> 8, m & 255); } if (game.over) return attract(); st.edgeless = game.wild; st.strings = b.strings; st.setBoard(has(game.cells), (i) => game.owner(i), true); st.view('title', {}, 1.6); st.wait(2.5).then(() => g === gen && demoTurn(g)); }
async function demoTurn(g) { if (g !== gen) return; if (game.over) { await st.wait(3); if (g === gen) attract(); return; } await st.wait(1.1); if (g !== gen) return; const m = await think(game, 34); if (g === gen && m.from >= 0) go(m.from, m.to); }

let result = null;
async function finish() {
  const g = gen, w = game.winner, kind = w < 0 ? 'draw' : two || w === me ? 'win' : 'lose'; S.save = null; busy = true; coach('');
  let note = ''; if (!two) { const r = S.record[opp] ||= { w: 0, l: 0, d: 0, run: 0 }; r[kind[0]]++; r.run = kind === 'win' ? r.run + 1 : 0; if (opp === 'even') { const m = Math.abs(game.score(0) - game.score(1)) / bits(game.cells).length, was = S.rating; S.rating = Math.max(0, Math.min(100, S.rating + (kind === 'win' ? 5 + 7 * m : kind === 'lose' ? -6 - 6 * m : 0))); note = S.rating > was ? 'It will try a little harder next time' : S.rating < was ? 'It will go a little easier next time' : 'Same again next time'; } else if (r.run > 1) note = `${r.run} wins in a row`; else if (kind === 'win' && r.w === 1) note = `Your first win against ${level().name}`; }
  if (kind !== 'lose') S.taught = true; keep(); screen('finale'); layout(); audio.end(kind); say(w < 0 ? 'A draw.' : `${SIDE[w]} wins, ${game.score(w)} to ${game.score(1 - w)}.`);
  await Promise.race([st.finale(kind, w), new Promise((ok) => { skip = ok; })]); skip = null; if (g !== gen) return; showResult(kind, w, note);
}
function showResult(kind, w, note) {
  const [a, b] = [game.score(0), game.score(1)], d = Math.abs(a - b);
  $('#r-title').textContent = kind === 'draw' ? 'A perfect balance' : two ? `${SIDE[w]} wins` : kind === 'win' ? (d > 20 ? `The ${themeOf(S.theme).place} is yours` : d <= 3 ? 'By a whisker' : 'You win') : (d <= 3 ? 'So close' : `${SIDE[w]} takes the ${themeOf(S.theme).place}`);
  $('#r-sub').textContent = note; $('#r-sub').hidden = !note; $('#rs0').textContent = a; $('#rs1').textContent = b; $('#r-next').textContent = two ? game.board.name : `${LEVELS.find((l) => l.id === opp).name}, ${game.board.name}`;
  let best = 0, bi = 0, flip = 0, prev = 0; game.snaps.forEach((p, i) => { const l = Math.sign(bits(p[0]).length - bits(p[1]).length); if (l && prev && l !== prev) flip = i; if (l) prev = l; if (i) { const s = (game.first + i - 1) % 2, gain = bits(p[s]).length - bits(game.snaps[i - 1][s]).length; if (gain > best && i < game.snaps.length - 1) { best = gain; bi = i; } } });
  result = { at: -1, note: flip > 4 && w >= 0 ? `${SIDE[w]} took the lead for good on move ${flip}. Drag to replay.` : bi ? `Biggest move: ${side[(game.first + bi - 1) % 2]} on move ${bi}. Drag to replay.` : 'Drag to replay.', scrub: false }; $('#r-note').textContent = result.note; screen('result'); layout(); st.view('rest', {}, 1.3); requestAnimationFrame(graph); $('[data-do=again]').focus({ preventScroll: true });
}
function graph() {
  const c = $('#graph'), k = Math.min(2, devicePixelRatio || 1), W = c.clientWidth, H = 84; c.width = W * k; c.height = H * k; const x = c.getContext('2d'); x.scale(k, k); const raw = game.snaps.map((p) => bits(p[0]).length - bits(p[1]).length), v = raw.map((d, i) => (i && i < raw.length - 1 ? (raw[i - 1] + 2 * d + raw[i + 1]) / 4 : d)), n = v.length - 1 || 1, top = Math.max(6, ...v.map(Math.abs)), X = (i) => 6 + (i / n) * (W - 12), Y = (d) => H / 2 - (d / top) * (H / 2 - 8);
  for (const [s, col] of [[0, colour('--shard')], [1, colour('--jelly')]]) { x.save(); x.beginPath(); x.rect(0, s ? H / 2 : 0, W, H / 2); x.clip(); x.beginPath(); x.moveTo(X(0), H / 2); v.forEach((d, i) => x.lineTo(X(i), Y(d))); x.lineTo(X(n), H / 2); x.closePath(); x.globalAlpha = 0.28; x.fillStyle = col; x.fill(); x.globalAlpha = 1; x.beginPath(); v.forEach((d, i) => (i ? x.lineTo(X(i), Y(d)) : x.moveTo(X(i), Y(d)))); x.strokeStyle = col; x.lineWidth = 2.5; x.lineJoin = 'round'; x.stroke(); x.restore(); }
  x.fillStyle = 'rgba(205,226,240,.25)'; x.fillRect(6, H / 2 - 0.5, W - 12, 1); const i = result.at < 0 ? n : result.at; x.fillStyle = '#fff'; x.fillRect(X(i) - 0.75, 4, 1.5, H - 8); x.beginPath(); x.arc(X(i), Y(v[i]), 5, 0, 7); x.fill();
}
function scrub(e) {
  const r = $('#graph').getBoundingClientRect(), n = game.snaps.length - 1, i = Math.round(Math.max(0, Math.min(1, (e.clientX - r.left - 6) / (r.width - 12))) * n); if (i === result.at) return;
  if (result.at < 0 || game.moving) { gen++; const first = result.at < 0; st.sound = null; st.setBoard(has(game.grounds[i]), (k) => { const p = game.snaps[i]; return (p[0] >> BigInt(k)) & 1n ? 0 : (p[1] >> BigInt(k)) & 1n ? 1 : -1; }, true); if (first) { layout(); st.view('play', {}, 3); } }
  else { const p = game.snaps[i]; for (const k of bits(game.board.cells)) { const s = (p[0] >> BigInt(k)) & 1n ? 0 : (p[1] >> BigInt(k)) & 1n ? 1 : -1; if (st.owner(k) !== s) { st.put(k, s, true); } } }
  result.at = i; const p = game.snaps[i]; $('#rs0').textContent = bits(p[0]).length; $('#rs1').textContent = bits(p[1]).length; $('#r-note').textContent = i ? `Move ${i} of ${n}, ${side[(game.first + i - 1) % 2]}` : 'The start'; const last = game.log[i - 1]; st.marks(new Map(last ? [[game.moving && i % EVERY === 0 && game.grounds[i] !== game.grounds[i - 1] ? game.turned(last[1]) : last[1], [3, 0.9]]] : [])); graph();
}

// ---------------------------------------------------------------- pointer: tap, drag a piece, turn the board, pinch
const fingers = new Map(); let hold = null, pinch = 0, twist = null;
const cellAt = (e) => st.hit(e.clientX / innerWidth, e.clientY / innerHeight);
canvas.addEventListener('pointerdown', (e) => {
  if (!st) return; canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); if (skip) { if (performance.now() - finishAt > 900) skip(); return; } if (kb >= 0) { kb = -1; if (game) marks(); }
  if (fingers.size === 2) { const [a, b] = [...fingers.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); twist = null; hold = null; st.orbit.held = false; return; }
  const i = mine() ? cellAt(e) : -1, own = i >= 0 && game.owner(i) === game.turn; hold = { x: e.clientX, y: e.clientY, i, was: sel, own, spin: e.button === 2, moved: false, lx: e.clientX, ly: e.clientY, t: performance.now() }; if (own && i !== sel && game.targets(i).length) pick(i);
});
canvas.addEventListener('pointermove', (e) => {
  if (!st) return; if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (fingers.size === 2 && pinch && !(hold = null)) { const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); st.orbit.zoom = Math.max(0.55, Math.min(1.35, st.orbit.zoom * (pinch / d))); pinch = d;
    if (st.edgeless) { const w = [Math.atan2(b[1] - a[1], b[0] - a[0]), (a[1] + b[1]) / 2]; if (twist) { st.orbit.yaw += Math.atan2(Math.sin(w[0] - twist[0]), Math.cos(w[0] - twist[0])); st.orbit.el = Math.max(0.45, Math.min(1.42, st.orbit.el + (w[1] - twist[1]) * 0.005)); } twist = w; } return; }
  if (!hold) { if (e.pointerType === 'mouse' && mine()) { const i = cellAt(e); canvas.classList.toggle('can', i >= 0 && (tg.includes(i) || game.owner(i) === game.turn)); if (sel >= 0) aimAt(i); } return; }
  if (!hold.moved && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) < (e.pointerType === 'mouse' ? 5 : 11)) return; hold.moved = true;
  if (hold.own && sel === hold.i) { aimAt(cellAt(e)); return; }
  if (body.dataset.screen !== 'game' && !(body.dataset.screen === 'result' && result?.at >= 0)) return; const now = performance.now(), dt = Math.max(0.008, (now - hold.t) / 1000), dx = e.clientX - hold.lx, dy = e.clientY - hold.ly, k = 3.4 / Math.min(innerWidth, 900), o = st.orbit; canvas.classList.add('turning');
  if (st.edgeless && !hold.spin) { const c = st.scale / innerHeight; o.held = true; st.roll(-dx * c, (-dy * c) / Math.max(0.55, Math.sin(o.el)), dt); hold.lx = e.clientX; hold.ly = e.clientY; hold.t = now; return; }
  o.held = true; o.yaw -= dx * k; o.el = Math.max(0.32, Math.min(1.42, o.el + dy * k * 0.8)); o.vy = o.vy * 0.6 - (dx * k / dt) * 0.4; o.ve = o.ve * 0.6 + (dy * k * 0.8 / dt) * 0.4; hold.lx = e.clientX; hold.ly = e.clientY; hold.t = now;
});
const lift = (e) => {
  fingers.delete(e.pointerId); pinch = 0; canvas.classList.remove('turning'); if (!st) return; const h = hold; hold = null; if (st.orbit.held) { st.orbit.held = false; if (h && performance.now() - h.t > 80) { st.orbit.vy = st.orbit.ve = 0; st.stopRoll(); } } if (!h || e.type === 'pointercancel') return;
  if (h.moved) { if (h.own && sel === h.i && aim >= 0) go(sel, aim); return; } if (h.own && h.was !== h.i && sel === h.i) return; if (mine()) tap(h.i, h.was);
};
canvas.addEventListener('pointerup', lift); canvas.addEventListener('pointercancel', lift);
canvas.addEventListener('wheel', (e) => { e.preventDefault(); if (st && body.dataset.screen === 'game') st.orbit.zoom = Math.max(0.55, Math.min(1.35, st.orbit.zoom * Math.exp(e.deltaY * 0.0009))); }, { passive: false });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
let finishAt = 0; new MutationObserver(() => { if (body.dataset.screen === 'finale') finishAt = performance.now(); }).observe(body, { attributes: true, attributeFilter: ['data-screen'] });

// ---------------------------------------------------------------- keyboard
const DIRS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
addEventListener('keydown', (e) => {
  audio.start(); if ($('dialog[open]') || !st) return; if (skip && ['Enter', ' ', 'Escape'].includes(e.key)) { e.preventDefault(); return skip(); } if (body.dataset.screen !== 'game') return;
  if (e.key === 'Escape') { if (sel >= 0) pick(-1); else open('menu'); return; } if (e.target.closest?.('button')) return;
  if (e.key === 'u' || e.key === 'U') return act.undo(); if (e.key === 'h' || e.key === 'H') return act.hint();
  if ((e.key === 'Enter' || e.key === ' ') && kb >= 0) { e.preventDefault(); return tap(kb, sel); }
  const d = DIRS[e.key]; if (!d || !game) return; e.preventDefault(); const all = bits(game.cells); if (kb < 0) kb = sel >= 0 ? sel : bits(game.p[game.turn])[0] ?? all[0]; else {
    const [x, y] = st.project(kb, 0), W = innerWidth / innerHeight; let b = -1, bs = 1e9; for (const i of all) { if (i === kb) continue; const [a, c] = st.project(i, 0), dx = (a - x) * W, dy = c - y, along = dx * d[0] + dy * d[1], off = Math.abs(dx * d[1]) + Math.abs(dy * d[0]); if (along < 0.01) continue; const s = along + off * 2.2; if (s < bs) { bs = s; b = i; } } if (b >= 0) kb = b; }
  st.show(kb, 2); if (sel >= 0) aimAt(kb); marks(); const o = game.owner(kb), n = sel >= 0 && tg.includes(kb) ? game.flips(kb, game.turn, sel).length : -1; say(`${o < 0 ? 'Empty' : SIDE[o]}, ${game.moving ? `ring ${RINGOF[kb][0]}, place ${RINGOF[kb][1] + 1}` : `row ${COORDS[kb][1] + 5}, ${COORDS[kb][0] + 5}`}.${n >= 0 ? ` ${game.isStep(sel, kb) ? 'Step' : 'Leap'}${n ? `, turns ${n}` : ''}.` : ''}`);
});

// ---------------------------------------------------------------- buttons and panels
const open = (id) => { $$('dialog[open]').forEach((d) => d.close()); fillPanels(); $('#' + id).showModal(); };
const act = {
  play: () => begin(chosen()), again: () => begin(chosen()), restart: () => begin(game.board, { me, opp, first: game.first }), home,
  continue: () => { const s = S.save; if (s) begin(boardOf(s.board, s.key), s); },
  side: () => { S.side = 1 - S.side; keep(); labelsHome(); }, menu: () => open('menu'),
  undo() { if (!game?.log.length || demo || game.over) return; const n = two ? 1 : game.turn === me ? 2 : 1; if (!two && game.log.length < n) return; gen++; busy = false; game.undo(n); sel = -1; tg = []; hinted = null; numbers(); $$('.busy').forEach((e) => e.classList.remove('busy')); body.classList.remove('cine'); audio.cine(false); st.setBoard(has(game.cells), (i) => game.owner(i), true); st.view('play', {}, 5); say('Taken back.'); shown.fill(-1); next(); },
  async hint() { if (!mine()) return; const g = gen, n = game.log.length; pick(-1); const m = await think(game, 82); if (g !== gen || game.log.length !== n || m.from < 0) return; hinted = [m.from, m.to]; marks(); const k = game.flips(m.to, game.turn, m.from).length; coach(k ? `This one turns ${k}.` : game.isStep(m.from, m.to) ? 'Grow here.' : 'Leap here.', 3500); },
};
document.addEventListener('click', (e) => {
  audio.start(); const b = e.target.closest('button'); if (e.target.tagName === 'DIALOG') { const r = e.target.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) e.target.close(); return; } if (!b) return; audio.tap();
  if ('close' in b.dataset) return b.closest('dialog').close(); if (b.dataset.open) return open(b.dataset.open);
  if (b.dataset.theme) { if (S.theme !== b.dataset.theme) { S.theme = b.dataset.theme; keep(); dress(); } return; }
  if (b.dataset.opp) { S.opp = b.dataset.opp; keep(); labelsHome(); return b.closest('dialog').close(); } if (b.dataset.board) { S[slot()] = b.dataset.board; keep(); labelsHome(); b.closest('dialog').close(); return attract(); }
  if (b.dataset.do) { b.closest('dialog')?.close(); act[b.dataset.do](); }
});
for (const t of ['pointerdown', 'pointerup']) addEventListener(t, () => audio.start(), { passive: true });
$('#graph').addEventListener('pointerdown', (e) => { result.scrub = true; e.target.setPointerCapture(e.pointerId); scrub(e); }); $('#graph').addEventListener('pointermove', (e) => { if (result?.scrub) scrub(e); }); for (const t of ['pointerup', 'pointercancel']) $('#graph').addEventListener(t, () => { if (result) result.scrub = false; });
$$('[data-set]').forEach((el) => el.addEventListener('change', () => { const k = el.dataset.set; S[k] = el.type === 'checkbox' ? el.checked : el.value; keep(); apply(); if (k === 'numbers' && sel >= 0) numbers(); }));
function apply() { audio.set('music', S.music ? 1 : 0); audio.set('sfx', S.sfx ? 1 : 0); if (st) { st.calm = S.calm; if (!demo) st.speed = S.brisk ? 1.6 : 1; R.setTier(S.gfx === 'auto' ? S.tier : +S.gfx); } }
const hexes = (list, size, f) => list.map(([q, r], i) => { const x = (q + r / 2) * size, y = r * 0.866 * size, p = [...Array(6)].map((_, k) => { const a = (k / 6) * 6.2832 + 0.5236; return `${(x + Math.cos(a) * size * 0.54).toFixed(1)},${(y + Math.sin(a) * size * 0.54).toFixed(1)}`; }).join(' '); return `<polygon points="${p}" ${f(q, r, i)}/>`; }).join('');
/** A board's strings of lights, in miniature. */
const threads = (b, size) => (b.strings || []).map((s) => { const p = s.map((i) => { const [q, r] = COORDS[i]; return [(q + r / 2) * size, r * 0.866 * size]; }); return `<path d="M${p.map((v) => v.map((n) => n.toFixed(1)).join(' ')).join('L')}" style="fill:none;stroke:var(--sun);stroke-width:1.3;opacity:.75"/>${p.map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.7" style="fill:var(--sun);stroke:none"/>`).join('')}`; }).join('');
/** An orbiting board in miniature: its arcs, who starts where, and which way each ring goes. */
function dish(b) {
  const near = b.start.map(String), away = b.start.map(([q, r]) => String([-q, -r])), at = (a, d) => `${(Math.cos(a) * d).toFixed(1)} ${(Math.sin(a) * d).toFixed(1)}`; let o = '';
  for (const i of bits(b.cells)) { const [r, k] = RINGOF[i], w = Math.PI / (6 * r), m = k * w * 2, d = r * 8.4 + 4.6, g = 0.7 / d, A = m - w + g, B = m + w - g, c = String(COORDS[i]); o += `<path d="M${at(A, d - 3.6)}L${at(A, d + 3.6)}A${d + 3.6} ${d + 3.6} 0 0 1 ${at(B, d + 3.6)}L${at(B, d - 3.6)}A${d - 3.6} ${d - 3.6} 0 0 0 ${at(A, d - 3.6)}Z" style="stroke:none;fill:${near.includes(c) ? 'var(--shard)' : away.includes(c) ? 'var(--jelly)' : b.falls[r] ? 'var(--doom)' : 'var(--tile)'}"/>`; }
  for (const r of [2, 4]) for (const s of [0, Math.PI]) { const d = r * 8.4 + 4.6, L = LOOP[r], h = s ? 3 * r : 0, k = [...Array(3 * r).keys()].map((q) => (q + Math.round(r * 0.75)) % (3 * r) + h).find((q) => has(b.cells)(L[q])) ?? h, a = k * Math.PI / (3 * r), w = 0.055 * b.spin[r] * 4 / r; o += `<path d="M${at(a - w, d - 2.4)}L${at(a + w, d)}L${at(a - w, d + 2.4)}" style="fill:none;stroke:var(--ink);stroke-width:1.7"/>`; }
  return `<svg viewBox="-43 -43 86 86">${o}<circle r="4.6" style="fill:#000;stroke:var(--sun);stroke-width:1.6"/></svg>`;
}
function thumb(b) { if (b.spin) return dish(b); const near = b.start.map(String), away = b.start.map(([q, r]) => String([-q, -r])); return `<svg viewBox="-47 -41 94 82">${hexes(bits(b.cells).map((i) => COORDS[i]), 9.6, (q, r) => `fill="${near.includes(`${q},${r}`) ? 'var(--shard)' : away.includes(`${q},${r}`) ? 'var(--jelly)' : 'var(--tile)'}"`)}${threads(b, 9.6)}</svg>`; }
// ---------------------------------------------------------------- themes
function colours() {
  const t = themeOf(S.theme); body.dataset.theme = t.id; $('meta[name=theme-color]').content = t.bar; $('#tagline').textContent = t.tagline; SIDE = t.sides; side = SIDE.map((s) => s.toLowerCase()); NAMES.spikes = t.spikes; NAMES.wave = t.wild ? 'Change of season' : 'Shockwave'; NAMES.rain = t.rain; labelsHome(); if (game && !demo) who();
  const pics = st.portraits(); for (const s of [0, 1]) for (const q of ['#pic', '#rp']) $(q + s).src = pics[s]; if (body.dataset.screen === 'result') graph();
}
let dressing = 0;
/** Change worlds: down to black, swap everything, and back. A game in progress carries straight on. */
async function dress() {
  worlds(); const n = ++dressing; st.fade(0); await new Promise((ok) => setTimeout(ok, 480)); if (n !== dressing) return;
  st.theme(S.theme); colours(); audio.theme(S.theme); if (body.dataset.screen === 'home') attract(); frames = slow = 0; settle = 60; st.fade(1); say(`${themeOf(S.theme).name} theme.`);
}
$('#worlds').innerHTML = THEMES.map((t) => `<button class="world" data-theme="${t.id}"><img src="img/${t.id}.jpg" alt=""><b>${t.name}</b></button>`).join('');
function worlds() { $$('.world').forEach((b) => b.setAttribute('aria-pressed', b.dataset.theme === S.theme)); }
function labelsHome() { worlds(); $('#p-opp').textContent = level().name; $('#p-board').textContent = chosen().name; $('#p-side').textContent = S.opp === 'two' ? 'Both' : SIDE[S.side]; $('[data-do=side]').disabled = S.opp === 'two'; $('#playing').textContent = S.opp === 'two' ? 'Two players, one screen' : `against ${side[1 - S.side]}, ${level().name.toLowerCase()}`; $('#continue').hidden = !S.save; }
function fillPanels() {
  $('#opps').innerHTML = LEVELS.map((l) => { const r = S.record[l.id]; return `<button class="opt" data-opp="${l.id}" aria-pressed="${S.opp === l.id}"><span><b>${l.name}</b><small>${l.about}</small></span><i>${r ? `${r.w} won, ${r.l} lost` : ''}</i></button>`; }).join('');
  $('#maps').innerHTML = (rings() ? [...ORBITS, dailyOrbit()] : wild() ? [...WILDS, dailyWild()] : glim() ? [...LIGHTS, dailyLit()] : [boardOf('daily'), ...BOARDS]).map((b) => `<button class="map" data-board="${b.id}" aria-pressed="${chosen().id === b.id}">${thumb(b)}<b>${b.name}</b><small>${b.about}</small></button>`).join('');
  $$('[data-set]').forEach((el) => { if (el.type === 'checkbox') el.checked = S[el.dataset.set]; else el.value = S[el.dataset.set]; });
  $$('.orbit-rule').forEach((e) => { e.hidden = !(rings() || (game?.moving && !demo)); }); if (rings()) { const a = boardOf('infall'); $('#r4').innerHTML = dish({ ...a, falls: [0, 0, 0, 0, 0], start: [] }).replace(/^<svg[^>]*>|<\/svg>$/g, ''); $('#r5').innerHTML = dish({ ...a, falls: [0, 1, 0, 0, 0], start: [] }).replace(/^<svg[^>]*>|<\/svg>$/g, ''); }
  $$('.wild-rule').forEach((e) => { e.hidden = !(wild() || (game?.wild && !demo)); }); $('#r6').innerHTML = `<circle r="25" style="fill:var(--cell);stroke:none"/><path d="M-13 -10a25 9 0 0 1 26 0M-24 6a26 9 0 0 0 48 0" style="stroke:var(--dim);stroke-width:1.5;opacity:.6"/><path d="M-32 4C-28 -16 28 -16 33 2m-9 -2l9 3l2 -9" style="stroke:var(--arrow);stroke-width:2.5"/>`;
  $('#r7').innerHTML = hexes([[0, 0], [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]], 14, (q, r) => `fill="var(--shard)" ${q || r ? '' : 'opacity=".42"'}`) + '<path d="M0 -5v10M-5 0h10" style="stroke:var(--ink);stroke-width:2.5"/>';
  $$('.lit-rule').forEach((e) => { e.hidden = !(glim() || (game?.lit && !demo)); });
  { const X = [12, 36, 60, 84, 108], c = (k, f) => `<circle cx="${X[k]}" cy="27" r="7.5" style="fill:var(${f});stroke:none"/>`; $('#r8').innerHTML = X.map((x, k) => hexes([[0, 0]], 22, () => `fill="var(${k === 0 ? '--cell1' : '--cell'})" transform="translate(${x} 27)"`)).join('') + '<path d="M12 27H108" style="stroke:var(--sun);stroke-width:2;stroke-dasharray:.1 4;stroke-linecap:round"/>' + c(0, '--shard') + c(1, '--jelly') + c(2, '--jelly') + c(4, '--jelly') + '<path d="M14 12H64m-6 -5l6 5l-6 5" style="stroke:var(--arrow);stroke-width:2.2"/>'; }
  const petal = (x, o) => `<g transform="translate(${x} 26)" style="opacity:${o}"><path d="M0 4v13M0 13q6 -1 7 -6" style="stroke:#3ddc6a;stroke-width:2"/>${[0, 1, 2, 3, 4].map((k) => `<ellipse cx="0" cy="-6.4" rx="3.6" ry="5.4" transform="rotate(${k * 72})" style="fill:none;stroke:var(--shard);stroke-width:1.8"/>`).join('')}<circle r="1.8" style="fill:var(--sun);stroke:none"/></g>`, stag = (x, y) => `<path transform="translate(${x} ${y})" d="M-8 10V1Q-8 -1 -5 -1H3L6 -6M3 -1V10M-4 0V10M7 10M6 -6l5 1M6 -7l-1 -6M6 -7l4 -6M5 -10l-4 -2" style="stroke:var(--jelly);stroke-width:2.1"/>`;
  const gem = (x, o = 1) => glim() ? petal(x, o) : wild() ? `<g transform="translate(${x} 29)" style="opacity:${o}"><path d="M0 0v11" style="stroke:#7a4a28;stroke-width:3"/>${[[0, -7, 6], [-6, -2, 5], [6, -2, 5], [0, 0, 5]].map(([a, b, r]) => `<circle cx="${a}" cy="${b}" r="${r}" style="fill:var(--shard);stroke:none"/>`).join('')}</g>` : rings() ? `<circle cx="${x}" cy="29" r="10" style="fill:var(--shard);stroke:none;opacity:${o}"/>` : `<path d="M${x} ${S.theme === 'inkfold' ? '34l-5-10-13-7 14 1 4 6 4-6 14-1-13 7z' : neon() ? '7l9 19-9 13-9-13z' : '9l7 8v15l-7 6-7-6V17z'}" style="fill:var(--shard);stroke:none;opacity:${o}"/>`, blob = (x, y) => glim() ? stag(x, y) : wild() ? `<path d="${[0, 60, 120].map((d) => { const a = (d * Math.PI) / 180, c = Math.sin(a) * 11, s = Math.cos(a) * 11; return `M${x - c} ${y - s}L${x + c} ${y + s}`; }).join('')}" style="stroke:var(--jelly);stroke-width:3"/>` : `<ellipse cx="${x}" cy="${y}" rx="10" ry="9.5" fill="var(--jelly)"/>`, cell = (x, y, f = 'var(--cell)') => hexes([[0, 0]], 30, () => `fill="${f}" transform="translate(${x} ${y})"`), arrow = (a, b, y = 6) => `<path d="M${a} ${y + 6}Q${(a + b) / 2} ${y - 9} ${b} ${y + 5}m-6 -5l6 5l-7 3" style="stroke:var(--arrow);stroke-width:2"/>`;
  $('#r1').innerHTML = [30, 60, 90].map((x) => cell(x, 30, x === 60 ? 'var(--cell1)' : undefined)).join('') + gem(30) + gem(60, 0.6) + arrow(33, 58, 2); $('#r2').innerHTML = [30, 60, 90].map((x) => cell(x, 30, x === 90 ? 'var(--cell2)' : undefined)).join('') + gem(30, 0.25) + gem(90) + arrow(33, 87, 4);
  $('#r3').innerHTML = [30, 60, 90].map((x) => cell(x, 30)).join('') + blob(30, 29) + gem(60) + blob(90, 29) + `<path d="M48 30h-6M72 30h6" style="stroke:var(--arrow);stroke-width:2.5"/>`;
}

// ---------------------------------------------------------------- the loop
let last = 0, slow = 0, frames = 0, calmFor = 0, ceiling = TOP_TIER, settle = 90;
function frame(t) {
  requestAnimationFrame(frame); const dt = Math.min(0.1, (t - last) / 1000 || 0.016); last = t; st.step(dt); if (tags.size) place();
  // If the picture can't keep up, draw it a little more simply; after a smooth spell, try the next level
  // up once, in case something else was slowing the machine down.
  if (S.gfx !== 'auto' || document.hidden || dt >= 0.1 || settle-- > 0) return; frames++; slow += dt; if (frames < 60) return;
  const avg = slow / frames; frames = slow = 0; let to = R.tier;
  if (avg > 0.0225) { ceiling = to = Math.max(0, to - 1); calmFor = 0; } else if (avg < 0.0175 && ++calmFor > 14 && to < Math.min(ceiling + (ceiling < 2 ? 1 : 0), 3)) { to++; calmFor = 0; ceiling = Math.max(ceiling, to); }
  if (to !== R.tier) { S.tier = to; keep(); R.setTier(to); settle = 30; }
}
addEventListener('resize', () => { if (R) { R.resize(); layout(); if (body.dataset.screen === 'result') graph(); } });
document.addEventListener('visibilitychange', () => { audio.pause(document.hidden); last = performance.now(); frames = slow = 0; });

(async () => {
  try { R = createRenderer(canvas, S.theme); } catch (e) { console.error(e); $('#oops').hidden = false; return; }
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setTimeout(() => location.reload(), 600); });
  st = createStage(R, { calm: S.calm }); core = await CORE; st.beat = audio.beat; colours();
  st.onTurn = (i, s) => { if (!demo && game && busy) hud(true); }; st.onCine = (on, name, n) => { body.classList.toggle('cine', !!on && !demo); audio.cine(!!on && !demo && name !== 'swallow'); if (on) { const eaten = name === 'swallow'; $('#feat b').textContent = eaten ? 'Ringfall' : NAMES[name]; $('#feat span').textContent = eaten ? (n[0] + n[1] ? [0, 1].filter((s) => n[s]).map((s) => `${n[s]} ${SIDE[s].toLowerCase()}`).join(' and ') + ' swallowed' : 'The inner ring is gone') : `${n} turned at once`; } };
  audio.board = (r, k) => { const L = LOOP[r]; const i = L[((k % L.length) + L.length) % L.length]; return [i, st.owner(i)]; }; audio.onNote = (i, late) => setTimeout(() => { if (rings() && !document.hidden) st.glint(i, body.dataset.screen === 'game' ? 0.8 : 0.6); }, late * 1000);
  apply(); st.fade(0, true); st.fade(1); home(); requestAnimationFrame(frame);
  window.__game = { st, R, S, audio, act, begin, boardOf, go, get game() { return game; }, get busy() { return busy; }, get sel() { return sel; } };
  if ('serviceWorker' in navigator && location.hostname !== 'localhost') navigator.serviceWorker.register('sw.js');
})();
