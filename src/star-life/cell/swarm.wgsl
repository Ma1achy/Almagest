// Inside the upper cloud of the quarried world: swarms of Astrophage in haze (quarry.cpp of the first pass, `swarm` and `inside`, line by line). Lengths in km. One march a point and pass, each with its steps shifted by a new chance;
// the old picture was one such march. Noise is read from the first pass's tile (star-life/quarry.ts), whose softness is part of the look: one octave, and three laid together.
@group(0) @binding(1) var tile: texture_3d<f32>;
@group(0) @binding(2) var even: sampler;
const STEPS = 150u; const TO_SUN = 8u;
fn read_tile(p: vec3f, seed: u32) -> vec2f { var h = seed * 0x9e3779b1u; h ^= h >> 15u; return textureSampleLevel(tile, even, (p * 8.0 + vec3f(f32(h & 127u), f32((h >> 7u) & 127u), f32((h >> 14u) & 127u)) + 0.5) / 128.0, 0.0).xy; }
fn three(p: vec3f, s: u32) -> vec3f { return vec3f(read_tile(p, s).x, read_tile(p + vec3f(31.7, 5.1, 0.0), s + 7u).x, read_tile(p + vec3f(0.0, 47.3, 11.9), s + 13u).x); }
fn veils(at: vec3f, s: u32) -> f32 { var p = at; var a = 1.0; var t = 0.0; var n = 0.0; var w = 1.0; for (var o = 0u; o < 3u; o++) { var r = max(0.0, 1.0 - abs(read_tile(p, s + 131u * o).x) * 1.5); r = r * r * r * w; t += a * r; n += a; w = min(1.0, r * 1.6 + 0.15); p = p * 2.07 + vec3f(3.1, 11.3, 7.7); a *= 0.55; } return t / n; }
fn swarm(p: vec3f, px: f32) -> f32 {
  if (p.z < -9.0 || p.z > 11.0) { return 0.0; }
  let w = three(p * 0.055, 6u) * 3.2 + three(p * 0.21, 10u) * 0.9 + three(p * 0.8, 11u) * 0.16; let r = p + w;
  let lay = read_tile(vec3f(r.xy * 0.045, r.z * 0.11), 14u).x; let veil = veils(vec3f(r.xy * 0.115, r.z * 0.040 + 3.0), 17u); var x = veil * 1.7 + 0.26 * lay - 0.68 - 0.045 * abs(p.z);
  if (x < -0.5) { return 0.0; }
  let q = vec3f(p.xy * 1.1, p.z * 0.45) + w * 0.5; const G = 0.68 * 0.68 * 0.68; x += 0.26 * (read_tile(q, 21u).y + G * read_tile(q * 8.0, 324u).y) / sqrt(1.0 + G * G) * sn_smooth(2.0, 0.2, px);
  if (x <= 0.0) { return 0.0; }
  return 5.0 * x * x * (1.0 + 2.0 * x) * sn_smooth(-9.0, -4.0, p.z) * sn_smooth(11.0, 6.0, p.z);
}
fn thrown(c: f32, g: f32) -> f32 { return (1.0 - g * g) / (12.566 * pow(1.0 + g * g - 2.0 * g * c, 1.5)); }
const HAZE = 0.030; const HIGH = 5.2; const TOP = 0.80; const LOW = 0.20; const SUN = 3.4;
fn path(at: vec2u) -> vec3f {
  let q2 = (vec2f(at) + 0.5 - 0.5 * vec2f(cells.size)) / cells.focal; let d = normalize(cells.ahead + cells.right * q2.x + cells.down * q2.y); let S = cells.halo; let c = dot(d, S);
  let more = 7919 * i32(cells.pass_no); let shift = sn_01(sn_hash(i32(at.x), i32(at.y), 3 + more, 7u)); let phase = 0.62 * thrown(c, 0.80) + 0.30 * thrown(c, 0.35) + 0.08 * thrown(c, 0.97);
  var L = vec3f(0.0); var T = 1.0; var t = 0.02; let g = pow(90.0 / t, 1.0 / f32(STEPS)); let keep = vec3f(0.9995, 0.988, 0.945);
  for (var k = 0u; k < STEPS && T > 0.003; k++) {
    let t1 = t * g; let dt = t1 - t; let tm = t + dt * shift; let p = cells.eye + d * tm; let hz = HAZE * exp(-clamp(p.z, -25.0, 60.0) / HIGH); let b = swarm(p, tm / cells.focal); let ex = hz + b; let a = 1.0 - exp(-ex * dt);
    var od = 0.0; var l = 0.12; var tt = 0.0; let j2 = sn_01(sn_hash(i32(at.x), i32(at.y), i32(k) + more, 11u));
    for (var s = 0u; s < TO_SUN; s++) { od += swarm(p + S * (tt + l * j2), 0.3) * l; tt += l; l *= 1.75; }
    let oh = hz * HIGH / max(S.z, 0.06); let direct = SUN * exp(-od - 0.32 * oh); let round = mix(LOW, TOP, sn_smooth(-14.0, 8.0, p.z)) * 0.72 * exp(-0.35 * min(b * 1.2, 4.0)); let col = vec3f(1.0, pow(keep.y, oh * 3.0 + 5.0), pow(keep.z, oh * 3.0 + 5.0));
    L += col * ((direct * phase + round * 0.0796 * (1.0 + 0.55 * (d.z + 0.2))) * T * a * hz / max(ex, 1e-6)); T *= 1.0 - a; t = t1;
  }
  if (c > cos(0.0062)) { L += vec3f(1.0, 0.9, 0.7) * (T * 60.0 * SUN); }
  return L + vec3f(0.07, 0.062, 0.045) * (T * TOP);
}
