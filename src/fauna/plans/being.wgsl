// Skins, eyes, hair, webs and quills of bodies made by src/fauna/plans: the material laws of living-draw (cloud/aliens-2, living-ground/draw/src: beast.rs, cover.rs, m.rs) as they
// were, asked at the skin's place at rest, m. What a skin is like comes with every corner. BEING_COLOURS comes from words.ts. Colours are reflectances at 610, 550 and 465 nm.

fn bh_noise3(x: i32, y: i32, z: i32) -> f32 {
  var h = (bitcast<u32>(x) * 0x8da6b343u) ^ (bitcast<u32>(y) * 0xd8163841u) ^ (bitcast<u32>(z) * 0xcb1ab31fu);
  h = (h ^ (h >> 15u)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12u)) * 0x297a2d39u;
  return f32((h ^ (h >> 15u)) & 0xffffffu) / 8388608.0 - 1.0;
}
// Value noise, -1 to 1.
fn bh_noise(p: vec3f) -> f32 {
  let c = floor(p);
  let f = p - c;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let i = vec3i(c);
  let a = mix(mix(bh_noise3(i.x, i.y, i.z), bh_noise3(i.x + 1, i.y, i.z), u.x), mix(bh_noise3(i.x, i.y + 1, i.z), bh_noise3(i.x + 1, i.y + 1, i.z), u.x), u.y);
  let b = mix(mix(bh_noise3(i.x, i.y, i.z + 1), bh_noise3(i.x + 1, i.y, i.z + 1), u.x), mix(bh_noise3(i.x, i.y + 1, i.z + 1), bh_noise3(i.x + 1, i.y + 1, i.z + 1), u.x), u.y);
  return mix(a, b, u.z);
}
// 0 at a, 1 at b, either way round.
fn bh_smooth(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
fn bh_unit(v: vec3f) -> vec3f { return v / max(length(v), 1e-20); }
fn bh_across(n: vec3f) -> vec3f { let s = select(-1.0, 1.0, n.z >= 0.0); let a = -1.0 / (s + n.z); return vec3f(1.0 + s * n.x * n.x * a, s * n.x * n.y * a, -s * n.x); }

// Cells that crowd each other, as growing plates of horn do, lengths counted k times along dir: way to the wall between the two nearest, the cell's own number, the way to its middle.
struct Crowd { wall: f32, id: f32, to: vec3f }
fn bh_crowd(p: vec3f, jit: f32, dir: vec3f, kx: f32) -> Crowd {
  let base = vec3i(floor(p));
  var pts: array<vec3f, 27>;
  var best = 9.0;
  var o = Crowd(9.0, 0.0, vec3f(0.0));
  var n = 0u;
  for (var c = -1; c < 2; c++) { for (var b = -1; b < 2; b++) { for (var a = -1; a < 2; a++) {
    let i = base + vec3i(a, b, c);
    var h = (bitcast<u32>(i.x) * 0x8da6b343u) ^ (bitcast<u32>(i.y) * 0xd8163841u) ^ (bitcast<u32>(i.z) * 0xcb1ab31fu);
    h = (h ^ (h >> 15u)) * 0x2c1b3c6du;
    h = (h ^ (h >> 12u)) * 0x297a2d39u;
    h ^= h >> 15u;
    let g = (h * 0x9E3779B1u) ^ (h >> 13u);
    let r = vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 1023.0;
    var q = vec3f(i) + 0.5 + (r - 0.5) * jit - p;
    q += dir * (dot(q, dir) * (kx - 1.0));
    let d = dot(q, q);
    pts[n] = q;
    n++;
    if (d < best) { best = d; o.to = q; o.id = f32(g & 0xffffu) / 65535.0; }
  } } }
  for (var i = 0u; i < 27u; i++) {
    let e = pts[i] - o.to;
    let l = dot(e, e);
    if (l > 1e-9) { o.wall = min(o.wall, dot(pts[i] + o.to, e) * 0.5 / sqrt(l)); }
  }
  return o;
}

// A place on a triangle: what its corners carry, and its edges now (e) and at rest (r).
struct Hide {
  q: vec3f, scaly: f32, dir: vec3f, plate: f32, col: vec3f, crease: f32, wet: f32, thin: f32, worn: f32, fold: f32, gloss: f32, silver: f32,
  uv: vec2f, tone: vec3f, open: f32, e0: vec3f, e1: vec3f, r0: vec3f, r1: vec3f,
}
// A slope known at rest, taken to the moved skin by the triangle's own edges.
fn bh_slope(h: Hide, g: vec3f) -> vec3f {
  let a = dot(h.e0, h.e0);
  let b = dot(h.e0, h.e1);
  let c = dot(h.e1, h.e1);
  let d = a * c - b * b;
  // Measured against the edges, not by itself: f32 holds no product of four small edges.
  if (d <= 1e-7 * a * c) { return vec3f(0.0); }
  let u = dot(g, h.r0);
  let v = dot(g, h.r1);
  return h.e0 * ((u * c - v * b) / d) + h.e1 * ((v * a - u * b) / d);
}

// COVERINGS: one material for bare skin, pebbles, creases, horn, wet and scales. uv: size of a pebble and of a crease, m. Relief at three sizes, each left out once finer than a pixel;
// colour lies in the pieces, dirt in the seams.
struct Relief { z: f32, seam: f32, tone: f32, id: f32 }
fn bh_keep(s: f32, fp: f32) -> f32 { return clamp(1.7 - 1.6 * fp / s, 0.0, 1.0); }
fn bh_cover_relief(h: Hide, q: vec3f, s1: f32, s2: f32, fp: f32) -> Relief {
  let w = vec3f(bh_noise(q * (0.35 / s1)), bh_noise(q * (0.35 / s1) + vec3f(5.0, 1.0, 3.0)), bh_noise(q * (0.35 / s1) + vec3f(2.0, 9.0, 4.0))) * (0.9 * s1);
  let x = q + w;
  var r = Relief(0.0, 0.0, 0.0, 0.0);
  let soft = 1.0 - 0.85 * h.plate;
  // Creases lie across the way the skin is pulled; where the pose presses it they deepen.
  let c = h.crease * soft;
  if (c > 0.02) {
    for (var k = 0u; k < 2u; k++) {
      let s = select(s2 * 0.37, s2, k == 0u);
      let dep = select(0.085, 0.10, k == 0u);
      let kp = bh_keep(s * 0.5, fp) * c;
      if (kp <= 0.0) { continue; }
      let e = bh_crowd(x / s + 3.7 * f32(k), 0.95, h.dir, 2.7).wall;
      let g = 1.0 - bh_smooth(0.0, 0.16 + 0.08 * bh_noise(q * (2.0 / s)), e);
      let deep = 1.0 + 1.8 * h.fold;
      r.z += kp * dep * s * deep * (0.35 * bh_smooth(0.05, 0.45, e) - g);
      r.seam = max(r.seam, kp * g * 0.8);
    }
  }
  // Pebbles crowd each other and lean the way the skin grows.
  let p = h.scaly * soft;
  if (p > 0.02) {
    let k = bh_keep(s1, fp) * p;
    if (k > 0.0) {
      let o = bh_crowd(x / s1, 0.85, h.dir, 0.80);
      let dome = bh_smooth(0.0, 0.32, o.wall);
      r.z += k * s1 * (0.20 * dome - 0.10 * dot(o.to, h.dir) * dome + 0.07 * (o.id - 0.5));
      r.seam = max(r.seam, k * (1.0 - bh_smooth(0.0, 0.13, o.wall)));
      r.tone += k * (o.id - 0.5) * 0.42;
      r.id = o.id;
    }
    let s = s1 * 0.27;
    let k2 = bh_keep(s, fp) * (0.35 + 0.65 * p);
    if (k2 > 0.0) {
      let o = bh_crowd(q / s, 0.9, h.dir, 0.95);
      r.z += k2 * s * 0.11 * bh_smooth(0.0, 0.35, o.wall);
      r.tone += k2 * (o.id - 0.5) * 0.14;
    }
  }
  // Pores and the finest net, on every bare skin.
  let s = 0.22 * min(s1, 0.006);
  let k = bh_keep(s, fp) * soft * (1.0 - 0.6 * h.wet);
  if (k > 0.0) { r.z += k * s * 0.16 * bh_noise(q / s); }
  // Horn: laid down in layers across its growth, split along it.
  if (h.plate > 0.02) {
    let u = dot(h.dir, q);
    let across = q - h.dir * u;
    let k1 = bh_keep(s1 * 0.5, fp) * h.plate;
    r.z += k1 * s1 * 0.05 * sin(u * (6.283 / (s1 * 0.55)) + 2.5 * bh_noise(q * (0.6 / s1)));
    let f = bh_noise(across * (5.0 / s1) + h.dir * (u * 0.35 / s1));
    r.z += k1 * s1 * 0.035 * f;
    r.tone += h.plate * (0.16 * f * k1 + 0.22 * bh_noise(q * (0.5 / s1)));
  }
  return r;
}

// What a makers' surface is: colour sent back and let through at the three wavelengths, its slope of spread as they count it, what its clear front mirrors straight on, how far each
// colour forgets the small slopes.
struct Dressed { n: vec3f, rough: f32, refl: vec3f, front: f32, tran: vec3f, soft: vec3f }

fn bh_cover(h: Hide, soil: vec3f, bump: f32, wander: f32, n0: vec3f, fp: f32) -> Dressed {
  let s1 = max(h.uv.x, 1e-4);
  let s2 = max(h.uv.y, 1e-4);
  let e = max(fp * 0.6, min(s1, s2) * 0.03);
  let r = bh_cover_relief(h, h.q, s1, s2, fp);
  let a = bh_across(bh_unit(cross(h.r0 / length(h.r0), h.r1 / length(h.r1))));
  let b = cross(bh_unit(cross(h.r0 / length(h.r0), h.r1 / length(h.r1))), a);
  let za = bh_cover_relief(h, h.q + a * e, s1, s2, fp).z;
  let zb = bh_cover_relief(h, h.q + b * e, s1, s2, fp).z;
  let g = bh_slope(h, a * ((za - r.z) / e) + b * ((zb - r.z) / e)) * bump;
  let n = bh_unit(n0 - g * (1.5 / max(length(g), 1.5)));
  let big = bh_noise(h.q * (0.11 / s2));
  var c = h.col * (1.0 + r.tone + 0.10 * big);
  c = mix(c, c * vec3f(0.40, 0.35, 0.31), 0.70 * r.seam * (1.0 - 0.5 * h.wet));
  let dust = clamp(h.worn * (0.45 + 0.75 * r.seam + 0.6 * bh_noise(h.q * (0.9 / s2))), 0.0, 1.0);
  c = mix(c, soil, 0.75 * dust);
  c *= 1.0 - 0.30 * h.wet;
  // A wet coat lies unevenly and fills the seams.
  let film = clamp(h.wet * (1.05 + 0.6 * bh_noise(h.q * (0.35 / s2)) - 0.3 * r.seam), 0.0, 1.0);
  var rough = 0.80 - 0.42 * h.gloss + 0.10 * r.seam + 0.06 * bh_noise(h.q * (1.3 / s1)) + 0.12 * dust;
  rough = rough * (1.0 - film) + 0.17 * film;
  rough = clamp(rough + 0.10 * min(0.5 * fp / s1, 1.0) * h.scaly, 0.12, 0.97);
  let far = wander / (fp + 0.35 * s1);
  let soft = min(vec3f(1.0, 0.55, 0.30) * far, vec3f(0.80)) * (1.0 - 0.7 * h.plate);
  var tran = vec3f(0.0);
  if (h.thin > 0.02) { tran = c * (h.thin * (1.0 - 0.4 * r.seam)); }
  return Dressed(n, rough * (1.0 - 0.55 * h.silver), clamp(c, vec3f(0.0), vec3f(0.85)), 0.030 + 0.016 * h.plate + 0.50 * h.silver * (0.7 + 0.6 * r.id), tran, soft);
}

// HIDE of the first makers' animals, and webs, leaves and bags of living skin with vessels in them and light through them. Lengths over `long`, the body's own: 1 where a skin is asked in metres.
// sz: how large its scales are, cr: how deep its creases, over the material's own.
fn bh_hide_relief(h: Hide, q: vec3f, w: f32, fp: f32, sz: f32, cr: f32) -> vec3f {
  let x = q + vec3f(bh_noise(q * 11.0), bh_noise(q * 11.0 + vec3f(5.0, 1.0, 3.0)), bh_noise(q * 11.0 + vec3f(2.0, 9.0, 4.0))) * 0.012;
  var z = 0.0;
  var seam = 0.0;
  var tone = 0.0;
  if (h.scaly > 0.02) {
    let size = w * sz;
    let k = bh_keep(size, fp) * h.scaly * (1.0 - 0.75 * h.plate) * (1.0 - 0.8 * h.gloss);
    if (k > 0.0) {
      let o = bh_crowd(x / size, 0.80, h.dir, 0.72);
      let along = dot(o.to, h.dir);
      let dome = bh_smooth(0.0, 0.30, o.wall);
      z += k * size * (0.17 * dome + 0.13 * dome * (-0.72 * along + 0.35 * o.id) + 0.05 * (1.0 - bh_smooth(0.0, 0.16, length(o.to - h.dir * along))) * dome);
      seam = max(seam, k * (1.0 - bh_smooth(0.0, 0.11, o.wall)));
      tone += k * (o.id - 0.5) * 0.55 * dome;
      let s2 = size * 0.31;
      let k2 = bh_keep(s2, fp) * k;
      if (k2 > 0.0) {
        let i = bh_crowd(x / s2, 0.85, h.dir, 0.9);
        z += k2 * s2 * 0.11 * bh_smooth(0.0, 0.3, i.wall) * (1.0 - 0.6 * dome);
        tone += k2 * (i.id - 0.5) * 0.12;
      }
    }
  }
  let hide = cr * h.crease * (1.0 - h.plate) * (1.0 - 0.9 * h.gloss);
  if (hide > 0.02) {
    let s1 = 0.034 * max(sz, 0.5);
    let k1 = bh_keep(s1 * 0.4, fp);
    if (k1 > 0.0) {
      let c = 1.0 - bh_smooth(0.0, 0.10 + 0.06 * bh_noise(q * 40.0), bh_crowd(x / s1, 0.95, h.dir, 1.0 / (1.5 + 1.8 * h.fold)).wall);
      z -= k1 * hide * s1 * 0.055 * c * (1.0 + 1.6 * h.fold);
      seam = max(seam, 0.7 * k1 * hide * c);
    }
    let s2 = 0.0105 * sz;
    let k2 = bh_keep(s2 * 0.5, fp) * (1.0 - 0.7 * h.scaly);
    if (k2 > 0.0) {
      let o = bh_crowd(x / s2, 0.95, h.dir, 1.0 / (1.25 + 1.2 * h.fold));
      z += k2 * hide * s2 * 0.060 * bh_smooth(0.0, 0.35, o.wall);
      seam = max(seam, 0.55 * k2 * hide * (1.0 - bh_smooth(0.0, 0.16, o.wall)));
      tone += k2 * hide * (o.id - 0.5) * 0.16;
    }
    let s3 = 0.0034 * max(sz, 0.6);
    let k3 = bh_keep(s3 * 0.6, fp);
    if (k3 > 0.0) { z += k3 * s3 * 0.075 * bh_smooth(0.0, 0.4, bh_crowd(x / s3, 0.95, vec3f(0.0), 1.0).wall) * (1.0 - 0.5 * h.scaly); }
  }
  if (h.plate > 0.02) {
    let k = h.plate;
    let u = q * 60.0;
    z += k * (0.0011 * bh_noise(u) * bh_keep(0.016, fp) + 0.0006 * bh_noise(u * 3.1) * bh_keep(0.005, fp) + 0.0005 * sin(dot(h.dir, q) * 420.0 + 3.0 * bh_noise(u * 0.4)) * bh_keep(0.006, fp));
    let o = bh_crowd(x / 0.016, 0.95, h.dir, 1.0);
    let crack = (1.0 - bh_smooth(0.0, 0.06, o.wall)) * bh_keep(0.004, fp) * clamp(bh_noise(q * 9.0) + 0.5, 0.0, 1.0);
    z -= k * 0.0008 * crack;
    seam = max(seam, 0.5 * k * crack);
    tone += k * ((o.id - 0.5) * 0.10 + 0.30 * bh_noise(q * 14.0) + 0.16 * bh_noise(u * 2.0));
  }
  z += 0.00016 * bh_noise(q * 900.0) * bh_keep(0.0016, fp) * (1.0 - h.wet * 0.7);
  return vec3f(z, seam, tone);
}
// Branching vessels: walls of ever finer cells, thinning toward the edge.
fn bh_vessels(u: f32, v: f32) -> f32 {
  let p = vec2f(u + 0.35 * bh_noise(vec3f(u * 2.0, v * 2.0, 1.0)), v + 0.35 * bh_noise(vec3f(u * 2.0, v * 2.0, 8.0)));
  let broad = bh_crowd(vec3f(p.x, p.y * 0.8, 0.5), 0.9, vec3f(0.0), 1.0).wall;
  let fine = bh_crowd(vec3f(p.x * 3.1, p.y * 2.7, 3.5), 0.95, vec3f(0.0), 1.0).wall;
  return max(1.0 - bh_smooth(0.0, 0.05, broad), 0.6 * (1.0 - bh_smooth(0.0, 0.07, fine)));
}
// What a material of these kinds carries: w its scales over the body, gl gloss, wander how far light goes inside, m; vein 1: colours of the material, vessels by uv; else of the skin.
struct Stuff { refl: vec3f, tran: vec3f, w: f32, bump: f32, gl: f32, wander: f32, long: f32, vein: f32, thin: f32 }
fn bh_hide(h: Hide, m: Stuff, n0: vec3f, foot: f32) -> Dressed {
  let fp = foot / m.long;
  let e = max(fp * 0.6, 0.00030);
  let sz = select(max(h.uv.x, 0.2), 0.6, m.thin > 0.5);
  let cr = select(h.uv.y, 0.6, m.thin > 0.5);
  let r = bh_hide_relief(h, h.q, m.w, fp, sz, cr);
  let flat_n = bh_unit(cross(h.r0 / length(h.r0), h.r1 / length(h.r1)));
  let a = bh_across(flat_n);
  let b = cross(flat_n, a);
  let g = bh_slope(h, a * ((bh_hide_relief(h, h.q + a * e, m.w, fp, sz, cr).x - r.x) / e) + b * ((bh_hide_relief(h, h.q + b * e, m.w, fp, sz, cr).x - r.x) / e)) * (m.bump * m.long);
  let n = bh_unit(n0 - g * (1.6 / max(length(g), 1.6)));
  let seam = r.y;
  let grain = bh_noise(h.q * 260.0) * clamp(1.6 - fp * 420.0, 0.0, 1.0);
  var c = select(h.col, m.refl * h.tone, m.vein > 0.5) * (1.0 + r.z + 0.07 * grain);
  c = mix(c, c * vec3f(0.42, 0.36, 0.30), 0.75 * seam * (1.0 - 0.5 * h.wet));
  c = mix(c, vec3f(0.21, 0.165, 0.12), 0.30 * h.worn * (0.35 + 0.65 * seam) * (1.0 - h.plate));
  if (h.wet > 0.02) { c *= 1.0 - 0.28 * h.wet; }
  var rough = 0.78 - 0.36 * m.gl + 0.16 * grain + 0.10 * h.worn - 0.10 * h.plate + 0.12 * seam;
  let film = clamp(h.wet + 0.9 * h.wet * (bh_noise(h.q * 23.0) + 0.6 * bh_noise(h.q * 71.0)) - 0.35 * seam, 0.0, 1.0);
  rough = rough * (1.0 - film) + (0.27 + 0.10 * bh_noise(h.q * 130.0)) * film;
  rough = clamp(rough + min(0.5 * fp / max(m.w, 1e-4), 1.0) * 0.12 * h.scaly, 0.13, 0.97);
  let soft = min(vec3f(1.0, 0.55, 0.30) * (m.wander / (0.012 * m.long + foot)), vec3f(0.85)) * (1.0 - 0.5 * h.plate);
  var tran = vec3f(0.0);
  if (m.vein > 0.5 || h.thin > 0.3) {
    let at = select(vec2f(h.q.x * 5.0, h.q.z * 3.0 + abs(h.q.y) * 2.0), h.uv, m.vein > 0.5);
    let ves = bh_vessels(at.x * 2.3 + 7.0, at.y * 3.1);
    tran = m.tran * h.tone * ((0.75 + 0.25 * bh_noise(h.q * 30.0)) * (1.0 - 0.62 * ves));
    if (m.vein < 0.5) { let l = max(dot(c, vec3f(0.2126, 0.7152, 0.0722)), 0.02); tran = min(c / l, vec3f(1.6)) * tran * clamp(0.35 + 2.2 * l, 0.0, 1.0); }
    c *= (1.0 - 0.30 * ves) * (1.0 + 0.12 * bh_noise(h.q * 70.0));
    rough = 0.55 - 0.25 * m.gl;
  }
  return Dressed(n, rough, clamp(c, vec3f(0.0), vec3f(0.8)), 0.028 + 0.014 * h.plate, max(tran, vec3f(0.0)), soft);
}

// AN EYE: a clear, wet front over an iris that lies deeper. The ray is bent by the cornea and meets the iris plane; the pupil is a slit, a round or a bar by one number.
fn bh_eye(h: Hide, d: vec3f, n: vec3f, iris1: vec3f, iris2: vec3f, slit: f32, spot: f32) -> Dressed {
  let y = h.uv.x;
  let z = h.uv.y;
  let r = sqrt(y * y + z * z);
  let front = sqrt(max(1.0 - r * r, 0.0));
  let eta = 1.0 / 1.336;
  let c = -dot(d, n);
  let k = 1.0 - eta * eta * (1.0 - c * c);
  let t = d * eta + n * (eta * c - sqrt(max(k, 0.0)));
  let gy = bh_unit(cross(vec3f(0.0, 0.0, 1.0), h.dir));
  let gz = bh_unit(cross(h.dir, gy));
  let sy = bh_unit(bh_slope(h, gy));
  let sz = bh_unit(bh_slope(h, gz));
  var gaze = cross(sy, sz);
  if (dot(gaze, n) < 0.0) { gaze = -gaze; }
  let deep = 0.22 * front / max(dot(t, -gaze), 0.25);
  let py = y + dot(t, sy) * deep;
  let pz = z + dot(t, sz) * deep;
  let q = sqrt(py * py + pz * pz) / 0.80;
  var ab = vec2f(py * slit, pz);
  if (slit < 1.0) { ab = vec2f(py, pz / slit); }
  let pr = length(ab) / 0.80;
  let open = 0.34 + 0.30 * spot;
  let edge = open * (1.0 + 0.05 * bh_noise(vec3f(py * 30.0, pz * 30.0, 1.0)));
  let ang = atan2(pz, py);
  let fib = 0.5 + 0.5 * bh_noise(vec3f(ang * 13.0, q * 2.2, 3.0)) * 0.8 + 0.3 * bh_noise(vec3f(ang * 41.0, q * 5.0, 6.0));
  let ringy = bh_smooth(open, open + 0.30, q);
  var iris = mix(iris2, iris1, clamp(0.15 + ringy * 0.9, 0.0, 1.0)) * (0.22 + 0.62 * fib);
  iris *= 1.0 - 0.80 * bh_smooth(0.82, 1.0, q);
  iris *= 0.55 + 0.45 * bh_smooth(-0.85, 0.3, -pz);   // the lid's shade
  var o = mix(iris, vec3f(0.004, 0.004, 0.005), bh_smooth(edge + 0.035, edge - 0.02, pr));
  let white = bh_smooth(0.94, 1.05, r / 0.86);
  o = mix(o, vec3f(0.16, 0.11, 0.09) * (0.8 + 0.4 * bh_noise(vec3f(y * 9.0, z * 9.0, 2.0))), white);
  let m = bh_unit(n + (sy * bh_noise(vec3f(y * 4.0, z * 4.0, 1.0)) + sz * bh_noise(vec3f(y * 4.0, z * 4.0, 5.0))) * 0.012);
  return Dressed(m, 0.10 + 0.10 * white, max(o, vec3f(0.0)), 0.03, vec3f(0.0), vec3f(0.0));
}

// WHAT A JOB MADE (words.ts). Sixteen words in front: frames, bones, then where the corners, the triangles, the materials and the strands or scales begin, all counted from the first
// word; how many there are, how many go to one piece of the thing; and for strands the corner and width of their box, the longest step and the widest root.
const BEING_HEAD = 16u;
const BEING_CORNER = 17u;
const BEING_ROW = 20u;
const BEING_STRAND = 8u;
const BEING_PLATE = 17u;
fn bh_f(o: u32) -> f32 { return bitcast<f32>(pool[o]); }
fn bh_v(o: u32) -> vec3f { return vec3f(bitcast<f32>(pool[o]), bitcast<f32>(pool[o + 1u]), bitcast<f32>(pool[o + 2u])); }
// Where its bones carry a place and a way, at this moment of its loop. Still bodies have no frames: they were made as they stand.
struct Bones { first: u32, which: u32, share: vec4f, now: f32 }
fn bh_carried(by: Bones, p: vec3f, n: vec3f) -> Posed {
  let frames = pool[by.first];
  if (frames == 0u) { return Posed(p, n); }
  let count = pool[by.first + 1u];
  let f = fract(by.now) * f32(frames);
  let k0 = min(u32(f), frames - 1u);
  let k1 = min(k0 + 1u, frames - 1u);
  let u = f - f32(k0);
  var c = Posed(vec3f(0.0), vec3f(0.0));
  for (var i = 0u; i < 4u; i++) {
    if (by.share[i] <= 0.0) { continue; }
    let bone = (by.which >> (8u * i)) & 255u;
    let a = by.first + BEING_HEAD + 5u * (k0 * count + bone);
    let e = by.first + BEING_HEAD + 5u * (k1 * count + bone);
    let q0 = vec4f(unpack2x16snorm(pool[a]), unpack2x16snorm(pool[a + 1u]));
    let q1 = vec4f(unpack2x16snorm(pool[e]), unpack2x16snorm(pool[e + 1u]));
    let q = normalize(mix(q0, select(q1, -q1, dot(q0, q1) < 0.0), u));
    c.p += by.share[i] * (turned(p, q) + mix(bh_v(a + 2u), bh_v(e + 2u), u));
    c.n += by.share[i] * turned(n, q);
  }
  c.n = bh_unit(c.n);
  return c;
}
fn bh_shares(o: u32) -> vec4f { return vec4f(unpack2x16unorm(pool[o]), unpack2x16unorm(pool[o + 1u])); }
// The number of a triangle or of a slip of a strand travels in 32 bits: part, edge and own (kind.wgsl); uv is free for the place on it.
fn bh_named(p: Posed, uv: vec2f, id: u32) -> Vertex { return Vertex(p.p, p.n, uv, id & 0xffffu, f32((id >> 16u) & 255u) / 255.0, f32((id >> 24u) & 255u) / 255.0); }
fn bh_name(h: Hit) -> u32 { return h.part | (u32(round(h.edge * 255.0)) << 16u) | (u32(round(h.own * 255.0)) << 24u); }
fn bh_nothing() -> Vertex { return Vertex(vec3f(0.0), vec3f(0.0, 0.0, 1.0), vec2f(0.0), 0u, 0.0, 0.0); }

// SKIN, eyes, webs, quills. uv: shares of a triangle's second and third corner.
fn bh_corner(first: u32, i: u32, now: f32) -> Posed {
  let o = first + pool[first + 2u] + BEING_CORNER * i;
  return bh_carried(Bones(first, pool[o + 4u], bh_shares(o + 5u), now), bh_v(o), unfolded(unpack2x16snorm(pool[o + 3u])));
}
fn being_corner(first: u32, number: u32, v: u32, now: f32) -> Vertex {
  let id = number * pool[first + 7u] + v / 3u;
  if (id >= pool[first + 6u]) { return bh_nothing(); }
  let k = v % 3u;
  return bh_named(bh_corner(first, pool[first + pool[first + 3u] + 3u * id + k] & 0xffffffu, now), vec2f(f32(k == 1u), f32(k == 2u)), id);
}

// HAIR: strands of four points, three pieces, each a slip as wide as the rod it stands for, turned to the eye. uv: along the piece, and across from -1 to 1.
const BEING_WIDE = array<f32, 4>(1.0, 0.92, 0.66, 0.08);
struct Slip { a: vec3f, b: vec3f }
fn bh_step(w: u32) -> vec3f { let v = vec3f(f32(w & 1023u), f32((w >> 10u) & 1023u), f32((w >> 20u) & 1023u)); return (v - 1024.0 * floor(v / 512.0)) / 511.0; }
fn bh_slip(first: u32, id: u32, now: f32) -> Slip {
  let o = first + pool[first + 5u] + BEING_STRAND * (id / 3u);
  let k = id % 3u;
  let z = pool[o + 1u];
  let s = vec3f(f32((z >> 24u) & 255u), f32((pool[o + 5u] >> 24u) & 255u), f32((pool[o + 6u] >> 24u) & 255u)) / 255.0;
  let bones = Bones(first, pool[o + 7u], vec4f(s, max(1.0 - s.x - s.y - s.z, 0.0)), now);
  var a = bh_v(first + 8u) + vec3f(unpack2x16unorm(pool[o]), f32(z & 0xffffu) / 65535.0) * bh_f(first + 11u);
  let stride = bh_f(first + 12u);
  for (var i = 0u; i < k; i++) { a += bh_step(pool[o + 2u + i]) * stride; }
  let b = a + bh_step(pool[o + 2u + k]) * stride;
  return Slip(bh_carried(bones, a, vec3f(0.0, 0.0, 1.0)).p, bh_carried(bones, b, vec3f(0.0, 0.0, 1.0)).p);
}
fn being_strand(first: u32, number: u32, v: u32, now: f32, eye: vec3f) -> Vertex {
  let id = 3u * number * pool[first + 7u] + v / 6u;
  if (id >= 3u * pool[first + 6u]) { return bh_nothing(); }
  let c = v % 6u;
  let far = u32(c == 2u || c == 3u || c == 5u);
  let side = select(-1.0, 1.0, c == 1u || c == 3u || c == 4u);
  let s = bh_slip(first, id, now);
  let p = select(s.a, s.b, far == 1u);
  let ax = bh_unit(s.b - s.a);
  var across = cross(ax, eye - p);
  across = select(bh_across(ax), bh_unit(across), length(across) > 1e-9);
  var wide = BEING_WIDE;
  let w = bh_f(first + 13u) * f32((pool[first + pool[first + 5u] + BEING_STRAND * (id / 3u) + 1u] >> 16u) & 255u) / 255.0 * wide[id % 3u + far];
  return bh_named(Posed(p + across * (side * w), bh_unit(cross(across, ax))), vec2f(f32(far), side), id);
}

// SCALES: small curved plates that lean the way they grow, five by six fields (cover.ts, wear).
struct Plate { p: vec3f, q: vec3f, n: vec3f, d: vec3f, s: vec3f, wide: f32, long: f32, lift: f32, radius: f32, rag: array<f32, 6>, dust: f32, gloss: f32, base: vec3f, silver: f32, clear: f32, bones: Bones }
fn bh_plate(first: u32, i: u32, now: f32) -> Plate {
  let o = first + pool[first + 5u] + BEING_PLATE * i;
  var z: Plate;
  z.p = bh_v(o); z.q = bh_v(o + 3u);
  z.n = unfolded(unpack2x16snorm(pool[o + 6u])); z.d = unfolded(unpack2x16snorm(pool[o + 7u])); z.s = cross(z.n, z.d);
  let a = unpack2x16float(pool[o + 8u]); let b = unpack2x16float(pool[o + 9u]);
  z.wide = a.x; z.long = a.y; z.lift = b.x; z.radius = b.y;
  let r = unpack4x8unorm(pool[o + 10u]); let t = unpack4x8unorm(pool[o + 11u]); let c = unpack4x8unorm(pool[o + 12u]);
  z.rag[0] = r.x + 0.5; z.rag[1] = r.y + 0.5; z.rag[2] = r.z + 0.5; z.rag[3] = r.w + 0.5; z.rag[4] = t.x + 0.5; z.rag[5] = t.y + 0.5;
  z.dust = t.z; z.gloss = t.w; z.base = c.xyz * c.xyz; z.silver = c.w; z.clear = unpack4x8unorm(pool[o + 13u]).x;
  z.bones = Bones(first, pool[o + 14u], bh_shares(o + 15u), now);
  return z;
}
fn bh_plate_at(z: Plate, a: i32, b: i32) -> vec3f {
  let u = f32(a) / 5.0;
  let v = f32(b) / 6.0 * 2.0 - 1.0;
  var full = sqrt(max(0.0, 1.0 - pow(max((u - 0.45) / 0.56, 0.0), 2.4)));
  if (u < 0.45) { full = mix(0.62, 1.0, bh_smooth(0.0, 0.45, u)); }
  var rag = z.rag;
  let y = v * 0.56 * z.wide * full * rag[a];
  let h = -0.05 * z.wide + (z.lift + 0.05 * z.wide) * bh_smooth(0.0, 0.9, u) + 0.05 * z.wide * (1.0 - v * v) - y * y / (2.0 * z.radius) - 0.02 * z.wide * v * v;
  return z.p + z.d * ((u - 0.40) * z.long) + z.s * y + z.n * h;
}
// Corner k of triangle t of a scale: its row and place in the row.
fn bh_plate_corner(t: u32, k: u32) -> vec2i {
  let field = vec2i(i32(t / 12u), i32(t % 12u / 2u));
  if (k == 0u) { return field; }
  if (k == 2u) { return field + select(vec2i(1, 1), vec2i(0, 1), t % 2u == 1u); }
  return field + select(vec2i(1, 0), vec2i(1, 1), t % 2u == 1u);
}
fn being_plate(first: u32, number: u32, v: u32, now: f32) -> Vertex {
  let id = 60u * number * pool[first + 7u] + v / 3u;
  if (id >= 60u * pool[first + 6u]) { return bh_nothing(); }
  let z = bh_plate(first, id / 60u, now);
  let c = bh_plate_corner(id % 60u, v % 3u);
  let n = cross(bh_plate_at(z, min(c.x + 1, 5), c.y) - bh_plate_at(z, max(c.x - 1, 0), c.y), bh_plate_at(z, c.x, min(c.y + 1, 6)) - bh_plate_at(z, c.x, max(c.y - 1, 0)));
  let l = length(n);
  var m = select(z.n, n / max(l, 1e-20), l > 1e-16);
  if (dot(m, z.n) < 0.0) { m = -m; }
  let k = v % 3u;
  return bh_named(bh_carried(z.bones, bh_plate_at(z, c.x, c.y), m), vec2f(f32(k == 1u), f32(k == 2u)), id);
}

fn bh_out(l: Dressed, plain: vec3f, glow: vec3f) -> Matter {
  tissue = TissueLight(l.soft, l.front, plain, l.tran, glow, vec3f(0.0));
  let all_three = l.refl.r + l.refl.g + l.refl.b;
  let most = max(all_three, 1.0);
  // The makers count roughness as its square root.
  return Matter(BEING_COLOURS, vec4f(l.refl, max(1.0 - all_three, 0.0)) / most, l.n, max(l.rough * l.rough, 0.02), 0.0, most, 1.0, 0.0, NO_ROW, 0.0, 0.0, NO_ROW, vec2f(0.0));
}
// A body before its job is done: the mean colour of its coat.
fn being_plain(c: vec3f, n: vec3f) -> Matter { return bh_out(Dressed(n, 0.7, c, 0.03, vec3f(0.0), vec3f(0.0)), n, vec3f(0.0)); }

fn being_matter(it: Head, h: Hit, fp: f32, now: f32) -> Matter {
  let first = it.made;
  let id = bh_name(h);
  let n0 = normalize(h.n);
  let eye = -vec3f(dot(it.at, it.x), dot(it.at, it.y), dot(it.at, it.z));
  let d = normalize(h.p - eye);
  if (it.mesh == 1u) {
    // Hair: the round of its rod, and a colour from root to tip.
    let o = first + pool[first + 5u] + BEING_STRAND * (id / 3u);
    let k = id % 3u;
    let slip = bh_slip(first, id, now);
    let ax = bh_unit(slip.b - slip.a);
    let across = bh_unit(cross(ax, -d));
    let q = clamp(h.uv.y, -0.98, 0.98);
    let n = across * q + bh_unit(cross(across, ax)) * sqrt(1.0 - q * q);
    let code = mix(unpack4x8unorm(pool[o + 5u]).xyz, unpack4x8unorm(pool[o + 6u]).xyz, (f32(k) + clamp(h.uv.x, 0.0, 1.0)) / 3.0);
    let m = bh_out(Dressed(n, 0.4, code * code, 0.045, vec3f(0.0), vec3f(0.0)), n, vec3f(0.0));
    tissue.strand = ax;
    return m;
  }
  let w = vec3f(1.0 - h.uv.x - h.uv.y, h.uv);
  // Seen from behind, a skin is the same skin.
  let n = select(n0, -n0, dot(n0, d) > 0.0);
  var s: Hide;
  var p: array<vec3f, 3>;
  var q: array<vec3f, 3>;
  var m = first + pool[first + 4u];
  if (it.mesh == 2u) {
    let z = bh_plate(first, id / 60u, now);
    for (var k = 0u; k < 3u; k++) {
      let c = bh_plate_corner(id % 60u, k);
      let u = f32(c.x) / 5.0;
      let tip = z.clear * bh_smooth(0.55, 1.0, u);
      p[k] = bh_carried(z.bones, bh_plate_at(z, c.x, c.y), z.n).p;
      q[k] = z.q + z.d * ((u - 0.4) * z.long) + z.s * ((f32(c.y) / 6.0 - 0.5) * z.wide);
      s.q += w[k] * q[k];
      s.thin += w[k] * 0.5 * tip;
      s.col += w[k] * sqrt(mix(z.base, vec3f(0.5), 0.35 * tip) * (0.72 + 0.28 * bh_smooth(0.0, 0.6, u)));
    }
    s.plate = 200.0 / 255.0; s.wet = bh_f(first + 8u); s.worn = 0.7 * z.dust; s.dir = z.d; s.gloss = z.gloss; s.silver = z.silver; s.col *= s.col;
    s.uv = vec2f(0.32, 0.5) * z.wide; s.tone = vec3f(1.0); s.open = 1.0;
  } else {
    let t = first + pool[first + 3u] + 3u * id;
    var a = vec4f(0.0);
    var b = vec4f(0.0);
    var c = vec4f(0.0);
    var e = vec4f(0.0);
    var tone = vec4f(0.0);
    for (var k = 0u; k < 3u; k++) {
      let i = pool[t + k] & 0xffffffu;
      let o = first + pool[first + 2u] + BEING_CORNER * i;
      p[k] = bh_corner(first, i, now).p;
      q[k] = bh_v(o + 7u);
      a += w[k] * unpack4x8unorm(pool[o + 10u]);
      b += w[k] * unpack4x8unorm(pool[o + 11u]);
      c += w[k] * unpack4x8unorm(pool[o + 12u]);
      e += w[k] * unpack4x8unorm(pool[o + 13u]);
      s.uv += w[k] * vec2f(bh_f(o + 14u), bh_f(o + 15u));
      tone += w[k] * unpack4x8unorm(pool[o + 16u]) * (255.0 / 128.0);
      s.q += w[k] * q[k];
    }
    s.scaly = a.x; s.plate = a.y; s.crease = a.z; s.wet = a.w;
    s.thin = b.x; s.worn = b.y; s.fold = b.z;
    s.dir = bh_unit(c.xyz * 2.0 - 1.0); s.gloss = c.w;
    s.col = e.xyz * e.xyz; s.silver = e.w;
    s.tone = tone.xyz; s.open = tone.w;
    m += BEING_ROW * ((pool[t] >> 24u) & 255u);
  }
  s.e0 = p[1] - p[0]; s.e1 = p[2] - p[0];
  s.r0 = q[1] - q[0]; s.r1 = q[2] - q[0];
  let refl = bh_v(m + 1u);
  let tran = bh_v(m + 4u);
  let rough = bh_f(m + 7u);
  let f0 = bh_f(m + 8u);
  let nv = bh_f(m + 10u);
  let bump = bh_f(m + 11u);
  let spot = bh_f(m + 13u);
  let wander = bh_f(m + 14u);
  switch u32(bh_f(m)) {
    case 10u: { return bh_out(bh_eye(s, d, n, refl, tran, nv, spot), n, vec3f(0.0)); }
    case 9u: { return bh_out(bh_hide(s, Stuff(refl, tran, nv, bump, spot, wander, bh_f(m + 12u), 0.0, 0.0), n, fp), n, vec3f(0.0)); }
    case 12u: { return bh_out(bh_hide(s, Stuff(refl, tran, nv, bump, spot, wander, bh_f(m + 12u), bh_f(m + 9u), 1.0), n, fp), n, vec3f(0.0)); }
    case 13u: { return bh_out(bh_cover(s, refl, bump, wander, n, fp), n, bh_v(m + 15u) * s.tone); }
    // A quill of clear horn. The old tracer sent its ray on through it; here its cloudy share is seen and the rest lets light through, less what a few mm of it take.
    case 6u: { return bh_out(Dressed(n, 0.22, refl * spot, 0.037, refl * (1.0 - spot) * exp(-tran * 0.004), vec3f(0.0)), n, vec3f(0.0)); }
    default: { return bh_out(Dressed(n, rough, refl * s.tone, f0, vec3f(0.0), vec3f(0.0)), n, vec3f(0.0)); }
  }
}
