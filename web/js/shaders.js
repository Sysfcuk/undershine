// The shaders. They draw the lake, unless NEON (synthwave), PAPER (inkfold), COSMOS (ringfall) or WILD
// (everwild) or GLIM (glimmerwood) is defined; ringfall.js, everwild.js and glimmer.js replace some of
// them altogether.
// Units: one board cell is 1 across; y = 0 is the top of the board.

export const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp samplerCube;
`;
export const WATER_Y = -0.62;

// Shared by every surface: the light in the cave.
export const COMMON = `
uniform mat4 uVP; uniform vec3 uCam; uniform float uTime; uniform float uClip;
uniform samplerCube uEnv; uniform sampler2D uLight; uniform sampler2D uNoise;
uniform vec3 uFlash; uniform vec3 uFlashAt; uniform float uDim; uniform vec3 uEye; uniform float uNight; uniform float uBeat, uScroll, uHole, uFeed;
#ifdef WILD
uniform vec3 uSun, uSunC, uAmb, uZen, uHor, uHaze; uniform float uSeason, uBend, uLone, uMist; uniform vec2 uMid, uShift; uniform sampler2D uCells;
#define SUN uSun
#define AT(p) bend((p) + vec3(uShift.x, 0., uShift.y))
#else
const vec3 SUN = vec3(-0.4862, 0.6564, -0.5767);     // low through the cave mouth: everything is lit from behind
#define AT(p) (p)
#endif
#ifdef WILD
#define SUNC uSunC
#elif defined(NEON)
const vec3 DAY = vec3(3.0, 1.55, 2.5);
#define SUNC (DAY * mix(vec3(1.), vec3(.30,.42,.85), uNight))
#elif defined(PAPER)
const vec3 DAY = vec3(1.12, 1.00, .82);
#define SUNC (DAY * mix(vec3(1.), vec3(.17,.23,.46), uNight))
#define AMB (vec3(.36,.41,.48) * mix(vec3(1.), vec3(.16,.21,.44), uNight))
#elif defined(GLIM)
#define SUNC vec3(.20,.25,.46)
#elif defined(COSMOS)
const vec3 DAY = vec3(1.25, 1.42, 1.85);
#define SUNC (DAY * mix(1., .30, uNight))
#else
const vec3 DAY = vec3(3.5, 2.55, 1.65);
#define SUNC (DAY * mix(vec3(1.), vec3(.16,.27,.52), uNight))
#endif
const float WATER = ${WATER_Y.toFixed(3)};
float sat(float x){ return clamp(x, 0., 1.); }
vec3 env(vec3 d, float lod){ return textureLod(uEnv, d, lod).rgb; }
// light from the pieces themselves, gathered top-down over the board (rgb), and their shadow (a)
vec4 boardLight(vec2 xz){ return texture(uLight, xz / 15. + .5); }
#ifdef PAPER
vec3 fibre(vec3 c, vec2 p){ return c * (.90 + .20 * texture(uNoise, p * .55).a) * (.95 + .10 * texture(uNoise, p * .13).r); } // the tooth of the paper
#endif
#ifdef COSMOS
// points of light, worked out from the direction itself: bent light smears them into arcs, as it should
vec3 stars(vec3 d){
  vec3 a = abs(d); vec2 p = a.x > a.y && a.x > a.z ? d.yz / a.x + 3. : a.y > a.z ? d.xz / a.y + 9. : d.xy / a.z + 17.; vec3 c = vec3(0.);
  for (int i = 0; i < 2; i++) { float n = i == 0 ? 17. : 52.; vec2 g = p * n, k = floor(g), f = g - k - .5; vec4 h = fract(sin(vec4(dot(k, vec2(127.1,311.7)), dot(k, vec2(269.5,183.3)), dot(k, vec2(419.2,371.9)), dot(k, vec2(71.7,211.3)))) * 43758.5453);
    float s = length(f - (h.xy - .5) * .7) / n * 560., m = pow(h.z, i == 0 ? 5. : 7.) * (i == 0 ? 3.2 : 1.5); c += mix(vec3(1.,.62,.38), vec3(.62,.78,1.), h.w) * m * exp(-s * s * 1.6) * (.8 + .2 * sin(uTime * (1. + 3. * h.x) + h.y * 40.)); }
  return c;
}
// the glow of the disc, felt by everything round it
vec3 holeLight(vec3 p, vec3 n){ vec3 v = vec3(0., .34 + uHole * .5, 0.) - p; float d2 = dot(v, v); return vec3(1.0,.52,.22) * (3.4 + 7. * uFeed) * (.94 + .12 * uBeat) * sat(dot(n, v) / sqrt(d2) * .86 + .14) / (.7 + d2 * .42); }
#endif
#ifdef WILD
// the flat board, wrapped round a ball centred on where you're looking (everwild.js)
vec3 bend(vec3 p){ vec2 v = p.xz - uMid; float d = max(length(v), 1e-5), a = min(d * uBend, 2.6), h = 1. / uBend + p.y; v *= sin(a) * h / d; return vec3(v.x, cos(a) * h - 1. / uBend, v.y); }
vec3 bendN(vec3 n, vec2 p){ vec2 u = p - uMid; float d = max(length(u), 1e-5), a = min(d * uBend, 2.6), k; u /= d; k = dot(n.xz, u); vec2 q = n.xz + u * (k * (cos(a) - 1.) + n.y * sin(a)); return vec3(q.x, n.y * cos(a) - k * sin(a), q.y); }
ivec2 axial(vec2 p){ float r = p.y / .8660254; vec3 c = vec3(p.x - r * .5, r, 0.); c.z = -c.x - c.y; vec3 k = floor(c + .5), d = abs(k - c); if (d.x > d.y && d.x > d.z) k.x = -k.y - k.z; else if (d.y > d.z) k.y = -k.x - k.z; return ivec2(k.xy); }
int key(ivec2 a){ return ((a.x + 48 * a.y) % 61 + 61) % 61; } // every copy of a cell has the same key
bool inside(ivec2 a){ return uLone < .5 || max(max(abs(a.x), abs(a.y)), abs(a.x + a.y)) <= 4; }
vec2 middle(ivec2 a){ return vec2(float(a.x) + float(a.y) * .5, float(a.y) * .8660254); }
vec2 home(vec2 p){ if (uLone > .5) return p; ivec2 a = axial(p); return p - middle(a) + texelFetch(uCells, ivec2(key(a), 0), 0).xy; } // the same place on the one true board
float away(vec2 p){ vec2 v = p - uMid; return max(abs(dot(v, vec2(7., -3.4641))), max(abs(dot(v, vec2(6.5, 4.3301))), abs(dot(v, vec2(-.5, 7.7942))))) / 61.; } // past .5 you're looking at a copy
vec4 hash4(vec2 p){ return fract(sin(vec4(dot(p, vec2(127.1,311.7)), dot(p, vec2(269.5,183.3)), dot(p, vec2(419.2,371.9)), dot(p, vec2(71.7,211.3)))) * 43758.5453); }
vec2 wind(vec2 p){ float g = sin(dot(p, vec2(.62, .35)) - uTime * 1.25) + .6 * sin(dot(p, vec2(-.4, 1.1)) - uTime * 2.1 + 1.3); return vec2(.9, .45) * (.16 + .20 * g); }
vec3 air(vec3 c, vec3 p, vec2 pp){ vec3 G = normalize(p + vec3(0., 1. / uBend, 0.)), V = normalize(uCam - p); float rim = pow(1. - sat(dot(G, V)), 2.8), m = uLone > .5 ? 0. : smoothstep(.485, .60, away(pp)); c = mix(c, vec3(dot(c, vec3(.3,.59,.11))) * .5 + uHaze * .42, m * uMist); return mix(c, uHaze, sat(rim * .80)); }
#endif
vec3 sky(vec3 d){
#ifdef GLIM
  { float y = abs(d.y); vec3 g = mix(vec3(.024,.019,.062), vec3(.007,.010,.032), smoothstep(0., .22, y)); return mix(g, vec3(.002,.003,.012), smoothstep(.15, .75, y)); }
#endif
#ifdef WILD
  float sy = d.y; vec3 w = mix(uHor, uZen, sy > 0. ? smoothstep(0., .62, sy) : smoothstep(0., -.85, sy) * .86); float sd = max(dot(d, uSun), 0.); return w + uSunC * (pow(sd, 700.) * 9. + pow(sd, 24.) * .16 + pow(sd, 5.) * .05);
#endif
#ifdef COSMOS
  return env(d, 0.) + stars(d);
#endif
#ifdef PAPER
  { float y = abs(d.y); vec3 g = mix(vec3(.93,.70,.46), vec3(.80,.74,.60), smoothstep(0., .10, y)); g = mix(g, vec3(.38,.60,.66), smoothstep(.06, .42, y)); g = mix(g, vec3(.17,.38,.52), smoothstep(.36, .9, y));
  return g * mix(vec3(1.), vec3(.085,.12,.30), uNight); }
#endif
#ifdef NEON
  float y = abs(d.y), a = max(dot(normalize(d.xz + 1e-5), vec2(-.3872, -.9220)), 0.);
  vec3 h = mix(vec3(.13,.018,.24), vec3(.30,.030,.21), pow(a, 3.));
  vec3 g = mix(h, vec3(.085,.014,.19), smoothstep(0., .26, y)); g = mix(g, vec3(.010,.006,.042), smoothstep(.18, .60, y));
  g += vec3(1.3,.40,.12) * pow(a, 14.) * exp(-y * 17.) * .32;
  return mix(g, g * vec3(.34,.42,.80), uNight);
#endif
  float m = max(dot(d, normalize(vec3(-.42, .10, -1.))), 0.);
  vec3 c = mix(vec3(.004,.013,.021), vec3(.020,.062,.080), smoothstep(-.5, .7, d.y));
  c += vec3(.55,.20,.30) * pow(m, 2.5) * .12 + vec3(1.05,.42,.24) * pow(m, 11.) * .38 + vec3(1.6,.9,.5) * pow(m, 70.) * .35;
  c = mix(c, c * vec3(.10,.16,.34) + vec3(.004,.006,.016), uNight);
  return c;
}
vec3 fog(vec3 c, vec3 p){
#ifdef COSMOS
  return c * smoothstep(uHole * 1.05, uHole * 3., length(p)); // nothing to blur the distance here; but light climbing out of the hole goes dim
#endif
  vec3 v = p - uCam; float L = length(v); v /= L;
  float r = length(p.xz);
#ifdef NEON
  float f = 1. - exp(-pow(max(r - 8., 0.) * .040, 1.5));
#elif defined(PAPER)
  float f = 1. - exp(-pow(max(r - 12., 0.) * .030, 1.6));
#else
  float f = 1. - exp(-pow(max(r - 7., 0.) * .075, 1.5));
#endif
  f = max(f, (1. - exp(-max(p.y + 1., 0.) * .0)) );
  return mix(c, sky(v) * uDim, sat(f));
}
// scenery standing between the camera and the board sinks out of the way as you turn it
float sink(vec2 p, float t){
  vec2 c = uEye.xz; float D = length(c) + .001; vec2 dir = c / D; float along = dot(p, dir), side = abs(dot(p, vec2(-dir.y, dir.x)));
  float line = (along - 6.) / max(D - 6., 1.) * uEye.y * .75 - .9;
  return mix(t, min(t, line), smoothstep(8.5, 11., along) * smoothstep(along * .55 + 9., along * .5 + 6., side));
}
vec3 flash(vec3 p, vec3 n){ vec3 v = uFlashAt - p; float d2 = dot(v, v); return uFlash * (.35 + .65 * sat(dot(n, v) / sqrt(d2 + .001))) / (1. + d2 * (1.1 + d2 * .5)); }
`;

// ---------------------------------------------------------------- the environment, baked to a cube map
export const QUAD_VS = `${HEAD}
out vec2 uv; void main(){ vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1.; uv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;
export const ENV_FS = `${HEAD}
in vec2 uv; uniform int uFace; out vec4 o;
float h1(float n){ return fract(sin(n * 91.345) * 47453.5453); }
void main(){
  vec2 p = uv * 2. - 1.; vec3 d;
  if (uFace == 0) d = vec3(1., -p.y, -p.x); else if (uFace == 1) d = vec3(-1., -p.y, p.x);
  else if (uFace == 2) d = vec3(p.x, 1., p.y); else if (uFace == 3) d = vec3(p.x, -1., -p.y);
  else if (uFace == 4) d = vec3(p.x, -p.y, 1.); else d = vec3(-p.x, -p.y, -1.);
  d = normalize(d);
#ifdef PAPER
  { vec3 e = mix(vec3(.50,.40,.28), vec3(.62,.70,.78), smoothstep(-.25, .5, d.y)); // the page below, the room above
  vec3 wm = normalize(vec3(-.42, .62, -1.)), wx = normalize(cross(vec3(0,1,0), wm)); vec2 q = vec2(dot(d, wx), dot(d, cross(wm, wx))); vec2 aq = abs(q);
  float pane = smoothstep(.40, .37, aq.x) * smoothstep(.40, .37, aq.y) * step(0., dot(d, wm)) * smoothstep(.012, .030, aq.x) * smoothstep(.012, .030, abs(aq.y - .13)); e += vec3(5.2,5.0,4.6) * pane;
  vec3 bm = normalize(vec3(.55, .85, .75)), bx = normalize(cross(vec3(0,1,0), bm)); vec2 b2 = abs(vec2(dot(d, bx), dot(d, cross(bm, bx)))); e += vec3(1.9,1.8,1.6) * smoothstep(.26, .22, b2.x) * smoothstep(.17, .13, b2.y) * step(0., dot(d, bm)) * smoothstep(.01,.025,b2.x);
  o = vec4(e, 1.); return; }
#endif
#ifdef NEON
  // a dark studio of light tubes: pink low down, cyan overhead, and the striped sun
  vec3 e = mix(vec3(.02,.008,.05), vec3(.07,.03,.20), smoothstep(-.5, .8, d.y)); float za = atan(d.x, -d.z), toward = pow(max(dot(normalize(d.xz + 1e-5), vec2(-.3872,-.9220)), 0.), 2.);
  e += vec3(1.5,.16,.75) * exp(-abs(d.y - .04) * 9.) * (.35 + 1.5 * toward);
  e += vec3(.10,1.5,2.4) * smoothstep(.065, .0, abs(d.y - .62)) * 1.5 + vec3(2.4,.22,1.5) * smoothstep(.055, .0, abs(d.y - .36)) * 1.1;
  float tw = floor(za * 7.), th = .05 + .26 * h1(tw); e = mix(e, vec3(.012,.006,.03), step(d.y, th) * step(-.05, d.y) * (1. - toward)); e += vec3(.9,.25,1.4) * smoothstep(.02, .0, abs(d.y - th)) * (1. - toward) * .8;
  vec3 sm = normalize(vec3(-.42, .24, -1.)); vec2 sq = vec2(dot(d, normalize(cross(vec3(0,1,0), sm))), d.y - .24) / .34; float sr = length(sq);
  e = mix(e, mix(vec3(6.,.7,2.6), vec3(6.5,3.6,.9), smoothstep(-.7, .8, sq.y)) * mix(1., smoothstep(.25,.40, abs(fract(sq.y * 4.) - .5) * 2.), step(sq.y, .1)), smoothstep(1.02, .96, sr) * step(0., dot(d, sm)));
  e += vec3(3.2,3.8,6.5) * smoothstep(.34, .24, acos(clamp(dot(d, normalize(vec3(.22, 1., .10))), -1., 1.)));
  e += vec3(.15,.42,.75) * pow(max(dot(d, normalize(vec3(.6, .35, .8))), 0.), 4.);
  o = vec4(e, 1.); return;
#endif
  vec3 c = mix(vec3(.012,.03,.04), vec3(.10,.22,.26), smoothstep(-.6, .9, d.y));
  // walls of columns: vertical stripes with broken tops (gives the crystals something to bend)
  float az = atan(d.x, -d.z), s = az * 9., k = floor(s), f = fract(s);
  float top = .12 + .55 * h1(k) * (.6 + .4 * sin(az * 1.3 + 1.));
  float wall = smoothstep(top + .02, top - .02, d.y) * smoothstep(-.12, -.05, d.y);
  float edge = smoothstep(0., .18, f) * smoothstep(1., .82, f);
  c = mix(c, mix(vec3(.01,.022,.03), vec3(.05,.10,.12), edge * h1(k + 7.)), wall * .9);
  // the cave mouth: a tall, ragged arch of evening light
  vec3 m = normalize(vec3(-.42, .24, -1.)); vec2 q = vec2(dot(d, normalize(cross(vec3(0,1,0), m))), d.y - .22) / vec2(.36, .40);
  float a = length(q) + .10 * sin(q.x * 9. + 1.) * step(0., q.y); float mouth = smoothstep(1.02, .80, a) * step(0., dot(d, m));
  c = mix(c, mix(vec3(6.2,3.1,1.35), vec3(3.4,2.9,2.8), smoothstep(-.6, .9, q.y)), mouth);
  c += vec3(1.2,.62,.30) * pow(max(dot(d, m), 0.), 5.) * .55;
  // a chimney of cool daylight overhead
  float z = acos(clamp(dot(d, normalize(vec3(.22, 1., .10))), -1., 1.));
  c += vec3(5.0,6.4,7.0) * smoothstep(.36, .26, z) + vec3(.35,.55,.62) * exp(-z * 2.6);
  // a faint violet bounce from behind the viewer, so facets facing us aren't dead
  c += vec3(.34,.20,.50) * pow(max(dot(d, normalize(vec3(.6, .35, .8))), 0.), 4.) * .9;
  o = vec4(c, 1.);
}`;

// Tiling noise: r = height, gb = its slope, a = finer grain
export const NOISE_FS = `${HEAD}
in vec2 uv; out vec4 o;
float h(vec2 p, float n){ p = mod(p, n); return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float v(vec2 p, float n){ p *= n; vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.); return mix(mix(h(i,n), h(i+vec2(1,0),n), f.x), mix(h(i+vec2(0,1),n), h(i+1.,n), f.x), f.y); }
float fbm(vec2 p){ float s=0., a=.5, n=8.; for(int i=0;i<5;i++){ s+=a*v(p,n); a*=.5; n*=2.; } return s; }
void main(){ float e = 1./256.; float c = fbm(uv); o = vec4(c, .5 + (fbm(uv+vec2(e,0)) - c) * 6., .5 + (fbm(uv+vec2(0,e)) - c) * 6., v(uv, 128.) * .5 + v(uv + .37, 64.) * .5); }`;

// ---------------------------------------------------------------- light from the pieces (top-down splats)
export const SPLAT_VS = `${HEAD}
layout(location=0) in vec2 aQ; layout(location=4) in vec4 iA; layout(location=5) in vec4 iB; layout(location=6) in vec4 iC;
out vec2 q; flat out vec4 col; flat out float kind;
void main(){ // iA: x z radius stretch · iB: colour, shadow · iC: dir.xz, kind
  q = aQ; col = iB; kind = iC.z; vec2 d = iC.xy, n = vec2(-d.y, d.x);
  vec2 p = iA.xy + (d * aQ.x * iA.w + n * aQ.y) * iA.z;
  gl_Position = vec4(p / 7.5, 0., 1.);
}`;
export const SPLAT_FS = `${HEAD}
in vec2 q; flat in vec4 col; flat in float kind; out vec4 o;
void main(){ float r = length(q); float g = kind > .5 ? pow(max(1. - r, 0.), 2.) : pow(max(1. - r * r, 0.), 2.); o = col * g; }`;

// ---------------------------------------------------------------- basalt columns (the board, and the cave)
export const COLUMN_VS = `${HEAD}${COMMON}
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN;
layout(location=4) in vec4 iA; layout(location=5) in vec4 iB; layout(location=6) in vec4 iC;
// iA: x z top scale · iB: owner tint, strength · iC: mark colour (signed by kind), random
out vec3 wp; out vec3 N; out vec3 lp; flat out vec4 tint; flat out vec4 mark; flat out float top; flat out float scale;
void main(){
  float t = iA.z; scale = iA.w;
  if (iB.w < 0.) t = sink(iA.xy, t);
  lp = vec3(aP.x, aP.y, aP.z); N = aN; top = t; tint = iB; mark = iC;
  wp = vec3(iA.x + aP.x * iA.w, t + (aP.y < -1. ? -9. : aP.y * iA.w), iA.y + aP.z * iA.w);
  gl_Position = uVP * vec4(wp, 1.);
}`;
export const COLUMN_FS = `${HEAD}${COMMON}
in vec3 wp; in vec3 N; in vec3 lp; flat in vec4 tint; flat in vec4 mark; flat in float top; flat in float scale; out vec4 o;
void main(){
  if (uClip > .5 && wp.y < WATER) discard;
  bool board = tint.w >= 0.; vec3 V = normalize(uCam - wp), n = normalize(N); float up = n.y;
  float hx = max(abs(lp.x), abs(lp.x) * .5 + abs(lp.z) * .8660) * 2.;   // 0 at the centre, 1 at the rim
#ifdef PAPER
  {
    vec4 pl = boardLight(wp.xz); float ins = smoothstep(7.2, 6., length(wp.xz)), shd = exp(-pl.a * .85 * ins), w = max(tint.w, 0.); vec3 al; float lay = fract(wp.y * 9.), lk = floor(wp.y * 9.), shine = 0.;
    vec2 side = vec2(dot(lp.xz, normalize(vec2(-N.z, N.x) + 1e-5)), wp.y);
    if (board) {
      if (up > .3) al = mix(vec3(.80,.70,.52), vec3(.88,.79,.62), mark.w); else { al = mix(vec3(.62,.47,.30), vec3(.82,.70,.50), fract(sin(lk * 12.9 + mark.w * 9.) * 437.5)); al *= mix(.52, 1., smoothstep(0., .28, lay)); }
    } else { // hills built up from sheets of coloured card
      float k = floor((min(wp.y, top - .02) + 1.) * 1.35), f2 = fract((wp.y + 1.) * 1.35); int ki = int(k) - (int(k) / 6) * 6;
      al = ki == 0 ? vec3(.86,.66,.38) : ki == 1 ? vec3(.52,.62,.30) : ki == 2 ? vec3(.20,.49,.42) : ki == 3 ? vec3(.83,.40,.27) : ki == 4 ? vec3(.92,.66,.42) : vec3(.90,.86,.76); al *= .88 + .24 * mark.w; if (up < .3) al *= mix(.50, 1., smoothstep(0., .16, f2));
    }
    al = fibre(al, up > .3 ? wp.xz : side * 1.3);
    al = mix(al, vec3(.96,.92,.83), smoothstep(.93, .965, hx) * step(.3, up) * .75); // the white of the cut edge
    if (board && up > .3) {
      float d = length(lp.xz) / .56, nn = texture(uNoise, wp.xz * .33 + mark.w * 3.).r * .65 + texture(uNoise, wp.xz * 1.15).r * .35;
      al *= 1. - .22 * smoothstep(.024, .008, abs(hx - .80)) * (1. - sat(w));
      if (tint.b > tint.r) { // ink soaks outwards along the fibres, and dries darkest at its edge
        float s = w * 1.45 - d * .62 - (nn - .5) * 1.5, wetness = smoothstep(.0, .07, s) * smoothstep(.02, .14, w); al = mix(al, tint.rgb * (.75 + .6 * nn), wetness * .86); al *= 1. - .45 * wetness * smoothstep(.17, .06, s); shine = wetness * .25;
      } else { // a printed sheet laid in the tile
        float in_ = smoothstep(.87, .845, hx) * sat(w); vec2 pp = lp.xz * 7.; float pr = smoothstep(.20, .15, length(fract(pp + .5 * vec2(0., mod(floor(pp.x), 2.))) - .5)); al = mix(al, mix(tint.rgb, vec3(.97,.80,.56), pr * .38), in_ * .90); al = mix(al, vec3(.97,.90,.76), smoothstep(.022, .008, abs(hx - .78)) * in_ * .8);
      }
      float kind = floor(mark.x), s = sat(fract(mark.x) * 1.02), pulse = .5 + .5 * sin(uTime * 3.4);
      if (s > .01) { // marks are painted on
        vec3 mc = kind < 1.5 ? vec3(.93,.50,.02) : kind < 2.5 ? vec3(.04,.30,.78) : kind < 3.5 ? vec3(.80,.06,.05) : kind < 4.5 ? vec3(.86,.12,.42) : vec3(.30,.25,.20);
        float r = length(lp.xz), ring = smoothstep(.052, .032, abs(hx - .80 + (nn - .5) * .03)), dt = kind < 1.5 ? smoothstep(.125, .105, r) : smoothstep(.034, .018, abs(r - .11));
        float amt = kind > 4.5 ? ring * .55 : kind > 2.5 ? ring : max(ring, dt * mark.z); amt = max(amt, (kind > 4.5 ? 0. : .20 + .14 * pulse + mark.y * .3) * smoothstep(.80, .76, hx)); al = mix(al, mc, amt * s);
      }
    }
    float df = sat(dot(n, SUN)), low = up > .3 ? 1. : board ? .42 + .58 * exp((wp.y - top) * 1.1) : .62 + .38 * smoothstep(-.7, .5, wp.y);
    vec3 c = al * (SUNC * df * shd + SUNC * .20 * sat(dot(n, vec3(.55,.2,.80))) + AMB * low * mix(1., shd, .45) * 1.12) + al * pl.rgb * .5 * ins + al * flash(wp, n) * 1.2;
    if (shine > 0.) c += env(reflect(-V, n), 2.) * shine * (.03 + .4 * pow(1. - sat(dot(n, V)), 5.)); o = vec4(fog(c * uDim, wp), 1.); return;
  }
#endif
  vec2 nuv = up > .5 ? wp.xz * .21 + mark.w * 3.1 : vec2(atan(lp.x, lp.z) * .35 + mark.w * 7., wp.y * .16);
  vec4 t1 = texture(uNoise, nuv), t2 = texture(uNoise, nuv * 3.7 + .3);
  vec2 sl = (t1.gb - .5) * 1.3 + (t2.gb - .5) * .9;
  float pol = board ? smoothstep(1.0, .80, hx) : 0.;                     // board tops are worn smooth
  if (up > .5) n = normalize(n + vec3(-sl.x, 0., -sl.y) * mix(.85, .16, pol));
  else { n = normalize(n + vec3(sl.x * .8, sl.y * .5, -sl.x * .8)); }
  // stone: blue-black basalt with paler, chipped rims
  float g = t1.r * .7 + t2.r * .3;
  vec3 alb = mix(vec3(.012,.017,.024), vec3(.050,.060,.072), smoothstep(.3, .72, g)) * (.7 + .6 * mark.w);
  float rim = smoothstep(.86, .97, hx) * step(.3, up);
  alb = mix(alb, vec3(.12,.125,.13), rim * (.25 + .6 * t2.r));
  if (!board) alb *= .55; else if (up > .5) alb = mix(alb, vec3(.014,.020,.034) * (.6 + .8 * t1.r), .85 * pol);
  if (up < .3) { float crack = smoothstep(.035, .0, abs(fract(wp.y * (1.1 + mark.w) + mark.w * 5. + t1.r * .12) - .5) ); alb *= 1. - .55 * crack; }
  float wet = smoothstep(WATER + .5, WATER + .02, wp.y); alb *= 1. - .45 * wet;
  float rough = mix(.62, .30, pol); rough = mix(rough, .18, wet);
  // light
  vec4 bl = boardLight(wp.xz); float inside = smoothstep(7.2, 6., length(wp.xz));
  float deep = board ? 1. : .8; float depthAO = up > .3 ? 1. : exp((wp.y - top) * .9) * .75 + .08;
  float sh = exp(-bl.a * 1.25 * inside);
  float sun = sat(dot(n, SUN)) * mix(1., sh, .85); if (up < .3 && board) sun *= .25;
  float shaft = .55 + .45 * smoothstep(9., 2., length(wp.xz - vec2(.6, .2)));
  vec3 amb = env(n, 6.) * .75 + vec3(.012,.02,.028);
  vec3 c = alb * (SUNC * sun * shaft + amb * depthAO * mix(1., sh, .5) * 1.7);
  c += (alb + .008) * bl.rgb * 5.5 * inside * (up > .3 ? 1. : exp((wp.y - .0) * 1.6) * .8);
  c += alb * flash(wp, n) * 4.;
  vec3 R = reflect(-V, n); float f = .035 + .6 * pow(1. - sat(dot(n, V)), 5.);
  c += env(R, 1. + rough * 7.) * f * depthAO * mix(1., sh, .8) * (1. - rough * .55);
  vec3 H = normalize(V + SUN); float a2 = rough * rough * rough * rough + .002, nh = sat(dot(n, H)), dd = nh * nh * (a2 - 1.) + 1.;
  c += SUNC * a2 / (3.14 * dd * dd) * f * sat(dot(n, SUN)) * sh * depthAO * (board ? .45 : .8);
#ifdef NEON
  { // light tubes along every edge; behind the board, a city with its windows lit
    float fu = dot(lp.xz, normalize(vec2(-N.z, N.x) + 1e-5)), pick_ = fract(mark.w * 7.31);
    vec3 tube = board ? vec3(.42,.16,1.2) : pick_ < .40 ? vec3(1.5,.12,.85) : pick_ < .75 ? vec3(.10,.95,1.5) : vec3(.62,.20,1.6);
    float w = fwidth(fu) + .004, side = smoothstep(w + .012, .004, .272 - abs(fu)) * step(up, .3);
    c += tube * side * (board ? .55 * exp(wp.y * 2.6) : .75) * (.85 + .3 * uBeat);
    if (up >= .3) { float rl = smoothstep(.90, .955, hx); c += tube * rl * (board ? .50 * (1. - .75 * sat(tint.w)) : .9); }
    else if (!board && top > .1) {
      vec2 g = vec2((fu / .279 * .5 + .5) * 4., wp.y * 4.2), id = floor(g), fr = fract(g), fw = fwidth(g);
      float hs = fract(sin(dot(id, vec2(12.99,78.23)) + mark.w * 97. + floor(atan(N.x, N.z) * .955 + .5) * 13.1) * 43758.5453), lit = step(.60, hs);
      float win = smoothstep(.20 - fw.x, .20 + fw.x, fr.x) * smoothstep(.80 + fw.x, .80 - fw.x, fr.x) * smoothstep(.25 - fw.y, .25 + fw.y, fr.y) * smoothstep(.72 + fw.y, .72 - fw.y, fr.y);
      vec3 wc = hs > .92 ? vec3(.2,1.2,1.7) : hs > .80 ? vec3(1.7,.25,1.0) : vec3(1.5,.75,.28);
      c += mix(wc * win * lit * .75, vec3(.13,.05,.07), smoothstep(.35, 1.0, max(fw.x, fw.y))) * step(wp.y, top - .12) * smoothstep(-.6, .3, wp.y);
    }
  }
#endif
  if (board && up > .3) {
    // whoever holds a cell stains it: an inlaid seam near the rim, and a wash inside it
    float seam = smoothstep(.055, .0, abs(hx - .80)), w = tint.w;
    c += vec3(.45,.62,.80) * .13 * smoothstep(.030, .0, abs(hx - .80)) * (1. - sat(w)); // the cell's own faint inlay
    c = mix(c, c * (.22 + tint.rgb * 1.05), .85 * w * smoothstep(.86, .78, hx));
    c += tint.rgb * w * (seam * .95 + .045 * smoothstep(.8, .2, hx));
    // marks: 1 step, 2 leap, 3 chosen, 4 hint, 5 last move (kind in the integer part of each strength)
    float kind = floor(mark.x), s = fract(mark.x) * 1.01; float pulse = .5 + .5 * sin(uTime * 3.4 - hx * 3.);
    if (s > .01) {
      vec3 mc = kind < 1.5 ? vec3(1.15,.50,.06) : kind < 2.5 ? vec3(.06,.48,1.25) : kind < 3.5 ? vec3(1.) : kind < 4.5 ? vec3(1.,.45,.75) : vec3(.6,.75,.8);
      float d = length(lp.xz), ring = smoothstep(.030, .010, abs(hx - .80)), dot_ = kind < 1.5 ? smoothstep(.115, .085, d) : smoothstep(.022, .008, abs(d - .105));
      float amt = kind > 4.5 ? ring * .35 : kind > 2.5 ? ring * 1.7 + .10 * smoothstep(.8, .0, hx) * pulse : ring * 1.05 + dot_ * 1.3 * mark.z + .13 * smoothstep(.80, .1, hx) * (.4 + .6 * pulse);
      c += mc * amt * s * (1. + mark.y * 1.6);
    }
  }
  c *= uDim;
  o = vec4(fog(c, wp), 1.);
}`;

// ---------------------------------------------------------------- crystals
// Each is a convex solid of 13 planes: six sides, six terminations, one base. The fragment shader
// traces the ray through the actual solid, facet to facet, so what you see inside is real.
export const WAIST = 0.40; // how far up a neon diamond is widest
export const CRYSTAL_VS = `${HEAD}${COMMON}
layout(location=0) in vec3 aP; layout(location=1) in float aF;
layout(location=4) in vec4 iA; layout(location=5) in vec4 iB; layout(location=6) in vec4 iC; layout(location=7) in vec4 iD;
// iA: base position, radius · iB: orientation · iC: colour, glow · iD: height/radius, seed, clarity, ground y
out vec3 wp; out vec3 lp; flat out int face; flat out vec4 Q; flat out vec4 C; flat out vec4 D; flat out vec4 A;
#ifdef PAPER
out vec3 bc;
#endif
vec3 rot(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main(){
#ifdef PAPER
  bc = vec3(gl_VertexID % 3 == 0, gl_VertexID % 3 == 1, gl_VertexID % 3 == 2); lp = vec3(aP.x, aP.y * iD.x, aP.z);
  if (iD.z < .4) { // a loose scrap: one sheet, both sides
    int v = gl_VertexID, j = v % 6; if (v >= 6) j = j == 1 ? 2 : j == 2 ? 1 : j == 4 ? 5 : j == 5 ? 4 : j; vec2 k = vec2(j == 1 || j == 2 || j == 4 ? 1. : -1., j == 2 || j == 4 || j == 5 ? 1. : 0.); lp = v < 12 ? vec3(k.x * (1. - .5 * k.y), k.y * iD.x, 0.) : vec3(0.);
  } else if (aF > 3.5) { bool fly = iD.w < -5.; float a = fly ? sin(uTime * 21. + iD.y * 9.) * .55 : sin(uTime * 1.9 + iD.y * 9.) * .09; lp.y += a * abs(aP.z) * iD.x; lp.z *= 1. - abs(a) * .18; }
#elif defined(NEON)
  lp = vec3(aP.x, aP.y * iD.x, aP.z);
#else
  lp = aP; if (aP.y > 1.) lp.y += iD.x - 4.;
#endif
  face = int(aF + .5); Q = iB; C = iC; D = iD; A = iA;
  if (iD.y < 0.) A.y += sink(iA.xz, iD.w) - iD.w; // (scenery)
  wp = A.xyz + rot(iB, lp * iA.w); gl_Position = uVP * vec4(wp, 1.);
}`;
export const TIPS = [0.0, 0.62, 0.18, 0.86, 0.30, 0.52]; // how far each termination face is set back
export const CRYSTAL_FS = `${HEAD}${COMMON}
in vec3 wp; in vec3 lp; flat in int face; flat in vec4 Q; flat in vec4 C; flat in vec4 D; flat in vec4 A; out vec4 o;
uniform int uBounces;
vec3 rot(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec3 unrot(vec4 q, vec3 v){ return rot(vec4(-q.xyz, q.w), v); }
#ifdef NEON
// Neon diamonds: dark glass with light tubes along the edges and a spark inside. The ray is followed
// through to the far side, so the back edges show and shift against the front ones as it turns.
vec4 plane(int i){
  float s = float(i & 3) * 1.5707963 + .7853982, H = D.x, w = H * ${WAIST.toFixed(2)}; vec2 d = vec2(cos(s), sin(s)); const float a = .70710678;
  return i < 4 ? vec4(d.x * (H - w), a, d.y * (H - w), a * H) / length(vec2(H - w, a)) : vec4(d.x * w, -a, d.y * w, 0.) / length(vec2(w, a));
}
float edgeAt(vec3 p, vec3 n, int skip){ float e = 9.; for (int i = 0; i < 8; i++) if (i != skip) { vec4 q = plane(i); e = min(e, (q.w - dot(q.xyz, p)) / max(length(cross(q.xyz, n)), .15)); } return e; }
vec3 hue(float y){ vec3 low = C.g > .42 ? vec3(1.,.08,.55) : C.r > .8 ? vec3(1.,.42,.06) : vec3(1.,.10,.75); return mix(low, C.rgb, smoothstep(.12, .72, y / D.x)); } // each fades like a sunset
void main(){
  if (uClip > .5 && wp.y < WATER) discard;
  vec3 V = normalize(uCam - wp), nl = plane(face).xyz, N = rot(Q, nl), R = reflect(-V, N); float F = .05 + .95 * pow(1. - sat(dot(N, V)), 5.), y = lp.y; vec3 h = hue(y);
  vec3 rd = unrot(Q, -V), ro = lp - nl * 1e-3; float t = 99.; int hit = 0; vec3 bn = vec3(0.,1.,0.);
  for (int i = 0; i < 8; i++) { vec4 q = plane(i); float dn = dot(q.xyz, rd); if (dn > 1e-4) { float k = (q.w - dot(q.xyz, ro)) / dn; if (k < t) { t = k; hit = i; bn = q.xyz; } } }
  vec3 ex = ro + rd * max(t, 0.); vec4 bl = boardLight((A.xyz + rot(Q, ex * A.w)).xz);
  vec3 c = h * h * (.16 + .16 * sat(t)) + vec3(.012,.006,.03) + h * bl.rgb * .22;
  float sl = fract(y * 3.6 - uTime * .12), sw = fwidth(y) * 3.6 + .02, lowr = smoothstep(.62, .10, y / D.x); c += h * h * .55 * lowr * smoothstep(.45 - sw, .45 + sw, sl) * smoothstep(1., 1. - sw * 2., sl); // slats, like the sun's
  float be = edgeAt(ex, bn, hit); c += hue(ex.y) * smoothstep(.13, .02, be) * .45;
  vec3 ctr = vec3(0., D.x * .44, 0.) - ro; float dc = length(ctr - rd * dot(ctr, rd)); c += (h * h * 1.1 + .05) * exp(-dc * dc * 16.) * (.60 + .35 * uBeat + C.w);
  c += env(R, .5) * (F * .6 + .035); vec3 Hv = normalize(V + SUN); c += SUNC * pow(sat(dot(N, Hv)), 180.) * 1.5;
  float e = edgeAt(lp, nl, face), w = fwidth(e); float tube = smoothstep(.085 + w, .045 - w * .3, e); c = mix(c, (h * h * 2.3 + h * .25 + .04) * (.92 + .28 * uBeat + C.w * .5), tube);
  c += h * h * C.w * .5 + h * flash(wp, N) * .7;
  o = vec4(fog(c * uDim, wp), 1.);
}
#elif defined(PAPER)
// Folded paper: flat facets, printed sheets, bright creases, and light glowing through the thin parts.
in vec3 bc;
void main(){
  if (uClip > .5 && wp.y < WATER) discard;
  vec3 V = normalize(uCam - wp), N = normalize(cross(dFdx(wp), dFdy(wp))); if (dot(N, V) < 0.) N = -N; bool scrap = D.z < .4; const vec3 CREAM = vec3(.95,.89,.76);
  vec3 al = C.rgb; vec2 p = lp.xz * 4.6; int kind = int(fract(D.y * 7.31) * 4.);
  if (!scrap) {
    float pat; if (kind == 0) pat = smoothstep(.19, .14, length(fract(p + vec2(0., .5 * mod(floor(p.x), 2.))) - .5));
    else if (kind == 1) pat = smoothstep(.36, .39, abs(fract(p.x * .6 + p.y * .6) - .5));
    else if (kind == 2) { vec2 g = vec2(p.x + .5 * mod(floor(p.y * 1.6), 2.), p.y * 1.6); pat = smoothstep(.40, .50, fract(length(fract(g) - vec2(.5, 0.)) * 3.2)) * smoothstep(1., .92, fract(length(fract(g) - vec2(.5, 0.)) * 3.2)); }
    else pat = smoothstep(.10, .16, abs(abs(lp.z) - .62)) < .5 ? 1. : 0.;
    if (face == 4) al = mix(al, CREAM, pat * smoothstep(.16, .22, abs(lp.z)) * .72); else if (face == 2) al = mix(al, CREAM, .85); else if (face == 0) al *= .80;
  } else al = mix(al, CREAM, step(.75, fract(D.y * 3.7)) * .8);
  al = pow(al, vec3(1.35));
  al = al * (.92 + .16 * texture(uNoise, lp.xz * .9 + D.y).a);
  float e = min(bc.x, min(bc.y, bc.z)), w = fwidth(e); if (!scrap) al = mix(al, vec3(.98,.95,.88), .42 * smoothstep(w * 1.3 + .006, w * .3, e));
  float df = sat(dot(N, SUN)), thru = sat(dot(-N, SUN)) * (scrap || face == 4 ? .55 : .25); vec4 bl = boardLight(wp.xz);
  vec3 c = al * (SUNC * (df + .22 * sat(dot(N, vec3(.55,.2,.80)))) + AMB * 1.15) + al * al * SUNC * thru * 1.15 + al * (C.w * .45) + al * flash(wp, N) * .8;
  if (!scrap) c *= mix(.62, 1., smoothstep(-.02, .26, wp.y - D.w));
  o = vec4(fog(c * uDim, wp), 1.);
}
#else
const vec2 SD[6] = vec2[6](vec2(1.,0.), vec2(.5,.8660254), vec2(-.5,.8660254), vec2(-1.,0.), vec2(-.5,-.8660254), vec2(.5,-.8660254));
const float TIP[6] = float[6](${TIPS.map((t) => t.toFixed(2)).join(',')});
const float NY = .56, NX = .8285;
vec4 plane(int i){ // normal, distance
  if (i < 6) return vec4(SD[i].x, 0., SD[i].y, .8660254);
  if (i < 12) return vec4(SD[i-6].x * NX, NY, SD[i-6].y * NX, NY * (D.x + TIP[i-6]) );
  return vec4(0., -1., 0., 0.);
}
float exitAt(vec3 p, vec3 d, out int hit, out vec3 n){
  float t = 99.; hit = 12; n = vec3(0,-1,0);
  for (int i = 0; i < 13; i++) { vec4 q = plane(i); float dn = dot(q.xyz, d); if (dn > 1e-4) { float k = (q.w - dot(q.xyz, p)) / dn; if (k < t) { t = k; hit = i; n = q.xyz; } } }
  return max(t, 0.);
}
float edgeAt(vec3 p, vec3 n, int skip){ float e = 9.; for (int i = 0; i < 12; i++) if (i != skip) { vec4 q = plane(i); e = min(e, (q.w - dot(q.xyz, p)) / max(length(cross(q.xyz, n)), .2)); } return e; }
vec3 around(vec3 p, vec3 d, float lod){ // what lies outside, in world space
  vec3 c = env(d, lod);
  if (d.y < -.05) { // looking down at the board: its colours show through
    vec2 g = p.xz + d.xz * min((p.y - D.w) / -d.y, 3.); vec4 b = boardLight(g);
    vec3 st = vec3(.075,.095,.12) * (SUNC * .5 * exp(-b.a * 1.2) + .35) + b.rgb * .55; c = mix(c, st, smoothstep(-.05, -.3, d.y) * step(length(g), 6.6)); }
  return c;
}
void main(){
  if (uClip > .5 && wp.y < WATER) discard;
  vec3 V = normalize(uCam - wp); vec4 P = plane(face); vec3 nl = P.xyz;
  // growth lines on the side faces, faint ripples on the tips
  vec4 nz = texture(uNoise, face < 6 ? vec2(lp.y * .32 + D.y, float(face) * .17 + D.y) : lp.xz * .21 + D.y);
  vec3 nb = normalize(nl + vec3(0., (nz.g - .5) * (face < 6 ? .55 : .2), 0.) + (nz.b - .5) * .10);
  vec3 N = rot(Q, nb), R = reflect(-V, N);
  float ndv = sat(dot(N, V)), F = .045 + .955 * pow(1. - ndv, 5.);
  vec3 rd = unrot(Q, refract(-V, N, 1. / 1.52)); vec3 ro = lp - nl * 1e-3;
  vec3 absb = (1.03 - C.rgb) * .95; vec3 thr = vec3(1.), inner = vec3(0.); float len = 0., mil = 0.;
  for (int b = 0; b < uBounces; b++) {
    int hit; vec3 n; float t = exitAt(ro, rd, hit, n); ro += rd * t; len += t;
    // milky roots: quartz clouds towards its base
    float cloud = exp(-ro.y * .95) * D.z; vec3 T = exp(-absb * t * .62);
    thr *= T; mil += cloud * (1. - T.g * .4) * .20;
    if (hit == 12) { vec4 bl = boardLight((A.xyz + rot(Q, ro * A.w)).xz); inner += thr * (bl.rgb * .5 + C.rgb * .16); break; }
    if (b < 2) { float ie = edgeAt(ro, n, hit); inner += thr * (vec3(.30) + C.rgb * .55) * smoothstep(.075, .0, ie) * (b == 0 ? .95 : .5); thr *= 1. - .45 * smoothstep(.16, .05, ie) * smoothstep(.03, .09, ie);
      float fr = texture(uNoise, ro.xz * .19 + ro.y * vec2(.11,.07) + D.y).a; inner += thr * C.rgb * smoothstep(.66, .80, fr) * .35; }
    vec3 wd = rot(Q, rd), wn = rot(Q, n), pw = A.xyz + rot(Q, ro * A.w);
    vec3 e1 = refract(wd, -wn, 1.50); float k = 0.;
    if (dot(e1, e1) > 0.) {
      float c1 = sat(dot(wd, wn)); k = 1. - (.045 + .955 * pow(1. - c1, 4.));
      if (b == 0) { // white light splits on its first way out
        vec3 e2 = refract(wd, -wn, 1.535), e3 = refract(wd, -wn, 1.465);
        if (dot(e2, e2) == 0.) e2 = e1; vec3 a1 = around(pw, e1, 0.); inner += thr * k * vec3(around(pw, e3, 0.).r, a1.g, around(pw, e2, 0.).b);
      } else inner += thr * k * around(pw, e1, 1.6);
    }
    thr *= 1. - k; if (max(thr.r, max(thr.g, thr.b)) < .03 && b > 0) break;
    rd = reflect(rd, n); ro -= n * 2e-3;
    if (b == uBounces - 1) inner += thr * C.rgb * .5;
  }
  vec4 bl = boardLight(wp.xz); float gnd = wp.y - D.w;
  // light passing through from behind: the whole body kindles with its own colour
  float back = pow(sat(dot(-V, SUN) * .5 + .5), 2.);
  vec3 body = C.rgb * C.rgb * (.01 + .07 * back + .28 * mil) * (SUNC * .42 + bl.rgb * .6) * (.55 + .45 * sat(gnd * 2.));
  vec3 c = inner * 1.05 * mix(vec3(1.), C.rgb * 1.35, .62) + body;
  c = mix(c, C.rgb * (vec3(.34) + bl.rgb * .5), sat(mil * .5));
  c += C.rgb * C.w * (1.1 + 1.6 * exp(-lp.y * .5)) + C.rgb * flash(wp, N) * 1.4;
  // polished faces: reflections, and a hard glint where a facet catches the sun
  c = mix(c, env(R, .6), F * .92) + env(R, 0.) * .030;
  vec3 H = normalize(V + SUN); c += SUNC * (pow(sat(dot(N, H)), 420.) * 9. + pow(sat(dot(N, H)), 40.) * .22);
  // facet edges are never perfectly sharp: they catch light along their length
  float e = edgeAt(lp, nl, face);
  float w = fwidth(e) + .012; c += (C.rgb * .6 + .4) * (.12 + .5 * back) * smoothstep(w * 2., 0., e) * .6;
  c *= mix(.42, 1., smoothstep(-.02, .22, gnd));
  o = vec4(fog(c * uDim, wp), 1.);
}
#endif
`;

// ---------------------------------------------------------------- jelly
// One surface for the whole colony: every blob is blended with its neighbours, so a territory of
// them is a single body. Each fragment marches a ray through its own blob and the six around it.
export const JELLY_VS = `${HEAD}${COMMON}
uniform sampler2D uBlobs;
layout(location=0) in vec3 aP; layout(location=4) in vec4 iA; out vec3 wp; flat out int id;
void main(){ id = int(iA.x + .5); vec4 a = texelFetch(uBlobs, ivec2(id, 0), 0), b = texelFetch(uBlobs, ivec2(id, 1), 0);
  float s = a.w / .43; vec3 h = vec3(.66 + abs(b.x) * .8, max(.62 * b.z, .5) * 1.06, .66 + abs(b.y) * .8) * vec3(max(s, .3), max(s, .3), max(s, .3)) * vec3(max(1., 1. / sqrt(b.z)), 1., max(1., 1. / sqrt(b.z)));
  wp = a.xyz + vec3(0., h.y * .93, 0.) + aP * h; gl_Position = uVP * vec4(wp, 1.); }`;
export const JELLY_FS = `${HEAD}${COMMON}
uniform sampler2D uBlobs; uniform float uPixel; uniform int uSteps;
in vec3 wp; flat in int id; out vec4 o;
vec4 BA[7]; vec4 BB[7]; vec4 BC[7]; int cnt = 0;
float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
float one(vec3 p, vec4 a, vec4 b){
  vec3 q = p - a.xyz; float sy = b.z, sx = 1. / sqrt(sy); q.xz -= b.xy * max(q.y, 0.) * 1.6;
  q.y -= a.w * .56 * sy;
  q.y *= q.y < 0. ? .9 : 1.10;                                         // a heavy dome, sitting on the stone
  q /= vec3(sx, sy, sx); float wob = b.w * sin(atan(q.x, q.z) * 3. + uTime * 9.) * .06 * sat(q.y * 4. + .5);
  return (length(q) - a.w * (1. + wob)) * min(sx, sy);
}
float map(vec3 p){
  float d = one(p, BA[0], BB[0]);
  for (int i = 1; i < cnt; i++) d = smin(d, one(p, BA[i], BB[i]),   .44 * BC[i].w);
  return max(d, BA[0].y - p.y);
}
vec3 normalAt(vec3 p){ const vec2 e = vec2(1., -1.) * .004; return normalize(e.xyy * map(p + e.xyy) + e.yyx * map(p + e.yyx) + e.yxy * map(p + e.yxy) + e.xxx * map(p + e.xxx)); }
void main(){
  if (uClip > .5 && wp.y < WATER) discard;
  vec4 n1 = texelFetch(uBlobs, ivec2(id, 3), 0), n2 = texelFetch(uBlobs, ivec2(id, 4), 0);
  BA[0] = texelFetch(uBlobs, ivec2(id, 0), 0); BB[0] = texelFetch(uBlobs, ivec2(id, 1), 0); BC[0] = texelFetch(uBlobs, ivec2(id, 2), 0); cnt = 1;
  float mine = BC[0].w;
  for (int i = 0; i < 6; i++) { int k = int(i < 4 ? n1[i] : n2[i - 4]); if (k < 0) continue;
    vec4 a = texelFetch(uBlobs, ivec2(k, 0), 0); if (a.w < .02) continue;
    BA[cnt] = a; BB[cnt] = texelFetch(uBlobs, ivec2(k, 1), 0); BC[cnt] = texelFetch(uBlobs, ivec2(k, 2), 0); BC[cnt].w = max(BC[cnt].w * mine, .02); cnt++; }
  vec3 rd = normalize(wp - uCam); float t = 0., d = 1., near = 9., tn = 0.; vec3 p = wp;
  for (int i = 0; i < uSteps; i++) { p = wp + rd * t; d = map(p); if (d < near) { near = d; tn = t; } if (d < .004) break; t += d * .92; if (t > 2.6) break; }
  float px = uPixel * length(wp - uCam); float cov = 1.;
  if (d > .004) { cov = sat(1. - (near - .004) / (px * 1.5)); if (cov < .02) discard; p = wp + rd * tn; }
  // each point of the shared surface belongs to its nearest blob (or two proxies would both draw it)
  float own = one(p, BA[0], BB[0]), rival = 9.; for (int i = 1; i < cnt; i++) rival = min(rival, one(p, BA[i], BB[i]));
  bool lost = rival < own - 1e-4;
  vec3 N = normalAt(p), V = -rd; float ndv = sat(dot(N, V));
  vec4 a = BA[0], b = BB[0], q = BC[0]; vec4 bl = boardLight(p.xz); float gy = a.y;
  vec3 tintc = q.rgb;
#ifdef NEON
  // liquid chrome: the same body, but a mirror. It reflects a painted sky, the board and the lights
  vec3 R = reflect(rd, N); float F = pow(1. - ndv, 5.), toward = pow(sat(dot(normalize(R.xz + 1e-4), vec2(-.3872,-.9220))), 2.), u = sat(R.y);
  float lean = dot(R, vec3(-.36,.10,-.86)); // from the night side to the sunset, straight across the dome (rings would look like an eye)
  vec3 hi = mix(vec3(.035,.05,.24), vec3(.22,.40,.98), smoothstep(-.80, -.15, lean)); hi = mix(hi, vec3(.80,.78,1.22), smoothstep(-.04, .40, lean)); hi = mix(hi, vec3(1.45,.42,.85), smoothstep(.36, .85, lean));
  hi = mix(hi, vec3(1.0,.95,1.5), smoothstep(.16, .0, u) * .6);
  hi += mix(vec3(1.9,.35,.75), vec3(2.2,1.1,.25), smoothstep(.02, .3, u)) * toward * smoothstep(.70, .0, u) * 1.1;
  // the skyline, bent around it: towers of broken height with a few windows alight
  float ta = atan(R.x, -R.z) * 5.5, tk = floor(ta), tf = fract(ta), th = (.10 + .42 * fract(sin(tk * 91.345) * 47453.5)) * (1. - toward), aw = .03 + fwidth(u); float tower = smoothstep(th + aw, th - aw, u) * smoothstep(0., .10, tf) * smoothstep(1., .90, tf);
  vec2 wg = vec2(tf * 4., u * 26.); float wn = step(.66, fract(sin(dot(floor(wg) + tk, vec2(12.99,78.23))) * 43758.5)) * smoothstep(.2,.35,fract(wg.x)) * smoothstep(.85,.7,fract(wg.x));
  hi = mix(hi, vec3(.035,.018,.085) + mix(vec3(1.2,.25,.8), vec3(.2,.9,1.3), fract(tk * .37)) * wn * .45, tower * .88);
  float far = min((p.y - gy) / max(-R.y, .02), 6.); vec4 under = boardLight(p.xz + R.xz * far); float hexy = smoothstep(.10, .0, abs(fract(length(R.xz) / max(-R.y, .05) * .9) - .5));
  vec3 lo = vec3(.018,.010,.05) + under.rgb * .75 + vec3(.55,.05,.45) * hexy * smoothstep(-.75, -.1, R.y) * .5; lo = mix(vec3(.42,.05,.40), lo, smoothstep(-.02, -.30, R.y));
  vec3 c = mix(lo, hi, smoothstep(-.03, .03, R.y)); c = mix(c, env(R, 2.5), .10);
  c *= mix(vec3(.74,.90,1.04), vec3(1.), F); c *= .35 + .65 * q.b; c = mix(c, vec3(.62,.86,1.05) * (.35 + .6 * sat(N.y)), .7 * smoothstep(.58, .72, q.r)); // (frost)
  c += vec3(.04,.62,1.15) * pow(1. - ndv, 2.6) * (.65 + .30 * uBeat); c += flash(p, N) * .8;
  vec3 H = normalize(V + SUN); c += SUNC * (pow(sat(dot(N, H)), 400.) * 7. + pow(sat(dot(N, H)), 40.) * .12);
#elif defined(PAPER)
  // wet ink: nearly black where it's deep, blue where light gets through the edge, with the window on it
  vec3 R = reflect(rd, N); float F = .045 + .955 * pow(1. - ndv, 5.), thin = pow(1. - ndv, 1.8);
  vec3 c = mix(vec3(.005,.007,.030), vec3(.035,.060,.33), thin) * (.45 + .55 * q.b / .42) + vec3(.02,.05,.30) * SUNC * pow(sat(dot(rd, SUN) * .5 + .5), 3.) * .5;
  c = mix(c, vec3(.55,.68,.82), .75 * smoothstep(.14, .70, q.r)); vec3 room = mix(vec3(1.), vec3(.20,.26,.5), uNight);
  c += env(R, .6) * room * F * 1.1 + env(R, 0.) * room * .035; c += vec3(.4,.5,1.) * flash(p, N) * .25; c += vec3(.02,.04,.22) * smoothstep(.75, 1., texture(uNoise, p.xz * .7 + uTime * .02).r + thin * .4) * .6;
#elif defined(COSMOS)
  // a pocket of bent space: black at heart, a ring of trapped light, the stars wrapped round its rim, and a galaxy inside
  float x = 1. - ndv, frost = smoothstep(.45, .70, q.r); vec3 way = normalize(rd - 1.5 * N * dot(N, rd) * (.55 + .45 * x));
  vec3 c = (env(way, 1.) * 5. + stars(way) * 1.6) * smoothstep(.12, .62, x) + vec3(.012,.010,.050);
  float az = atan(N.x, N.z), id_ = float(id), hue = az * .32 + p.y * .9 + uTime * .05 + id_ * .13; vec3 film = .5 + .5 * cos(6.2832 * (hue + vec3(.0, .30, .62)));
  float r1 = exp(-pow((ndv - .30) / .085, 2.)), r2 = exp(-pow((ndv - .52) / .040, 2.)); vec3 ion = mix(vec3(.24,.28,1.9), vec3(1.1,.28,1.7), film.r) + vec3(.0,.75,.55) * film.g * film.g; ion *= .30 + .85 * q.b; ion = mix(ion, vec3(.9,1.2,1.5), frost);
  c += ion * (r1 * 1.05 + r2 * .30) * (1. + .30 * uBeat) + ion * pow(x, 4.) * .55;
  vec3 r = refract(rd, N, 1. / 1.22), nu = a.xyz + vec3(n2.z, a.w * .60 * b.z, n2.w) + vec3(b.x, 0., b.y) * a.w * .8;
  vec3 gn = normalize(vec3(.42 * sin(id_ * 2.4), 1., .42 * cos(id_ * 3.7))), gx = normalize(cross(gn, vec3(0.,0.,1.))), gz = cross(gx, gn); float gt = dot(nu - p, gn) / min(dot(r, gn), -.05); vec3 gp = p + r * max(gt, 0.) - nu; vec2 g2 = vec2(dot(gp, gx), dot(gp, gz)) / (a.w * .72); float gr = length(g2);
  float spin = id_ * 1.7 - uTime * .35, arms = pow(.5 + .5 * cos(2. * atan(g2.y, g2.x) + 5.2 * log(gr + .06) - spin * 2.), 2.2), specks = pow(texture(uNoise, mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * g2 * .55).a, 3.) * 3.2;
  vec3 gc = mix(vec3(.18,.80,1.5), vec3(1.2,.40,1.5), .5 + .5 * sin(id_ * 2.1)); vec3 galaxy = vec3(1.5,1.25,.95) * exp(-gr * gr * 38.) * 1.5 + gc * arms * exp(-gr * 2.5) * smoothstep(1., .45, gr) * (.35 + specks) * 1.5; c += galaxy * smoothstep(.70, .35, x) * (1. - frost) * (.35 + .65 * q.b) * step(gt, 3.);
  vec3 R = reflect(rd, N), Hv = normalize(V + SUN); c += SUNC * pow(sat(dot(N, Hv)), 260.) * 2.6 + vec3(1.,.5,.2) * pow(sat(dot(N, normalize(V + normalize(vec3(0.,.4,0.) - p)))), 60.) * (.5 + uFeed) + ion * flash(p, N) * .35;
  c += bl.rgb * .10 * smoothstep(.35, .0, p.y - gy); c = mix(c, vec3(.55,.80,1.05) * (.25 + .6 * sat(N.y)), frost * .6);
#else
  // into the jelly
  vec3 r = refract(rd, N, 1. / 1.36); vec3 ctr = a.xyz + vec3(b.x * a.w, a.w * .56 * b.z, b.y * a.w);
  float chord = max(2. * dot(ctr - p, r), .06) ; chord = min(chord, r.y < -.02 ? (p.y - gy) / -r.y : 9.); chord = clamp(chord, .03, 1.1);
  vec3 ex = p + r * chord; vec4 be = boardLight(ex.xz);
  vec3 behind = r.y < -.02 ? vec3(.10,.125,.14) * (SUNC * .55 * exp(-be.a * .6) + .4) + be.rgb * .35 : env(r, 2.);
  vec3 ab = (1.04 - tintc) * 4.2; vec3 T = exp(-ab * chord);
  float dens = 1. - exp(-chord * 1.75);
  float wrap = sat(dot(N, SUN) * .5 + .5), thru = pow(sat(dot(rd, SUN) * .5 + .5), 3.) * exp(-chord * 1.1);
  vec3 thick = mix(tintc * tintc, tintc * tintc * vec3(.10,.62,1.25), sat(chord * 1.25 - .15)); // deep jelly turns emerald, thin edges lime
  vec3 scat = thick * (SUNC * (.09 * wrap + .58 * thru) + env(N, 5.) * .42 + bl.rgb * .5 + vec3(.05,.07,.04));
  // light focused by the dome pools at the far foot of the body
  float pool = pow(sat(1. - length((p - ctr) + SUN * a.w * .75) / (a.w * 1.25)), 2.); scat += tintc * vec3(1.35,1.05,.7) * SUNC * pool * .62;
  vec3 c = behind * T * (1. - dens * .55) + scat * dens;
  c += tintc * flash(p, N) * 1.1;
  // the nucleus: it drifts towards whatever the colony is paying attention to
  vec3 nu = a.xyz + vec3(n2.z, a.w * (.62 + .08 * sin(uTime * 1.7 + float(id))) * b.z, n2.w) + vec3(b.x, 0., b.y) * a.w * .8;
  float s = max(dot(nu - p, r), 0.); float dn = length(p + r * s - nu) / (a.w * .30); float nuc = smoothstep(1., .55, dn) ;
  c = mix(c, vec3(1.,.93,.42) * (.62 + .9 * q.w * 0. + 1.0 * sat(1. - dn * 1.1)) , nuc * .80 * exp(-s * 1.2)); c *= 1. - .30 * smoothstep(1.55, 1., dn) * (1. - nuc);
  // a few bubbles, rising
  for (int i = 0; i < 4; i++) { float h = fract(sin(float(id * 7 + i) * 12.9898) * 43758.5453), g = fract(h * 17.3); float yy = fract(uTime * (.05 + .06 * g) + h);
    vec3 bp = a.xyz + vec3(cos(h * 40.) * .22, .08 + yy * .52 * b.z, sin(h * 40.) * .22) * (a.w / .43); float sb = max(dot(bp - p, r), 0.), rb = .016 + .022 * g, db = length(p + r * sb - bp) / rb;
    c += vec3(.8,1.,.7) * smoothstep(.45, 0., abs(db - .8)) * .28 * smoothstep(0., .15, yy) * smoothstep(1., .8, yy); }
  // wet skin
  float F = .03 + .97 * pow(1. - ndv, 5.); vec3 R = reflect(rd, N); float occ = .35 + .65 * smoothstep(-.1, .5, R.y + (p.y - gy) * .8);
  c = mix(c, env(R, 1.2) * occ, F * .85) + env(R, .4) * .035 * occ;
  vec3 H = normalize(V + SUN); c += SUNC * (pow(sat(dot(N, H)), 300.) * 5. + pow(sat(dot(N, H)), 30.) * .10);
  c += tintc * vec3(1.1,1.,.6) * pow(1. - ndv, 2.6) * .42 * (.35 + wrap);
#endif
  c *= mix(.45, 1., smoothstep(0., .16, p.y - gy));
  c += tintc * a.w * max(b.w, 0.) * .25;
  o = vec4(fog(c * uDim, p), cov);
  vec4 clip = uVP * vec4(p, 1.); gl_FragDepth = clip.z / clip.w * .5 + .5;
  if (lost) discard; // (last, and outside the loop: some drivers mishandle an early one)
}`;

// ---------------------------------------------------------------- the lake
export const WATER_VS = `${HEAD}${COMMON}
layout(location=0) in vec2 aQ; out vec3 wp; void main(){ wp = vec3(aQ.x * 70., WATER, aQ.y * 70.); gl_Position = uVP * vec4(wp, 1.); }`;
export const WATER_FS = `${HEAD}${COMMON}
uniform sampler2D uMirror; uniform vec2 uRes; uniform vec4 uRipples[8]; uniform float uMirrorOn;
in vec3 wp; out vec4 o;
void main(){
  vec3 V = normalize(uCam - wp); vec2 x = wp.xz;
#ifdef PAPER
  // a sea of cut paper: sheets stacked in contours, each casting a shadow on the one below; landings push rings through them
  { float lift = 0.; for (int i = 0; i < 8; i++) { vec4 r = uRipples[i]; if (r.w <= 0.) continue; float L = length(x - r.xy), f = L - r.z * 2.6; lift += exp(-f * f * 1.6) * r.w * exp(-r.z * .8); }
  #define SHEET(P) ((texture(uNoise, (P) * .020 + uTime * vec2(.0011,.0007)).r + texture(uNoise, (P) * .055 - uTime * vec2(.0016,.0009)).r * .30) * 13. + lift * .9)
  vec2 toL = normalize(SUN.xz); float h0 = SHEET(x), k = floor(h0), fr = fract(h0), fw = fwidth(h0) + 1e-4;
  float occ = 0.; for (int i = 1; i <= 4; i++) occ += sat((SHEET(x + toL * float(i) * .075) - k - 1.) / fw * .6 + .5) * (1.15 - float(i) * .2); occ = sat(occ * .42);
  float t = sat((k - 5.) / 6.); vec3 al = mix(vec3(.045,.25,.33), vec3(.13,.44,.48), smoothstep(0., .45, t)); al = mix(al, vec3(.42,.66,.60), smoothstep(.40, .75, t)); al = mix(al, vec3(.80,.80,.64), smoothstep(.75, 1., t));
  al = fibre(al, x + k * 7.3); al = mix(al, vec3(.93,.92,.84), smoothstep(.055 + fw, .015, fr) * smoothstep(.6, .15, fw) * .55);
  vec4 pl = boardLight(x); float ins = smoothstep(7.3, 5., length(x)); vec3 pc = al * (SUNC * .66 * (1. - occ * .72) * exp(-pl.a * .5 * ins) + AMB * (1. - occ * .25)); pc += al * flash(wp, vec3(0.,1.,0.)) * .6;
  pc *= uDim; o = vec4(mix(pc, sky(normalize(wp - uCam)) * uDim, 1. - exp(-pow(max(length(x) - 14., 0.) * .024, 1.6))), 1.); return; }
#endif
#ifdef NEON
  // black glass, ruled with light; landings send rings through the grid
  vec2 rs = vec2(0.); float lift = 0.;
  for (int i = 0; i < 8; i++) { vec4 r = uRipples[i]; if (r.w <= 0.) continue; vec2 d = x - r.xy; float L = length(d) + .001, f = L - r.z * 2.6, e = exp(-f * f * 2.2) * r.w * exp(-r.z * .9); rs += d / L * cos(f * 7.) * e; lift += e; }
  vec3 Nf = normalize(vec3(-rs.x * .09, 1., -rs.y * .09)); float Fr = .06 + .94 * pow(1. - sat(dot(Nf, V)), 4.);
  vec3 Rf = reflect(-V, Nf), rf = sky(vec3(Rf.x, abs(Rf.y) + .02, Rf.z));
  if (uMirrorOn > .5) { vec2 muv = gl_FragCoord.xy / uRes + Nf.xz * vec2(.45, .75); rf = texture(uMirror, clamp(muv, .002, .998)).rgb / max(uDim, .05); }
  const vec2 M = vec2(-.3872,-.9220); vec2 q = vec2(dot(x, vec2(-M.y, M.x)), dot(x, M)) + rs * .16; q.y += uScroll; q /= 1.4;
  vec2 dq = fwidth(q), gd = abs(fract(q) - .5); gd = .5 - gd; float rr = length(x);
  vec2 core = smoothstep(dq * 1.2 + .012, vec2(0.), gd) * min(vec2(1.), .05 / dq), halo = exp(-gd * 13.) * .16;
  float ln = max(core.x, core.y) + halo.x + halo.y; vec3 gc = mix(vec3(1.25,.10,.85), vec3(.25,.28,1.6), smoothstep(4., 16., rr) * (1. - .8 * pow(sat(dot(x / (rr + .01), M)), 3.)));
  vec4 blf = boardLight(x); float insf = smoothstep(7.3, 5., rr);
  vec3 cf = vec3(.008,.004,.022) + blf.rgb * .16 * insf; cf = mix(cf, rf, min(Fr * .8 + .13, .62));
  cf += gc * ln * mix(.45, 1., smoothstep(5.5, 13., rr)) * (.60 + .40 * uBeat + lift * 1.4) * mix(1., .55, uNight); cf += flash(wp, Nf) * .05;
  cf *= uDim; o = vec4(mix(cf, sky(normalize(wp - uCam)) * uDim, 1. - exp(-pow(max(rr - 12., 0.) * .028, 1.6))), 1.); return;
#endif
  vec2 s = (texture(uNoise, x * .045 + uTime * vec2(.006,.004)).gb - .5) * .9 + (texture(uNoise, x * .13 - uTime * vec2(.009,-.006)).gb - .5) * .5;
  float crest = 0.;
  for (int i = 0; i < 8; i++) { vec4 r = uRipples[i]; if (r.w <= 0.) continue; vec2 d = x - r.xy; float L = length(d) + .001, f = L - r.z * 2.6, e = exp(-f * f * 2.2) * r.w * exp(-r.z * .9); s += d / L * cos(f * 7.) * e * .55; crest += e * .3; }
  vec3 N = normalize(vec3(-s.x * .16, 1., -s.y * .16)); float F = .03 + .97 * pow(1. - sat(dot(N, V)), 4.);
  vec3 R = reflect(-V, N); vec3 refl = env(vec3(R.x, abs(R.y) + .02, R.z), 2.) * .8;
  if (uMirrorOn > .5) { vec2 uv = gl_FragCoord.xy / uRes; uv += N.xz * vec2(.45, .75); refl = texture(uMirror, clamp(uv, .002, .998)).rgb / max(uDim, .05); }
  vec4 bl = boardLight(x + N.xz * 1.5); float inside = smoothstep(7.3, 5., length(x));
  vec3 deep = vec3(.006,.030,.036) + vec3(.010,.055,.055) * exp(-length(x) * .10);
  vec3 c = deep + (bl.rgb * .30 * inside) * vec3(.5,1.,1.) + deep * flash(wp, N) * 20.;
  c = mix(c, refl, clamp(F * 1.5 + .10, 0., 1.));
  vec3 H = normalize(V + SUN); c += SUNC * pow(sat(dot(normalize(vec3(-s.x * .16, 1., -s.y * .16) + (texture(uNoise, x * .5 + uTime * .015).gbr - .5) * vec3(.22,0.,.22)), H)), 420.) * .10 * smoothstep(2., 9., length(x)) + SUNC * vec3(1.,.8,.6) * .012 * pow(sat(dot(N, H)), 60.) + crest * vec3(.05,.09,.10);
  c *= uDim; o = vec4(mix(c, fog(c, wp), .35 * smoothstep(55., 12., length(x))), 1.);
}`;

export const BACK_FS = `${HEAD}${COMMON}
in vec2 uv; uniform mat4 uInv; out vec4 o;
float h1(float n){ return fract(sin(n * 91.345) * 47453.5453); }
void main(){
  vec4 p = uInv * vec4(uv * 2. - 1., 1., 1.); vec3 d = normalize(p.xyz / p.w - uCam);
#ifdef PAPER
  { vec3 c = sky(d); const vec2 M = vec2(-.3872,-.9220); vec2 h2 = normalize(d.xz + 1e-5); float az = atan(h2.x * -M.y + h2.y * M.x, dot(h2, M)), y = d.y, aw = fwidth(y) + .0008; vec3 lit = mix(vec3(1.), vec3(.13,.18,.42), uNight);
    c *= .94 + .12 * texture(uNoise, vec2(az, y) * 1.7).a; float star = smoothstep(.80, .84, texture(uNoise, vec2(az, y) * 2.6).a) * smoothstep(.12, .3, y); c += vec3(.9,.8,.5) * star * uNight * .7;
    // the sun: a disc on a wheel of rays that slowly turns (someone is pulling the tab)
    vec2 s = vec2(az + .06, y - .150); float r = length(s) / .088, an = atan(s.y, s.x); float ray = smoothstep(.44, .50, abs(fract(an * 2.5465 + uTime * .02) - .5) * 1.9 * (.55 + .2 * r)) ; ray = 1. - ray;
    float wheel = smoothstep(2.35, 2.32, r + .10 * cos(an * 16. + uTime * .1257)); float dropS = smoothstep(2.6, 2.1, length(s + vec2(-.012, .014)) / .088); c *= 1. - .22 * dropS * (1. - wheel);
    c = mix(c, mix(vec3(.96,.74,.40), vec3(.97,.60,.24), ray) * mix(vec3(1.), vec3(.20,.24,.44), uNight), wheel * .92); c *= 1. - .30 * smoothstep(1.35, .95, length(s + vec2(-.008, .010)) / .088) * step(1., r);
    c = mix(c, mix(vec3(1.0,.40,.15), vec3(.95,.93,.80), uNight) * (.92 + .14 * texture(uNoise, s * 6.).a), smoothstep(1. + aw * 12., 1. - aw * 12., r));
    // ranges of hills, each its own sheet with a shadow behind it
    for (int i = 0; i < 4; i++) { float fi = float(i), a2 = az * (3.1 + fi * .9) + fi * 2.7; float ridge = .098 - fi * .026 + (.030 - fi * .004) * (sin(a2) + .55 * sin(a2 * 2.3 + fi) + .22 * sin(a2 * 5.1)) * smoothstep(-.02, .35, abs(az + .06) + .02 * fi);
      vec3 hc = i == 0 ? vec3(.62,.72,.66) : i == 1 ? vec3(.36,.60,.58) : i == 2 ? vec3(.88,.55,.36) : vec3(.20,.44,.44); c *= 1. - .30 * smoothstep(ridge + .020, ridge - .004, y); float in_ = smoothstep(ridge + aw, ridge - aw, y); hc = mix(hc, vec3(.96,.92,.82), smoothstep(aw * 2.6 + .0015, 0., ridge - y) * .7);
      c = mix(c, hc * lit * (.92 + .14 * texture(uNoise, vec2(az * 2. + fi, y * 2.)).a), in_); }
    // clouds on strings
    for (int i = 0; i < 6; i++) { float fi = float(i); vec2 q = vec2(az - (-1.35 + fi * .52 + .1 * sin(fi * 7.)), y - (.30 + .07 * sin(fi * 2.6) + .006 * sin(uTime * .7 + fi * 2.))); if (abs(q.x) > .2) continue; float z = .8 + .35 * fract(fi * .37);
      #define PUFF(P) min(min(length(P) - .046 * z, length((P) - vec2(.055, -.012) * z) - .032 * z), max(min(length((P) + vec2(.055, .014) * z) - .030 * z, max(abs((P).x) - .06 * z, abs((P).y + .028 * z) - .016 * z)), -.1))
      c = mix(c, vec3(.35,.28,.22) * lit, smoothstep(.0012 + aw, .0004, abs(q.x)) * step(0., q.y) * .5); c *= 1. - .26 * smoothstep(.014, -.008, PUFF(q + vec2(-.008, .012))); float m = PUFF(q); c = mix(c, vec3(.97,.94,.86) * lit * (.93 + .12 * texture(uNoise, q * 5.).a), smoothstep(aw, -aw, m)); }
    if (y < 0.) c = sky(d); o = vec4(c * uDim, 1.); return; }
#endif
#ifdef NEON
  { vec3 c = sky(d); vec2 h2 = normalize(d.xz + 1e-5); const vec2 M = vec2(-.3872,-.9220); float az = atan(h2.x * -M.y + h2.y * M.x, dot(h2, M)), y = d.y;
    float st = pow(texture(uNoise, vec2(az * .8, d.y) * 4.1).a, 24.) * 14.; c += mix(vec3(1.,.75,1.), vec3(.6,.9,1.), h1(floor(az * 20.))) * st * smoothstep(.16, .42, abs(y)) * (.7 + .3 * sin(uTime * 1.7 + az * 40.));
    // the sun: sliced by thicker and thicker bands as it sinks
    vec2 s = vec2(az + .06, y - .098) / .132; float r = length(s), aa = fwidth(r) + .002, k = s.y * 4.6 - .3, cut = clamp(.10 - s.y * .42, 0., .8), fk = fwidth(k) + .001;
    float slit = s.y < .28 ? smoothstep(cut - fk, cut + fk, fract(k)) * smoothstep(1., 1. - fk * 2., fract(k)) : 1.;
    vec3 sun = mix(vec3(1.9,.05,.75), vec3(2.6,.78,.10), smoothstep(-.8, .8, s.y)); c += vec3(1.1,.16,.55) * exp(-max(r - .9, 0.) * 3.2) * .30 * mix(1., .5, uNight);
    c = mix(c, sun * mix(1., .55, uNight), smoothstep(1. + aa, 1. - aa, r) * slit);
    // far mountains: folded paper with lit creases
    float mx = az * 7.5, mi = floor(mx), mf = fract(mx), a = h1(mi), b = h1(mi + 1.), low = smoothstep(.10, .55, abs(az + .06)); float ridge = (.014 + .085 * mix(a, b, mf)) * (.25 + .75 * low);
    float wy = fwidth(y) + .0006; float in_ = smoothstep(ridge + wy, ridge - wy, y) * step(-.001, y);
    vec3 rock = mix(vec3(.05,.008,.11), vec3(.16,.02,.24), step(b, a)) * (.5 + y * 7.); rock += vec3(.35,.10,.9) * smoothstep(wy * 1.6, 0., abs(fract(mx + y * 9.) - .5) * .012) * .35;
    c = mix(c, rock, in_); c += vec3(.25,.95,1.5) * smoothstep(wy * 2.2, 0., abs(y - ridge)) * .8 * step(0., y);
    o = vec4(c * uDim, 1.); return; }
#endif
  // looking out through the cave mouth at the end of the day
  vec3 m = normalize(vec3(-.42, 0., -1.)), rt = normalize(cross(m, vec3(0.,1.,0.))); float f = dot(d, m), x = dot(d, rt), y = abs(d.y);
  vec3 dusk = mix(vec3(1.35,.62,.26), vec3(.92,.30,.30), smoothstep(.0, .13, y)); dusk = mix(dusk, vec3(.30,.17,.38), smoothstep(.09, .28, y)); dusk = mix(dusk, vec3(.05,.10,.24), smoothstep(.24, .52, y));
  float cl = texture(uNoise, vec2(x * .42 + uTime * .0012, y * 2.1)).r * .65 + texture(uNoise, vec2(x * 1.1 - uTime * .002, y * 5.2 + .3)).r * .35;
  float bank = smoothstep(.50, .72, cl) * smoothstep(-.02, .06, y); vec2 sp = vec2(x + .10, y - .055); float sd = length(sp);
  dusk = mix(dusk, mix(vec3(.34,.13,.24), vec3(1.7,.72,.42), smoothstep(.42, .0, sd)), bank * .75);
  dusk += vec3(1.5,.75,.32) * exp(-sd * 7.) * .8 + vec3(5.,3.6,2.2) * smoothstep(.040, .032, sd) * (1. - bank * .6) * step(0., d.y);
  dusk = mix(dusk, dusk * vec3(.035,.06,.16) + vec3(.008,.012,.034), uNight);
  float star = pow(texture(uNoise, vec2(x, y) * 5.3).a, 22.) * 9.; dusk += vec3(.8,.9,1.) * star * max(smoothstep(.25, .5, y), uNight);
  // the roof: hanging columns, broken off at different lengths, their ends catching the light
  float s1 = x * 26., k = floor(s1), fr = fract(s1), s2 = x * 15. + .4, k2 = floor(s2);
  float arch = .50 - .62 * x * x - .30 * x * x * x * x * 4.; float e1 = arch - .10 * h1(k + 3.) - .05 * step(.6, h1(k + 40.)), e2 = arch + .07 - .10 * h1(k2 + 11.);
  float w = fwidth(y) + .0008; float hang = smoothstep(e1 - w, e1 + w, y), far = smoothstep(e2 - .05 - w, e2 - .05 + w, y);
  vec3 rock = mix(vec3(.004,.010,.016), vec3(.016,.030,.040), h1(k + 9.) * smoothstep(0., .25, fr) * smoothstep(1., .75, fr)) * exp(-(y - e1) * 2.);
  rock += vec3(.55,.24,.13) * exp(-(y - e1) * 34.) * .55 + vec3(.40,.16,.12) * smoothstep(.14, .0, fr) * exp(-(y - e1) * 7.) * step(x, .4) * .35;
  vec3 c = mix(dusk, mix(vec3(.20,.10,.13), vec3(.03,.03,.05), sat((y - e2 + .05) * 6.)), far); c = mix(c, rock, hang);
  vec3 g = sky(d); c = mix(g, c, smoothstep(.45, .72, f) * 1.); if (d.y < 0.) c = mix(c * .82, g, smoothstep(.0, .12, y)); c = mix(c, max(c, g), .35);
  o = vec4(c * uDim, 1.);
}`;

// ---------------------------------------------------------------- light you can see: sparks, bolts, beams, shafts
export const GLOW_VS = `${HEAD}${COMMON}
layout(location=0) in vec2 aQ; layout(location=4) in vec4 iA; layout(location=5) in vec4 iB; layout(location=6) in vec4 iC;
// a capsule from A to B: iA: a, width · iB: b, softness · iC: colour, kind
out vec2 q; flat out vec4 col; flat out float asp; flat out float soft; uniform float uLate;
void main(){
  if ((iC.w > 7.) != (uLate > .5)) { gl_Position = vec4(2., 2., 2., 1.); return; } // (the hole bends most light; its jets are drawn afterwards, straight)
  vec3 a = AT(iA.xyz), b = AT(iB.xyz), m = (a + b) * .5, ax = b - a; float L = length(ax); vec3 V = normalize(uCam - m);
  vec3 u = L > 1e-4 ? ax / L : normalize(cross(vec3(0,1,0), V)); vec3 s = cross(u, V); float sl = length(s);
  if (sl < .05) { u = normalize(cross(vec3(0,1,0), V)); s = cross(V, u); L = 0.; } else s /= sl;
  if (L < 1e-4) s = normalize(cross(V, u));
  float w = iA.w; q = vec2(aQ.x * (L * .5 + w), aQ.y * w) / w; asp = L * .5 / w; col = vec4(iC.rgb, mod(iC.w, 8.)); soft = iB.w;
  gl_Position = uVP * vec4(m + u * aQ.x * (L * .5 + w) + s * aQ.y * w, 1.);
}`;
export const GLOW_FS = `${HEAD}
in vec2 q; flat in vec4 col; flat in float asp; flat in float soft; out vec4 o;
void main(){
#ifdef PAPER
  if (col.w < 1.5) { // light can't glow on a bright page, so it becomes cut strips and dots that shrink away
    float mx = max(col.r, max(col.g, col.b)), rad = .56 * sqrt(clamp(mx * 1.1, 0., 1.)), dd = length(vec2(max(abs(q.x) - asp, 0.), q.y)), aw = fwidth(dd) + .01; vec3 k = col.rgb / max(mx, 1.); k = clamp(mix(vec3(dot(k, vec3(.3,.6,.1))), k, 1.25), 0., 1.); if (min(k.r, min(k.g, k.b)) > .55) k = vec3(.98,.72,.16);
    float cv = smoothstep(rad + aw, rad - aw, dd) * step(.03, mx); o = vec4(k * .92 * cv, cv); return; }
#endif
  if (col.w > 2.5) { // a star's corona: rays that lengthen and shrink (soft carries the seed and the time)
    float r = length(q), a = atan(q.y, q.x), t = soft; if (r > 1.) discard; float n = sin(a * 3. + t) * .35 + sin(a * 7. - t * 1.7) * .28 + sin(a * 13. + t * 2.3) * .20 + sin(a * 23. - t * 1.1) * .17, x = max(r - .46, 0.) / .54;
    float g = exp(-x * (5.6 - 2.8 * n)) * (1. - x) * smoothstep(.36, .50, r); 
    o = vec4(col.rgb * mix(vec3(1.), col.rgb, .5) * g * 1.7, 0.); return; }
  if (col.w > 1.5) { // a shaft of light: soft across, fading along
    float x = q.x / (asp + 1.); o = vec4(col.rgb * pow(1. - min(abs(q.y), 1.), 1.7) * smoothstep(-1., -.2, x) * smoothstep(1., .3, x), 0.); return; }
  float d = length(vec2(max(abs(q.x) - asp, 0.), q.y));
  float g = max(1. - d, 0.);
#ifdef WILD
  { float mx = max(col.r, max(col.g, col.b)), v = 1. - exp(-mx * (g * g * .55 + smoothstep(.34, .10, d) * soft * .9)); vec3 k = col.rgb / max(mx, .001); o = vec4((k * 1.25 + .10) * v, v * .72); return; } // by daylight, light has to cover what's behind it or it only looks white
#endif
  o = vec4(col.rgb * (g * g * .6 + smoothstep(.34, .10, d) * soft), 0.);
}`;
// small solid drops of jelly (sphere impostors)
export const DROP_VS = `${HEAD}${COMMON}
layout(location=0) in vec2 aQ; layout(location=4) in vec4 iA; layout(location=5) in vec4 iB; out vec2 q; out vec3 wp; flat out vec4 col; flat out vec3 X; flat out vec3 Y; flat out vec3 Z;
void main(){ Z = normalize(uCam - iA.xyz); X = normalize(cross(vec3(0,1,0), Z)); Y = cross(Z, X); q = aQ; col = iB; wp = iA.xyz + (X * aQ.x + Y * aQ.y) * iA.w; gl_Position = uVP * vec4(wp, 1.); }`;
export const DROP_FS = `${HEAD}${COMMON}
in vec2 q; in vec3 wp; flat in vec4 col; flat in vec3 X; flat in vec3 Y; flat in vec3 Z; out vec4 o;
void main(){ float r = dot(q, q); if (r > 1.) discard; float z = sqrt(1. - r); vec3 N = X * q.x + Y * q.y + Z * z, R = reflect(-Z, N);
  vec3 c = col.rgb * (SUNC * (.12 + .35 * pow(sat(dot(-Z, SUN) * .5 + .5), 2.) + .3 * sat(-dot(N, SUN) * .5 + .3)) + env(N, 5.));
#ifdef NEON
  c = env(R, 1.) * col.rgb * .7 + col.rgb * vec3(.10,.22,.38) + vec3(.04,.5,.9) * pow(1. - z, 2.);
#endif
  c += env(R, 1.) * (.04 + .8 * pow(1. - z, 4.)) + SUNC * pow(sat(dot(N, normalize(Z + SUN))), 120.) * 3.; o = vec4(fog(c * uDim, wp), smoothstep(1., .8, r)); }`;

// ---------------------------------------------------------------- finishing
export const DOWN_FS = `${HEAD}
in vec2 uv; uniform sampler2D uTex; uniform vec2 uPx; uniform float uFirst; out vec4 o;
vec3 s(float x, float y){ vec3 c = texture(uTex, uv + vec2(x, y) * uPx).rgb; return uFirst > .5 ? min(c, vec3(24.)) : c; }
float w(vec3 c){ return uFirst > .5 ? 1. / (1. + max(c.r, max(c.g, c.b)) * .6) : 1.; }
void main(){ // 13 taps in five boxes, weighted on the first pass so single hot pixels don't flicker
  vec3 a=s(-2.,2.),b=s(0.,2.),c=s(2.,2.),d=s(-2.,0.),e=s(0.,0.),f=s(2.,0.),g=s(-2.,-2.),h=s(0.,-2.),i=s(2.,-2.),j=s(-1.,1.),k=s(1.,1.),l=s(-1.,-1.),m=s(1.,-1.);
  vec3 A=(j+k+l+m)*.25,B=(a+b+d+e)*.25,C=(b+c+e+f)*.25,D=(d+e+g+h)*.25,E=(e+f+h+i)*.25;
  float wa=w(A)*.5,wb=w(B)*.125,wc=w(C)*.125,wd=w(D)*.125,we=w(E)*.125; o = vec4((A*wa+B*wb+C*wc+D*wd+E*we)/(wa+wb+wc+wd+we), 1.); }`;
export const UP_FS = `${HEAD}
in vec2 uv; uniform sampler2D uTex, uBase; uniform vec2 uPx; uniform float uMix; out vec4 o;
void main(){ vec3 c = vec3(0.); for (int y=-1;y<=1;y++) for (int x=-1;x<=1;x++) c += texture(uTex, uv + vec2(x,y) * uPx).rgb * float((2-abs(x))*(2-abs(y))); o = vec4(mix(texture(uBase, uv).rgb, c / 16., uMix), 1.); }`;
export const FINAL_FS = `${HEAD}
in vec2 uv; uniform sampler2D uTex, uBloom, uSoft, uSofter, uDepth; uniform vec2 uRes; uniform float uTime, uFocus, uBlur, uBloomAmt, uVig, uSat, uFade, uSmooth; uniform vec2 uNF; out vec4 o;
// edge smoothing: find which way the edge runs from its diagonal neighbours, then blur along it
vec3 tm(vec2 p){ vec3 c = texture(uTex, p).rgb; return c / (1. + max(c.r, max(c.g, c.b))); }
vec3 edges(vec2 p){
  vec2 px = 1. / vec2(textureSize(uTex, 0)); const vec3 L = vec3(.3,.6,.1); vec3 M = tm(p);
  float nw = dot(tm(p + vec2(-.5,-.5) * px), L), ne = dot(tm(p + vec2(.5,-.5) * px), L), sw = dot(tm(p + vec2(-.5,.5) * px), L), se = dot(tm(p + vec2(.5,.5) * px), L), m = dot(M, L);
  float lo = min(m, min(min(nw, ne), min(sw, se))), hi = max(m, max(max(nw, ne), max(sw, se))); if (hi - lo < max(.012, hi * .07)) return M / max(1. - max(M.r, max(M.g, M.b)), .002);
  vec2 d = vec2(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se)); d = clamp(d / (min(abs(d.x), abs(d.y)) + max((nw + ne + sw + se) * .03, .002)), -7., 7.) * px;
  vec3 a = .5 * (tm(p + d * (1./3. - .5)) + tm(p + d * (2./3. - .5))), b = a * .5 + .25 * (tm(p - d * .5) + tm(p + d * .5)); float lb = dot(b, L); vec3 c = lb < lo || lb > hi ? a : b; return c / max(1. - max(c.r, max(c.g, c.b)), .002);
}
float lin(float z){ return 2. * uNF.x * uNF.y / (uNF.y + uNF.x - (z * 2. - 1.) * (uNF.y - uNF.x)); }
vec3 curve(vec3 x){ x *= .82; vec3 a = x * (2.51 * x + .03), b = x * (2.43 * x + .59) + .14; return clamp(a / b, 0., 1.); }
void main(){
  vec2 c = uv - .5; float r2 = dot(c, c);
  vec3 col = uSmooth > .5 ? edges(uv) : texture(uTex, uv).rgb;
  float z = lin(texture(uDepth, uv).r), coc = clamp((abs(z - uFocus) / z - .02) * uBlur, 0., 1.);
#ifdef COSMOS
  if (texture(uDepth, uv).r > .99995) coc = 0.; // stars stay sharp
#endif
  col = mix(col, texture(uSoft, uv).rgb, smoothstep(.0, .35, coc)); col = mix(col, texture(uSofter, uv).rgb, smoothstep(.35, 1., coc));
  if (uSmooth < .5) { vec2 ca = c * r2 * .012; col.r = mix(col.r, texture(uTex, uv - ca).r, 1. - coc); col.b = mix(col.b, texture(uTex, uv + ca).b, 1. - coc); }
  col = mix(col, texture(uBloom, uv).rgb, uBloomAmt);
  col *= 1. - uVig * smoothstep(.12, .85, r2 * 1.7);
  // grade: cool shadows, warm lights
  float l = dot(col, vec3(.2126,.7152,.0722)); col = mix(vec3(l), col, uSat); 
#ifdef WILD
  col *= mix(vec3(.97,.99,1.06), vec3(1.03,1.,.96), smoothstep(0., .6, l));
#elif defined(PAPER)
  col = mix(col, col * col * (3. - 2. * min(col, 1.)), .42); col *= vec3(1.02,1.,.97); col *= .985 + .03 * fract(sin(dot(floor(gl_FragCoord.xy * .7), vec2(41.3, 289.1))) * 43758.5);
#elif defined(NEON)
  col *= mix(vec3(1.02,.90,1.22), vec3(1.05,.98,1.02), smoothstep(0., .5, l)); col *= 1. - .045 * (.5 + .5 * sin(gl_FragCoord.y * 6.2832 * 260. / uRes.y));
#else
  col *= mix(vec3(.90,1.02,1.12), vec3(1.05,1.,.95), smoothstep(0., .5, l));
#endif

  col = curve(col * .92); col = pow(col, vec3(1. / 2.2));
  float g = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61., vec2(12.9898, 78.233))) * 43758.5453) - .5; col += g * .016;
  o = vec4(col * uFade, 1.);
}`;
