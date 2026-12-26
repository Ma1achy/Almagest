// What the drawers of the small world share (draw/z.h of cloud/inner-zoom; twin: z.ts): the one hash, a path's chance, value noise, smooth joins, axes across a direction. It stands before cell.wgsl, sand.wgsl and hide.wgsl (engine/body/small.ts).
fn mixh(h0: u32, v: u32) -> u32 { var h = (h0 ^ v) * 0x85ebca6bu; h ^= h >> 13u; h *= 0xc2b2ae35u; h ^= h >> 16u; return h; }
fn endh(h0: u32) -> u32 { let h = (h0 ^ (h0 >> 15u)) * 0x2c1b3c6du; return h ^ (h >> 13u); }
fn hash4(p: vec3i, s: i32) -> f32 { return f32(endh(mixh(mixh(mixh(mixh(0x9e3779b9u, bitcast<u32>(p.x)), bitcast<u32>(p.y)), bitcast<u32>(p.z)), bitcast<u32>(s)))) / 4294967296.0; }
var<private> seed: u32;
fn chance() -> f32 { seed += 0x9e3779b9u; var z = seed; z = (z ^ (z >> 16u)) * 0x85ebca6bu; z = (z ^ (z >> 13u)) * 0xc2b2ae35u; return f32((z ^ (z >> 16u)) >> 8u) / 16777216.0; }
fn on_ball(u: f32, v: f32) -> vec3f { let z = 2.0 * u - 1.0; let r = sqrt(max(1.0 - z * z, 0.0)); let a = 6.2831853 * v; return vec3f(r * cos(a), r * sin(a), z); }
fn noise(p: vec3f, s: i32) -> f32 {
  let f = floor(p);
  let i = vec3i(f);
  let t = p - f;
  let q = t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
  let a = mix(mix(hash4(i, s), hash4(i + vec3i(1, 0, 0), s), q.x), mix(hash4(i + vec3i(0, 1, 0), s), hash4(i + vec3i(1, 1, 0), s), q.x), q.y);
  let b = mix(mix(hash4(i + vec3i(0, 0, 1), s), hash4(i + vec3i(1, 0, 1), s), q.x), mix(hash4(i + vec3i(0, 1, 1), s), hash4(i + vec3i(1, 1, 1), s), q.x), q.y);
  return 2.0 * mix(a, b, q.z) - 1.0;
}
fn smin(a: f32, b: f32, k: f32) -> f32 { let h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }

struct Axes { t: vec3f, b: vec3f }
fn beside(n: vec3f) -> Axes { let t = normalize(select(cross(vec3f(1.0, 0.0, 0.0), n), cross(vec3f(0.0, 0.0, 1.0), n), abs(n.z) < 0.9)); return Axes(t, cross(n, t)); }
fn u01(h: u32) -> f32 { return f32(h) / 4294967296.0; }
fn hash1(a: i32, b: i32) -> u32 { return endh(mixh(mixh(0x9e3779b9u, bitcast<u32>(a)), bitcast<u32>(b))); }
fn hash2(a: i32, b: i32, c: i32) -> f32 { return u01(endh(mixh(mixh(mixh(0x9e3779b9u, bitcast<u32>(a)), bitcast<u32>(b)), bitcast<u32>(c)))); }
fn smax(a: f32, b: f32, k: f32) -> f32 { let h = max(k - abs(a - b), 0.0) / k; return max(a, b) + h * h * k * 0.25; }
// 0 to 1 from a to b, also where a lies over b.
fn ramp(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
// Noise over sizes from L0 down to low, each half the one before and 2^-H as high; what a pixel of width fp cannot show is left out.
fn octaves(p: vec3f, L0: f32, low: f32, H: f32, fp: f32, s: i32) -> f32 {
  var a = 1.0; var v = 0.0; var L = L0; let fall = exp2(-H);
  for (var o = 0; o < 24 && L > low; o++) { let w = ramp(1.5, 4.0, L / fp); if (w <= 0.0) { break; } v += w * a * noise(p / L + vec3f(17.3, 5.1, 9.7) * f32(o), s + o); L *= 0.5; a *= fall; }
  return v;
}
