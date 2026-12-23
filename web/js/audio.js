// The score and every sound effect, synthesised live. E major at 76 BPM.
//
// The hook is three falling notes (G# F# E) in a 3+3+2 rhythm that land somewhere new each bar: the ear
// keeps waiting to hear where it goes. Around it, layers come and go with the game:
//   pad     slow chords, always; darker when you're behind, more open when you're ahead
//   hook    a glass bell; sparse on the title, answering itself in play, harmonised when you lead
//   pulse   soft plucks that thicken as the board fills
//   bass    a sub note per chord, then a heartbeat in the endgame
//   drips   tuned water drops and a brushed shimmer that mark time
//   air     a wordless choir for the closing stages
// Sound effects only use notes of the same scale, so they play along with the music.

// The synthwave world has a band of its own, in the relative minor (C# minor, so the sound effects still
// fit) at 104 BPM: a gliding lead with its own hook, a pumping bass, an arpeggio and a drum machine.

// Ringfall's board plays itself. Each ring is the drum of a music box, going round at its own speed: a sun
// sounds a bell as it passes, a void a low, soft note. So the tune is wherever the pieces are, and it
// changes when the rings turn. A gliding lead, a drone and a slow heartbeat keep it company.

// Inkfold is a waltz at 126 BPM for a music box, a plucked bass and paper: E major, twelve sixteenths to the bar.

// Everwild sings a round: one tune, eight bars long, that never comes to a stop. A whistle has it first, a
// thumb piano follows two bars behind, and as the planet fills a third voice joins behind that. The ground
// under it is only four chords, and the tune only five notes, so it agrees with itself wherever it's got to.
// Spring brings birds and a strummed string; winter turns the same tune to ice.

// Glimmerwood is a row of handbell ringers standing across the clearing, two beats to the bar. Each of them
// holds one note, so the tune walks from side to side as it goes along the line, and a celesta, sleigh
// bells, a plucked bass and, late on, a choir join in as the lights come up.

let S16 = 60 / 76 / 4; const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const PENTA = [52, 54, 56, 59, 61]; // E F# G# B C#
const scale = (k) => PENTA[((k % 5) + 5) % 5] + 12 * Math.floor(k / 5); // the k-th note of the scale, from E3
const rand = (a, b) => a + Math.random() * (b - a);

// four bars each: [bass, chord tones]
const A = [[45, [57, 61, 64, 68, 71]], [44, [56, 59, 64, 66, 71]], [42, [57, 61, 64, 66, 68]], [49, [56, 59, 61, 64, 71]]]; // Amaj9 · E/G# · F#m9 · C#m7
const B = [[45, [57, 61, 64, 66, 71]], [47, [54, 59, 63, 66, 68]], [44, [56, 59, 63, 66, 71]], [49, [56, 61, 63, 64, 68]]]; // A6/9 · B6 · G#m7 · C#m9
const DARK = [[49, [56, 61, 63, 64, 68]], [45, [57, 61, 64, 66, 68]], [42, [54, 57, 61, 64, 68]], [44, [56, 61, 63, 66, 71]]]; // C#m9 · A · F#m9 · G#sus
// [sixteenth, note, length in sixteenths]
const HOOK = [
  [[0, 80, 3], [3, 78, 3], [6, 76, 2], [8, 71, 8]],
  [[0, 80, 3], [3, 78, 3], [6, 76, 2], [8, 73, 8]],
  [[0, 80, 3], [3, 78, 3], [6, 76, 2], [8, 78, 3], [11, 80, 3], [14, 83, 2]],
  [[0, 85, 6], [6, 83, 2], [8, 80, 8]],
];
const REPLY = [
  [[0, 71, 3], [3, 73, 3], [6, 76, 2], [8, 80, 8]],
  [[0, 71, 3], [3, 73, 3], [6, 76, 2], [8, 78, 8]],
  [[0, 71, 3], [3, 73, 3], [6, 76, 2], [8, 83, 4], [12, 80, 4]],
  [[0, 78, 6], [6, 76, 2], [8, 73, 8]],
];

// synthwave: four bars each of [bass, chord], and the lead's lines over them
const NEON_A = [[45, [57, 61, 64, 68]], [47, [59, 63, 66, 71]], [49, [56, 61, 64, 68]], [52, [56, 59, 64, 71]]]; // A · B · C#m · E
const NEON_B = [[42, [57, 61, 64, 66]], [45, [57, 61, 64, 71]], [49, [56, 61, 63, 68]], [47, [59, 63, 66, 68]]]; // F#m7 · Aadd9 · C#m9 · B6
const NEON_HOOK = [
  [[0, 73, 3], [3, 76, 3], [6, 80, 5], [12, 78, 2], [14, 76, 2]],
  [[0, 78, 6], [6, 75, 2], [8, 71, 7]],
  [[0, 73, 3], [3, 76, 3], [6, 80, 5], [12, 83, 2], [14, 80, 2]],
  [[0, 80, 3], [3, 78, 3], [6, 76, 9]],
];
const NEON_REPLY = [
  [[2, 81, 2], [4, 80, 4], [8, 76, 7]],
  [[2, 81, 2], [4, 80, 4], [8, 78, 3], [11, 76, 4]],
  [[0, 73, 3], [3, 76, 3], [6, 80, 2], [8, 85, 7]],
  [[0, 83, 6], [6, 80, 2], [8, 78, 7]],
];

// inkfold: a tune that skips up and tumbles back, and its answer
const PAPER_A = [[40, [59, 64, 68]], [44, [59, 63, 68]], [45, [57, 61, 64]], [47, [59, 63, 66]]]; // E · G#m · A · B
const PAPER_B = [[49, [56, 61, 64]], [45, [57, 61, 64]], [42, [57, 61, 66]], [47, [57, 63, 66]]]; // C#m · A · F#m · B7
const PAPER_HOOK = [
  [[0, 76, 2], [2, 78, 2], [4, 80, 4], [8, 83, 4]],
  [[0, 80, 6], [6, 78, 2], [8, 75, 4]],
  [[0, 73, 2], [2, 76, 2], [4, 78, 4], [8, 80, 4]],
  [[0, 78, 8], [8, 71, 4]],
];
const PAPER_REPLY = [
  [[0, 85, 4], [4, 83, 2], [6, 80, 2], [8, 76, 4]],
  [[0, 81, 4], [4, 80, 2], [6, 78, 2], [8, 73, 4]],
  [[0, 78, 2], [2, 80, 2], [4, 81, 4], [8, 85, 4]],
  [[0, 83, 6], [6, 80, 2], [8, 78, 4]],
];
// ringfall: 12/8, two bars to a chord. The tune leaps up, a little further each time, and floats back down
const RING_A = [[49, [56, 61, 64, 68, 75]], [45, [57, 61, 64, 68, 71]], [40, [56, 59, 64, 68, 71]], [47, [54, 59, 63, 68, 71]]]; // C#m9 · Amaj9 · E · B6
const RING_B = [[42, [57, 61, 64, 68, 73]], [45, [57, 61, 64, 71, 76]], [49, [56, 61, 64, 68, 71]], [44, [56, 59, 63, 66, 71]]]; // F#m9 · Aadd9 · C#m7 · G#m7
const RING_HOOK = [
  [[0, 73, 3], [3, 80, 8], [12, 78, 3], [15, 76, 7]],
  [[0, 73, 3], [3, 81, 6], [9, 80, 3], [12, 76, 10]],
  [[0, 71, 3], [3, 80, 8], [12, 78, 3], [15, 76, 3], [18, 83, 6]],
  [[0, 78, 14], [15, 75, 3], [18, 76, 6]],
];
const RING_REPLY = [
  [[0, 85, 8], [9, 83, 3], [12, 80, 10]],
  [[0, 81, 6], [6, 80, 3], [9, 78, 3], [12, 76, 10]],
  [[0, 80, 6], [6, 78, 3], [9, 76, 3], [12, 73, 6], [18, 76, 6]],
  [[0, 75, 9], [9, 76, 3], [12, 78, 11]],
];
const WILD_G = [[40, [59, 64, 68, 71]], [45, [57, 61, 64, 71]], [42, [57, 61, 64, 68]], [47, [59, 64, 66, 71]]]; // E · Aadd9 · F#m9 · Bsus
const ROUND = [
  [[0, 76, 2], [2, 78, 2], [4, 80, 4], [8, 83, 2], [10, 80, 5]],
  [[0, 85, 3], [4, 83, 2], [6, 80, 2], [8, 78, 7]],
  [[0, 76, 2], [2, 78, 2], [4, 80, 4], [8, 83, 2], [10, 88, 6]],
  [[0, 85, 2], [2, 83, 2], [4, 80, 2], [6, 78, 2], [8, 76, 6]],
  [[0, 73, 3], [4, 76, 3], [8, 78, 5], [14, 80, 2]],
  [[0, 78, 3], [4, 76, 3], [8, 73, 7]],
  [[0, 71, 3], [4, 76, 3], [8, 80, 3], [12, 83, 4]],
  [[0, 85, 5], [6, 83, 2], [8, 80, 3], [12, 78, 3]],
];
// glimmerwood: six quavers to the bar (twelve steps). The tune falls through the chord and climbs home
const GLIM_A = [[49, [56, 61, 64, 68]], [45, [57, 61, 64, 68]], [40, [56, 59, 64, 71]], [47, [59, 63, 66, 71]]]; // C#m · Amaj7 · E · B
const GLIM_B = [[42, [57, 61, 64, 66]], [49, [56, 61, 64, 71]], [45, [57, 61, 64, 71]], [47, [57, 63, 66, 71]]]; // F#m7 · C#m7 · Aadd9 · B7
const GLIM_HOOK = [
  [[0, 80, 4], [4, 76, 2], [6, 73, 4], [10, 76, 2]],
  [[0, 81, 4], [4, 80, 2], [6, 76, 6]],
  [[0, 83, 4], [4, 80, 2], [6, 78, 2], [8, 76, 2], [10, 78, 2]],
  [[0, 75, 8], [8, 71, 2], [10, 75, 2]],
];
const GLIM_REPLY = [
  [[0, 78, 2], [2, 81, 2], [4, 85, 4], [8, 81, 4]],
  [[0, 80, 6], [6, 76, 6]],
  [[0, 76, 2], [2, 81, 2], [4, 85, 4], [8, 83, 4]],
  [[0, 83, 4], [4, 78, 2], [6, 75, 6]],
];
// each world's band: tempo, level and the overtone of its bells
const BANDS = { lake: { bpm: 76, trim: 1, ratio: 3.51 }, synthwave: { bpm: 104, trim: 1.45, ratio: 2 }, inkfold: { bpm: 126, trim: 2.1, ratio: 4 }, ringfall: { bpm: 90, trim: 1.5, ratio: 3 }, everwild: { bpm: 100, trim: 1.85, ratio: 4 }, glimmerwood: { bpm: 106, trim: 1.7, ratio: 3 } };

export function createAudio(context, theme = 'lake') {
  let band = BANDS[theme] ? theme : 'lake', neon = band === 'synthwave', paper = band === 'inkfold', ringed = band === 'ringfall', wild = band === 'everwild', glim = band === 'glimmerwood', L_, R_, pump, trim; const beats = []; S16 = 15 / BANDS[band].bpm;
  let ctx = context || null, out, music, sfx, duck, veil, hall, echo, noiseBuf, started = false, live = !context;
  const want = { music: 1, sfx: 1 };
  // what the music is told about the game
  const state = { scene: 'title', fill: 0, lead: 0, heat: 0, level: 0, season: 0 };
  let pos = 0, nextAt = 0, timer = 0, quietUntil = 0;

  function build() {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -9; lim.ratio.value = 8; lim.attack.value = 0.004; lim.release.value = 0.18; lim.knee.value = 8;
    out = ctx.createGain(); out.gain.value = 0.9; out.connect(lim).connect(ctx.destination);
    music = ctx.createGain(); sfx = ctx.createGain(); duck = ctx.createGain(); veil = ctx.createBiquadFilter(); veil.type = 'lowpass'; veil.frequency.value = 18000; veil.Q.value = 0.3;
    music.gain.value = want.music; sfx.gain.value = want.sfx * 1.7; trim = ctx.createGain(); trim.gain.value = BANDS[band].trim; music.connect(veil).connect(trim).connect(duck).connect(out); sfx.connect(out);
    const n = ctx.sampleRate; noiseBuf = ctx.createBuffer(1, n * 2, n); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // a cave: long, dark reverberation with a few distinct early reflections
    const len = Math.floor(n * 3.8), ir = ctx.createBuffer(2, len, n);
    for (let c = 0; c < 2; c++) { const x = ir.getChannelData(c); let lp = 0; for (let i = 0; i < len; i++) { const t = i / n, a = 0.02 + 0.55 * Math.exp(-t * 1.1); lp += ((Math.random() * 2 - 1) - lp) * a; x[i] = lp * Math.exp(-t * 1.75) * Math.min(1, t * 60); } for (const [t, g] of [[0.023, 0.5], [0.041, 0.4], [0.067, 0.3], [0.103, 0.22]]) x[Math.floor((t + c * 0.004) * n)] += g; }
    hall = ctx.createGain(); const cv = ctx.createConvolver(); cv.buffer = ir; const hg = ctx.createGain(); hg.gain.value = 0.85; hall.connect(cv).connect(hg); hg.connect(duck);
    // dotted-eighth echo, bouncing left and right
    echo = ctx.createGain(); const L = L_ = ctx.createDelay(1), R = R_ = ctx.createDelay(1), fb = ctx.createGain(), lp = ctx.createBiquadFilter(), pl = pan(-0.6), pr = pan(0.6); L.delayTime.value = R.delayTime.value = S16 * 3; fb.gain.value = 0.40; lp.type = 'lowpass'; lp.frequency.value = 2600;
    echo.connect(lp).connect(L); L.connect(pl); L.connect(R); R.connect(pr); R.connect(fb).connect(lp); for (const p of [pl, pr]) { p.connect(duck); p.connect(hall); }
    pump = ctx.createGain(); pump.connect(music); // what the kick drum pushes out of its way
  }
  const hush = () => { const g = ctx.createGain(); g.gain.value = 0; return g; }; // (or the first sample can slip out at full volume: a click)
  const pan = (v) => { if (!ctx.createStereoPanner) return ctx.createGain(); const p = ctx.createStereoPanner(); p.pan.value = v; return p; };

  // ---------------------------------------------------------------- voices
  /** One oscillator with a pitch glide and a percussive or held envelope. */
  function tone(f, t, dur, g, { type = 'sine', to = f, glide = dur, a = 0.004, dest = sfx, wet = 0.25, ec = 0, p = 0, hold = false, vib = 0, detune = 0 } = {}) {
    const o = ctx.createOscillator(), v = hush(); o.type = type; o.detune.value = detune; o.frequency.setValueAtTime(f, t); if (to !== f) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + glide);
    v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(g, t + a); if (hold) v.gain.setValueAtTime(g, t + Math.max(a, dur * 0.6)); v.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, a + 0.02));
    if (vib) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 5; lg.gain.value = vib; l.connect(lg).connect(o.detune); l.start(t); l.stop(t + dur + 0.05); }
    o.connect(v); let tail = v; if (p) { tail = pan(p); v.connect(tail); } tail.connect(dest); send(tail, hall, wet); send(tail, echo, ec); o.start(t); o.stop(t + dur + 0.05); return o;
  }
  const send = (from, to, amt) => { if (!amt) return; const s = ctx.createGain(); s.gain.value = amt; from.connect(s).connect(to); };
  /** Struck glass: a sine whose overtones come from a second oscillator and die away first. */
  function bell(m, t, g, { dest = sfx, dur = 1.8, bright = 1, wet = 0.4, ec = 0.2, p = 0, ratio = BANDS[band].ratio } = {}) {
    const f = hz(m), c = ctx.createOscillator(), q = ctx.createOscillator(), qg = ctx.createGain(), v = hush(); c.frequency.value = f; q.frequency.value = f * ratio;
    qg.gain.setValueAtTime(f * 1.5 * bright, t); qg.gain.exponentialRampToValueAtTime(f * 0.01, t + dur * 0.32); q.connect(qg).connect(c.frequency);
    v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(g, t + 0.003); v.gain.exponentialRampToValueAtTime(g * 0.3, t + dur * 0.22); v.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    c.connect(v); const d = pan(p); v.connect(d); d.connect(dest); send(d, hall, wet); send(d, echo, ec); c.start(t); q.start(t); c.stop(t + dur + 0.05); q.stop(t + dur + 0.05);
  }
  function noise(t, dur, g, { f = 1200, to = f, q = 0.8, type = 'bandpass', a = 0.004, dest = sfx, wet = 0.2, p = 0 } = {}) {
    const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), v = hush(); s.buffer = noiseBuf; s.loop = true; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); if (to !== f) b.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + dur);
    v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(g, t + a); v.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(b).connect(v); const d = pan(p); v.connect(d); d.connect(dest); send(d, hall, wet); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  /** Something wet: a pitch that dips and springs back, through a moving vowel. */
  function gloop(m, t, g, { dur = 0.22, up = 1.9, dest = sfx } = {}) {
    g *= 0.24; // (the resonant filter adds the rest)
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), b = ctx.createBiquadFilter(), v = hush(), f = hz(m); o.type = 'sine'; o2.type = 'triangle';
    for (const x of [o, o2]) { x.frequency.setValueAtTime(f * 1.35, t); x.frequency.exponentialRampToValueAtTime(f * 0.72, t + dur * 0.35); x.frequency.exponentialRampToValueAtTime(f * up, t + dur); }
    b.type = 'lowpass'; b.Q.value = 7; b.frequency.setValueAtTime(500, t); b.frequency.exponentialRampToValueAtTime(1700, t + dur * 0.8);
    v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(g, t + 0.012); v.gain.exponentialRampToValueAtTime(g * 0.5, t + dur * 0.5); v.gain.exponentialRampToValueAtTime(0.0001, t + dur * 1.15);
    o.connect(b); o2.connect(b); b.connect(v).connect(dest); send(v, hall, 0.22); for (const x of [o, o2]) { x.start(t); x.stop(t + dur * 1.2 + 0.05); }
  }

  // ---------------------------------------------------------------- the score
  function pad(notes, t, len, bright, g, dest = music) {
    const f = ctx.createBiquadFilter(), v = hush(); f.type = 'lowpass'; f.Q.value = 0.5; f.frequency.setValueAtTime(bright * 0.6, t); f.frequency.linearRampToValueAtTime(bright, t + len * 0.5); f.frequency.linearRampToValueAtTime(bright * 0.6, t + len + 1.2);
    v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(g, t + 1.1); v.gain.setValueAtTime(g, t + len - 0.1); v.gain.linearRampToValueAtTime(0.0001, t + len + 1.3);
    notes.forEach((m, i) => { for (const [type, det, k] of [['sawtooth', -6 + i, 0.32], ['triangle', 5 - i, 0.75]]) { const o = ctx.createOscillator(), og = ctx.createGain(), p = pan((i / 2 - 1) * 0.55 * (det < 0 ? 1 : -1)); o.type = type; o.frequency.value = hz(m); o.detune.value = det; og.gain.value = k; o.connect(og).connect(p).connect(f); o.start(t); o.stop(t + len + 1.4); } });
    f.connect(v); v.connect(dest); send(v, hall, neon ? 0.3 : 0.55);
  }
  function choir(m, t, len, g) { // "oo": two narrow resonances over a soft saw
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), v = hush(); o.type = o2.type = 'sawtooth'; o.frequency.value = o2.frequency.value = hz(m); o2.detune.value = 9; const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 4.6; lg.gain.value = 9; l.connect(lg); lg.connect(o.detune); lg.connect(o2.detune);
    v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(g, t + len * 0.45); v.gain.linearRampToValueAtTime(0.0001, t + len + 0.7);
    for (const [f, q, k] of [[380, 5, 1], [820, 7, 0.45], [2500, 6, 0.10]]) { const b = ctx.createBiquadFilter(), bg = ctx.createGain(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; bg.gain.value = k; o.connect(b); o2.connect(b); b.connect(bg).connect(v); } v.connect(music); send(v, hall, 0.9); for (const x of [o, o2, l]) { x.start(t); x.stop(t + len + 0.8); }
  }
  /** An analogue voice: detuned saws through a filter that opens and closes with each note. */
  function synth(m, t, dur, g, { type = 'sawtooth', spread = 7, cut = 900, peak = 2600, q = 2, fall = 0.25, a = 0.006, rel = 0.12, from = 0, vib = 0, sub = 0, dest = music, wet = 0, ec = 0, p = 0 } = {}) {
    const b = ctx.createBiquadFilter(), v = hush(), end = t + dur + rel; b.type = 'lowpass'; b.Q.value = q; b.frequency.setValueAtTime(peak, t); b.frequency.exponentialRampToValueAtTime(cut, t + fall);
    v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(g, t + a); v.gain.setValueAtTime(g, t + Math.max(a, dur)); v.gain.exponentialRampToValueAtTime(0.0001, end); const os = [];
    for (const [det, k, ty, oct] of [[-spread, 0.5, type, 0], [spread, 0.5, type, 0], ...(sub ? [[0, sub, 'square', -12]] : [])]) { const o = ctx.createOscillator(), og = ctx.createGain(); o.type = ty; o.detune.value = det; og.gain.value = k; if (from) { o.frequency.setValueAtTime(hz(from + oct), t); o.frequency.exponentialRampToValueAtTime(hz(m + oct), t + 0.06); } else o.frequency.value = hz(m + oct); o.connect(og).connect(b); os.push(o); }
    if (vib) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 5.4; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(vib, t + Math.min(dur, 0.5)); l.connect(lg); for (const o of os) lg.connect(o.detune); os.push(l); }
    b.connect(v); const d = pan(p); v.connect(d); d.connect(dest); send(d, hall, wet); send(d, echo, ec); for (const o of os) { o.start(t); o.stop(end + 0.03); }
  }
  const drum = {
    kick(t, g) { tone(165, t, 0.30, g, { to: 45, glide: 0.075, dest: music, wet: 0.02 }); noise(t, 0.012, g * 0.35, { f: 3000, dest: music, wet: 0 }); pump.gain.cancelScheduledValues(t); pump.gain.setValueAtTime(0.35, t); pump.gain.linearRampToValueAtTime(1, t + S16 * 3.2); },
    snare(t, g) { // the big gated one: a burst of room, cut off short
      tone(230, t, 0.13, g * 0.8, { to: 165, glide: 0.05, type: 'triangle', dest: music, wet: 0.1 }); noise(t, 0.14, g, { f: 2300, q: 0.5, dest: music, wet: 0.12 });
      const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), v = hush(); s.buffer = noiseBuf; b.type = 'bandpass'; b.frequency.value = 1300; b.Q.value = 0.4; v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(g * 0.8, t + 0.012); v.gain.linearRampToValueAtTime(g * 0.5, t + 0.21); v.gain.linearRampToValueAtTime(0.0001, t + 0.24); s.connect(b).connect(v).connect(music); s.start(t, Math.random()); s.stop(t + 0.26); },
    hat(t, g, open) { noise(t, open ? 0.16 : 0.04, g, { f: 9000, q: 0.8, type: 'highpass', dest: music, wet: 0.03, p: 0.25 }); },
    tom(t, m, g, p) { tone(hz(m) * 1.6, t, 0.32, g, { to: hz(m), glide: 0.09, dest: music, wet: 0.2, p }); },
  };
  let slid = 0; // the lead's last note, to glide from
  function neonSixteenth(n, t) {
    const s = n % 16, bar = Math.floor(n / 16), b4 = bar % 4, phrase = Math.floor(bar / 4), play = state.scene === 'play', { fill, lead, heat } = state;
    if (state.scene === 'hush' || t < quietUntil) return;
    const e = Math.min(1, (play ? 0.25 : 0) + fill * 0.65 + heat * 0.35), late = play && fill > 0.72, dark = play && lead < -0.18, turn = phrase % 4, rest = !play && turn === 3;
    const [root, ch] = (dark ? phrase % 2 === 0 : turn === 2) ? NEON_B[b4] : NEON_A[b4], open = 1 + 0.5 * Math.max(0, lead) - (dark ? 0.35 : 0);
    if (s % 4 === 0) { beats.push(t); if (beats.length > 12) beats.shift(); }
    if (s === 0) { pad(ch, t, S16 * 16, (900 + 1100 * e) * open, 0.052, pump); pad([ch[1] + 12, ch[3] + 12], t, S16 * 16, (1200 + 1400 * e) * open, 0.017, pump); if (late) choir(ch[2] + 12, t, S16 * 16, 0.035); }
    // bass: a held note on the title; running, with the off-beats up the octave, once you play
    if (!play) { if (s === 0) synth(root - 12, t, S16 * 14, 0.12, { cut: 260, peak: 420, fall: 1, a: 0.05, q: 1, sub: 0.6, dest: pump }); }
    else if (s % 2 === 0 || (e > 0.6 && s % 4 === 3)) synth(root - 12 + (s % 4 === 2 ? 12 : 0), t, S16 * 1.3, 0.080, { cut: 190, peak: (520 + 1300 * e) * open, fall: 0.13, q: 2.5, rel: 0.04, sub: 0.55, dest: pump });
    // arpeggio
    const fig = [0, 1, 2, 3, 2, 1, 3, 2]; if (play || s % 2 === 0) { const m = ch[fig[(play ? s : s / 2) % 8]] + 12 + (late && s % 8 > 5 ? 12 : 0); synth(m, t, S16 * 0.7, (play ? 0.026 + 0.016 * e : 0.030) * (s % 4 ? 0.8 : 1.15), { type: 'square', spread: 4, cut: 700, peak: (1500 + 2300 * e) * open, fall: 0.12, q: 3, rel: 0.09, dest: pump, ec: 0.3, wet: 0.14, p: Math.sin(n * 0.55) * 0.55 }); }
    // the lead: states its line, answers it, then leaves room
    const line = rest ? null : turn === 0 ? NEON_HOOK : turn === 1 ? (play ? NEON_REPLY : null) : turn === 2 ? (e > 0.4 ? NEON_HOOK : null) : fill > 0.45 || heat > 0.4 ? NEON_REPLY : null;
    if (line) for (const [at, m, l] of line[b4]) if (at === s) {
      const k = m - (dark ? 12 : 0), o = { spread: 9, cut: (1100 + 900 * e) * open, peak: (2400 + 1800 * e) * open, fall: 0.35, q: 1.2, a: 0.018, rel: 0.22, from: slid && Math.abs(slid - k) < 9 ? slid : 0, vib: l > 4 ? 14 : 0, ec: 0.32, wet: 0.35 }; slid = k;
      synth(k, t, S16 * l * 0.92, play ? 0.066 : 0.074, o); if (lead > 0.2 && play && l > 2) synth(k - 12, t, S16 * l * 0.92, 0.030, { ...o, from: 0, p: 0.35 });
    }
    // drums arrive in stages as the board fills
    if (play) {
      if (s % 4 === 0) drum.kick(t, 0.16 + 0.05 * e); if (e > 0.36 && (s === 4 || s === 12)) drum.snare(t, 0.058 + 0.030 * e); if (e > 0.32 && s % 4 === 2) drum.hat(t, 0.020, e > 0.55); if (e > 0.5 && s % 2) drum.hat(t, 0.008);
      if (e > 0.45 && b4 === 3 && turn % 2 && s >= 10) drum.tom(t, 55 - (s - 10) * 2.4, 0.12, (s - 12.5) * 0.2);
    }
  }
  /** A plucked string or wooden bar: a quick, dark thud with a little tone after it. */
  const pluck = (m, t, dur, g, o = {}) => { tone(hz(m), t, dur, g, { type: 'triangle', dest: music, wet: 0.12, ...o }); tone(hz(m) * 4, t, 0.05, g * 0.22, { dest: music, wet: 0.1, p: o.p || 0 }); };
  const box = (m, t, g, o = {}) => { bell(m, t, g, { dest: music, dur: 1.3, bright: 0.35, wet: 0.35, ec: 0.16, ...o }); noise(t, 0.012, g * 0.18, { f: 5200, dest: music, wet: 0.1 }); }; // a comb tooth, with the click of the pin
  function paperSixteenth(n, t) {
    if (state.scene === 'hush' || t < quietUntil) return;
    const s = n % 12, bar = Math.floor(n / 12), b4 = bar % 4, phrase = Math.floor(bar / 4), play = state.scene === 'play', { fill, lead, heat } = state, turn = phrase % 4;
    const e = Math.min(1, (play ? 0.25 : 0) + fill * 0.65 + heat * 0.35), late = play && fill > 0.72, dark = play && lead < -0.18, answer = turn % 2 === 1 || dark, [root, ch] = (answer ? PAPER_B : PAPER_A)[b4];
    // oom-pah-pah: bass on one, wooden chords on two and three
    if (s === 0) { pluck(root, t, 0.75, play ? 0.15 : 0.10); if (e > 0.5) pluck(root + 12, t + S16 * 10, 0.2, 0.05); pad([ch[0], ch[1], ch[2], ch[1] + 12], t, S16 * 12, (dark ? 500 : 800) + 900 * e, 0.012 + 0.012 * e); if (late) choir(ch[2] + 12, t, S16 * 12, 0.026); }
    if ((s === 4 || s === 8) && (play || turn)) ch.forEach((m, i) => pluck(m, t + i * 0.012 + rand(0, 0.006), 0.22, (0.026 + 0.016 * e) * (s === 8 ? 0.8 : 1), { p: 0.35 - i * 0.2 }));
    // the music box; it hands the tune to the glockenspiel when you're ahead
    const line = turn === 3 && e < 0.4 ? null : answer ? PAPER_REPLY : PAPER_HOOK;
    if (line) for (const [at, m, l] of line[b4]) if (at === s) { const k = m - (dark ? 12 : 0), g = (play ? 0.075 : 0.085) * (s ? 0.82 : 1) * rand(0.9, 1.05); box(k, t + rand(0, 0.010), g, { dur: 0.8 + l * 0.14, p: -0.15 }); if (play && lead > 0.2) box(k + 12, t + 0.02, g * 0.30, { p: 0.35 }); if (e > 0.6 && l > 3) pluck(k - 12, t, 0.4, 0.035, { p: 0.2 }); }
    if (play && e > 0.45 && s % 2 === 0) box(ch[[0, 1, 2, 1, 2, 0][s / 2]] + 24, t, 0.010 + 0.012 * e, { dur: 0.5, p: Math.sin(n) * 0.6 }); // cogs turning
    // paper for percussion: a page brushed, a card flicked, scissors
    if (play && (s === 4 || s === 8)) noise(t, 0.07, 0.030 + 0.020 * e, { f: 3400, to: 5600, q: 0.9, a: 0.02, dest: music, wet: 0.12, p: s === 4 ? -0.3 : 0.3 });
    if (play && e > 0.4 && (s === 6 || s === 10)) noise(t, 0.022, 0.034, { f: 7200, q: 2.5, dest: music, wet: 0.08, p: 0.45 });
    if (play && e > 0.55 && s === 0) tone(105, t, 0.2, 0.13, { to: 52, glide: 0.07, dest: music, wet: 0.05 }); if (late && s % 2 === 1) noise(t, 0.03, 0.012, { f: 8200, q: 1.5, dest: music, wet: 0.05, p: -0.4 });
  }
  const PACE = [0, 6, 4, 3, 2]; // twelfths of a bar between one arc and the next, by ring
  function ringSixteenth(n, t) {
    if (state.scene === 'hush' || t < quietUntil) return;
    const s = n % 24, bar = Math.floor(n / 24), b4 = bar % 4, phrase = Math.floor(bar / 4), play = state.scene === 'play', { fill, lead, heat } = state, turn = phrase % 4;
    const e = Math.min(1, (play ? 0.22 : 0) + fill * 0.65 + heat * 0.35), late = play && fill > 0.72, dark = play && lead < -0.18, answer = turn === 2 || (dark && phrase % 2 === 0), [root, ch] = (answer ? RING_B : RING_A)[b4], len = S16 * 24;
    if (s % 12 === 0) { beats.push(t); if (beats.length > 12) beats.shift(); }
    if (s === 0) {
      pad([ch[0], ch[1], ch[2], ch[3]], t, len, (dark ? 480 : 760) + 1000 * e + 500 * Math.max(0, lead), 0.024); tone(hz(root - 12), t, len * 0.98, play ? 0.042 : 0.034, { dest: music, a: 0.12, wet: 0.08, hold: true }); tone(hz(root), t, len * 0.9, 0.030, { type: 'triangle', dest: music, a: 0.3, wet: 0.3, hold: true });
      if (late || (!play && turn === 1)) { choir(ch[2] + 12, t, len, 0.032); choir(ch[0] + 12, t, len, 0.022); }
    }
    // the board, ring by ring
    if (api.board) for (let r = 1; r <= 4; r++) if (n % PACE[r] === 0) {
      const k = n / PACE[r], [i, who] = api.board(r, k), a = (k % (6 * r)) / (6 * r), g = rand(0.8, 1.05) * (0.75 + 0.5 * e) * (n % 12 ? 0.8 : 1.1); if (who < 0) continue; const m = ch[(k * 2 + r) % 5];
      if (who) { tone(hz(m - 12), t, 0.55, 0.040 * g, { type: 'triangle', to: hz(m - 12) * 0.985, dest: music, wet: 0.4, ec: 0.12, p: Math.sin(a * 6.283) * 0.6 }); tone(hz(m), t, 0.16, 0.016 * g, { dest: music, wet: 0.5 }); }
      else bell(m + (r > 2 ? 12 : r === 2 ? 0 : 24), t + rand(0, 0.006), 0.046 * g, { dest: music, dur: 0.9 + 0.25 * (4 - r), bright: 0.35 + 0.5 * e, wet: 0.45, ec: 0.16, p: Math.sin(a * 6.283) * 0.6 });
      if (want.music && live) api.onNote?.(i, Math.max(0, t - ctx.currentTime));
    }
    // the lead: says it, leaves a gap, answers, and says it again when things are moving
    const line = turn === 0 ? RING_HOOK : turn === 1 ? (e > 0.55 ? RING_HOOK : null) : turn === 2 ? RING_REPLY : e > 0.4 ? RING_HOOK : null;
    if (line) for (const [at, m, l] of line[b4]) if (at === s) {
      const k = m - (dark ? 12 : 0), g = play ? 0.066 : 0.072; synth(k, t, S16 * l * 0.95, g, { type: 'triangle', spread: 6, cut: 2000 + 1200 * e, peak: 3400, fall: 0.4, q: 0.7, a: 0.05, rel: 0.35, from: slid && Math.abs(slid - k) < 10 ? slid : 0, vib: l > 4 ? 16 : 0, ec: 0.30, wet: 0.65 }); slid = k; bell(k, t, g * 0.55, { dest: music, dur: 1.3, bright: 0.25, wet: 0.6, ec: 0.2 });
if (play && lead > 0.2 && l > 2) synth(k - 12, t, S16 * l * 0.9, 0.026, { type: 'triangle', cut: 1300, peak: 2000, a: 0.06, rel: 0.3, wet: 0.5, p: 0.35 });
    }
    // a slow heart, then hands
    if (play && e > 0.34 && (s % 12 === 0 || s % 12 === 9)) tone(92, t, 0.34, (s % 12 ? 0.045 : 0.09) * (0.6 + 0.5 * e), { to: 40, glide: 0.11, dest: music, wet: 0.12 });
    if (play && e > 0.44 && s % 3 === 0 && s % 12) noise(t, 0.05, 0.011 + 0.010 * e, { f: 6400, q: 1.4, dest: music, wet: 0.15, p: s % 6 ? 0.35 : -0.35 });
    if (play && e > 0.6 && (s % 12 === 6 || (b4 % 2 && s > 20))) drum.tom(t, 43 + (s % 4) * 2, 0.085 + 0.03 * e, s % 2 ? 0.4 : -0.3);
    if (late && s % 12 === 6) noise(t, 0.22, 0.026, { f: 1500, q: 0.6, dest: music, wet: 0.6 });
  }
  const whistle = (m, t, dur, g, p = 0) => { tone(hz(m), t, dur, g, { a: 0.045, hold: true, vib: dur > 0.4 ? 9 : 0, dest: music, wet: 0.45, ec: 0.22, p }); tone(hz(m) * 2, t, dur * 0.8, g * 0.10, { a: 0.05, dest: music, wet: 0.3, p }); noise(t, 0.07, g * 0.16, { f: hz(m) * 2, q: 5, a: 0.02, dest: music, wet: 0.3, p }); };
  const thumb = (m, t, g, p = 0) => { tone(hz(m), t, 0.75, g, { dest: music, wet: 0.28, ec: 0.16, p }); tone(hz(m) * 5.4, t, 0.07, g * 0.20, { dest: music, wet: 0.2, p }); };
  function wildSixteenth(n, t) {
    if (state.scene === 'hush' || t < quietUntil) return;
    const s = n % 16, bar = Math.floor(n / 16), b4 = bar % 4, lap = Math.floor(bar / 8), play = state.scene === 'play', { fill, lead, heat, season } = state, cold = Math.max(0, -season), warm = Math.max(0, season), t_ = s % 4 === 2 ? t + S16 * 0.16 : t; // (a little swing)
    const e = Math.min(1, (play ? 0.25 : 0) + fill * 0.65 + heat * 0.35), late = play && fill > 0.72, [root, ch] = WILD_G[b4], len = S16 * 16;
    if (s % 4 === 0) { beats.push(t); if (beats.length > 12) beats.shift(); }
    if (s === 0) { pad([ch[0], ch[1], ch[2], ch[3]], t, len, 700 + 800 * e + 500 * Math.max(0, lead) - 200 * cold, 0.016 + 0.006 * cold); if (late) choir(ch[2] + 12, t, len, 0.028); }
    // a walking bass, and a strummed string over it
    if (play ? s === 0 || s === 6 || (e > 0.5 && s === 12) : s === 0) pluck(s === 6 ? root + 7 : s === 12 ? root + 12 : root, t_, s ? 0.4 : 0.8, play ? 0.105 : 0.075);
    if ((s % 4 === 2 || (e > 0.45 && s % 8 === 7)) && (play || lap % 2)) { const up = s % 8 === 2; [...ch].sort((a, b) => (up ? a - b : b - a)).forEach((m, i) => tone(hz(m + 12), t_ + i * 0.011, 0.20, (0.013 + 0.010 * e) * (1 - 0.45 * cold), { type: 'triangle', dest: music, wet: 0.14, p: 0.3 - i * 0.12 })); }
    // the round
    const voices = [[0, lap % 4 !== 3 || e > 0.4], [2, lap > 0 || play], [4, e > 0.55]];
    voices.forEach(([behind, on], v) => { const b = bar - behind; if (!on || b < 0) return; for (const [at, m, l] of ROUND[b % 8]) if (at === s) { const d = S16 * l * 0.92, k = play ? 1 : 1.1;
      if (v === 0) { if (cold > 0.3) bell(m, t_, 0.066 * k, { dest: music, dur: 1.5, bright: 0.5, wet: 0.6, ec: 0.26, p: -0.15 }); else whistle(m, t_, d, 0.052 * k, -0.15); }
      else if (v === 1) thumb(m - 12, t_, 0.060 * k, 0.32); else bell(m + 12, t_, 0.017, { dest: music, dur: 1, bright: 0.4, wet: 0.6, ec: 0.2, p: -0.4 }); if (v === 0 && lead > 0.2 && play && l > 2) thumb(m - 5, t_, 0.018, 0.1); } });
    // hands, seeds in a gourd, and something woodland
    if (play && e > 0.32 && s % 2 === 0) noise(t_, 0.045, (s % 4 ? 0.014 : 0.007) * (0.6 + e), { f: 6200, q: 1.3, a: 0.012, dest: music, wet: 0.08, p: 0.35 });
    if (play && e > 0.42 && (s === 0 || s === 10)) tone(110, t_, 0.22, 0.10 * (0.6 + 0.5 * e), { to: 55, glide: 0.08, dest: music, wet: 0.06 });
    if (play && e > 0.5 && (s === 4 || s === 12)) { noise(t, 0.09, 0.030 + 0.02 * e, { f: 1700, q: 1.1, dest: music, wet: 0.22, p: -0.15 }); }
    if (play && e > 0.6 && (s === 3 || s === 7 || s === 13)) tone(hz(76 + (s % 4) * 2), t, 0.06, 0.028, { to: hz(74), dest: music, wet: 0.15, p: -0.4 });
    if (warm > 0.12 && s === 9 && (bar * 7) % 5 < 2) for (let i = 0, k = 3 + ((bar * 3) % 3); i < k; i++) tone(2300 + ((bar * 37 + i * 53) % 9) * 90, t + i * 0.085 + rand(0, 0.02), 0.07, 0.012, { to: 3100 + ((bar * 13 + i * 29) % 7) * 120, glide: 0.05, dest: music, wet: 0.5, p: ((bar * 5) % 9) / 5 - 0.8 });
    if (cold > 0.12 && s % 4 === 0) { noise(t, 0.10, 0.012 + 0.016 * cold, { f: 8600, q: 5, dest: music, wet: 0.2, p: -0.3 }); noise(t, 0.08, 0.008 + 0.010 * cold, { f: 6900, q: 7, dest: music, wet: 0.2, p: -0.3 }); }
  }
  /** A handbell: a clear note with its twelfth, and a soft hum an octave under. Low notes stand on the left, high on the right. */
  const spot = (m) => Math.max(-0.75, Math.min(0.75, (m - 78) / 13));
  const ringer = (m, t, g, l = 4, o = {}) => { bell(m, t, g, { dest: music, dur: 0.9 + l * 0.22, bright: 0.42, wet: 0.5, ec: 0.18, p: spot(m), ...o }); tone(hz(m - 12), t, 0.5 + l * 0.12, g * 0.30, { a: 0.012, dest: music, wet: 0.4, p: spot(m) }); };
  const jingle = (t, g, p = 0.3, dest = music) => { for (const [f, d] of [[5300, 0], [6900, 0.006], [8300, 0.011]]) noise(t + d + rand(0, 0.006), 0.11, g, { f: f * rand(0.97, 1.03), q: 9, a: 0.003, dest, wet: 0.18, p }); };
  function glimSixteenth(n, t) {
    if (state.scene === 'hush' || t < quietUntil) return;
    const s = n % 12, bar = Math.floor(n / 12), b4 = bar % 4, turn = Math.floor(bar / 4) % 4, play = state.scene === 'play', { fill, lead, heat } = state;
    const e = Math.min(1, (play ? 0.25 : 0) + fill * 0.65 + heat * 0.35), late = play && fill > 0.72, dark = play && lead < -0.18, answer = turn === 1 || turn === 3, [root, ch] = (answer ? GLIM_B : GLIM_A)[b4], len = S16 * 12, up = 500 * Math.max(0, lead) - (dark ? 200 : 0);
    if (s % 6 === 0) { beats.push(t); if (beats.length > 12) beats.shift(); }
    if (s === 0) { pad(ch, t, len, 720 + 900 * e + up, 0.016 + 0.008 * e); if (late || (!play && turn === 2)) { choir(ch[2] + 12, t, len, 0.030); choir(ch[1] + 12, t, len, 0.018); } }
    if (s === 0) pluck(root, t, 0.9, play ? 0.12 : 0.085); if (play && s === 6) pluck(root + 7, t, 0.5, 0.075); if (e > 0.5 && s === 10) pluck(root + 12, t, 0.25, 0.05);
    // the row of ringers; ahead, a second row answers in thirds, behind, they drop an octave
    const line = turn === 3 && e < 0.4 ? null : turn === 1 && !play ? null : answer ? GLIM_REPLY : GLIM_HOOK;
    if (line) for (const [at, m, l] of line[b4]) if (at === s) { const k = m - (dark ? 12 : 0), g = (play ? 0.080 : 0.092) * (s % 6 ? 0.8 : 1) * rand(0.92, 1.05); ringer(k, t + rand(0, 0.008), g, l); if (play && lead > 0.2 && l > 2) { const h = [...ch, ...ch.map((c) => c + 12)].filter((c) => c < k - 2).at(-1); if (h) ringer(h, t + 0.015, g * 0.42, l); } if (l > 5) ringer(k, t + S16 * 2, g * 0.22, 2); }
    // celesta: round and round the chord, faster as the board fills
    if ((play ? e > 0.45 || s % 2 === 0 : s % 4 === 0) && (play || turn % 2)) { const f = [0, 2, 1, 3, 2, 1][(play && e > 0.45 ? s : s / 2) % 6]; bell(ch[f] + 12 + (e > 0.6 && s > 5 ? 12 : 0), t, 0.014 + 0.012 * e, { dest: music, dur: 0.55, bright: 0.25, wet: 0.35, ec: 0.14, p: Math.sin(n * 0.52) * 0.5 }); }
    // sleigh bells, a soft drum, and boots in the leaves
    if (play && e > 0.30 && s % 2 === 0) jingle(t, (s % 6 === 0 ? 0.030 : 0.014) * (0.6 + 0.7 * e)); if (!play && s === 0 && turn === 0) jingle(t, 0.012);
    if (play && e > 0.46 && (s === 0 || (e > 0.62 && s === 8))) tone(104, t, 0.26, 0.11 * (0.6 + 0.5 * e), { to: 50, glide: 0.08, dest: music, wet: 0.08 }); if (play && e > 0.52 && s === 6) noise(t, 0.10, 0.028 + 0.018 * e, { f: 1500, q: 0.9, dest: music, wet: 0.25, p: -0.2 });
  }
  function sixteenth(n, t) {
    if (glim) return glimSixteenth(n, t);
    if (wild) return wildSixteenth(n, t);
    if (ringed) return ringSixteenth(n, t); if (neon) return neonSixteenth(n, t); if (paper) return paperSixteenth(n, t);
    const s = n % 16, bar = Math.floor(n / 16), b4 = bar % 4, phrase = Math.floor(bar / 4), play = state.scene === 'play', { fill, lead, heat } = state;
    const e = Math.min(1, (play ? 0.25 : 0) + fill * 0.65 + heat * 0.35), late = play && fill > 0.72, dark = play && lead < -0.18;
    const prog = dark && phrase % 2 ? DARK : phrase % 4 === 2 ? B : A, [root, ch] = prog[b4];
    if (state.scene === 'hush' || t < quietUntil) return;
    if (s === 0) {
      pad(ch.map((m) => (dark && m > 68 ? m - 12 : m)), t, S16 * 16, 620 + 900 * e + 700 * Math.max(0, lead) - (dark ? 220 : 0), 0.030);
      tone(hz(root - 12), t, S16 * 15, play ? 0.15 : 0.10, { dest: music, a: 0.05, wet: 0.05, hold: true }); tone(hz(root), t, S16 * 12, 0.035, { type: 'triangle', dest: music, a: 0.04, wet: 0.1 });
      if (late || (!play && phrase % 2)) { choir(ch[3], t, S16 * 16, 0.05); choir(ch[1] + 12, t, S16 * 16, 0.03); }
    }
    // the hook: a statement, an answer, then room to breathe
    const turn = phrase % 4, line = turn === 0 ? HOOK : turn === 1 ? (play ? REPLY : null) : turn === 2 ? HOOK : fill > 0.45 || heat > 0.4 ? REPLY : null;
    if (line && !(turn === 2 && b4 < 2 && e < 0.4)) for (const [at, m, l] of line[b4]) if (at === s) {
      const o = dark ? -12 : 0, v = (at === 0 ? 1 : 0.8) * (play ? 0.075 : 0.085) * rand(0.88, 1.05); bell(m + o, t + rand(0, 0.008), v, { dest: music, dur: 0.9 + l * 0.17, bright: 0.45 + 0.5 * e, wet: 0.5, ec: 0.34, p: turn % 2 ? 0.22 : -0.22 });
      if (lead > 0.2 && play && l > 2) bell(scale(PENTA.indexOf(52 + ((m - 52) % 12)) + 5 * Math.floor((m - 52) / 12) - 2), t + 0.012, v * 0.45, { dest: music, dur: 1.2, bright: 0.3, wet: 0.5, ec: 0.2, p: 0.35 });
    }
    // plucks: a rolling figure through the chord, thinner when it's quiet
    if (play) { const fig = [0, 2, 4, 1, 3, 2, 4, 3], k = s % 8, on = e > 0.62 || s % 2 === 0; if (on && (e > 0.34 || s % 4 === 0)) { const m = ch[fig[k]] + (s % 16 > 10 ? 12 : 0); tone(hz(m), t, 0.30, 0.020 + 0.018 * e * (s % 4 === 0 ? 1.3 : 0.8), { type: 'triangle', dest: music, wet: 0.25, ec: 0.18, p: Math.sin(n * 0.7) * 0.5 }); } }
    // drips and brushes; then a heartbeat
    if ((play || b4 % 2) && (s === 4 || s === 12 || (e > 0.5 && s === 7))) { const m = ch[(n * 7) % 5] + 24; tone(hz(m) * 0.7, t + rand(0, 0.012), 0.09, 0.030, { to: hz(m), glide: 0.05, dest: music, wet: 0.7, ec: 0.25, p: rand(-0.6, 0.6) }); }
    if (play && e > 0.38 && s % 2 === (s % 4 === 2 ? 0 : 1)) noise(t, 0.06, 0.010 * e, { f: 7000, q: 1.2, dest: music, wet: 0.1, p: 0.3 });
    if (play && e > 0.5 && (s === 0 || s === 3 || (late && s === 10))) tone(96, t, 0.26, s === 3 ? 0.10 : 0.17 * Math.min(1, e + 0.1), { to: 44, glide: 0.09, dest: music, wet: 0.04 });
    if (play && late && s === 8) noise(t, 0.16, 0.022, { f: 1900, q: 0.7, dest: music, wet: 0.5 });
  }
  function schedule(until) { if (nextAt < ctx.currentTime - 0.2) nextAt = ctx.currentTime + 0.06; while (nextAt < until) { sixteenth(pos, nextAt); pos++; nextAt += S16; state.heat *= 0.985; } }

  // ---------------------------------------------------------------- sound effects
  const lastFx = {};
  const T = () => ctx.currentTime + 0.005;
  let run = 0; // walks up the scale through a capture
  const FX = {
    zap: (t) => { noise(t, 0.16, 0.20, { f: 5200, to: 900, q: 0.6 }); tone(hz(scale(12)), t, 0.14, 0.05, { type: 'sawtooth', to: hz(scale(2)), wet: 0.5 }); noise(t + 0.05, 0.3, 0.05, { f: 3200, q: 3, wet: 0.6 }); },
    boom: (t) => { tone(120, t, 0.5, 0.20, { to: 36, glide: 0.2, wet: 0.35 }); noise(t, 0.35, 0.16, { f: 420, to: 90, q: 0.5, type: 'lowpass', wet: 0.4 }); },
    fall: (t) => noise(t, 0.36, 0.09, { f: 3800, to: 500, q: 2.5, a: 0.2, wet: 0.5 }),
    shine: (t) => { [5, 7, 9, 12].forEach((k, i) => bell(scale(k + 5), t + i * 0.05, 0.035, { dur: 1.6, bright: 0.5, wet: 0.7 })); noise(t, 0.6, 0.025, { f: 6500, q: 2, a: 0.25, wet: 0.7 }); },
    laser: (t, k) => tone(hz(scale(13)), t, 0.28, 0.06, { type: 'triangle', to: hz(scale(8)), wet: 0.5, ec: 0.2 }),
    crack: (t) => { noise(t, 0.05, 0.11, { f: rand(2400, 4200), q: 1.5, wet: 0.3 }); bell(scale(10 + ((Math.random() * 5) | 0)), t, 0.018, { dur: 0.4 }); },
    freeze: (t) => { noise(t, 0.55, 0.07, { f: 2200, to: 9000, q: 3, a: 0.3, wet: 0.7 }); [14, 13, 15, 16].forEach((k, i) => bell(scale(k), t + i * 0.09, 0.02, { dur: 0.8, bright: 1.4 })); },
    smash: (t) => { noise(t, 0.22, 0.18, { f: 5200, to: 2600, q: 0.7, wet: 0.4 }); for (let i = 0; i < 4; i++) bell(scale(12 + ((Math.random() * 6) | 0)), t + rand(0, 0.12), 0.022, { dur: 0.5, bright: 1.6 }); },
    ring: (t, k) => bell(scale(8 + k * 2), t, 0.09, { dur: 2.4, bright: 1.1, wet: 0.7, ec: 0.3 }),
    sink: (t) => { noise(t, 0.4, 0.14, { f: 500, to: 130, q: 0.7, type: 'lowpass' }); tone(140, t, 0.35, 0.12, { to: 60 }); },
    splash: (t) => { noise(t, 0.5, 0.17, { f: 1500, to: 480, q: 0.6, wet: 0.45 }); noise(t + 0.06, 0.6, 0.06, { f: 4200, to: 1800, q: 0.8, wet: 0.6 }); },
    spin: (t) => { noise(t, 0.75, 0.11, { f: 380, to: 2600, q: 3, a: 0.4, wet: 0.5 }); tone(hz(scale(0)), t, 0.7, 0.05, { to: hz(scale(10)), glide: 0.65, a: 0.3, wet: 0.5 }); },
    whoosh: (t, k = 0) => { noise(t, 0.2, 0.10, { f: 900, to: 3200, q: 1.8, a: 0.07 }); bell(scale(8 + k), t + 0.12, 0.05, { dur: 0.8 }); },
    slurp: (t) => { gloop(scale(2), t, 0.20, { dur: 0.3, up: 2.6 }); },
    rain: (t) => { for (let i = 0; i < 9; i++) { const m = scale(9 + ((Math.random() * 6) | 0)); tone(hz(m) * 0.6, t + 0.2 + i * 0.045, 0.08, 0.05, { to: hz(m), wet: 0.6, p: rand(-0.6, 0.6) }); } noise(t + 0.15, 0.5, 0.04, { f: 5200, q: 0.6, a: 0.2 }); },
    bubble: (t) => { for (let i = 0; i < 6; i++) tone(180 + i * 45, t + i * 0.075, 0.09, 0.07, { to: 330 + i * 80, glide: 0.07, wet: 0.4 }); },
    pop: (t) => { tone(420, t, 0.07, 0.20, { to: 1300, glide: 0.05, wet: 0.4 }); noise(t, 0.03, 0.12, { f: 3000 }); },
    rumble: (t) => noise(t, 0.6, 0.30, { f: 110, to: 160, q: 0.8, type: 'lowpass', a: 0.25 }),
    launch: (t) => { noise(t, 0.5, 0.045, { f: 900, to: 4600, q: 3.5, a: 0.15, wet: 0.5 }); },
    burst: (t) => { tone(90, t, 0.4, 0.15, { to: 38, glide: 0.18, wet: 0.5 }); noise(t, 0.3, 0.14, { f: 1400, to: 300, q: 0.5, type: 'lowpass', wet: 0.6 }); for (let i = 0; i < 7; i++) noise(t + 0.25 + Math.random() * 0.6, 0.03, 0.03, { f: rand(3000, 7500), q: 2, wet: 0.7, p: rand(-0.8, 0.8) }); bell(scale(10 + ((Math.random() * 6) | 0)), t, 0.03, { dur: 1.4, wet: 0.8 }); },
    suck: (t) => noise(t, 0.36, 0.13, { f: 300, to: 3600, q: 1.6, a: 0.3 }),
    flare: (t, k = 0) => { noise(t, 0.55, 0.16, { f: 500, to: 2800, q: 1.4, a: 0.2, wet: 0.5 }); tone(hz(scale(3 + k)), t, 0.6, 0.09, { type: 'triangle', to: hz(scale(8 + k)), glide: 0.4, a: 0.1, wet: 0.5 }); },
    siphon: (t, k = 0) => { tone(hz(scale(9 + k)), t, 0.65, 0.09, { type: 'triangle', to: hz(scale(0)), glide: 0.62, a: 0.08, wet: 0.5 }); noise(t, 0.6, 0.06, { f: 2400, to: 300, q: 2.2, a: 0.25, wet: 0.4 }); },
    warp: (t) => { for (let i = 0; i < 3; i++) { tone(58 + i * 8, t + i * 0.17, 0.5, 0.17, { to: 130 + i * 30, glide: 0.3, a: 0.08, wet: 0.5 }); bell(scale(6 + i * 2), t + i * 0.17, 0.03, { dur: 1.6, wet: 0.8 }); } },
    orbit: (t) => { noise(t, 1.0, 0.24, { f: 130, to: 240, q: 0.9, type: 'lowpass', a: 0.3, wet: 0.3 }); noise(t + 0.1, 0.8, 0.028, { f: 1800, to: 3200, q: 4, a: 0.35, wet: 0.6 }); [0, 1, 2, 3].forEach((k) => bell(scale(5 + k * 2), t + 0.08 + k * 0.11, 0.05, { dur: 1.2, bright: 0.5, wet: 0.7, p: k * 0.3 - 0.45 })); },
    lock: (t) => { tone(150, t, 0.16, 0.16, { to: 60, glide: 0.06, wet: 0.25 }); noise(t, 0.04, 0.10, { f: 1500, q: 1 }); bell(scale(10), t, 0.045, { dur: 1.4, bright: 0.6, wet: 0.6 }); bell(scale(7), t, 0.035, { dur: 1.6, bright: 0.5, wet: 0.6 }); },
    devour: (t) => { for (const [f, d] of [[1, 0], [1.5, 6], [2.01, -5]]) tone(hz(49) * f, t, 3.3, 0.055, { type: 'sawtooth', to: hz(13) * f, glide: 3.2, a: 0.5, wet: 0.4, detune: d, hold: true }); noise(t, 3.2, 0.26, { f: 900, to: 60, q: 0.8, type: 'lowpass', a: 1.4, wet: 0.4 }); noise(t + 0.4, 2.7, 0.05, { f: 3800, to: 300, q: 3, a: 1, wet: 0.7 }); for (let i = 0; i < 9; i++) noise(t + 0.5 + i * 0.2 + rand(0, 0.1), 0.05, 0.08, { f: rand(900, 2600), q: 1.5, wet: 0.4, p: rand(-0.7, 0.7) }); },
    jet: (t) => { noise(t, 1.5, 0.13, { f: 700, to: 5200, q: 0.8, a: 0.03, wet: 0.6 }); tone(70, t, 1.4, 0.18, { to: 38, wet: 0.4 }); [5, 7, 9, 10, 12, 14].forEach((k, i) => bell(scale(k), t + i * 0.045, 0.05, { dur: 2.4, bright: 0.8, wet: 0.8, p: i * 0.25 - 0.6 })); },
    out: (t, k) => tone(hz(scale(7 - (k % 6))), t, 0.5, 0.035, { type: 'triangle', to: hz(scale(6 - (k % 6))), wet: 0.6 }),
  };
  const ok = () => started && want.sfx > 0 && ctx.state !== 'closed';
  const api = {
    state, board: null, onNote: null, // (ringfall: who is on each arc, and a word when its note sounds)
    /** Hand over to the other world's band, on a fresh phrase. */
    theme(id) { if (id === band || !BANDS[id]) return; band = id; neon = id === 'synthwave'; paper = id === 'inkfold'; ringed = id === 'ringfall'; wild = id === 'everwild'; glim = id === 'glimmerwood'; S16 = 15 / BANDS[id].bpm; beats.length = 0; pos = 0; slid = 0; if (!started) return; const t = ctx.currentTime; L_.delayTime.setValueAtTime(S16 * 3, t); R_.delayTime.setValueAtTime(S16 * 3, t); pump.gain.cancelScheduledValues(t); pump.gain.setValueAtTime(1, t); trim.gain.setValueAtTime(BANDS[band].trim, t + 0.4); music.gain.cancelScheduledValues(t); music.gain.setValueAtTime(0, t); music.gain.setTargetAtTime(want.music, t + 0.45, 0.2); nextAt = Math.max(t + 0.5, quietUntil); },
    /** 1 on each beat, falling away until the next; for lights that keep time. */
    beat() { if (!started || !want.music || ctx.state !== 'running') return 0; const t = ctx.currentTime; let b = 0; for (const x of beats) if (x <= t) b = Math.exp(-(t - x) * 6); return b; },
    /** Call from the first tap: browsers won't make a sound before one. */
    start() { if (started) { if (ctx.state === 'suspended') ctx.resume(); return; } build(); started = true; ctx.resume?.(); nextAt = ctx.currentTime + 0.15; if (live) timer = setInterval(() => { if (ctx.state === 'running') schedule(ctx.currentTime + 0.35); }, 90); },
    pause(v) { if (!started) return; if (v) ctx.suspend(); else ctx.resume(); },
    set(k, v) { want[k] = v; const n = k === 'music' ? music : sfx; if (n) n.gain.setTargetAtTime(k === 'sfx' ? v * 1.7 : v, ctx.currentTime, 0.08); },
    scene(s) { if (state.scene === s) return; state.scene = s; if (started && s === 'play') { pos = Math.ceil(pos / 16) * 16 % 64 === 0 ? pos : pos; } if (s === 'title') { state.fill = state.lead = state.heat = 0; } },
    mood(fill, lead, season = 0) { state.fill = fill; state.lead = lead; state.season = season; },
    move(side, step) { if (!ok()) return; const t = T(); run = 0; if (glim) { if (side) { jingle(t, 0.055, 0, sfx); for (let i = 0; i < (step ? 1 : 2); i++) { tone(150, t + i * 0.09, 0.09, 0.12, { to: 70, glide: 0.04, wet: 0.15 }); noise(t + i * 0.09, 0.06, 0.07, { f: 2200, q: 1, wet: 0.12 }); } } else { tone(hz(scale(2)), t, 0.32, 0.035, { type: 'sawtooth', a: 0.02, wet: 0.25 }); bell(scale(7), t, 0.055, { dur: 0.9, bright: 0.7 }); for (let i = 0; i < 4; i++) noise(t + i * rand(0.03, 0.05), 0.012, 0.05, { f: 4200, q: 2, wet: 0.2 }); } if (!step) noise(t, 0.35, 0.045, { f: 1200, to: 4600, q: 2, a: 0.15 }); } else if (wild && side) { api.crunch(step ? 0.10 : 0.16); bell(scale(11), t, 0.035, { dur: 1, bright: 1.2, wet: 0.5 }); if (!step) noise(t, 0.4, 0.05, { f: 2600, to: 7000, q: 2, a: 0.2, wet: 0.5 }); } else if (side) { gloop(step ? scale(2) : scale(0), t, 0.24, { dur: step ? 0.32 : 0.16, up: step ? 1.7 : 2.4 }); } else { api.rustle(0.11, step ? 0.16 : 0.30); bell(scale(7), t, 0.05, { dur: 0.9, bright: 0.8 }); if (!step) noise(t, 0.35, 0.05, { f: 1200, to: 4200, q: 2, a: 0.15 }); } },
    stick(k) { if (!ok()) return; const t = T(); bell(scale(6 + k), t, 0.045, { dur: 0.7, bright: 1.3, wet: 0.3, p: k * 0.12 - 0.3 }); noise(t, 0.03, 0.06, { f: 2600, q: 1 }); },
    land(side, step) { if (!ok()) return; const t = T(); tone(110, t, 0.22, step ? 0.10 : 0.17, { to: 52, glide: 0.09, wet: 0.2 }); if (glim && side) { api.crunch(0.13); jingle(t + 0.02, 0.07, 0, sfx); } else if (wild && side) { api.crunch(0.18); } else if (side && !glim) { api.clang(3, 0.026); gloop(scale(1), t, 0.26, { dur: 0.24, up: 1.3 }); noise(t, 0.09, 0.07, { f: 900, q: 1 }); } },
    /** Chrome rings a little when it lands or spreads. */
    crunch(g) { if (!ok()) return; const t = T(); for (let i = 0; i < 4; i++) noise(t + i * 0.022 + rand(0, 0.01), 0.05, g * rand(0.5, 1), { f: rand(1700, 3400), q: 1.1, wet: 0.12 }); },
    rustle(g, d = 0.12) { if ((paper || wild) && ok()) { const t = T(); for (let i = 0; i < 3; i++) noise(t + i * d * 0.33 + rand(0, 0.012), d * 0.5, g * rand(0.6, 1), { f: rand(2600, 5200), to: rand(3000, 7000), q: 0.9, a: 0.008, wet: 0.12, p: rand(-0.3, 0.3) }); } },
    clang(k, g) { if (neon && ok()) bell(scale(k), T() + 0.02, g, { dur: 0.8, bright: 1.6, ratio: 1.41, wet: 0.4 }); },
    turn(side) { if (!ok()) return; const t = T(), k = run++; state.heat = Math.min(1, state.heat + 0.14); if (glim) { bell(scale(8 + k), t, 0.10, { dur: 1.7, bright: 0.8, ec: 0.3, wet: 0.5 }); if (side) { jingle(t, 0.05, 0, sfx); bell(scale(6 + k), t + 0.02, 0.05, { dur: 1.3, bright: 0.4 }); } else { tone(hz(scale(3 + k)), t, 0.28, 0.028, { type: 'sawtooth', a: 0.012, wet: 0.3 }); bell(scale(11 + k), t + 0.05, 0.032, { dur: 1.1, bright: 1 }); } } else if (wild && side) { api.crunch(0.10); bell(scale(9 + k), t, 0.085, { dur: 1.7, bright: 1.5, ec: 0.3, wet: 0.6 }); bell(scale(12 + k), t + 0.05, 0.035, { dur: 1.2, bright: 1.2, wet: 0.7 }); } else if (side) { api.clang(6 + k, 0.030); gloop(scale(3 + k), t, 0.20, { dur: 0.2, up: 1.8 }); tone(hz(scale(8 + k)), t + 0.05, 0.5, 0.05, { wet: 0.5, ec: 0.2 }); } else { api.rustle(0.10); bell(scale(8 + k), t, 0.10, { dur: 1.5, bright: 1.1, ec: 0.3 }); bell(scale(10 + k), t + 0.03, 0.045, { dur: 1.1, bright: 0.8 }); } noise(t, 0.08, 0.06, { f: side ? 700 : 3600, q: 1 }); },
    fill(k) { if (!ok()) return; bell(scale(5 + (k % 15)), T(), 0.05, { dur: 0.7 }); },
    fx(name, k) { if (!ok()) return; const n = ctx.currentTime; if (n - (lastFx[name] || -1) < 0.035) return; lastFx[name] = n; FX[name]?.(T(), k); },
    pick(side) { if (!ok()) return; const t = T(); if (glim && side) { jingle(t, 0.05, 0, sfx); bell(scale(7), t, 0.04, { dur: 0.7, bright: 0.5 }); } else if (wild && side) bell(scale(12), t, 0.045, { dur: 0.7, bright: 1.3 }); else if (side) gloop(scale(4), t, 0.12, { dur: 0.13, up: 1.5 }); else { api.rustle(0.07, 0.09); bell(scale(10), t, 0.05, { dur: 0.6, bright: 0.7 }); } },
    hover() { if (!ok()) return; tone(hz(scale(12)), T(), 0.05, 0.012, { wet: 0.3 }); },
    no() { if (!ok()) return; const t = T(); tone(hz(scale(1)), t, 0.12, 0.09, { type: 'triangle' }); tone(hz(scale(0)), t + 0.09, 0.16, 0.09, { type: 'triangle' }); },
    tap() { if (!ok()) return; const t = T(); tone(hz(scale(8)), t, 0.09, 0.05, { type: 'triangle' }); noise(t, 0.02, 0.04, { f: 4000 }); },
    /** Slow motion: the music sinks underwater and comes back up. */
    cine(on) { if (!started) return; const t = ctx.currentTime; veil.frequency.cancelScheduledValues(t); veil.frequency.setTargetAtTime(on ? 420 : 18000, t, on ? 0.08 : 0.5); if (on && ok()) { tone(hz(scale(0) - 12), t, 1.6, 0.16, { a: 0.3, wet: 0.5 }); noise(t, 0.9, 0.06, { f: 2600, to: 200, q: 1, wet: 0.6 }); } },
    /** The last chord. The band stops, then plays you out. */
    end(kind) {
      if (!started) return; const t = ctx.currentTime + 0.05, m = music; state.scene = 'hush'; veil.frequency.setTargetAtTime(18000, t, 0.1); duck.gain.setTargetAtTime(1, t, 0.1); if (!want.music) return;
      const hit = (notes, at, len, g, br) => pad(notes, t + at, len, br, g); beats.length = 0;
      if (paper) {
        const q = S16 * 4, tune = (list, g, o) => list.forEach(([at, n]) => box(n, t + at * q, g, o)), pah = (at, r, c, g = 0.05) => { pluck(r, t + at * q, 0.7, 0.16); for (const b of [1, 2]) c.forEach((n, i) => pluck(n, t + (at + b) * q + i * 0.01, 0.22, g * 0.8, { p: 0.3 - i * 0.2 })); };
        if (kind === 'win') { // the tune at a gallop, a run up the comb, and a bow
          pah(0, 45, [57, 61, 64]); pah(3, 47, [59, 63, 66]); pah(6, 40, [59, 64, 68]); [[45, 57, 61, 64], [47, 59, 63, 66]].forEach((c, i) => hit(c, i * 3 * q, 3 * q, 0.03, 1900)); hit([40, 59, 64, 68, 76], 6 * q, 3.2, 0.036, 2400); choir(68, t + 6 * q, 3, 0.04);
          tune([[0, 73], [0.5, 76], [1, 81], [2, 80], [3, 78], [3.5, 80], [4, 83], [5, 87], [6, 88], [7, 83], [7.5, 85], [8, 88], [9, 92]], 0.12, { dur: 1.8 }); tune([[6, 80], [8, 80], [9, 88]], 0.06);
          for (let i = 0; i < 16; i++) box(scale(8 + i), t + 9 * q + i * 0.05, 0.026, { dur: 0.8, p: i / 9 - 0.8 }); for (let i = 0; i < 10; i++) noise(t + i * q, 0.09, 0.05, { f: 3400, to: 6000, dest: m, p: i % 2 ? 0.3 : -0.3 }); pluck(40, t + 9 * q, 1.4, 0.18); pluck(52, t + 9 * q, 1.4, 0.09);
        } else if (kind === 'lose') { // the spring runs down
          let at = 0.1; [[80, 0.32], [78, 0.36], [75, 0.42], [73, 0.52], [71, 0.66], [68, 0.86], [64, 1.1], [61, 0]].forEach(([n, d]) => { box(n, t + at, 0.09, { dur: 2, bright: 0.2 }); at += d; }); hit([49, 56, 61, 64], 0.1, 2.4, 0.028, 700); hit([42, 54, 57, 61], 2.5, 3, 0.028, 560); pluck(49, t + 0.1, 1.4, 0.14); pluck(42, t + 2.5, 1.8, 0.14);
        } else { pah(0, 45, [57, 61, 64]); pah(3, 40, [59, 64, 68]); hit([45, 57, 61, 64], 0, 3 * q, 0.03, 1400); hit([40, 59, 64, 66], 3 * q, 3, 0.03, 1300); tune([[0, 80], [1, 78], [2, 76], [3, 78], [4, 80], [5, 78], [6, 76]], 0.10, { dur: 1.7 }); }
      } else if (glim && kind !== 'draw') {
        const q = S16 * 6, peal = (list, g) => list.forEach(([at, n, l]) => ringer(n, t + at * q, g, l * 4));
        if (kind === 'win') { // the tune with every ringer in, and then the whole row, top to bottom and back
          [[0, 49, [56, 61, 64, 68]], [2, 45, [57, 61, 64, 68]], [4, 47, [59, 63, 66, 71]], [6, 40, [59, 64, 68, 71, 76]]].forEach(([at, r, c], i) => { const l = i === 3 ? 5 : 2; hit(c, at * q, l * q, 0.032, 2300); pluck(r, t + at * q, 1, 0.16); if (i < 3) pluck(r + 7, t + (at + 1) * q, 0.5, 0.09); choir(c[2] + 12, t + at * q, l * q, 0.040); choir(c[1] + 12, t + at * q, l * q, 0.024); });
          const T_ = [[0, 80, 0.67], [0.67, 76, 0.33], [1, 80, 0.67], [1.67, 83, 0.33], [2, 85, 0.67], [2.67, 83, 0.33], [3, 80, 1], [4, 83, 0.67], [4.67, 85, 0.33], [5, 87, 1], [6, 88, 3]]; peal(T_, 0.095); peal(T_.map(([a, n, l]) => [a, n - 12, l]), 0.050); peal([[6, 80, 3], [6, 83, 3]], 0.05);
          for (let i = 0; i < 12; i++) { jingle(t + (i * q) / 2, i % 2 ? 0.022 : 0.045); if (i % 2 === 0) tone(108, t + (i * q) / 2, 0.24, i % 4 ? 0.06 : 0.13, { to: 50, glide: 0.08, dest: m }); } const row = [15, 14, 13, 12, 11, 10, 9, 8, 7, 6]; for (let i = 0; i < 20; i++) { const k = scale((i < 10 ? row[i] : row[19 - i]) + 2); ringer(k, t + 7 * q + i * 0.085, 0.034, 3); }
        } else { // the lights go off along the row
          hit([49, 56, 61, 64], 0.1, 2.8, 0.030, 640); hit([42, 54, 57, 61], 2.9, 3.4, 0.030, 480); pluck(37, t + 0.1, 2, 0.12); pluck(42, t + 2.9, 2.4, 0.12); [[0.3, 80], [0.95, 76], [1.6, 73], [2.3, 75], [2.9, 73], [3.8, 69], [4.8, 66]].forEach(([at, n], i) => ringer(n, t + at, 0.085 - i * 0.007, 6, { bright: 0.25, wet: 0.8 })); }
      } else if (wild && kind !== 'draw') {
        const q = S16 * 4, sing = (list, v, g, p) => list.forEach(([at, n, l]) => v(n, t + at * q, g, p, l * q)), W = (n, at, g, p, l) => whistle(n, at, l, g, p), K = (n, at, g, p) => thumb(n, at, g, p);
        if (kind === 'win') { // the round comes home: every voice together at last
          [[0, 45, [57, 61, 64, 68]], [2, 47, [59, 63, 66, 71]], [4, 49, [56, 61, 64, 68]], [6, 45, [57, 61, 64, 71]], [8, 40, [59, 64, 68, 71, 76]]].forEach(([at, r, c], i) => { const l = i === 4 ? 6 : 2; hit(c, at * q, l * q, 0.034, 2300); pluck(r, t + at * q, 0.9, 0.15); if (i < 4) pluck(r + 12, t + (at + 1) * q, 0.4, 0.07); c.slice(0, 4).forEach((n, j) => { for (const h of i < 4 ? [0.5, 1, 1.5] : [0, 0.5, 1]) tone(hz(n + 12), t + (at + h) * q + j * 0.012, 0.25, 0.024, { type: 'triangle', dest: m, wet: 0.2 }); }); choir(c[2] + 12, t + at * q, l * q, 0.034); });
          const T_ = [[0, 76, 0.5], [0.5, 78, 0.5], [1, 80, 1], [2, 83, 0.5], [2.5, 80, 1.4], [4, 85, 0.5], [4.5, 83, 0.5], [5, 80, 1], [6, 83, 0.5], [6.5, 85, 0.5], [7, 87, 1], [8, 88, 4]]; sing(T_, W, 0.070, -0.1); sing(T_.map(([a, n, l]) => [a, n - 12, l]), K, 0.075, 0.25); sing([[8, 80, 4]], W, 0.04, 0.3);
          for (let i = 0; i < 18; i++) bell(scale(7 + i), t + 8 * q + i * 0.055, 0.024, { dest: m, dur: 1.2, p: Math.sin(i) * 0.7, wet: 0.7 }); for (let i = 0; i < 8; i++) { tone(110, t + i * q, 0.22, i % 2 ? 0.06 : 0.13, { to: 52, glide: 0.08, dest: m }); if (i % 2) noise(t + i * q, 0.09, 0.05, { f: 1700, q: 1, dest: m, wet: 0.25 }); }
        } else { hit([49, 56, 61, 64], 0.1, 2.8, 0.030, 620); hit([42, 54, 57, 61], 2.8, 3.4, 0.030, 460); pluck(37, t + 0.1, 2, 0.12); pluck(42, t + 2.8, 2.4, 0.12); [[0.3, 80], [0.8, 78], [1.3, 76], [2.0, 73], [2.8, 71], [3.8, 68]].forEach(([at, n], i) => bell(n, t + at, 0.062 - i * 0.004, { dest: m, dur: 2.4, bright: 0.4, wet: 0.8, ec: 0.35 })); }
      } else if (neon) {
        const say = (list, g, o) => list.forEach(([at, n, l], i) => synth(n, t + at, l, g, { spread: 9, cut: 1700, peak: 4200, fall: 0.4, q: 1.2, a: 0.015, rel: 0.3, from: i ? list[i - 1][1] : 0, vib: l > 0.5 ? 14 : 0, ec: 0.35, wet: 0.4, ...o }));
        if (kind === 'win') { // the hook, lifted into the major, with the whole band behind it
          [[0, 45, [57, 61, 64, 68]], [1.2, 47, [59, 63, 66, 71]], [2.4, 52, [59, 64, 68, 71, 76]]].forEach(([at, r, c], i) => { hit(c, at, i === 2 ? 3.6 : 1.2, 0.060, 3400); synth(r - 12, t + at, i === 2 ? 3.4 : 1.1, 0.09, { cut: 420, peak: 1500, fall: 0.5, sub: 0.6 }); choir(c[2] + 12, t + at, i === 2 ? 3.6 : 1.2, 0.04); });
          say([[0, 73, 0.4], [0.45, 76, 0.4], [0.9, 80, 0.28], [1.2, 78, 0.4], [1.65, 80, 0.4], [2.1, 83, 0.28], [2.4, 88, 2.6]], 0.085); say([[2.4, 80, 2.6]], 0.045);
          for (let i = 0; i < 4; i++) { drum.kick(t + i * 0.6, 0.20); drum.snare(t + i * 0.6 + 0.3, i > 2 ? 0.09 : 0.07); } drum.kick(t + 2.4, 0.22); drum.snare(t + 2.4, 0.08); for (let i = 0; i < 24; i++) synth([64, 68, 71, 76][i % 4] + 12 * (Math.floor(i / 4) % 2), t + 2.4 + i * 0.1, 0.07, 0.026 * (1 - i / 26), { type: 'square', cut: 800, peak: 4000, fall: 0.12, ec: 0.3, wet: 0.3, p: Math.sin(i) * 0.6 });
        } else if (kind === 'lose') { hit([49, 56, 61, 64], 0.1, 2.6, 0.056, 800); hit([42, 54, 57, 61], 2.6, 3.2, 0.056, 600); synth(37, t + 0.1, 2.3, 0.10, { cut: 200, peak: 500, sub: 0.6, fall: 1 }); synth(30, t + 2.6, 2.8, 0.10, { cut: 160, peak: 400, sub: 0.6, fall: 1 }); say([[0.3, 68, 0.6], [0.95, 66, 0.6], [1.6, 64, 0.9], [2.6, 61, 1], [3.7, 57, 1.6]], 0.075, { cut: 700, peak: 1500 });
        } else { hit([45, 57, 61, 64, 71], 0, 2.4, 0.056, 1700); hit([49, 56, 61, 63, 68], 2.4, 3, 0.056, 1500); say([[0.2, 73, 0.4], [0.65, 76, 0.4], [1.1, 80, 1], [2.4, 78, 0.5], [3, 80, 1.6]], 0.07); }
      } else if (ringed && kind !== 'draw') {
        const say = (list, g, o) => list.forEach(([at, n, l], i) => { synth(n, t + at, l, g, { type: 'triangle', spread: 6, cut: 2300, peak: 3400, q: 0.7, a: 0.04, rel: 0.5, from: i ? list[i - 1][1] : 0, vib: l > 0.6 ? 16 : 0, ec: 0.3, wet: 0.65, ...o }); bell(n, t + at, g * 0.7, { dest: m, dur: 2.2, bright: 0.5, wet: 0.7, ec: 0.3 }); });
        if (kind === 'win') { // the leap, three times, each one higher; then the whole sky
          [[0, 45, [57, 61, 64, 68]], [1.5, 47, [59, 63, 66, 71]], [3.0, 40, [59, 64, 68, 71, 76]]].forEach(([at, r, c], i) => { const l = i === 2 ? 4 : 1.5; hit(c, at, l, 0.040, 2600); tone(hz(r - (i === 2 ? 0 : 12)), t + at, l, 0.075, { dest: m, a: 0.03, hold: true }); choir(c[2] + 12, t + at, l, 0.05); choir(c[1] + 12, t + at, l, 0.03); tone(96, t + at, 0.5, 0.13, { to: 38, glide: 0.13, dest: m, wet: 0.2 }); });
          say([[0, 73, 0.35], [0.37, 81, 0.7], [1.12, 80, 0.36], [1.5, 75, 0.35], [1.87, 83, 0.7], [2.62, 80, 0.36], [3.0, 76, 0.35], [3.37, 88, 2.8]], 0.075); for (let i = 0; i < 20; i++) bell(scale(5 + i), t + 3.4 + i * 0.06, 0.024, { dest: m, dur: 1.4, p: Math.sin(i * 0.9) * 0.7, wet: 0.7 }); for (let i = 0; i < 3; i++) drum.tom(t + 2.6 + i * 0.13, 45 + i * 3, 0.13, i * 0.4 - 0.4);
        } else { hit([49, 56, 61, 64], 0.1, 2.7, 0.034, 640); hit([42, 54, 57, 61], 2.7, 3.4, 0.034, 480); tone(hz(37), t + 0.1, 2.6, 0.05, { dest: m, a: 0.1, hold: true }); tone(hz(42), t + 2.7, 3.4, 0.05, { dest: m, a: 0.1, hold: true }); say([[0.3, 68, 0.4], [0.7, 73, 1.1], [2.0, 71, 0.6], [2.7, 69, 1], [3.8, 66, 1.8]], 0.052, { cut: 900, peak: 1300 }); }
      } else if (kind === 'win') { // the hook, whole, over a rising bass, with crystal runs between
        [[0, [45, 57, 61, 64, 68, 71]], [1.6, [47, 59, 63, 66, 68, 71]], [3.2, [52, 56, 59, 64, 68, 76]]].forEach(([at, c], i) => { hit(c, at, i === 2 ? 4.5 : 1.6, 0.040, 2600); tone(hz(c[0] - 12), t + at, i === 2 ? 4 : 1.6, 0.18, { dest: m, a: 0.03, hold: true }); choir(c[4], t + at, i === 2 ? 4 : 1.6, 0.05); });
        [[0, 80], [0.3, 78], [0.6, 76], [0.8, 83], [1.6, 80], [1.9, 78], [2.2, 80], [2.4, 85], [2.8, 83], [3.2, 88], [4.0, 83], [4.4, 85], [4.8, 88]].forEach(([at, n]) => { bell(n, t + at, 0.11, { dest: m, dur: 2, bright: 1, ec: 0.35 }); bell(n - 12, t + at, 0.05, { dest: m, dur: 1.6 }); });
        for (let i = 0; i < 15; i++) bell(scale(5 + i), t + 3.2 + i * 0.045, 0.022, { dest: m, dur: 0.9, p: i / 9 - 0.8 }); [0, 0.8, 1.6, 2.4, 3.2].forEach((at) => tone(100, t + at, 0.3, 0.2, { to: 42, glide: 0.1, dest: m }));
      } else if (kind === 'lose') { // the same three notes, an octave down, with nowhere to go
        hit([49, 56, 61, 64], 0.1, 2.6, 0.034, 700); hit([42, 54, 57, 61, 64], 2.6, 3.4, 0.034, 560); tone(hz(37), t + 0.1, 2.6, 0.13, { dest: m, a: 0.1, hold: true }); tone(hz(30), t + 2.6, 3.6, 0.13, { dest: m, a: 0.1, hold: true });
        [[0.3, 68], [0.95, 66], [1.6, 64], [2.6, 61], [3.7, 57]].forEach(([at, n]) => bell(n, t + at, 0.08, { dest: m, dur: 2.6, bright: 0.3, wet: 0.8, ec: 0.4 }));
      } else { hit([45, 57, 61, 64, 71], 0, 2.4, 0.036, 1400); hit([52, 56, 59, 66, 71], 2.4, 3, 0.036, 1400); [[0.2, 80], [0.6, 78], [1.0, 76], [1.4, 78], [2.4, 76]].forEach(([at, n]) => bell(n, t + at, 0.09, { dest: m, dur: 2.2, ec: 0.35 })); }
      quietUntil = t + (kind === 'win' ? 6.5 : 6); pos = 0; nextAt = quietUntil; state.fill = state.lead = state.heat = 0; const s = 'title'; if (live) setTimeout(() => { if (state.scene === 'hush') state.scene = s; }, 5600); else state.scene = s;
    },
    _schedule: schedule, get ctx() { return ctx; },
  };
  return api;
}

/** Render the music to a WAV (for checking levels). `script`: [[seconds, (audio) => …], …] */
export async function renderWav(seconds, script = [], theme) {
  const rate = 32000, off = new OfflineAudioContext(2, seconds * rate, rate), a = createAudio(off, theme); a.start(); const steps = [...script].sort((x, y) => x[0] - y[0]);
  for (const [t, fn] of steps) { if (t > 0) off.suspend(t).then(() => { fn(a); a._schedule(off.currentTime + 0.3); off.resume(); }); else fn(a); }
  for (let t = 0.125; t < seconds; t += 0.25) off.suspend(t).then(() => { a._schedule(t + 0.4); off.resume(); });
  const b = await off.startRendering(), L = b.getChannelData(0), R = b.getChannelData(1), n = L.length, v = new DataView(new ArrayBuffer(44 + n * 4)), s = (o, x) => [...x].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  s(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) { v.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i])) * 32767, true); v.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[i])) * 32767, true); } return new Blob([v.buffer], { type: 'audio/wav' });
}
