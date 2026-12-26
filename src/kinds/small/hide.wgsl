// The hide of a Kiln (draw/hide.cpp of cloud/inner-zoom, line by line; what stands where: hide.ts). mm. Paths of up to 26 corners over amber gel and through tubes of silica that glow where the gas burns.
// One path a pixel and pass, added up while the view stands still; the first pass takes one pixel in sixteen.
struct Hide {
  eye: vec3f, px: f32,        // a pixel's width at the sheet: nothing finer is drawn
  right: vec3f, focal: f32,
  down: vec3f, lens: f32,     // radius of the lens
  back: vec3f, sharp: f32,    // way along the axis to where it is sharp
  size: vec2u, pass_no: u32, block: u32,
  lo: vec3f, cell: f32,       // the flat net over the ground
  n: vec3u, first_row: u32,
  sun: vec3f, field: f32,     // width of the view
  key: f32, spare: f32, spare_b: vec2f,   // of the film
}
@group(0) @binding(0) var<uniform> hide: Hide;
@group(0) @binding(1) var<storage, read> pores: array<vec4f>;   // three rows each: place, length; up, radius; bend, heat of its end
@group(0) @binding(2) var<storage, read> ids: array<i32>;
@group(0) @binding(3) var<storage, read> grid: array<u32>;       // where each cell's list begins; the lists
@group(0) @binding(4) var<storage, read_write> sum: array<vec4f>;
@group(0) @binding(5) var shown: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(6) var<storage, read_write> levels: vec4f;

fn hash3(a: i32, b: i32, c: i32) -> u32 { return endh(mixh(mixh(mixh(0x9e3779b9u, bitcast<u32>(a)), bitcast<u32>(b)), bitcast<u32>(c))); }
fn floor_at(x: f32, y: f32) -> f32 {
  var h = 2.2 * noise(vec3f(x / 26.0, y / 26.0, 0.0), 1) + 0.7 * noise(vec3f(x / 9.0, y / 9.0, 4.0), 2);
  // plates that grew against each other, each a low dome with its own rings
  let at = vec2f(x, y) / 3.4; let f = vec2i(floor(at)); var d1 = 9.0; var d2 = 9.0; var id = 0;
  for (var i = -1; i <= 1; i++) { for (var j = -1; j <= 1; j++) { let c = f + vec2i(i, j); let d = length(vec2f(c) + 0.5 + 0.8 * (vec2f(u01(hash3(c.x, c.y, 3)), u01(hash3(c.x, c.y, 4))) - 0.5) - at); if (d < d1) { d2 = d1; d1 = d; id = bitcast<i32>(hash3(c.x, c.y, 5)); } else if (d < d2) { d2 = d; } } }
  let e = d2 - d1; h += 0.62 * ramp(0.0, 0.34, e) + 0.22 * (1.0 - d1 * d1);
  if (hide.px < 0.12) { h += 0.035 * sin(d1 * 3.4 * 13.0 + 2.0 * noise(vec3f(x, y, 1.0), id)) * ramp(0.12, 0.04, hide.px) * ramp(0.02, 0.2, e); }
  if (hide.px < 0.06) { h += 0.05 * octaves(vec3f(x, y, 0.0), 0.5, 0.012, 0.9, hide.px, 7); }
  return h;
}
struct Met { d: f32, m: i32, u: f32, hot: f32 }   // m 0 hide, 1 glass, 2 throat of the pore
fn scene(p: vec3f) -> Met {
  // Over every plate and tube there is no need to know the ground.
  if (p.z > 34.0) { return Met(p.z - 31.5, 0, 0.0, 0.0); }
  let zh = p.z - floor_at(p.x, p.y); if (zh > 30.0) { return Met(zh - 28.0, 0, 0.0, 0.0); } var s = Met(zh * 0.62, 0, 0.0, 0.0);
  let g2 = (p.xy - hide.lo.xy) / hide.cell; let c = vec2i(floor(g2)); let n = vec2i(hide.n.xy);
  if (any(c < vec2i(0)) || any(c >= n)) { let out_by = max(max(-g2, g2 - vec2f(n)), vec2f(0.0)) * hide.cell; s.d = min(s.d, 2.0 + length(out_by)); return s; }
  // Pores that are not on this cell's list lie 2 mm off at least, and farther the farther its edge.
  let r2 = min(g2 - floor(g2), 1.0 - (g2 - floor(g2))) * hide.cell; s.d = min(s.d, 2.0 + min(r2.x, r2.y));
  let at = u32(c.y * n.x + c.x); let lists = hide.n.x * hide.n.y + 1u;
  for (var i = grid[at]; i < grid[at + 1u]; i++) {
    let k = grid[lists + i]; let a = pores[3u * k]; let b = pores[3u * k + 1u]; let w = pores[3u * k + 2u]; let e = p - a.xyz; let L = a.w; let R = b.w;
    let flat_way = length(e.xy); if (flat_way > L * 0.5 + 6.0) { s.d = min(s.d, flat_way - (L * 0.5 + 4.0)); continue; }
    let t = dot(e, b.xyz); let side = cross(b.xyz, vec3f(1.0, 0.0, 0.0)); let r3 = e - b.xyz * t - side * select(0.0, w.x * t * t, t > 0.0); let r = length(r3);
    s.d = min(s.d, smin(s.d, (length(vec2f(r - R * 1.25, (t - 0.15) * 0.9)) - 0.62) * 0.8, 0.7));
    let hole = max(r - R * 0.92, -(t + 6.0)); if (-hole > s.d) { s = Met(-hole * 0.9, 2, t, w.y); }
    let q = clamp(t / L, 0.0, 1.0); let id = ids[k]; let rad = R * (0.94 - 0.30 * q) * (1.0 + 0.055 * sin(t * 3.1 + 4.0 * noise(vec3f(t * 0.8, 0.0, 0.0), id)) + 0.05 * noise(vec3f(t * 1.3, 1.0, 0.0), id));
    let an = atan2(dot(r3, side), r3.x); let end = L * (1.0 + 0.035 * noise(vec3f(cos(an) * 2.0, sin(an) * 2.0, 3.0), id));
    let g = 0.8 * max(abs(r - rad) - 0.13 * (1.2 - 0.5 * q), max(t - end, -t - 1.2)); if (g < s.d) { s = Met(g, 1, t / L, w.y); }
  }
  return s;
}
fn normal_at(p: vec3f, e: f32) -> vec3f { let x = vec3f(e, 0.0, 0.0); return normalize(vec3f(scene(p + x).d - scene(p - x).d, scene(p + x.yxy).d - scene(p - x.yxy).d, scene(p + x.yyx).d - scene(p - x.yyx).d)); }
// Glow of glass at a temperature, over that of 1500 K at 600 nm.
fn glow(T: f32) -> vec3f { let l = vec3f(0.61, 0.55, 0.465); return pow(l / 0.6, vec3f(-5.0)) * (exp(14388.0 / (0.6 * 1500.0)) - 1.0) / (exp(14388.0 / (l * T)) - 1.0); }
fn mirror(c: f32, n: f32) -> f32 { let s2 = (1.0 - c * c) / (n * n); if (s2 >= 1.0) { return 1.0; } let t = sqrt(1.0 - s2); let a = (c - n * t) / (c + n * t); let b = (n * c - t) / (n * c + t); return 0.5 * (a * a + b * b); }
fn dusk(d: vec3f) -> vec3f { let c = mix(vec3f(0.50, 0.23, 0.10), vec3f(0.045, 0.06, 0.12), pow(max(d.z, 0.0), 0.38)); let s = max(0.0, dot(d, hide.sun)); return c * 0.55 + vec3f(1.0, 0.42, 0.14) * (2.6 * pow(s, 60.0) + 0.5 * pow(s, 8.0)); }
fn path(o0: vec3f, d0: vec3f) -> vec3f {
  var o = o0; var d = d0; var L = vec3f(0.0); var T = vec3f(1.0); var inn = false; let FP = hide.px; let reach = 6.0 * hide.field;
  for (var k = 0; k < 26; k++) {
    var t = 0.0; var s = Met(0.0, 0, 0.0, 0.0); var hit = false;
    for (var i = 0; i < 300 && t < reach; i++) {
      s = scene(o + d * t); let f = select(s.d, -s.d, inn); if (f < FP * 0.3 && i > 0) { hit = true; break; }
      t += max(f, FP * 0.35); if (!inn && o.z + d.z * t > 45.0 && d.z > 0.0) { break; }
    }
    if (!hit) { if (!inn) { L += T * dusk(d); } break; }
    let p = o + d * t; if (inn) { T *= exp(vec3f(0.05, 0.035, 0.06) * -t); } var n = normal_at(p, FP * 0.8); if (inn) { n = -n; } if (dot(n, d) > 0.0) { n = normalize(n - d * (dot(n, d) * 1.02)); } let c = -dot(n, d);
    if (s.m == 1) {
      let u = clamp(s.u, 0.0, 1.0); L += T * glow(640.0 + 720.0 * exp(-u * 5.0) + select(0.0, 480.0 * exp(-(1.0 - u) * 16.0), s.hot > 0.35)) * 0.55;
      if (chance() < mirror(c, select(1.46, 1.0 / 1.46, inn))) { d += n * (2.0 * c); } else { let e = select(1.0 / 1.46, 1.46, inn); let q = 1.0 - e * e * (1.0 - c * c); d = normalize(d * e + n * (e * c - sqrt(max(q, 0.0)))); inn = !inn; }
      o = p + d * (FP * 1.2); continue;
    }
    if (s.m == 2) { L += T * glow(760.0 + 700.0 * clamp(-s.u / 2.2, 0.0, 1.0)) * 0.8; }
    // the hide: amber silicone gel, dark plates, wet gloss
    let x = beside(n);
    if (chance() < mirror(c, 1.41)) { let a = 6.2831853 * chance(); let q = 0.10 * sqrt(-log(max(chance(), 1e-7))); let m = normalize(n + x.t * (q * cos(a)) + x.b * (q * sin(a))); d -= m * (2.0 * dot(d, m)); if (dot(d, n) < 0.0) { d = normalize(d - n * (2.0 * dot(d, n))); } }
    else { let u = chance(); let a = 6.2831853 * chance(); d = sqrt(u) * (x.t * cos(a) + x.b * sin(a)) + n * sqrt(1.0 - u); let w = 0.5 + 0.5 * octaves(p, 6.0, 0.3, 0.8, FP, 21); let v = 0.5 + 0.5 * noise(p / 1.1, 22); T *= mix(vec3f(0.05, 0.032, 0.028), vec3f(0.38, 0.20, 0.09), clamp(w * 0.9 + 0.25 * v - 0.3, 0.0, 1.0)); }
    o = p + n * (FP * 1.5); inn = false; if (k > 3) { let q = max(T.x, max(T.y, T.z)); if (chance() > q) { break; } T /= q; }
  }
  return min(L, vec3f(12.0));
}
@compute @workgroup_size(8, 8) fn hide_light(@builtin(global_invocation_id) id: vec3u) {
  let at = id.xy * hide.block + vec2u(0u, hide.first_row); if (any(at >= hide.size)) { return; }
  seed = endh(mixh(mixh(mixh(mixh(0x9e3779b9u, at.x), at.y), hide.pass_no), 5u));
  let q2 = (vec2f(at) + vec2f(chance(), chance()) - 0.5 * vec2f(hide.size)) / hide.focal * hide.sharp; let foc = hide.eye + hide.right * q2.x + hide.down * q2.y - hide.back * hide.sharp;
  let a = 6.2831853 * chance(); let q = hide.lens * sqrt(chance()); let o = hide.eye + hide.right * (q * cos(a)) - hide.down * (q * sin(a)); sum[at.y * hide.size.x + at.x] += vec4f(path(o, normalize(foc - o)), 1.0);
}
@compute @workgroup_size(1) fn hide_levels() { let e = film_exposure(hide.size, hide.key); if (e > 0.0) { levels.x = e; } }
@compute @workgroup_size(8, 8) fn hide_show(@builtin(global_invocation_id) id: vec3u) { if (all(id.xy < hide.size)) { textureStore(shown, id.xy, vec4f(filmed(cleaned(vec2i(id.xy), hide.size) * levels.x), 1.0)); } }
