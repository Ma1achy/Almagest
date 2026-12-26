// Skins of what lives in the alien seas: `skin` of makers/alien-seas/core/planet-ocean/src/alien/life.rs and `built` of reef.rs (cloud/alien-seas-2 289eefed4), line by line, in three of its eight bands. A row, by src/makers/alien-seas/seas.ts: 0 kind,
// 1 marks (6 more: built in layers), 2 a, 5 b, 8 let through, 11 own light (built: turf), then by twos in one number 14 size and much, 15 grain and deep, 16 shine and width, 17 clear and dust, 18 cups and
// under, 19 scar and soft. Its patterns are read where the thing stands, not where the body was at rest.
fn sea_hash(x: i32, y: i32, z: i32, s: u32) -> u32 {
  let b = bitcast<u32>(y) * 0x85EBCA77u;
  let c = bitcast<u32>(z) * 0xC2B2AE3Du;
  var h = (bitcast<u32>(x) * 0x9E3779B1u) ^ ((b << 13u) | (b >> 19u)) ^ ((c << 7u) | (c >> 25u)) ^ (s * 0x27D4EB2Fu);
  h = (h ^ (h >> 15u)) * 0x2C1B3C6Du;
  h = (h ^ (h >> 12u)) * 0x297A2D39u;
  return h ^ (h >> 15u);
}
// Gradient noise in space, about -1 to 1.
fn sea_grad(p: vec3f, s: u32) -> f32 {
  let c = floor(p);
  let i = vec3i(c);
  let f = p - c;
  let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var r = 0.0;
  for (var q = 0; q < 8; q++) {
    let o = vec3i(q & 1, (q >> 1u) & 1, q >> 2u);
    let n = sea_hash(i.x + o.x, i.y + o.y, i.z + o.z, s) >> 28u;
    let e = f - vec3f(o);
    var d = -e.y - e.z;
    switch n {
      case 0u, 12u: { d = e.x + e.y; }
      case 1u, 13u: { d = -e.x + e.y; }
      case 2u: { d = e.x - e.y; }
      case 3u: { d = -e.x - e.y; }
      case 4u: { d = e.x + e.z; }
      case 5u: { d = -e.x + e.z; }
      case 6u: { d = e.x - e.z; }
      case 7u: { d = -e.x - e.z; }
      case 8u, 14u: { d = e.y + e.z; }
      case 9u: { d = -e.y + e.z; }
      case 10u, 15u: { d = e.y - e.z; }
      default: {}
    }
    let k = mix(vec3f(1.0) - w, w, vec3f(o));
    r += k.x * k.y * k.z * d;
  }
  return r * 0.97;
}
// Distance to the nearest point of cells in the plane.
fn sea_cells(p: vec2f, s: u32) -> f32 {
  let i = vec2i(floor(p));
  var a = 9.0;
  for (var m = -1; m <= 1; m++) { for (var n = -1; n <= 1; n++) {
    let h = sea_hash(i.x + n, i.y + m, 1, s);
    let d = vec2f(vec2i(i.x + n, i.y + m)) + vec2f(f32(h & 0xffffu), f32(h >> 16u)) / 65536.0 - p;
    a = min(a, dot(d, d));
  } }
  return sqrt(a);
}
// Lumps on a lattice, one a cell: distance over the cell's size.
fn sea_lumps(p0: vec3f, l: f32, s: u32, small: f32, big: f32) -> f32 {
  let q = vec3f(dot(p0, vec3f(0.768, -0.424, 0.480)), dot(p0, vec3f(0.640, 0.509, -0.575)), dot(p0, vec3f(0.0, 0.749, 0.662))) / l;
  let b = vec3i(floor(q - 0.5));
  var m = 9.0;
  for (var k = 0; k < 8; k++) {
    let c = b + vec3i(k & 1, (k >> 1u) & 1, k >> 2u);
    let h = sea_hash(c.x, c.y, c.z, s);
    let j = vec3f(c) + 0.25 + 0.5 * vec3f(f32(h & 255u), f32((h >> 8u) & 255u), f32((h >> 16u) & 255u)) / 255.0;
    m = min(m, length(q - j) - (small + (big - small) * (f32(h >> 24u) / 255.0)));
  }
  return m;
}
// Two numbers in one, twelve bits each.
fn sea_two(v: f32, most: vec2f) -> vec2f { let k = vec2f(floor(v / 4096.0), v - 4096.0 * floor(v / 4096.0)) / 4095.0; return most * k * k; }
fn sea_at(l: vec3f, z: f32, s: u32, fp: f32) -> f32 {
  let f = old_smooth(0.7, 0.25, fp / z);
  if (f <= 0.0) { return 0.0; }
  return f * sea_grad(l / z, s);
}
// lucky: its tone and its number; own: how much of the skin's light; thin: 1 a film; d: the way one looks.
fn sea_matter(o: u32, lucky: vec2f, own: f32, thin: f32, uv: vec2f, l: vec3f, n0: vec3f, d: vec3f, fp: f32) -> Matter {
  let kind = u32(old_f(o + 1u));
  let built = kind >= 6u;
  let marks = kind % 6u;
  let k0 = sea_two(old_f(o + 14u), vec2f(2.0, 1.0));
  let k1 = sea_two(old_f(o + 15u), vec2f(0.5, 1.0));
  let k2 = sea_two(old_f(o + 16u), vec2f(0.5, 1.0));
  let k3 = sea_two(old_f(o + 17u), vec2f(1.0, 1.0));
  let k4 = sea_two(old_f(o + 18u), vec2f(0.1, 1.0));
  let k5 = sea_two(old_f(o + 19u), vec2f(1.0, 1.0));
  let size = max(k0.x, 1e-3);
  let much = k0.y;
  let grain = max(k1.x, 1e-4);
  let tone = 0.4 + 1.2 * lucky.x;
  let s = u32(lucky.y * 63.0 + 0.5) ^ 0x51u;
  let ka = old_v(o + 2u);
  let kb = old_v(o + 5u);
  let wob = sea_at(l, size * 1.7, s ^ 1u, fp) + 0.5 * sea_at(l, size * 0.6, s ^ 2u, fp);
  var v = 0.5 + 0.9 * wob;
  switch marks {
    case 1u: { v = 0.5 + 0.5 * sin(uv.x / size * 6.2831853 + 1.6 * wob); }
    case 2u: { v = old_smooth(0.42, 0.30, sea_cells(vec2f(l.x + 0.31 * l.z, l.y + 0.77 * l.z) / size, s) + 0.15 * wob); }
    case 3u: { v = 0.5 + 0.5 * cos(uv.y / size * 6.2831853 + 0.5 * wob); }
    case 4u: { v = old_smooth(0.10, 0.02, abs(sea_at(l, size, s ^ 3u, fp))); }
    case 5u: { v = max(old_smooth(0.20, 0.17, uv.x), old_smooth(0.33, 0.40, uv.x)); }
    default: {}
  }
  var sharp = old_smooth(1.0 - much - 0.22, 1.0 - much + 0.22, v);
  if (marks == 5u) { sharp = v; } else if (marks == 2u || marks == 4u) { sharp = old_sat(v) * old_sat(much * 2.0); }
  if (k4.y > 0.0) { let b = old_smooth(0.62, 0.22, uv.y + 0.10 * wob) * k4.y; sharp = max(sharp * (1.0 - b), b); }
  let grit = 1.0 + 0.30 * sea_at(l, grain * 3.1, s ^ 4u, fp) + 0.28 * sea_at(l, grain, s ^ 5u, fp);
  var a = mix(ka, kb, sharp) * (tone * max(grit, 0.3));
  if (built) {
    let life = uv.y + 0.30 * sea_at(l, 0.11, s ^ 41u, fp) + 0.16 * sea_at(l, 0.03, s ^ 42u, fp);
    let alive = old_smooth(0.42, 0.50, life);
    let lip = old_smooth(0.40, 0.49, life) * old_smooth(0.66, 0.54, life);
    let wave = sin(uv.x * 70.0 + 1.4 * sea_at(l, 0.2, s ^ 43u, fp));
    let bone = kb * (0.86 + 0.16 * wave * old_smooth(0.02, 0.004, fp) + 0.25 * sea_at(l, 0.02, s ^ 44u, fp));
    let film = old_sat(0.55 + 1.3 * sea_at(l, 0.24, s ^ 45u, fp) + 0.8 * sea_at(l, 0.06, s ^ 46u, fp) + 0.35 * n0.z);
    var dead = mix(bone, old_v(o + 11u), 0.85 * film);
    let q = abs(n0);
    let on = select(select(l.xy, l.xz, q.y > q.z), l.yz, q.x > max(q.y, q.z));
    dead *= 1.0 - 0.9 * (old_smooth(0.26, 0.17, sea_cells(on / 0.034, s ^ 47u)) * old_smooth(0.02, 0.12, sea_at(l, 0.3, s ^ 48u, fp)) * old_smooth(0.012, 0.003, fp));
    a = mix(dead, mix(a, a + 0.42 * 0.55, 0.75 * lip), alive);
  }
  if (k5.x > 0.0) {
    let g = sea_grad(vec3f(l.x * 0.35 + 0.2 * l.z, l.y, l.z + 0.5 * l.x) / 0.42, s ^ 31u);
    let near = old_smooth(0.018 + 0.5 * fp, 0.004, abs(g)) * old_smooth(0.10, 0.28, sea_grad(l / 1.7, s ^ 32u));
    let c = sea_cells(vec2f(l.x / 0.9 + 0.3 * l.z, l.y / 0.9 + 0.9 * l.z), s ^ 33u);
    let ring = old_smooth(0.035, 0.012, abs(c - 0.09)) * 0.7 + old_smooth(0.075, 0.05, c) * 0.35;
    a = mix(a, kb, min((near + ring) * k5.x * old_smooth(0.05, 0.004, fp), 0.9));
  }
  if (k3.y > 0.0) { a = mix(a, vec3f(0.246, 0.2275, 0.1845), old_sat(n0.z * 1.5 - 0.5 + 0.5 * sea_at(l, 0.05, s ^ 6u, fp)) * k3.y); }
  var n = n0;
  var by = array<vec2f, 3>(vec2f(grain, k1.y), vec2f(grain * 2.3, k1.y * 0.45), vec2f(grain * 9.0, k1.y * 0.28));
  for (var i = 0; i < 3; i++) {
    let z = by[i].x;
    let f = old_smooth(0.6, 0.15, fp / z);
    if (f <= 0.0 || by[i].y <= 0.0) { continue; }
    let q = l / z;
    let c = sea_grad(q, s ^ 7u);
    let g = (vec3f(sea_grad(q + vec3f(0.25, 0.0, 0.0), s ^ 7u), sea_grad(q + vec3f(0.0, 0.25, 0.0), s ^ 7u), sea_grad(q + vec3f(0.0, 0.0, 0.25), s ^ 7u)) - c) * 4.0;
    n = normalize(n - (g - n * dot(g, n)) * (f * by[i].y));
  }
  if (k4.x > 5e-4) {
    let u = k4.x;
    let f = old_smooth(0.42, 0.12, fp / u);
    if (f > 0.0) {
      let e = 0.12 * u;
      let c = clamp(sea_lumps(l, u, s ^ 9u, 0.30, 0.52), -0.22, 0.22);
      let g = (clamp(vec3f(sea_lumps(l + vec3f(e, 0.0, 0.0), u, s ^ 9u, 0.30, 0.52), sea_lumps(l + vec3f(0.0, e, 0.0), u, s ^ 9u, 0.30, 0.52), sea_lumps(l + vec3f(0.0, 0.0, e), u, s ^ 9u, 0.30, 0.52)), vec3f(-0.22), vec3f(0.22)) - c) * 8.3;
      n = normalize(n + (g - n * dot(g, n)) * (0.34 * f));
      a *= mix(1.0, 1.06 - 1.5 * max(c + 0.05, 0.0), f);
    }
  }
  var through = old_v(o + 8u) * (thin * min(tone, 1.1));
  // A jelly: what a line of sight through its skin does not meet goes on; here that light is let through instead.
  if (k3.x > 0.0) {
    let see = exp(-min(k3.x * (1.0 + 0.6 * a.g) / max(abs(dot(n, d)), 0.07), 3.0));
    through = mix(through, vec3f(0.95), see);
    a *= 1.0 - see;
  }
  let m = OldMat(4u, 0u, 0u, a, through, k2.y, k2.x, 0.0, 0.0, 0.0, 0.0, 0.0, vec3f(0.0));
  let out = old_matter(m, Dressed(a, through, n, k2.y), select(old_v(o + 11u) * own, vec3f(0.0), built));
  tissue.front = max(k2.x, 0.004);
  tissue.plain = n0;
  // Light creeps on inside, long waves farthest.
  tissue.soft = k5.y * vec3f(0.80, 0.65, 0.46);
  return out;
}
