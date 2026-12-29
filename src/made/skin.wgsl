// What a point of a made thing is like: skin.rs of cloud/space-builders, space-stations and instruments, and of cloud/spacecraft (`craft`), line by line, in single precision.
// Seams, bolts, quilting, cells, stains: everything finer than the pixel fades to its mean. The proof beside the makers' own: tests/unit/made/skin.test.ts.
// Given by the kind: MADE_STUFF, the first word of its stuffs in the row, MADE_BAND of their colours and MADE_DYE of the further ones; made_f(word).

const MADE_TAN = 0u; const MADE_TAN_CLOTH = 1u; const MADE_SILVER = 2u; const MADE_TAN_COOLER = 3u; const MADE_STRAW = 4u; const MADE_BARE = 5u; const MADE_RED = 6u; const MADE_WARM = 7u;
const MADE_SNOW = 8u; const MADE_REGO = 9u; const MADE_SALT = 10u; const MADE_TAN_WELD = 11u; const MADE_VEIN = 12u; const MADE_COAL = 13u; const MADE_BURNT = 14u; const MADE_CHAR = 15u; const MADE_FROST = 16u; const MADE_DUST = 17u;

struct Big { cell: u32, part: f32 }     // a large number as a whole one, its last 32 bits, and the rest
struct Own {                            // of the piece: its seed, and what the patterns make of it in double precision (skin.ts, ownOf)
  seed: vec2u, grime: array<Big, 4>, foil: array<Big, 4>, soot: array<Big, 5>, vein: array<Big, 8>,
}
struct MadeSkin { rho: vec3f, f0: vec3f, metal: f32, rough: f32, n: vec3f, glow: vec2f /* klm/m2/sr and the heat of its colour */, temp: f32, thru: f32, dust: f32 }

fn made_step(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
fn made_mul(a: vec2u, b: vec2u) -> vec2u {
  let a0 = a.x & 0xffffu; let a1 = a.x >> 16u; let b0 = b.x & 0xffffu; let b1 = b.x >> 16u;
  let p00 = a0 * b0; let p01 = a0 * b1; let p10 = a1 * b0; let p11 = a1 * b1;
  let mid = (p00 >> 16u) + (p01 & 0xffffu) + (p10 & 0xffffu);
  let low = (p00 & 0xffffu) | (mid << 16u);
  let high = p11 + (p01 >> 16u) + (p10 >> 16u) + (mid >> 16u);
  return vec2u(low, high + (a.x * b.y) + (a.y * b.x));
}
fn made_add(a: vec2u, b: vec2u) -> vec2u { let low = a.x + b.x; return vec2u(low, a.y + b.y + select(0u, 1u, low < a.x)); }
fn made_right(a: vec2u, n: u32) -> vec2u { return vec2u((a.x >> n) | (a.y << (32u - n)), a.y >> n); }
fn made_hash(a: vec2u) -> vec2u {
  var z = made_add(a, vec2u(0x7f4a7c15u, 0x9e3779b9u));
  z = made_mul(z ^ made_right(z, 30u), vec2u(0x1ce4e5b9u, 0xbf58476du));
  z = made_mul(z ^ made_right(z, 27u), vec2u(0x133111ebu, 0x94d049bbu));
  return z ^ made_right(z, 31u);
}
fn made_hash2(a: vec2u, b: vec2u) -> vec2u { return made_hash(made_hash(a) ^ made_mul(b, vec2u(0x6659fd93u, 0xd6e8feb8u))); }
fn made_unit(h: vec2u) -> f32 { return min((f32(h.y) + f32(h.x) * 2.3283064e-10) * 2.3283064e-10, 0.99999994); }
fn made_h2(i: f32, j: f32, s: vec2u) -> f32 { return made_unit(made_hash2(vec2u(bitcast<u32>(i32(j)), bitcast<u32>(i32(i))), s)); }
fn made_other(s: vec2u, k: u32) -> vec2u { return vec2u(s.x ^ k, s.y); }

fn made_grad(i: u32, j: u32, k: u32, s: u32) -> u32 {
  var h = (i * 0x8da6b343u) ^ (j * 0xd8163841u) ^ (k * 0xcb1ab31fu) ^ (s * 0x9e3779b1u);
  h ^= h >> 15u; h = (h * 0x85ebca6bu); h ^= h >> 13u; h = (h * 0xc2b2ae35u); return h ^ (h >> 16u);
}
fn made_corner(c: vec3u, d: vec3f, s: u32) -> f32 {
  let h = made_grad(c.x, c.y, c.z, s);
  let u = select(d.y, d.x, (h & 8u) == 0u);
  var w = select(select(d.z, d.x, (h & 2u) == 0u), d.y, (h & 4u) == 0u);
  if ((h & 12u) == 0u) { w = d.z; }
  return select(-u, u, (h & 1u) == 0u) + select(-w, w, (h & 16u) == 0u);
}
// Gradient noise in the cell c at t from its corner.
fn made_noise_in(c: vec3u, t: vec3f, s: u32) -> f32 {
  let q = t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
  let a = mix(made_corner(c, t, s), made_corner(vec3u(c.x + 1u, c.y, c.z), t - vec3f(1.0, 0.0, 0.0), s), q.x);
  let b = mix(made_corner(vec3u(c.x, c.y + 1u, c.z), t - vec3f(0.0, 1.0, 0.0), s), made_corner(vec3u(c.x + 1u, c.y + 1u, c.z), t - vec3f(1.0, 1.0, 0.0), s), q.x);
  let e = mix(made_corner(vec3u(c.x, c.y, c.z + 1u), t - vec3f(0.0, 0.0, 1.0), s), made_corner(vec3u(c.x + 1u, c.y, c.z + 1u), t - vec3f(1.0, 0.0, 1.0), s), q.x);
  let f = mix(made_corner(vec3u(c.x, c.y + 1u, c.z + 1u), t - vec3f(0.0, 1.0, 1.0), s), made_corner(vec3u(c.x + 1u, c.y + 1u, c.z + 1u), t - vec3f(1.0, 1.0, 1.0), s), q.x);
  return mix(mix(a, b, q.y), mix(e, f, q.y), q.z);
}
fn made_whole(x: f32) -> u32 { return bitcast<u32>(i32(floor(x))); }
fn made_noise(p: vec3f, s: u32) -> f32 { return made_noise_in(vec3u(made_whole(p.x), made_whole(p.y), made_whole(p.z)), p - floor(p), s); }
fn made_noise_big(x: f32, y: f32, z: Big, s: u32) -> f32 { return made_noise_in(vec3u(made_whole(x), made_whole(y), z.cell), vec3f(x - floor(x), y - floor(y), max(z.part, 0.0)), s); }
fn made_fbm_big(x: f32, y: f32, z: ptr<function, array<Big, 5>>, more: f32, oct: u32, gain: f32, foot: f32, s: u32) -> f32 {
  var a = 1.0; var f = 1.0; var r = 0.0;
  for (var o = 0u; o < oct; o++) {
    let k = 1.0 - made_step(0.25, 0.6, foot * f);
    if (k <= 0.0) { break; }
    r += a * k * made_noise_big(x * f + f32(o) * 17.13, y * f + f32(o) * 17.13, made_big_add((*z)[o], more * f), s + o);
    a *= gain; f *= 2.03;
  }
  return r;
}
fn made_fbm(p: vec3f, oct: u32, gain: f32, foot: f32, s: u32) -> f32 {
  var a = 1.0; var f = 1.0; var r = 0.0;
  for (var o = 0u; o < oct; o++) {
    let k = 1.0 - made_step(0.25, 0.6, foot * f);
    if (k <= 0.0) { break; }
    r += a * k * made_noise(p * f + f32(o) * 17.13, s + o);
    a *= gain; f *= 2.03;
  }
  return r;
}
struct Cells { a: f32, b: f32, id: u32 }
fn made_cells_in(cell: vec3u, t: vec3f, s: u32) -> Cells {
  var o = Cells(9.0, 9.0, 0u);
  for (var i = 0u; i < 3u; i++) { for (var j = 0u; j < 3u; j++) { for (var k = 0u; k < 3u; k++) {
    let h = made_grad(cell.x + i - 1u, cell.y + j - 1u, cell.z + k - 1u, s);
    let q = vec3f(f32(i), f32(j), f32(k)) - 1.0 + vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 1023.0;
    let d = length(q - t);
    if (d < o.a) { o.b = o.a; o.a = d; o.id = h; } else if (d < o.b) { o.b = d; }
  } } }
  return o;
}
// With a large third number: its three layers fall on one another when it is lost, and none is near past 2^63.
fn made_cells_big(x: f32, y: f32, z: Big, s: u32) -> Cells {
  if (z.part < -1.5) { return Cells(9.0, 9.0, 0u); }
  let cell = vec3u(made_whole(x), made_whole(y), z.cell); let t = vec3f(x - floor(x), y - floor(y), z.part);
  if (z.part >= 0.0) { return made_cells_in(cell, t, s); }
  var o = Cells(9.0, 9.0, 0u);
  for (var i = 0u; i < 3u; i++) { for (var j = 0u; j < 3u; j++) { for (var k = 0u; k < 3u; k++) {
    let h = made_grad(cell.x + i - 1u, cell.y + j - 1u, cell.z + k - 1u, s);
    let d = length(vec2f(f32(i), f32(j)) - 1.0 + vec2f(f32(h & 1023u), f32((h >> 10u) & 1023u)) / 1023.0 - t.xy);
    if (d < o.a) { o.b = o.a; o.a = d; o.id = h; } else if (d < o.b) { o.b = d; }
  } } }
  return o;
}
fn made_cells(p: vec3f, s: u32) -> Cells { return made_cells_in(vec3u(made_whole(p.x), made_whole(p.y), made_whole(p.z)), p - floor(p), s); }
// A seed may be any number of 64 bits, and in the makers' sums what is added to such a one is lost: part -1. Past 2^63 it is no cell any more: part -2.
fn made_big_add(z: Big, x: f32) -> Big { if (z.part < 0.0) { return z; } let t = z.part + x; let w = floor(t); return Big(z.cell + bitcast<u32>(i32(w)), t - w); }

// A line of half width w at every whole number; held at its mean when finer than the footprint.
fn made_line(x: f32, w: f32, foot: f32) -> f32 {
  let d = abs(x - round(x)); let e = max(foot, 1e-6);
  return mix(1.0 - made_step(w - e * 0.5, w + e * 0.5, d), 2.0 * w, made_step(0.3, 0.9, foot));
}
fn made_dye(row: u32, k: u32) -> vec3f { let o = row + MADE_DYE + 4u * k; return vec3f(made_f(o), made_f(o + 1u), made_f(o + 2u)); }
fn made_bolt(along: f32, off: f32, z: f32, gap: f32) -> f32 {
  let t = along / (z / 9.0); let m = min(z, 3.0);
  let d = length(vec2f((t - round(t)) * z / 9.0, off - gap));
  return 1.0 - made_step(0.006 * m, 0.009 * m, d);
}
fn made_odd(x: f32) -> bool { return (made_whole(x) & 1u) == 1u; }

struct Grime { u: f32, w: f32, foot: f32 }
fn made_grime(g: Grime, own: ptr<function, Own>, a: f32, b: f32) -> f32 {
  var gain = 1.0; var f = 1.0; var r = 0.0; let foot = g.foot * max(a, b);
  for (var o = 0u; o < 4u; o++) {
    let k = 1.0 - made_step(0.25, 0.6, foot * f);
    if (k <= 0.0) { break; }
    r += gain * k * made_noise_big(g.u * a * f + f32(o) * 17.13, g.w * b * f + f32(o) * 17.13, (*own).grime[o], 91u + o);
    gain *= 0.55; f *= 2.03;
  }
  return r;
}
fn made_near(foot: f32, x: f32) -> f32 { return 1.0 - made_step(0.2, 0.8, foot / x); }
fn made_two(p: vec3f, k: f32, s: f32, oct: u32, gain: f32, foot: f32, seed: u32, far: f32) -> vec2f { return k * vec2f(made_fbm(p * s, oct, gain, foot * s, seed), made_fbm(p * s + far, oct, gain, foot * s, seed)); }

// row: the item's row; which: its stuff there. p: place on the shape, m; uv: m along the sheet; tu, tv: where u and v run; ng: the face's own side; foot: size of the pixel there, m.
fn made_skin(row: u32, which: u32, own_in: Own, p: vec3f, uv: vec2f, tu: vec3f, tv: vec3f, ng: vec3f, n: vec3f, foot: f32) -> MadeSkin {
  var own = own_in;
  let at = row + MADE_STUFF + 24u * which;
  let kind = pool[at]; let pat = kind & 63u; let craft = (kind & 64u) != 0u; let was_metal = (kind & 128u) != 0u;
  let f00 = made_f(at + 1u); let z = made_f(at + 3u); let temp = made_f(at + 4u); let glow = made_f(at + 5u); let kelvin = made_f(at + 6u); let worn = made_f(at + 7u); let green = made_f(at + 8u);
  let back = row + MADE_BAND + 4u * which;
  var rho = vec3f(made_f(back), made_f(back + 1u), made_f(back + 2u));
  var s = MadeSkin(rho, vec3f(f00), select(0.0, 1.0, was_metal), made_f(at + 2u), n, vec2f(0.0), temp, 0.0, 0.0);
  let u = uv.x; let w = uv.y; let f = foot / z; var tilt = vec2f(0.0); let g = Grime(u, w, foot); let seed = own.seed;
  switch pat {
    case 0u: { rho *= 1.0 + 0.10 * worn * made_grime(g, &own, 0.8, 0.8); s.rough *= 1.0 + 0.3 * made_grime(g, &own, 3.0, 3.0); }
    case 3u, 20u, 11u: {
      let a = u / z; let b = w / (z * 1.7); let line = floor(b); let a2 = a + select(0.0, 0.37, made_odd(line)); let id = made_h2(floor(a2), line, made_other(seed, 5u)); let fade = 1.0 - made_step(0.6, 2.0, f);
      let panel = pat == 3u; let k = select(0.15, 1.0, panel);
      rho *= 1.0 + (id - 0.5) * 0.22 * k * fade * (0.4 + worn); s.rough *= 1.0 + (made_h2(floor(a2), line, made_other(seed, 9u)) - 0.5) * 0.5 * k * fade;
      let seam = max(made_line(a2, 0.0045, f), made_line(b, 0.0028, f)) * k; let ea = abs(a2 - round(a2)) * z; let eb = abs(b - round(b)) * z * 1.7; let gap = 0.035 * min(z, 3.0);
      var bolt = 0.0; let close = made_near(foot, 0.03 * z);
      if (close > 0.0 && panel) { bolt = max(made_bolt(w, ea, z, gap), made_bolt(u, eb, z, gap)) * close; }
      rho *= 1.0 - 0.72 * seam - 0.25 * bolt; let z4 = min(z, 4.0); let z6 = min(z, 6.0);
      let run = made_grime(g, &own, 1.6 / z4, 0.22 / z4); let blot = made_grime(g, &own, 0.5 / z6, 0.5 / z6); let dirt = clamp(0.5 + 0.9 * run + 0.6 * blot, 0.0, 1.4) * worn;
      rho = rho * mix(vec3f(1.0), made_dye(row, MADE_TAN), clamp(dirt * 0.55, 0.0, 1.0)) * (1.0 - 0.18 * dirt);
      tilt = 0.012 * k * vec2f(made_fbm(vec3f(u / z * 1.3, w / z * 1.3, id * 9.0), 3u, 0.5, f, 7u), made_fbm(vec3f(u / z * 1.3 + 40.0, w / z * 1.3, id * 9.0), 3u, 0.5, f, 7u));
      if (!panel) { tilt = 0.18 * vec2f(made_fbm(vec3f(u * 3.0, w * 3.0, 2.0), 4u, 0.6, foot * 3.0, 17u), made_fbm(vec3f(u * 3.0 + 33.0, w * 3.0, 2.0), 4u, 0.6, foot * 3.0, 17u)); rho *= 1.0 + 0.25 * made_grime(g, &own, 0.7, 0.7); }
    }
    case 1u: {
      let a = u / z; let b = w / z; let id = made_h2(floor(a), floor(b), seed); let x = a - floor(a) - 0.5; let y = b - floor(b) - 0.5; let puff = 0.22 * made_near(foot, z * 0.6);
      tilt = puff * 2.0 * vec2f(8.0 * x * x * x, 8.0 * y * y * y); let q = vec3f(u * 5.0, w * 5.0, id * 30.0); let wr = 0.30 * made_near(foot, 0.15);
      tilt += wr * vec2f(made_fbm(q, 4u, 0.6, foot * 5.0, 3u), made_fbm(q + vec3f(50.0, 7.0, 0.0), 4u, 0.6, foot * 5.0, 3u));
      let seam = max(made_line(a, 0.008, f), made_line(b, 0.008, f)); rho *= (1.0 - 0.45 * seam) * (1.0 + 0.10 * (id - 0.5));
      let d = clamp(0.45 + made_grime(g, &own, 0.35, 0.35) + 0.5 * made_grime(g, &own, 1.7, 0.3), 0.0, 1.3) * worn; rho = rho * mix(vec3f(1.0), made_dye(row, MADE_TAN_CLOTH), d * 0.8);
    }
    case 2u: {
      let a = u / z; let b = w / z; let k = 1.0 - made_step(0.25, 0.9, f); let x = abs(a - round(a)); let y = abs(b - round(b)); let gap = max(made_line(a, 0.022, f), made_line(b, 0.022, f)); let corner = select(0.0, k, x + y < 0.14);
      let bus = made_line(a * 3.0 + 0.5, 0.02, f * 3.0) * 0.6; let id = made_h2(floor(a + 0.5), floor(b + 0.5), seed); let big = max(made_line(u / (z * 14.0), 0.012, f / 14.0), made_line(w / (z * 26.0), 0.008, f / 26.0));
      let tone = 1.0 + 0.5 * (id - 0.5) * k; rho = mix(mix(rho * tone, made_dye(row, MADE_SILVER), clamp(max(gap, corner) * 0.55 + bus * 0.35, 0.0, 1.0)), vec3f(0.10), big);
      let string = made_h2(round(u / (z * 14.0)), round(w / (z * 26.0)), made_other(seed, 77u)); tilt = vec2f(0.012 * (id - 0.5) * k + 0.02 * (string - 0.5), 0.012 * (made_h2(floor(b + 0.5), floor(a + 0.5), seed) - 0.5) * k);
    }
    case 4u: {
      let a = u / z; let tube = made_line(a, 0.12, f); let b = w / (z * 14.0); let gap = made_line(b, 0.004, f / 14.0); let id = made_h2(floor(b), floor(u / (z * 9.0)), seed); rho *= (1.0 - 0.8 * gap) * (1.0 + 0.06 * (id - 0.5)) * (1.0 - 0.05 * tube);
      let x = a - round(a); tilt.x = select(0.0, x * 3.0 * made_near(foot, z * 0.2), abs(x) < 0.12); let run = made_grime(g, &own, 0.6, 0.12);
      let d = clamp(select(0.25 + 0.35 * run, 0.3 + run, craft), 0.0, 1.0) * worn; rho = rho * mix(vec3f(1.0), made_dye(row, MADE_TAN_COOLER), d);
    }
    case 24u: {
      // Its third number is the seed itself, which may be as large as 2^64: whole cells and the rest apart.
      var sag = 0.0; var qx = u / z; let qy = w / z;
      if (craft) { sag = 0.45 * made_noise(vec3f(u * 1.7, w * 1.1, 3.0), 71u) * made_near(foot, 0.5); qx += 0.8 * made_noise(vec3f(u * 6.0, w * 6.0, 2.0), 72u); }
      let push = 0.4 * made_noise_big(qx * 2.0, qy * 2.0, own.foil[1], 5u); let cx = qx * 1.7 + push; let cy = qy * 1.7 + push; let c = made_cells_big(cx, cy, made_big_add(own.foil[0], push), 11u); let k = made_near(foot, z * 0.3); let id = vec2u(c.id, 0u);
      tilt = vec2f(0.55 * (made_unit(made_hash2(id, vec2u(1u, 0u))) - 0.5) * k + 0.25 * k * made_noise_big(qx * 6.0, qy * 6.0, own.foil[2], 2u), 0.55 * (made_unit(made_hash2(id, vec2u(2u, 0u))) - 0.5) * k + 0.25 * k * made_noise_big(qx * 6.0, qy * 6.0, own.foil[2], 4u));
      if (craft) { tilt += vec2f(sag, 0.7 * sag); rho *= 1.0 - 0.35 * max(made_line(u / 0.62, 0.012, foot / 0.62), made_line(w / 0.85, 0.008, foot / 0.85)); }
      s.rough += 0.10 * made_step(0.0, 0.2, 0.12 - (c.b - c.a)) * k + (1.0 - k) * 0.3;
    }
    case 12u: { tilt = 0.10 * vec2f(made_fbm(vec3f(u / z, w / z, 0.0), 4u, 0.6, f, 5u), made_fbm(vec3f(u / z, w / z, 9.0), 4u, 0.6, f, 5u)); rho *= 1.0 - 0.3 * made_line(w / z, 0.02, f); s.thru = 0.25; }
    case 16u: { tilt = 0.004 * vec2f(made_fbm(vec3f(u / z, w / z, 0.0), 3u, 0.6, f, 5u), made_fbm(vec3f(u / z, w / z, 9.0), 3u, 0.6, f, 5u)); rho *= 1.0 - 0.7 * max(made_line(u / z, 0.004, f), made_line(w / z, 0.004, f)); }
    case 5u: {
      let r = vec3f(p.x + 71.3, p.y + 71.3, p.z + 71.3);
      tilt = 0.30 * vec2f(0.42 * made_fbm(p * 0.9, 5u, 0.70, foot * 0.9, 21u) + 0.75 * made_fbm(p * 14.0, 6u, 0.86, foot * 14.0, 22u), 0.42 * made_fbm(r * 0.9, 5u, 0.70, foot * 0.9, 21u) + 0.75 * made_fbm(r * 14.0, 6u, 0.86, foot * 14.0, 22u));
      rho *= 1.0 + 0.16 * made_fbm(p * 0.05, 6u, 0.6, foot * 0.05, 8u) + 0.10 * made_fbm(p * 7.0, 4u, 0.7, foot * 7.0, 9u); s.dust = 1.0;
    }
    case 6u: {
      let wob = 0.25 * made_fbm(vec3f(u / z * 0.4, w / z * 0.15, 3.0), 3u, 0.5, f, 6u); let a = w / z + wob; let x = a - floor(a) - 0.5; let k = 1.0 - made_step(0.15, 0.6, f); tilt.y = 1.1 * x * k; let id = made_h2(floor(a), 1.0, seed);
      rho *= (1.0 + 0.22 * (id - 0.5) * k) * (1.0 - 0.35 * k * made_step(0.40, 0.5, abs(x))); let m = 6.0 / max(z, 0.3);
      tilt += 0.18 * vec2f(made_fbm(vec3f(u * m, w * m, 1.0), 4u, 0.6, foot * m, 12u), made_fbm(vec3f(u * m + 9.0, w * m, 1.0), 4u, 0.6, foot * m, 12u)); rho *= 1.0 + 0.25 * made_grime(g, &own, 0.25 / max(z, 0.3), 0.25 / max(z, 0.3));
    }
    case 7u, 18u: {
      let q = p / z; let k = select(vec3f(1.0, 1.0, 1.6), vec3f(6.0, 6.0, 1.0), pat == 18u); tilt = 0.5 * vec2f(made_fbm(q * k, 8u, 0.72, f, 31u), made_fbm(q * k + 50.0, 8u, 0.72, f, 31u));
      let l = made_fbm(vec3f(q.x * 0.3, q.y * 0.3, q.z * 2.2) + 0.4 * made_noise(q, 3u), 5u, 0.6, f * 2.0, 14u); rho *= clamp(1.0 + 0.35 * l, 0.4, 1.8);
    }
    case 8u: {
      tilt = 0.55 * vec2f(made_fbm(p * 2.2, 5u, 0.85, foot * 2.2, 41u), made_fbm(p * 2.2 + 50.0, 5u, 0.85, foot * 2.2, 41u)); let patch_ = made_fbm(p * 0.02, 6u, 0.6, foot * 0.02, 44u); let dry = made_step(-0.1, 0.7, patch_ + 0.3 * made_noise(p * 0.004, 4u));
      rho = mix(rho, made_dye(row, MADE_STRAW), 0.65 * dry) * clamp(1.0 + 0.5 * made_fbm(p * 3.0, 4u, 0.8, foot * 3.0, 47u), 0.3, 2.0); s.thru = 0.15;
    }
    case 9u: { tilt = 0.06 * vec2f(made_fbm(vec3f(p.x / z, p.y / z * 1.4, p.z / z), 5u, 0.65, f, 51u), made_fbm(vec3f(p.x / z + 50.0, p.y / z * 1.4, p.z / z), 5u, 0.65, f, 51u)); s.rough = 0.03 + 0.10 * made_step(0.2, 3.0, f); }
    case 10u: {
      let q = p * 1.3; let k = 0.25 + 0.75 * made_step(-0.6, 0.5, made_fbm(q, 4u, 0.45, foot * 1.3, 61u) + 0.55 * ng.z); let sort = made_fbm(q * 0.4, 3u, 0.5, foot * 0.5, 66u); let growth = mix(rho, made_dye(row, MADE_RED), made_step(0.1, 0.35, sort));
      let c = select(vec4f(0.22, 0.55, 0.05, 0.16), vec4f(0.3, 0.6, 0.06, 0.28), craft);
      rho = mix(made_dye(row, MADE_BARE), growth, k) * clamp(1.0 + c.x * made_fbm(q * 5.0, 4u, c.y, foot * 6.5, 63u), 0.4, 1.6); tilt = (c.z + c.w * k) * vec2f(made_fbm(q * 4.0, 5u, 0.75, foot * 5.2, 64u), made_fbm(q * 4.0 + 9.0, 5u, 0.75, foot * 5.2, 64u)); s.rough = mix(0.4, 0.95, k);
    }
    case 17u: {
      if (!craft) { let one = made_unit(made_hash2(seed, vec2u(5u, 0u))); rho = mix(rho, made_dye(row, MADE_WARM), 0.75 * one * one) * (0.70 + 0.7 * made_unit(made_hash2(seed, vec2u(6u, 0u)))); }
      rho *= clamp(1.0 + 0.35 * made_noise(p * 0.6, 71u) + 0.3 * made_noise(p * 5.0, 72u), 0.4, 1.9); tilt = 0.5 * vec2f(made_fbm(p * 7.0, 3u, 0.8, foot * 7.0, 73u), made_fbm(p * 7.0 + 9.0, 3u, 0.8, foot * 7.0, 73u)); s.thru = 0.38;
    }
    case 19u: { let a = u / z; let b = w / (z * 1.3); let id = made_h2(floor(a), floor(b), seed); let k = 1.0 - made_step(0.3, 1.0, f); tilt = vec2f((a - floor(a) - 0.5) * 0.9 * k, 0.12 * k); rho *= (1.0 + 0.5 * (id - 0.5) * k) * (1.0 - 0.5 * made_line(b, 0.06, f)) * (1.0 + 0.3 * made_grime(g, &own, 0.4, 0.4)); }
    case 21u: { rho *= 1.0 + 0.3 * made_grime(g, &own, 0.7, 0.7); tilt = 0.2 * vec2f(made_fbm(p * 4.0, 4u, 0.8, foot * 4.0, 81u), made_fbm(p * 4.0 + 9.0, 4u, 0.8, foot * 4.0, 81u)); }
    case 22u: {
      let a = (u + w * 0.55) / z; let b = (u - w * 0.55) / z; let k = 1.0 - made_step(0.2, 0.8, f); let over = !made_odd(floor(a) + floor(b)); let x = a - floor(a) - 0.5; let y = b - floor(b) - 0.5;
      tilt = select(vec2f(0.0, 0.9 * y * k), vec2f(0.9 * x * k, 0.0), over); rho *= (1.0 - 0.5 * k * made_step(0.38, 0.5, max(abs(x), abs(y)))) * (1.0 + 0.3 * made_grime(g, &own, 0.3 / z, 0.1 / z));
    }
    case 23u: {
      let r = w / z + 0.15 * made_noise(vec3f(u / z * 0.12, w / z * 0.12, 1.0), 85u); let k = 1.0 - made_step(0.1, 0.6, f); let x = r - floor(r); tilt.y = select(0.45, 0.25, craft) * k * (x - 0.5);
      if (!craft) { tilt += 0.16 * vec2f(made_fbm(vec3f(u / z * 0.9, w / z * 0.9, 4.0), 5u, 0.6, f, 87u), made_fbm(vec3f(u / z * 0.9 + 9.0, w / z * 0.9, 4.0), 5u, 0.6, f, 87u)); }
      let fine = made_noise(vec3f(r * 7.0, u / z * 0.3, 2.0), 88u) * made_near(foot, z * 0.1); rho *= (1.0 + 0.10 * (made_h2(floor(r), 3.0, seed) - 0.5) * k + 0.12 * made_grime(g, &own, 0.4, 0.4) + 0.2 * fine) * (1.0 - 0.3 * k * made_step(0.85, 1.0, x)); s.thru = 0.12;
    }
    case 13u: {
      let a = u / 2.4; let b = w / z; let i = floor(a); let j = floor(b); let x = a - i; let y = b - j; let k = 1.0 - made_step(0.35, 1.2, foot / 2.4); let flat_ = made_h2(floor(i / 4.0), j, made_other(seed, 3u)); let one = made_h2(i, j, seed);
      let inw = select(0.0, 1.0, x > 0.12 && x < 0.88 && y > 0.25 && y < 0.85); let street = made_h2(floor(u / 90.0), floor(w / 70.0), made_other(seed, 8u)); let on = select(0.03, 1.0, flat_ < 0.25 + 0.5 * street && one < 0.85);
      let shade = 0.35 + 0.9 * y * (0.6 + 0.4 * one); let mean = 0.42 * 0.46 * (0.25 + 0.5 * street) * 0.9; let lit = mix(mean, inw * on * shade * (0.4 + 1.2 * flat_), k);
      s.glow = vec2f(glow / 3.14159265 * lit, mix(2700.0, 4600.0, made_h2(floor(i / 4.0), j, made_other(seed, 21u)))); rho *= mix(0.75, 1.0 - 0.85 * inw, k) * (1.0 + 0.3 * made_grime(g, &own, 0.05, 0.05)); s.rough = mix(0.35, select(0.6, 0.04, inw > 0.0), k);
      if (inw < 0.5) { tilt.x = 0.1 * k * made_noise(vec3f(u, w, 0.0), 4u); }
    }
    case 25u: { let e = max(made_line(u / z, 0.010, f), made_line(w / z, 0.010, f)); rho *= (1.0 - 0.5 * e) * (1.0 - 0.10 * clamp(0.5 + made_grime(g, &own, 0.2, 0.05), 0.0, 1.0)); s.thru = 0.55; }
    case 26u: { if (!craft) { tilt = 0.5 * vec2f(made_fbm(p * 30.0, 2u, 0.7, 0.0, 95u), made_fbm(p * 30.0 + 9.0, 2u, 0.7, 0.0, 95u)); } }
    case 27u: {
      let a = u / z; let b = w / z; let k = 1.0 - made_step(0.2, 0.8, f); let ring = sin(a * 9.0 + 2.5 * made_noise_big(a * 1.2, b * 0.13, own.foil[3], 96u)); let id = made_h2(floor(a), 0.0, seed);
      rho *= (1.0 + 0.30 * (id - 0.5) * (1.0 - made_step(0.5, 1.5, f))) * (1.0 + 0.16 * ring * k) * (1.0 - 0.55 * made_line(a, 0.02, f)) * (1.0 + 0.3 * made_grime(g, &own, 0.7, 3.0) * worn); tilt.x = 0.10 * ring * k;
    }
    case 28u: {
      let q = p / z; let r = q * vec3f(1.0, 1.0, 1.6); let g2 = 0.5 * vec2f(made_fbm(r, 8u, 0.72, f, 31u), made_fbm(r + 50.0, 8u, 0.72, f, 31u));
      let lie = abs(n.z) + 0.10 * made_fbm(p / 38.0, 7u, 0.62, foot / 38.0, 61u) + 0.05 * made_fbm(p / 1.7, 5u, 0.6, foot / 1.7, 62u) - 0.10 * made_fbm(r, 4u, 0.6, f, 31u); let k = made_step(0.895, 0.935, lie); tilt = g2 * (1.0 - 0.88 * k);
      rho *= clamp(1.0 + 0.35 * made_fbm(vec3f(q.x * 0.3, q.y * 0.3, q.z * 2.2), 5u, 0.6, f * 2.0, 14u), 0.4, 1.8); rho = mix(rho, made_dye(row, MADE_SNOW) * (1.0 + 0.05 * made_fbm(p * 3.0, 4u, 0.6, foot * 3.0, 63u)), k);
    }
    case 32u: {
      let a = u / z; let b = w / z; let line = floor(b); let k = made_near(foot, z * 0.8); var gap = 0.0; var id = 0.0; var e2 = vec2f(0.0);
      if ((kind & 512u) != 0u) {
        let r3 = 0.8660254; let q = vec2f(u / z, w / z / r3); var best = 9.0; var next = 9.0; var cell = vec2f(0.0); let j0 = round(q.y);
        for (var dj = -1; dj <= 1; dj++) { let j = j0 + f32(dj); let off = select(0.0, 0.5, made_odd(j)); let i0 = round(q.x - off); for (var di = -1; di <= 1; di++) { let i = i0 + f32(di); let x = q.x - off - i; let y = (q.y - j) * r3; let d = x * x + y * y; if (d < best) { next = best; best = d; cell = vec2f(i, j); e2 = vec2f(x, y); } else if (d < next) { next = d; } } }
        gap = mix(1.0 - made_step(0.006, 0.02 + f, (next - best) * 0.5), 0.035, made_step(0.3, 0.9, f)); id = made_h2(cell.x, cell.y, seed);
      } else { let a2 = a + 0.5 * line; gap = max(made_line(a2, 0.0075, f), made_line(b, 0.0075, f)); id = made_h2(floor(a2), line, seed); e2 = vec2f(a2 - floor(a2) - 0.5, b - line - 0.5); }
      let fresh = select(0.0, 1.0, id > 0.94); let black = green < 0.1; var pale = (id - 0.5) * 0.12 - 0.12 * fresh; if (black) { pale = (id - 0.45) * 0.7 + 0.35 * worn * max(0.5 + made_grime(g, &own, 0.7, 0.25), 0.0) - 0.45 * fresh; }
      rho *= 1.0 + pale * mix(0.25, 1.0, k); if (black) { rho = mix(rho, made_dye(row, MADE_SALT), made_step(0.12, 0.75, made_grime(g, &own, 4.0, 0.35)) * worn * 0.38); }
      rho *= 1.0 - 0.75 * gap; s.rough = clamp(s.rough + 0.25 * (id - 0.5) * k + 0.2 * gap, 0.05, 1.0); tilt = k * vec2f(0.030 * (made_h2(id * 1e6, 1.0, vec2u(5u, 0u)) - 0.5) + 0.05 * e2.x, 0.030 * (made_h2(id * 1e6, 2.0, vec2u(5u, 0u)) - 0.5) + 0.05 * e2.y);
    }
    case 33u: {
      let b = w / z; let line = floor(b); let sheets = made_h2(line, 3.0, seed); let a = u / (z * 3.4) + sheets; let ring = made_line(b, 0.006, f); let seam = made_line(a, 0.0022, f / 3.4); let id = made_h2(floor(a), line, made_other(seed, 21u)); let k = 1.0 - made_step(0.5, 2.0, f);
      let db = abs(b - round(b)); let da = abs(a - round(a)); let heat = max(exp(-(db / 0.03) * (db / 0.03)), exp(-(da / 0.010) * (da / 0.010))) * made_near(foot, z * 0.1); let can = made_near(foot, z * 0.8); let depth = select(0.009, 0.040, was_metal);
      tilt = depth * can * vec2f(made_fbm(vec3f(u / z * 1.5, w / z * 1.8, id * 3.0 + line), 3u, 0.5, f * 1.5, 7u), made_fbm(vec3f(u / z * 1.5 + 40.0, w / z * 1.8, id * 3.0 + line), 3u, 0.5, f * 1.5, 7u));
      if (was_metal) { rho *= 1.0 - 0.22 * heat; rho *= 1.0 + 0.08 * (id - 0.5) * k; s.rough = clamp(s.rough * (0.75 + 0.6 * id * k + 0.7 * heat), 0.08, 1.0); tilt.y += 0.06 * ring * can; }
      else { rho *= 1.0 - 0.10 * ring - 0.07 * seam; tilt.y += 0.05 * select(-1.0, 1.0, b > round(b)) * exp(-(db / 0.012) * (db / 0.012)) * made_near(foot, z * 0.05); }
      let dirt = clamp(0.35 + 0.9 * made_grime(g, &own, 1.4, 0.10), 0.0, 1.3) * worn; rho = rho * mix(vec3f(1.0), made_dye(row, MADE_TAN_WELD), dirt * 0.30); s.rough *= 1.0 + 0.25 * made_grime(g, &own, 2.0, 2.0);
    }
    case 34u: {
      let a = u / z; let x = a - round(a); let k = made_near(foot, z * 0.9); let side = made_step(0.16, 0.22, abs(x)) * (1.0 - made_step(0.26, 0.32, abs(x))); tilt.x = 1.1 * side * select(-1.0, 1.0, x >= 0.0) * k; rho *= 1.0 - 0.30 * side * k - 0.12 * (1.0 - k); s.rough = mix(0.75, s.rough, k);
      rho *= 1.0 - 0.25 * made_line(w / (z * 5.0), 0.02, f / 5.0); let d = length(vec2f(x * z, (w / 0.07 - round(w / 0.07)) * 0.07)); rho *= 1.0 - 0.35 * (1.0 - made_step(0.005, 0.008, d)) * made_near(foot, 0.03); rho *= 1.0 - 0.16 * worn * clamp(0.5 + made_grime(g, &own, 1.0, 0.2), 0.0, 1.0);
    }
    case 35u: { let a = u / z; let x = a - round(a); let k = made_near(foot, z); tilt.x = 2.6 * x * k; rho *= 1.0 - 0.45 * made_step(0.38, 0.5, abs(x)) * k - 0.12 * (1.0 - k); s.rough = mix(0.5, s.rough, k); rho *= 1.0 + 0.25 * made_grime(g, &own, 0.8, 1.6); }
    case 36u: {
      let c = cos(0.72); let d = sin(0.72); let a = (u * c + w * d) / z; let b = (u * c - w * d) / z; let k = made_near(foot, z * 0.7); let over = made_h2(floor(a), floor(b), seed) > 0.5; let along = select(-0.72, 0.72, over); let t = select(b, a, over);
      let e = (t - floor(t) - 0.5) * 0.10 * k; tilt = vec2f(e * cos(along), e * sin(along)); rho *= 1.0 + 0.45 * (made_h2(floor(t), 5.0, seed) - 0.4) * k; s.rough *= 0.8 + 0.5 * made_h2(floor(t), 6.0, seed);
    }
    case 37u: {
      let bend = 0.35 * made_noise(vec3f(u / z * 0.25, w / z * 0.18, 4.0), 41u); let b = w / z * 0.8 + bend; let j = floor(b); var best = vec4f(9.0, 0.0, 0.0, 0.0);
      for (var dj = 0; dj < 2; dj++) { let line = j - f32(dj); let a = u / z + select(0.0, 0.5, made_odd(line)) + 0.18 * made_h2(line, 2.0, seed); let i = floor(a); let x = a - i - 0.5; let y = b - line; let id = made_h2(i, line, seed); let edge = 1.66 - 2.0 * x * x - 0.12 * id; if (y < edge) { best = vec4f(y / edge, x, id, edge - y); break; } }
      let k = made_near(foot, z * 0.7); let y = best.x; let id = best.z; tilt = vec2f(0.5 * best.y * k, 0.22 * (y - 0.4) * k); let rim = 1.0 - made_step(0.0, 0.07 + f, best.w); let grow = sin(y * 9.0 + 2.0 * made_noise(vec3f(u / z * 2.0, w / z * 2.0, 7.0), 43u)) * made_near(foot, z * 0.08);
      rho *= (1.0 + 0.40 * (id - 0.5) * k + 0.10 * grow) * (1.0 - 0.45 * rim * k) * (1.0 + 0.3 * made_grime(g, &own, 0.4 / z, 0.4 / z)); s.rough = clamp(s.rough * (0.8 + 0.5 * id + 0.6 * rim), 0.05, 1.0);
      if (green > 0.4) { let film = 0.5 + 0.5 * cos(dot(n, tu) * 6.0 + id * 4.0); s.f0 = vec3f(0.10 + 0.10 * film, 0.10 + 0.06 * (1.0 - film), 0.09 + 0.10 * (1.0 - film)); }
    }
    case 38u: {
      let q = uv / z; let wob = 0.5 * vec2f(made_noise_big(q.x * 1.3, q.y * 1.3, own.vein[5], 61u), made_noise_big(q.x * 1.3 + 9.0, q.y * 1.3 + 9.0, made_big_add(own.vein[5], 9.0), 61u)); let a = made_cells_big(q.x + wob.x, q.y + wob.y, own.vein[6], 62u); let c = made_cells_big(q.x * 3.1 + wob.x * 2.0, q.y * 3.1 + wob.y * 2.0, own.vein[7], 63u);
      var veins = array<Big, 5>(own.vein[0], own.vein[1], own.vein[2], own.vein[3], own.vein[4]); let big = 1.0 - made_step(0.02, 0.13 + f, a.b - a.a); let small = (1.0 - made_step(0.02, 0.12 + f * 3.1, c.b - c.a)) * made_near(foot, z * 0.2);
      rho = mix(rho, made_dye(row, MADE_VEIN), 0.75 * max(big, 0.55 * small)); tilt = 0.16 * vec2f(made_fbm_big(q.x * 3.0, q.y * 3.0, &veins, 0.0, 5u, 0.65, f * 3.0, 64u), made_fbm_big(q.x * 3.0 + 30.0, q.y * 3.0 + 30.0, &veins, 30.0, 5u, 0.65, f * 3.0, 64u)); rho *= 1.0 + 0.4 * made_grime(g, &own, 0.7 / z, 0.7 / z); s.thru = 0.15;
    }
    case 39u: {
      // Stretched film: the sheet's net has its corners at (0, 0), (-z / 2, z), (z / 2, z). What is finer than the pixel goes over into dullness, so that the glint keeps its breadth.
      let other = p.x * 0.011 + p.y * 0.017; var lost = 0.0;
      for (var i = 0u; i < 3u; i++) {
        let at0 = i == 0u; let cx = select(select(0.5, -0.5, i == 1u), 0.0, at0); let n = 62.0; let dx = u - cx * z; let dy = w - select(z, 0.0, at0); let d = max(sqrt(dx * dx + dy * dy), 0.002 * z);
        let a = select(select(atan2(dy, -dx), atan2(dy, dx), i == 1u), atan2(dx, dy), at0); let e = select(0.16, 0.20, at0) * exp(-d / (select(0.12, 0.17, at0) * z)); let fine = foot * n / d;
        let r = e * made_fbm(vec3f(a * n, d / z * 2.0, other + 7.0 * f32(i)), 4u, 0.72, fine, 301u); lost += e * e * 0.10 * made_step(0.08, 1.2, fine); tilt += r * vec2f(-dy, dx) / d;
      }
      let patches = made_step(-0.25, 0.45, made_fbm(p * 0.035, 3u, 0.55, foot * 0.035, 311u)); let b = w / z * 24.0 + 0.8 * made_noise(vec3f(u / z * 5.0, w / z * 3.0, other), 313u); let off = (b - round(b)) / 0.15;
      let e = 0.13 * (0.25 + 0.75 * patches) * (0.16 + 0.84 * mix(exp(-off * off), 0.27, made_step(0.2, 0.7, foot * 24.0 / z)));
      tilt += vec2f(e * made_fbm(vec3f(u * 1.5, w * 0.30, other * 3.0), 4u, 0.70, foot * 1.5, 315u), 0.45 * e * made_fbm(vec3f(u * 0.5, w * 1.1, other * 3.0 + 9.0), 3u, 0.65, foot * 1.1, 317u)); lost += e * e * 0.12 * made_step(0.08, 1.2, foot * 1.5);
      tilt += 0.035 * vec2f(made_noise(vec3f(u / z * 4.0, w / z * 4.0, other), 319u), made_noise(vec3f(u / z * 4.0, w / z * 4.0, other + 5.0), 319u)); let a = s.rough * s.rough; s.rough = sqrt(sqrt(a * a + 2.0 * lost));
      rho *= 1.0 - 0.18 * made_line(u / z * 9.0, 0.004, foot * 9.0 / z); s.f0 = rho; rho = 0.06 * rho * sqrt(rho) / max(vec3f(1.0) - rho, vec3f(0.08)); s.thru = 0.12;
    }
    case 15u: { s.glow = vec2f(glow / 3.14159265, kelvin); }
    default: {}
  }
  if (glow > 0.0 && pat != 15u && pat != 13u) { s.glow = vec2f(glow / 3.14159265, kelvin); }
  if (craft) {
    let soot = made_f(at + 9u); let frost = made_f(at + 12u); let char_ = made_f(at + 15u); let age = made_f(at + 19u); let blue = made_f(at + 20u); let hot = made_f(at + 21u);
    // What is hot shines by its own heat: the engine's law, at the maker's warmth.
    if (temp > 650.0 && hot > 0.0) { let q = length(vec2f(p.x, p.y + 0.35 * hot)) / hot; s.temp = temp * max(1.0 - 0.17 * q * q + 0.03 * made_fbm(p * 3.0, 5u, 0.6, foot * 3.0, 201u), 0.4); }
    let s0 = made_f(at + 10u); let s1 = made_f(at + 11u);
    if (soot > 0.0 && p.z < s1) {
      let h = clamp((p.z - s0) / (s1 - s0), 0.0, 1.0); var soots = own.soot; let run = 1.25 * made_fbm_big(p.x * 2.6, p.y * 2.6, &soots, p.z * 0.030, 5u, 0.66, foot * 2.6, 131u); let blot = made_fbm(p * 0.35, 4u, 0.6, foot * 0.35, 133u);
      let c = clamp(soot * (1.25 * pow(1.0 - h, 0.8) + 0.7 * run * (1.0 - h * 0.7) + 0.08 * blot - 0.10), 0.0, 0.93); if (was_metal) { s.metal = select(0.0, 1.0, c < 0.55); } rho = mix(rho, made_dye(row, MADE_COAL), c); s.rough = mix(s.rough, 0.88, c);
    }
    if (char_ > 0.0) {
      let wind = vec3f(made_f(at + 16u), made_f(at + 17u), made_f(at + 18u)); var side = 1.0; if (length(wind) >= 0.1) { side = made_step(-0.25, 0.45, dot(vec3f(p.xy / max(length(p.xy), 1e-30), 0.0), wind)); }
      let run = made_fbm(vec3f(p.x * 1.6, p.y * 1.6, p.z * 0.28), 5u, 0.65, foot * 1.6, 141u); let c = clamp(char_ * (0.35 + 0.75 * side + 0.75 * run), 0.0, 0.95); rho = mix(mix(rho, made_dye(row, MADE_BURNT), made_step(0.05, 0.4, c)), made_dye(row, MADE_CHAR), made_step(0.35, 0.85, c)); if (c >= 0.3) { s.metal = 0.0; } s.rough = mix(s.rough, 0.85, c);
    }
    let z0 = made_f(at + 13u); let z1 = made_f(at + 14u);
    if (frost > 0.0 && p.z > z0 && p.z < z1) {
      let edge = min(min(p.z - z0, z1 - p.z) / 0.5, 1.0); let run = made_fbm(vec3f(p.x * 1.3, p.y * 1.3, p.z * 0.22), 6u, 0.62, foot * 1.3, 151u); let fine = made_fbm(p * 5.0, 5u, 0.75, foot * 5.0, 153u); let c = made_step(0.1, 0.6, clamp(frost * (1.5 * edge - 0.35 + 1.1 * run + 0.35 * fine), 0.0, 1.0));
      rho = mix(rho, made_dye(row, MADE_FROST) * (0.92 + 0.12 * fine), c); if (c > 0.4) { s.metal = 0.0; s.f0 = vec3f(0.02); } s.rough = mix(s.rough, 0.85, c); tilt += 0.5 * c * vec2f(made_fbm(p * 7.0, 5u, 0.75, foot * 7.0, 155u), made_fbm(p * 7.0 + 21.0, 5u, 0.75, foot * 7.0, 155u));
    }
    if (blue > 0.0) { let h = 0.5 + 0.5 * sin(p.z * 5.0 + 1.5 * made_fbm(p * 1.5, 3u, 0.6, foot * 1.5, 161u)); rho = rho * mix(vec3f(1.0), mix(vec3f(0.95, 0.72, 0.45), vec3f(0.50, 0.58, 0.85), h), blue * 0.55); }
    if (age > 0.0) {
      let c = made_cells(p * 7.0, 171u); let pit = (1.0 - made_step(0.05, 0.10, c.a)) * select(0.0, made_near(foot, 0.05), (c.id & 7u) == 0u); let dull = clamp(age * (0.7 + 0.6 * made_fbm(p * 0.6, 5u, 0.6, foot * 0.6, 173u)), 0.0, 1.0);
      rho = mix(rho, made_dye(row, MADE_DUST), dull * 0.62) * (1.0 - 0.7 * pit); if (dull > 0.75) { s.metal = 0.0; } s.rough = mix(s.rough, 0.9, dull);
    }
  }
  let l = length(tilt); if (l > 1.2) { tilt *= 1.2 / l; }
  s.n = normalize(s.n - tu * tilt.x - tv * tilt.y); s.rho = clamp(rho, vec3f(0.0), vec3f(0.97)); if (was_metal) { s.f0 = s.rho; } s.rough = clamp(s.rough, 0.02, 1.0);
  return s;
}
