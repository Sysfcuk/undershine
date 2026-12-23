// Everwild's world: a little planet with no edge to it.
//
// The board is a hexagon whose copies tile the plane exactly (61 cells is a centred hexagonal number), so
// the plane repeats for ever. The vertex shaders wrap that plane round a ball, centred on wherever you're
// looking. Rolling the ball slides the plane beneath it, and you never come to the end.
//
// Nothing here has a mesh of its own beyond a few vertices: trees, grass and snowflakes are worked out
// from the instance number, reading what's where from two small textures.
import { HEAD, COMMON } from './shaders.js';
import { program, texture, clamp, lerp, smooth, norm, seeded } from './gl.js';

export const LATTICE = [[0, 0], [7, -3.4641016], [6.5, 4.330127], [-0.5, 7.7942286], [-7, 3.4641016], [-6.5, -4.330127], [0.5, -7.7942286], [13.5, 0.8660254], [6, 12.1243557], [-7.5, 11.2583302], [-13.5, -0.8660254], [-6, -12.1243557], [7.5, -11.2583302], [14, -6.9282032], [13, 8.660254], [-1, 15.5884573], [-14, 6.9282032], [-13, -8.660254], [1, -15.5884573]];
const keyOf = (q, r) => (((q + 48 * r) % 61) + 61) % 61; // the same for every copy of a cell
const LIST = 800; // the most cells, and the most pieces, in sight at once
const W = `${HEAD}${COMMON}`;

// ---------------------------------------------------------------- what the pieces shed light on
export const SPLAT_VS = `${W}
layout(location=0) in vec2 aQ; layout(location=4) in vec4 iA; layout(location=5) in vec4 iB; layout(location=6) in vec4 iC;
out vec2 q; flat out vec4 col; flat out float kind;
void main(){ q = aQ; col = iB; kind = iC.z; vec2 d = iC.xy, n = vec2(-d.y, d.x); gl_Position = vec4((home(iA.xy) + uShift + (d * aQ.x * iA.w + n * aQ.y) * iA.z) / 7.5, 0., 1.); }`;

// ---------------------------------------------------------------- the land
export const LAND_VS = `${W}
uniform sampler2D uList; layout(location=0) in vec3 aP; layout(location=1) in vec3 aN;
out vec3 wp, N; out vec2 pp, lp; out float hy; flat out vec4 A, B;
void main(){
  A = texelFetch(uList, ivec2(gl_InstanceID, 0), 0); B = texelFetch(uList, ivec2(gl_InstanceID, 1), 0);
  float r = length(aP.xz) * 2., soft = B.y * .055 * (1. - r * r * .8) * step(-.05, aP.y); vec3 p = vec3(A.x + aP.x, A.z + aP.y + soft, A.y + aP.z);
  pp = p.xz; lp = aP.xz; hy = aP.y; N = bendN(aN, p.xz); wp = bend(p); gl_Position = uVP * vec4(wp, 1.);
}`;
export const LAND_FS = `${W}
in vec3 wp, N; in vec2 pp, lp; in float hy; flat in vec4 A, B; out vec4 o;
void main(){
  vec4 n = texture(uNoise, pp * .23), n2 = texture(uNoise, pp * 1.1 + .3); float hx = max(abs(lp.x), max(abs(dot(lp, vec2(.5, .8660254))), abs(dot(lp, vec2(-.5, .8660254)))));
  float r = hx * 2., edge = n2.a * .5 + n.r * .3;
  float sp = smoothstep(-.10, .10, B.x * 1.75 - r * .75 - edge * .55), wi = smoothstep(-.10, .10, B.y * 1.75 - r * .75 - edge * .55); // it spreads out from the middle, raggedly
  vec3 fallow = mix(vec3(.30,.29,.085), vec3(.17,.31,.06), smoothstep(.35, .62, n.r)) * (.65 + .6 * n2.a);
  vec3 lush = mix(vec3(.055,.23,.02), vec3(.17,.36,.03), smoothstep(.3, .7, n.r)) * (.72 + .5 * n2.a);
  vec3 snow = vec3(.80,.87,.96) * (.94 + .10 * n2.a);
  vec3 c = mix(mix(fallow, lush, sp), snow, wi); float side = smoothstep(-.02, -.10, hy);
  vec3 soil = mix(vec3(.34,.22,.11), vec3(.20,.12,.07), smoothstep(-.10, -.30, hy + n2.a * .05)); soil = mix(soil, vec3(.50,.68,.82), wi * .8); c = mix(c, soil, side);
  vec3 M = normalize(N + bendN(vec3(n2.g - .5, 0., n2.b - .5), pp) * mix(.55, .22, wi) * (1. - side)); vec4 bl = boardLight(home(pp)); float shade = exp(-bl.a * 1.25);
  float d = dot(M, SUN); vec3 L = SUNC * mix(sat(d), sat(d * .6 + .4), wi * .6) * shade + uAmb * (.62 + .38 * N.y) * mix(1., shade, .35);
  c = c * L + bl.rgb * (c * .55 + .03) + flash(wp, N) * c;
  c += vec3(.10,.20,.42) * wi * (1. - shade) * .30 * (1. - side); // blue in the shadows on snow
  vec3 V = normalize(uCam - wp), H = normalize(V + SUN); float gl = texture(uNoise, pp * 9.7).a; c += SUNC * wi * shade * (pow(sat(dot(M, H)), 22.) * .16 + smoothstep(.80, .86, gl) * pow(sat(dot(N, H)), 6.) * .9);
  float mk = fract(B.z) / .985, kind = floor(B.z); // marks, drawn in light on the grass
  if (mk > .01 && side < .5) {
    float aw = fwidth(hx) * 1.2, a = atan(lp.y, lp.x), line = smoothstep(aw + .014, .014, abs(hx - .385)), dotm = smoothstep(aw, -aw, length(lp) - .085 - .012 * sin(uTime * 3.)), fill = smoothstep(.40, .30, hx);
    vec3 k = kind < 1.5 ? vec3(1.6,1.25,.35) : kind < 2.5 ? vec3(.45,1.15,1.9) : kind < 3.5 ? vec3(1.9,1.8,1.5) : kind < 4.5 ? vec3(1.8,.65,1.4) : vec3(1.1,1.05,.95);
    if (kind > 1.5 && kind < 2.5) line *= smoothstep(-.1, .1, sin(a * 12. + uTime * .8)); if (kind > 2.5) dotm = 0.; if (kind > 3.5 && kind < 4.5) line *= .65 + .35 * sin(uTime * 4.);
    float hot = B.w, str = kind > 4.5 ? .45 : 1.; c = mix(c, c * .45, fill * mk * (kind > 4.5 ? 0. : .55)); c = mix(c, k, max(line, dotm) * mk * str); c += k * fill * mk * (kind > 4.5 ? .02 : .05 + .30 * hot);
  }
  o = vec4(air(c * uDim, wp, pp), 1.);
}`;
// blades: this many to a cell, each placed by its number. Tall where it's spring, thin where it's nobody's
export const GRASS_VS = `${W}
uniform sampler2D uList; uniform int uN; layout(location=0) in vec3 aP; out vec3 c; out vec3 wp; out vec2 pp; out float t;
void main(){
  int k = gl_InstanceID / uN, b = gl_InstanceID % uN; vec4 A = texelFetch(uList, ivec2(k, 0), 0), B = texelFetch(uList, ivec2(k, 1), 0); vec4 h = hash4(vec2(float(b) + .5, A.w * 91.7));
  float a = h.x * 6.2832, r = sqrt(h.y) * .455, tall = mix(.045 + .075 * h.z, .13 + .16 * h.z * h.z, smoothstep(.1, .9, B.x - r * .5 + .3)) * (1. - .93 * smoothstep(.0, .5, B.y)), w = (.012 + .010 * h.w) * min(1.7, sqrt(110. / float(uN))); t = aP.y;
  vec2 f = vec2(cos(a) * r, sin(a) * r), g = vec2(cos(h.w * 40.), sin(h.w * 40.)); pp = A.xy + f; vec2 bnd = g * .55 * tall * t * t + wind(pp) * tall * t * t * 1.5;
  vec3 p = vec3(pp.x + g.y * aP.x * w * (1. - t * .85) + bnd.x, A.z + tall * t - .004, pp.y - g.x * aP.x * w * (1. - t * .85) + bnd.y); wp = bend(p); vec3 N = bendN(normalize(vec3(g.x * .35, 1., g.y * .35)), pp);
  vec4 bl = boardLight(home(pp)); float shade = exp(-bl.a * 1.25); vec3 base = mix(mix(vec3(.30,.36,.09), vec3(.10,.38,.03), sat(B.x * 1.5)), mix(vec3(.50,.50,.17), vec3(.46,.66,.06), sat(B.x * 1.5)), h.z);
  vec3 V = normalize(uCam - wp); float thru = pow(sat(dot(-V, SUN) * .5 + .5), 2.) * .8; c = base * (.52 + .75 * t) * (SUNC * shade * (sat(dot(N, SUN)) * .75 + thru * t) + uAmb * .85) + bl.rgb * base * 1.3 * t;
  gl_Position = uVP * vec4(wp, 1.);
}`;
export const GRASS_FS = `${W}
in vec3 c, wp; in vec2 pp; in float t; out vec4 o; void main(){ o = vec4(air((c + flash(wp, vec3(0.,1.,0.)) * c) * uDim, wp, pp), 1.); }`;

// ---------------------------------------------------------------- the trees
const TREE = `
uniform sampler2D uList; uniform int uN; uniform vec3 uGems[5];
// where a clump of blossom sits, and how big it is
vec4 clump(int k, float s){ if (k == 0) return vec4(.05 * sin(s * 7.), .66, .05 * cos(s * 5.), .235); float f = float(k), a = f * 1.2566 + s * 6.2832, h = fract(sin(f * 12.99 + s * 78.2) * 43758.5); return vec4(cos(a) * (.20 + .05 * h), .40 + .13 * h, sin(a) * (.20 + .05 * h), .165 + .045 * fract(h * 7.3)); }
float grown(int k, vec4 g, vec4 h){ return k < 4 ? g[k] : h[k - 4]; }`;
export const TRUNK_VS = `${W}${TREE}
layout(location=0) in vec3 aP; out vec3 wp, N; out vec2 pp; out float t; flat out float sad;
void main(){
  int i = gl_InstanceID / 4, k = gl_InstanceID % 4; vec4 A = texelFetch(uList, ivec2(i, 2), 0), B = texelFetch(uList, ivec2(i, 3), 0), C = texelFetch(uList, ivec2(i, 4), 0), D = texelFetch(uList, ivec2(i, 5), 0), E = texelFetch(uList, ivec2(i, 6), 0);
  float g = A.w * min(1., D.x * 1.1), s = fract(C.x); vec4 q = clump(k == 0 ? 0 : k == 1 ? 1 : k == 2 ? 3 : 4, s); t = aP.y; sad = C.z; vec3 a = k == 0 ? vec3(0.) : vec3(.0, .24 + .04 * float(k), .0), b = q.xyz, m = mix(a, b, .5) + (k == 0 ? vec3(.05 * cos(s * 40.), 0., .05 * sin(s * 40.)) : vec3(b.x * .25, -.03, b.z * .25));
  vec3 c = mix(mix(a, m, t), mix(m, b, t), t); float w = (k == 0 ? mix(.062, .022, t) + .035 * exp(-t * 14.) : mix(.026, .010, t)); c += vec3(aP.x * w, 0., aP.z * w); c *= g;
  float cs = cos(C.y), sn = sin(C.y); vec2 f = mat2(cs, sn, -sn, cs) * c.xz; f += (B.xy * .8 + wind(A.xz) * .16) * c.y; pp = A.xz + f; wp = bend(vec3(pp.x, A.y + c.y, pp.y)); N = bendN(vec3(mat2(cs, sn, -sn, cs) * aP.xz, .1).xzy, pp); gl_Position = uVP * vec4(wp, 1.);
}`;
export const TRUNK_FS = `${W}
in vec3 wp, N; in vec2 pp; in float t; flat in float sad; out vec4 o;
void main(){ vec3 n = normalize(N); float g = texture(uNoise, vec2(atan(n.x, n.z) * .35, t * .5)).a; vec3 c = mix(vec3(.24,.135,.075), vec3(.40,.25,.15), g) * (.55 + .5 * t); vec4 bl = boardLight(home(pp)); c = c * (SUNC * sat(dot(n, SUN) * .7 + .3) * .8 + uAmb * .8) + bl.rgb * c + flash(wp, n) * c; o = vec4(air(c * uDim, wp, pp), 1.); }`;
export const LEAF_VS = `${W}${TREE}
layout(location=0) in vec2 aQ; out vec3 wp, N; out vec2 pp, q; flat out vec3 col; flat out vec2 inn;
void main(){
  int i = gl_InstanceID / uN, n = gl_InstanceID % uN, s7 = n % 7, k = max(0, s7 - 1), j = n / 7; vec4 A = texelFetch(uList, ivec2(i, 2), 0), B = texelFetch(uList, ivec2(i, 3), 0), C = texelFetch(uList, ivec2(i, 4), 0), D = texelFetch(uList, ivec2(i, 5), 0), E = texelFetch(uList, ivec2(i, 6), 0);
  float s = fract(C.x), of = float(uN / 7 + 1), m = s7 < 2 ? float(j * 2 + s7) : float(j), M = s7 < 2 ? of * 2. : of; vec4 h = hash4(vec2(float(n) * .37 + 1., s * 91.)), cl = clump(k, s); float g = grown(k, D, E.xyzw);
  float y = 1. - 1.75 * (m + .5) / M, a = m * 2.39996 + float(k) + s * 9.; vec3 dir = vec3(cos(a) * sqrt(1. - y * y), y, sin(a) * sqrt(1. - y * y)), c = cl.xyz * min(1., D.x * 1.1) + dir * cl.w * g * (.80 + .26 * h.x); c *= A.w;
  float cs = cos(C.y), sn = sin(C.y); mat2 R = mat2(cs, sn, -sn, cs); vec2 f = R * c.xz; dir.xz = R * dir.xz; vec2 wd = wind(A.xz); f += (B.xy * .8 + wd * .16) * c.y + vec2(sin(uTime * 3.1 + h.y * 40.), cos(uTime * 2.7 + h.z * 40.)) * .008 * (1. + 4. * length(wd)); float shiv = C.w * sin(uTime * 46. + float(k)) * .014; f += shiv;
  pp = A.xz + f; vec3 p = bend(vec3(pp.x, A.y + c.y, pp.y)), nn = bendN(normalize(dir + normalize(cl.xyz - vec3(0., .42, 0.)) * .45), pp), V = normalize(uCam - p), Z = normalize(mix(V, nn, .5)), X = normalize(cross(vec3(0.,1.,.01), Z)), Y = cross(Z, X);
  float ro = h.w * 6.2832 + .15 * sin(uTime * 2. + h.x * 30.), size = 1.02 / sqrt(float(uN)) * (.75 + .5 * h.y) * smoothstep(0., .35, g) * A.w * (1. - .35 * C.z); vec2 e = mat2(cos(ro), sin(ro), -sin(ro), cos(ro)) * aQ * size; wp = p + X * e.x + Y * e.y; q = aQ; N = nn;
  vec3 gem = uGems[(int(E.z + .5) + k) % 5]; bool green = h.z > .86 || (y < -.30 && h.z > .35); inn = vec2(green ? 1. : 0., .30 + .70 * smoothstep(-.85, .75, y + (c.y / max(A.w, .01) - .42) * 1.2));
  col = green ? mix(vec3(.10,.32,.03), vec3(.30,.52,.06), h.x) : gem * mix(.70, 1.08, h.x) + vec3(.09,.05,.05) * h.y * h.y; col = mix(col, vec3(.30,.20,.12), C.z * .85); col *= 1. + B.w * .38; gl_Position = uVP * vec4(wp, 1.);
}`;
// a blossom, or a leaf: shared by the trees, the flowers in the grass and what blows about
const BLOOM = `
float bloom(vec2 q, float green, out float mid){ float r = length(q), a = atan(q.y, q.x); mid = green > .5 ? 0. : smoothstep(.30, .16, r); return green > .5 ? smoothstep(1., .9, abs(q.x) * 1.9 + q.y * q.y * .95) : smoothstep(0., .06, .62 + .34 * abs(cos(a * 2.5)) - r); }`;
export const LEAF_FS = `${W}${BLOOM}
in vec3 wp, N; in vec2 pp, q; flat in vec3 col; flat in vec2 inn; out vec4 o;
void main(){ float mid, a = bloom(q, inn.x, mid); if (a < .3) discard; vec3 V = normalize(uCam - wp), n = normalize(N), c = col * (1. - .16 * length(q)); c = mix(c, vec3(1.,.80,.30), mid * .55);
  vec4 bl = boardLight(home(pp)); float d = dot(n, SUN), thru = pow(sat(dot(-V, SUN) * .5 + .5), 3.); vec3 L = SUNC * (sat(d * .62 + .38) * .92 * inn.y + thru * .55 * inn.y) + uAmb * (.35 + .65 * inn.y);
  c = c * L + bl.rgb * col * .35 + flash(wp, n) * col * .8; o = vec4(air(c * uDim, wp, pp), a); }`;
export const FLOWER_VS = `${W}${TREE}
layout(location=0) in vec2 aQ; out vec3 wp, N; out vec2 pp, q; flat out vec3 col; flat out vec2 inn;
void main(){ int k = gl_InstanceID / uN, b = gl_InstanceID % uN; vec4 A = texelFetch(uList, ivec2(k, 0), 0), B = texelFetch(uList, ivec2(k, 1), 0), h = hash4(vec2(float(b) + 7.5, A.w * 57.3)); float a = h.x * 6.2832, r = .24 + .20 * h.y, s = smoothstep(.35, .95, B.x - h.z * .3 + .2) * (.034 + .022 * h.w); pp = A.xy + vec2(cos(a), sin(a)) * r + wind(A.xy) * .03;
  vec3 p = bend(vec3(pp.x, A.z + .10 + .05 * h.z, pp.y)); N = bendN(vec3(0.,1.,0.), pp); vec3 V = normalize(uCam - p), Z = normalize(mix(V, N, .4)), X = normalize(cross(vec3(0.,1.,.01), Z)), Y = cross(Z, X); wp = p + (X * aQ.x + Y * aQ.y) * s; q = aQ; col = mix(uGems[int(h.z * 4.99)], vec3(1.), .25); inn = vec2(0., 1.); gl_Position = uVP * vec4(wp, 1.); }`;

// ---------------------------------------------------------------- the snowflakes
// Each is grown from its own number, as a real one is: six arms, all alike, since all six went through the
// same weather. It stands on a drift of snow that quivers like the jelly it's descended from.
export const FLAKE_VS = `${W}${TREE}
uniform int uFrom; layout(location=0) in vec3 aP; out vec3 wp, lq; out vec2 pp; flat out vec4 inf;
void main(){
  int i = uFrom + gl_InstanceID / uN, b = gl_InstanceID % uN, arm = b % 6, part = b / 6; vec4 A = texelFetch(uList, ivec2(i, 2), 0), B = texelFetch(uList, ivec2(i, 3), 0), C = texelFetch(uList, ivec2(i, 4), 0), D = texelFetch(uList, ivec2(i, 5), 0), E = texelFetch(uList, ivec2(i, 6), 0);
  float s = fract(C.x), g = grown(arm, D, E) * A.w; vec4 h = hash4(vec2(s * 71., 3.)), h2 = hash4(vec2(s * 37., 9.)); float L = .43, a = float(arm) * 1.047198, sg = part == 1 || part == 4 || part == 6 ? 1. : -1.; vec2 dir = vec2(cos(a), sin(a)), base = vec2(0.), way = dir; float len = L * g, w = .034;
  if (part == 1 || part == 2) { base = dir * L * g * (.46 + .12 * h.x); a += sg * 1.047198; way = vec2(cos(a), sin(a)); len = L * g * (.34 + .16 * h.y); w = .026; }
  else if (part == 3) { base = dir * L * g * (.20 + .07 * h.z); a += 2.0944; way = vec2(cos(a), sin(a)); len = length(base); w = .024; }
  else if (part == 4 || part == 5) { base = dir * L * g * (.70 + .08 * h.w); a += sg * 1.047198; way = vec2(cos(a), sin(a)); len = L * g * (.18 + .12 * h2.x); w = .020; }
  else if (part >= 6) { base = dir * L * g * (.30 + .05 * h2.y); a += sg * 1.047198; way = vec2(cos(a), sin(a)); len = L * g * (.13 + .10 * h2.z); w = .020; }
  vec2 side = vec2(-way.y, way.x); w *= .4 + .6 * min(g, 1.); vec2 f = base + way * aP.y * len + side * aP.x * w; float roll = C.y + uTime * .13 + s * 6.; mat2 R = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)); f = R * f;
  // turned to face you, wherever on the ball it stands
  vec3 at = vec3(A.x, A.y + .50 * A.w * B.z, A.z), V = normalize(uCam - bend(at)), lv = vec3(dot(V, bendN(vec3(1.,0.,0.), at.xz)), dot(V, bendN(vec3(0.,1.,0.), at.xz)), dot(V, bendN(vec3(0.,0.,1.), at.xz))); float sw = .42 * sin(uTime * .7 + s * 40.) + C.w * .12 * sin(uTime * 40.);
  lv = vec3(lv.x * cos(sw) - lv.z * sin(sw), lv.y * .70, lv.x * sin(sw) + lv.z * cos(sw)); vec3 Z = normalize(lv), Y = normalize(vec3(0.,1.,0.) - Z * Z.y), X = cross(Y, Z); vec3 p = X * f.x + Y * f.y + Z * aP.z * w * .75; p.xz += B.xy * (p.y + .5) * 1.1; p.y *= mix(1., B.z, .5); p += at; p.y -= C.z * .16;
  pp = p.xz; wp = bend(p); lq = vec3(length(base + way * aP.y * len) / L, a, aP.y); inf = vec4(s, B.w, C.z, C.w); gl_Position = uVP * vec4(wp, 1.);
}`;
export const FLAKE_FS = `${W}
in vec3 wp, lq; in vec2 pp; flat in vec4 inf; out vec4 o;
void main(){ vec3 N = normalize(cross(dFdx(wp), dFdy(wp))), V = normalize(uCam - wp); if (dot(N, V) < 0.) N = -N; float ndv = sat(dot(N, V)); vec3 R = reflect(-V, N);
  float hue = lq.x * .55 + inf.x + dot(N, V) * .7 + uTime * .04; vec3 film = .5 + .5 * cos(6.2832 * (hue + vec3(0.,.33,.67))); vec3 ice = mix(vec3(.03,.24,.74), vec3(.42,.80,1.10), smoothstep(.05, .95, lq.x)); ice = mix(ice, film * vec3(.80,.72,1.15) + vec3(.05,.12,.20), .40);
  float thru = pow(sat(dot(-V, SUN) * .5 + .5), 2.); vec3 c = ice * (SUNC * (.24 * sat(dot(N, SUN) * .6 + .4) + .30 * thru) + uAmb * .75) + sky(R) * (.10 + .55 * pow(1. - ndv, 4.)); c += SUNC * pow(sat(dot(N, normalize(V + SUN))), 60.) * 1.6;
  c += ice * (.10 + inf.y * .55) + flash(wp, N) * ice; c = mix(c, vec3(dot(c, vec3(.33))) * vec3(.55,.60,.68), inf.z * .8); o = vec4(air(c * uDim, wp, pp), 1.); }`;
export const MOUND_VS = `${W}
uniform sampler2D uList; uniform int uFrom; layout(location=0) in vec3 aP; out vec3 wp, N; out vec2 pp; flat out float sad; out float hy;
void main(){ int i = uFrom + gl_InstanceID; vec4 A = texelFetch(uList, ivec2(i, 2), 0), B = texelFetch(uList, ivec2(i, 3), 0), C = texelFetch(uList, ivec2(i, 4), 0); float s = fract(C.x); sad = C.z; vec3 d = aP; d.y = max(d.y, 0.); hy = d.y; float w = .33 * A.w / sqrt(max(B.z, .3)) * (1. + .07 * sin(atan(d.x, d.z) * 3. + s * 20.));
  vec3 p = vec3(d.x * w, d.y * .20 * A.w * B.z, d.z * w); p.xz += B.xy * p.y * 2.; pp = A.xz + p.xz; wp = bend(vec3(pp.x, A.y + p.y, pp.y)); N = bendN(normalize(vec3(aP.x, max(aP.y, 0.) * 1.7 + .35 + 2.2 * smoothstep(.32, .0, aP.y), aP.z)), pp); gl_Position = uVP * vec4(wp, 1.); }`;
export const MOUND_FS = `${W}
in vec3 wp, N; in vec2 pp; flat in float sad; in float hy; out vec4 o;
void main(){ vec3 n = normalize(N), V = normalize(uCam - wp); float g = texture(uNoise, pp * 9.7).a; vec3 c = vec3(.86,.92,1.) * (SUNC * sat(dot(n, SUN) * .65 + .35) * .82 + uAmb * .95 * (.7 + .3 * hy)); c *= mix(1., .90 + .1 * dot(n, V), .5); c += SUNC * smoothstep(.80, .86, g) * pow(sat(dot(n, normalize(V + SUN))), 6.) * .9 + flash(wp, n) * .5; o = vec4(air(c * mix(1., .7, sad) * uDim, wp, pp), 1.); }`;

// ---------------------------------------------------------------- loose things
// shards of ice, and splinters
export const CRYSTAL_VS = `${W}
layout(location=0) in vec3 aP; layout(location=1) in float aF; layout(location=4) in vec4 iA; layout(location=5) in vec4 iQ; layout(location=6) in vec4 iC; layout(location=7) in vec4 iD; out vec3 wp, col; out vec2 pp; out float h;
vec3 rot(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main(){ vec3 p = aP; h = p.y / 5.; if (p.y > 1.) p.y += iD.x - 4.; vec3 c = iA.xyz + rot(iQ, p * iA.w) + vec3(uShift.x, 0., uShift.y); pp = c.xz; col = iC.rgb; wp = bend(c); gl_Position = uVP * vec4(wp, 1.); }`;
export const CRYSTAL_FS = `${W}
in vec3 wp, col; in vec2 pp; in float h; out vec4 o; void main(){ vec3 N = normalize(cross(dFdx(wp), dFdy(wp))), V = normalize(uCam - wp); if (dot(N, V) < 0.) N = -N; vec3 c = col * (SUNC * sat(dot(N, SUN) * .5 + .5) * .7 + uAmb * .8) + sky(reflect(-V, N)) * (.08 + .5 * pow(1. - sat(dot(N, V)), 4.)) + SUNC * pow(sat(dot(N, normalize(V + SUN))), 60.) * 1.5 + col * h * .3; o = vec4(air(c * uDim, wp, pp), 1.); }`;
// balls of snow and water; petals and leaves, tumbling; tiny flakes. iB.w: 0 ball, 1+ petal, 3+ leaf, 5+ flake
export const DROP_VS = `${W}
layout(location=0) in vec2 aQ; layout(location=4) in vec4 iA; layout(location=5) in vec4 iB; out vec2 q; out vec3 wp; out vec2 pp; flat out vec4 col; flat out vec3 X, Y, Z;
void main(){ vec3 a = iA.xyz + vec3(uShift.x, 0., uShift.y); pp = a.xz; vec3 p = bend(a); Z = normalize(uCam - p); X = normalize(cross(vec3(0.,1.,0.), Z)); Y = cross(Z, X); q = aQ; col = iB;
  if (iB.w > .5) { float r = fract(iB.w) * 40., t = uTime * (1.5 + fract(r) * 2.) + r, sq = iB.w > 5. ? 1. : .35 + .65 * abs(cos(t)); mat2 R = mat2(cos(t * .7), sin(t * .7), -sin(t * .7), cos(t * .7)); vec2 e = R * (aQ * vec2(1., sq)); wp = p + (X * e.x + Y * e.y) * iA.w; } else wp = p + (X * aQ.x + Y * aQ.y) * iA.w;
  gl_Position = uVP * vec4(wp, 1.); }`;
export const DROP_FS = `${W}${BLOOM}
in vec2 q; in vec3 wp; in vec2 pp; flat in vec4 col; flat in vec3 X, Y, Z; out vec4 o;
void main(){ float r = length(q); vec3 c; float a = 1.;
  if (col.w < .5) { if (r > 1.) discard; vec3 N = X * q.x + Y * q.y + Z * sqrt(1. - r * r); c = col.rgb * (SUNC * sat(dot(N, SUN) * .6 + .4) * .8 + uAmb) + SUNC * pow(sat(dot(N, normalize(Z + SUN))), 80.) * .8; a = smoothstep(1., .86, r); }
  else if (col.w < 5.) { float m; a = bloom(col.w > 3. ? q : vec2(q.x * 1.35, q.y + .1), col.w > 3. ? 1. : 0., m); if (a < .3) discard; c = col.rgb * (SUNC * .75 + uAmb * .9) * (1. - .2 * r); }
  else { float t = atan(q.y, q.x), arm = abs(sin(t * 3.)); a = smoothstep(.30, .12, arm * r * 1.6) * step(r, .95) + smoothstep(.30, .20, r); if (a < .3) discard; c = col.rgb * (SUNC * .5 + uAmb); }
  o = vec4(air(c * uDim, wp, pp), a); }`;

// ---------------------------------------------------------------- the water
// A smaller ball inside the first. Where winter holds the shore, it freezes.
export const WATER_VS = `${W}
layout(location=0) in vec2 aQ; out vec2 uv; void main(){ uv = aQ; gl_Position = vec4(aQ, 0., 1.); }`;
export const WATER_FS = `${W}
in vec2 uv; uniform mat4 uInv; uniform vec4 uRipples[8]; out vec4 o;
void main(){
  vec4 f = uInv * vec4(uv, 1., 1.); vec3 rd = normalize(f.xyz / f.w - uCam), C = vec3(0., -1. / uBend, 0.), oc = uCam - C; float r = 1. / uBend - .17, b = dot(oc, rd), h = b * b - dot(oc, oc) + r * r; if (h < 0.) discard; float t = -b - sqrt(h); if (t < 0.) discard;
  vec3 wp = uCam + rd * t, n = (wp - C) / r; vec2 dir = n.xz / max(length(n.xz), 1e-5), pp = uMid + dir * acos(clamp(n.y, -1., 1.)) / uBend; vec4 cp = uVP * vec4(wp, 1.); gl_FragDepth = cp.z / cp.w * .5 + .5;
  // how far to dry land, and whose it is
  ivec2 a = axial(pp); float shore = 9., cold = 0., sum = 0.001; const ivec2 D[7] = ivec2[7](ivec2(0), ivec2(1,0), ivec2(0,1), ivec2(-1,1), ivec2(-1,0), ivec2(0,-1), ivec2(1,-1));
  for (int i = 0; i < 7; i++) { ivec2 k = a + D[i]; if (!inside(k)) continue; vec4 A = texelFetch(uCells, ivec2(key(k), 0), 0), B = texelFetch(uCells, ivec2(key(k), 1), 0); if (A.w < .5) continue; vec2 l = pp - middle(k); float hx = max(abs(l.x), max(abs(dot(l, vec2(.5, .8660254))), abs(dot(l, vec2(-.5, .8660254))))) - .475; float sm = max(.42 - abs(shore - hx), 0.); shore = min(shore, hx) - sm * sm * .55; float w = exp(-max(hx, 0.) * 3.); cold += w * B.y; sum += w; }
  if (sum < .002) for (int i = 0; i < 12; i++) { ivec2 u = D[1 + i / 2], v = D[1 + (i / 2 + 1) % 6], k = a + u + (i % 2 == 0 ? u : v); if (!inside(k)) continue; vec4 A = texelFetch(uCells, ivec2(key(k), 0), 0), B = texelFetch(uCells, ivec2(key(k), 1), 0); if (A.w < .5) continue; vec2 l = pp - middle(k); float hx = max(abs(l.x), max(abs(dot(l, vec2(.5, .8660254))), abs(dot(l, vec2(-.5, .8660254))))) - .475; float sm = max(.42 - abs(shore - hx), 0.); shore = min(shore, hx) - sm * sm * .55; float w = exp(-max(hx, 0.) * 3.); cold += w * B.y; sum += w; } // out in the middle, look further for the shore
  cold = cold / sum; shore += .045; float ice = smoothstep(.42, .62, cold + (texture(uNoise, pp * .6).r - .5) * .4);
  if (uLone > .5) ice *= smoothstep(.95, .45, shore + (texture(uNoise, pp * .5).g - .5) * .5); // an island's ice keeps to its shore
  vec2 g = (texture(uNoise, pp * .35 + uTime * .013).gb + texture(uNoise, pp * .8 - uTime * .021).gb - 1.) * .30;
  for (int i = 0; i < 8; i++) { vec4 q = uRipples[i]; if (q.w <= 0.) continue; vec2 v = pp - q.xy; float l = length(v), k = l - q.z * 1.5; g += v / max(l, .01) * q.w * exp(-k * k * 26.) * sin(k * 22.) * exp(-q.z * 1.3) * .5; }
  vec3 N = normalize(n + bendN(vec3(g.x, 0., g.y), pp) * (1. - ice * .85)), V = -rd, R = reflect(rd, N); float F = .03 + .97 * pow(1. - sat(dot(N, V)), 5.), deep = smoothstep(0., .60, shore);
  vec3 c = mix(vec3(.10,.50,.50), vec3(.015,.16,.34), deep) * (SUNC * .55 * sat(dot(n, SUN) * .6 + .4) + uAmb * .8); vec4 bl = boardLight(home(pp)); c *= exp(-bl.a * .5); c += bl.rgb * .22;
  float lap = shore * 9. - uTime * .9 + texture(uNoise, pp * .7).r * 3.; float foam = smoothstep(.72, .95, sin(lap)) * smoothstep(.32, .02, shore) * smoothstep(-.02, .03, shore) + smoothstep(.045, .01, shore) * .55; c = mix(c, vec3(.92,.97,1.) * (SUNC * .5 + uAmb), sat(foam) * .75 * (1. - ice));
  float cr = abs(texture(uNoise, pp * .42 + .2).r - .5); vec3 fr = mix(vec3(.36,.66,.82), vec3(.74,.90,.98), smoothstep(.0, .5, texture(uNoise, pp * 1.3).a)) + smoothstep(.012, .0, cr) * .30; c = mix(c, fr * (SUNC * .50 * sat(dot(n, SUN) * .5 + .5) + uAmb * .8), ice * .92);
  c = mix(c, sky(R), F * .8); c += SUNC * pow(sat(dot(N, normalize(V + SUN))), 260.) * 2.2 * (1. - .5 * ice); o = vec4(air(c * uDim, wp, pp), 1.);
}`;

// ---------------------------------------------------------------- the sky and its clouds
export const BACK_FS = `${W}
in vec2 uv; uniform mat4 uInv; out vec4 o;
void main(){
  vec4 p = uInv * vec4(uv * 2. - 1., 1., 1.); vec3 d = normalize(p.xyz / p.w - uCam), c = sky(d); float ns = smoothstep(.25, .85, uNight);
  // a floor of cloud, far below
  if (d.y < -.02) { vec2 q = d.xz / (.18 - d.y); float n = texture(uNoise, q * .22 + uTime * .0022 - uMid * .004).r * .62 + texture(uNoise, q * .61 - uTime * .003 - uMid * .007).r * .38, k = smoothstep(.46, .72, n), lit = smoothstep(.40, .75, texture(uNoise, q * .22 + uTime * .0022 - uMid * .004 + SUN.xz * .02).r); c = mix(c, mix(uHaze * 1.04, uSunC * .22 + uHor * .75, .55 - .4 * lit), k * .62 * smoothstep(-.02, -.22, d.y)); }
  if (ns > .01) { vec2 q = vec2(atan(d.x, d.z) * 22., d.y * 26.), k = floor(q), f = q - k - .5; vec4 h = hash4(k); c += vec3(.9,.95,1.2) * smoothstep(.09, .0, length(f - (h.xy - .5) * .7)) * step(.72, h.z) * (.65 + .35 * sin(uTime * (1. + h.w * 3.) + h.x * 9.)) * ns; }
  // northern lights, when it's winter's day
  float au = max(-uSeason, 0.) * (.25 + .75 * ns); if (au > .02) { float az = atan(d.x, -d.z), wv = texture(uNoise, vec2(az * .35, uTime * .006)).r, h = d.y + .30 - wv * .55; float cur = exp(-pow(max(h, 0.) * 3.6, 1.2)) * smoothstep(-.03, .03, h), ray = .4 + .6 * texture(uNoise, vec2(az * 3.1 + wv, uTime * .02)).r; c += mix(vec3(.10,.95,.55), vec3(.50,.25,1.0), sat(h * 2.6)) * cur * ray * au * .62; }
  // the air round the ball
  vec3 C = vec3(0., -1. / uBend, 0.), oc = C - uCam; float along = dot(oc, d), miss = length(oc - d * along) * uBend; if (along > 0.) { float a = exp(-max(miss - 1., 0.) * 7.5); c = mix(c, uHaze * 1.12 + uSunC * .10 * pow(sat(dot(d, SUN) * .5 + .5), 2.), a * .85); }
  o = vec4(c * uDim, 1.);
}`;
// each cloud is a heap of soft balls; they thin out to nothing over the part you're playing on
export const CLOUD_VS = `${W}
uniform int uN; layout(location=0) in vec2 aQ; out vec2 q; out vec3 wp; flat out vec3 X, Y, Z; flat out vec4 inf;
void main(){ const int B = 13; int k = gl_InstanceID / B, b = gl_InstanceID % B; vec4 h = hash4(vec2(float(k) * 3.1 + 1., 4.)), g = hash4(vec2(float(b) + .5, float(k) * 1.7));
  vec2 c = vec2(h.x, h.y) * 26. + vec2(uTime * (.10 + .07 * h.z), uTime * .03) - uMid; c = mod(c, 26.) - 13. + uMid; float sz = .75 + .6 * h.w, f = float(b) / float(B - 1) * 2. - 1.; vec2 e = vec2(f * 1.05, (g.x - .5) * .75) * sz; float d = length(c + e - uMid), al = smoothstep(5.1, 7.4, d) * smoothstep(16., 12., d); if (uLone > .5) al *= .8;
  float r = (.24 + .30 * (1. - f * f) * (.6 + .8 * g.y)) * sz * smoothstep(.0, .5, al); vec3 p = bend(vec3(c.x + e.x, 1.25 + .5 * h.z + (r * .75 + .12 * g.z) , c.y + e.y)); Z = normalize(uCam - p); X = normalize(cross(vec3(0.,1.,0.), Z)); Y = cross(Z, X); q = aQ; wp = p + (X * aQ.x + Y * aQ.y) * r; inf = vec4(al, g.w, 0., 0.); gl_Position = al < .01 ? vec4(2.,2.,2.,1.) : uVP * vec4(wp, 1.); }`;
export const CLOUD_FS = `${W}
in vec2 q; in vec3 wp; flat in vec3 X, Y, Z; flat in vec4 inf; out vec4 o;
void main(){ float r = length(q); if (r > 1.) discard; vec2 u = q * .30 + inf.y; float n = texture(uNoise, u).r; vec3 N = normalize(X * q.x + Y * q.y + Z * sqrt(1. - r * r) + (n - .5) * .6), G = normalize(wp + vec3(0., 1. / uBend, 0.)); float a = smoothstep(1., .42, r + (n - .5) * .55) * inf.x * .80;
  vec3 c = SUNC * (.42 * sat(dot(N, SUN) * .55 + .45) + .22 * pow(sat(dot(-Z, SUN) * .5 + .5), 4.)) + uAmb * (.62 + .30 * dot(N, G)); c = mix(c, uHaze, .22); o = vec4(c * uDim * a, a); }`;
export const ENV_FS = `${HEAD}
out vec4 o; void main(){ o = vec4(.5,.6,.7,1.); }`;

// ---------------------------------------------------------------- the time of day
// morning, noon, golden hour, dusk: where the sun is, its colour, the light from the sky, and the sky itself
const HOURS = [
  { sun: [-0.70, 0.60, 0.16], c: [1.98, 1.56, 1.10], amb: [0.25, 0.34, 0.52], zen: [0.05, 0.25, 0.62], hor: [0.72, 0.60, 0.66], haze: [0.58, 0.60, 0.74] },
  { sun: [-0.52, 0.80, 0.22], c: [1.86, 1.66, 1.32], amb: [0.24, 0.35, 0.52], zen: [0.035, 0.20, 0.60], hor: [0.34, 0.60, 0.84], haze: [0.40, 0.62, 0.84] },
  { sun: [-0.80, 0.46, 0.04], c: [2.15, 1.26, 0.58], amb: [0.26, 0.28, 0.46], zen: [0.10, 0.20, 0.52], hor: [0.98, 0.50, 0.24], haze: [0.80, 0.48, 0.32] },
  { sun: [-0.62, 0.56, -0.10], c: [0.66, 0.50, 0.86], amb: [0.17, 0.18, 0.44], zen: [0.014, 0.018, 0.10], hor: [0.26, 0.11, 0.30], haze: [0.20, 0.14, 0.36] },
];
const COOL = { c: [0.86, 0.96, 1.10], amb: [0.95, 1.05, 1.16], hor: [0.84, 0.98, 1.10], haze: [0.90, 1.0, 1.08], zen: [0.95, 1.0, 1.0] };
/** The light at `day` (0 morning … 1 golden hour), dimming to dusk with `night`; `season` runs from -1, winter, to 1. */
export function light(day, night, season) {
  const u = clamp(day) * 2, a = HOURS[Math.min(1, Math.floor(u))], b = HOURS[Math.min(2, Math.floor(u) + 1)], f = smooth(u - Math.min(1, Math.floor(u))), z = HOURS[3], w = clamp(-season), o = {};
  for (const k of ['sun', 'c', 'amb', 'zen', 'hor', 'haze']) o[k] = a[k].map((v, i) => { const d = lerp(lerp(v, b[k][i], f), z[k][i], clamp(night)); return COOL[k] ? d * lerp(1, COOL[k][i], w) : d; });
  o.sun = norm(o.sun); return o;
}

// ---------------------------------------------------------------- drawing it
const DETAIL = { leaves: [49, 70, 98, 140, 175], blades: [24, 54, 100, 170, 250], flowers: [2, 3, 4, 6, 8], rods: [18, 24, 36, 48, 48], clouds: [7, 9, 11, 13, 14] };
function tile() { // a hexagon of turf with a rounded lip
  const n = 24, P = [], N = [], rings = [[0, 0, 0], [0.55, 0, 0], [0.86, -0.002, 0.10], [0.955, -0.020, 0.75], [1, -0.065, 1.5], [1, -0.45, 1.5708]];
  const at = (k, [s, y, t]) => { const a = (k / n) * Math.PI * 2, m = ((a + Math.PI / 6) % (Math.PI / 3)) - Math.PI / 6, r = lerp(0.482 / Math.cos(m), 0.505, 0.35) * s; return [[Math.cos(a) * r, y, Math.sin(a) * r], [Math.cos(a) * Math.sin(t), Math.cos(t), Math.sin(a) * Math.sin(t)]]; };
  for (let j = 0; j + 1 < rings.length; j++) for (let k = 0; k < n; k++) { const a = at(k, rings[j]), b = at(k + 1, rings[j]), c = at(k + 1, rings[j + 1]), d = at(k, rings[j + 1]); for (const v of j ? [a, b, c, a, c, d] : [a, c, d]) { P.push(...v[0]); N.push(...v[1]); } }
  return [[P, 3], [N, 3]];
}
function tube() { const P = [], at = (k, j) => [Math.cos((k / 6) * 6.2832), j / 5, Math.sin((k / 6) * 6.2832)]; for (let j = 0; j < 5; j++) for (let k = 0; k < 6; k++) { const a = at(k, j), b = at(k + 1, j), c = at(k + 1, j + 1), d = at(k, j + 1); P.push(...a, ...c, ...b, ...a, ...d, ...c); } return [[P, 3]]; }
function rod() { const P = [], X = [[1, 0], [0, 1], [-1, 0], [0, -1]], v = (k, y) => [X[k % 4][0], y, X[k % 4][1]], T = [0, 1, 0]; for (let k = 0; k < 4; k++) P.push(...v(k, 0), ...v(k + 1, 0.8), ...v(k + 1, 0), ...v(k, 0), ...v(k, 0.8), ...v(k + 1, 0.8), ...v(k, 0.8), ...T, ...v(k + 1, 0.8)); return [[P, 3]]; }
function dome() { const P = [], nu = 14, nv = 5, at = (i, j) => { const a = (i / nu) * 6.2832, b = (j / nv) * 1.5708; return [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)]; }; for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]; if (j) P.push(...a, ...b, ...c); P.push(...a, ...c, ...d); } return [[P, 3]]; }
const BLADE = [[[-1, 0, 0, 1, 0, 0, 1, 0.55, 0, -1, 0, 0, 1, 0.55, 0, -1, 0.55, 0, -1, 0.55, 0, 1, 0.55, 0, 0, 1, 0], 3]], CARD = [[[-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1], 2]];

export function createWild(gl, coords, place) {
  const mesh = (attribs) => { const vao = gl.createVertexArray(); gl.bindVertexArray(vao); attribs.forEach(([d, n], i) => { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 0, 0); }); gl.bindVertexArray(null); return { vao, n: attribs[0][0].length / attribs[0][1] }; };
  const M = { tile: mesh(tile()), tube: mesh(tube()), rod: mesh(rod()), dome: mesh(dome()), blade: mesh(BLADE), card: mesh(CARD) };
  const data = (w, h) => { const d = new Float32Array(w * h * 4); return { d, w, h, tex: texture(gl, w, h, gl.RGBA32F, gl.RGBA, gl.FLOAT, { filter: gl.NEAREST }) }; };
  const list = data(LIST, 7), cells = data(61, 2), keys = coords.map(([q, r]) => keyOf(q, r)); keys.forEach((k, i) => { const [x, z] = place(...coords[i]); cells.d.set([x, z, 0, 1], k * 4); });
  const send = (t) => { gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, t.w, t.h, gl.RGBA, gl.FLOAT, t.d); };
  const N = { cells: 0, trees: 0, flakes: 0 }; let tier = 3;
  const draw = (m, n) => { if (!n) return; gl.bindVertexArray(m.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, m.n, n); };
  return {
    N, LIST, set tier(t) { tier = t; },
    /** Describe a cell of the board itself (for the water, which asks what's near it). */
    cell(i, y, on, spring, winter) { const k = keys[i] * 4; cells.d[k + 2] = y; cells.d[k + 3] = on ? 1 : 0; cells.d[k + 244] = spring; cells.d[k + 245] = winter; },
    /** Put four numbers in column `n`, row `row` of what's in sight. */
    put(n, row, a, b, c, d) { const i = (row * LIST + n) * 4, D = list.d; D[i] = a; D[i + 1] = b; D[i + 2] = c; D[i + 3] = d; },
    upload() { send(list); send(cells); },
    bind() { gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, list.tex); gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, cells.tex); },
    solids(P, common, v, gems) {
      const go = (p, n, from) => { common(p, v); if (p.u.uN) gl.uniform1i(p.u.uN, n); if (p.u.uFrom) gl.uniform1i(p.u.uFrom, from); if (p.u.uGems) gl.uniform3fv(p.u.uGems, gems); }, D = (k) => DETAIL[k][v.solo ? 4 : tier];
      gl.disable(gl.CULL_FACE); go(P.trunk, 4, 0); draw(M.tube, N.trees * 4); go(P.mound, 1, N.trees); draw(M.dome, N.flakes); const r = D('rods'); go(P.flake, r, N.trees); draw(M.rod, N.flakes * r);
      if (v.msaa) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); const l = D('leaves'); go(P.leaf, l, 0); draw(M.card, N.trees * l);
      if (!v.solo) { const f = D('flowers'); go(P.flower, f, 0); draw(M.card, N.cells * f); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); const b = D('blades'); go(P.grass, b, 0); draw(M.blade, N.cells * b); go(P.land, 1, 0); draw(M.tile, N.cells); }
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    },
    water(P, common, v, inv, ripples) { common(P.water, v); gl.uniformMatrix4fv(P.water.u.uInv, false, inv); gl.uniform4fv(P.water.u.uRipples, ripples); draw(M.card, 1); },
    clouds(P, common, v) { common(P.cloud, v); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); draw(M.card, DETAIL.clouds[tier] * 13); gl.depthMask(true); gl.disable(gl.BLEND); },
  };
}

// ---------------------------------------------------------------- the same bending, for working out what's under a finger
export function bendAt([x, y, z], [mx, mz], k) { const dx = x - mx, dz = z - mz, d = Math.hypot(dx, dz) || 1e-6, a = Math.min(d * k, 2.6), h = 1 / k + y, s = (Math.sin(a) * h) / d; return [dx * s, Math.cos(a) * h - 1 / k, dz * s]; }
/** Where a ray meets the ground, on the flat plane; null if it misses the ball. */
export function groundAt(eye, dir, [mx, mz], k) {
  const R = 1 / k, l = Math.hypot(...dir), d = dir.map((v) => v / l), oc = [eye[0], eye[1] + R, eye[2]], b = oc[0] * d[0] + oc[1] * d[1] + oc[2] * d[2], h = b * b - (oc[0] ** 2 + oc[1] ** 2 + oc[2] ** 2) + R * R; if (h < 0) return null;
  const t = -b - Math.sqrt(h), n = [0, 1, 2].map((i) => (oc[i] + d[i] * t) / R), s = Math.hypot(n[0], n[2]) || 1e-6, a = Math.acos(clamp(n[1], -1, 1)) * R; return [mx + (n[0] / s) * a, mz + (n[2] / s) * a];
}
/** The copy of a cell nearest to a point. */
export function nearest([x, z], [px, pz]) { let b = null, bd = 1e9; for (let g = 0; g < 4; g++) { const [ox, oz] = b || [x, z]; bd = 1e9; for (let i = 0; i < 7; i++) { const u = ox + LATTICE[i][0], v = oz + LATTICE[i][1], d = (u - px) ** 2 + (v - pz) ** 2; if (d < bd - 1e-9) { bd = d; b = [u, v]; } } if (b[0] === ox && b[1] === oz) break; } return b; }
