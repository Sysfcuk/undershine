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

const BPM = 76, S16 = 60 / BPM / 4, hz = (m) => 440 * 2 ** ((m - 69) / 12);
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

export function createAudio(context) {
  let ctx = context || null, out, music, sfx, duck, veil, hall, echo, noiseBuf, started = false, live = !context;
  const want = { music: 1, sfx: 1 };
  // what the music is told about the game
  const state = { scene: 'title', fill: 0, lead: 0, heat: 0, level: 0 };
  let pos = 0, nextAt = 0, timer = 0, quietUntil = 0;

  function build() {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -9; lim.ratio.value = 8; lim.attack.value = 0.004; lim.release.value = 0.18; lim.knee.value = 8;
    out = ctx.createGain(); out.gain.value = 0.9; out.connect(lim).connect(ctx.destination);
    music = ctx.createGain(); sfx = ctx.createGain(); duck = ctx.createGain(); veil = ctx.createBiquadFilter(); veil.type = 'lowpass'; veil.frequency.value = 18000; veil.Q.value = 0.3;
    music.gain.value = want.music; sfx.gain.value = want.sfx * 1.7; music.connect(veil).connect(duck).connect(out); sfx.connect(out);
    const n = ctx.sampleRate; noiseBuf = ctx.createBuffer(1, n * 2, n); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // a cave: long, dark reverberation with a few distinct early reflections
    const len = Math.floor(n * 3.8), ir = ctx.createBuffer(2, len, n);
    for (let c = 0; c < 2; c++) { const x = ir.getChannelData(c); let lp = 0; for (let i = 0; i < len; i++) { const t = i / n, a = 0.02 + 0.55 * Math.exp(-t * 1.1); lp += ((Math.random() * 2 - 1) - lp) * a; x[i] = lp * Math.exp(-t * 1.75) * Math.min(1, t * 60); } for (const [t, g] of [[0.023, 0.5], [0.041, 0.4], [0.067, 0.3], [0.103, 0.22]]) x[Math.floor((t + c * 0.004) * n)] += g; }
    hall = ctx.createGain(); const cv = ctx.createConvolver(); cv.buffer = ir; const hg = ctx.createGain(); hg.gain.value = 0.85; hall.connect(cv).connect(hg); hg.connect(duck);
    // dotted-eighth echo, bouncing left and right
    echo = ctx.createGain(); const L = ctx.createDelay(1), R = ctx.createDelay(1), fb = ctx.createGain(), lp = ctx.createBiquadFilter(), pl = pan(-0.6), pr = pan(0.6); L.delayTime.value = R.delayTime.value = S16 * 3; fb.gain.value = 0.40; lp.type = 'lowpass'; lp.frequency.value = 2600;
    echo.connect(lp).connect(L); L.connect(pl); L.connect(R); R.connect(pr); R.connect(fb).connect(lp); for (const p of [pl, pr]) { p.connect(duck); p.connect(hall); }
  }
  const pan = (v) => { if (!ctx.createStereoPanner) return ctx.createGain(); const p = ctx.createStereoPanner(); p.pan.value = v; return p; };

  // ---------------------------------------------------------------- voices
  /** One oscillator with a pitch glide and a percussive or held envelope. */
  function tone(f, t, dur, g, { type = 'sine', to = f, glide = dur, a = 0.004, dest = sfx, wet = 0.25, ec = 0, p = 0, hold = false, vib = 0, detune = 0 } = {}) {
    const o = ctx.createOscillator(), v = ctx.createGain(); o.type = type; o.detune.value = detune; o.frequency.setValueAtTime(f, t); if (to !== f) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + glide);
    v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(g, t + a); if (hold) v.gain.setValueAtTime(g, t + Math.max(a, dur * 0.6)); v.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, a + 0.02));
    if (vib) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 5; lg.gain.value = vib; l.connect(lg).connect(o.detune); l.start(t); l.stop(t + dur + 0.05); }
    o.connect(v); let tail = v; if (p) { tail = pan(p); v.connect(tail); } tail.connect(dest); send(tail, hall, wet); send(tail, echo, ec); o.start(t); o.stop(t + dur + 0.05); return o;
  }
  const send = (from, to, amt) => { if (!amt) return; const s = ctx.createGain(); s.gain.value = amt; from.connect(s).connect(to); };
  /** Struck glass: a sine whose overtones come from a second oscillator and die away first. */
  function bell(m, t, g, { dest = sfx, dur = 1.8, bright = 1, wet = 0.4, ec = 0.2, p = 0, ratio = 3.51 } = {}) {
    const f = hz(m), c = ctx.createOscillator(), q = ctx.createOscillator(), qg = ctx.createGain(), v = ctx.createGain(); c.frequency.value = f; q.frequency.value = f * ratio;
    qg.gain.setValueAtTime(f * 1.5 * bright, t); qg.gain.exponentialRampToValueAtTime(f * 0.01, t + dur * 0.32); q.connect(qg).connect(c.frequency);
    v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(g, t + 0.003); v.gain.exponentialRampToValueAtTime(g * 0.3, t + dur * 0.22); v.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    c.connect(v); const d = pan(p); v.connect(d); d.connect(dest); send(d, hall, wet); send(d, echo, ec); c.start(t); q.start(t); c.stop(t + dur + 0.05); q.stop(t + dur + 0.05);
  }
  function noise(t, dur, g, { f = 1200, to = f, q = 0.8, type = 'bandpass', a = 0.004, dest = sfx, wet = 0.2, p = 0 } = {}) {
    const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), v = ctx.createGain(); s.buffer = noiseBuf; s.loop = true; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); if (to !== f) b.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + dur);
    v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(g, t + a); v.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(b).connect(v); const d = pan(p); v.connect(d); d.connect(dest); send(d, hall, wet); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  /** Something wet: a pitch that dips and springs back, through a moving vowel. */
  function gloop(m, t, g, { dur = 0.22, up = 1.9, dest = sfx } = {}) {
    g *= 0.24; // (the resonant filter adds the rest)
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), b = ctx.createBiquadFilter(), v = ctx.createGain(), f = hz(m); o.type = 'sine'; o2.type = 'triangle';
    for (const x of [o, o2]) { x.frequency.setValueAtTime(f * 1.35, t); x.frequency.exponentialRampToValueAtTime(f * 0.72, t + dur * 0.35); x.frequency.exponentialRampToValueAtTime(f * up, t + dur); }
    b.type = 'lowpass'; b.Q.value = 7; b.frequency.setValueAtTime(500, t); b.frequency.exponentialRampToValueAtTime(1700, t + dur * 0.8);
    v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(g, t + 0.012); v.gain.exponentialRampToValueAtTime(g * 0.5, t + dur * 0.5); v.gain.exponentialRampToValueAtTime(0.0001, t + dur * 1.15);
    o.connect(b); o2.connect(b); b.connect(v).connect(dest); send(v, hall, 0.22); for (const x of [o, o2]) { x.start(t); x.stop(t + dur * 1.2 + 0.05); }
  }

  // ---------------------------------------------------------------- the score
  function pad(notes, t, len, bright, g) {
    const f = ctx.createBiquadFilter(), v = ctx.createGain(); f.type = 'lowpass'; f.Q.value = 0.5; f.frequency.setValueAtTime(bright * 0.6, t); f.frequency.linearRampToValueAtTime(bright, t + len * 0.5); f.frequency.linearRampToValueAtTime(bright * 0.6, t + len + 1.2);
    v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(g, t + 1.1); v.gain.setValueAtTime(g, t + len - 0.1); v.gain.linearRampToValueAtTime(0.0001, t + len + 1.3);
    notes.forEach((m, i) => { for (const [type, det, k] of [['sawtooth', -6 + i, 0.32], ['triangle', 5 - i, 0.75]]) { const o = ctx.createOscillator(), og = ctx.createGain(), p = pan((i / 2 - 1) * 0.55 * (det < 0 ? 1 : -1)); o.type = type; o.frequency.value = hz(m); o.detune.value = det; og.gain.value = k; o.connect(og).connect(p).connect(f); o.start(t); o.stop(t + len + 1.4); } });
    f.connect(v); v.connect(music); send(v, hall, 0.55);
  }
  function choir(m, t, len, g) { // "oo": two narrow resonances over a soft saw
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), v = ctx.createGain(); o.type = o2.type = 'sawtooth'; o.frequency.value = o2.frequency.value = hz(m); o2.detune.value = 9; const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 4.6; lg.gain.value = 9; l.connect(lg); lg.connect(o.detune); lg.connect(o2.detune);
    v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(g, t + len * 0.45); v.gain.linearRampToValueAtTime(0.0001, t + len + 0.7);
    for (const [f, q, k] of [[380, 5, 1], [820, 7, 0.45], [2500, 6, 0.10]]) { const b = ctx.createBiquadFilter(), bg = ctx.createGain(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; bg.gain.value = k; o.connect(b); o2.connect(b); b.connect(bg).connect(v); } v.connect(music); send(v, hall, 0.9); for (const x of [o, o2, l]) { x.start(t); x.stop(t + len + 0.8); }
  }
  function sixteenth(n, t) {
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
    out: (t, k) => tone(hz(scale(7 - (k % 6))), t, 0.5, 0.035, { type: 'triangle', to: hz(scale(6 - (k % 6))), wet: 0.6 }),
  };
  const ok = () => started && want.sfx > 0 && ctx.state !== 'closed';
  const api = {
    state,
    /** Call from the first tap: browsers won't make a sound before one. */
    start() { if (started) { if (ctx.state === 'suspended') ctx.resume(); return; } build(); started = true; ctx.resume?.(); nextAt = ctx.currentTime + 0.15; if (live) timer = setInterval(() => { if (ctx.state === 'running') schedule(ctx.currentTime + 0.35); }, 90); },
    pause(v) { if (!started) return; if (v) ctx.suspend(); else ctx.resume(); },
    set(k, v) { want[k] = v; const n = k === 'music' ? music : sfx; if (n) n.gain.setTargetAtTime(k === 'sfx' ? v * 1.7 : v, ctx.currentTime, 0.08); },
    scene(s) { if (state.scene === s) return; state.scene = s; if (started && s === 'play') { pos = Math.ceil(pos / 16) * 16 % 64 === 0 ? pos : pos; } if (s === 'title') { state.fill = state.lead = state.heat = 0; } },
    mood(fill, lead) { state.fill = fill; state.lead = lead; },
    move(side, step) { if (!ok()) return; const t = T(); run = 0; if (side) { gloop(step ? scale(2) : scale(0), t, 0.24, { dur: step ? 0.32 : 0.16, up: step ? 1.7 : 2.4 }); } else { bell(scale(7), t, 0.05, { dur: 0.9, bright: 0.8 }); if (!step) noise(t, 0.35, 0.05, { f: 1200, to: 4200, q: 2, a: 0.15 }); } },
    stick(k) { if (!ok()) return; const t = T(); bell(scale(6 + k), t, 0.045, { dur: 0.7, bright: 1.3, wet: 0.3, p: k * 0.12 - 0.3 }); noise(t, 0.03, 0.06, { f: 2600, q: 1 }); },
    land(side, step) { if (!ok()) return; const t = T(); tone(110, t, 0.22, step ? 0.10 : 0.17, { to: 52, glide: 0.09, wet: 0.2 }); if (side) { gloop(scale(1), t, 0.26, { dur: 0.24, up: 1.3 }); noise(t, 0.09, 0.07, { f: 900, q: 1 }); } },
    turn(side) { if (!ok()) return; const t = T(), k = run++; state.heat = Math.min(1, state.heat + 0.14); if (side) { gloop(scale(3 + k), t, 0.20, { dur: 0.2, up: 1.8 }); tone(hz(scale(8 + k)), t + 0.05, 0.5, 0.05, { wet: 0.5, ec: 0.2 }); } else { bell(scale(8 + k), t, 0.10, { dur: 1.5, bright: 1.1, ec: 0.3 }); bell(scale(10 + k), t + 0.03, 0.045, { dur: 1.1, bright: 0.8 }); } noise(t, 0.08, 0.06, { f: side ? 700 : 3600, q: 1 }); },
    fill(k) { if (!ok()) return; bell(scale(5 + (k % 15)), T(), 0.05, { dur: 0.7 }); },
    fx(name, k) { if (!ok()) return; const n = ctx.currentTime; if (n - (lastFx[name] || -1) < 0.035) return; lastFx[name] = n; FX[name]?.(T(), k); },
    pick(side) { if (!ok()) return; const t = T(); if (side) gloop(scale(4), t, 0.12, { dur: 0.13, up: 1.5 }); else bell(scale(10), t, 0.05, { dur: 0.6, bright: 0.7 }); },
    hover() { if (!ok()) return; tone(hz(scale(12)), T(), 0.05, 0.012, { wet: 0.3 }); },
    no() { if (!ok()) return; const t = T(); tone(hz(scale(1)), t, 0.12, 0.09, { type: 'triangle' }); tone(hz(scale(0)), t + 0.09, 0.16, 0.09, { type: 'triangle' }); },
    tap() { if (!ok()) return; const t = T(); tone(hz(scale(8)), t, 0.09, 0.05, { type: 'triangle' }); noise(t, 0.02, 0.04, { f: 4000 }); },
    /** Slow motion: the music sinks underwater and comes back up. */
    cine(on) { if (!started) return; const t = ctx.currentTime; veil.frequency.cancelScheduledValues(t); veil.frequency.setTargetAtTime(on ? 420 : 18000, t, on ? 0.08 : 0.5); if (on && ok()) { tone(hz(scale(0) - 12), t, 1.6, 0.16, { a: 0.3, wet: 0.5 }); noise(t, 0.9, 0.06, { f: 2600, to: 200, q: 1, wet: 0.6 }); } },
    /** The last chord. The band stops, then plays you out. */
    end(kind) {
      if (!started) return; const t = ctx.currentTime + 0.05, m = music; state.scene = 'hush'; veil.frequency.setTargetAtTime(18000, t, 0.1); duck.gain.setTargetAtTime(1, t, 0.1); if (!want.music) return;
      const hit = (notes, at, len, g, br) => pad(notes, t + at, len, br, g);
      if (kind === 'win') { // the hook, whole, over a rising bass, with crystal runs between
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
export async function renderWav(seconds, script = []) {
  const rate = 32000, off = new OfflineAudioContext(2, seconds * rate, rate), a = createAudio(off); a.start(); const steps = [...script].sort((x, y) => x[0] - y[0]);
  for (const [t, fn] of steps) { if (t > 0) off.suspend(t).then(() => { fn(a); a._schedule(off.currentTime + 0.3); off.resume(); }); else fn(a); }
  for (let t = 0.125; t < seconds; t += 0.25) off.suspend(t).then(() => { a._schedule(t + 0.4); off.resume(); });
  const b = await off.startRendering(), L = b.getChannelData(0), R = b.getChannelData(1), n = L.length, v = new DataView(new ArrayBuffer(44 + n * 4)), s = (o, x) => [...x].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  s(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) { v.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i])) * 32767, true); v.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[i])) * 32767, true); } return new Blob([v.buffer], { type: 'audio/wav' });
}
