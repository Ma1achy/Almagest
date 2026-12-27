// #import ../noise.wgsl
// #import ../layer.wgsl
// Debris belts and dust between planets: thin dust, one scattering and its own glow (photoreal/tools/objects/discs-systems/belts.py: opacity, march; field.py: hash1, noise), line by line.
struct Belts {
  near: vec4f, right: vec4f, up: vec4f, fwd: vec4f,   // as in march.wgsl
  star: vec4f, warm: vec4f, wave: vec4f, unit: vec4f, turn: vec4u,   // light at 1 au, how far belts go; h nu / k over 5772 K, root of the star's light; um; light of 1; passes done, first row, belts, steps
  // For each: r, width, height, tilt; node, ellipse, its near end, depth; halo, clump, how many, where; seed, inner edge, a fan (1), lumps.
  all: array<vec4f, 16>,
}
@group(0) @binding(0) var<uniform> m: Belts;
fn hash1(i: i32, j: i32, k: i32, s: i32) -> f32 {
  var x = bitcast<u32>(i) * 1664525u + 1013904223u; var y = bitcast<u32>(j) * 1664525u + 1013904223u; var z = bitcast<u32>(k + s * 7919) * 1664525u + 1013904223u;
  x += y * z; y += z * x; z += x * y; x ^= x >> 16u; y ^= y >> 16u; z ^= z >> 16u; x += y * z; return f32(x) / 4294967296.0;
}
// Value noise, going round in v after `wrap` cells. Mean 0, about +-1.
fn value(p: vec3f, wrap: i32, s: i32) -> f32 {
  let f0 = floor(p); var f = p - f0; let i = vec3i(f0); f = vec3f(f.xy * f.xy * f.xy * (f.xy * (f.xy * 6.0 - 15.0) + 10.0), f.z * f.z * (3.0 - 2.0 * f.z));
  let j0 = ((i.y % wrap) + wrap) % wrap; let j1 = (((i.y + 1) % wrap) + wrap) % wrap; var o = 0.0;
  for (var q = 0; q < 2; q++) { o += select(1.0 - f.z, f.z, q == 1) * mix(mix(hash1(i.x, j0, i.z + q, s), hash1(i.x, j1, i.z + q, s), f.y), mix(hash1(i.x + 1, j0, i.z + q, s), hash1(i.x + 1, j1, i.z + q, s), f.y), f.x); }
  return 2.0 * o - 1.0;
}
// Cross-section per volume, 1/au, of all belts at a point.
fn opacity(p: vec3f) -> f32 {
  var tot = 0.0;
  for (var k = 0u; k < m.turn.z; k++) {
    let a0 = m.all[4u * k]; let a1 = m.all[4u * k + 1u]; let a2 = m.all[4u * k + 2u]; let a3 = m.all[4u * k + 3u]; let tau = a1.w;
    if (tau <= 0.0) { continue; }
    let cn = cos(a1.x); let sn = sin(a1.x); let ci = cos(a0.w); let si = sin(a0.w); let u = p.x * cn + p.y * sn; let v0 = -p.x * sn + p.y * cn; let v = v0 * ci + p.z * si; let w = -v0 * si + p.z * ci;
    let R = length(vec2f(u, v)); if (R < 1e-6) { continue; }
    let f = atan2(v, u); let a = a0.x * (1.0 - a1.y * a1.y) / (1.0 + a1.y * cos(f - a1.z + a1.x)); let s = a0.y / 2.3548 * a / a0.x; let d = (R - a) / s;
    if (a3.z > 0.5) {                                                        // a spread-out fan, as our own zodiacal cloud
      let zz = abs(w) / R; let g = select(zz - 0.189 / 2.0, zz * zz / (2.0 * 0.189), zz < 0.189);
      if (R > a3.y) { tot += tau / (0.35 * a0.x) * pow(R / a0.x, -1.34) * exp(-4.14 * pow(g, 0.942)) / (1.0 + pow(R / (2.2 * a0.x), 6.0)); }
      continue;
    }
    let bell = exp(-0.5 * min(abs(d), 13.0) * min(abs(d), 13.0));
    var q = bell; if (d >= 0.0) { q = bell * (1.0 - a2.x) + a2.x * pow(R / a, -2.5) * (1.0 - bell); }
    if (d < 0.0) { q = max(q, select(0.012, 0.012 / (1.0 + pow(min(a3.y / R, 60.0), 8.0)), a3.y > 0.0)); }   // drag brings a little dust inwards
    let h = a0.z * R * (1.0 + 0.4 * max(R / a - 1.0, 0.0)); q *= exp(-0.5 * pow(abs(w / h), 1.6));
    if (q < 1e-9) { continue; }
    if (a2.y > 0.0) { q *= 1.0 + a2.y * cos(a2.z * (f - a2.w) + 3.0 * (R / a - 1.0)); }                     // clumps that turn with a planet
    if (a3.w > 0.0) {                                                        // debris of recent collisions, sheared into arcs
      q *= max(1.0 + a3.w * (value(vec3f(8.0 * log(R), f / 6.2831853 * 9.0 + 20.0 * log(R / a), w / h), 9, i32(a3.x)) + 0.6 * value(vec3f(23.0 * log(R), f / 6.2831853 * 26.0 + 60.0 * log(R / a), 2.0 * w / h), 26, i32(a3.x) + 3)), 0.2);
    }
    tot += tau * q / (2.75 * h);
  }
  return tot;
}
fn em1(x: vec3f) -> vec3f { return select(exp(x) - 1.0, x * (1.0 + 0.5 * x), x < vec3f(1e-3)); }
fn glow(t: f32) -> vec3f { let x = min(m.warm.xyz * 5772.0 / t, vec3f(80.0)); return em1(min(m.warm.xyz, vec3f(80.0))) / em1(x) * select(vec3f(1.0), vec3f(0.0), x >= vec3f(80.0)); }
@compute @workgroup_size(8, 4)
fn belts(@builtin(global_invocation_id) id: vec3u) {
  let texel = vec2u(id.x, id.y + m.turn.y);
  if (f32(texel.x) >= m.up.w || f32(texel.y) >= m.fwd.w) { return; }
  cast_dice(texel, m.turn.x);
  let u = (f32(texel.x) + chance() - 0.5 * m.up.w) * m.right.w; let v = -(f32(texel.y) + chance() - 0.5 * m.fwd.w) * m.right.w; let to = m.fwd.xyz + u * m.right.xyz + v * m.up.xyz; let len = length(to); let d = to / len;
  let base = m.near.xyz + m.near.w * (u * m.right.xyz + v * m.up.xyz); let along = dot(base, d); let q0 = base - along * d; let eye = along - m.near.w * len; let p2 = dot(q0, q0); let rmax = m.star.w;
  if (p2 > rmax * rmax) { keep(texel, m.turn.x, vec3f(0.0), vec3f(1.0), 0.0); return; }
  let L = sqrt(rmax * rmax - p2); let s0 = max(eye, -L); let s1 = L;
  if (s1 <= s0) { keep(texel, m.turn.x, vec3f(0.0), vec3f(1.0), 0.0); return; }
  let w = max(sqrt(p2), 0.02); let u0 = asinh(s0 / w); let u1 = asinh(s1 / w); let n = m.turn.w; var tau = 0.0; var sum = vec3f(0.0);
  // Crossings of the plane are where thin belts sit: half the steps go there.
  let zc = select(1e30, -q0.z / d.z, abs(d.z) > 1e-9); var hw = 0.0;
  if (s0 < zc && zc < s1) { hw = 0.45 * select(0.0, sqrt(p2 + zc * zc), abs(zc) < 1e6) / max(abs(d.z), 0.12); }
  let lo = max(zc - hw, s0); let hi = min(zc + hw, s1);
  let qe = (1.0 - 0.45) / (1.0 + pow(m.wave.xyz / 60.0, vec3f(0.9)));
  for (var i = 0u; i < select(n, 2u * n, hw > 0.0); i++) {
    var s: f32; var ds: f32;
    if (i < n) {
      let e = (u1 - u0) / f32(n); let a = w * sinh(u0 + e * f32(i)); let c = w * sinh(u0 + e * f32(i + 1u)); s = w * sinh(u0 + e * (f32(i) + 0.5)); ds = c - a;
      if (hw > 0.0 && zc - hw < s && s < zc + hw) { continue; }
    } else { s = lo + (hi - lo) * (f32(i - n) + 0.5) / f32(n); ds = (hi - lo) / f32(n); }
    let p = q0 + s * d; let k = opacity(p); if (k <= 0.0) { continue; }
    let r = length(p); let c = -s / r; let dt = k * ds; tau += dt; var ph = 0.0;
    let g = vec3f(0.72, 0.20, -0.30); let e = 1.0 + g * g - 2.0 * g * c; ph = dot(vec3f(0.62, 0.28, 0.10) * (1.0 - g * g) / (12.566370614 * e * sqrt(e)), vec3f(1.0));
    sum += dt * (0.45 * m.star.xyz / (r * r) * ph + qe * glow(278.3 * m.warm.w / sqrt(r)));
  }
  keep(texel, m.turn.x, sum / m.unit.xyz, vec3f(exp(-tau)), 0.0);
}
