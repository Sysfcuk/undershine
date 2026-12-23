// Glimmerwood's world: a clearing in a dark wood, strung with lights, beside black water.
//
// Nearly everything here is a line of light. A tree is grown first, then a rope of lights is run from the
// ground up to the tip of every branch, so they gather on the trunk and part again overhead. The neon
// flowers and the wire reindeer are lines too, kept once in a small texture and drawn wherever there's a
// piece. Light only ever adds to light, so none of it needs sorting.
import { HEAD, COMMON, WATER_Y } from './shaders.js';
import { instanced, texture, clamp, lerp, smooth, norm, cross, seeded } from './gl.js';

const W = `${HEAD}${COMMON}`, f1 = (v) => v.toFixed(3), v3 = (c) => `vec3(${c.map(f1).join(',')})`;

// ---------------------------------------------------------------- the lie of the land
const shoreAt = (a) => 6.35 + 0.30 * Math.sin(a * 3 + 1) + 0.18 * Math.sin(a * 7 - 0.6) + 0.10 * Math.sin(a * 13 + 2);
export const groundY = (x, z) => { const r = Math.hypot(x, z), k = smooth((r - shoreAt(Math.atan2(z, x)) + 0.25) / 1.5); return -1.05 + 0.78 * k + 0.035 * Math.max(r - 9, 0) + 0.10 * Math.sin(x * 0.7) * Math.cos(z * 0.6) * k; };
// floodlights: where they stand, and their colour
const FLOODS = [[-3.6, -9.2, [0.62, 0.10, 1.0]], [3.6, -11.5, [0.04, 0.30, 1.0]], [9.4, -7.0, [0.0, 0.75, 0.62]], [-9.6, -7.6, [0.05, 0.22, 1.0]], [-11.5, 0.5, [0.0, 0.62, 0.58]], [12.0, 1.5, [0.55, 0.08, 0.95]], [9.0, 9.0, [0.03, 0.30, 0.95]], [-8.5, 9.5, [0.75, 0.10, 0.55]], [0.5, 13.0, [0.0, 0.60, 0.55]]];

const GLSL = `
uniform vec4 uRipples[8]; uniform float uPx, uShare, uSolo, uLit; uniform vec3 uGems[5];
const vec4 FL[${FLOODS.length}] = vec4[${FLOODS.length}](${FLOODS.map(([x, z]) => `vec4(${f1(x)},${f1(groundY(x, z))},${f1(z)},0.)`).join(',')});
const vec3 FC[${FLOODS.length}] = vec3[${FLOODS.length}](${FLOODS.map((f) => v3(f[2])).join(',')});
vec4 h4(float n){ return fract(sin(vec4(n, n + 17.3, n + 41.7, n + 89.1) * vec4(127.1, 269.5, 419.2, 71.7)) * 43758.5453); }
// what colour the field of lights is here, now: slow tides of it, crossing, and a ring from every landing
vec3 field(vec2 p){
  float t = uTime, n = texture(uNoise, p * .021 + t * .003).r, a = sin(dot(p, vec2(.52, .27)) - t * .95 + n * 7.), b = sin(dot(p, vec2(-.23, .47)) - t * .61 + 2.), c = sin(length(p) * .42 - t * .8 + n * 4.);
  vec3 k = mix(vec3(.05,.55,1.), vec3(.03,1.,.62), smoothstep(-.3, .7, b)); k = mix(k, vec3(.62,.16,1.), smoothstep(-.1, .8, c)); k = mix(k, vec3(1.,.20,.42), smoothstep(.45, .95, a * c)); k = mix(k, vec3(1.,.74,.42), smoothstep(.55, .98, b * a + .25 * c));
  float on = .10 + 1.05 * pow(.5 + .5 * a, 2.) * (.55 + .45 * b); vec3 o = k * on;
  for (int i = 0; i < 8; i++) { vec4 r = uRipples[i]; if (r.w <= 0.) continue; float f = length(p - r.xy) - 3. - r.z * 7.; o += mix(k, vec3(1.,.85,.62), .55) * exp(-f * f * .55) * min(r.w, 1.5) * 2.2 * exp(-r.z * .75); }
  return o * mix(.25, 1., uLit) * (1. + .35 * uBeat);
}
// the floodlights, on something standing at p and facing n
vec3 floods(vec3 p, vec3 n, float wrap){ vec3 o = vec3(0.); for (int i = 0; i < ${FLOODS.length}; i++) { vec3 v = FL[i].xyz - p; float d2 = dot(v, v); o += FC[i] * sat(dot(n, v) / sqrt(d2 + .01) * (1. - wrap) + wrap) / (.55 + d2 * .16 + d2 * d2 * .004); } return o * uLit; }
// things that stand between you and the board go dark as you come round behind them
float shown(vec2 b){ vec2 c = uEye.xz; float D = length(c) + .001; vec2 d = c / D; float along = dot(b, d), side = abs(dot(b, vec2(-d.y, d.x))); return 1. - smoothstep(4.5, 6.5, along) * smoothstep(along * .62 + 5., along * .5 + 2.5, side) * smoothstep(1., 3., uEye.y); }
vec3 haze(vec3 c, vec3 p){ float r = length(p - uCam), f = 1. - exp(-pow(max(r - 13., 0.) * .035, 1.3)); return mix(c, sky(normalize(p - uCam)) * uDim, f); }
// grass, and what the trees have let fall on it. rgb, and how far it stands up
vec4 litter(vec2 p){
  vec4 n = texture(uNoise, p * .19), m = texture(uNoise, p * .83 + .4); vec3 c = mix(vec3(.034,.038,.018), vec3(.080,.086,.036), n.r) * (.55 + .9 * m.a); float lift = m.a * .3;
  for (int l = 0; l < 2; l++) { vec2 q = p * (l == 0 ? 5.6 : 8.3) + float(l) * 7.7, k = floor(q), f = q - k - .5; vec4 h = h4(dot(k, vec2(1., 57.)) + float(l) * 31.); if (h.w > .30 + .55 * n.r) continue; f -= (h.xy - .5) * .45; float a = h.z * 6.2832; f = mat2(cos(a), sin(a), -sin(a), cos(a)) * f; float e = abs(f.x) * 2.6 + f.y * f.y * 5.2, s = smoothstep(.62, .50, e); vec3 lf = mix(vec3(.30,.13,.035), vec3(.46,.31,.085), h.x) * (.55 + .6 * h.y); lf *= 1. - .35 * smoothstep(.03, .0, abs(f.x)); c = mix(c * (1. - .4 * smoothstep(.85, .55, e)), lf, s); lift = mix(lift, .8 + f.x, s); }
  return vec4(c, lift);
}`;
const G = W + GLSL;

// ---------------------------------------------------------------- the board: blocks of turf, each with a string of lights round its rim
export const COLUMN_VS = `${G}
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=4) in vec4 iA; layout(location=5) in vec4 iB; layout(location=6) in vec4 iC;
out vec3 wp, N, lp; flat out vec4 tint, mark; flat out float top;
void main(){ lp = aP; N = aN; top = iA.z; tint = iB; mark = iC; wp = vec3(iA.x + aP.x, iA.z + (aP.y < -1. ? -9. : aP.y), iA.y + aP.z); gl_Position = uVP * vec4(wp, 1.); }`;
export const COLUMN_FS = `${G}
in vec3 wp, N, lp; flat in vec4 tint, mark; flat in float top; out vec4 o;
void main(){
  if ((uClip > .5 && wp.y < WATER) || tint.w < 0.) discard;
  vec3 V = normalize(uCam - wp), n = normalize(N); float up = n.y, hx = max(abs(lp.x), abs(lp.x) * .5 + abs(lp.z) * .8660) * 2., w = sat(tint.w); vec4 bl = boardLight(wp.xz), m = texture(uNoise, up > .3 ? wp.xz * .9 : vec2(atan(lp.x, lp.z) * .5, wp.y * .6));
  vec4 lt = up > .3 ? litter(wp.xz) : vec4(mix(vec3(.030,.022,.016), vec3(.085,.060,.040), m.r) * (.6 + .8 * m.a), .3); if (up > .3) n = normalize(vec3((m.g - .5) * .9, 1., (m.b - .5) * .9)); else lt.rgb = mix(lt.rgb, vec3(.03,.05,.015), smoothstep(-.16 - .1 * m.a, -.02, wp.y - top));
  float ao = up > .3 ? 1. : exp((wp.y - top) * 1.3); vec3 c = lt.rgb * (SUNC * (.30 + .7 * sat(dot(n, SUN))) * exp(-bl.a) + floods(wp, n, .5) * .5 + vec3(.05,.06,.11)) * ao;
  c += (lt.rgb * (.75 + .5 * lt.w) + .006) * bl.rgb * 3.4 * ao; c += lt.rgb * flash(wp, n) * 3.; c *= mix(1., .60, smoothstep(.90, 1., hx) * step(.3, up));
  // the lights round the rim say who holds it, and where you can go
  vec2 q = abs(lp.xz), nn = q.x > q.x * .5 + q.y * .8660 ? vec2(1., 0.) : vec2(.5, .8660); float ap = dot(q, nn), u = dot(q, vec2(-nn.y, nn.x)), id = floor(u / .1242 + .5), d = length(vec2(u - id * .1242, ap - .430)), px = length(fwidth(lp.xz)) * .7;
  float ang = atan(lp.z, lp.x), core = smoothstep(.0155 + px, .0155 - px * .5, d), halo = exp(-d * 30.) * .5 + exp(-abs(ap - .43) * 20.) * .12, tw = .72 + .28 * sin(uTime * 2.1 + floor(ang * 3.82) * 2.4 + mark.w * 40.);
  vec3 L = mix(vec3(.10,.15,.36), tint.rgb * 1.25, w) * mix(.42, .95, w) * tw; float kind = floor(mark.x), s = sat(fract(mark.x) * 1.02), dt = 0.;
  if (s > .01) { vec3 k = kind < 1.5 ? vec3(1.9,.98,.16) : kind < 2.5 ? vec3(.10,.72,2.1) : kind < 3.5 ? vec3(1.8,1.75,1.6) : kind < 4.5 ? vec3(1.9,.35,1.1) : vec3(.75,.80,.95);
    float run = kind > 2.5 && kind < 3.5 ? .45 + .9 * pow(.5 + .5 * sin(ang * 3. - uTime * 7.), 3.) : kind > 3.5 && kind < 4.5 ? .6 + .6 * sin(uTime * 5.) : kind > 4.5 ? .75 : .85 + .25 * sin(uTime * 3.4); L = mix(L, k * run * (1. + mark.y * .9), s);
    float r = length(lp.xz); if (kind < 2.5) { dt = kind < 1.5 ? smoothstep(.095 + px, .075, r) : smoothstep(.026 + px, .012, abs(r - .10)); c += k * (dt * 1.1 * mark.z + (.045 + .16 * mark.y) * smoothstep(.42, .0, r)) * s; } }
  if (up > .3) c += L * (halo * (.35 + lt.r * 3.) + core * 2.3) + vec3(1.) * core * dot(L, vec3(.33)) * .7; else c += L * exp((wp.y - top) * 7.) * .16;
  o = vec4(haze(c * uDim, wp), 1.);
}`;

// ---------------------------------------------------------------- the bank, and the wood's floor
export const LAND_VS = `${G}
layout(location=0) in vec3 aP; out vec3 wp; void main(){ wp = aP; gl_Position = uVP * vec4(wp, 1.); }`;
export const LAND_FS = `${G}
in vec3 wp; out vec4 o;
void main(){
  if (uClip > .5 && wp.y < WATER) discard; vec3 g = normalize(cross(dFdx(wp), dFdy(wp))); if (g.y < 0.) g = -g; vec4 lt = litter(wp.xz), m = texture(uNoise, wp.xz * .9); vec3 n = normalize(g + vec3(m.g - .5, 0., m.b - .5) * .9);
  float r = length(wp.xz), wet = smoothstep(WATER + .16, WATER + .02, wp.y), grown = smoothstep(6.6, 7.6, r); lt.rgb = mix(lt.rgb, vec3(.012,.012,.012), wet * .8);
  vec3 c = lt.rgb * (SUNC * (.35 + .65 * sat(dot(n, SUN))) + floods(wp, n, .25) * 2.1 + field(wp.xz) * .62 * grown + vec3(.035,.045,.09)); c += lt.rgb * flash(wp, n) * 2.; c *= mix(.35, 1., shown(wp.xz * 1.1));
  o = vec4(haze(c * uDim, wp), 1.);
}`;

// ---------------------------------------------------------------- wood: limbs, from a to b, thinning
export const LIMB_VS = `${G}
layout(location=0) in vec3 aP; layout(location=4) in vec4 iA; layout(location=5) in vec4 iB; layout(location=6) in vec4 iC; out vec3 wp, N; flat out vec4 inf; out float t;
void main(){ vec3 a = iA.xyz, b = iB.xyz, u = normalize(b - a), s = normalize(cross(u, abs(u.y) > .9 ? vec3(1.,0.,0.) : vec3(0.,1.,0.))), v = cross(u, s); t = aP.y; N = s * aP.x + v * aP.z; wp = mix(a, b, aP.y) + N * mix(iA.w, iB.w, aP.y) + u * (aP.y - .5) * .02; inf = iC; gl_Position = uVP * vec4(wp, 1.); }`;
export const LIMB_FS = `${G}
in vec3 wp, N; flat in vec4 inf; in float t; out vec4 o;
void main(){ float s = shown(inf.xy); if (s < .98 && fract(dot(floor(gl_FragCoord.xy), vec2(.754877, .569840))) > s) discard; vec3 n = normalize(N), V = normalize(uCam - wp); float g = texture(uNoise, vec2(atan(n.x, n.z) * .4 + inf.z, wp.y * .35)).a; vec3 c = mix(vec3(.030,.024,.022), vec3(.13,.105,.09), g);
  c = c * (SUNC * sat(dot(n, SUN) * .6 + .3) * .5 + floods(wp, n, .22) * 2.7 + vec3(.02,.025,.05)) + c * flash(wp, n); c += c * inf.w * vec3(1.1,.7,.8) * (.4 + .6 * sat(dot(n, V))); o = vec4(haze(c * uDim, wp), 1.); }`;

// ---------------------------------------------------------------- lines of light
// Quads that face you, never thinner than a pixel (they fade instead, so they don't crawl).
const LINE = `
out vec2 q; out float along; flat out vec4 col; flat out vec4 how;
void line(vec3 a, vec3 b, float w, float s, float ds){
  const float E = 5.; vec3 m = (a + b) * .5, ax = b - a; float L = length(ax), dist = length(uCam - m), least = dist * uPx * .85, k = min(1., w / least); w = max(w, least); vec3 V = (uCam - m) / dist, u = L > 1e-4 ? ax / L : normalize(cross(vec3(0.,1.,0.), V)), sd = cross(u, V); float sl = length(sd);
  if (L > 1e-4 && sl < .06) { gl_Position = vec4(2., 2., 2., 1.); return; } sd = L > 1e-4 ? sd / sl : cross(V, u); float R = w * E, hx = L > 1e-4 ? L * .5 + w * .45 : R; q = vec2(L > 1e-4 ? 0. : aQ.x, aQ.y) * E; along = s + ds * (aQ.x * .5 + .5); col.rgb *= k; gl_Position = uVP * vec4(m + u * aQ.x * hx + sd * aQ.y * R, 1.); if (how.x > 5.5) { vec4 z = uVP * vec4(m + V * min(R, dist * .5), 1.); gl_Position.z = z.z / z.w * gl_Position.w; } }`;
const SHINE = `
in vec2 q; in float along; flat in vec4 col; flat in vec4 how; out vec4 o;
vec4 shine(vec3 c){ float r = length(q), core = smoothstep(1.35, .45, r), h = max(1. - r / 5., 0.), l = max(c.r, max(c.g, c.b)); vec3 x = c * (core * 1.25 + h * h * h * .40) + vec3(l) * smoothstep(.75, .0, r) * .24; x *= uDim; return vec4(x, uSolo * sat(max(x.r, max(x.g, x.b)) * 1.2)); }`;
// the scenery's own. iC.w says how it behaves: 0 neon, 1 rope, 2 the great tree's rope, 3 a bulb, 4 ribbon, 5 bare twig, 6 a haze of light
export const ROPE_VS = `${G}
layout(location=0) in vec2 aQ; layout(location=4) in vec4 iA; layout(location=5) in vec4 iB; layout(location=6) in vec4 iC; layout(location=7) in vec4 iD;${LINE}
void main(){ float s = shown(iD.xy); col = vec4(iC.rgb * s, 1.); how = vec4(iC.w, iD.z, 0., 0.); if (s < .01) { gl_Position = vec4(2., 2., 2., 1.); return; }
  if (iC.w > 4.5 && iC.w < 5.5) { vec3 m = (iA.xyz + iB.xyz) * .5; col.rgb = (floods(m, vec3(0.,-1.,0.), .5) * .34 + SUNC * .012) * s; } line(iA.xyz, iB.xyz, iA.w, iB.w, iD.w); }`;
export const ROPE_FS = `${G}${SHINE}
void main(){ vec3 c = col.rgb; float m = how.x, sd = how.y, fw = fwidth(along) * 13., bead = mix(.62 + .75 * smoothstep(.36, .10, abs(fract(along * 13.) - .5)), 1., sat(fw * 1.3)), lum = max(c.r, max(c.g, c.b));
  if (m > 5.5) { float r = length(q) / 5.; o = vec4(c * pow(max(1. - r, 0.), 2.) * uDim * uLit, 0.); return; }
  if (m > 4.5) { float r = abs(q.y); o = vec4(c * smoothstep(1.3, .3, r) * uDim, 0.); return; }
  if (m > 3.5) { float h = along * .33 - uTime * .22 + sd * .15; c = clamp(abs(fract(h + vec3(0., .667, .333)) * 6. - 3.) - 1., 0., 1.); c = (c * c * 1.25 + .03) * bead * lum; }
  else if (m > 2.5) c *= .45 + .75 * pow(.5 + .5 * sin(uTime * (1.2 + sd * 2.) + sd * 60.), 2.);
  else if (m > 1.5) { // the great tree keeps the score: each of its ropes belongs to whoever's winning it
    float e = smoothstep(-.10, .10, uShare - sd + .10 * sin(along * .9 - uTime * 1.6)); float hq = fract(sd * 37.7); vec3 mine = hq < .16 ? vec3(.05,1.,.35) : hq < .32 ? vec3(.0,.80,1.) : hq < .42 ? vec3(1.,.70,.15) : uGems[int(fract(hq * 7.1) * 4.99)] * 1.15, yours = mix(vec3(1.05,.62,.22), vec3(1.,.90,.72), fract(sd * 91.3)); c = mix(yours, mine, e) * lum * bead * (.62 + .85 * pow(.5 + .5 * sin(along * 1.5 - uTime * 2.4 + sd * 40.), 4.)); }
  else if (m > .5) c *= bead * (.62 + .8 * pow(.5 + .5 * sin(along * 1.7 - uTime * 1.9 + sd * 30.), 4.));
  else c *= .92 + .08 * sin(uTime * 9. + sd * 50.);
  o = shine(c * uLit); if (uLit < .02) discard; }`;
// a stake light in the field
export const FIELD_VS = `${G}
layout(location=0) in vec2 aQ; layout(location=4) in vec4 iA;${LINE}
void main(){ float s = shown(iA.xz * 1.1); vec3 c = field(iA.xz) * (.55 + .9 * fract(iA.w * 7.7)); col = vec4(c * s * 1.25, 1.); how = vec4(0.); vec3 p = iA.xyz; p.x += .012 * sin(uTime * 1.3 + iA.w * 40.); line(p, p, .036 + .014 * fract(iA.w * 3.1), 0., 0.); }`;
export const FIELD_FS = `${G}${SHINE} void main(){ o = shine(col.rgb * 1.15); }`;

// ---------------------------------------------------------------- the pieces
// Both kinds are lists of lines kept in uTpl (three texels each); uPcs says where each piece is and what it's doing.
export const PIECE_VS = `${G}
uniform sampler2D uTpl, uPcs; uniform int uN, uFrom; uniform float uDeer; layout(location=0) in vec2 aQ;${LINE}
const vec2 HIP[4] = vec2[4](vec2(.175,.40), vec2(.165,.40), vec2(-.215,.42), vec2(-.225,.42));
vec2 turn(vec2 p, vec2 c, float a){ p -= c; return c + vec2(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a)); }
vec4 P0, P1, P2, P3, P4, P5;
vec3 deer(vec3 p, int part, float low){
  float run = P4.w, ph = P4.z;
  if (part >= 2) { int i = part - 2; float o = i == 0 ? 0. : i == 1 ? .7 : i == 2 ? 3.3 : 3.9, a = run * .85 * sin(ph + o), k = run * (i < 2 ? -1. : -1.) * (.55 + .55 * cos(ph + o)); vec2 h = HIP[i], kn = h + vec2(i < 2 ? .005 : -.035, -.20); if (low > .5) p.xy = turn(p.xy, kn, k); p.xy = turn(p.xy, h, a); }
  else if (part == 1) { float gz = smoothstep(.80, .93, sin(uTime * .21 + P2.x * 6.2832)) * (1. - run) * (1. - sat(P1.w)), nod = .05 * sin(uTime * 1.1 + P2.x * 30.) + run * .16 * sin(ph + .6); p.xy = turn(p.xy, vec2(.17, .52), nod - gz * 1.45 - P2.z * .8); }
  p.xy = turn(p.xy, vec2(-.02, .44), P5.w); p.y = mix(p.y, p.y * .55, P2.z);
  p.y *= P1.z; p.xz *= inversesqrt(max(P1.z, .3)); float c = cos(P2.y), s = sin(P2.y); p.xz = vec2(p.x * c - p.z * s, p.x * s + p.z * c); p.xz += P1.xy * p.y * .9; return P0.xyz + p * P0.w; }
vec3 bloom(vec3 p, float g, float stem){ // flat, as neon is, and turned to look at you
  vec3 V = uCam - P0.xyz; V.y = 0.; V = normalize(V); vec3 X = vec3(V.z, 0., -V.x); float sw = .06 * sin(uTime * .9 + P2.x * 40.); const float H = .50; vec3 o;
  if (stem > .5) { float y = p.y * P3.x; o = X * p.x * P3.x + vec3(0., y, 0.); o += X * sw * y * y; }
  else { vec2 h = turn(p.xy, vec2(0.), P2.y + sw) * g; float tl = .62 + P2.z * .7; vec3 U = vec3(0., cos(tl), 0.) - V * sin(tl), Nn = vec3(0., sin(tl), 0.) + V * cos(tl); o = vec3(0., H * P3.x, 0.) + X * sw * H * H + X * h.x + U * h.y + Nn * (p.z * g + .01); }
  o.y *= mix(1., .55, P2.z); o.xz += P1.xy * o.y * .9; return P0.xyz + o * P0.w; }
void main(){
  int i = uFrom + gl_InstanceID / uN, k = gl_InstanceID % uN; P0 = texelFetch(uPcs, ivec2(i, 0), 0); P1 = texelFetch(uPcs, ivec2(i, 1), 0); P2 = texelFetch(uPcs, ivec2(i, 2), 0); P3 = texelFetch(uPcs, ivec2(i, 3), 0); P4 = texelFetch(uPcs, ivec2(i, 4), 0); P5 = texelFetch(uPcs, ivec2(i, 5), 0);
  int row = int(P5.y + .5) * 3; vec4 A = texelFetch(uTpl, ivec2(k, row), 0), B = texelFetch(uTpl, ivec2(k, row + 1), 0), T = texelFetch(uTpl, ivec2(k, row + 2), 0); int gk = int(T.w + .5); float g = gk < 4 ? P3[gk] : P4[gk - 4]; how = vec4(T.y, T.z, 0., 0.);
  if (T.x <= 0. || g < .02 || P0.w < .02) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec3 a, b, c; float lit = smoothstep(.0, .5, g), glow = 1. + P1.w * .55, sadd = 1. - .93 * P2.z;
  if (uDeer > .5) { int pt = int(A.w + .5); a = deer(A.xyz, pt, B.w); b = deer(B.xyz, pt, B.w); float tw = .72 + .42 * sin(uTime * (1.5 + T.z * 3.) + T.z * 90. + P2.x * 20.); c = T.y < .5 ? vec3(1.,.60,.24) * .24 : T.y < 1.5 ? mix(vec3(1.,.66,.30), vec3(1.,.86,.62), fract(T.z * 9.7)) * 1.05 * tw : vec3(1.,.10,.06) * 1.1; if (T.y > 2.5) c = vec3(1.,.95,.80) * .75; lit *= step(T.z, g * 1.2); }
  else { a = bloom(A.xyz, g, step(T.y, .5)); b = bloom(B.xyz, g, step(T.y, .5)); int c0 = int(P5.x + .5); c = T.y < .5 ? vec3(.06,1.,.22) * .62 : T.y < 1.5 ? uGems[c0 % 5] : T.y < 2.5 ? uGems[(c0 + 2) % 5] : vec3(1.,.72,.20) * 1.1; float st = g < .98 ? step(.35, fract(sin(floor(uTime * 26.) * 12.9 + P2.x * 78. + float(gk)) * 43758.5)) : 1.; c *= mix(1., .25 + .75 * st, smoothstep(1., .7, g)); } // (neon stutters as it catches)
  float sh = P2.w * .012; a.x += sh * sin(uTime * 47. + P2.x * 9.); b.x += sh * sin(uTime * 47. + P2.x * 9.); col = vec4(c * lit * glow * sadd * P5.z, 1.); line(a, b, T.x * mix(1., P0.w, .8), 0., 1.); }`;
export const PIECE_FS = `${G}${SHINE} void main(){ o = shine(col.rgb); }`;

// ---------------------------------------------------------------- still black water
export const WATER_VS = `${G}
layout(location=0) in vec2 aQ; out vec3 wp; void main(){ wp = vec3(aQ.x * 9., WATER, aQ.y * 9.); gl_Position = uVP * vec4(wp, 1.); }`;
export const WATER_FS = `${G}
uniform sampler2D uMirror; uniform vec2 uRes; uniform float uMirrorOn; in vec3 wp; out vec4 o;
void main(){
  vec3 V = normalize(uCam - wp); vec2 x = wp.xz, s = (texture(uNoise, x * .05 + uTime * vec2(.004,.003)).gb - .5) * .55 + (texture(uNoise, x * .17 - uTime * vec2(.006,-.004)).gb - .5) * .30;
  for (int i = 0; i < 8; i++) { vec4 r = uRipples[i]; if (r.w <= 0.) continue; vec2 d = x - r.xy; float L = length(d) + .001, f = L - r.z * 2.6, e = exp(-f * f * 2.2) * r.w * exp(-r.z * .9); s += d / L * cos(f * 7.) * e * .55; }
  vec3 N = normalize(vec3(-s.x * .13, 1., -s.y * .13)), R = reflect(-V, N), c = vec3(.002,.004,.010); float F = .10 + .90 * pow(1. - sat(dot(N, V)), 3.); vec4 bl = boardLight(x + N.xz);
  vec3 rf = sky(vec3(R.x, abs(R.y), R.z)) + field(x * 1.45 + R.xz * 2.) * .05; if (uMirrorOn > .5) { vec2 uv = gl_FragCoord.xy / uRes + N.xz * vec2(.30, .95); rf = texture(uMirror, clamp(uv, .002, .998)).rgb / max(uDim, .05); }
  c += bl.rgb * .045; c = mix(c, rf, min(F * 1.7 + .22, 1.)); float mist = smoothstep(.42, .78, texture(uNoise, x * .06 + uTime * vec2(.0035,.001)).r); c += (vec3(.030,.034,.085) + field(x * 1.3) * .020) * mist; o = vec4(haze(c * uDim, wp), 1.);
}`;

// ---------------------------------------------------------------- the night behind it all
export const BACK_FS = `${G}
in vec2 uv; uniform mat4 uInv; out vec4 o;
float h1(float n){ return fract(sin(n * 91.345) * 47453.5453); }
void main(){
  vec4 p = uInv * vec4(uv * 2. - 1., 1., 1.); vec3 d = normalize(p.xyz / p.w - uCam); float y = d.y, az = atan(d.x, -d.z); vec3 c = sky(d);
  vec2 q = vec2(az * 24., y * 30.), k = floor(q); vec4 h = h4(dot(k, vec2(1., 113.))); c += mix(vec3(.75,.85,1.2), vec3(1.2,.95,.75), h.x) * smoothstep(.10, .0, length(q - k - .5 - (h.xy - .5) * .7)) * step(.80, h.z) * (.55 + .45 * sin(uTime * (1. + h.w * 2.) + h.x * 9.)) * smoothstep(.20, .5, y) * .9;
  // the wood beyond: rank behind rank of trees, lit from below in whatever colour is nearest
  for (int i = 0; i < 4; i++) { float fi = float(i), sc = 8.5 - fi * 1.3, u = az * sc + fi * 3.7, id = floor(u), H = (.26 + .20 * h1(id + fi * 17.)) * (.70 + .14 * fi), hz = az + fi * .9;
    vec3 l = mix(mix(vec3(.02,.13,.75), vec3(.0,.42,.38), smoothstep(-.2, .8, sin(hz * 2. + 1.))), vec3(.40,.05,.70), smoothstep(-.1, .8, sin(hz * 3. + 4.))); float foot = exp(-max(y, 0.) * (9. - fi)), near_ = .22 + .20 * fi; c += l * foot * near_ * .20 * uLit;
    float wood = 0.; for (int j = -1; j < 2; j++) { float k = id + float(j), r1 = h1(k + fi * 7.), f = u - k - .3 - .4 * r1, bend = (r1 - .5) * y * .8 + .05 * sin(y * 22. + r1 * 30.); f -= bend; float w = (.030 + .022 * h1(k + 3.)) * (1. - .75 * y / H), t = smoothstep(w + .012, w, abs(f)) * step(y, H); // trunk, then boughs in pairs
      for (int b = 0; b < 4; b++) { float fb = float(b), by = H * (.32 + .16 * fb), side = b % 2 == 0 ? 1. : -1., q = f * side; float rise = by + q * (.24 + .10 * h1(k + fb)) + .02 * sin(q * 14. + r1 * 9.); if (q > 0.) t = max(t, smoothstep(.010, .004, abs(y - rise)) * smoothstep(.62 - .10 * fb, .45 - .10 * fb, q)); }
      wood = max(wood, t); }
    float m = texture(uNoise, vec2(az * 5.3 + fi * .37, y * 6.)).a, crown = smoothstep(.0, .16, H - y + (texture(uNoise, vec2(az * 1.9 + fi * .3, y * 1.7)).r - .5) * .34) * smoothstep(.10, .22, y);
    vec3 dark = mix(vec3(.004,.005,.014), l * near_ * .10, foot) * .45; c = mix(c, dark + l * foot * near_ * .30 * m * uLit, crown * (.16 + .34 * m)); c = mix(c, dark + l * near_ * uLit * (foot * .55 + .03), wood * step(-.05, y)); }
  o = vec4(c * uDim, 1.);
}`;
export const ENV_FS = `${HEAD}
in vec2 uv; uniform int uFace; out vec4 o; float h(float n){ return fract(sin(n * 91.345) * 47453.5453); }
void main(){ vec2 p = uv * 2. - 1.; vec3 d = normalize(uFace == 0 ? vec3(1.,-p.y,-p.x) : uFace == 1 ? vec3(-1.,-p.y,p.x) : uFace == 2 ? vec3(p.x,1.,p.y) : uFace == 3 ? vec3(p.x,-1.,-p.y) : uFace == 4 ? vec3(p.x,-p.y,1.) : vec3(-p.x,-p.y,-1.));
  vec3 c = mix(vec3(.05,.035,.11), vec3(.008,.012,.035), smoothstep(0., .7, abs(d.y))); // a ring of coloured lights, as a bauble would see them
  for (int i = 0; i < 46; i++) { float f = float(i), a = h(f) * 6.2832, e = -.25 + .75 * h(f + 50.); vec3 l = vec3(cos(a) * cos(e), sin(e), sin(a) * cos(e)); float k = h(f + 90.); vec3 g = k < .25 ? vec3(1.,.2,.45) : k < .5 ? vec3(.15,.6,1.) : k < .7 ? vec3(1.,.75,.4) : k < .85 ? vec3(.2,1.,.6) : vec3(.65,.25,1.); c += g * (smoothstep(.9975, .9990, dot(d, l)) * 7. + pow(max(dot(d, l), 0.), 90.) * .5); } o = vec4(c, 1.); }`;

// ---------------------------------------------------------------- drawing with lines
const TAU = Math.PI * 2;
/** One flower: lines in a flat space with the middle of the head at 0,0 (its stem hangs from there in its own). */
function flower(kind) {
  const L = [], add = (a, b, w, type, group) => L.push([...a, 0, ...b, 0, w, type, L.length * 0.618 % 1, group]);
  const poly = (pts, w, type, group, closed) => { for (let i = 1; i < pts.length; i++) add(pts[i - 1], pts[i], w, type, group); if (closed) add(pts.at(-1), pts[0], w, type, group); };
  poly([[0, 0, 0], [0.02, 0.16, 0], [0.012, 0.33, 0], [0, 0.50, 0]], 0.0115, 0, 0);
  for (const s of [1, -1]) { const y = s > 0 ? 0.10 : 0.19, leaf = [[0.01, y], [0.10 * s, y + 0.01], [0.21 * s, y + 0.07], [0.27 * s, y + 0.17], [0.16 * s, y + 0.15], [0.06 * s, y + 0.09]].map(([a, b]) => [a, b, 0]); poly(leaf, 0.0095, 0, 0, true); }
  const petals = (n, r0, r1, wide, tip, type, off, z, m, first) => { for (let k = 0; k < n; k++) { const th = ((k + off) / n) * TAU + Math.PI / 2, P = []; for (let j = 0; j <= m; j++) { const t = j / m, u = Math.sin(t * Math.PI), a = Math.cos(t * Math.PI) * wide * Math.pow(u, tip) * (0.5 + 0.5 * u), r = r0 + (r1 - r0) * Math.pow(u, 0.75); P.push([Math.cos(th + a) * r, Math.sin(th + a) * r, z]); } poly(P, 0.0125, type, 1 + ((k + first) % 5)); } };
  const heart = (n, r0, r1, type, off, z) => { for (let k = 0; k < n; k++) { const th = ((k + off) / n) * TAU + Math.PI / 2, at = (a, r) => [Math.cos(th + a) * r, Math.sin(th + a) * r, z]; poly([at(0, r0), at(-0.50, r1 * 0.62), at(-0.42, r1 * 0.92), at(-0.18, r1), at(0, r1 * 0.86), at(0.18, r1), at(0.42, r1 * 0.92), at(0.50, r1 * 0.62), at(0, r0)], 0.0125, type, 1 + (k % 5)); } };
  const ring = (r, n, type, z) => { const P = []; for (let j = 0; j < n; j++) P.push([Math.cos((j / n) * TAU) * r, Math.sin((j / n) * TAU) * r, z]); poly(P, 0.011, type, 5, true); }, dots = (r, n, z) => { for (let j = 0; j < n; j++) { const p = [Math.cos((j / n) * TAU) * r, Math.sin((j / n) * TAU) * r, z]; add(p, p, 0.020, 3, 5); } };
  if (kind === 0) { petals(5, 0.11, 0.37, 0.72, 0.55, 1, 0, 0, 12, 0); petals(5, 0.05, 0.23, 0.72, 0.55, 2, 0.5, 0.04, 7, 2); const P = []; for (let j = 0; j <= 13; j++) { const a = j * 0.72, r = 0.012 + j * 0.0062; P.push([Math.cos(a) * r, Math.sin(a) * r, 0.07]); } poly(P, 0.011, 3, 5); }
  if (kind === 1) { petals(6, 0.05, 0.42, 0.46, 1.5, 1, 0, 0, 11, 0); petals(6, 0.04, 0.27, 0.50, 1.4, 2, 0.5, 0.05, 7, 2); dots(0.045, 5, 0.09); }
  if (kind === 2) { petals(11, 0.09, 0.39, 0.23, 0.6, 1, 0, 0, 7, 0); ring(0.085, 10, 3, 0.03); dots(0.035, 3, 0.04); }
  if (kind === 3) { petals(5, 0.04, 0.42, 0.56, 1.25, 1, 0, 0, 12, 0); for (let k = 0; k < 5; k++) { const th = (k / 5) * TAU + Math.PI / 2; add([Math.cos(th) * 0.08, Math.sin(th) * 0.08, 0.02], [Math.cos(th) * 0.29, Math.sin(th) * 0.29, 0.02], 0.0095, 2, 1 + k); } petals(5, 0.05, 0.19, 0.55, 0.8, 2, 0.5, 0.06, 6, 2); dots(0.03, 4, 0.09); }
  if (kind === 4) { heart(5, 0.06, 0.39, 1, 0, 0); heart(5, 0.05, 0.21, 2, 0.5, 0.05); dots(0.03, 4, 0.09); }
  return L;
}
/** A reindeer of bent wire with fairy lights wound round it, facing along x. part: 0 body, 1 neck and head, 2–5 legs */
function reindeer() {
  const L = [], R = seeded(11), wire = (a, b, part, low = 0, w = 0.0060, type = 0) => L.push([...a, part, ...b, low, w, type, R(), (L.length * 5) % 6]);
  const poly = (P, part, closed) => { for (let i = 1; i < P.length; i++) wire(P[i - 1], P[i], part); if (closed) wire(P.at(-1), P[0], part); };
  const spine = [[-0.29, 0.47, 0.055, 0.065], [-0.22, 0.475, 0.115, 0.135], [-0.10, 0.455, 0.115, 0.135], [0.03, 0.455, 0.115, 0.135], [0.14, 0.475, 0.115, 0.150], [0.215, 0.50, 0.070, 0.095]], hoop = (k, a) => { const [x, y, rz, ry] = spine[k]; return [x, y + Math.sin(a) * ry, Math.cos(a) * rz]; };
  for (let k = 0; k < 6; k++) poly(Array.from({ length: 8 }, (_, j) => hoop(k, (j / 8) * TAU)), 0, true); for (let j = 0; j < 6; j++) poly(spine.map((_, k) => hoop(k, (j / 6) * TAU + 0.52)), 0);
  for (const [dx, dz] of [[-0.055, 0], [0.055, 0], [0, 0.045], [0, -0.045]]) poly([[0.17 + dx, 0.55 - dx * 0.6, dz], [0.255 + dx * 0.8, 0.665 - dx * 0.5, dz * 0.8], [0.325 + dx * 0.7, 0.775 - dx * 0.3, dz * 0.8]], 1);
  poly([[0.30, 0.80, 0], [0.335, 0.845, 0], [0.40, 0.835, 0], [0.475, 0.785, 0], [0.50, 0.755, 0], [0.475, 0.735, 0], [0.40, 0.745, 0], [0.33, 0.765, 0]], 1, true); poly([[0.335, 0.80, 0.045], [0.41, 0.79, 0.04], [0.48, 0.765, 0.02]], 1); poly([[0.335, 0.80, -0.045], [0.41, 0.79, -0.04], [0.48, 0.765, -0.02]], 1);
  for (const s of [1, -1]) {
    poly([[0.32, 0.835, 0.03 * s], [0.265, 0.855, 0.10 * s], [0.31, 0.825, 0.05 * s]], 1);
    const A = [[0.335, 0.85, 0.02 * s], [0.285, 0.93, 0.065 * s], [0.235, 1.01, 0.125 * s], [0.245, 1.10, 0.175 * s], [0.300, 1.18, 0.185 * s]]; poly(A, 1); poly([A[1], [0.345, 0.985, 0.075 * s]], 1); poly([A[2], [0.300, 1.075, 0.115 * s]], 1); poly([A[2], [0.165, 1.075, 0.15 * s]], 1); poly([A[3], [0.195, 1.185, 0.19 * s]], 1);
  }
  [[0.175, 0.40, 1, 0.005], [0.165, 0.40, -1, 0.005], [-0.215, 0.42, 1, -0.035], [-0.225, 0.42, -1, -0.035]].forEach(([x, y, s, kx], i) => { const z = 0.065 * s, k = [x + kx, y - 0.20, z], h = [x + kx * 0.2 + 0.012, 0.012, z]; for (const o of [-0.022, 0.022]) { wire([x + o * 1.7, y + 0.05, z], [k[0] + o * 0.7, k[1], z], 2 + i); wire([k[0] + o * 0.7, k[1], z], [h[0] + o * 0.55, h[1], z], 2 + i, 1); } wire([h[0] - 0.02, h[1], z], [h[0] + 0.028, h[1], z], 2 + i, 1); });
  poly([[-0.29, 0.53, 0], [-0.345, 0.555, 0], [-0.335, 0.49, 0]], 0); const lines = [...L];
  // the lights, dotted along the wire; and a red collar
  const total = lines.reduce((s, l) => s + Math.hypot(l[4] - l[0], l[5] - l[1], l[6] - l[2]), 0), gap = total / 118; let left = gap * 0.5; const B = [];
  for (const l of lines) { const n = Math.hypot(l[4] - l[0], l[5] - l[1], l[6] - l[2]); while (left < n) { const t = left / n, p = [0, 1, 2].map((k) => lerp(l[k], l[4 + k], t)); B.push([...p, l[3], ...p, l[7], 0.0125, 1, R(), (B.length * 7) % 6]); left += gap; } left -= n; }
  for (let j = 0; j < 8; j++) { const a = (j / 8) * TAU, p = [0.225 + Math.cos(a) * 0.055, 0.625 - Math.cos(a) * 0.03, Math.sin(a) * 0.055]; B.push([...p, 1, ...p, 0, 0.0135, 2, 0.1, j % 6]); }
  B.sort((a, b) => ((a[10] * 77) % 1) - ((b[10] * 77) % 1)); return [...lines, ...B];
}
const FLOWERS = [0, 1, 2, 3, 4].map(flower), DEER = reindeer(), WIDE = Math.max(DEER.length, ...FLOWERS.map((f) => f.length)), PIECES = 150;
export const KINDS = FLOWERS.length;

/** Everything in the wood that stands still: its limbs, its ropes of light, and the field. */
function plant() {
  const R = seeded(2412), limbs = [], ropes = [], field = [], HUES = [[0.10, 0.45, 1], [0.05, 0.95, 0.85], [0.10, 1, 0.30], [1, 0.22, 0.62], [1, 0.10, 0.12], [1, 0.72, 0.30], [0.62, 0.22, 1]];
  const rope = (a, b, w, s, c, mode, base, seed, ds) => ropes.push([...a, w, ...b, s, ...c, mode, ...base, seed, ds ?? Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])]);
  const line = (P, w, c, mode, base, seed = R(), closed) => { let s = 0; const Q = closed ? [...P, P[0]] : P; for (let i = 1; i < Q.length; i++) { const d = Math.hypot(...Q[i].map((v, k) => v - Q[i - 1][k])); rope(Q[i - 1], Q[i], w, s, c, mode, base, seed, d); s += d; } };
  const dot = (p, w, c, base, mode = 3) => rope(p, p, w, 0, c, mode, base, R(), 0);
  /** Grow a tree; `lit`: how it's strung (0 not at all, 1 in any colours, 2 as the scoreboard). */
  function tree(x, z, H, spread, forks, lit, girth = 1) {
    const base = [x, z], y0 = groundY(x, z) - 0.1, nodes = [], tips = []; let twigs = 0;
    const grow = (p, d, len, r, depth, parent) => {
      const n = depth === 0 ? 4 : 3, me = []; let at = p, dir = d, from = parent, rad = r;
      for (let i = 0; i < n; i++) { dir = norm([dir[0] + (R() - 0.5) * 0.34, dir[1] + (R() - 0.35) * 0.20, dir[2] + (R() - 0.5) * 0.34]); const to = at.map((v, k) => v + dir[k] * (len / n)), r2 = rad * (depth ? 0.86 : 0.90), id = nodes.length; nodes.push({ a: at, b: to, ra: rad, rb: r2, parent: from }); me.push(id); at = to; from = id; rad = r2; }
      if (depth >= forks) { tips.push(from); if (R() < 0.9) twig(at, dir, len * 0.5); return; }
      const k = depth === 0 ? 4 + (R() < 0.5 ? 1 : 0) : 2 + (R() < 0.35 ? 1 : 0), spin = R() * TAU; for (let j = 0; j < k; j++) { const a = spin + (j / k) * TAU + (R() - 0.5) * 0.6, lean = (depth === 0 ? 0.55 : 0.42) * spread * (0.75 + 0.5 * R()), side = norm(cross(dir, Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), up = cross(side, dir), o = dir.map((v, q) => v + (side[q] * Math.cos(a) + up[q] * Math.sin(a)) * lean * 1.5); o[1] += 0.12; const start = depth === 0 && j % 2 ? nodes[me[2]] : null; grow(start ? start.b : at, norm(o), len * (0.72 + 0.2 * R()) * (lit === 2 && !depth ? 1.5 : 1), rad * (k > 2 ? 0.52 : 0.60), depth + 1, start ? me[2] : from); }
    };
    const twig = (p, d, len) => { for (let j = 0; j < 3; j++) { let at = p, dir = norm([d[0] + (R() - 0.5) * 1.3, d[1] + (R() - 0.4) * 0.8, d[2] + (R() - 0.5) * 1.3]); for (let i = 0; i < 2; i++) { const to = at.map((v, k) => v + dir[k] * len * 0.42); rope(at, to, 0.010, 0, [0, 0, 0], 5, base, R()); at = to; dir = norm([dir[0] + (R() - 0.5) * 0.9, dir[1] + (R() - 0.3) * 0.5, dir[2] + (R() - 0.5) * 0.9]); twigs++; } } };
    grow([x, y0, z], norm([(R() - 0.5) * 0.12, 1, (R() - 0.5) * 0.12]), H * (lit === 2 ? 0.21 : 0.30), H * 0.030 * girth, 0, -1);
    for (const n of nodes) limbs.push([...n.a, n.ra, ...n.b, n.rb, ...base, R(), lit ? 0.9 : 0]);
    if (lit) tips.forEach((t, k) => { const path = [], far = lit === 2 && k % 4 ? 7 : 99; for (let n = t; n >= 0 && path.length < far; n = nodes[n].parent) path.unshift(n); // (most start part-way up, or the trunk would be one white blaze)
      const a = (k / tips.length) * TAU * 3.0 + R(), seed = lit === 2 ? (k + 0.5) / tips.length : R(), c = lit === 2 ? [1, 1, 1] : HUES[(k * 3 + ((x * 7) | 0) + 700) % 7], P = [];
      const off = (n, end) => { const d = norm(n.b.map((v, q) => v - n.a[q])), s = norm(cross(d, [0.3, 0.1, 1])), u = cross(s, d), r = (end ? n.rb : n.ra) + 0.022, w = a + (end ? n.b[1] : n.a[1]) * 0.35; return (end ? n.b : n.a).map((v, q) => v + (s[q] * Math.cos(w) + u[q] * Math.sin(w)) * r); }; P.push(off(nodes[path[0]], false)); for (const i of path) P.push(off(nodes[i], true)); line(P, lit === 2 ? 0.026 : 0.022, c.map((v) => v * (lit === 2 ? 1.05 : 0.95)), lit, base, seed); });
  }
  tree(-2.4, -9.6, 10, 1.25, 4, 2, 1.35);
  for (const [x, z, h] of [[7.6, -9.4, 7.2], [-10.6, -4.2, 6.6], [11.2, -1.2, 6.4], [-9.8, 6.4, 6.2], [9.2, 7.6, 6.6], [1.2, 12.5, 6.8]]) tree(x, z, h, 1.05, 2, 1);
  for (let k = 0; k < 24; k++) { const a = (k / 24) * TAU + (R() - 0.5) * 0.16, r = 11.5 + R() * 8, x = Math.cos(a) * r, z = Math.sin(a) * r; if (Math.hypot(x + 2.4, z + 9.6) < 3.4) continue; tree(x, z, 5.5 + R() * 4.5, 0.75 + R() * 0.4, 2, 0, 0.9); }
  // ---- things drawn in light along the bank. `at` stands a flat drawing up, facing the board
  const stand = (x, z, h, s) => { const y = groundY(x, z), l = Math.hypot(x, z), rx = -z / l, rz = x / l; return { base: [x, z], p: (u, v, d = 0) => [x - rx * u * s - (x / l) * d, y + h + v * s, z - rz * u * s - (z / l) * d], foot: [x, y, z] }; };
  const pole = (g, h) => limbs.push([...g.foot, 0.03, g.foot[0], g.foot[1] + h, g.foot[2], 0.03, ...g.base, 0.5, 0.3]);
  function snowflake(x, z, h, s) { const g = stand(x, z, h, s), W_ = [0.92, 0.97, 1.15], b = g.base; pole(g, h - s); for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU + Math.PI / 6, at = (r, o = 0) => g.p(Math.cos(a) * r - Math.sin(a) * o, Math.sin(a) * r + Math.cos(a) * o), n = ((k + 1) / 6) * TAU + Math.PI / 6; line([at(0.12), at(1)], 0.030, W_, 0, b); for (const o of [1, -1]) { line([at(0.55), at(0.78, 0.25 * o)], 0.026, W_, 0, b); line([at(0.75), at(0.92, 0.18 * o)], 0.024, W_, 0, b); } line([at(0.42), g.p(Math.cos((a + n) / 2) * 0.62, Math.sin((a + n) / 2) * 0.62), g.p(Math.cos(n) * 0.42, Math.sin(n) * 0.42)], 0.026, W_, 0, b); for (let j = 1; j <= 5; j++) dot(at(j / 5), 0.045, [0.9, 0.95, 1.1], b); } dot(g.p(0, 0), 1.5 * s * 0.30, [0.05, 0.06, 0.10], b, 6); }
  function bigFlower(x, z, h, s, kind, c1, c2) { const g = stand(x, z, h, s), C = [[0.05, 0.9, 0.2], c1, c2, [1, 0.7, 0.2]]; for (const l of FLOWERS[kind]) { const st = l[9] === 0, a = g.p(l[0], l[1] - (st ? 0.5 : 0), l[2]), q = g.p(l[4], l[5] - (st ? 0.5 : 0), l[6]); rope(a, q, l[8] * s * 1.15, 0, C[l[9]], 0, g.base, kind * 0.2 + 0.1); } }
  function mistletoe(x, z, h, s) { const g = stand(x, z, h, s), gr = [0.10, 1, 0.24], wh = [1, 0.98, 0.9]; pole(g, h + s); const leaf = (u, v, a, l) => line(Array.from({ length: 9 }, (_, j) => { const t = (j / 8) * TAU, r = l * 0.5, e = Math.cos(t) * r + r, o = Math.sin(t) * l * 0.17; return g.p(u + Math.cos(a) * e - Math.sin(a) * o, v + Math.sin(a) * e + Math.cos(a) * o); }), 0.026, gr, 0, g.base); line([g.p(0, 1.05), g.p(0.02, 0.5), g.p(0, 0.05)], 0.024, gr, 0, g.base); for (const [u, v, a, l] of [[0, 0.75, 0.15, 0.7], [0, 0.75, 2.95, 0.7], [0, 0.45, -0.45, 0.75], [0, 0.45, 3.6, 0.75], [0, 0.1, -1.0, 0.7], [0, 0.1, 4.2, 0.7]]) leaf(u, v, a, l); for (const [u, v] of [[0.13, 0.30], [-0.12, 0.25], [0.02, 0.05]]) line(Array.from({ length: 10 }, (_, j) => g.p(u + Math.cos((j / 10) * TAU) * 0.10, v + Math.sin((j / 10) * TAU) * 0.10)), 0.026, wh, 0, g.base, 0.3, true); }
  function present(x, z, s) { // a box of light with a curtain of ribbons blowing in it
    const g = stand(x, z, 0.1, s), w = [1, 0.86, 0.62], b = g.base, e = 0.75; for (const d of [-0.45, 0.45]) line([g.p(-e, 0, d), g.p(-e, 1.5, d), g.p(e, 1.5, d), g.p(e, 0, d)], 0.034, w, 0, b); for (const [u, v] of [[-e, 0], [e, 0], [-e, 1.5], [e, 1.5]]) line([g.p(u, v, -0.45), g.p(u, v, 0.45)], 0.034, w, 0, b);
    for (const o of [1, -1]) line([[0, 1.5], [0.18, 1.80], [0.46, 1.88], [0.50, 1.66], [0, 1.5]].map(([u, v]) => g.p(u * o, v)), 0.034, [1, 0.72, 0.12], 0, b); for (let k = 0; k < 13; k++) { const u = lerp(-e * 0.9, e * 0.9, k / 12), P = []; for (let j = 0; j <= 9; j++) P.push(g.p(u + 0.03 * Math.sin(j * 0.9 + k), 1.46 - (j / 9) * 1.4, 0.10 * Math.sin(j * 0.7 + k * 1.3))); line(P, 0.030, [0.85, 0.85, 0.85], 4, b, k * 0.11); } }
  function statue(x, z, s, yaw) { const y = groundY(x, z), c = Math.cos(yaw), n = Math.sin(yaw), at = (a) => [x + (a[0] * c - a[2] * n) * s, y + a[1] * s, z + (a[0] * n + a[2] * c) * s]; for (const l of DEER) { if (l[9] === 0) rope(at(l), at(l.slice(4)), 0.012, 0, [0.36, 0.23, 0.10], 0, [x, z], l[10]); else rope(at(l), at(l), 0.0125 * s, 0, l[9] === 2 ? [1, 0.1, 0.06] : [1, 0.74, 0.42], 3, [x, z], l[10]); } }
  function spiral(x, z, h, s, c) { const g = stand(x, z, h, s), P = []; for (let j = 0; j <= 30; j++) { const a = j * 0.52, r = 0.08 + j * 0.031; P.push(g.p(Math.cos(a) * r, Math.sin(a) * r)); } line(P, 0.026, c, 1, g.base); pole(g, h); }
  snowflake(1.9, -8.5, 2.1, 1.05); snowflake(8.7, -4.6, 2.2, 0.95); snowflake(-8.6, 2.6, 2.1, 0.9); bigFlower(-7.3, -5.3, 1.5, 2.9, 0, [1.05, 0.95, 0.85], [1, 0.45, 0.55]); bigFlower(-6.0, -6.9, 1.7, 3.3, 1, [1, 0.08, 0.08], [1, 0.28, 0.10]); bigFlower(8.4, 3.4, 1.5, 2.8, 4, [1, 0.25, 0.65], [0.7, 0.3, 1]); mistletoe(4.6, -8.2, 1.75, 1.15); present(-8.3, -1.6, 1.45); statue(7.5, -1.9, 1.75, 2.7); statue(8.3, -0.2, 1.95, 3.5); statue(-7.6, 5.0, 1.8, 0.5);
  spiral(5.6, -12, 3.6, 0.8, [0.10, 1, 0.55]); spiral(-8.6, -10, 3.3, 0.8, [0.6, 0.2, 1]); spiral(10.8, -5.2, 3.2, 0.75, [1, 0.12, 0.2]); spiral(-11.4, 2.6, 3.2, 0.8, [0.1, 0.5, 1]); spiral(11, 5, 3, 0.8, [0.1, 0.9, 1]);
  for (const [x, z, s] of [[-1.4, -7.6, 0.34], [6.4, -6.4, 0.30], [-7.2, 1.2, 0.30], [7.0, 5.4, 0.30]]) { const y = groundY(x, z) + s; dot([x, y, z], s * 0.62, [0.95, 0.93, 1.0], [x, z], 0); dot([x, y, z], s * 1.5, [0.10, 0.10, 0.13], [x, z], 6); }
  // ---- the lights along the trunks' feet, and beams from the floods
  for (const [x, z, c] of FLOODS) { const y = groundY(x, z); dot([x, y + 0.12, z], 0.10, c.map((v) => v * 1.6 + 0.2), [x, z], 0); dot([x, y + 1.6, z], 1.15, c.map((v) => v * 0.13), [x, z], 6); }
  // ---- the field: rows of stakes that follow the shore, thinning into the wood
  for (let r = 0; r < 26; r++) { const rad = 0.95 + r * 0.40 + r * r * 0.012, n = Math.round((6.4 + rad) * TAU / (0.36 + r * 0.022)); for (let k = 0; k < n; k++) { const a = (k / n) * TAU + r * 0.37 + (R() - 0.5) * 0.02, d = shoreAt(a) + rad + (R() - 0.5) * 0.16, x = Math.cos(a) * d, z = Math.sin(a) * d; field.push([x, groundY(x, z) + 0.13 + R() * 0.12, z, R()]); } }
  field.sort((a, b) => ((a[3] * 97) % 1) - ((b[3] * 97) % 1)); return { limbs, ropes, field };
}
function bankMesh() { const P = [], n = 96, R = [0, 0.4, 0.8, 1.2, 1.7, 2.4, 3.4, 5, 7.5, 11, 16, 24, 38], at = (k, j) => { const a = (k / n) * TAU, r = shoreAt(a) - 0.5 + R[j], x = Math.cos(a) * r, z = Math.sin(a) * r; return [x, groundY(x, z), z]; }; for (let j = 0; j + 1 < R.length; j++) for (let k = 0; k < n; k++) { const [a, b, c, d] = [at(k, j), at(k + 1, j), at(k + 1, j + 1), at(k, j + 1)]; P.push(...a, ...b, ...c, ...a, ...c, ...d); } return { attribs: [[new Float32Array(P), 3]] }; }
function tubeMesh() { const P = [], n = 7, at = (k, y) => [Math.cos((k / n) * TAU), y, Math.sin((k / n) * TAU)]; for (let k = 0; k < n; k++) { const a = at(k, 0), b = at(k + 1, 0), c = at(k + 1, 1), d = at(k, 1); P.push(...a, ...c, ...b, ...a, ...d, ...c); } return { attribs: [[new Float32Array(P), 3]] }; }

export function createGlim(gl) {
  const QUAD = { attribs: [[new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), 2]] }, { limbs, ropes, field } = plant();
  const fill = (mesh, rows, vec4s) => { const b = instanced(gl, mesh, vec4s, rows.length, gl.STATIC_DRAW); rows.forEach((r, i) => b.data.set(r, i * vec4s * 4)); b.upload(rows.length); return b; };
  const bank = fill(bankMesh(), [[0, 0, 0, 0]], 1), wood = fill(tubeMesh(), limbs, 3), strung = fill(QUAD, ropes, 4), stakes = fill(QUAD, field, 1), card = instanced(gl, QUAD, 1, 1, gl.STATIC_DRAW);
  const T = new Float32Array(WIDE * 18 * 4); [...FLOWERS, DEER].forEach((f, r) => f.forEach((l, k) => { for (let q = 0; q < 3; q++) T.set(l.slice(q * 4, q * 4 + 4), ((r * 3 + q) * WIDE + k) * 4); }));
  const tpl = texture(gl, WIDE, 18, gl.RGBA32F, gl.RGBA, gl.FLOAT, { filter: gl.NEAREST, data: T }), d = new Float32Array(PIECES * 6 * 4), pcs = texture(gl, PIECES, 6, gl.RGBA32F, gl.RGBA, gl.FLOAT, { filter: gl.NEAREST });
  const N = { blooms: 0, deer: 0 }, LONGEST = Math.max(...FLOWERS.map((f) => f.length)); let tier = 3;
  return {
    N, PIECES, set tier(t) { tier = t; }, counts: { limbs: limbs.length, ropes: ropes.length, field: field.length },
    put(n, row, a, b, c, e) { const i = (row * PIECES + n) * 4; d[i] = a; d[i + 1] = b; d[i + 2] = c; d[i + 3] = e; },
    upload() { gl.bindTexture(gl.TEXTURE_2D, pcs); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, PIECES, 6, gl.RGBA, gl.FLOAT, d); },
    solids(P, common, v) { gl.disable(gl.CULL_FACE); common(P.limb, v); wood.draw(limbs.length); common(P.land, v); bank.draw(1); },
    /** Everything that shines. */
    lights(P, common, v) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, v.solo ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE); gl.depthMask(false); gl.disable(gl.CULL_FACE);
      if (!v.solo) { common(P.rope, v); strung.draw(ropes.length); common(P.field, v); stakes.draw(Math.round(field.length * [0.34, 0.5, 0.72, 1, 1][tier] * (v.clip ? 0.6 : 1))); }
      const p = P.piece; common(p, v); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, tpl); gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, pcs); gl.uniform1i(p.u.uTpl, 5); gl.uniform1i(p.u.uPcs, 6);
      const go = (deer, from, n, k) => { if (!n) return; gl.uniform1f(p.u.uDeer, deer); gl.uniform1i(p.u.uFrom, from); gl.uniform1i(p.u.uN, k); card.draw(n * k); }; go(0, 0, N.blooms, LONGEST); go(1, N.blooms, N.deer, v.solo ? DEER.length : Math.round(DEER.length * [0.72, 0.82, 0.92, 1, 1][tier])); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, null);
      gl.depthMask(true); gl.disable(gl.BLEND);
    },
  };
}
