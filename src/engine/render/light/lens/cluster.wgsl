// source: lensing study cluster.py (directions in arcseconds)
// The caller declares  cluster_mass: array<ClusterMass>, cluster_term: array<vec2f>, cluster_light: array<ClusterLight>, cluster: ClusterHead,  and glow(T, g): light of a black body, 5800 K = 1 in each band.
// #import ./sky/noise.wgsl
struct ClusterMass { at: vec2f, axis: vec2f, q: f32, first: f32, end: f32, pad: f32 }
struct ClusterLight { at: vec2f, axis: vec2f, size: f32, q: f32, light: f32, kelvin: f32 }
struct ClusterPlane { bend: f32, frequency_ratio: f32, angular_scale: f32, pad: f32 }
struct ClusterHead { count: vec4u, wide: vec4f, layer: array<ClusterPlane, 6>, own: vec4f, own2: vec4f, foreground: vec4f }
const CLUSTER_CELL = array<f32, 6>(3.4, 2.6, 2.2, 1.9, 1.7, 1.5);
fn cluster_bend(p: vec2f) -> vec2f {
  var all = vec2f(0.0);
  for (var i = 0u; i < cluster.count.x; i++) {
    let m = cluster_mass[i]; let o = p - m.at; let x = dot(o, m.axis); let y = dot(o, vec2f(-m.axis.y, m.axis.x)); let e = 1.0 - m.q * m.q; let base = m.q * m.q * x * x + y * y; var g = vec2f(0.0);
    for (var k = u32(m.first); k < u32(m.end); k++) {
      let t = cluster_term[k];
      let psi = sqrt(m.q * m.q * t.y * t.y + base);
      let a = psi + t.y;
      let c = t.x * m.q / (t.y * (a * a + e * x * x));
      let r = a / psi;
      g += c * vec2f((r * m.q * m.q + e) * x, r * y);
    }
    all += g.x * m.axis + g.y * vec2f(-m.axis.y, m.axis.x);
  }
  return 12.566370614 * all;
}
// source: Hogg (1999) eqs. 21–22, conservation of Iν/ν³. Planck radiance at gT is g³ times the emitted radiance at ν/g.
fn cluster_colour(temperature_k: f32, frequency_ratio: f32) -> vec3f {
  return glow(temperature_k, frequency_ratio) / glow(temperature_k, 1.0).y;
}
fn cluster_source(p: vec2f, lay: i32) -> vec3f {
  let plane = cluster.layer[lay];
  let seed = i32(cluster.count.w); let u = p / CLUSTER_CELL[lay]; let o = vec2i(floor(u)); var sum = vec3f(0.0);
  for (var k = 0; k < 9; k++) {
    let a = o.x + k / 3 - 1; let b = o.y + k % 3 - 1; if (old_h(a, b, lay, seed) > cluster.wide.x) { continue; }
    let c = vec2f(f32(a) + old_h(a, b, lay, seed + 1), f32(b) + old_h(a, b, lay, seed + 2));
    let h3 = old_h(a, b, lay, seed + 3);
    let re = (0.040 + 0.13 * h3 * h3) * plane.angular_scale;
    let th = 6.2832 * old_h(a, b, lay, seed + 4);
    let ax = 0.35 + 0.6 * old_h(a, b, lay, seed + 5);
    let cs = cos(th); let s = sin(th); let d = u - c; let X = (cs * d.x + s * d.y) / re; let Y = (-s * d.x + cs * d.y) / (re * ax); let r = sqrt(X * X + Y * Y); if (r > 5.0) { continue; }
    let kind = old_h(a, b, lay, seed + 6);
    let red = kind < 0.22;
    let h7 = old_h(a, b, lay, seed + 7);
    let br = 0.30 + 0.9 * h7 * h7;
    let T = select(6800.0 + 7000.0 * old_h(a, b, lay, seed + 8), 4300.0, red);
    var f = 0.0;
    if (red) {
      f = br * exp(-1.7 * r) * (1.0 + 2.5 * exp(-5.0 * r));
    } else {
      f = 0.8 * br * exp(-1.25 * r) * exp(2.2 * old_fbm(vec3f(X, Y, kind * 90.0), 1.1, 0.0, seed, 3)) * (1.0 + 0.8 * exp(-5.0 * r));
    }
    sum += f * min((5.0 - r) / 2.5, 1.0) * cluster_colour(T, plane.frequency_ratio);
  }
  return sum;
}
fn cluster_seen(p: vec2f) -> vec3f {
  var sum = vec3f(0.0);
  for (var i = 0u; i < cluster.count.y; i++) {
    let l = cluster_light[i]; let o = p - l.at; let x = dot(o, l.axis); let y = dot(o, vec2f(-l.axis.y, l.axis.x)) / l.q; let r = sqrt(x * x + y * y) / l.size;
    if (r < 14.0) { sum += cluster.wide.y * l.light * exp(-7.67 * (pow(r + 0.004, 0.25) - 1.0)) * 0.10 * max(1.0 - r / 14.0, 0.0) * cluster_colour(l.kelvin, cluster.foreground.x); }
  }
  let bend = cluster.wide.z * cluster_bend(p);
  for (var lay = 0; lay < i32(cluster.count.z); lay++) {
    let q = p - bend * cluster.layer[lay].bend; sum += cluster_source(q, lay);
    if (cluster.wide.w > 0.0 && lay == i32(cluster.own.z)) {
      let d = (q - cluster.own.xy) / (cluster.own.w * vec2f(1.0, cluster.own2.z)); let r = length(d);
      if (r < 6.0) {
        sum += cluster.own2.y * min((6.0 - r) / 3.0, 1.0) * exp(-1.4 * r) * (1.0 + 3.0 * exp(-6.0 * r)) * exp(1.8 * old_fbm(vec3f(d, 3.3), 1.3, 0.0,
          i32(cluster.count.w), 4)) * cluster_colour(cluster.own2.x, cluster.layer[lay].frequency_ratio);
      }
    }
  }
  return sum;
}
