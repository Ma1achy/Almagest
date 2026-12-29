// #import ./noise.wgsl
// #import ./layer.wgsl
// Light through the dust of a disc in which planets form: `march` of photoreal/tools/objects/planet-discs-3/light.py with `read`, `jet_at`, `own_disc`, and `_march` of
// planet-discs-2/sand.py for cold sand in millimetres, line by line. The star is at the origin, the disc's pole is z, lengths are au. The grid comes from birth/core.
// Changed: places along a ray are told from its point nearest the star, for 32 bits; lumps finer than the wedge are left out, as in the kept pictures.
struct Planet { at: vec4f, light: vec4f }   // place, softening; light over 4 pi, radius of its own disc
struct March {
  near: vec4f, right: vec4f, up: vec4f, fwd: vec4f,   // point of the middle ray nearest the star, its distance from the eye; axes; and: tangent of a texel, width, height
  grid: vec4f, cells: vec4f, many: vec4f,             // r0, dl, outer radius, rout; kept radii, first kept row, kept rows, all rows; step in ln r of the table, its cells
  small: array<vec4f, 3>, medium: array<vec4f, 3>,    // k_abs, k_sca, g for each band
  star: vec4f, wind: vec4f, jet: vec4f,               // light; hollow cone; size of a cell, how near it narrows, how much, 1 where there is one
  jet_cells: vec4f, lines: array<vec4f, 3>,           // cells; which band sees which line
  warm: vec4f, kv: vec4f, heat: vec4f,                // h nu / k over 5772 K, 1 where dust glows; extinction in V of both grains, disc radius; three temperatures
  sand: vec4f, sand_b: vec4f, tilt: vec4f, spin: vec4f, // surface density, opacity, glow, outer radius; scale height, r_s, root of the star's light, beam in texels; break, tilt, node, warp; r_map, turn, inner edge, rows of its map
  unit: vec4f, turn: vec4u,                           // light of 1 in the layer; passes done, first row, planets, sand instead of light
  planets: array<Planet, 4>,
  painted: array<vec4f, 4>,                           // of the second pass: jet (light, half width; how it opens, knots, reach), wind (light, slope; core, reach)
  fine: vec4f, wedge: vec4f, wedge_b: vec4f,          // stirring, height, flare, octaves of lumps finer than the grid (second pass); wedge about a near eye: first radius, step in ln r, half opening in latitude, middle azimuth; half width, cells
}
@group(0) @binding(0) var<uniform> m: March;
@group(0) @binding(1) var grid: texture_3d<f32>;      // azimuth, latitude, radius: small, medium, columns, times 65536
@group(0) @binding(2) var many_a: texture_3d<f32>;    // ln J of three bands, flux over J outward
@group(0) @binding(3) var many_b: texture_3d<f32>;    // along theta, round
@group(0) @binding(4) var jet_v: texture_3d<f32>;
@group(0) @binding(5) var around: sampler;            // goes round in x, held in y and z
@group(0) @binding(8) var sand_map: texture_2d<f32>;
@group(0) @binding(10) var wedge: texture_3d<f32>;    // as grid, finer, about a near eye; its azimuth does not go round

const PI = 3.14159265;
fn u_of(lat: f32) -> f32 {
  // Inverse of the latitude map: Cardano for k u + (1-k) u^3 = y, on the side of positive y where nothing cancels.
  let y = abs(lat) / (0.5 * PI); let p = 0.42 / 0.58; let q = y / 0.58; let d = sqrt(q * q / 4.0 + p * p * p / 27.0);
  let a = pow(q / 2.0 + d, 1.0 / 3.0); let u = a - p / (3.0 * a);
  return sign(lat) * u;
}
fn read_grid(r: f32, lat: f32, phi: f32) -> vec4f {
  let a = log(r / m.grid.x) / m.grid.y - 0.5; let b = (u_of(lat) + 1.0) * 0.5 * m.cells.w - 0.5 - m.cells.y;
  // Outside the kept part there is no dust: the columns are not asked for there.
  if (a > m.cells.x - 1.0 || b < 0.0 || b > m.cells.z - 1.0) { return vec4f(0.0); }
  return textureSampleLevel(grid, around, vec3f(phi / (2.0 * PI), (b + 0.5) / m.cells.z, (max(a, 0.0) + 0.5) / m.cells.x), 0.0) / 65536.0;
}
// read_wedge of disc.py: the share of the wedge in w0, 0 outside, a soft edge between.
struct Wedge { v: vec4f, share: f32 }
fn read_wedge(r: f32, lat: f32, phi: f32) -> Wedge {
  let n = m.wedge_b.yzw; if (n.x < 3.0) { return Wedge(vec4f(0.0), 0.0); }
  var d = phi - m.wedge.w; d -= 2.0 * PI * floor(d / (2.0 * PI) + 0.5); let p = vec3f(log(r / m.wedge.x) / m.wedge.y - 0.5, (lat / m.wedge.z + 1.0) * 0.5 * n.y - 0.5, (d / m.wedge_b.x + 1.0) * 0.5 * n.z - 0.5); let q = n - 1.0 - p;
  if (any(p < vec3f(0.0)) || any(q <= vec3f(0.0))) { return Wedge(vec4f(0.0), 0.0); }
  let s = min(min(min(p.x, q.x) / 24.0, min(p.y, q.y) / 12.0), min(min(p.z, q.z) / 24.0, 1.0)); return Wedge(textureSampleLevel(wedge, around, (p.zyx + 0.5) / n.zyx, 0.0) / 65536.0, s);
}
struct Many { ln_j: vec3f, flux: vec3f }
fn read_many(r: f32, lat: f32, phi: f32) -> Many {
  let a = clamp(log(r / m.grid.x) / m.many.x - 0.5, 0.0, m.many.y - 1.001); let b = clamp((u_of(lat) + 1.0) * 0.5 * m.many.z - 0.5, 0.0, m.many.z - 1.001);
  let at = vec3f(phi / (2.0 * PI), (b + 0.5) / m.many.z, (a + 0.5) / m.many.y); let p = textureSampleLevel(many_a, around, at, 0.0); let q = textureSampleLevel(many_b, around, at, 0.0);
  return Many(p.xyz, vec3f(p.w, q.xy));
}
fn hg(mu: vec3f, g: vec3f) -> vec3f { let d = 1.0 + g * g - 2.0 * g * mu; return 0.0795774715 * (1.0 - g * g) / (d * sqrt(d)); }
// Glow of a black body over that of 5772 K.
fn em1(x: vec3f) -> vec3f { return select(exp(x) - 1.0, x * (1.0 + 0.5 * x), x < vec3f(1e-3)); }
fn glow(t: f32) -> vec3f { let x = min(m.warm.xyz * 5772.0 / t, vec3f(80.0)); return em1(min(m.warm.xyz, vec3f(80.0))) / em1(x) * select(vec3f(1.0), vec3f(0.0), x >= vec3f(80.0)); }

struct Jet { light: vec3f, step: f32 }
fn jet_at(p: vec3f) -> Jet {
  let dx = m.jet.x; let n = m.jet_cells.xyz; let e = exp(-abs(p.z) / m.jet.y); let s = 1.0 - (1.0 - m.jet.z) * e;
  let a = p.z / dx + n.x / 2.0 - 0.5; let b = p.x / (dx * s) + n.y / 2.0 - 0.5; let c = p.y / (dx * s) + n.z / 2.0 - 0.5;
  if (a < 0.0 || a >= n.x - 1.0) { return Jet(vec3f(0.0), 1e9); }
  if (b < 0.0 || c < 0.0 || b >= n.y - 1.0 || c >= n.z - 1.0) { return Jet(vec3f(0.0), max(length(p.xy) - 0.5 * n.y * dx * s, dx * s)); }
  var f = 1.0 / (s * s);
  if (abs(p.z) < 3.0) { f *= abs(p.z) / 3.0; }
  let v = textureSampleLevel(jet_v, around, (vec3f(a, b, c) + 0.5) / n, 0.0).rgb * m.jet_cells.w;
  return Jet(f * v, max(0.7 * dx * s, 0.4 * (length(p.xy) - 25.0)));
}
fn own_disc(p: vec3f, big: f32) -> f32 {
  let rp = length(p.xy) / big;
  if (rp > 2.4 || abs(p.z) > 0.8 * big) { return 0.0; }
  let f = atan2(p.y, p.x); let hp = big * 0.075 * pow(rp + 0.04, 1.25) + 0.0015; let arm = 0.5 + 0.5 * cos(2.0 * (f + 3.2 * log(rp + 0.08)));
  let n = gnoise_round(vec3f(rp * 9.0, f * 0.95493 * 2.0 + 4.0 * log(rp + 0.1), p.z / hp * 0.4), 12, 91);
  return 1.1e-3 / big * exp(-pow(rp / 0.72, 2.5)) / (rp + 0.10) * max(0.16 + 1.6 * arm * arm * arm * arm + 0.8 * n, 0.02) * exp(-0.5 * (p.z / hp) * (p.z / hp));
}

struct Ray { q: vec3f, d: vec3f, len: f32 }
fn ray_of(at: vec2f) -> Ray {
  let u = (at.x - 0.5 * m.up.w) * m.right.w; let v = -(at.y - 0.5 * m.fwd.w) * m.right.w; let to = m.fwd.xyz + u * m.right.xyz + v * m.up.xyz; let len = length(to);
  return Ray(m.near.xyz + m.near.w * (u * m.right.xyz + v * m.up.xyz), to / len, len);
}

@compute @workgroup_size(8, 4)
fn march(@builtin(global_invocation_id) id: vec3u) {
  let texel = vec2u(id.x, id.y + m.turn.y);
  if (f32(texel.x) >= m.up.w || f32(texel.y) >= m.fwd.w) { return; }
  cast_dice(texel, m.turn.x);
  if (m.turn.w > 0u) { sand(texel); return; }
  let ray = ray_of(vec2f(texel) + vec2f(chance(), chance())); let d = ray.d; let rmax = m.grid.z;
  let b = dot(ray.q, d); let half2 = b * b - (dot(ray.q, ray.q) - rmax * rmax); let from_eye = m.near.w * ray.len;
  if (half2 <= 0.0) { keep(texel, m.turn.x, vec3f(0.0), vec3f(1.0), 0.0); return; }
  // s runs from the point nearest the star; the eye stands at -from_eye.
  let half = sqrt(half2); var s = max(-b - half, -from_eye); let end = -b + half;
  var T = vec3f(1.0); var c = vec3f(0.0); var first = true; var grow = 1.0; var dist = 0.0; var wj = 0.0; let rd = m.kv.z; let jets = m.jet.w > 0.0; let thermal = m.warm.w > 0.0;
  for (var ns = 0; ns < 9000 && s < end; ns++) {
    var p = ray.q + s * d; var r = length(p) + 1e-6; let al = abs(p.z) / r; let t = s + from_eye;
    var ds = 0.8 * grow * select(m.grid.y, min(m.grid.y, 2.2 * m.wedge.y + 0.0015), wj > 0.5) * select(2.2, 1.0, al < 0.55 && r < rd * 3.0) * max(r, 0.7 * m.grid.x);
    if (t < 80.0) { ds = min(ds, 0.02 + 0.022 * t); }
    if (jets) { ds = min(ds, max(jet_at(p).step, 0.3 * m.jet.x * m.jet.z)); }
    for (var k = 0u; k < m.turn.z; k++) { let o = m.planets[k]; if (o.light.w > 0.0) { let a = length(p - o.at.xyz); ds = min(ds, max(max(0.022 * o.light.w, 0.4 * (a - 2.2 * o.light.w)), 0.0004 * t)); } }
    if (first) { s += ds * chance(); first = false; continue; }
    p = ray.q + (s + ds * chance()) * d; r = length(p) + 1e-6; let R = length(p.xy) + 1e-9;
    if (r < m.grid.x) { s += ds; continue; }
    let lat = asin(clamp(p.z / r, -1.0, 1.0)); var phi = atan2(p.y, p.x); if (phi < 0.0) { phi += 2.0 * PI; }
    let fine = read_wedge(r, lat, phi); wj = fine.share; let g = mix(read_grid(r, lat, phi), fine.v, wj); var a = g.x; let med = g.y; var sh = 0.0; var own = 0.0;
    for (var k = 0u; k < m.turn.z; k++) {
      let o = m.planets[k]; let big = o.light.w;
      if (big > 0.0) {
        let q = p - o.at.xyz; own += own_disc(q, big);
        let u = o.at.xy / length(o.at.xy); let along = dot(q.xy, u); let pe = abs(-q.x * u.y + q.y * u.x);   // its shadow, away from the star
        if (along > -2.2 * big && along < 25.0 * big && pe < 1.6 * big && abs(q.z) < 0.6 * big) {
          let lo = -1.6 * big; let e = (min(along, 1.6 * big) - lo) / 9.0;
          for (var i = 0; i < 9; i++) { let bb = lo + (f32(i) + 0.5) * e - along; sh += e * own_disc(vec3f(q.xy + bb * u, q.z), big); }
        }
      }
    }
    a += own; var gl = vec3f(0.0);
    if (jets) { let l = jet_at(p).light; gl = vec3f(dot(m.lines[0].xyz, l), dot(m.lines[1].xyz, l), dot(m.lines[2].xyz, l)); }
    if (m.wind.x + m.wind.y + m.wind.z > 0.0 && abs(p.z) > 4.0 && r < 2600.0) {                     // wide, slow, hollow, uneven
      let e = (R / (abs(p.z) + 22.0) - 0.62) / 0.13;
      if (abs(e) < 3.0) { gl += m.wind.xyz * exp(-0.5 * e * e + 2.0 * fbm(vec3f(phi_of(p) * 1.4, log(r) * 2.6, e * 0.8), 4, 720)) / (1.0 + pow(r / 170.0, 2.4)) * exp(-pow(r / 1150.0, 3.0)); }
    }
    let kv = (a * (m.small[2].x + m.small[2].y) + med * (m.medium[2].x + m.medium[2].y)) * ds;
    if (kv > 0.35 && grow > 1.01) { grow = 1.0; continue; }                                          // stepped into a cloud too fast: go back and walk
    s += ds;
    if (kv < select(3e-8, 1e-9, thermal) && gl.x + gl.y + gl.z == 0.0) { grow = min(grow * 1.3, 5.0); continue; }
    let j = read_many(r, lat, phi); let mu = -dot(p, d) / r; let et = -((p.x * d.x + p.y * d.y) * p.z / (R * r) - R / r * d.z); let ef = -(p.x * d.y - p.y * d.x) / R;
    let abs_s = vec3f(m.small[0].x, m.small[1].x, m.small[2].x); let sca_s = vec3f(m.small[0].y, m.small[1].y, m.small[2].y); let g_s = vec3f(m.small[0].z, m.small[1].z, m.small[2].z);
    let abs_m = vec3f(m.medium[0].x, m.medium[1].x, m.medium[2].x); let sca_m = vec3f(m.medium[0].y, m.medium[1].y, m.medium[2].y); let g_m = vec3f(m.medium[0].z, m.medium[1].z, m.medium[2].z);
    let ks = a * sca_s; let km = med * sca_m; let kt = ks + km + a * abs_s + med * abs_m; var em = gl;
    if (a + med > 0.0) {
      let l = m.star.xyz / (r * r) * exp(-min((g.z + sh) * (abs_s + sca_s) + g.w * (abs_m + sca_m), vec3f(80.0))); em += l * 12.566371 * (ks * hg(vec3f(mu), g_s) + km * hg(vec3f(mu), g_m));
      let f = length(j.flux) + 1e-30; let an = min(f, 0.95); let ca = vec3f(dot(vec3f(mu, et, ef), j.flux) / f);
      em += m.star.xyz * exp(j.ln_j) * 157.91367 * (ks * hg(ca, g_s * an) + km * hg(ca, g_m * an));
      for (var k = 0u; k < m.turn.z; k++) {
        let o = m.planets[k]; let q = p - o.at.xyz; let d2 = dot(q, q) + o.at.w * o.at.w;
        if (d2 < 900.0) {
          var e = vec3f(0.0);
          if (o.light.w > 0.0) { let rr = length(q.xy) / o.light.w + 1e-6; let z = q.z / o.light.w / rr / 0.075; e = 1.1e-3 * 0.5 * log(1.0 + min(rr, 1.0) / 0.10) * exp(-0.5 * z * z) * (abs_s + sca_s); }
          em += o.light.xyz / d2 * exp(-e) * hg(vec3f(-dot(q, d) / sqrt(d2)), vec3f(0.4)) * 12.566371 * (ks + km);
        }
      }
      if (thermal) {
        let tv = m.kv.x * (g.z + sh) + m.kv.y * g.w; let a4 = pow(m.heat.x * pow(r, -0.42), 4.0); let b4 = pow(m.heat.y * pow(r, -0.41), 4.0);
        let tk = pow(a4 * exp(-min(tv * 0.6, 60.0)) + b4 * (0.55 + 0.45 * exp(-min(tv * 0.02, 50.0))) + pow(m.heat.z, 4.0), 0.25); em += (a * abs_s + med * abs_m) * glow(tk);
      }
    }
    let dt = kt * ds; let w1 = select(dt, 1.0 - exp(-dt), dt > vec3f(1e-3)); c += T * em * select(vec3f(1.0), w1 / max(dt, vec3f(1e-30)), dt > vec3f(1e-3)) * ds; T *= 1.0 - w1;
    if (dist == 0.0 && T.y < 0.7) { dist = max(s + from_eye, 1e-6); }
    let most = max(dt.x, max(dt.y, dt.z)); grow = select(max(grow * 0.6, 1.0), min(grow * 1.3, 5.0), most < 3e-4);
    if (max(T.x, max(T.y, T.z)) < 3e-3) { T = vec3f(0.0); break; }
  }
  keep(texel, m.turn.x, c / m.unit.xyz, T, dist);
}
fn phi_of(p: vec3f) -> f32 { let f = atan2(p.y, p.x); return select(f, f + 2.0 * PI, f < 0.0); }

// ---- cold sand in the middle layer ----
fn tilted(r: f32, p: vec3f) -> vec3f {
  var a = 0.0;
  if (m.tilt.x > 0.0) { a = m.tilt.y / (1.0 + exp(min((r / m.tilt.x - 1.0) / 0.05, 80.0))); }
  a += m.tilt.w * log(max(r / m.sand_b.y, 1.0));
  if (abs(a) < 1e-4) { return p; }
  let c = cos(m.tilt.z); let s = sin(m.tilt.z); let u = p.x * c + p.y * s; let v0 = -p.x * s + p.y * c; let ca = cos(a); let sa = sin(a);
  let v = v0 * ca + p.z * sa; return vec3f(u * c - v * s, u * s + v * c, -v0 * sa + p.z * ca);
}
fn sand_at(lr: f32, phi: f32) -> f32 {
  let n = vec2f(textureDimensions(sand_map)); let a = (lr + 1.6094379) / 3.2188758 * n.y - 0.5; let f = fract(phi / (2.0 * PI)) * n.x - 0.5;
  if (a <= 0.0 || a >= n.y - 1.0) { return 1.0; }
  let i = floor(a); let j = floor(f); let w = i32(n.x); let j0 = (i32(j) + w) % w; let j1 = (i32(j) + 1 + w) % w; let y = i32(i);
  return mix(mix(textureLoad(sand_map, vec2i(j0, y), 0).x, textureLoad(sand_map, vec2i(j1, y), 0).x, f - j), mix(textureLoad(sand_map, vec2i(j0, y + 1), 0).x, textureLoad(sand_map, vec2i(j1, y + 1), 0).x, f - j), a - i);
}
fn sand(texel: vec2u) {
  let wide = m.sand_b.w * sqrt(-2.0 * log(1.0 - chance())); let way = 2.0 * PI * chance();              // the beam: rays spread as it is wide
  let ray = ray_of(vec2f(texel) + vec2f(chance(), chance()) + wide * vec2f(cos(way), sin(way))); let d = ray.d; let rout = m.sand.w; let reach = 2.2 * rout;
  let b = dot(ray.q, d); let half2 = b * b - (dot(ray.q, ray.q) - reach * reach); let from_eye = m.near.w * ray.len;
  if (half2 <= 0.0) { keep(texel, m.turn.x, vec3f(0.0), vec3f(1.0), 0.0); return; }
  let half = sqrt(half2); var s = max(-b - half, -from_eye); let end = -b + half; var T = vec3f(1.0); var c = vec3f(0.0); var dist = 0.0;
  for (var ns = 0; ns < 9000 && s < end && T.y > 1e-3; ns++) {
    let p0 = ray.q + s * d; let p = tilted(length(p0), p0); let R = length(p.xy) + 1e-6; let H = m.sand_b.x * R * pow(R / 100.0, 0.15) + 0.02; let az = abs(p.z);
    var ds = max(0.35 * select(az - 3.2 * H, H, az < 4.0 * H) / max(abs(d.z), select(0.004, 0.02, az < 4.0 * H)), 0.02); ds = min(ds, select(0.2 * R + az, 0.02 * max(R, 1.0), az < 5.0 * H)); ds *= 0.6 + 0.8 * chance();
    if (az < 5.0 * H && R > 0.3 && R < reach) {
      let e = 1.0 / (1.0 + pow(R / rout, 9.0)); let q = m.sand.x * pow(R / m.sand_b.y, -0.8) * sand_at(log(R / m.spin.x), atan2(p.y, p.x) - m.spin.y) * e / (1.0 + exp(min(-(R / m.spin.z - 1.25) / 0.09, 80.0)));
      let k = m.sand.y * q / (2.5066 * H) * exp(-0.5 * (p.z / H) * (p.z / H)) * ds; var tk = pow(pow(88.0 * m.sand_b.z * pow(R, -0.41), 4.0) + 6561.0, 0.25); let a = select(1.0 - exp(-k), k, k < 1e-3);
      for (var i = 0u; i < m.turn.z; i++) { let v = (p.xy - m.planets[i].at.xy) / 0.8; let q2 = dot(v, v); if (q2 < 9.0) { tk += 30.0 * exp(-q2); } }
      c += T * a * glow(tk) * m.sand.z; T *= 1.0 - a; if (dist == 0.0 && T.y < 0.7) { dist = max(s + from_eye, 1e-6); }
    }
    s += ds;
  }
  keep(texel, m.turn.x, c / m.unit.xyz, T, dist);
}

// ---- how much of a point's light comes through: the star, planets and a second star (`through`, `inner_tau` of light.py) ----
struct Points { count: vec4f, eye: vec4f, rim: vec4f, rim_b: vec4f, at: array<vec4f, 6> }   // how many; the eye and the record's seed; tau_in, hin, inner_rag, inner_tilt; inner_node, time
@group(0) @binding(9) var<uniform> points: Points;
// They go into the last row of the layer's picture, which no march writes: the trace has no texture to spare for so small a table.
fn inner_column(lat: f32, phi: f32) -> f32 {
  var a = 0.0; var share = 1.0;
  for (var o = 0; o < 5; o++) { let w = 2 << u32(o); a += share * gnoise_round(vec3f(0.37 * f32(o) + points.rim_b.y * 0.03 * f32(o + 1), phi / (2.0 * PI) * f32(w), lat * 1.5 * f32(w)), w, i32(points.eye.w) + 500 + o); share *= 0.62; }
  let c = (lat - points.rim.w * sin(phi - points.rim_b.x)) / max(points.rim.y * (1.0 + points.rim.z * 1.5 * a), 0.004); return points.rim.x * exp(-0.5 * c * c);
}
@compute @workgroup_size(1)
fn clear(@builtin(global_invocation_id) id: vec3u) {
  if (f32(id.x) >= points.count.x) { return; }
  let A = points.at[id.x].xyz; let D = points.eye.xyz - A; let far = length(D); var t = vec3f(0.0); let n = 1200;
  let small = vec3f(m.small[0].x + m.small[0].y, m.small[1].x + m.small[1].y, m.small[2].x + m.small[2].y); let medium = vec3f(m.medium[0].x + m.medium[0].y, m.medium[1].x + m.medium[1].y, m.medium[2].x + m.medium[2].y);
  for (var i = 0; i < n; i++) {
    let s = (f32(i) + 0.5) / f32(n); let p = A + D * s * s * s; let r = length(p); if (r < m.grid.x || r > m.grid.z) { continue; }
    let g = read_grid(r, asin(clamp(p.z / r, -1.0, 1.0)), phi_of(p)); t += 3.0 * s * s / f32(n) * far * (g.x * small + g.y * medium);
  }
  if (id.x == 0u) { let e = points.eye.xyz; t += inner_column(asin(clamp(e.z / length(e), -1.0, 1.0)), phi_of(e)) * small; }
  textureStore(out_seen, vec2u(id.x, textureDimensions(out_seen).y - 1u), vec4u(bitcast<vec3u>(exp(-min(t, vec3f(80.0)))), 0u));
}

// ---- the second pass: `glow` and `march` of planet-discs-2/light.py, with its painted jet and wind ----
fn painted(p: vec3f, r: f32) -> vec3f {
  var sum = vec3f(0.0); let az = abs(p.z); let side = select(1.0, 0.0, p.z > 0.0); let sd = i32(points.eye.w);
  let j = m.painted[0]; let k = m.painted[1];
  if (j.x + j.y + j.z > 0.0 && az >= 4.0) {
    let wb = 0.7 * sin(az / 700.0 + side) * az * 0.03; let w = j.w + k.x * az; let d2 = ((p.x - wb) * (p.x - wb) + p.y * p.y) / (w * w);
    if (d2 <= 9.0) {
      let q = (az + 0.9 * w * d2) / k.y; let kn = 0.22 + 2.3 * pow(max(gnoise(vec3f(q * 0.6, 3.7 + side * 11.0, 0.5), sd + 700) + 0.55 * gnoise(vec3f(q * 3.3, side * 5.1, d2), sd + 701), 0.0), 1.3);
      sum += j.xyz * exp(-d2) * kn / (w * w) * exp(-az / k.z) * select(1.0, 0.45, side > 0.5);
    }
  }
  let c = m.painted[2]; let e = m.painted[3];
  if (c.x + c.y + c.z > 0.0 && az >= 3.0) {
    let s = length(p.xy) / (az + e.x); let q = (s - c.w) / 0.07;
    if (abs(q) <= 4.0) { sum += c.xyz * exp(-0.5 * q * q) * exp(2.6 * fbm(vec3f(atan2(p.y, p.x) * 1.4, log(r) * 2.4, s * 6.0), 4, sd + 720)) / (1.0 + pow(r / e.y, 2.2)) / (e.y * 0.1); }
  }
  return sum;
}
// `lumps` of volume.py, octaves 5 and up: finer than the grid. Its twin is birth/core/src/second.rs.
fn lumps(lr: f32, phi: f32, zeta: f32, h: f32, t: f32, more: i32, seed: i32) -> f32 {
  let b = lr / 0.45; let ib = floor(b); var sum = 0.0; var w2 = 0.0;
  for (var q = 0; q < 2; q++) {
    let bb = ib + f32(q); let wb = 1.0 - abs(b - bb); let om = exp(-1.5 * bb * 0.45); let s = t * om / 2.6 + f32(hsh(i32(bb), 77, 3, seed) % 1000u) / 1000.0;
    for (var p = 0; p < 2; p++) {
      let x = s + 0.5 * f32(p); let n = floor(x); let age = x - n; let w = wb * (1.0 - abs(2.0 * age - 1.0)); if (w < 1e-3) { continue; }
      let f = phi - exp(-1.5 * lr) / om * (age - 0.35) * 2.6; let sd = seed + 31 * i32(bb) + 17 * (i32(n) * 2 + p) + 5; var amp = 0.1934917632; var k = 24.0 / h; var turns = max(i32(1.6 / h), 3) * 32; var a = 0.0;
      for (var o = 5; o < 5 + more; o++) { let c = f32(o); a += amp * gnoise_round(vec3f(lr * k + 3.7 * c, f / (2.0 * PI) * f32(turns) + 0.31 * c, zeta * 0.55 * f32(1u << u32(o)) + 9.1 * c), turns, sd + o); amp *= 0.72; k *= 2.0; turns *= 2; }
      sum += w * a; w2 += w * w;
    }
  }
  return sum / sqrt(max(w2, 1e-12));
}
@compute @workgroup_size(8, 4)
fn second(@builtin(global_invocation_id) id: vec3u) {
  let texel = vec2u(id.x, id.y + m.turn.y);
  if (f32(texel.x) >= m.up.w || f32(texel.y) >= m.fwd.w) { return; }
  cast_dice(texel, m.turn.x);
  let ray = ray_of(vec2f(texel) + vec2f(chance(), chance())); let d = ray.d; let rmax = m.grid.z;
  let b = dot(ray.q, d); let half2 = b * b - (dot(ray.q, ray.q) - rmax * rmax); let from_eye = m.near.w * ray.len;
  if (half2 <= 0.0) { keep(texel, m.turn.x, vec3f(0.0), vec3f(1.0), 0.0); return; }
  let half = sqrt(half2); var s = max(-b - half, -from_eye); let end = -b + half;
  var T = vec3f(1.0); var c = vec3f(0.0); var first = true; var grow = 1.0; var dist = 0.0; let rd = m.kv.z; let jets = m.painted[0].x + m.painted[0].y + m.painted[0].z > 0.0; let thermal = m.warm.w > 0.0;
  let abs_s = vec3f(m.small[0].x, m.small[1].x, m.small[2].x); let sca_s = vec3f(m.small[0].y, m.small[1].y, m.small[2].y); let g_s = vec3f(m.small[0].z, m.small[1].z, m.small[2].z);
  let abs_m = vec3f(m.medium[0].x, m.medium[1].x, m.medium[2].x); let sca_m = vec3f(m.medium[0].y, m.medium[1].y, m.medium[2].y); let g_m = vec3f(m.medium[0].z, m.medium[1].z, m.medium[2].z);
  for (var ns = 0; ns < 6000 && s < end; ns++) {
    var p = ray.q + s * d; var r = length(p) + 1e-6; let t = s + from_eye;
    var ds = select(2.2, 1.0, abs(p.z) / r < 0.55 && r < rd * 4.0) * grow * m.grid.y * max(r, 0.7 * m.grid.x);
    if (t < 60.0) { ds = min(ds, 0.02 + 0.03 * t); }
    if (jets) { let wj = m.painted[0].w + m.painted[1].x * abs(p.z); ds = min(ds, max(0.4 * wj, 0.5 * (length(p.xy) - 3.2 * wj))); }
    for (var k = 0u; k < m.turn.z; k++) { let o = m.planets[k]; if (o.light.w > 0.0) { ds = min(ds, max(0.05 * o.light.w, 0.4 * (length(p - o.at.xyz) - 2.2 * o.light.w))); } }
    if (first) { s += ds * chance(); first = false; continue; }
    p = ray.q + (s + ds * (chance() - 0.5) * 0.9) * d; r = length(p) + 1e-6; s += ds;
    if (r < m.grid.x) { continue; }
    let lat = asin(clamp(p.z / r, -1.0, 1.0)); var phi = atan2(p.y, p.x); if (phi < 0.0) { phi += 2.0 * PI; }
    let g = read_grid(r, lat, phi); var a = g.x; var med = g.y;
    for (var k = 0u; k < m.turn.z; k++) {
      let o = m.planets[k]; let big = o.light.w;
      if (big > 0.0) {
        let q = p - o.at.xyz; let rp = length(q.xy) / big;
        if (rp < 2.2 && abs(q.z) < big) { let hp = big * 0.13 * pow(rp + 0.05, 1.2) + 0.004; let f = atan2(q.y, q.x) + 2.2 * log(rp + 0.05); a += 7e-4 / big * exp(-rp * rp * 1.6) / (rp + 0.12) * (1.0 + 0.55 * cos(2.0 * f)) * exp(-0.5 * (q.z / hp) * (q.z / hp)); }
      }
    }
    if (m.fine.w > 0.0 && a + med > 0.0 && r < rd * 4.0 && t * m.right.w < 1.6 * r * m.grid.y) {   // lumps finer than the grid, near the eye
      let ze = p.z / (m.fine.y * pow(r / 100.0, m.fine.z) * r); let up = clamp((abs(ze) - 0.8) / 2.6, 0.0, 1.0); let k = exp(m.fine.x * (0.5 + 1.6 * up) * 2.6 * lumps(log(r), phi, ze, m.fine.y, points.rim_b.y, i32(m.fine.w), i32(points.eye.w))); a *= k; med *= k;
    }
    let gl = painted(p, r); let shines = gl.x + gl.y + gl.z > 0.0;
    if ((a * (abs_s.z + sca_s.z) + med * (abs_m.z + sca_m.z)) * ds < select(3e-8, 1e-9, thermal) && !shines) { if (a + med >= 1e-30) { grow = min(grow * 1.25, 2.6); } continue; }
    let j = read_many(r, lat, phi); let mu = -dot(p, d) / r; let R = length(p.xy) + 1e-9; let et = -((p.x * d.x + p.y * d.y) * p.z / (R * r) - R / r * d.z); let ef = -(p.x * d.y - p.y * d.x) / R;
    let ks = a * sca_s; let km = med * sca_m; let kt = ks + km + a * abs_s + med * abs_m; var em = gl;
    if (a + med > 0.0) {
      let l = m.star.xyz / (r * r) * exp(-min(g.z * (abs_s + sca_s) + g.w * (abs_m + sca_m), vec3f(80.0))); em += l * 12.566371 * (ks * hg(vec3f(mu), g_s) + km * hg(vec3f(mu), g_m));
      let f = length(j.flux) + 1e-30; let an = min(f, 0.95); let ca = vec3f(dot(vec3f(mu, et, ef), j.flux) / f);
      em += m.star.xyz * exp(j.ln_j) * 157.91367 * (ks * hg(ca, g_s * an) + km * hg(ca, g_m * an));
      for (var k = 0u; k < m.turn.z; k++) { let o = m.planets[k]; let q = p - o.at.xyz; let soft = o.at.w; let d2 = dot(q, q) + soft * soft; if (d2 < 1600.0 * soft * soft) { em += o.light.xyz / d2 * exp(-d2 / (196.0 * soft * soft)) * (ks + km); } }
      if (thermal) {
        let tv = m.kv.x * g.z + m.kv.y * g.w; let a4 = pow(m.heat.x * pow(r, -0.42), 4.0); let b4 = pow(m.heat.y * pow(r, -0.41), 4.0);
        let tk = pow(a4 * exp(-min(tv * 0.6, 60.0)) + b4 * (0.55 + 0.45 * exp(-min(tv * 0.02, 50.0))) + pow(m.heat.z, 4.0), 0.25); em += (a * abs_s + med * abs_m) * glow(tk);
      }
    }
    let dt = kt * ds; let w1 = select(dt, 1.0 - exp(-dt), dt > vec3f(1e-3)); c += T * em * select(vec3f(1.0), w1 / max(dt, vec3f(1e-30)), dt > vec3f(1e-3)) * ds; T *= 1.0 - w1;
    if (dist == 0.0 && T.y < 0.7) { dist = max(s + from_eye, 1e-6); }
    let most = max(dt.x, max(dt.y, dt.z)); grow = select(max(grow * 0.6, 1.0), min(grow * 1.25, 2.6), most < 3e-4);
    if (max(T.x, max(T.y, T.z)) < 3e-3) { T = vec3f(0.0); break; }
  }
  keep(texel, m.turn.x, c / m.unit.xyz, T, dist);
}
