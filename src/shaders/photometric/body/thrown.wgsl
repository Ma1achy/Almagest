// What a hot world has thrown up: plumes of its vents, and the disc of droplets and rocks after a giant impact. The laws of the old picture maker (planet-lava/scene-globe.ts,
// plume and ring; noise of planet-lava/fast.ts), line by line, on the world's own old axes, in units of its radius. body/thrown.ts writes the table.
// Its rows (ThrownRows) are the last layer of the shared tables (tables.wgsl), which its number of layers finds: no buffer of its own. Every number there is a plain float.
fn thrown_row(i: u32) -> vec4f { return table_texel(textureNumLayers(ball_warm) - 1u, i); }
fn thrown_axis(d: vec3f) -> vec3f { return thrown_row(THROWN_AXES).xyz * d.x + thrown_row(THROWN_AXES + 1u).xyz * d.y + thrown_row(THROWN_AXES + 2u).xyz * d.z; }
// The noise's shuffled numbers.
fn thrown_p(i: i32) -> i32 { let k = u32(i) & 255u; return i32(thrown_row(THROWN_ORDER + k / 4u)[k % 4u]); }
fn thrown_g(h: i32, a: f32, b: f32, c: f32) -> f32 {
  let i = f32(thrown_p(h));
  let z = 1.0 - (2.0 * i + 1.0) / 256.0;
  let t = (i * 2.399963229728653) % 6.283185307179586;
  let r = sqrt(1.0 - z * z);
  return r * cos(t) * a + r * sin(t) * b + z * c;
}
fn thrown_n3(p: vec3f) -> f32 {
  let f = floor(p);
  let q = p - f;
  let i = vec3i(f) & vec3i(255);
  let w = q * q * q * (q * (q * 6.0 - 15.0) + 10.0);
  let A = thrown_p(i.x) + i.y;
  let B = thrown_p(i.x + 1) + i.y;
  let AA = thrown_p(A) + i.z;
  let AB = thrown_p(A + 1) + i.z;
  let BA = thrown_p(B) + i.z;
  let BB = thrown_p(B + 1) + i.z;
  let a = mix(thrown_g(AA, q.x, q.y, q.z), thrown_g(BA, q.x - 1.0, q.y, q.z), w.x);
  let b = mix(thrown_g(AB, q.x, q.y - 1.0, q.z), thrown_g(BB, q.x - 1.0, q.y - 1.0, q.z), w.x);
  let c = mix(thrown_g(AA + 1, q.x, q.y, q.z - 1.0), thrown_g(BA + 1, q.x - 1.0, q.y, q.z - 1.0), w.x);
  let d = mix(thrown_g(AB + 1, q.x, q.y - 1.0, q.z - 1.0), thrown_g(BB + 1, q.x - 1.0, q.y - 1.0, q.z - 1.0), w.x);
  return mix(mix(a, b, w.y), mix(c, d, w.y), w.z) * 1.6;
}
fn thrown_fbm(p: vec3f, l0: f32, oct: i32, gain: f32, fp: f32) -> f32 {
  var s = 0.0;
  var a = 1.0;
  var l = l0;
  for (var i = 0; i < oct; i++) {
    let w = l / fp;
    if (w < 2.0) { break; }
    s += a * select(1.0, (w - 2.0) / 2.0, w < 4.0) * thrown_n3(p / l + f32(i) * vec3f(17.3, -9.1, 5.7));
    a *= gain;
    l *= 0.5;
  }
  return s;
}
fn thrown_smooth(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
fn thrown_chance(x: u32, y: u32, z: u32) -> f32 {
  var h = (x * 0x8da6b343u) ^ (y * 0xd8163841u) ^ (z * 0xcb1ab31fu);
  h = (h ^ (h >> 15u)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12u)) * 0x297a2d39u;
  return f32(h ^ (h >> 15u)) / 4294967296.0;
}
struct ThrownHaze { light: vec3f, through: vec3f }
// Gas thrown up at steady speed and falling back: a column, and a canopy where paths turn over (envelope z = H - r2 / 4H). `t`: to the ground; `sun`: the way to the star, `L` its light.
fn thrown_plume(k: u32, X: vec3f, t: f32, sun: vec3f, L: vec3f, id: vec2u) -> ThrownHaze {
  // The way to its vent and height over the radius; density, colour; shade.
  let vent = thrown_row(THROWN_PLUMES + 3u * k);
  let cloud = thrown_row(THROWN_PLUMES + 3u * k + 1u);
  let way = vent.xyz;
  let H = vent.w;
  let dense = cloud.x;
  let colour = cloud.yzw;
  let E = thrown_row(THROWN_EYE).xyz;
  let rad = H * 2.3;
  let o = E - way;
  let b = dot(o, X);
  let q = b * b - dot(o, o) + rad * rad;
  if (q <= 0.0) { return ThrownHaze(vec3f(0.0), vec3f(1.0)); }
  let s = sqrt(q);
  let t0 = max(0.0, -b - s);
  let t1 = min(t, -b + s);
  if (t1 <= t0) { return ThrownHaze(vec3f(0.0), vec3f(1.0)); }
  let dt = (t1 - t0) / 70.0;
  let jit = thrown_chance(id.x, id.y, 77u);
  let cs = dot(X, sun);
  let g = 0.55;
  let ph = 0.5 * (1.0 - g * g) / (12.5663706 * pow(1.0 + g * g - 2.0 * g * cs, 1.5)) + 0.5 / 12.5663706;
  var tau = 0.0;
  for (var i = 0u; i < 70u; i++) {
    let tt = t0 + (f32(i) + jit) * dt;
    let p = o + X * tt;
    let up = dot(p, way);
    let r = sqrt(max(0.0, dot(p, p) - up * up));
    let at = E + X * tt;
    let alt = length(at) - 1.0;
    if (alt < 0.0) { continue; }
    let e = (alt - (H - r * r / (4.0 * H))) / H;
    if (e > 0.12) { continue; }
    let fil = 0.55 + 0.9 * clamp(0.5 + 1.1 * thrown_n3(vec3f(atan2(p.x * 1.3 + p.y * 0.7, p.z) * 7.0, r / H * 2.2, dense)) + 0.7 * thrown_n3(p / H * 6.0), 0.0, 1.0);
    let can = exp(-pow(e / select(0.10, 0.025, e > 0.0), 2.0));
    let jet = exp(-pow(r / (0.05 * H + 0.10 * alt), 2.0)) * 1.1 * exp(-alt / H * 0.8);
    let lit = clamp(dot(at, sun) * 6.0 + sqrt(2.0 * alt) * 6.0, 0.0, 1.0);
    tau += dense * dt / H * (can + select(0.0, 0.13, e < 0.0) + jet) * fil * lit;
  }
  return ThrownHaze((1.0 - exp(-tau)) * colour * L * ph, exp(-tau * thrown_row(THROWN_PLUMES + 3u * k + 2u).xyz));
}
// Debris disc after the impact: droplets and rocks, hot near the planet, in streaks drawn out by orbital shear. `ang`: width of the pixel, radians; the world's own glow is of 1720 K.
fn thrown_disc(X: vec3f, t: f32, sun: vec3f, L: vec3f, ang: f32) -> ThrownHaze {
  let N = normalize(vec3f(0.05, 0.30, 0.95));
  let E = thrown_row(THROWN_EYE).xyz;
  let d = dot(X, N);
  let e = -dot(E, N) / select(d, 1e-4, abs(d) < 1e-4);
  if (e <= 0.0 || e > t) { return ThrownHaze(vec3f(0.0), vec3f(1.0)); }
  let p = E + X * e;
  let r = length(p);
  if (r < 1.25 || r > 3.6) { return ThrownHaze(vec3f(0.0), vec3f(1.0)); }
  let fp = ang * e / max(0.05, abs(d));
  let th = atan2(p.y, p.x);
  let sp = th + 5.5 / sqrt(r) * 3.0;
  let n = thrown_fbm(vec3f(r, cos(sp) * 0.16, sin(sp) * 0.16), 0.24, 7, 0.62, fp);
  let cl = thrown_fbm(vec3f(cos(th) * r, sin(th) * r, 3.0), 0.30, 7, 0.62, fp);
  let prof = thrown_smooth(1.25, 1.55, r) * exp(-pow(max(0.0, r - 1.7) / 0.75, 1.4));
  let tau = prof * 1.3 * pow(thrown_smooth(-0.25, 0.75, n + 0.45 * cl), 1.5) / max(0.12, abs(d));
  let k = 1.0 - exp(-tau);
  let hot = 1480.0 * pow(r, -0.75) * (1.0 + 0.10 * cl);
  let own = 0.8 * melt_shines(hot) * glow_at(7u, hot).rgb;
  let b = -dot(p, sun);
  let off = sqrt(max(0.0, r * r - b * b));
  let sh = select(1.0, thrown_smooth(0.97, 1.0, off), b > 0.0 && off < 1.0);
  let cs = dot(X, sun);
  let ph = 0.6 / 12.5663706 + 0.4 * 0.51 / (12.5663706 * pow(1.49 - 1.4 * cs, 1.5));
  let pl = 0.25 * (1.0 - sqrt(1.0 - 1.0 / (r * r)));
  let world = melt_shines(1720.0) * glow_at(7u, 1720.0).rgb;
  return ThrownHaze(k * (own + 0.25 * (L * sh * ph + world * pl)), vec3f(1.0 - k));
}
// All of it before the ball or the sky behind it.
fn thrown_over(b: Ball, d: vec3f, id: vec2u, ang: f32) -> ThrownHaze {
  let head = thrown_row(THROWN_HEAD);
  if (head.z > 2.5 || head.z < 0.0) { return ThrownHaze(vec3f(0.0), vec3f(1.0)); }
  let X = normalize(thrown_axis(d));
  let E = thrown_row(THROWN_EYE).xyz;
  let B = dot(E, X);
  let D = B * B - dot(E, E) + 1.0;
  let t = select(1e9, -B - sqrt(max(D, 0.0)), D > 0.0 && B < 0.0);
  let l = light_at(BodyPoint(b.id, -b.dir, -1.0, 0.0), 0u);
  let sun = normalize(thrown_axis(l.dir));
  var o = ThrownHaze(vec3f(0.0), vec3f(1.0));
  if (head.z > 1.5) { return fell_orbit(X, t, sun, l.whole, id); }
  if (head.z > 0.0) { ground = u32(max(b.land, 1.0)) - 1u; o = thrown_disc(X, t, sun, l.whole, ang); }
  for (var k = 0u; k < min(u32(head.y), 4u); k++) { let h = thrown_plume(k, X, t, sun, l.whole, id); o.light += o.through * h.light; o.through *= h.through; }
  return o;
}

// The day a stone fell (cloud/dinosaurs, impact.py; body/fall.ts makes the tables). Rows, where those of plumes stand: way to the place, thickness; a way across, seconds since; the other way across, most
// that came down anywhere; light of the hot middle; light of the rays.
const FELL_HEIGHTS = 112.0;
const FELL_ANGLES = 160.0;
const FELL_BEARINGS = 256.0;
const FELL_FAR = 14.0;
const FELL_STEPS = 72u;
fn fell_texel(i: u32) -> vec2f { return table_texel(textureNumLayers(ball_warm) - THROWN_LAYERS, i).xy; }
// How much hangs at p, hot and rays; p in the world's radius from its middle.
fn fell_at(p: vec3f) -> vec2f {
  let r = length(p);
  if (r >= FELL_FAR || r < 1.0) { return vec2f(0.0); }
  let a = thrown_row(THROWN_PLUMES).xyz;
  let u = clamp(log(1.0 + 8.0 * (r - 1.0)) / log(1.0 + 8.0 * (FELL_FAR - 1.0)) * (FELL_HEIGHTS - 1.0), 0.0, FELL_HEIGHTS - 1.001);
  let x = dot(p, thrown_row(THROWN_PLUMES + 1u).xyz);
  let y = dot(p, thrown_row(THROWN_PLUMES + 2u).xyz);
  let v = clamp(sqrt(atan2(length(vec2f(x, y)), dot(p, a)) / 3.14159265) * (FELL_ANGLES - 1.0), 0.0, FELL_ANGLES - 1.001);
  let i = u32(v) * u32(FELL_HEIGHTS) + u32(u);
  let h = u32(FELL_HEIGHTS);
  let n = mix(mix(fell_texel(i), fell_texel(i + 1u), fract(u)), mix(fell_texel(i + h), fell_texel(i + h + 1u), fract(u)), fract(v));
  return n * vec2f(1.0, fell_round(x, y));
}
// Share of the rays by bearing.
fn fell_round(x: f32, y: f32) -> f32 {
  let w = fract(atan2(y, x) / 6.28318531 + 1.0) * FELL_BEARINGS;
  let first = u32(FELL_HEIGHTS * FELL_ANGLES + FELL_ANGLES);
  return mix(fell_texel(first + u32(w) % 256u).x, fell_texel(first + (u32(w) + 1u) % 256u).x, fract(w));
}
// All along a ray from `o`: hot and rays, each piece of the way counted `far` to the power given: 0 for how thick it is, 2 for how many a solid angle holds, by which `ground` went.
fn fell_along(o: vec3f, X: vec3f, t: f32, wide: bool, id: vec2u) -> vec2f {
  let b = dot(o, X);
  // The last rays of the old pictures reach some three radii up in the first half hour.
  let top = 1.0 + min(FELL_FAR - 1.0, 0.004 * thrown_row(THROWN_PLUMES + 1u).w);
  let q = b * b - dot(o, o) + top * top;
  if (q <= 0.0) { return vec2f(0.0); }
  let t0 = max(0.0, -b - sqrt(q));
  let t1 = min(t, -b + sqrt(q));
  if (t1 <= t0) { return vec2f(0.0); }
  let dt = (t1 - t0) / f32(FELL_STEPS);
  let jit = thrown_chance(id.x, id.y, 78u);
  var n = vec2f(0.0);
  for (var i = 0u; i < FELL_STEPS; i++) { let s = t0 + (f32(i) + jit) * dt; n += fell_at(o + X * s) * dt * select(1.0, s * s, wide); }
  return n;
}
// From orbit (`orbit`): what hangs there, its dust lit by the sun and its own glow; under it the closing soot, what comes down and shines, and the place itself. `sun`: the way to it, `L` its light.
fn fell_orbit(X: vec3f, t: f32, sun: vec3f, L: vec3f, id: vec2u) -> ThrownHaze {
  let E = thrown_row(THROWN_EYE).xyz;
  let S = thrown_row(THROWN_PLUMES);
  let T = thrown_row(THROWN_PLUMES + 1u).w;
  let card = L / 3.14159265;
  let n = fell_along(E, X, t, false, id) * S.w;
  let dust = 1.0 - exp(-(n.x + n.y));
  // The old picture held its glow down to what its paper could show: 34 cards for the sun's face, which is of 46 000.
  let own = (n.x * thrown_row(THROWN_PLUMES + 3u).rgb + n.y * thrown_row(THROWN_PLUMES + 4u).rgb) / max(n.x + n.y, 1e-9) * 34.0 / 46200.0 * exp(-T / 900.0);
  var o = ThrownHaze(dust * (vec3f(0.16, 0.13, 0.105) * 0.9 * card + own), vec3f(1.0 - 0.8 * dust));
  if (t > 1e8) { return o; }
  let p = E + X * t;
  let ang = acos(clamp(dot(p, S.xyz), -1.0, 1.0));
  let mu = pow(max(dot(p, sun), 0.0), 0.9);
  let shade = thrown_fbm(p, 0.5, 5, 0.6, 0.01);
  let soot = select(0.0, (0.55 + 0.45 * min(1.0, T / 9000.0)) / (1.0 + exp((ang - min(3.2, 0.02 + 7800.0 * max(0.0, T - 500.0) / 6371e3)) / 0.10)), T > 600.0);
  let j = clamp(sqrt(ang / 3.14159265) * (FELL_ANGLES - 1.0), 0.0, FELL_ANGLES - 1.001);
  let first = u32(FELL_HEIGHTS * FELL_ANGLES) + u32(j);
  let down = mix(fell_texel(first), fell_texel(first + 1u), fract(j));
  let falls = (down.x + down.y * fell_round(dot(p, thrown_row(THROWN_PLUMES + 1u).xyz), dot(p, thrown_row(THROWN_PLUMES + 2u).xyz))) / thrown_row(THROWN_PLUMES + 2u).w;
  let under = soot * vec3f(0.050, 0.040, 0.032) * (1.0 + 0.35 * shade * 3.0) * mu * card
    + select(0.0, min(1.0, falls) * min(1.0, 1.6 * exp(-T / 7000.0)), T > 400.0) * vec3f(1.5, 0.34, 0.06) * 1.1 * card
    + exp(-pow(ang / 0.035, 2.0)) * vec3f(1.6, 0.55, 0.16) * 2.2 * exp(-T / 5000.0) * card;
  o.light += o.through * under;
  o.through *= 1.0 - 0.93 * soot;
  return o;
}
// Noise in the angle round the foot of the plume and in height, so that columns rise and fan out (`rag`).
fn fell_rag(side: f32, high: f32) -> f32 {
  let a = atan2(side, max(high, 0.0) + 0.10) / 3.14159265 + 0.5;
  let r = min(length(vec2f(side, high + 0.1)), 1.2) / 1.2;
  var s = 0.0;
  var k = 5.0;
  var amp = 0.9;
  for (var i = 0u; i < 5u; i++) { s += amp * 2.2 * thrown_n3(vec3f(a * k * 2.0, r * k * 0.9, 7.3 * f32(i))); k *= select(2.0, 1.8, i == 0u); amp *= select(0.58, 0.77, i == 0u); }
  return exp(1.15 * s);
}
// From the ground (`ground`): behind the land and its air. A third of the front shows hot droplets, the rest is their own cooled dust.
fn fell_sky(d: vec3f, id: vec2u) -> ThrownHaze {
  let X = normalize(thrown_axis(d));
  let E = thrown_row(THROWN_EYE).xyz;
  let S = thrown_row(THROWN_PLUMES);
  let n = fell_along(E, X, 1e9, true, id) * S.w;
  if (n.x + n.y < 1e-4) { return ThrownHaze(vec3f(0.0), vec3f(1.0)); }
  let up = normalize(E);
  let foot = normalize(S.xyz - up * dot(S.xyz, up));
  let el = dot(X, up);
  let ahead = max(dot(X, foot), 1e-3);
  let cover = 1.0 - exp(-(n.x + n.y) * fell_rag(dot(X, cross(foot, up)) / ahead, el / ahead));
  let own = (n.x * thrown_row(THROWN_PLUMES + 3u).rgb + n.y * thrown_row(THROWN_PLUMES + 4u).rgb) / (n.x + n.y);
  return ThrownHaze(0.30 * cover * own, vec3f(1.0 - 0.8 * cover));
}

// The head of a comet (`coma`): dust that leaves its nucleus evenly and so thins with the square of the way (cloud/planet-air, air.py, comet). By the angle the ray makes seen from the nucleus' middle its
// depth grows evenly, so the steps are even in that angle. Rows, where those of plumes stand: share scattered in each band, and depth of all of it straight up from the ground, in radii; share of light lost to a ray,
// which is what is taken and what is scattered but for the part that goes on nearly straight ahead, and how far out the dust ends, in radii (0: nowhere); behind them, in place of the noise's numbers, the phase function at 64 angles, pi (i/63)^2. Light that the dust sends on more than once is left out (up to 7 % near the ground in the old program).
const COMA_STEPS = 40u;
fn coma_phase(c: f32) -> vec3f {
  let x = clamp(sqrt(acos(clamp(c, -1.0, 1.0)) / 3.14159265) * 63.0, 0.0, 62.999);
  let i = u32(x);
  return mix(thrown_row(THROWN_ORDER + i).xyz, thrown_row(THROWN_ORDER + i + 1u).xyz, fract(x));
}
// Share of the star's light that gets past the nucleus to p, `wide` the star's half width. On an uneven one by its own shape, at its coarsest.
fn coma_shade(p: vec3f, sun: vec3f, wide: f32) -> f32 {
  let c = dot(p, sun);
  let off = length(p - sun * c);
  let R = lands.bodies[ground].radius;
  let shaped = thrown_row(THROWN_PLUMES + 2u).x > 0.5;
  let most = select(1.0, 1.0 + lands.bodies[ground].top / R, shaped);
  if (c > select(0.0, most, shaped) || off > most + 4.0 * wide * abs(c)) { return 1.0; }
  if (!shaped) { let soft = max(wide * -c, 1e-4); return smoothstep(1.0 - soft, 1.0 + soft, off); }
  // From where the line to the star enters the reach of its ground to where it leaves it.
  let half = sqrt(max(most * most - off * off, 0.0));
  let from_ = max(-c - half, 0.0);
  let to = -c + half;
  var open = 1.0;
  for (var i = 0u; i < 14u; i++) {
    let s = from_ + (to - from_) * (f32(i) + 0.5) / 14.0;
    let q = p + sun * s;
    let r = max(length(q), 1e-6);
    let gap = r - 1.0 - land_h(q / r - lands.bodies[ground].under, 1.0) / R;
    open = min(open, smoothstep(-0.02, 0.02 + wide * s, gap));
    if (open <= 0.0) { break; }
  }
  return open;
}
// How much of its dust flies at p: of open ice straight under it when that dust left (the ground has turned since), and of the sunlight there (coma.ts makes the maps, on the ground's own axes).
// Near the ground each jet is by itself, farther out neighbours run together.
const COMA_WIDE = 96u;
const COMA_TALL = 48u;
fn coma_place(x: f32, y: f32) -> vec4f {
  let layer = textureNumLayers(ball_warm) - THROWN_LAYERS;
  let u = fract(x) * f32(COMA_WIDE) + f32(COMA_WIDE) - 0.5;
  let v = clamp(y * f32(COMA_TALL) - 0.5, 0.0, f32(COMA_TALL) - 1.001);
  let i = u32(u);
  let a = i % COMA_WIDE;
  let b = (i + 1u) % COMA_WIDE;
  let j = u32(v) * COMA_WIDE;
  return mix(mix(table_texel(layer, j + a), table_texel(layer, j + b), fract(u)), mix(table_texel(layer, j + COMA_WIDE + a), table_texel(layer, j + COMA_WIDE + b), fract(u)), fract(v));
}
fn coma_flies(p: vec3f) -> f32 {
  let how = thrown_row(THROWN_PLUMES + 2u);
  if (how.z < 0.5) { return 1.0; }
  let r = max(length(p), 1e-3);
  let x = atan2(p.y, p.x) / 6.28318531;
  let y = asin(clamp(p.z / r, -1.0, 1.0)) / 3.14159265 + 0.5;
  let turned = how.y * max(r - 1.0, 0.0);
  let far = 1.0 - clamp(1.0 / r, 0.0, 1.0);
  let ice = coma_place(x + turned / 6.28318531, y).xy;
  let lit = coma_place(x, y).zw;
  // Grains do not all fly equally fast: after a good part of a turn no fan is left of a patch, only its belt.
  let layer = textureNumLayers(ball_warm) - THROWN_LAYERS;
  let belt = table_texel(layer, COMA_WIDE * COMA_TALL + min(u32(y * f32(COMA_TALL)), COMA_TALL - 1u)).x;
  return mix(mix(ice.x, ice.y, far), belt, smoothstep(0.7, 4.0, abs(turned))) * mix(lit.x, lit.y, far);
}
// From the eye at E, in radii from the nucleus' middle, to `t` along X. `sun`: the way to the star, `L` its light there.
fn coma_along(E: vec3f, X: vec3f, t: f32, sun: vec3f, L: vec3f, wide: f32, jit: f32) -> ThrownHaze {
  let sent = thrown_row(THROWN_PLUMES);
  let lost = thrown_row(THROWN_PLUMES + 1u);
  let ext = lost.xyz;
  let mid = -dot(E, X);
  let q = max(length(E + X * mid), 1e-3);
  let a = atan2(-mid, q);
  if (lost.w > 0.0 && q >= lost.w) { return ThrownHaze(vec3f(0.0), vec3f(1.0)); }
  let ends = select(1e7, mid + sqrt(max(lost.w * lost.w - q * q, 0.0)), lost.w > 0.0);
  let b = atan2(min(t, ends) - mid, q);
  let da = (b - a) / f32(COMA_STEPS);
  if (da <= 0.0) { return ThrownHaze(vec3f(0.0), vec3f(1.0)); }
  let phase = coma_phase(dot(X, sun)) / 12.5663706;
  let sunward = coma_flies(sun * 2.0);
  var light = vec3f(0.0);
  var past = 0.0;
  for (var i = 0u; i < COMA_STEPS; i++) {
    let s = mid + q * tan(a + (f32(i) + jit) * da);
    let p = E + X * s;
    let r = length(p);
    let flies = coma_flies(p);
    let step = sent.w * flies * da / q;
    // The dust between here and the star: the angle between the two ways, over how far the line passes the middle.
    let c = clamp(dot(p, sun) / r, -1.0, 1.0);
    let before = 0.5 * (flies + sunward) * sent.w * acos(c) / (r * max(sqrt(1.0 - c * c), 1e-3));
    light += exp(-ext * (past + 0.5 * step + min(before, 50.0))) * step * coma_shade(p, sun, wide);
    past += step;
  }
  return ThrownHaze(light * sent.xyz * phase * L, exp(-ext * past));
}
// What the eye sees is before the nucleus where the ray ends on it, `far` km off, and all along the ray where it does not.
struct ComaSeen { near: ThrownHaze, all: ThrownHaze }
fn coma_seen(d: vec3f, far: f32, id: vec2u) -> ComaSeen {
  let b = balls[u32(thrown_row(THROWN_HEAD).x)];
  ground = u32(max(b.land, 1.0)) - 1u;
  let X = normalize(thrown_axis(d));
  let E = thrown_row(THROWN_EYE).xyz;
  let l = light_at(BodyPoint(b.id, -b.dir, -1.0, 0.0), 0u);
  let sun = normalize(thrown_axis(l.dir));
  let jit = thrown_chance(id.x, id.y, 79u);
  let all = coma_along(E, X, 1e9, sun, l.whole, l.width, jit);
  if (far <= 0.0) { return ComaSeen(all, all); }
  return ComaSeen(coma_along(E, X, far / thrown_row(THROWN_HEAD).w, sun, l.whole, l.width, jit), all);
}
