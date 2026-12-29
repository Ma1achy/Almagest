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
// The cloud over an old place, from its grid (land-makers/cloud.ts): loss a metre, between its cells as the old picture maker read them. Its head: cells each way and how many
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
// body's heat; then the bands' light of each step, 64 from 600 K to 24000 K (land-makers/cloud.ts, photometric/body/cloud.ts). Where there is none its place in the head is 0.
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
// Noise of cloud/rivers-lakes (src/ground/rivers/src/pat.rs: hash, g2, gn), number for number, for its falling water here and its rivers' skin (stream.wgsl). The product is a function of its own, so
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
  let n = 0.6 * stream_noise3(m * (1.1 / r) + vec3f(0.0, 0.0, -0.5 * t), 41u) + 0.4 * stream_noise3(m * (2.9 / r) + vec3f(0.0, 0.0, -0.9 * t), 42u) + 0.22 * stream_noise3(m * (7.0 / r) + vec3f(0.0, 0.0, -1.7 * t), 43u);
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
      let edge = 1.0 - smoothstep(0.80, 1.05, abs(src) / m.half.x + 0.22 * stream_noise(vec2f(src * 1.7, born * 1.3), 31u) + 0.25 * part * stream_noise(vec2f(src * 0.9, born * 2.0), 32u));
      if (edge > 0.0) {
        let y = q.y + m.wind.x; let over = max(abs(q.y) - m.half.x, 0.0);
        let bent = select(0.10 * pow(over, 1.3), 0.055 * min(pow(over, 1.55), 60.0), fract(m.wind.y * 0.5) > 0.25) + 0.55 * stream_noise(vec2f(y / 3.1, lip * 9.0), sd + 1u) + 0.20 * stream_noise(vec2f(y / 0.9, lip * 9.0), sd + 2u);
        let x = bent + m.size * tau * (1.0 + 0.20 * stream_noise(vec2f(src * 1.4, born * 3.0), 38u)) + 0.05 * sqrt(h) * stream_noise(vec2f(src * 3.7, born * 6.0), 39u);
        let th = 0.07 + 0.10 * min(m.loss / m.size, 1.5) + 0.018 * h;
        let e = exp(-(q.x - x) * (q.x - x) / (th * th));
        if (e >= 0.01) {
          let n = 0.55 * stream_noise(vec2f(src * 0.8, born * 2.0), 33u) + 0.40 * stream_noise(vec2f(src * 2.3, born * 4.7), 34u) + 0.30 * stream_noise(vec2f(src * 6.1, born * 10.0), 35u) + 0.13 * stream_noise(vec2f(src * 13.0, born * 21.0), 36u) + 0.30 * stream_noise(vec2f(src * 0.6, born * 0.35), 37u);
          let s = smoothstep(-0.45 + 0.42 * part, 0.05 + 0.62 * part, n + 0.10);
          let v = (q.x - x) / (2.8 * th);
          o = vec2f(e * edge * s * (5.0 + 9.0 * min(part, 1.0)) + 0.35 * exp(-v * v) * edge * part * (0.6 + stream_noise(vec2f(src * 1.1, born * 2.6), 40u)), 1.0);
        }
      }
    }
  }
  // Fine drops thrown up where it lands, drifting off and thinning.
  let H = m.half.z;
  let p = q + vec3f(drop_lip(m).x, m.wind.x, drop_lip(m).y);
  let foot = vec3f(q.x - drop_far(m), q.y - clamp(q.y, -m.half.x, m.half.x), q.z + H);
  let spray = drop_mist(p, foot, 0.7 + 0.16 * H, 0.35 + 0.16 * H, min(0.035 + 0.55 / max(H, 1.0), 0.5) * min(m.loss, 2.0)) + drop_mist(p, foot - vec3f(0.3 * H, 0.0, 0.0), 1.2 + 0.30 * H, 0.6 + 0.30 * H, 0.022 * min(m.loss, 2.0));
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
fn mist_loss(m: MistBody, q: vec3f, fine: u32) -> f32 { if (m.sort == 1u) { return mist_fall(m, q, fine); } if (m.sort == 2u) { return mist_layer(m, q, fine); } if (m.sort == 3u) { return m.loss; } if (m.sort == 4u) { return mist_store(m, q); } if (m.sort == 5u) { return mist_low_mean(m, q, vec3f(0.0), 0.0); } if (m.sort == 6u) { return mist_drop(m, q).x; } if (m.sort == 7u) { return mist_deck(m, q, fine); } return mist_puff(m, q, fine); }
// From and to where a ray is in the body, m. o: the eye from its origin, on its axes.
fn mist_span(m: MistBody, o: vec3f, d: vec3f) -> vec2f {
  if (m.sort == 1u || m.sort == 2u || m.sort == 5u || m.sort == 7u) {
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
    if (m.sort == 5u) { continue; }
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
    let one = mist_walk(b, m, from_, d, span.x, last, own, dim);
    if (one.left >= 0.9999) { continue; }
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
  let dt = (to - from_) / f32(steps);
  // Detail down to two pixels.
  let low = m.sort == 5u;
  let even = m.sort == 3u || low;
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
  for (var k = 0u; k < suns; k++) {
    let l = light_at(here, k);
    let rise = dot(up, l.dir);
    beams[k] = l.light * air_beam(h, rise, b.radius) * dim[k];
    // From the sky, and from the ground below.
    let from_sky = l.whole * air_sky(h, rise);
    above += from_sky;
    sky += from_sky + b.albedo * beams[k] * max(rise, 0.0);
    ways[k] = mist_own(m, l.dir);
    turns[k] = dot(d, l.dir);
  }
  var glow = vec3f(0.0);
  // #place mist_suns
  for (var i = 0u; i < steps && got.left > 0.005; i++) {
    let t = from_ + (f32(i) + own) * dt;
    let q = o + w * t;
    // #place mist_sun
    if (m.sort == 6u) {
      // As the old picture maker lit it (draw.rs, River::spray): the sun by one look toward it, thrown ahead, with its bow in the fine drops, and the mean light of the sky.
      let k = mist_drop(m, q);
      if (k.x <= 1e-5) { continue; }
      let ahead = 0.4 + 0.8 * k.y;
      let part = got.left * (1.0 - exp(-k.x * m.there * dt));
      var shine = vec3f(0.0);
      for (var j = 0u; j < suns; j++) {
        if (all(beams[j] <= vec3f(0.0))) { continue; }
        let lit = exp(-0.95 * mist_drop(m, q + ways[j] * ahead).x * ahead);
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
      for (var j = 0u; j < lamps_in_air(); j++) { glow += lamp_at(j, eye + d * (from_ + (f32(i) + 2.0) * dt)).light * 0.0795775; }
    }
    var loss = 0.0;
    if (low) { loss = mist_low_mean(m, o + w * (from_ + (f32(i) + 0.5) * dt), w, dt) * m.there; } else { loss = mist_loss(m, q, fine) * m.there; }
    if (loss <= 0.0) { continue; }
    if (m.sort == 4u) {
      // As the old picture maker lit it (planet-lava/trace.ts, rows): the sun once thrown, by what its grid says is left of it, and the mean light of the sky.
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
      // Depth toward the sun, three steps, each longer.
      var deep = 0.0;
      var gone = 0.0;
      var s = 0.12 * select(min(m.half.x, m.half.z), m.half.x + 0.06 * -q.z, m.sort == 1u);
      for (var j = 0u; j < 3u; j++) { deep += s * mist_loss(m, q + ways[k] * (gone + 0.5 * s), 2u) * m.there; gone += s; s *= 2.2; }
      light += beams[k] * mist_thrown(turns[k], deep);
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

// Small lamps of things: glowing plants, fireflies, windows (engine/surface/lamps.ts). Nothing stands in their way here but the air, as thick as it is by the ground.
fn lamp_count() -> u32 { return u32(air.mist.z); }
struct LampHere { way: vec3f, light: vec3f }
fn lamp_at(i: u32, p: vec3f) -> LampHere {
  let a = air.lamps[2u * i];
  let q = a.xyz - p;
  let far = dot(q, q);
  return LampHere(q / sqrt(max(far, 1e-12)), air.lamps[2u * i + 1u].rgb / (far + a.w * a.w) * exp(-0.001 * (air.gas.rgb + air.taken.rgb) * sqrt(far)));
}
// Their light on a face, both on the view's axes. p: m from the eye.
fn lamps_on(p: vec3f, n: vec3f) -> vec3f {
  var sum = vec3f(0.0);
  for (var i = 0u; i < lamp_count(); i++) { let l = lamp_at(i, p); sum += l.light * max(dot(n, l.way), 0.0); }
  return sum;
}
// Their light that the air of a ray throws to the eye. h: km over the ground where the ray begins; end: km. Each lamp is asked at four places that see equal angles of it.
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
    let wide = (atan((min(end * 1000.0, 2e4) - along) / side) - low) / f32(LAMP_LOOKS);
    var here = vec3f(0.0);
    for (var j = 0u; j < LAMP_LOOKS; j++) {
      let turn = low + (f32(j) + 0.5) * wide;
      let mu = -sin(turn);
      here += (g * 0.0596831 * (1.0 + mu * mu) + m * air.scatter.rgb * air_phase(mu)) * exp(-lost * (along + side * tan(turn) + side / cos(turn)));
    }
    sum += air.lamps[2u * i + 1u].rgb * here * wide / side;
  }
  return sum;
}
