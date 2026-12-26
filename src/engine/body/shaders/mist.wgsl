// Mist: falling water and cloud that hangs about one thing (src/engine/surface/mist.ts), as a field in the one march of the air. The list lies behind the air's tables, so
// it needs no binding of its own. A ray first notes the bodies it crosses (mist_gather); the march of the air takes each in when it comes to it (mist_met). Without a list
// that is one comparison a ray and one a step. Forms by alien-lands/more.rs (cloud/alien-lands). Lengths in m, from the eye on the view's axes. Goes with air.wgsl.
const MIST_FALL_STEPS = 24u;
const MIST_PUFF_STEPS = 16u;
const MIST_HITS = 6u;   // on one ray; what lies behind six is hidden or thin
struct MistBody { at: vec3f, sort: u32, half: vec3f, loss: f32, x: vec3f, size: f32, y: vec3f, seed: f32, z: vec3f, reach: f32, wind: vec2f, pull: f32, there: f32 }
struct MistHit { light: vec3f, left: f32, at: f32 }   // at: km along the ray to where its light comes from
var<private> mist_hits: u32;
var<private> mist_list: array<MistHit, MIST_HITS>;
fn mist_count() -> u32 { return u32(air.mist.x); }
fn mist_body(i: u32) -> MistBody {
  let o = i * 6u;
  let a = air.mists[o]; let b = air.mists[o + 1u]; let c = air.mists[o + 2u]; let d = air.mists[o + 3u]; let e = air.mists[o + 4u]; let f = air.mists[o + 5u];
  return MistBody(a.xyz, u32(a.w), b.xyz, b.w, c.xyz, c.w, d.xyz, d.w, e.xyz, e.w, f.xy, f.z, f.w);
}
fn mist_own(m: MistBody, v: vec3f) -> vec3f { return vec3f(dot(v, m.x), dot(v, m.y), dot(v, m.z)); }
fn mist_mid(m: MistBody) -> vec3f { return m.at - m.z * select(0.0, 0.5 * m.half.z, m.sort == 1u || m.sort == 6u); }
fn mist_hash(c: vec3i) -> f32 {
  var h = (bitcast<u32>(c.x) * 0x8da6b343u) ^ (bitcast<u32>(c.y) * 0xd8163841u) ^ (bitcast<u32>(c.z) * 0xcb1ab31fu);
  h = (h ^ (h >> 15u)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12u)) * 0x297a2d39u;
  return f32((h ^ (h >> 15u)) & 0xffffffu) / 8388608.0 - 1.0;
}
// Between -1 and 1.
fn mist_noise(p: vec3f) -> f32 {
  let c = floor(p);
  let f = p - c;
  let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let i = vec3i(c);
  let a = mix(mix(mist_hash(i), mist_hash(i + vec3i(1, 0, 0)), w.x), mix(mist_hash(i + vec3i(0, 1, 0)), mist_hash(i + vec3i(1, 1, 0)), w.x), w.y);
  let b = mix(mix(mist_hash(i + vec3i(0, 0, 1)), mist_hash(i + vec3i(1, 0, 1)), w.x), mix(mist_hash(i + vec3i(0, 1, 1)), mist_hash(i + vec3i(1, 1, 1)), w.x), w.y);
  return mix(a, b, w.z);
}
fn mist_fbm(p0: vec3f, n: u32) -> f32 {
  var p = p0;
  var a = 0.5;
  var s = 0.0;
  for (var i = 0u; i < n; i++) { s += a * mist_noise(p); a *= 0.5; p = vec3f(p.x * 1.6 + p.y * 1.2 + 3.7, p.y * 1.6 - p.x * 1.2 + 1.3, p.z * 2.0 + 5.1); }
  return s;
}
// Light lost for each metre in a puff. q: from its middle on its own axes, m.
fn mist_puff(m: MistBody, q: vec3f, fine: u32) -> f32 {
  var r = q / m.half;
  if (r.z < 0.0) { r.z *= 1.0 + m.wind.x; }   // flatter below
  let e = 1.0 - dot(r, r);
  if (e <= 0.0) { return 0.0; }
  let s = q / m.size + vec3f(m.seed * 7.3, m.seed * 3.1, m.seed);
  let n = 1.5 * mist_fbm(s, fine) - 0.25 * abs(mist_fbm(s * 2.7 + vec3f(5.0, 1.0, 2.0), max(fine, 2u) - 1u));
  return m.loss * smoothstep(0.0, 0.75, e * 0.85 + n - 0.42) * smoothstep(0.0, 0.55, e);
}
// Fog that lies level (more.rs `loss`, kind 2): thick below, torn above.
fn mist_layer(m: MistBody, p: vec3f, fine: u32) -> f32 {
  let q = p / m.half;
  let e = 1.0 - q.x * q.x - q.y * q.y;
  if (abs(q.z) > 1.0 || e <= 0.0) { return 0.0; }
  let n = mist_fbm(vec3f(p.xy, p.z * 1.9) / m.size + vec3f(m.seed * 7.3, m.seed * 3.1, m.seed), fine);
  let top = 0.55 + 0.9 * n;
  return m.loss * smoothstep(0.0, 0.3, e) * (1.0 - smoothstep(top - 0.55, top, q.z)) * (0.55 + 0.9 * clamp(0.5 + n, 0.0, 1.0)) * smoothstep(-1.0, -0.8, q.z);
}
// Falling water, followed by the moment it left the lip: a sheet, then clots, then drops that air holds up. Loss is 3 times the share of water over the drops' width.
// q: from the lip; x its way out, y along it, z up. The sheet parts near 6 q^0.32 m (Horeni).
fn mist_fall(m: MistBody, q: vec3f, fine: u32) -> f32 {
  let h = -q.z;
  if (h < 0.0 || h > m.half.z) { return 0.0; }
  let lip = 6.0 * pow(m.loss, 0.32);
  let part = h / lip;
  let mist = 1.0 - exp(-pow(h / (24.0 * lip), 1.6));   // share of the water that is mist by now
  let vt = 24.0 * (1.0 - mist) + 5.0 * mist;
  let k = min(h * m.pull / (vt * vt), 40.0);
  let e2 = exp(min(k, 8.0));
  let took = vt / m.pull * select(log(e2 + sqrt(max(e2 * e2 - 1.0, 0.0))), k + 0.6931, k > 8.0);
  let v = max(vt * sqrt(max(1.0 - exp(-2.0 * h * m.pull / (vt * vt)), 1e-4)), m.size);
  let born = air.mist.y - took;
  let sway = 0.05 * h * (0.35 + mist);
  let mid = m.wind * mist * 0.55 * took + sway * vec2f(mist_noise(vec3f(born * 0.33, m.seed, 1.0)), mist_noise(vec3f(born * 0.33, m.seed, 7.0)));
  let away = m.size * min(took, 1.5 + 0.2 * took);
  let wide = vec2f(0.10 + 0.018 * h + 0.085 * mist * h, m.half.x * (1.0 - 0.35 * clamp(part / 3.0, 0.0, 1.0) * (1.0 - mist)) + (0.018 + 0.085 * mist) * h);
  let a = vec2f(q.x - away, q.y) - mid;
  let r = a / wide;
  let b2 = r.y * r.y;
  // It thins to nothing at the foot of what is followed.
  let e = exp(-r.x * r.x) * exp(-b2 * (0.8 + b2)) * smoothstep(m.half.z, 0.8 * m.half.z, h);
  if (e < 0.004) { return 0.0; }
  let big = 1.0 / (0.55 + 0.05 * h);
  let c = vec2f(a.y * big, born * 1.5);
  // The lattice is turned and bent, another way for each size, so that no squares show.
  let bend = mist_noise(vec3f(c.x * 0.7 + 0.31 * c.y, c.y * 0.6 - 0.27 * c.x, m.seed + 50.0));
  var n = 0.0;
  let sizes = array<vec4f, 4>(vec4f(1.0, 0.45, 0.62, 0.0), vec4f(2.3, 1.15, 0.44, 9.0), vec4f(5.1, 0.7, 0.32, 19.0), vec4f(11.7, 1.9, 0.21, 29.0));
  for (var i = 0u; i < min(fine, 4u); i++) {
    let z = sizes[i];
    let g = vec2f(c.x * z.x + 0.55 * bend, c.y * z.x * 0.95 + 0.4 * bend);
    n += z.z * mist_noise(vec3f(g.x * cos(z.y) - g.y * sin(z.y), g.x * sin(z.y) + g.y * cos(z.y), m.seed + z.w + 0.6 * a.x * big * z.x));
  }
  let open = smoothstep(0.4, 2.0, part) * (1.0 - 0.45 * mist);
  let clot = smoothstep(-0.5 + 0.55 * open, 0.15 + 0.85 * open, n);
  var lace = 1.0;
  if (mist > 0.02) {
    let z = q.z * 0.42 + took * 1.1;
    let w = vec3f(q.x * 0.83 + z * 0.41 - q.y * 0.37, q.y * 0.86 - z * 0.33 + q.x * 0.29, z * 0.85 + 0.35 * q.x + 0.4 * q.y) / (1.6 + 0.07 * h);
    lace = clamp(0.62 + 1.15 * mist_fbm(w + vec3f(m.seed), max(fine, 3u)), 0.0, 1.0);
  }
  let water = m.loss * 2.0 * m.half.x / (v * wide.x * wide.y * 3.1416);
  let drop = 0.009 * (1.0 - mist) * (1.0 - mist) + 0.0011;
  return e * min(3.0 * water / drop, 14.0) * ((1.0 - mist) * clot * (1.0 + 0.8 * open) + mist * lace * lace);
}
// The cloud over an old place, from its grid (makers/land/cloud.ts): loss a metre, between its cells as the old picture maker read them. Its head: cells each way and how many
// a node of light has, nodes each way, where they begin; then colour, how far light is thrown on, a cell's width, the bend of the globe, the thickest.
fn mist_number(i: u32) -> f32 { return bitcast<f32>(air.store[i]); }
fn mist_cell(i: u32) -> f32 { let r = f32((air.store[16u + i / 4u] >> (8u * (i % 4u))) & 255u) / 255.0; return r * r; }
// Where a place lies in the box, m from its low corner: heights are over the round ground.
fn mist_boxed(m: MistBody, q: vec3f) -> vec3f { return vec3f(q.xy + m.half.xy, q.z + m.pull + dot(q.xy, q.xy) * mist_number(13u) + m.size); }
fn mist_store(m: MistBody, q: vec3f) -> f32 {
  let n = vec3u(air.store[0], air.store[1], air.store[2]);
  let p = mist_boxed(m, q) / mist_number(12u) - 0.5;
  if (any(p < vec3f(0.0)) || any(p >= vec3f(n) - 1.0)) { return 0.0; }
  let i = vec3u(floor(p));
  let f = p - vec3f(i);
  let o = (i.z * n.y + i.y) * n.x + i.x;
  let u = o + n.x * n.y;
  let a = mix(mix(mist_cell(o), mist_cell(o + 1u), f.x), mix(mist_cell(o + n.x), mist_cell(o + n.x + 1u), f.x), f.y);
  let b = mix(mix(mist_cell(u), mist_cell(u + 1u), f.x), mix(mist_cell(u + n.x), mist_cell(u + n.x + 1u), f.x), f.y);
  return m.loss * mix(a, b, f.z);
}
// What reaches a place in it of the sun it was lit for, and of the open sky.
fn mist_store_lit(m: MistBody, q: vec3f) -> vec2f {
  let n = vec3u(air.store[4], air.store[5], air.store[6]);
  let p = clamp(mist_boxed(m, q) / (mist_number(12u) * f32(air.store[3])), vec3f(0.0), vec3f(n) - 1.001);
  let i = vec3u(floor(p));
  let f = p - vec3f(i);
  let o = air.store[7] + (i.z * n.y + i.y) * n.x + i.x;
  let u = o + n.x * n.y;
  let a = mix(mix(unpack2x16unorm(air.store[o]), unpack2x16unorm(air.store[o + 1u]), f.x), mix(unpack2x16unorm(air.store[o + n.x]), unpack2x16unorm(air.store[o + n.x + 1u]), f.x), f.y);
  let b = mix(mix(unpack2x16unorm(air.store[u]), unpack2x16unorm(air.store[u + 1u]), f.x), mix(unpack2x16unorm(air.store[u + n.x]), unpack2x16unorm(air.store[u + n.x + 1u]), f.x), f.y);
  return mix(a, b, f.z);
}
// The light that melt and lightning throw on a place in it, once scattered: for each node the logarithm of how much of a black body's, of 48 from e^-44, and the step of that
// body's heat; then the bands' light of each step, 64 from 600 K to 24000 K (makers/land/cloud.ts, engine/body/cloud.ts). Where there is none its place in the head is 0.
fn mist_lamp_at(i: u32) -> vec4f {
  let a = unpack2x16unorm(air.store[i]);
  if (a.x <= 0.0) { return vec4f(0.0); }
  let x = min(a.y * 63.0, 62.999);
  let g = air.store[15] + (air.store[4] * air.store[5] * air.store[6]) + 3u * u32(x);
  let low = vec3f(mist_number(g), mist_number(g + 1u), mist_number(g + 2u));
  let high = vec3f(mist_number(g + 3u), mist_number(g + 4u), mist_number(g + 5u));
  return vec4f(exp(mix(low, high, fract(x)) + 48.0 * a.x - 44.0), 0.0);
}
fn mist_store_lamp(m: MistBody, q: vec3f) -> vec3f {
  let n = vec3u(air.store[4], air.store[5], air.store[6]);
  let p = clamp(mist_boxed(m, q) / (mist_number(12u) * f32(air.store[3])), vec3f(0.0), vec3f(n) - 1.001);
  let i = vec3u(floor(p));
  let f = p - vec3f(i);
  let o = air.store[15] + (i.z * n.y + i.y) * n.x + i.x;
  let u = o + n.x * n.y;
  let a = mix(mix(mist_lamp_at(o), mist_lamp_at(o + 1u), f.x), mix(mist_lamp_at(o + n.x), mist_lamp_at(o + n.x + 1u), f.x), f.y);
  let b = mix(mix(mist_lamp_at(u), mist_lamp_at(u + 1u), f.x), mix(mist_lamp_at(u + n.x), mist_lamp_at(u + n.x + 1u), f.x), f.y);
  return mix(a, b, f.z).rgb;
}
// Noise of cloud/rivers-lakes (src/makers/ground/rivers/src/pat.rs: hash, g2, gn), number for number, for its falling water here and its rivers' skin (stream.wgsl). The product is a function of its own, so
// that a test whose numbers are doubles can put another in its place.
fn stream_mul(a: u32, b: u32) -> u32 { return a * b; }
fn stream_hash(x: i32, y: i32, z: i32, s: u32) -> u32 { var h = stream_mul(bitcast<u32>(x), 0x8da6b343u) ^ stream_mul(bitcast<u32>(y), 0xd8163841u) ^ stream_mul(bitcast<u32>(z), 0xcb1ab31fu) ^ stream_mul(s, 0x9e3779b1u); h = stream_mul(h ^ (h >> 15u), 0x2c1b3c6du); h = stream_mul(h ^ (h >> 12u), 0x297a2d39u); return h ^ (h >> 15u); }
fn stream_ease(t: vec2f) -> vec2f { return t * t * t * (t * (t * 6.0 - 15.0) + 10.0); }
fn stream_lean(h: u32, p: vec2f) -> f32 {
  switch (h & 7u) { case 0u: { return p.x + 0.4 * p.y; } case 1u: { return -p.x + 0.4 * p.y; } case 2u: { return p.y - 0.4 * p.x; } case 3u: { return -p.y - 0.4 * p.x; }
    case 4u: { return 0.8 * (p.x + p.y); } case 5u: { return 0.8 * (p.x - p.y); } case 6u: { return 0.8 * (-p.x - p.y); } default: { return 0.8 * (p.y - p.x); } }
}
fn stream_noise(p: vec2f, s: u32) -> f32 {
  let f = floor(p); let a = p - f; let c = vec2i(f); let u = stream_ease(a);
  let n0 = mix(stream_lean(stream_hash(c.x, c.y, 0, s), a), stream_lean(stream_hash(c.x + 1, c.y, 0, s), a - vec2f(1.0, 0.0)), u.x);
  let n1 = mix(stream_lean(stream_hash(c.x, c.y + 1, 0, s), a - vec2f(0.0, 1.0)), stream_lean(stream_hash(c.x + 1, c.y + 1, 0, s), a - vec2f(1.0, 1.0)), u.x);
  return 1.25 * mix(n0, n1, u.y);
}
fn stream_lean3(h: u32, p: vec3f) -> f32 {
  var u = p.x; var v = p.y;
  switch (h & 3u) { case 0u: {} case 1u: { u = p.y; v = p.z; } case 2u: { u = p.z; v = p.x; } default: { u = p.x + 0.3 * p.z; v = p.y - 0.3 * p.z; } }
  return select(-u, u, (h & 4u) > 0u) + select(-v, v, (h & 8u) > 0u);
}
fn stream_noise3(p: vec3f, s: u32) -> f32 {
  let f = floor(p); let a = p - f; let c = vec3i(f); let w = a * a * a * (a * (a * 6.0 - 15.0) + 10.0);
  var n = array<f32, 2>(0.0, 0.0);
  for (var k = 0; k < 2; k++) { let q = a - vec3f(0.0, 0.0, f32(k));
    n[k] = mix(mix(stream_lean3(stream_hash(c.x, c.y, c.z + k, s), q), stream_lean3(stream_hash(c.x + 1, c.y, c.z + k, s), q - vec3f(1.0, 0.0, 0.0)), w.x),
      mix(stream_lean3(stream_hash(c.x, c.y + 1, c.z + k, s), q - vec3f(0.0, 1.0, 0.0)), stream_lean3(stream_hash(c.x + 1, c.y + 1, c.z + k, s), q - vec3f(1.0, 1.0, 0.0)), w.x), w.y); }
  return mix(n[0], n[1], w.z);
}
// Some of the noises a form is made of, all from one call. How many is data to a compiler, or it would lay out as many copies of the noise.
fn noises2(p: array<vec2f, 6>, s: array<u32, 6>) -> array<f32, 6> { var q = p; var t = s; var o: array<f32, 6>; for (var i = 0u; i < select(6u, 0u, p[0].x > 1e30); i++) { if (t[i] > 0u) { o[i] = stream_noise(q[i], t[i]); } } return o; }
// Its parameters have names that no law uses: the interpreter of the tests mixes up a caller's variable and a parameter of one name.
fn noises3(at0: vec3f, at1: vec3f, at2: vec3f, seeds: vec3u) -> vec3f { var at = array<vec3f, 3>(at0, at1, at2); var o = vec3f(0.0); for (var i = 0u; i < select(3u, 0u, at0.x > 1e30); i++) { if (seeds[i] > 0u) { o[i] = stream_noise3(at[i], seeds[i]); } } return o; }
// One drop of a fall of cloud/rivers-lakes (waters.rs, Drop::at and mist): x how much light is lost a metre, y how solid the water is there, 0 to 1. q: from the middle of its lip, x out, y along, z up. In the body's numbers:
// half: half the lip's width, how far it is looked for to each side, how far it falls; loss: flow a metre of lip, m2/s; size: speed at the lip; pull; seed: that of the noises, and 1000 for each lip above it; wind: the lip's own y, and whether the fall is a single one with the lip's own place (drop_lip).
// Where the lip is on the maker's axes, m, for the drift of the spray: x and z, in one number to a sixty-fourth of a metre.
fn drop_lip(m: MistBody) -> vec2f { let k = floor(m.wind.y / 2.0); let z = floor(k / 4096.0); return vec2f(k - z * 4096.0 - 3072.0, z) / 64.0; }
fn drop_far(m: MistBody) -> f32 { return m.size * sqrt(2.0 * m.half.z / m.pull); }
fn drop_mist(p: vec3f, q: vec3f, r: f32, high: f32, much: f32) -> f32 {
  if (q.z < 0.0 || q.z > 2.2 * high) { return 0.0; }
  let r2 = dot(q.xy, q.xy) / (r * r);
  if (r2 > 6.0) { return 0.0; }
  let t = air.mist.y;
  let m = p - vec3f(0.9, 0.35, 0.25) * t;
  let v = noises3(m * (1.1 / r) + vec3f(0.0, 0.0, -0.5 * t), m * (2.9 / r) + vec3f(0.0, 0.0, -0.9 * t), m * (7.0 / r) + vec3f(0.0, 0.0, -1.7 * t), vec3u(41u, 42u, 43u));
  let n = 0.6 * v.x + 0.4 * v.y + 0.22 * v.z;
  return much * exp(-r2 * 0.9) * exp(-q.z / high) * smoothstep(-0.40, 0.55, n + 0.25 * exp(-q.z / high));
}
fn mist_drop(m: MistBody, q: vec3f) -> vec2f {
  let f = -q.z;
  let sd = u32(m.seed) % 1000u; let lip = floor(m.seed / 1000.0); let t = air.mist.y;
  var o = vec2f(0.0);
  if (f >= -0.1 && f <= m.half.z + 0.1) {
    let h = max(f, 0.0);
    let tau = sqrt(2.0 * h / m.pull);
    if (abs(q.y) <= m.half.x + 0.045 * h + 0.4) {
      let born = t - tau;
      let src = q.y / (1.0 + 0.030 * h / max(m.half.x, 0.5));
      let part = min(h / (6.0 * pow(m.loss, 0.32)), 1.6);
      let y = q.y + m.wind.x;
      let v = noises2(array<vec2f, 6>(vec2f(src * 1.7, born * 1.3), vec2f(src * 0.9, born * 2.0), vec2f(y / 3.1, lip * 9.0), vec2f(y / 0.9, lip * 9.0), vec2f(src * 1.4, born * 3.0), vec2f(src * 3.7, born * 6.0)), array<u32, 6>(31u, 32u, sd + 1u, sd + 2u, 38u, 39u));
      let edge = 1.0 - smoothstep(0.80, 1.05, abs(src) / m.half.x + 0.22 * v[0] + 0.25 * part * v[1]);
      if (edge > 0.0) {
        let over = max(abs(q.y) - m.half.x, 0.0);
        let bent = select(0.10 * pow(over, 1.3), 0.055 * min(pow(over, 1.55), 60.0), fract(m.wind.y * 0.5) > 0.25) + 0.55 * v[2] + 0.20 * v[3];
        let x = bent + m.size * tau * (1.0 + 0.20 * v[4]) + 0.05 * sqrt(h) * v[5];
        let th = 0.07 + 0.10 * min(m.loss / m.size, 1.5) + 0.018 * h;
        let e = exp(-(q.x - x) * (q.x - x) / (th * th));
        if (e >= 0.01) {
          let u = noises2(array<vec2f, 6>(vec2f(src * 0.8, born * 2.0), vec2f(src * 2.3, born * 4.7), vec2f(src * 6.1, born * 10.0), vec2f(src * 13.0, born * 21.0), vec2f(src * 0.6, born * 0.35), vec2f(src * 1.1, born * 2.6)), array<u32, 6>(33u, 34u, 35u, 36u, 37u, 40u));
          let n = 0.55 * u[0] + 0.40 * u[1] + 0.30 * u[2] + 0.13 * u[3] + 0.30 * u[4];
          let s = smoothstep(-0.45 + 0.42 * part, 0.05 + 0.62 * part, n + 0.10);
          let far = (q.x - x) / (2.8 * th);
          o = vec2f(e * edge * s * (5.0 + 9.0 * min(part, 1.0)) + 0.35 * exp(-far * far) * edge * part * (0.6 + u[5]), 1.0);
        }
      }
    }
  }
  // Fine drops thrown up where it lands, drifting off and thinning.
  let H = m.half.z;
  let p = q + vec3f(drop_lip(m).x, m.wind.x, drop_lip(m).y);
  let foot = vec3f(q.x - drop_far(m), q.y - clamp(q.y, -m.half.x, m.half.x), q.z + H);
  var spray = 0.0;
  for (var k = 0u; k < select(2u, 0u, H > 1e30); k++) {
    let near = k == 0u;
    spray += drop_mist(p, select(foot - vec3f(0.3 * H, 0.0, 0.0), foot, near), select(1.2 + 0.30 * H, 0.7 + 0.16 * H, near), select(0.6 + 0.30 * H, 0.35 + 0.16 * H, near), select(0.022, min(0.035 + 0.55 / max(H, 1.0), 0.5), near) * min(m.loss, 2.0));
  }
  o.x += spray;
  if (spray > 0.3 * o.x) { o.y = 0.15; }
  return o;
}
// Coloured bows round the point away from the sun, at 42 and 51 degrees, the dark band between, more light inside (draw.rs, bow).
fn drop_bow(c: f32, much: f32) -> vec3f {
  let a = degrees(acos(clamp(-c, -1.0, 1.0)));
  let p = vec3f(42.1, 41.5, 40.8); let s = vec3f(50.8, 51.9, 53.2);
  let u = (a - p) / 0.8; let v = (a - s) / 1.2;
  return 1.0 + much * (0.95 * exp(-u * u) + 0.30 * exp(-v * v) + 0.22 * (1.0 - smoothstep(p - 9.0, p, vec3f(a))));
}
// Low fog between two heights over its level, times what a metre of the way climbs: full below, e times less for each m.size metres above.
fn mist_low(m: MistBody, a: f32, b: f32) -> f32 { return max(min(b, 0.0) - min(a, 0.0), 0.0) + m.size * (exp(-max(a, 0.0) / m.size) - exp(-max(b, 0.0) / m.size)); }
// Its mean loss for each metre along a piece of a ray, exact; its round edge is as at the middle of the piece.
fn mist_low_mean(m: MistBody, q: vec3f, w: vec3f, dt: f32) -> f32 {
  let r = length(q.xy) / m.half.x;
  let climb = abs(w.z * dt);
  let mean = select(mist_low(m, q.z - 0.5 * climb, q.z + 0.5 * climb) / max(climb, 1e-9), exp(-max(q.z, 0.0) / m.size), climb < 1e-3 * m.size);
  return m.loss * mean * (1.0 - smoothstep(0.7, 1.0, r));
}
// What hangs in the air by the state of a place (src/makers/ground/effects; cloud/planet-effects, shots.rs `causes`), number for number: loss a metre. Its body has the place of `at` on the maker's axes in `wind` and `pull`,
// its own numbers in `loss` and `size`, which law it is in `seed`. What they share stands in the store: the ground's height about the eye, which they hug, and the gusts (src/makers/ground/effects/grid.ts).
fn law_step(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
const LAW_HEAD = 28u;   // EFFECT_HEAD of src/makers/ground/effects/grid.ts
fn law_ground(p: vec2f) -> f32 {
  let n = air.store[0];
  let u = clamp((p - vec2f(mist_number(2u), mist_number(3u))) / mist_number(1u), vec2f(0.0), vec2f(f32(n) - 1.001));
  let i = vec2u(floor(u)); let e = u - floor(u); let o = LAW_HEAD + i.y * n + i.x;
  return mix(mix(mist_number(o), mist_number(o + 1u), e.x), mix(mist_number(o + n), mist_number(o + n + 1u), e.x), e.y);
}
fn law_gust(i: u32) -> vec2f { let w = air.store[air.store[8] + i / 2u]; let q = unpack4x8snorm(w) * mist_number(16u); return select(q.xy, q.zw, (i % 2u) == 1u); }
// The wind 8 m up, m/s. The old table has twelve seconds: it is run forth and back. Without one it is the mean.
fn law_wind(p: vec2f, t: f32) -> vec2f {
  if (air.store[8] == 0u) { return vec2f(mist_number(10u), mist_number(11u)); }
  let n = air.store[4]; let k = f32(air.store[9]) - 1.0;
  let u = clamp((p - vec2f(mist_number(6u), mist_number(7u))) / mist_number(5u), vec2f(0.0), vec2f(f32(n) - 1.001));
  let s = min(k - abs((abs(t) * 4.0) % (2.0 * k) - k), k - 0.001);
  let i = vec2u(floor(u)); let e = u - floor(u); let o = (u32(s) * n + i.y) * n + i.x; let q = o + n * n;
  let a = mix(mix(law_gust(o), law_gust(o + 1u), e.x), mix(law_gust(o + n), law_gust(o + n + 1u), e.x), e.y);
  let b = mix(mix(law_gust(q), law_gust(q + 1u), e.x), mix(law_gust(q + n), law_gust(q + n + 1u), e.x), e.y);
  return mix(a, b, fract(s));
}
// Friction speed of the wind over this ground, m/s.
fn law_drag(p: vec2f, t: f32) -> f32 { return 0.4 * length(law_wind(p, t)) / log(400.0); }
// Snow on the move at a height over the ground, by friction speed `u` over that which moves it (state.rs, spindrift).
fn law_snow(much: f32, moves: f32, u: f32, z: f32) -> f32 {
  if (u <= moves) { return 0.0; }
  let q = much * 1.22 / 9.81 * u * (u * u - moves * moves) * 1.8;
  return 1.5 * q / (0.10 * 3.0 * max(u, 0.1) * 8.0) * pow(max(z, 0.02) / 0.05, -clamp(0.30 / (0.4 * u), 0.4, 4.0)) / (917.0 * 90e-6);
}
fn law_drift(m: MistBody, q: vec3f, p: vec3f, h: f32, t: f32, mean: vec2f) -> f32 {
  if (h > 6.0) { return 0.0; }
  let go = mean * 0.6; let a = vec3f(p.xy - go * t * 1.3, 0.0);
  let v = noises3(a * 0.35 + vec3f(0.0, 0.0, 0.3 * t), a * 1.1 + vec3f(0.0, 0.0, 0.6 * t), vec3f(p.xy - go * t, h * 4.0) * 1.7, vec3u(4011u, 4012u, 4013u));
  let u = law_drag(p.xy, t) * (1.0 + 0.55 * v.x + 0.35 * v.y);
  let snow = law_snow(m.loss, m.size, u * 1.25, h);
  if (snow <= 0.0) { return 0.0; }
  return snow * law_step(6.0, 2.5, h) * (0.5 + law_step(-0.3, 0.5, v.z));
}
fn law_devil(m: MistBody, q: vec3f, p: vec3f, h: f32, t: f32, mean: vec2f) -> f32 {
  if (h > 130.0) { return 0.0; }
  let lean = 0.10 * h + 1.3 * sin(h / 13.0 + 0.5 * t);
  let u = noises3(vec3f(h * 0.16, 0.4 * t, 0.0), vec3f(h * 0.5, 0.9 * t, 3.0), vec3f(0.0), vec3u(4051u, 4054u, 0u));
  let c = q.xy - vec2f(lean, 0.5 * lean); let wide = 1.0 + 0.045 * h + 0.5 * u.x + 0.25 * u.y;
  let r = length(c) / wide;
  if (r > 4.0) { return 0.0; }
  let v = 9.0 / (0.6 * wide) * min(r, 1.0 / max(r, 0.05)); let an = atan2(c.y, c.x) - v * t * 0.5 - 0.35 * h / wide; let w = vec2f(cos(an), sin(an)) * r;
  let k = noises3(vec3f(w * 2.2, h * 0.22 - 1.6 * t), vec3f(w * 5.0, h * 0.6 - 3.0 * t), vec3f(w * 11.0, h * 1.4 - 5.0 * t), vec3u(4052u, 4053u, 4055u));
  let n = k.x + 0.6 * k.y;
  let e0 = (r - 0.95) / 0.42; let e1 = r / 0.8; let e2 = (r - 1.6) / 1.1;
  let wall = exp(-e0 * e0) + 0.25 * exp(-e1 * e1); let skirt = 2.2 * exp(-h / 2.2) * exp(-e2 * e2);
  return m.loss * 4.5 * (wall + skirt) * law_step(0.05, 0.95, 1.3 * n + 0.3 * k.z) * exp(-h / 42.0);
}
fn law_fallen(m: MistBody, q: vec3f, p: vec3f, h: f32, t: f32, mean: vec2f) -> f32 {
  // It stands at the moment the picture was taken, `size` seconds after the fall, and thins from there.
  let age = m.size; let c = q.xy - mean * 0.5 * age; let wide = 3.0 + 4.0 * sqrt(age); let high = 6.0 + 3.5 * sqrt(age); let r = length(c) / wide;
  if (r > 2.0 || h > 4.0 * high) { return 0.0; }
  let a = vec3f(c, p.z - 0.9 * age);
  let v = noises3(a * (3.0 / wide), a * (8.0 / wide), vec3f(c, p.z) * (20.0 / wide), vec3u(4061u, 4062u, 4063u));
  let n = v.x + 0.6 * v.y + 0.35 * v.z;
  return 28.0 / (wide * wide) * law_step(0.0, 0.55, 1.25 - r - 0.45 * h / high + 0.8 * n);
}
fn law_geyser(m: MistBody, q: vec3f, p: vec3f, h: f32, t: f32, mean: vec2f) -> f32 {
  let high = m.size; let v0 = sqrt(2.0 * 9.81 * high); let up = min(h / high, 2.6); let c = q.xy - mean * (0.07 * h + 0.5 * up * up); let wide = 0.35 + 0.075 * h + 0.16 * h * law_step(0.55, 1.5, up); let r = length(c) / wide;
  if (r > 2.2) { return 0.0; }
  let a = vec3f(c, p.z - v0 * (1.0 - 0.5 * min(up, 1.0)) * t * 0.35);
  let v = noises3(a * (1.6 / wide), a * (4.2 / wide), a * (10.0 / wide), vec3u(4071u, 4072u, 4073u));
  let n = v.x + 0.6 * v.y + 0.4 * v.z;
  let water = 2.6 * exp(-(r * 1.7) * (r * 1.7)) * law_step(1.12, 0.6, up + 0.35 * n) / max(wide, 0.5);
  let steam = 0.55 / wide * law_step(0.0, 0.7, 1.1 - r + 0.95 * n) * law_step(0.08, 0.35, up) * exp(-max(up - 1.0, 0.0) * 0.9);
  return water * max(0.5 + 0.8 * n, 0.05) + steam;
}
// Haze, and where there is more water than the air can hold (a loss over LAW_FOG) mist that pools low and is stirred by the wind. Heights over the level where the picture's maker stood.
const LAW_FOG = 2e-3;
const LAW_LAMPS_HALF = 500.0;
const LAW_LAMPS_HIGH = 42.0;
fn law_damp(m: MistBody, p: vec3f, t: f32, mean: vec2f) -> f32 {
  let z = max(p.z - m.pull, 0.0);
  if (m.loss <= LAW_FOG) { return m.loss * exp(-z / 900.0); }
  let s = vec3f(p.xy - 0.6 * mean * t, p.z * 1.6 - 0.05 * t);
  let v = noises3(s * 0.16, s * 0.5, s * 1.4, vec3u(4001u, 4002u, 4003u));
  return m.loss * exp(-z / 9.0) * (0.25 + 1.5 * law_step(-0.35, 0.55, v.x + 0.5 * v.y + 0.25 * v.z));
}
// Fume off vents.
fn law_fume(m: MistBody, p: vec3f, h: f32, t: f32, mean: vec2f) -> f32 {
  let s = vec3f(p.xy - 0.6 * mean * t, p.z - 0.8 * t);
  let v = noises3(s * 0.12, s * 0.35, vec3f(0.0), vec3u(4041u, 4042u, 0u));
  return m.loss * (0.2 + 2.2 * law_step(0.0, 0.7, v.x + 0.5 * v.y)) * exp(-h / 14.0);
}
// The light that melt near by sends through a place in the air, all ways round (src/makers/ground/effects/grid.ts, meltLight). q: from under the eye, up last.
fn law_lamp_at(i: u32) -> vec3f {
  let a = unpack2x16unorm(air.store[i]);
  if (a.x <= 0.0) { return vec3f(0.0); }
  let x = min(a.y * 63.0, 62.999);
  let g = air.store[21] + 3u * u32(x);
  return exp(mix(vec3f(mist_number(g), mist_number(g + 1u), mist_number(g + 2u)), vec3f(mist_number(g + 3u), mist_number(g + 4u), mist_number(g + 5u)), fract(x)) + 48.0 * a.x - 44.0);
}
fn law_lamp(q: vec3f) -> vec3f {
  let p = clamp(vec3f((q.xy / LAW_LAMPS_HALF * 0.5 + 0.5) * 63.0, q.z / LAW_LAMPS_HIGH * 7.0), vec3f(0.0), vec3f(62.999, 62.999, 6.999));
  let i = vec3u(floor(p));
  let f = p - floor(p);
  let o = air.store[20] + (i.z * 64u + i.y) * 64u + i.x;
  let u = o + 4096u;
  return mix(mix(mix(law_lamp_at(o), law_lamp_at(o + 1u), f.x), mix(law_lamp_at(o + 64u), law_lamp_at(o + 65u), f.x), f.y), mix(mix(law_lamp_at(u), law_lamp_at(u + 1u), f.x), mix(law_lamp_at(u + 64u), law_lamp_at(u + 65u), f.x), f.y), f.z);
}
// 4 pi p of ice crystals by look direction (src/ground/effects/ice-*.bin, tools/ground/ice.rs). d: on the place's axes, up last; sun: the sun's bearing.
fn law_ice(d: vec3f, sun: f32) -> vec3f {
  let turn = 6.2831853;
  var a = abs(atan2(d.y, d.x) - sun);
  if (a > 0.5 * turn) { a = turn - a; }
  let x = clamp(a / turn * 1440.0 - 0.5, 0.0, 718.999);
  let y = clamp((asin(clamp(d.z, -1.0, 1.0)) / 3.14159265 + 0.5) * 720.0 - 0.5, 0.0, 718.999);
  let o = air.store[15] + u32(y) * 720u + u32(x);
  return mix(mix(law_nines(air.store[o]), law_nines(air.store[o + 1u]), fract(x)), mix(law_nines(air.store[o + 720u]), law_nines(air.store[o + 721u]), fract(x)), fract(y));
}
fn law_nines(w: u32) -> vec3f { return vec3f(f32(w % 512u), f32((w / 512u) % 512u), f32((w / 262144u) % 512u)) * pow(2.0, f32(w / 134217728u) - 24.0); }
// Crystals near the eye (loss) and in a thin high sheet (size, its depth straight up), which turn the sun's light by one table (shots.rs, causes; frame.rs, heaven). w: the way of the look on the place's axes; far: m to the ground, or 0 for the open sky. Light, and what is left of what lies behind.
fn law_crystals(m: MistBody, w: vec3f, sun: vec3f, far: f32, light: vec3f) -> vec4f {
  let p = law_ice(w, atan2(sun.y, sun.x)) * light * (0.25 / 3.14159265);
  if (far > 0.0) { let left = exp(-m.loss * far); return vec4f(p * (1.0 - left), left); }
  if (w.z <= 0.0) { return vec4f(p, 1.0); }
  let k = 9000.0 / max(w.z, 0.08);
  let q = w.xy * k / vec2f(5200.0, 15000.0);
  let patch_ = 0.35 + 1.1 * law_step(-0.45, 0.6, stream_noise(q, 4021u) + 0.45 * stream_noise(q * vec2f(2.7, 2.2), 4022u) + 0.25 * stream_noise(q * vec2f(7.1, 4.3), 4023u));
  let n = 1.0 / max(w.z, 0.12);
  return vec4f(p * (1.0 - exp(-(m.size * patch_ * n + m.loss * 60.0 * min(n, 6.0)))), 1.0);
}
// Ice cloud 83 km up after the ground has gone dark, lit where the sun still reaches (optics.rs, night_cloud): share of the sun's own light above the air that a square of sky sends, by colour. d, sun: on the place's axes.
fn law_night(d: vec3f, sun: vec3f, t: f32, much: f32) -> vec3f {
  if (d.z < 0.01) { return vec3f(0.0); }
  let re = 6371.0; let high = 83.0; let rise = re * d.z; let reach = -rise + sqrt(rise * rise + 2.0 * re * high + high * high);
  let place = vec3f(d.xy * reach, re + d.z * reach); let up = normalize(place); let along = dot(place, sun);
  let low = select(length(place - sun * along) - re, 1e3, along > 0.0);
  let lit = law_step(4.0, 32.0, low);
  if (lit <= 0.0) { return vec3f(0.0); }
  let spot = d.xy * reach;
  let v = noises2(array<vec2f, 6>(spot / 140.0, spot / vec2f(170.0, 150.0), spot / 90.0, spot / 30.0, spot / 75.0, vec2f(0.0)), array<u32, 6>(2201u, 2202u, 2205u, 2206u, 2207u, 0u));
  let x2 = spot.x + 22.0 * v[0] + 0.2 * spot.y;
  let y2 = spot.y + 18.0 * v[1];
  let u = noises2(array<vec2f, 6>(vec2f(x2 / 210.0, y2 / 120.0), vec2f(x2 / 60.0, y2 / 40.0), vec2f(x2 / 9.0, y2 / 4.0), vec2f(x2 / 3.0, y2 / 1.6), vec2f(0.0), vec2f(0.0)), array<u32, 6>(2203u, 2204u, 2208u, 2209u, 0u, 0u));
  let veil = law_step(-0.35, 0.6, u[0] + 0.35 * u[1]);
  let wave = 0.5 + 0.5 * sin(x2 / 38.0 * 6.2832 / 1.6 + 2.5 * v[2]);
  let bill = 0.5 + 0.5 * sin((y2 * 0.9 + 0.25 * x2) / 7.5 * 6.2832 + 3.0 * v[3] + 0.01 * t);
  let bm = law_step(0.0, 0.5, v[4]);
  let fine = 0.8 + 0.5 * u[2] + 0.3 * u[3];
  let f = veil * (0.25 + 0.75 * wave * wave) * (1.0 - bm + bm * (0.25 + 1.5 * bill * bill)) * max(fine, 0.1);
  let turn = dot(d, sun);
  let ozone = 14.0 * law_step(60.0, 5.0, min(low, 60.0)) + 2.0 / max(abs(dot(up, sun)), 0.1);
  let hue = pow(vec3f(0.610, 0.550, 0.465) / 0.55, vec3f(-3.2)) * exp(vec3f(-0.042, -0.030, -0.004) * ozone) * exp(vec3f(-0.06, -0.10, -0.22) / max(d.z, 0.05));
  return hue * vec3f(0.98, 1.0, 1.0652) * (0.05 / 1.33e5 * much * f * 0.75 * (1.0 + turn * turn) * (1.0 + 0.5 * turn) * lit * min(reach / high, 9.0) * 0.5);
}
// 4 pi p of even small drops (src/makers/ground/effects/drops.bin, tools/ground/drops.rs), by the cosine between the ways of the light and by radius, um.
fn law_drops(c: f32, r: f32) -> vec3f {
  var radii = array<f32, 8>(3.0, 4.0, 5.0, 6.5, 8.0, 10.0, 13.0, 17.0);
  let x = sqrt(acos(clamp(c, -1.0, 1.0)) / 3.14159265) * 1023.0;
  let i = min(u32(floor(x)), 1022u);
  let f = x - f32(i);
  var k = 0u;
  for (var n = 1u; n < 7u; n++) { if (radii[n] <= r) { k = n; } }
  let q = clamp(log(r / radii[k]) / log(radii[k + 1u] / radii[k]), 0.0, 1.0);
  let o = air.store[22] + k * 1024u + i;
  return mix(mix(law_nines(air.store[o]), law_nines(air.store[o + 1u]), f), mix(law_nines(air.store[o + 1024u]), law_nines(air.store[o + 1025u]), f), q);
}
// A thin sheet of such drops (optics.rs, Sheetlet), that grow from its torn edge inward, so that its colours follow the edge: x how deep it is on this look, y the radius of its drops, um.
fn law_sheet(d: vec3f, t: f32) -> vec2f {
  if (d.z < 0.03) { return vec2f(0.0); }
  let k = 4200.0 / d.z; let s = 4100u;
  let a = (d.xy * k + vec2f(12.0, 5.0) * t) / 900.0;
  let b = a + 0.5 * vec2f(stream_noise(a * 0.7, s + 1u), stream_noise(a * 0.7, s + 2u));
  let v = noises2(array<vec2f, 6>(b * vec2f(0.8, 1.7), b * vec2f(2.1, 3.9), b * vec2f(5.3, 8.1), b * vec2f(12.0, 16.0), b * vec2f(27.0, 31.0), vec2f(0.0)), array<u32, 6>(s + 3u, s + 4u, s + 5u, s + 6u, s + 7u, 0u));
  let f = v[0] + 0.42 * v[1] + 0.20 * v[2] + 0.11 * v[3] + 0.05 * v[4];
  let q = f - 0.45 + mist_number(26u);
  if (q <= 0.0) { return vec2f(0.0); }
  let from_ = mist_number(24u);
  return vec2f(1.1 * pow(min(q * 1.7, 1.3), 1.35) / max(d.z, 0.2), from_ + (mist_number(25u) - from_) * pow(min(q * 1.4, 1.0), 0.8));
}
// Single flakes of snow that happen to face half way between eye and sun (frame.rs, glitter; after Zirr and Kaplanyan 2016): how many of a patch's do so is drawn from one even number.
fn law_bit(h: u32, k: u32) -> f32 { var n = h + stream_mul(k, 0x9e3779b9u); n = stream_mul(n ^ (n >> 16u), 0x85ebca6bu); n = stream_mul(n ^ (n >> 13u), 0xc2b2ae35u); n = n ^ (n >> 16u); return f32((n >> 8u)) / 16777216.0; }
fn law_drawn(mean: f32, u: f32) -> f32 {
  if (mean > 24.0) { return mean; }
  var chance = exp(-mean); var all = chance; var k = 0.0;
  while (u > all && k < 80.0) { k += 1.0; chance *= mean / k; all += chance; }
  return k;
}
// p, n, hh: the place, m, its slope and the way half way, on the place's axes; fp: m a pixel covers; sun: half its width.
fn law_glitter(p: vec3f, n: vec3f, hh: vec3f, fp: f32, sun: f32) -> f32 {
  let grain = 0.0007; let c = max(dot(n, hh), 0.0); let z2 = c * c * (0.3025 - 1.0) + 1.0; let facing = 0.3025 / (3.14159265 * z2 * z2); let cap = 0.5 * sun + 0.009; let om = 3.14159265 * cap * cap;
  let lv = log2(max(max(fp, 0.7 * grain) / grain, 1.0)); let k0 = floor(lv); let slope = hh.xy / cap * 0.5; let sp = floor(slope); let sf = smoothstep(vec2f(0.0), vec2f(1.0), slope - sp); let level = i32(floor(hh.z * 40.0)); var o = 0.0;
  for (var q = 0; q < 2; q++) {
    let wl = select(1.0 - (lv - k0), lv - k0, q == 1); if (wl < 0.01) { continue; }
    let g = grain * exp2(k0 + f32(q)); let at = p.xy / g - 0.5; let cell = floor(at); let part = at - cell; let many = (g / grain) * (g / grain); let mean = many * facing * om;
    for (var i = 0; i < 4; i++) {
      let a = i & 1; let b = i / 2; let w = select(1.0 - part.x, part.x, a == 1) * select(1.0 - part.y, part.y, b == 1); if (w < 0.004) { continue; }
      let id = stream_hash(i32(cell.x) + a, i32(cell.y) + b, (i32(k0) + q) * 7, 5u); var count = 0.0;
      for (var j = 0; j < 4; j++) {
        let e = j & 1; let f = j / 2; let wz = select(1.0 - sf.x, sf.x, e == 1) * select(1.0 - sf.y, sf.y, f == 1); if (wz < 0.004) { continue; }
        count += wz * law_drawn(mean, law_bit(stream_hash(i32(sp.x) + e, i32(sp.y) + f, level, id), 3u));
      }
      o += wl * w * count / (many * om);
    }
  }
  return o;
}
// Light that flakes on the ground at p, m from the eye, throw back of one unit from a sun: only over a place with loose snow (word 23, how much of the ground it covers), whose drifts between the ripples hold more bright flakes (places2.rs, snow). All ways on the view's axes.
fn law_glint(p: vec3f, n: vec3f, d: vec3f, sun: vec3f, wide: f32, fp: f32) -> f32 {
  for (var i = 0u; i < mist_count(); i++) {
    let m = mist_body(i); if (m.sort != 8u) { continue; }
    let share = mist_number(23u); let up = dot(n, sun); if (share <= 0.0 || up <= 0.0) { return 0.0; }
    let hh = normalize(sun - d); let v = max(-dot(n, d), 0.0);
    let at = mist_own(m, p - m.at) + vec3f(m.wind, m.pull); let bright = 0.16 + 0.12 * (1.0 - law_step(-0.25, 0.35, stream_noise(at.xy / 3.1, 305u)));
    return share * bright * law_glitter(at, mist_own(m, n), mist_own(m, hh), fp, wide) * (0.045 + 0.955 * pow(max(1.0 + dot(hh, d), 0.0), 5.0)) / (4.0 * max(v, 0.15));
  }
  return 0.0;
}
fn mist_law(m: MistBody, q: vec3f) -> f32 {
  let p = vec3f(q.xy + m.wind, q.z + m.pull); let h = max(p.z - law_ground(p.xy), 0.0); let mean = vec2f(mist_number(10u), mist_number(11u)); let t = air.mist.y;
  if (m.seed == 1.0) { return law_drift(m, q, p, h, t, mean); }
  if (m.seed == 2.0) { return law_devil(m, q, p, h, t, mean); }
  if (m.seed == 3.0) { return law_fallen(m, q, p, h, t, mean); }
  if (m.seed == 5.0) { return law_damp(m, p, t, mean); }
  if (m.seed == 7.0) { return law_fume(m, p, h, t, mean); }
  return law_geyser(m, q, p, h, t, mean);
}
// How haze throws light on (optics.rs, haze_phase), over all ways.
fn law_phase(c: f32) -> f32 { let g = vec3f(0.86, 0.45, -0.25); let h = (1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * c, vec3f(1e-4)), vec3f(1.5)); return 0.0795775 * dot(vec3f(0.62, 0.30, 0.08), h); }
// A deck of cloud over a whole country (wild-worlds/draw/wild.rs `dens`), its floor flat, its tops heaped, bent with its globe. wind: the share of the sky it covers, and one over twice the globe's radius.
fn mist_deck(m: MistBody, p: vec3f, fine: u32) -> f32 {
  let h = 0.5 + 0.5 * (p.z + dot(p.xy, p.xy) * m.wind.y) / m.half.z;
  if (h <= 0.0 || h >= 1.0 || dot(p.xy, p.xy) > m.half.x * m.half.x) { return 0.0; }
  let q = vec3f(p.xy, p.z * 1.4) / m.size + vec3f(m.seed * 3.7, m.seed, 0.0);
  let bend = vec3f(mist_noise(q * 0.6), mist_noise(q * 0.6 + vec3f(5.0, 1.0, 2.0)), 0.0) * 0.45;
  let n = mist_fbm(q + bend, fine);
  let b = select(0.0, 0.5 - max(1.0 - abs(mist_fbm(q * 3.1 + bend * 2.0, max(fine, 2u) - 1u)) * 2.6, 0.0), fine > 2u);
  let c = m.wind.x;
  let x = 1.55 * c - 0.42 + 1.05 * n - 0.16 * b - 0.75 * pow(h, 1.6) * (1.1 - 0.5 * c);
  return m.loss * smoothstep(0.0, 0.32, x) * smoothstep(0.0, 0.10, h) * smoothstep(m.half.x, 0.8 * m.half.x, length(p.xy));
}
// Loss a metre at q; y: of a fall of drops, how solid its water is there. A driver compiles all of these forms again at every place that asks, so there are few: loops, not calls side by side.
fn mist_look(m: MistBody, q: vec3f, fine: u32) -> vec2f { if (m.sort == 6u) { return mist_drop(m, q); } return vec2f(mist_other(m, q, fine), 0.0); }
fn mist_loss(m: MistBody, q: vec3f, fine: u32) -> f32 { return mist_look(m, q, fine).x; }
fn mist_other(m: MistBody, q: vec3f, fine: u32) -> f32 { if (m.sort == 1u) { return mist_fall(m, q, fine); } if (m.sort == 2u) { return mist_layer(m, q, fine); } if (m.sort == 3u) { return m.loss; } if (m.sort == 4u) { return mist_store(m, q); } if (m.sort == 5u) { return mist_low_mean(m, q, vec3f(0.0), 0.0); } if (m.sort == 7u) { return mist_deck(m, q, fine); } if (m.sort == 8u) { return mist_law(m, q); } return mist_puff(m, q, fine); }
// From and to where a ray is in the body, m. o: the eye from its origin, on its axes.
fn mist_span(m: MistBody, o: vec3f, d: vec3f) -> vec2f {
  if (m.sort == 1u || m.sort == 2u || m.sort == 5u || m.sort == 7u || m.sort == 8u) {
    // A deck sinks with its globe toward its edge.
    let low = select(-m.half - vec3f(0.0, 0.0, select(0.0, m.half.x * m.half.x * m.wind.y, m.sort == 7u)), vec3f(-m.half.y, -m.half.y, -m.half.z), m.sort == 1u);
    let high = select(m.half, vec3f(m.half.y, m.half.y, 0.5), m.sort == 1u);
    let i = 1.0 / select(d, vec3f(1e-9), abs(d) < vec3f(1e-9));
    let a = (low - o) * i;
    let b = (high - o) * i;
    let n = min(a, b);
    let f = max(a, b);
    return vec2f(max(max(n.x, n.y), max(n.z, 0.0)), min(f.x, min(f.y, f.z)));
  }
  if (m.sort == 4u) {
    let i = 1.0 / select(d, vec3f(1e-9), abs(d) < vec3f(1e-9));
    let a = (-m.half - o) * i;
    let b = (m.half - o) * i;
    let n = min(a, b);
    let f = max(a, b);
    return vec2f(max(max(n.x, n.y), max(n.z, 0.0)), min(f.x, min(f.y, f.z)));
  }
  if (m.sort == 6u) {
    let i = 1.0 / select(d, vec3f(1e-9), abs(d) < vec3f(1e-9));
    let a = (vec3f(-1.2, -m.half.y, -m.half.z - 0.2) - o) * i;
    let b = (vec3f(drop_far(m) + 4.0 + 0.55 * m.half.z, m.half.y, max(0.4, 1.32 - 0.34 * m.half.z)) - o) * i;
    let n = min(a, b);
    let f = max(a, b);
    return vec2f(max(max(n.x, n.y), max(n.z, 0.0)), min(f.x, min(f.y, f.z)));
  }
  let p = o / m.half;
  let q = d / m.half;
  let a = dot(q, q);
  let b = dot(p, q);
  let e = b * b - a * (dot(p, p) - 1.0);
  if (e <= 0.0) { return vec2f(1.0, 0.0); }
  return vec2f(max((-b - sqrt(e)) / a, 0.0), (-b + sqrt(e)) / a);
}
// A star's light in drops that have thrown it about: four orders, each weaker, more even and less dimmed (after Wrenninge and others 2013).
fn mist_thrown(c: f32, depth: f32) -> f32 {
  var a = 1.0;
  var b = 1.0;
  var k = 1.0;
  var s = 0.0;
  for (var i = 0u; i < 4u; i++) {
    let g = vec2f(0.82, -0.18) * k;
    let hg = 0.0795775 * (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, vec2f(1.5));
    s += a * exp(-depth * b) * (0.72 * hg.x + 0.28 * hg.y);
    a *= 0.62;
    b *= 0.34;
    k *= 0.55;
  }
  return s;
}

// Depth of all mist from a place toward a sun: three steps to a body. For the ground, and for the air that lies in its shade.
fn mist_depth(p: vec3f, way: vec3f, steps: u32) -> f32 {
  var depth = 0.0;
  for (var i = 0u; i < mist_count() && depth < 8.0; i++) {
    let m = mist_body(i);
    if (m.sort == 5u || m.sort == 7u) { continue; }   // the old pictures let no shade of these fall
    let to = mist_mid(m) - p;
    let along = dot(to, way);
    if (along < -m.reach || dot(to, to) - along * along > m.reach * m.reach) { continue; }
    let o = mist_own(m, p - m.at);
    let w = mist_own(m, way);
    let span = mist_span(m, o, w);
    if (span.y <= span.x) { continue; }
    let many = select(steps, 16u * steps, m.sort == 4u);
    let dt = (span.y - span.x) / f32(many);
    for (var k = 0u; k < many; k++) { depth += dt * m.there * mist_loss(m, o + w * (span.x + (f32(k) + 0.5) * dt), 2u); }
  }
  return depth;
}
// The bodies on a ray, the nearest first, lit; to `end`, km. eye: from the ball's middle, km. `dim`: share of each sun that the planet's own clouds let down here.
fn mist_gather(b: Ball, eye: vec3f, d: vec3f, end: f32, own: f32, dim: vec4f) {
  mist_hits = 0u;
  if (air.mist.x < 1.0 || air.body != b.id) { return; }
  // The camera's own ray begins at nothing, to the last bit.
  let from_ = (eye + b.dir * b.dist) * 1000.0;
  for (var i = 0u; i < mist_count() && mist_hits < MIST_HITS; i++) {
    let m = mist_body(i);
    // The ball round it first: most rays pass by.
    let to = mist_mid(m) - from_;
    let along = dot(to, d);
    if (along < -m.reach || dot(to, to) - along * along > m.reach * m.reach) { continue; }
    let span = mist_span(m, mist_own(m, from_ - m.at), mist_own(m, d));
    let last = min(span.y, end * 1000.0);
    if (last <= span.x) { continue; }
    var one = mist_walk(b, m, from_, d, span.x, last, own, dim);
    // High crystals and clouds are no loss a metre: how far they have faded in is counted here.
    if (m.there < 1.0 && m.sort == 8u && (m.seed == 6.0 || m.seed >= 9.0)) { one.light *= m.there; one.left = mix(1.0, one.left, m.there); }
    if (one.left >= 0.9999 && all(one.light <= vec3f(0.0))) { continue; }
    mist_list[mist_hits] = one;
    mist_hits++;
  }
}
fn mist_walk(b: Ball, m: MistBody, eye: vec3f, d: vec3f, from_: f32, to: f32, own: f32, dim: vec4f) -> MistHit {
  let o = mist_own(m, eye - m.at);
  let w = mist_own(m, d);
  var steps = select(MIST_PUFF_STEPS, MIST_FALL_STEPS, m.sort == 1u);
  if (m.sort == 4u) { steps = u32(clamp(ceil((to - from_) / mist_number(12u)), 4.0, 260.0)); }
  if (m.sort == 6u) { steps = u32(clamp(ceil((to - from_) / select(0.05, 0.10, m.half.z > 15.0)), 1.0, 90.0)); }
  if (m.sort == 7u) { steps = u32(clamp((to - from_) / (m.size * 0.09), 14.0, 90.0)); }
  if (m.sort == 8u) { steps = select(select(36u, 96u, m.seed == 1.0), select(12u, 48u, m.loss > LAW_FOG), m.seed == 5.0); }
  let dt = (to - from_) / f32(steps);
  // Detail down to two pixels.
  let low = m.sort == 5u;
  let even = m.sort == 3u || low;
  // Looks toward each sun.
  let asks = select(select(3u, 1u, m.sort == 6u), 0u, even || m.sort == 4u || m.sort == 8u);
  let lump = select(select(m.size, 1.0, even), 0.55 + 0.025 * m.half.z, m.sort == 1u);
  let fine = u32(clamp(log2(lump / max(2.0 * (from_ + length(eye)) / view.focal, 1e-3)) + 2.0, 2.0, 5.0));
  var got = MistHit(vec3f(0.0), 1.0, 0.0);
  var seen = 0.0;
  // The suns and the sky at its middle: it is small beside the air.
  let mid = (eye + d * 0.5 * (from_ + to)) / 1000.0 - b.dir * b.dist;
  let up = normalize(mid);
  let h = max(length(mid) - b.radius, 0.0);
  let dip = b.radius / (b.radius + h);
  let here = BodyPoint(b.id, up, -sqrt(max(1.0 - dip * dip, 0.0)), h);
  var beams: array<vec3f, 4>;
  var ways: array<vec3f, 4>;
  var turns: array<f32, 4>;
  var sky = vec3f(0.0);
  var above = vec3f(0.0);
  let suns = min(view.sources, 4u);
  var first = vec3f(0.0);   // the first sun with nothing in its way
  for (var k = 0u; k < suns; k++) {
    let l = light_at(here, k);
    if (k == 0u) { first = l.whole; }
    let rise = dot(up, l.dir);
    beams[k] = l.light * air_beam(h, rise, b.radius) * dim[k];
    // From the sky, and from the ground below.
    let from_sky = l.soft * air_sky(h, rise);
    above += from_sky;
    sky += from_sky + b.albedo * beams[k] * max(rise, 0.0);
    ways[k] = mist_own(m, l.dir);
    turns[k] = dot(d, l.dir);
  }
  if (m.sort == 8u && m.seed == 6.0) {
    // With the sun just under the edge the high crystals still have the light of one two degrees up.
    let sun = select(first * air_beam(0.0, 0.0384, b.radius) * dim[0], beams[0], ways[0].z > 0.0);
    let far = select(to, 0.0, to >= 0.98 * m.half.x);
    let one = law_crystals(m, w, ways[0], far, sun);
    return MistHit(one.rgb, one.a, 0.0005 * min(to, 600.0));
  }
  if (m.sort == 8u && m.seed >= 9.0) {
    // High in the air: only before the open sky, and before all of its light.
    if (to < 0.98 * m.half.x) { return got; }
    if (m.seed == 9.0) { return MistHit(law_night(w, ways[0], air.mist.y, m.loss) * first, 1.0, 1e-4); }
    let sheet = law_sheet(w, air.mist.y);
    if (sheet.x <= 0.0) { return got; }
    let left = exp(-sheet.x);
    var light = above / 3.14159265 * 0.9 * (1.0 - left);
    for (var j = 0u; j < suns; j++) { light += beams[j] * (law_drops(turns[j], sheet.y) * sheet.x * left * 0.0795775 + max(1.0 - left * (1.0 + sheet.x), 0.0) * 0.55 * max(ways[j].z, 0.1) / 3.14159265); }
    return MistHit(light, left, 1e-4);
  }
  var glow = vec3f(0.0);
  // #place mist_suns
  for (var i = 0u; i < steps && got.left > 0.005; i++) {
    var t = from_ + (f32(i) + own) * dt;
    var long = dt;
    if (m.sort == 8u && (m.seed == 1.0 || m.seed == 5.0 || m.seed == 7.0)) {
      // What is all about the eye is asked for closer near it (frame.rs, misty).
      let a = pow(f32(i) / f32(steps), 1.7); let z = pow(f32(i + 1u) / f32(steps), 1.7);
      long = (to - from_) * (z - a); t = from_ + (to - from_) * a + long * own;
    }
    let q = o + w * t;
    // #place mist_sun
    // What is here, and then what lies toward each sun: one look for drops, three for a puff, each longer. All in one loop, whose one call holds every form.
    var own_ = vec2f(0.0);
    var deep = array<f32, 4>(0.0, 0.0, 0.0, 0.0);
    var gone = 0.0;
    var s = 0.0;
    var ahead = 0.0;
    for (var n = select(0u, 1u, low); n <= suns * asks; n++) {
      let j = min((n - min(n, 1u)) / max(asks, 1u), 3u);
      var at = q;
      if (n > 0u) {
        if (all(beams[j] <= vec3f(0.0))) { continue; }
        if (asks == 1u) { at = q + ways[j] * ahead; }
        else {
          if ((n - 1u) % 3u == 0u) { gone = 0.0; s = 0.12 * select(min(m.half.x, m.half.z), m.half.x + 0.06 * -q.z, m.sort == 1u); }
          at = q + ways[j] * (gone + 0.5 * s);
        }
      }
      let k = mist_look(m, at, select(2u, fine, n == 0u));
      if (n == 0u) { own_ = k; ahead = 0.4 + 0.8 * k.y; if (k.x * m.there <= 0.0 || (m.sort == 6u && k.x <= 1e-5)) { break; } }
      else if (asks == 1u) { deep[j] = k.x; }
      else { deep[j] += s * k.x * m.there; gone += s; s *= 2.2; }
    }
    if (m.sort == 8u) {
      // As the old picture maker lit it: the sun once thrown by haze, and the mean light about it, over all ways.
      let part = got.left * (1.0 - exp(-own_.x * m.there * long));
      if (part <= 0.0) { continue; }
      var shine = sky / 6.2831853;
      for (var j = 0u; j < suns; j++) { shine += beams[j] * law_phase(turns[j]); }
      if (m.seed == 7.0 && air.store[20] > 0u) { shine += law_lamp(q); }
      got.light += part * shine * vec3f(mist_number(12u), mist_number(13u), mist_number(14u));
      got.at += part * t; seen += part; got.left -= part;
      continue;
    }
    if (m.sort == 6u) {
      // As the old picture maker lit it (draw.rs, River::spray): the sun by one look toward it, thrown ahead, with its bow in the fine drops, and the mean light of the sky.
      let k = own_;
      if (k.x <= 1e-5) { continue; }
      let part = got.left * (1.0 - exp(-k.x * m.there * dt));
      var shine = vec3f(0.0);
      for (var j = 0u; j < suns; j++) {
        if (all(beams[j] <= vec3f(0.0))) { continue; }
        let lit = exp(-0.95 * deep[j] * ahead);
        if (j == 0u) { shine += sky / 3.14159265 * 0.80 * (0.55 + 0.45 * lit); }
        shine += beams[j] * 0.0796 * (0.14 + 0.86 * lit) * (1.7 + 1.6 * exp((turns[j] - 1.0) * 6.0)) * drop_bow(turns[j], 1.0 - min(k.y, 1.0));
      }
      got.light += 0.97 * part * shine;
      got.at += part * t; seen += part; got.left -= part;
      continue;
    }
    if (lamp_count() > 0u && i % 4u == 0u) {
      // Small lamps light it from all sides alike.
      glow = vec3f(0.0);
      let at = eye + d * (from_ + (f32(i) + 2.0) * dt);
      for (var j = 0u; j < lamps_in_air(); j++) {
        var lit = lamp_at(j, at).light;
        // #place lamp_mist
        glow += lit * 0.0795775;
      }
    }
    var loss = 0.0;
    if (low) { loss = mist_low_mean(m, o + w * (from_ + (f32(i) + 0.5) * dt), w, dt) * m.there; } else { loss = own_.x * m.there; }
    if (loss <= 0.0) { continue; }
    if (m.sort == 4u) {
      // As the old picture maker lit it (makers/land/planet-lava/trace.ts, rows): the sun once thrown, by what its grid says is left of it, and the mean light of the sky.
      let reaches = mist_store_lit(m, q);
      let g = mist_number(11u);
      var shine = sky / 3.14159265 * reaches.y;
      for (var k = 0u; k < suns; k++) { shine += beams[k] * select(reaches.y, reaches.x, k == 0u) * (0.75 * 0.0795775 * (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * turns[k], 1.5) + 0.25 * 0.0795775 * 0.99 / pow(1.01, 1.5)); }
      if (air.store[15] > 0u) { shine += mist_store_lamp(m, q); }
      let part = got.left * (1.0 - exp(-loss * dt));
      got.light += part * shine * vec3f(mist_number(8u), mist_number(9u), mist_number(10u));
      got.at += part * t; seen += part; got.left -= part;
      continue;
    }
    var light = 0.5 * sky / 3.14159265 * select(0.35 + 0.65 * exp(-0.3 * loss * lump), 1.0, even) + glow;
    if (low) { light = 0.85 * above / 3.14159265 + glow; }
    for (var k = 0u; k < suns; k++) {
      if (all(beams[k] <= vec3f(0.0))) { continue; }
      if (low) { light += beams[k] * 0.45 * 0.0795775 * (0.7 * 0.64 / pow(1.36 - 1.2 * turns[k], 1.5) + 0.3); continue; }   // the same maker's `fogged`
      if (even) {
        // Three quarters thrown ahead, one all ways (the plant maker's own light, draw/main.rs `beam`).
        let g = m.size;
        light += beams[k] * 0.0795775 * (0.75 * (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * turns[k], 1.5) + 0.25);
        continue;
      }
      light += beams[k] * mist_thrown(turns[k], deep[k]);
    }
    let stop = got.left * (1.0 - exp(-loss * dt));
    got.light += stop * light;
    got.at += stop * t;
    seen += stop;
    got.left -= stop;
  }
  got.at /= max(seen, 1e-9) * 1000.0;
  return got;
}
// The march of the air has gone from `before` to `t`, km: what mist it met there.
fn mist_met(o: Haze, before: f32, t: f32) -> Haze {
  var h = o;
  for (var i = 0u; i < mist_hits; i++) {
    let one = mist_list[i];
    if (one.at <= before || one.at > t) { continue; }
    h.light += h.soft * one.light;
    h.soft *= one.left;
    h.sharp *= one.left;
  }
  return h;
}

// Small lamps of things: glowing plants, fireflies, windows (engine/surface/lamps.ts). Here the air stands in their way, as thick as it is by the ground, and for the few with a view of their own (engine/light/lamp-view.ts) the things at the places `lamp_…`.
fn lamp_count() -> u32 { return u32(air.mist.z); }
struct LampHere { way: vec3f, light: vec3f }
// What a lamp that points somewhere sends another way over what it sends ahead, `way` from there to the lamp (makers/alien-seas/core/planet-ocean/src/dive/trace.rs `lamp`); 1 for one that shines all round. The last number of its row: 22 bits of
// where it points, 5 of its bright middle over its edge, 4 of its edge (engine/surface/lamps.ts `coneOf`).
fn lamp_aims(i: u32, way: vec3f) -> f32 {
  let w = bitcast<u32>(air.lamps[2u * i + 1u].w);
  if (w == 0u) { return 1.0; }
  let q = vec2f(f32(w & 2047u), f32((w >> 11u) & 2047u)) / 1023.5 - 1.0;
  var to = vec3f(q, 1.0 - abs(q.x) - abs(q.y));
  if (to.z < 0.0) { to = vec3f((1.0 - abs(q.yx)) * select(vec2f(-1.0), vec2f(1.0), q >= vec2f(0.0)), to.z); }
  let a = acos(clamp(-dot(way, normalize(to)), -1.0, 1.0));
  let edge = f32(w >> 27u) * 0.09;
  let hot = f32((w >> 22u) & 31u) / 31.0 * edge;
  let x = a / max(hot, 1e-3);
  return (0.85 * exp(-x * x) + 0.15) * (1.0 - smoothstep(edge * 0.72, edge, a)) * (1.0 + 0.10 * sin(a * 34.0) * exp(-a * 5.0));
}
fn lamp_at(i: u32, p: vec3f) -> LampHere {
  let a = air.lamps[2u * i];
  let q = a.xyz - p;
  let far = dot(q, q);
  let way = q / sqrt(max(far, 1e-12));
  return LampHere(way, lamp_aims(i, way) * air.lamps[2u * i + 1u].rgb / (far + a.w * a.w) * exp(-0.001 * (air.gas.rgb + air.taken.rgb) * sqrt(far)));
}
// Their light on a face, both on the view's axes. p: m from the eye.
fn lamps_on(p: vec3f, n: vec3f) -> vec3f {
  var sum = vec3f(0.0);
  for (var i = 0u; i < lamp_count(); i++) {
    let l = lamp_at(i, p);
    var lit = l.light * max(dot(n, l.way), 0.0);
    // #place lamp_on
    sum += lit;
  }
  return sum;
}
// Their light that the air of a ray throws to the eye. h: km over the ground where the ray begins; end: km. Each lamp is asked at four places that see equal angles of it, one that points somewhere at ten.
const LAMP_LOOKS = 4u;
// Air and mist ask this many, those first that give the eye most: more work than that for each pixel can cost the device.
const LAMP_AIR_MOST = 64u;
fn lamps_in_air() -> u32 { return min(lamp_count(), LAMP_AIR_MOST); }
fn lamps_air(from_: vec3f, d: vec3f, h: f32, end: f32) -> vec3f {
  let g = exp(-h / air.scale) * air.gas.rgb * 0.001;
  let m = air_dust(h) * 0.001;
  let lost = g + m * air.taken.rgb;
  var sum = vec3f(0.0);
  for (var i = 0u; i < lamps_in_air(); i++) {
    let a = air.lamps[2u * i];
    let q = a.xyz - from_;
    let along = dot(q, d);
    let side = sqrt(max(dot(q, q) - along * along, 0.0) + a.w * a.w + 1e-4);
    let low = atan(-along / side);
    let looks = select(LAMP_LOOKS, 10u, bitcast<u32>(air.lamps[2u * i + 1u].w) != 0u);
    let wide = (atan((min(end * 1000.0, 2e4) - along) / side) - low) / f32(looks);
    var here = vec3f(0.0);
    for (var j = 0u; j < looks; j++) {
      let turn = low + (f32(j) + 0.5) * wide;
      let mu = -sin(turn);
      let t = along + side * tan(turn);
      var lit = lamp_aims(i, normalize(q - d * t));
      // #place lamp_air
      here += lit * (g * 0.0596831 * (1.0 + mu * mu) + m * air.scatter.rgb * air_phase(mu)) * exp(-lost * (t + side / cos(turn)));
    }
    sum += air.lamps[2u * i + 1u].rgb * here * wide / side;
  }
  return sum;
}
