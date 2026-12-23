// Ringfall's own shaders: a black hole, the rings turning round it, and the suns on them.
// (The voids share the jelly's ray marcher, and the rest of the finishing is common to every theme.)
// The hole sits at the origin; uHole is its Schwarzschild radius, in board cells.
import { HEAD, COMMON } from './shaders.js';

// ---------------------------------------------------------------- deep space, baked to a cube map
export const ENV_FS = `${HEAD}
in vec2 uv; uniform int uFace; out vec4 o;
float h(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f); return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+1.),f.x),f.y),f.z); }
float fbm(vec3 p){ float s = 0., a = .5; for (int i = 0; i < 6; i++) { s += a * vn(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
void main(){
  vec2 p = uv * 2. - 1.; vec3 d;
  if (uFace == 0) d = vec3(1., -p.y, -p.x); else if (uFace == 1) d = vec3(-1., -p.y, p.x); else if (uFace == 2) d = vec3(p.x, 1., p.y); else if (uFace == 3) d = vec3(p.x, -1., -p.y); else if (uFace == 4) d = vec3(p.x, -p.y, 1.); else d = vec3(-p.x, -p.y, -1.);
  d = normalize(d);
  vec3 w = vec3(fbm(d * 1.7 + 3.), fbm(d * 1.7 + 11.), fbm(d * 1.7 + 23.)) - .5;
  float gas = fbm(d * 2.3 + w * 2.2 + 5.), dust = fbm(d * 3.4 + w * 3.0 + 40.), fine = fbm(d * 9. + w * 4.);
  float band = exp(-pow(dot(d, normalize(vec3(.34, .80, -.50))) + w.x * .35, 2.) * 7.);    // the plane of the home galaxy
  float g = smoothstep(.40, .80, gas) * (.25 + band), lane = smoothstep(.44, .66, dust);
  vec3 c = vec3(.0030,.0045,.0085);
  c += mix(vec3(.010,.085,.095), vec3(.020,.045,.10), w.y + .5) * g * 1.5;                    // oxygen: teal
  c += vec3(.36,.115,.035) * pow(smoothstep(.46, .82, gas), 2.2) * (.2 + band) * 1.6 * (.5 + fine);     // hydrogen: rust and gold
  c += vec3(.55,.36,.20) * pow(band, 3.) * .10 * (.4 + fine * 1.2);
  c *= 1. - .82 * lane * (.35 + .65 * band);
  vec3 sd = vec3(-.4862,.6564,-.5767); float m = max(dot(d, sd), 0.);                         // the companion star that lights the rings
  c += vec3(.55,.70,1.1) * (pow(m, 900.) * 26. + pow(m, 60.) * .22 + pow(m, 8.) * .035);
  o = vec4(c, 1.);
}`;

export const BACK_FS = `${HEAD}${COMMON}
in vec2 uv; uniform mat4 uInv; out vec4 o;
void main(){ vec4 p = uInv * vec4(uv * 2. - 1., 1., 1.); o = vec4(sky(normalize(p.xyz / p.w - uCam)) * uDim, 1.); }`;

// ---------------------------------------------------------------- how things fall
// Nearer parts go first, so whatever is falling is drawn out into a stream and wound around the hole.
const FALL = `
vec2 plunge(float r0, float inner, float f, float dir){ // new radius, extra angle
  float s = clamp(f * 1.55 - .55 * clamp(r0 - inner, 0., 1.), 0., .9995); return vec2(r0 * pow(1. - s, .60) + .015, dir * 1.7 * (1. / sqrt(1. - s * .985) - 1.)); }`;

// ---------------------------------------------------------------- ring tiles
export const COLUMN_VS = `${HEAD}${COMMON}${FALL}
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in float aI;
layout(location=4) in vec4 iA; layout(location=5) in vec4 iB; layout(location=6) in vec4 iC;
// aP: across the arc, height, outward (each -1..1) · aI: how far in from the edge · iA: angle, spin, top, ring + fall
out vec3 wp; out vec3 N; out vec4 tl; out float rad; flat out vec4 tint; flat out vec4 mark; flat out vec4 inst;
void main(){
  float ring = floor(iA.w), f = fract(iA.w), R = ring < .5 ? 0. : ring + .55, w = ring < .5 ? 3.14159 : 3.14159265 / (6. * ring);
  const float G = .030; float r0 = ring < .5 ? (aP.z * .5 + .5) * .44 : R + aP.z * (.5 - G - aI);
  float half_ = max(w - (G + aI) / max(r0, .1), 0.), a = iA.x + aP.x * half_, y = iA.z + aP.y;
  tl = vec4((1. - abs(aP.x)) * max(w * r0 - G, 0.), (1. - abs(aP.z)) * (.5 - G), aP.x * w * r0, aP.z); if (ring < .5) tl.xy = vec2(9., .44 - r0);
  inst = vec4(ring, f, iA.y, 0.); rad = r0;
  vec2 pl = vec2(r0, 0.); if (f > 0.) { pl = plunge(r0, R - .5, f, iA.y); a += pl.y; y = mix(y, 0., f); }
  vec2 e = vec2(cos(a), sin(a)); wp = vec3(e.x * pl.x, y, e.y * pl.x); N = vec3(e.x * aN.z - e.y * aN.x, aN.y, e.y * aN.z + e.x * aN.x); tint = iB; mark = iC;
  gl_Position = uVP * vec4(wp, 1.); if (iB.w < 0.) gl_Position = vec4(2., 2., 2., 0.);
}`;
export const COLUMN_FS = `${HEAD}${COMMON}
in vec3 wp; in vec3 N; in vec4 tl; in float rad; flat in vec4 tint; flat in vec4 mark; flat in vec4 inst; out vec4 o;
float grain(float r){ return texture(uNoise, vec2(r * 1.37, .31)).a * .55 + texture(uNoise, vec2(r * 4.1, .71)).a * .45; }
void main(){
  vec3 V = normalize(uCam - wp), n = normalize(N); float up = n.y, r = rad, e = min(tl.x, tl.y); vec2 rd = normalize(wp.xz); vec3 out_ = vec3(rd.x, 0., rd.y), T = vec3(-rd.y, 0., rd.x);
  // ice and dust, sorted by its orbit into thousands of ringlets
  float broad = texture(uNoise, vec2(r * .205 + .13, .17)).r, mid = texture(uNoise, vec2(r * .73, .53)).r, g = grain(r), clump = texture(uNoise, vec2(tl.z * .16 + fract(mark.w) * 5., r * .9)).r;
  vec3 al = mix(vec3(.026,.038,.052), vec3(.120,.092,.064), smoothstep(.36, .62, broad * .6 + mid * .4)); al = mix(al, vec3(.165,.155,.145), smoothstep(.56, .70, mid) * .7); al = mix(al, vec3(.105,.040,.026), smoothstep(.60, .40, broad) * smoothstep(.45, .65, clump) * .5);
  al *= .25 + 1.5 * g * g * 1.6; al *= .78 + .44 * clump; float cut = step(up, .3);
  al = mix(al, al * 1.5 + .03, smoothstep(.05, .0, e) * (1. - cut)); if (up > .5) { float k = (grain(r + .012) - grain(r - .012)) * 2.4 * smoothstep(9., 3., length(fwidth(wp.xz)) * 300.); n = normalize(n - out_ * k); }
  vec4 bl = boardLight(wp.xz); float sh = exp(-bl.a * 1.15), w = max(tint.w, 0.);
  vec3 c = al * (SUNC * sat(dot(n, SUN)) * sh + env(n, 5.) * 4. + vec3(.05,.058,.08)) + al * holeLight(wp, n) * mix(1., sh, .5);
  c += (al + .015) * bl.rgb * 4.4 * (up > .3 ? 1. : .5) + al * flash(wp, n) * 3.;
  // grooves: light smears across them, as it does on a record
  if (up > .5) { vec3 H = normalize(SUN + V), L2 = normalize(vec3(0., .5, 0.) - wp), H2 = normalize(L2 + V); float a1 = dot(T, H), a2 = dot(T, H2); c += SUNC * pow(max(1. - a1 * a1, 0.), 90.) * .20 * g * sh * sat(dot(n, H)) + vec3(1.,.55,.24) * (1. + 2. * uFeed) * pow(max(1. - a2 * a2, 0.), 60.) * .85 * g * sat(dot(n, H2)) / (1. + r * r * .35); }
  if (up > .3) {
    float seam = smoothstep(.026, .0, abs(e - .085)), inn = smoothstep(.07, .10, e);
    c += vec3(.55,.70,.95) * .050 * smoothstep(.016, .0, abs(e - .085)) * (1. - sat(w));
    c = mix(c, c * (.26 + tint.rgb * 1.25), .82 * w * inn); c += tint.rgb * w * (seam * .85 + .040 * inn);
    // which way the ring is about to go: chevrons running along its outer edge
    float urge = abs(mark.z); if (urge > .01) { float x = tl.z * sign(mark.z), y = abs(tl.w - .74) * .47, k = fract((x + y * .8) / .30 - uTime * .55), aw = fwidth(x) / .30 + .02; float ch = smoothstep(.0, aw, k) * smoothstep(.24 + aw, .24, k) * smoothstep(.055, .045, y) * smoothstep(.05, .12, tl.x); c += vec3(1.,.86,.62) * ch * urge * .60; }
    float kind = floor(mark.x), s = fract(mark.x) * 1.01, pulse = .5 + .5 * sin(uTime * 3.4 - e * 9.);
    if (s > .01) {
      vec3 mc = kind < 1.5 ? vec3(1.25,.62,.05) : kind < 2.5 ? vec3(.05,.62,1.2) : kind < 3.5 ? vec3(1.) : kind < 4.5 ? vec3(1.,.40,.75) : vec3(.6,.75,.8); vec2 q = vec2(tl.z, tl.w * .47); float d = length(q), ring = smoothstep(.030, .012, abs(e - .085)), dt = kind < 1.5 ? smoothstep(.110, .085, d) : smoothstep(.024, .010, abs(d - .10));
      float amt = kind > 4.5 ? ring * .45 : kind > 2.5 ? ring * 1.7 + .10 * inn * pulse : ring * 1.05 + dt * 1.4 * (1. - w) + .16 * inn * (.4 + .6 * pulse); c += mc * amt * s * (1. + mark.y * 1.6); }
  } else c += tint.rgb * w * .10 * smoothstep(.0, -.16, wp.y);
  // a ring about to go: it heats, and cracks run through it
  float hot = floor(mark.w) / 8. + inst.y; if (hot > .01) { float cr = abs(texture(uNoise, vec2(tl.z, r) * .42 + inst.x).r - .5) + abs(texture(uNoise, vec2(tl.z, r) * 1.3).r - .5) * .35; float glow = smoothstep(.05 * hot + .012, .0, cr) + .20 * smoothstep(.10, .0, tl.y) ; c += vec3(2.8,.60,.12) * glow * hot * (.75 + .35 * sin(uTime * 5. + fract(mark.w) * 6.)); c += vec3(1.5,.5,.14) * inst.y * .8; }
  o = vec4(fog(c * uDim, wp), 1.);
}`;

// ---------------------------------------------------------------- loose rock, further out, each piece on its own orbit
export const ROCK_VS = `${HEAD}${COMMON}
layout(location=0) in vec3 aP; layout(location=4) in vec4 iA; layout(location=5) in vec4 iB; out vec3 wp; flat out vec4 col;
float h(vec3 p){ return fract(sin(dot(p, vec3(12.99,78.23,37.72))) * 43758.5453); }
void main(){ // iA: orbit radius, starting angle, height, size · iB: tumble axis seed, shade
  float a = iA.y + uTime * .95 * pow(iA.x, -1.5), t = uTime * (.2 + .5 * iB.x) + iB.x * 40., c = cos(t), s = sin(t), c2 = cos(iB.x * 9.), s2 = sin(iB.x * 9.);
  vec3 p = aP * (.62 + .75 * h(floor(aP * 7.) + iB.x)); p.xy = mat2(c, s, -s, c) * p.xy; p.yz = mat2(c2, s2, -s2, c2) * p.yz;
  wp = vec3(cos(a) * iA.x, iA.z + .03 * sin(uTime * .3 + iB.x * 50.), sin(a) * iA.x) + p * iA.w; col = iB; gl_Position = uVP * vec4(wp, 1.); }`;
export const ROCK_FS = `${HEAD}${COMMON}
in vec3 wp; flat in vec4 col; out vec4 o;
void main(){ vec3 n = normalize(cross(dFdx(wp), dFdy(wp))), V = normalize(uCam - wp); if (dot(n, V) < 0.) n = -n; vec3 al = mix(vec3(.10,.085,.075), vec3(.32,.30,.28), col.y); al *= .8 + .4 * texture(uNoise, wp.xz * .9 + wp.y).a;
  vec3 c = al * (SUNC * sat(dot(n, SUN)) * 1.1 + env(n, 5.) * 4. + holeLight(wp, n) * 1.6 + vec3(.012,.014,.02)) + al * flash(wp, n) * 2.; o = vec4(c * uDim, 1.); }`;

// ---------------------------------------------------------------- the dust between them: a sheet of ringlets, thin enough to see through
export const WATER_VS = `${HEAD}${COMMON}
layout(location=0) in vec2 aQ; out vec3 wp; void main(){ wp = vec3(aQ.x * 19., -.22, aQ.y * 19.); gl_Position = uVP * vec4(wp, 1.); }`;
export const WATER_FS = `${HEAD}${COMMON}
uniform vec4 uRipples[8]; in vec3 wp; out vec4 o;
void main(){
  float r = length(wp.xz); if (r < 5.2 || r > 18.5) discard; vec3 V = normalize(uCam - wp); vec2 rd = wp.xz / r;
  float push = 0.; for (int i = 0; i < 8; i++) { vec4 q = uRipples[i]; if (q.w <= 0.) continue; float f = length(wp.xz - q.xy) - q.z * 2.6; push += exp(-f * f * 1.6) * q.w * exp(-q.z * .6); } // landings send a wave out through the rings
  float s = r + push * .10, a = texture(uNoise, vec2(s * .057, .23)).r, b = texture(uNoise, vec2(s * .41, .61)).r, c1 = texture(uNoise, vec2(s * 1.1, .87)).a * .5 + texture(uNoise, vec2(s * 3.1, .37)).a * .5;
  float den = smoothstep(.40, .62, a * .45 + b * .55) * smoothstep(.22, .74, c1) * 1.5 + .10 * c1; den *= smoothstep(5.2, 5.7, r) * smoothstep(18.5, 11., r); den *= 1. - .92 * smoothstep(.34, .20, abs(r - 8.3)); den *= 1. + push * 1.6;
  float ph = atan(wp.z, wp.x) - uTime * .95 * pow(r, -1.5); den *= .82 + .36 * texture(uNoise, vec2(ph * .9549, r * .10)).r; // (.9549 = 6 / 2 pi, so it joins up)
  float slant = 1. / (abs(V.y) + .22); float al = 1. - exp(-den * .55 * slant);
  vec3 col = mix(vec3(.060,.070,.085), vec3(.230,.185,.140), smoothstep(.36, .64, b)); col = mix(col, vec3(.150,.060,.036), smoothstep(.52, .38, a) * .8); float fwd = pow(sat(dot(-V, SUN) * .5 + .5), 6.);
  vec3 L = col * (SUNC * (.62 + 2.2 * fwd) + holeLight(wp, vec3(0.,1.,0.)) * 2.4 + env(vec3(0.,1.,0.), 5.) * 3.) + col * flash(wp, vec3(0.,1.,0.)) * 2.; o = vec4(L * uDim * al, al);
}`;

// ---------------------------------------------------------------- suns
export const CRYSTAL_VS = `${HEAD}${COMMON}
layout(location=0) in vec3 aP; layout(location=4) in vec4 iA; layout(location=5) in vec4 iB; layout(location=6) in vec4 iC; layout(location=7) in vec4 iD;
out vec3 wp; out vec3 sp; out vec3 N; flat out vec4 C; flat out vec4 D; flat out vec4 A; flat out vec3 toStar;
vec3 rot(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main(){ sp = aP; C = iC; D = iD; A = iA; toStar = rot(iB, vec3(1.,0.,0.)); float hh = iD.x * .5; N = rot(iB, normalize(aP * vec3(1., 1. / max(hh, .05), 1.))); wp = iA.xyz + rot(iB, vec3(aP.x, (aP.y + 1.) * hh, aP.z) * iA.w); gl_Position = uVP * vec4(wp, 1.); }`;
export const CRYSTAL_FS = `${HEAD}${COMMON}
in vec3 wp; in vec3 sp; in vec3 N; flat in vec4 C; flat in vec4 D; flat in vec4 A; flat in vec3 toStar; out vec4 o;
float h(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f); return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+1.),f.x),f.y),f.z); }
void main(){
  vec3 n = normalize(N), V = normalize(uCam - wp), p = normalize(sp); float mu = sat(dot(n, V)); vec3 c;
  if (D.y > 50.) { // a star: boiling, darker towards its limb, with spots and bright faculae
    float t = uTime * .20, sd = D.y, ca = cos(uTime * .13 + sd), sa = sin(uTime * .13 + sd); vec3 q = vec3(p.x * ca - p.z * sa, p.y, p.x * sa + p.z * ca) * 1.7 + sd;
    float w1 = vn(q + vec3(0., t, 0.)), w2 = vn(q * 2.1 - vec3(t, 0., t) + w1 * 1.8); vec3 u = q * 3.6 + vec3(w2, w1, w2 - w1) * 2.0; float n1 = vn(u + t * 2.), n2 = vn(u * 2.7 - t * 3.), heat = n1 * .36 + n2 * .26 + w2 * .42, vein = pow(1. - abs(2. * vn(u * 1.7 - t) - 1.), 3.);
    vec3 deep = C.rgb * C.rgb * vec3(1.,.42,.45), hot = mix(C.rgb, vec3(1.,.88,.62), .45), other = mix(C.rgb, C.rgb * vec3(1.,.45,.55) + vec3(.05,.0,.06), .8);                // two gases, so no star is one colour
    c = mix(deep * .75, mix(C.rgb, other, smoothstep(.42, .70, w1)) * 1.25, smoothstep(.18, .66, heat)); c += hot * (vein * .28 + smoothstep(.66, .92, heat) * 1.3); c *= 1. - .70 * smoothstep(.80, .90, vn(q * 1.3 + 9.));
    float limb = 1. - mu; c *= mix(1.30, .60, limb * limb); c += hot * pow(mu, 5.) * .30; c += deep * pow(limb, 2.6) * 3.6;                                  // and the thin red skin around it
    c *= (.86 + .20 * uBeat) * (.55 + min(C.w * 2.4, .45) + max(C.w - .19, 0.) * 1.6); c += hot * max(C.w - .5, 0.) * .5;
  } else if (D.z > .4) { // a small world, lit by its star
    float bands = vn(vec3(p.y * 5. + D.y, vn(p * 2.4 + D.y) * 1.6, D.y * 3.)); vec3 al = mix(C.rgb * .55, mix(C.rgb, vec3(.9), .5), bands);
    c = al * (holeLight(wp, n) + SUNC * sat(dot(n, SUN)) * .8 + vec3(1.6,1.0,.6) * sat(dot(n, toStar) * .85 + .15) + .02) + vec3(.35,.55,.95) * pow(1. - mu, 3.) * .35; c += al * C.w;
  } else { float k = vn(p * 3.1 + D.y); c = C.rgb * C.rgb * mix(.30, 2.4, smoothstep(.40, .75, k + C.w * .3)); c += C.rgb * C.w * 1.2; } // embers
  c += C.rgb * flash(wp, n) * .5; o = vec4(fog(c * uDim, wp), 1.);
}`;

// ---------------------------------------------------------------- the black hole
// For every pixel near it, a ray of light is followed backwards through curved space: x'' = -3/2 rs h^2 x / r^5,
// which is exactly the path light takes round a hole that isn't spinning. Whatever the ray meets is what
// you see there: the glowing disc (perhaps more than once), a tile or a piece from behind, the sky, or nothing.
export const LENS_FS = `${HEAD}${COMMON}
in vec2 uv; uniform sampler2D uTex, uDepth; uniform mat4 uInv; uniform float uReach, uInner; uniform int uSteps; out vec4 o;
vec3 heat(float t){ vec3 c = mix(vec3(1.6,.16,.015), vec3(2.0,.72,.16), smoothstep(.15, .50, t)); c = mix(c, vec3(1.9,1.45,.95), smoothstep(.45, .85, t)); return mix(c, vec3(1.35,1.6,2.3), smoothstep(.85, 1.5, t)); }
vec4 disc(vec3 q, vec3 v){ // colour and cover where the ray crosses it
  float r = length(q.xz), in_ = uHole * 2.45, out_ = max(uInner - .10, uHole * 4.); if (r < in_ || r > out_) return vec4(0.);
  float x = (r - in_) / (out_ - in_), ph = atan(q.z, q.x), om = 1.15 * pow(max(r / (uHole * 3.), .4), -1.5), T = 6., s0 = fract(uTime / T), s1 = fract(uTime / T + .5); // two copies, wound up in turn, so the shear never runs away
  float lr = r / uHole * .11, k = 3. / 6.2831853; vec2 a = vec2((ph - om * (s0 - .5) * T) * k, lr), b = vec2((ph - om * (s1 - .5) * T) * k + .37, lr + .5);
  float n0 = textureLod(uNoise, a * vec2(1., 2.2), 0.).r * .6 + textureLod(uNoise, a * vec2(2., 9.), 0.).r * .4, n1 = textureLod(uNoise, b * vec2(1., 2.2), 0.).r * .6 + textureLod(uNoise, b * vec2(2., 9.), 0.).r * .4; float n = mix(n0, n1, abs(s0 * 2. - 1.));
  n = n * .72 + .28 * textureLod(uNoise, vec2(r / uHole * .52, .4 + ph * .02), 0.).a; float streak = smoothstep(.36, .66, n), body = smoothstep(0., .07, x) * pow(1. - x, 1.25);
  vec3 dir = vec3(-q.z, 0., q.x) / r; float beta = min(sqrt(uHole / (2. * max(r - uHole, uHole * .4))), .62) , g = sqrt(max(1. - uHole / r, .02)) * sqrt(1. - beta * beta) / (1. + beta * dot(dir, normalize(v)));  // redshift, and the side coming towards you brighter
  float temp = 1.05 * pow(in_ / r, .75) * g * (1. + .35 * uFeed); vec3 c = heat(temp) * pow(g, 2.1) * (.35 + 4.2 * streak * streak) * body * (1.9 + 3.6 * uFeed) * (.92 + .16 * uBeat);
  return vec4(c, sat(body * (.45 + .85 * streak) * 1.5)); }
vec3 seen(vec3 p, float near, vec3 other){ // what was drawn at a point in space, unless something nearer hides it
  vec4 c = uVP * vec4(p, 1.); vec2 s = c.xy / c.w * .5 + .5; if (c.w <= 0. || s.x < .002 || s.x > .998 || s.y < .002 || s.y > .998) return other;
  vec4 w = uInv * vec4(s * 2. - 1., texture(uDepth, s).r * 2. - 1., 1.); return length(w.xyz / w.w - uCam) < near ? other : texture(uTex, s).rgb; }
void main(){
  vec3 c0 = texture(uTex, uv).rgb; vec4 w = uInv * vec4(uv * 2. - 1., 1., 1.); vec3 d = normalize(w.xyz / w.w - uCam); float tc = -dot(uCam, d), b = length(uCam + d * tc);
  if (tc < 0. || b > uReach) { o = vec4(c0, 1.); return; }
  float z = texture(uDepth, uv).r; w = uInv * vec4(uv * 2. - 1., z * 2. - 1., 1.); float T = z > .99999 ? 1e4 : length(w.xyz / w.w - uCam); float dt = d.y < 0. ? (uCam.y + .22) / -d.y : 1e5; vec2 dp = (uCam + d * dt).xz; if (T < tc || (dt < tc && dot(dp, dp) > 25.2)) { o = vec4(c0, 1.); return; }
  float R0 = min(uReach * 1.15, tc * .95), t = max(tc - sqrt(max(R0 * R0 - b * b, 0.)), 0.); vec3 p = uCam + d * t, v = d; float h2 = dot(cross(p, v), cross(p, v)), pull = 1.5 * uHole * h2 * smoothstep(uReach, uReach * .55, b);
  vec3 col = vec3(0.); float thr = 1., gone = 0., grey = 0.; bool hit = false;
  for (int i = 0; i < uSteps; i++) {
    float r2 = dot(p, p), r = sqrt(r2); if (r < uHole * 1.01) { gone = 1.; break; } if (i > 3 && r > R0 && dot(p, v) > 0.) break;
    float h = clamp((r - uHole * .8) * .20, uHole * .035, .40); vec3 acc = -pull * p / (r2 * r2 * r); vec3 q = p + v * h + acc * (h * h * .5); float r3 = length(q); vec3 ac2 = -pull * q / (r3 * r3 * r3 * r3 * r3); v += (acc + ac2) * (h * .5); t += h;
    if (p.y * q.y < 0.) { vec3 m = mix(p, q, p.y / (p.y - q.y)); float mr = length(m.xz); vec4 s = disc(m, v); col += thr * s.rgb; thr *= 1. - s.a; if (thr < .02) { hit = true; break; } if (mr > uInner && t > tc - R0 && dot(m, d) > -.2 * mr) { col += thr * seen(m, tc - 1., c0); hit = true; break; } }
    p = q; if (t >= T && r > uHole * 3.) { col += thr * seen(p, tc - 1., c0); hit = true; break; }
  }
  if (!hit && gone < .5) { v = normalize(v); float far = T - t, down = p.y * v.y < 0. ? -p.y / v.y : 1e5; float s = min(far, down); vec3 e = p + v * s; vec3 bg = sky(v) * uDim; col += thr * (s < 900. && length(e.xz) < 18. ? seen(e, tc - 1., bg) : bg); }
  o = vec4(mix(c0, col, smoothstep(uReach, uReach * .93, b)), 1.);
}`;
