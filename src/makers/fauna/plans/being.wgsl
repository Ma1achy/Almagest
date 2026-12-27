// Skins, eyes, hair, webs and quills of bodies made by src/makers/fauna/plans: the material laws of living-draw (cloud/aliens-2, living-ground/draw/src: beast.rs, cover.rs, m.rs) as they
// were, asked at the skin's place at rest, m. What a skin is like comes with every corner. Noise, leaves and plain things are the text of src/makers/craft/laid/dress/pass.wgsl. Colours are reflectances at 610, 550 and 465 nm.

fn bh_side(n: vec3f) -> vec3f { return old_basis(n).a; }
fn bh_unit(v: vec3f) -> vec3f { return v / max(length(v), 1e-20); }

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
  uv: vec2f, tone: vec3f, open: f32, e0: vec3f, e1: vec3f, r0: vec3f, r1: vec3f, t0: vec2f, t1: vec2f,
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
  let w = vec3f(old_noise(q * (0.35 / s1)), old_noise(q * (0.35 / s1) + vec3f(5.0, 1.0, 3.0)), old_noise(q * (0.35 / s1) + vec3f(2.0, 9.0, 4.0))) * (0.9 * s1);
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
      let g = 1.0 - old_smooth(0.0, 0.16 + 0.08 * old_noise(q * (2.0 / s)), e);
      let deep = 1.0 + 1.8 * h.fold;
      r.z += kp * dep * s * deep * (0.35 * old_smooth(0.05, 0.45, e) - g);
      r.seam = max(r.seam, kp * g * 0.8);
    }
  }
  // Pebbles crowd each other and lean the way the skin grows.
  let p = h.scaly * soft;
  if (p > 0.02) {
    let k = bh_keep(s1, fp) * p;
    if (k > 0.0) {
      let o = bh_crowd(x / s1, 0.85, h.dir, 0.80);
      let dome = old_smooth(0.0, 0.32, o.wall);
      r.z += k * s1 * (0.20 * dome - 0.10 * dot(o.to, h.dir) * dome + 0.07 * (o.id - 0.5));
      r.seam = max(r.seam, k * (1.0 - old_smooth(0.0, 0.13, o.wall)));
      r.tone += k * (o.id - 0.5) * 0.42;
      r.id = o.id;
    }
    let s = s1 * 0.27;
    let k2 = bh_keep(s, fp) * (0.35 + 0.65 * p);
    if (k2 > 0.0) {
      let o = bh_crowd(q / s, 0.9, h.dir, 0.95);
      r.z += k2 * s * 0.11 * old_smooth(0.0, 0.35, o.wall);
      r.tone += k2 * (o.id - 0.5) * 0.14;
    }
  }
  // Pores and the finest net, on every bare skin.
  let s = 0.22 * min(s1, 0.006);
  let k = bh_keep(s, fp) * soft * (1.0 - 0.6 * h.wet);
  if (k > 0.0) { r.z += k * s * 0.16 * old_noise(q / s); }
  // Horn: laid down in layers across its growth, split along it.
  if (h.plate > 0.02) {
    let u = dot(h.dir, q);
    let across = q - h.dir * u;
    let k1 = bh_keep(s1 * 0.5, fp) * h.plate;
    r.z += k1 * s1 * 0.05 * sin(u * (6.283 / (s1 * 0.55)) + 2.5 * old_noise(q * (0.6 / s1)));
    let f = old_noise(across * (5.0 / s1) + h.dir * (u * 0.35 / s1));
    r.z += k1 * s1 * 0.035 * f;
    r.tone += h.plate * (0.16 * f * k1 + 0.22 * old_noise(q * (0.5 / s1)));
  }
  return r;
}

// What a makers' surface is: colour sent back and let through at the three wavelengths, its slope of spread as they count it, what its clear front mirrors straight on, how far each
// colour forgets the small slopes.
struct Covered { n: vec3f, rough: f32, refl: vec3f, front: f32, tran: vec3f, soft: vec3f }

fn bh_cover(h: Hide, soil: vec3f, bump: f32, wander: f32, n0: vec3f, fp: f32) -> Covered {
  let s1 = max(h.uv.x, 1e-4);
  let s2 = max(h.uv.y, 1e-4);
  let e = max(fp * 0.6, min(s1, s2) * 0.03);
  let r = bh_cover_relief(h, h.q, s1, s2, fp);
  let a = bh_side(bh_unit(cross(h.r0 / length(h.r0), h.r1 / length(h.r1))));
  let b = cross(bh_unit(cross(h.r0 / length(h.r0), h.r1 / length(h.r1))), a);
  let za = bh_cover_relief(h, h.q + a * e, s1, s2, fp).z;
  let zb = bh_cover_relief(h, h.q + b * e, s1, s2, fp).z;
  let g = bh_slope(h, a * ((za - r.z) / e) + b * ((zb - r.z) / e)) * bump;
  let n = bh_unit(n0 - g * (1.5 / max(length(g), 1.5)));
  let big = old_noise(h.q * (0.11 / s2));
  var c = h.col * (1.0 + r.tone + 0.10 * big);
  c = mix(c, c * vec3f(0.40, 0.35, 0.31), 0.70 * r.seam * (1.0 - 0.5 * h.wet));
  let dust = clamp(h.worn * (0.45 + 0.75 * r.seam + 0.6 * old_noise(h.q * (0.9 / s2))), 0.0, 1.0);
  c = mix(c, soil, 0.75 * dust);
  c *= 1.0 - 0.30 * h.wet;
  // A wet coat lies unevenly and fills the seams.
  let film = clamp(h.wet * (1.05 + 0.6 * old_noise(h.q * (0.35 / s2)) - 0.3 * r.seam), 0.0, 1.0);
  var rough = 0.80 - 0.42 * h.gloss + 0.10 * r.seam + 0.06 * old_noise(h.q * (1.3 / s1)) + 0.12 * dust;
  rough = rough * (1.0 - film) + 0.17 * film;
  rough = clamp(rough + 0.10 * min(0.5 * fp / s1, 1.0) * h.scaly, 0.12, 0.97);
  let far = wander / (fp + 0.35 * s1);
  let soft = min(vec3f(1.0, 0.55, 0.30) * far, vec3f(0.80)) * (1.0 - 0.7 * h.plate);
  var tran = vec3f(0.0);
  if (h.thin > 0.02) { tran = c * (h.thin * (1.0 - 0.4 * r.seam)); }
  return Covered(n, rough * (1.0 - 0.55 * h.silver), clamp(c, vec3f(0.0), vec3f(0.85)), 0.030 + 0.016 * h.plate + 0.50 * h.silver * (0.7 + 0.6 * r.id), tran, soft);
}

// HIDE of the first makers' animals, and webs, leaves and bags of living skin with vessels in them and light through them. Lengths over `long`, the body's own: 1 where a skin is asked in metres.
// sz: how large its scales are, cr: how deep its creases, over the material's own.
fn bh_hide_relief(h: Hide, q: vec3f, w: f32, fp: f32, sz: f32, cr: f32) -> vec3f {
  let x = q + vec3f(old_noise(q * 11.0), old_noise(q * 11.0 + vec3f(5.0, 1.0, 3.0)), old_noise(q * 11.0 + vec3f(2.0, 9.0, 4.0))) * 0.012;
  var z = 0.0;
  var seam = 0.0;
  var tone = 0.0;
  if (h.scaly > 0.02) {
    let size = w * sz;
    let k = bh_keep(size, fp) * h.scaly * (1.0 - 0.75 * h.plate) * (1.0 - 0.8 * h.gloss);
    if (k > 0.0) {
      let o = bh_crowd(x / size, 0.80, h.dir, 0.72);
      let along = dot(o.to, h.dir);
      let dome = old_smooth(0.0, 0.30, o.wall);
      z += k * size * (0.17 * dome + 0.13 * dome * (-0.72 * along + 0.35 * o.id) + 0.05 * (1.0 - old_smooth(0.0, 0.16, length(o.to - h.dir * along))) * dome);
      seam = max(seam, k * (1.0 - old_smooth(0.0, 0.11, o.wall)));
      tone += k * (o.id - 0.5) * 0.55 * dome;
      let s2 = size * 0.31;
      let k2 = bh_keep(s2, fp) * k;
      if (k2 > 0.0) {
        let i = bh_crowd(x / s2, 0.85, h.dir, 0.9);
        z += k2 * s2 * 0.11 * old_smooth(0.0, 0.3, i.wall) * (1.0 - 0.6 * dome);
        tone += k2 * (i.id - 0.5) * 0.12;
      }
    }
  }
  let hide = cr * h.crease * (1.0 - h.plate) * (1.0 - 0.9 * h.gloss);
  if (hide > 0.02) {
    let s1 = 0.034 * max(sz, 0.5);
    let k1 = bh_keep(s1 * 0.4, fp);
    if (k1 > 0.0) {
      let c = 1.0 - old_smooth(0.0, 0.10 + 0.06 * old_noise(q * 40.0), bh_crowd(x / s1, 0.95, h.dir, 1.0 / (1.5 + 1.8 * h.fold)).wall);
      z -= k1 * hide * s1 * 0.055 * c * (1.0 + 1.6 * h.fold);
      seam = max(seam, 0.7 * k1 * hide * c);
    }
    let s2 = 0.0105 * sz;
    let k2 = bh_keep(s2 * 0.5, fp) * (1.0 - 0.7 * h.scaly);
    if (k2 > 0.0) {
      let o = bh_crowd(x / s2, 0.95, h.dir, 1.0 / (1.25 + 1.2 * h.fold));
      z += k2 * hide * s2 * 0.060 * old_smooth(0.0, 0.35, o.wall);
      seam = max(seam, 0.55 * k2 * hide * (1.0 - old_smooth(0.0, 0.16, o.wall)));
      tone += k2 * hide * (o.id - 0.5) * 0.16;
    }
    let s3 = 0.0034 * max(sz, 0.6);
    let k3 = bh_keep(s3 * 0.6, fp);
    if (k3 > 0.0) { z += k3 * s3 * 0.075 * old_smooth(0.0, 0.4, bh_crowd(x / s3, 0.95, vec3f(0.0), 1.0).wall) * (1.0 - 0.5 * h.scaly); }
  }
  if (h.plate > 0.02) {
    let k = h.plate;
    let u = q * 60.0;
    z += k * (0.0011 * old_noise(u) * bh_keep(0.016, fp) + 0.0006 * old_noise(u * 3.1) * bh_keep(0.005, fp) + 0.0005 * sin(dot(h.dir, q) * 420.0 + 3.0 * old_noise(u * 0.4)) * bh_keep(0.006, fp));
    let o = bh_crowd(x / 0.016, 0.95, h.dir, 1.0);
    let crack = (1.0 - old_smooth(0.0, 0.06, o.wall)) * bh_keep(0.004, fp) * clamp(old_noise(q * 9.0) + 0.5, 0.0, 1.0);
    z -= k * 0.0008 * crack;
    seam = max(seam, 0.5 * k * crack);
    tone += k * ((o.id - 0.5) * 0.10 + 0.30 * old_noise(q * 14.0) + 0.16 * old_noise(u * 2.0));
  }
  z += 0.00016 * old_noise(q * 900.0) * bh_keep(0.0016, fp) * (1.0 - h.wet * 0.7);
  return vec3f(z, seam, tone);
}
// Branching vessels: walls of ever finer cells, thinning toward the edge.
fn bh_vessels(u: f32, v: f32) -> f32 {
  let p = vec2f(u + 0.35 * old_noise(vec3f(u * 2.0, v * 2.0, 1.0)), v + 0.35 * old_noise(vec3f(u * 2.0, v * 2.0, 8.0)));
  let broad = bh_crowd(vec3f(p.x, p.y * 0.8, 0.5), 0.9, vec3f(0.0), 1.0).wall;
  let fine = bh_crowd(vec3f(p.x * 3.1, p.y * 2.7, 3.5), 0.95, vec3f(0.0), 1.0).wall;
  return max(1.0 - old_smooth(0.0, 0.05, broad), 0.6 * (1.0 - old_smooth(0.0, 0.07, fine)));
}
// What a material of these kinds carries: w its scales over the body, gl gloss, wander how far light goes inside, m; vein 1: colours of the material, vessels by uv; else of the skin.
struct Stuff { refl: vec3f, tran: vec3f, w: f32, bump: f32, gl: f32, wander: f32, long: f32, vein: f32, thin: f32 }
fn bh_hide(h: Hide, m: Stuff, n0: vec3f, foot: f32) -> Covered {
  let fp = foot / m.long;
  let e = max(fp * 0.6, 0.00030);
  let sz = select(max(h.uv.x, 0.2), 0.6, m.thin > 0.5);
  let cr = select(h.uv.y, 0.6, m.thin > 0.5);
  let r = bh_hide_relief(h, h.q, m.w, fp, sz, cr);
  let flat_n = bh_unit(cross(h.r0 / length(h.r0), h.r1 / length(h.r1)));
  let a = bh_side(flat_n);
  let b = cross(flat_n, a);
  let g = bh_slope(h, a * ((bh_hide_relief(h, h.q + a * e, m.w, fp, sz, cr).x - r.x) / e) + b * ((bh_hide_relief(h, h.q + b * e, m.w, fp, sz, cr).x - r.x) / e)) * (m.bump * m.long);
  let n = bh_unit(n0 - g * (1.6 / max(length(g), 1.6)));
  let seam = r.y;
  let grain = old_noise(h.q * 260.0) * clamp(1.6 - fp * 420.0, 0.0, 1.0);
  var c = select(h.col, m.refl * h.tone, m.vein > 0.5) * (1.0 + r.z + 0.07 * grain);
  c = mix(c, c * vec3f(0.42, 0.36, 0.30), 0.75 * seam * (1.0 - 0.5 * h.wet));
  c = mix(c, vec3f(0.21, 0.165, 0.12), 0.30 * h.worn * (0.35 + 0.65 * seam) * (1.0 - h.plate));
  if (h.wet > 0.02) { c *= 1.0 - 0.28 * h.wet; }
  var rough = 0.78 - 0.36 * m.gl + 0.16 * grain + 0.10 * h.worn - 0.10 * h.plate + 0.12 * seam;
  let film = clamp(h.wet + 0.9 * h.wet * (old_noise(h.q * 23.0) + 0.6 * old_noise(h.q * 71.0)) - 0.35 * seam, 0.0, 1.0);
  rough = rough * (1.0 - film) + (0.27 + 0.10 * old_noise(h.q * 130.0)) * film;
  rough = clamp(rough + min(0.5 * fp / max(m.w, 1e-4), 1.0) * 0.12 * h.scaly, 0.13, 0.97);
  let soft = min(vec3f(1.0, 0.55, 0.30) * (m.wander / (0.012 * m.long + foot)), vec3f(0.85)) * (1.0 - 0.5 * h.plate);
  var tran = vec3f(0.0);
  if (m.vein > 0.5 || h.thin > 0.3) {
    let at = select(vec2f(h.q.x * 5.0, h.q.z * 3.0 + abs(h.q.y) * 2.0), h.uv, m.vein > 0.5);
    let ves = bh_vessels(at.x * 2.3 + 7.0, at.y * 3.1);
    tran = m.tran * h.tone * ((0.75 + 0.25 * old_noise(h.q * 30.0)) * (1.0 - 0.62 * ves));
    if (m.vein < 0.5) { let l = max(dot(c, vec3f(0.2126, 0.7152, 0.0722)), 0.02); tran = min(c / l, vec3f(1.6)) * tran * clamp(0.35 + 2.2 * l, 0.0, 1.0); }
    c *= (1.0 - 0.30 * ves) * (1.0 + 0.12 * old_noise(h.q * 70.0));
    rough = 0.55 - 0.25 * m.gl;
  }
  return Covered(n, rough, clamp(c, vec3f(0.0), vec3f(0.8)), 0.028 + 0.014 * h.plate, max(tran, vec3f(0.0)), soft);
}

// The three laws that the tracer of cloud/animals-2 has for beasts of flesh (living-ground/draw/main.rs, 41 to 43).
// An eye under its clear front: the iris lies behind the cornea, so it shifts as one looks past it. tone: iris colour; vein 0 round pupil, 1 level slit with the dark fringe of a grazer; nv: opening.
fn bh_pupil(s: Hide, m: OldMat, d: vec3f, n: vec3f) -> Covered {
  let det = s.t0.x * s.t1.y - s.t1.x * s.t0.y;
  let eu = bh_unit((s.e0 * s.t1.y - s.e1 * s.t0.y) * sign(det));
  let ev = bh_unit((s.e1 * s.t0.x - s.e0 * s.t1.x) * sign(det));
  let c = max(-dot(n, d), 0.05);
  let inn = normalize(d + n * (c - sqrt(1.0 - (1.0 - c * c) / 1.89) * 1.375));
  let k = 0.42 / max(-dot(inn, n), 0.3);
  let r0 = length(s.uv);
  let on = old_smooth(1.12, 0.92, r0);
  let u = s.uv.x + dot(eu, inn) * k * on;
  let v = s.uv.y + dot(ev, inn) * k * on;
  let r = sqrt(u * u + v * v);
  let a = atan2(v, u);
  let fib = 0.55 * old_noise(vec3f(a * 14.0, r * 2.2, 1.0)) + 0.45 * old_noise(vec3f(a * 34.0, r * 4.0, 7.0));
  let rings = old_noise(vec3f(a * 3.0, r * 9.0, 4.0));
  var iris = m.refl * s.tone * (1.0 + 0.55 * fib + 0.25 * rings);
  iris *= mix(vec3f(1.0), vec3f(0.55, 0.48, 0.42), old_smooth(0.70, 0.98, r));
  var pu = r / (0.36 * m.nv) + 0.02 * fib;
  var grain = 0.0;
  if (m.vein == 1u) {
    pu = pow(pow(abs(u / (0.62 * max(m.nv, 0.3))), 3.0) + pow(abs((v - 0.02) / (0.30 * m.nv)), 3.0), 0.3333) + 0.05 * old_noise(vec3f(u * 9.0, v * 9.0, 2.0));
    let gu = u / 0.40;
    let gv = (v - 0.27 * m.nv) / 0.10;
    grain = old_smooth(0.10, 0.0, sqrt(gu * gu + gv * gv) - 0.9 + 0.2 * old_noise(vec3f(u * 16.0, v * 16.0, 5.0)));
  } else { iris = mix(iris, iris * vec3f(1.25, 1.12, 0.8), old_smooth(0.62, 0.45, r)); }
  var refl = mix(vec3f(0.0025, 0.003, 0.004), iris, old_smooth(0.96, 1.08, pu));
  refl = mix(refl, vec3f(0.012, 0.009, 0.007), grain * max(old_smooth(1.0, 1.05, pu), 0.55));
  refl = mix(refl, vec3f(0.010, 0.008, 0.007), old_smooth(0.90, 1.0, max(r0, r)));
  let white = mix(m.tran, vec3f(0.10, 0.045, 0.030), old_smooth(0.1, 0.7, old_noise(vec3f(a * 11.0, r0 * 3.0, 2.0)) * 0.7));
  refl = mix(refl, white, old_smooth(1.02, 1.22, r0));
  return Covered(n, 0.02, refl, 0.028, vec3f(0.0), vec3f(0.0));
}
// Bare hide: nose leather, lips, rims, pads. bump: size of its grain; spot: how wet.
fn bh_nose(s: Hide, m: OldMat, n0: vec3f, fp: f32) -> Covered {
  let p = s.q;
  let q = p / max(m.bump, 1e-4);
  let c = old_cells(0.83 * q.x + 0.55 * q.z + 0.31 * q.y, 0.55 * q.x - 0.80 * q.z + 0.72 * q.y);
  let near = old_smooth(m.bump * 0.9, m.bump * 0.15, fp);
  let e = vec3f(old_noise(q * 1.1), old_noise(q * 1.1 + vec3f(9.0, 3.0, 1.0)), old_noise(q * 1.1 + vec3f(2.0, 8.0, 5.0)));
  let fur = old_smooth(0.32, 0.0, c);
  let n = normalize(n0 + e * (near * (0.42 * fur + 0.10)));
  var refl = m.refl * s.tone * (1.0 - 0.45 * near * fur) * (1.0 + 0.22 * old_noise(p * 120.0));
  let wet = m.spot * old_sat(0.75 + 0.6 * old_noise(p * 150.0));
  refl *= 1.0 - 0.25 * wet;
  return Covered(n, m.rough * (1.0 - 0.72 * wet) + 0.16 * near * fur, refl, 0.030, m.tran * s.tone, vec3f(0.0));
}
// Horn, hoof, antler, claw: fibres along it, polish, dirt in the hollows. uv: along and round.
fn bh_nail(s: Hide, m: OldMat, n0: vec3f) -> Covered {
  let p = s.q;
  let g = 0.6 * old_noise(vec3f(s.uv.x * 160.0, s.uv.y * 5.0, 1.0)) + 0.4 * old_noise(vec3f(s.uv.x * 20.0, s.uv.y * 34.0, 4.0)) + 0.5 * old_noise(p * 260.0);
  let dirt = old_sat(m.moss * (0.5 + 0.9 * old_noise(p * 45.0)));
  let refl = mix(m.refl * s.tone * (1.0 + m.bump * g + 0.10 * old_noise(vec3f(s.uv.x * 7.0, s.uv.y * 60.0, 2.0))), vec3f(0.075, 0.055, 0.038), dirt);
  let e = vec3f(old_noise(p * 700.0), old_noise(p * 700.0 + vec3f(9.0, 3.0, 1.0)), old_noise(p * 700.0 + vec3f(2.0, 8.0, 5.0)));
  return Covered(normalize(n0 + e * (0.10 * m.bump)), clamp(m.rough + 0.2 * g * m.bump + 0.4 * dirt, 0.12, 1.0), refl, m.f0, m.tran * s.tone, vec3f(0.0));
}

// The coverings of the creature generator (makers/fauna/cast/core/creature-generator/src/pic.rs, `relief`): 0 bare, 1 fur, 2 scales, 3 plates, 4 down. Height, m, and tone at a place at rest; units finer than a pixel fade to
// their mean. The seeds of the units are this engine's: the generator's are numbers of 64 bits, which a shader has not.
fn bh_rnd(i: vec3i) -> vec4f {
  var h = (bitcast<u32>(i.x) * 0x8da6b343u) ^ (bitcast<u32>(i.y) * 0xd8163841u) ^ (bitcast<u32>(i.z) * 0xcb1ab31fu);
  h = (h ^ (h >> 15u)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12u)) * 0x297a2d39u;
  h ^= h >> 15u;
  let g = (h * 0x9E3779B1u) ^ (h >> 13u);
  return vec4f(f32(h & 1023u) / 1023.0, f32((h >> 10u) & 1023u) / 1023.0, f32((h >> 20u) & 1023u) / 1023.0, f32(g & 0xffffu) / 65535.0);
}
fn bh_units(p: vec3f) -> vec3f {
  let i = vec3i(floor(p));
  var a = 9.0;
  var b = 9.0;
  var id = 0.0;
  for (var c = 0; c < 27; c++) {
    let k = i + vec3i(c % 3 - 1, (c / 3) % 3 - 1, c / 9 - 1);
    let u = bh_rnd(k);
    let l = length(vec3f(k) + 0.15 + 0.7 * u.xyz - p);
    if (l < a) { b = a; a = l; id = u.w; } else if (l < b) { b = l; }
  }
  return vec3f(a, b, id);
}
fn bh_see(size: f32, px: f32) -> f32 { return old_smooth(1.2, 4.0, size / max(px, 1e-9)); }
fn bh_relief(q: vec3f, flow: vec3f, kind: u32, z: f32, deep: f32, px: f32) -> vec2f {
  let to = dot(q, flow);
  if (kind == 1u) {
    let p0 = q - flow * (to * (1.0 - 1.0 / 9.0));
    let w = old_noise(q * (0.5 / z)) - 0.5;
    let p = p0 + vec3f(w, -w, w) * (0.5 * z);
    let a = old_noise(p * (2.0 / z));
    let b = old_noise(p * (7.0 / z));
    let c = old_noise(p * (22.0 / z));
    let va = bh_see(z, px);
    let vb = bh_see(0.35 * z, px);
    let vc = bh_see(0.12 * z, px);
    return vec2f(deep * z * (0.35 * a * va + 0.26 * b * vb + 0.14 * c * vc), 1.0 + 0.16 * (a - 0.5) * va + 0.30 * (b - 0.5) * vb + 0.42 * (c - 0.5) * vc);
  }
  if (kind >= 2u) {
    var long = 1.0;
    if (kind == 4u) { long = 2.4; } else if (kind == 2u) { long = 1.35; }
    let p = q - flow * (to * (1.0 - 1.0 / long));
    let v = bh_see(z, px);
    let u = bh_units(p / z);
    let e = old_smooth(0.0, select(0.22, 0.10, kind == 3u), u.y - u.x);
    var dome = e * (1.0 - 0.55 * u.x * u.x);
    if (kind == 3u) { dome = 0.55 * e + 0.05 * sin(u.x * 26.0) * bh_see(0.12 * z, px); }
    let fine = old_noise(q * (9.0 / z)) * bh_see(0.1 * z, px);
    return vec2f(deep * z * (dome * v + 0.10 * fine), 1.0 + v * (0.38 * e - 0.30 + 0.24 * (u.z - 0.5)) + 0.12 * (fine - 0.5 * bh_see(0.1 * z, px)));
  }
  let p = q - flow * (to * (1.0 - 1.0 / 0.45));
  let ra = 1.0 - abs(2.0 * old_noise(p * (1.3 / z)) - 1.0);
  let rb = 1.0 - abs(2.0 * old_noise(p * (4.2 / z)) - 1.0);
  let a = ra * ra * bh_see(z, px);
  let b = rb * rb * bh_see(0.3 * z, px);
  let c = old_noise(q * (16.0 / z)) * bh_see(0.07 * z, px);
  return vec2f(-deep * z * (0.5 * a + 0.28 * b + 0.08 * c), 1.0 - 0.16 * a - 0.12 * b + 0.10 * c);
}
fn bh_bred(s: Hide, m: OldMat, d: vec3f, n0: vec3f, fp: f32) -> Covered {
  var n = n0;
  var col = m.refl * s.tone;
  var let_by = m.tran * s.tone;
  if (m.vein > 0u) {
    let z = m.nv * s.scaly;
    let e = max(0.06 * z, 0.7 * fp);
    let h = bh_relief(s.q, s.dir, m.vein - 1u, z, m.moss, fp);
    let l1 = length(s.r0);
    let l2 = length(s.r1);
    let g1 = (bh_relief(s.q + bh_unit(s.r0) * e, s.dir, m.vein - 1u, z, m.moss, fp).x - h.x) / e * l1;
    let g2 = (bh_relief(s.q + bh_unit(s.r1) * e, s.dir, m.vein - 1u, z, m.moss, fp).x - h.x) / e * l2;
    let a11 = dot(s.e0, s.e0);
    let a12 = dot(s.e0, s.e1);
    let a22 = dot(s.e1, s.e1);
    let det = a11 * a22 - a12 * a12;
    if (det > 1e-7 * a11 * a22) {
      var g = s.e0 * ((g1 * a22 - g2 * a12) / det) + s.e1 * ((g2 * a11 - g1 * a12) / det);
      g *= min(1.0, 1.6 / max(length(g), 1e-9));
      n = normalize(n - g);
      if (dot(n, d) > -0.02) { n = normalize(n - d * (dot(n, d) + 0.02)); }
    }
    col *= h.y;
    let_by *= h.y;
  }
  // Its shine as a power of the cosine, 6 + 60 g2, as a spread of slopes; old_matter's roughness is the root of that.
  let shine = 6.0 + 60.0 * m.rough * m.rough;
  return Covered(n, pow(2.0 / (shine + 2.0), 0.25), col, m.f0, let_by, vec3f(0.0));
}

// SWIMMERS (reef-life's sea.rs, `dress`): a base that reflects and two pigments that take light out, in three of its sixteen bands; scales as little mirrors. Row: 1 base, 4 and 7 pigments, 10 thin,
// 11 mirror, 12 rough, 13 front, 14 bump, 15 fine, 16 skin. tone: half the amounts of both pigments.
fn bh_scale_luck(x: f32, y: f32, s: u32) -> f32 {
  var h = (bitcast<u32>(i32(x)) * 0x8da6b343u) ^ (bitcast<u32>(i32(y)) * 0xd8163841u) ^ 0xcb1ab31fu ^ (s * 0x9E3779B1u);
  h = (h ^ (h >> 15u)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12u)) * 0x297a2d39u;
  return f32((h ^ (h >> 15u)) >> 8u) / 16777216.0;
}
fn bh_swims(s: Hide, o: u32, n0: vec3f, fp0: f32) -> Covered {
  let fp = fp0 * being_size;
  let p = s.q * being_size;
  let bump = old_f(o + 14u);
  let fine = old_f(o + 15u);
  let see = old_smooth(1.6, 0.35, fp * fine);
  var d1 = 2.0 * s.tone.x;
  var d2 = 2.0 * s.tone.y;
  var base = 1.0;
  var rough = old_f(o + 12u);
  var mir = old_f(o + 11u);
  var n = n0;
  if (u32(old_f(o + 16u)) == 1u) {
    let row = floor(s.uv.y);
    let x = s.uv.x + select(0.0, 0.5, (i32(row) & 1) == 0);
    let cx = floor(x);
    let f = vec2f(x - cx - 0.5, s.uv.y - row);
    let edge = sqrt(f.x * f.x * 3.2 + (f.y - 0.15) * (f.y - 0.15));
    let det = s.t0.x * s.t1.y - s.t1.x * s.t0.y;
    let a = bh_unit((s.e0 * s.t1.y - s.e1 * s.t0.y) * sign(det));
    let b = bh_unit((s.e1 * s.t0.x - s.e0 * s.t1.x) * sign(det));
    n = normalize(n + a * ((f.x * 0.30 + 0.10 * (bh_scale_luck(cx, row, 9u) - 0.5)) * see * bump) + b * (0.12 * (bh_scale_luck(cx, row, 5u) - 0.5) * see * bump));
    d2 += 0.35 * see * old_smooth(0.72, 0.95, edge);
    mir *= 1.0 - 0.5 * see * old_smooth(0.7, 0.95, edge);
    rough = min(rough + 0.10 * (1.0 - see), 1.0);
  } else {
    let q = p * fine;
    let g = old_fbm(q, 4);
    let e = vec3f(old_noise(q), old_noise(q + vec3f(31.3, 7.7, 3.1)), old_noise(q + vec3f(2.9, 18.1, 45.7)));
    n = normalize(n + e * (bump * see));
    d1 *= 1.0 + 0.30 * g * see + 0.20 * old_fbm(p * (fine * 0.09), 3);
    base = 1.0 + 0.10 * g * see;
  }
  let taken = max(d1, 0.0) * old_v(o + 4u) + max(d2, 0.0) * old_v(o + 7u);
  let half = old_f(o + 10u);
  let refl = min(old_v(o + 1u) * base, vec3f(0.92)) * exp(-taken) * (1.0 - half * 0.75) * (1.0 - min(mir, 0.95));
  // Its mirrors throw back what comes from all round: under water that is as good as pale.
  let cream = mir * (0.35 + 0.65 * exp(-(max(d1, 0.0) * 0.5 * old_v(o + 4u) + max(d2, 0.0) * old_v(o + 7u)))) * exp(-(max(d2, 0.0) * 0.6 * old_v(o + 7u)));
  return Covered(n, rough, refl + cream, old_f(o + 13u), half * exp(-0.75 * taken), vec3f(0.0));
}

// LIFE OF THE AIR (cloud-life/draw/src/stuff.rs and herd.rs): pigments and scattering in a thin sheet, pattern, veins, wrinkles, guests' crust, thin-film gloss, own light. Three of its eight colours.
// Two rows of numbers (aloft.ts): 1 scat, 2 base, 5 mark, 8 rib, 9 gloss, 10 rough, 11 film, 12 spot, 15 band, 17 counter, 18 vein; then 0 fold, 2 crust, 5 scar, 6 glow, 9 glows, 10 seed.
var<private> being_size: f32 = 1.0;
// Two-stream sheet: s scattering depth, a absorbing depth; thrown back, let through, straight through.
fn bh_sheet(s: f32, a: f32) -> vec3f {
  let k = 1.7 * a;
  let sc = 0.75 * s;
  let c = exp(-(a + s));
  if (k < 1e-5) { let r = sc / (1.0 + sc); return vec3f(r, max(1.0 - r - c, 0.0), c); }
  let g = sqrt(k * (k + 2.0 * sc));
  let x = min(g, 40.0);
  let a0 = (k + sc) / max(sc, 1e-6);
  let b0 = g / max(sc, 1e-6);
  let e = exp(-2.0 * x);
  let dd = a0 * 0.5 * (1.0 - e) + b0 * 0.5 * (1.0 + e);
  return vec3f(0.5 * (1.0 - e) / dd, max(b0 * exp(-x) / dd - c, 0.0), c);
}
fn bh_seeds(p: vec3f) -> vec3f {
  let i = floor(p);
  var a = 9.0;
  var b = 9.0;
  var id = 0.0;
  for (var q = 0; q < 27; q++) {
    let c = i + vec3f(f32(q % 3 - 1), f32((q / 3) % 3 - 1), f32(q / 9 - 1));
    let o = c + 0.5 + 0.49 * vec3f(old_noise(vec3f(c.x * 1.31 + 0.3, c.y * 1.73 - 0.3, c.z * 1.17 + 0.5)), old_noise(vec3f(c.x * 1.31 + 7.7, c.y * 1.73 - 7.7, c.z * 1.17 + 0.5)), old_noise(vec3f(c.x * 1.31 + 13.1, c.y * 1.73 - 13.1, c.z * 1.17 + 0.5)));
    let l = length(o - p);
    if (l < a) { b = a; a = l; id = 0.5 + 0.49 * old_noise(vec3f(c.x * 1.31 + 23.9, c.y * 1.73 - 23.9, c.z * 1.17 + 0.5)); } else if (l < b) { b = l; }
  }
  return vec3f(a, b, id);
}
fn bh_ridge(p: vec3f) -> f32 { return 1.0 - min(abs(2.0 * old_noise(p)), 1.0); }
fn bh_crusted(o: u32, q: vec3f, u: f32) -> f32 {
  let c = old_v(o + 22u);
  if (c.y <= 0.0) { return 0.0; }
  let big = old_fbm(q / (c.x * 26.0) + vec3f(old_f(o + 30u), 1.0, 2.0), 4);
  return old_smooth(0.35 - 0.7 * c.y, 0.42 - 0.7 * c.y, big + 0.6 * (old_smooth(c.z - 0.12, c.z + 0.2, u) - 1.0));
}
// Sizes of the two smallest patterns of a hide, tiles and pores, m.
fn bh_tiles(o: u32) -> vec2f { let f = max(old_f(o + 20u), 0.02); return vec2f(f / 40.0, f / 420.0); }
// Height of folds and grain over the sheet, m.
fn bh_folds(o: u32, q: vec3f, uv: vec2f, slack: f32, fp: f32) -> f32 {
  var l = max(old_f(o + 20u), 1e-4);
  var a = old_f(o + 21u) * l * (0.35 + 1.3 * slack);
  let s = old_f(o + 30u) * 1.37;
  var h = 0.0;
  for (var n = 0; n < 9; n++) {
    let k = 1.0 - old_smooth(0.08, 0.3, fp / l);
    if (k <= 0.0) { break; }
    var st = q / l;
    if (n < 3) { st.x /= 2.6; }
    let w = old_noise(st + vec3f(s, 0.0, f32(n) * 3.1));
    var e = 0.8 * w;
    if (n < 4) { let z = 1.0 - abs(w); e = w - 0.5 * z * z * z * z; }
    h += k * a * e;
    l *= 0.41;
    a *= select(0.27, 0.36, n < 2);
  }
  let c = old_v(o + 22u);
  if (c.y > 0.0 && fp < 0.5 * c.x) {
    let d = bh_seeds(q / c.x);
    h += (1.0 - old_smooth(0.12, 0.5, fp / c.x)) * bh_crusted(o, q, uv.x) * c.x * 0.45 * (old_sat(1.0 - 1.5 * d.x) + 0.35 * old_sat((d.y - d.x) * 3.0) * d.z);
  }
  var tiles = bh_tiles(o);
  for (var i = 0; i < 2; i++) {
    let t = tiles[i];
    let on = 1.0 - old_smooth(0.1, 0.4, fp / t);
    if (on > 0.0) { let d = bh_seeds(vec3f(q.x / 1.6, q.y, q.z) / t); h += on * t * (0.13 * old_smooth(0.0, 0.28, d.y - d.x) + 0.10 * d.z * old_sat(1.0 - d.x)); }
  }
  return h;
}
fn bh_aloft(s0: Hide, o: u32, d: vec3f, n0: vec3f, fp0: f32) -> Matter {
  let z = being_size;
  let fp = fp0 * z;
  let q = s0.q * z;
  let uv = s0.uv;
  let rib = s0.scaly;
  let fold = vec2f(old_f(o + 20u), old_f(o + 21u));
  let crust = old_v(o + 22u);
  let seed = old_f(o + 30u);
  let e1 = s0.e0 * z;
  let e2 = s0.e1 * z;
  let gn0 = bh_unit(cross(e1, e2));
  let gn = select(gn0, -gn0, dot(gn0, d) > 0.0);
  var n = n0;
  if (fold.y > 0.0 && fp < max(fold.x, crust.x)) {
    let t1 = bh_unit(e1);
    let t2 = cross(gn0, t1);
    var g1 = s0.r0 * z / max(length(e1), 1e-9);
    let y2 = dot(e2, t2);
    var g2 = (s0.r1 * z - g1 * dot(e2, t1)) / select(y2, 1e-9, abs(y2) < 1e-9);
    g1 *= min(1.0, 3.0 / max(length(g1), 1e-9));
    g2 *= min(1.0, 3.0 / max(length(g2), 1e-9));
    let st = max(max(0.4 * fp, 1e-4 * fold.x), 3e-4);
    let h0 = bh_folds(o, q, uv, s0.plate, fp);
    let a = (bh_folds(o, q + g1 * st, uv, s0.plate, fp) - h0) / st;
    let b = (bh_folds(o, q + g2 * st, uv, s0.plate, fp) - h0) / st;
    // The sheet's own outside: seen from within its folds are hollows.
    let up = select(1.0, -1.0, dot(n0, gn0) < 0.0);
    n = normalize(n0 - up * (t1 * (0.8 * a / (1.0 + 1.2 * abs(a))) + t2 * (0.8 * b / (1.0 + 1.2 * abs(b)))));
  }
  let sd = vec3f(seed * 0.77, seed * 0.31, 4.4);
  var mk = 0.0;
  let sp = old_v(o + 12u);
  if (sp.y > 0.0) {
    let k = 1.0 - old_smooth(0.5, 1.6, fp / sp.x);
    let w = vec3f(old_noise(q * (0.6 / sp.x)), old_noise(q * (0.6 / sp.x) + vec3f(5.2, 1.3, 9.1)), 0.0) * 0.55;
    let c = bh_seeds(q / sp.x + w + sd);
    let r = sp.y * (0.45 + 0.75 * c.z);
    let soft = max(sp.z, 0.02);
    mk = k * (1.0 - old_smooth(r - soft, r + soft, c.x)) * old_smooth(0.0, 0.2, c.y - c.x) + (1.0 - k) * min(0.9 * sp.y * sp.y, 1.0);
  }
  let band = vec2f(old_f(o + 15u), old_f(o + 16u));
  if (band.y > 0.0) {
    let x = uv.x * band.x + 0.35 * old_noise(vec3f(uv.x * 5.0, cos(uv.y * 6.2831853) * 1.5, sin(uv.y * 6.2831853) * 1.5) + sd);
    mk = max(mk, old_smooth(0.42, 0.58, 0.5 + 0.5 * sin(x * 6.2831853)) * band.y);
  }
  var ink = 1.0 + 0.22 * old_fbm(q * (0.5 / max(sp.x, fold.x * 6.0)) + sd, 4) + old_f(o + 17u) * (uv.x - 0.5) * 1.6;
  var thick = 1.0 + (old_f(o + 8u) - 1.0) * rib;
  let vein = vec2f(old_f(o + 18u), old_f(o + 19u));
  if (vein.y > 0.0) {
    let k = 1.0 - old_smooth(0.15, 0.5, fp / vein.x);
    if (k > 0.0) {
      let v = q / vein.x;
      let w = vec3f(old_noise(v * 1.3), old_noise(v * 1.3 + vec3f(3.0, 8.0, 1.0)), old_noise(v * 1.3 + vec3f(9.0, 2.0, 5.0))) * 0.4;
      let a = pow(bh_ridge(v + w + sd), 14.0) + 0.55 * pow(bh_ridge(v * 2.7 + w * 2.0 + sd), 16.0) + 0.3 * pow(bh_ridge(v * 6.5 + w * 3.0 + sd), 16.0);
      thick += k * vein.y * min(a, 1.4);
      mk = max(mk, k * 0.7 * min(a, 1.0) * old_sat(vein.y));
    }
  }
  let scar = old_f(o + 25u);
  if (scar > 0.0) {
    let l = 9.0 * max(fold.x, 0.02);
    let a = pow(bh_ridge(vec3f(q.x / 7.0, q.y, q.z) / l + sd * 3.0), 40.0) * old_smooth(0.1, 0.4, old_noise(q * (0.12 / l) + sd));
    thick += scar * a;
    ink *= 1.0 - 0.7 * a * old_sat(scar);
  }
  var tiles = bh_tiles(o);
  for (var i = 0; i < 2; i++) {
    let t = tiles[i];
    let on = 1.0 - old_smooth(0.1, 0.4, fp / t);
    if (on > 0.0) { let c = bh_seeds(vec3f(q.x / 1.6, q.y, q.z) / t); ink *= 1.0 + on * (0.5 * (c.z - 0.5) + 0.35 * (1.0 - old_smooth(0.0, 0.16, c.y - c.x))); thick *= 1.0 + on * 0.22 * (c.z - 0.5); }
  }
  let cr = bh_crusted(o, q, uv.x);
  var scat = old_f(o + 1u) * thick;
  let gloss = old_f(o + 9u);
  let slant = 1.0 / max(abs(dot(d, gn)), 0.22);
  var spread = 1.0;
  if (cr > 0.0) { scat += 2.6 * cr; if (crust.x > fp) { let c = bh_seeds(q / crust.x); spread = 0.55 + 0.9 * c.z + 0.5 * old_sat(1.0 - 2.0 * c.x); } }
  let base = old_v(o + 2u);
  let mark = old_v(o + 5u);
  var refl = vec3f(0.0);
  var tran = vec3f(0.0);
  for (var b = 0; b < 3; b++) {
    let a = (base[b] * max(ink, 0.1) + mark[b] * mk) * thick * (1.0 - 0.35 * cr) + cr * (0.22 + 0.5 * mark[b] + 0.25 * base[b]) * spread;
    let l = bh_sheet(scat, a);
    let clear = pow(l.z, slant);
    refl[b] = l.x * (1.0 - gloss * 0.5);
    // What goes straight through would show what is behind; a drawn surface has only one thing at a point, so it goes with the soft share.
    tran[b] = l.y + 0.5 * (l.z - clear) + clear;
  }
  var lit = 1.0;
  switch u32(old_f(o + 29u)) { case 1u: { lit = rib; } case 2u: { lit = mk; } case 3u: { lit = old_smooth(0.80, 1.0, uv.x); } default: {} }
  // A clear layer of index 1.5 on wet tissue; `film` nm thick gives interference.
  var front = 0.045;
  let film = old_f(o + 11u);
  if (film > 0.0) { let ph = 18.849556 * film * 1e-3 * sqrt(1.0 - (1.0 - 0.8) / 2.25) / 0.55; front *= 2.6 * (0.5 - 0.5 * cos(ph)); }
  return bh_out(Covered(n, max(old_f(o + 10u), 0.02), refl, front * gloss * (1.0 - 0.8 * cr), tran, vec3f(0.0)), n0, old_v(o + 26u) * lit);
}

// AN EYE: a clear, wet front over an iris that lies deeper. The ray is bent by the cornea and meets the iris plane; the pupil is a slit, a round or a bar by one number.
fn bh_eye(h: Hide, d: vec3f, n: vec3f, iris1: vec3f, iris2: vec3f, slit: f32, spot: f32) -> Covered {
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
  let edge = open * (1.0 + 0.05 * old_noise(vec3f(py * 30.0, pz * 30.0, 1.0)));
  let ang = atan2(pz, py);
  let fib = 0.5 + 0.5 * old_noise(vec3f(ang * 13.0, q * 2.2, 3.0)) * 0.8 + 0.3 * old_noise(vec3f(ang * 41.0, q * 5.0, 6.0));
  let ringy = old_smooth(open, open + 0.30, q);
  var iris = mix(iris2, iris1, clamp(0.15 + ringy * 0.9, 0.0, 1.0)) * (0.22 + 0.62 * fib);
  iris *= 1.0 - 0.80 * old_smooth(0.82, 1.0, q);
  iris *= 0.55 + 0.45 * old_smooth(-0.85, 0.3, -pz);   // the lid's shade
  var o = mix(iris, vec3f(0.004, 0.004, 0.005), old_smooth(edge + 0.035, edge - 0.02, pr));
  let white = old_smooth(0.94, 1.05, r / 0.86);
  o = mix(o, vec3f(0.16, 0.11, 0.09) * (0.8 + 0.4 * old_noise(vec3f(y * 9.0, z * 9.0, 2.0))), white);
  let m = bh_unit(n + (sy * old_noise(vec3f(y * 4.0, z * 4.0, 1.0)) + sz * old_noise(vec3f(y * 4.0, z * 4.0, 5.0))) * 0.012);
  return Covered(m, 0.10 + 0.10 * white, max(o, vec3f(0.0)), 0.03, vec3f(0.0), vec3f(0.0));
}

// WHAT A JOB MADE (words.ts). Sixteen words in front: frames, bones, then where the corners, the triangles, the materials and the strands or scales begin, all counted from the first
// word; how many there are, how many go to one piece of the thing; and for strands the corner and width of their box, the longest step and the widest root.
const BEING_HEAD = 16u;
const BEING_CORNER = 17u;
const BEING_ROW = 20u;
const BEING_STRAND = 9u;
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
  across = select(bh_side(ax), bh_unit(across), length(across) > 1e-9);
  var wide = BEING_WIDE;
  let o = first + pool[first + 5u] + BEING_STRAND * (id / 3u);
  var share = wide[id % 3u + far];
  // Pelts say how wide each hair is at its tip.
  if (pool[first + 4u] > 0u) { let u = f32(id % 3u + far) / 3.0; share = 1.0 + (f32(pool[o + 8u] & 255u) / 255.0 - 1.0) * u * sqrt(u); }
  let w = bh_f(first + 13u) * f32((pool[o + 1u] >> 16u) & 255u) / 255.0 * share;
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
  if (u < 0.45) { full = mix(0.62, 1.0, old_smooth(0.0, 0.45, u)); }
  var rag = z.rag;
  let y = v * 0.56 * z.wide * full * rag[a];
  let h = -0.05 * z.wide + (z.lift + 0.05 * z.wide) * old_smooth(0.0, 0.9, u) + 0.05 * z.wide * (1.0 - v * v) - y * y / (2.0 * z.radius) - 0.02 * z.wide * v * v;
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

fn bh_out(l: Covered, plain: vec3f, glow: vec3f) -> Matter {
  tissue.soft = l.soft;
  tissue.front = l.front;
  tissue.plain = plain;
  tissue.strand = vec3f(0.0);
  tissue.film.w = 0.0;
  maker_through = old_bands(l.tran);
  maker_glow = select(vec3f(0.0), old_bands(glow) * planck(8.6609) * (OLD_SUN_OMEGA * 0.959 / OLD_SUN), any(glow > vec3f(0.0)));
  let all_three = l.refl.r + l.refl.g + l.refl.b;
  let most = max(all_three, 1.0);
  // The makers count roughness as its square root.
  return Matter(OLD_COLOURS, vec4f(l.refl, max(1.0 - all_three, 0.0)) / most, l.n, max(l.rough * l.rough, 0.02), 0.0, most, 1.0, 0.0, NO_ROW, 0.0, 0.0, NO_ROW, vec2f(0.0));
}
// A body before its job is done: the mean colour of its coat.
fn being_plain(c: vec3f, n: vec3f) -> Matter { return bh_out(Covered(n, 0.7, c, 0.03, vec3f(0.0), vec3f(0.0)), n, vec3f(0.0)); }

// A hair of a pelt, by what is in it: two pigments at four points along it, and mud. Its mean colour for the light from all sides; `fur_light` for suns. narrow: pixels over its width.
fn bh_pelt(m: OldMat, o: u32, k: u32, h: Hit, n: vec3f, ax: vec3f, narrow: f32) -> Matter {
  let eu = unpack4x8unorm(pool[o + 5u]);
  let ph = pool[o + 6u];
  let t = clamp(h.uv.x, 0.0, 1.0);
  let two = (vec2u(ph >> (8u * k), ph >> (8u * k + 8u)) & vec2u(255u));
  let red = mix(f32(two.x & 240u), f32(two.y & 240u), t) / 255.0;
  let mud = mix(f32(two.x & 15u), f32(two.y & 15u), t) * 17.0 / 255.0;
  let dark = mix(eu[k], eu[k + 1u], t);
  let wet = m.spot;
  let takes = (vec3f(0.419, 0.697, 1.37) * (8.0 * dark * dark) + vec3f(0.187, 0.40, 1.05) * (8.0 * red * red)) * (1.0 + 0.35 * wet) + vec3f(0.55, 0.80, 1.25) * (mud * 1.6);
  let a = 0.9 * takes;
  let mean = max(1.0 + a - sqrt(a * a + 2.0 * a), vec3f(0.0));
  let made = bh_out(Covered(n, 1.0, mean, 0.0, vec3f(0.0), vec3f(0.0)), n, vec3f(0.0));
  // Hairs finer than a pixel answer as the mean of many: the same light, spread wider, instead of sparks.
  let fine = old_smooth(1.3, 0.3, 1.0 / max(narrow, 1e-6));
  tissue.strand = ax;
  tissue.takes = takes;
  tissue.spread = vec4f(min(min(m.rough + 0.35 * mud, 0.9) + 0.16 * fine, 0.95), min(min(m.nv + 0.35 * mud, 0.9) + 0.24 * fine, 0.95), m.f0, m.bump * (1.0 - 0.5 * wet));
  tissue.film = vec4f(0.045 * (1.0 - wet), wet, -clamp(h.uv.y, -0.97, 0.97), 1.0);
  tissue.colours = mat3x3f(substance_row(OLD_COLOURS.x).sent, substance_row(OLD_COLOURS.y).sent, substance_row(OLD_COLOURS.z).sent);
  return made;
}

// GRAZERS (animals, earth-cousins; its tracer's kind 6): an eye with a level slit of a pupil, radial threads, the dark white of the eye at its rim.
fn bh_slit(m: OldMat, uv: vec2f, n: vec3f) -> Covered {
  let r = length(uv);
  let pu = pow(pow(abs(uv.x) / 0.44, 4.0) + pow(abs(uv.y) / 0.25, 4.0), 0.25);
  let th = old_noise(vec3f(atan2(uv.y, uv.x) * 9.0, r * 3.0, 1.0)) * 0.35;
  var refl = m.refl * (1.0 + th) * (1.0 - 0.6 * old_smooth(0.52, 0.70, r));
  refl = mix(vec3f(0.004, 0.0045, 0.006), refl, old_smooth(0.92, 1.12, pu));
  refl = mix(refl, vec3f(0.05, 0.035, 0.028), old_smooth(0.74, 0.84, r));
  return Covered(n, m.rough, refl, m.f0, vec3f(0.0), vec3f(0.0));
}
// Their bare wet nose (kind 7): small rounded plates with furrows between.
fn bh_wet_nose(m: OldMat, p: vec3f, n: vec3f) -> Covered {
  let q = p * 520.0;
  let w = vec2f(old_noise(q * 0.31), old_noise(q * 0.31 + vec3f(7.0, 1.0, 3.0)));
  let c = old_cells(0.83 * q.x + 0.55 * q.z + 0.3 * q.y + 1.3 * w.x, 0.55 * q.x - 0.83 * q.z + 0.6 * q.y + 1.3 * w.y);
  let e = vec3f(old_noise(q), old_noise(q + vec3f(9.0, 3.0, 1.0)), old_noise(q + vec3f(2.0, 8.0, 5.0)));
  return Covered(normalize(n + e * (0.22 * old_smooth(0.35, 0.0, c) + 0.05)), m.rough + 0.25 * old_smooth(0.25, 0.0, c), m.refl * (0.6 + 0.6 * old_sat(c * 2.0)), m.f0, vec3f(0.0), vec3f(0.0));
}
// HERRING, WHALE (animals of cloud/earth-animals; its tracer's kinds 11, 10, 12 are 62, 63, 64 here). Silver: refl dark back, tran pale belly, f0 share its mirrors send back, bump size of a scale. Under the
// skin stand stacks of clear plates; they stand upright even where the side slopes. The mirrors' faint colour goes into what is sent back, for a front here has none.
fn bh_lid(z: f32) -> f32 { return 0.207 - select(13.0, 7.0, z > -0.012) * (z + 0.012) * (z + 0.012) - select(0.0, 0.5 * (-0.050 - z), z < -0.050) + 0.0022 * old_noise(vec3f(z * 70.0, 3.0, 1.0)); }
fn bh_gape(x: f32) -> f32 { return 0.013 - 0.52 * x - 0.6 * x * x; }
// Relief of the head: gill cover, cheek, jaw over the slit of the mouth; heights in body lengths.
fn bh_face(x: f32, z: f32) -> f32 {
  let c = x - bh_lid(z);
  var t = 0.0032 * old_smooth(0.0022, -0.0012, c) - 0.0012 * old_smooth(-0.001, 0.004, c) * old_smooth(0.016, 0.004, c);
  let k = x - (0.146 - 11.0 * (z + 0.008) * (z + 0.008));
  t += 0.0011 * old_smooth(0.0016, -0.0016, k) * old_smooth(-0.10, -0.06, z) * old_smooth(0.055, 0.035, z);
  let s1 = z + 0.040 + 0.35 * (x - 0.175);
  t -= 0.0010 * old_smooth(0.0018, 0.0, abs(s1)) * old_smooth(0.0, 0.008, k) * old_smooth(0.0, -0.004, c);
  let an = atan2(z - 0.012, x - 0.128);
  t += 0.00020 * sin(an * 26.0 + 2.0 * old_noise(vec3f(an * 5.0, 1.0, 2.0))) * old_smooth(0.004, 0.02, k) * old_smooth(0.0, -0.01, c);
  let j = z - bh_gape(x);
  let on = old_smooth(0.0, 0.004, x) * old_smooth(0.060, 0.054, x);
  t -= 0.0030 * old_smooth(0.0016, 0.0, abs(j + 0.0004)) * on;
  return t + 0.0014 * old_smooth(0.0, 0.0012, j) * old_smooth(0.0125, 0.0100, j - 0.10 * x) * old_smooth(0.010, 0.020, x) * old_smooth(0.066, 0.058, x);
}
fn bh_silver(m: OldMat, uv: vec2f, d: vec3f, n0: vec3f, fp: f32) -> Covered {
  let x = uv.x;
  let h = uv.y;
  // Tail toward -x, up +z on its own axes.
  let up = vec3f(0.0, 0.0, 1.0);
  let z = h * 0.092;
  let px = fp / 0.24;
  let near = old_smooth(m.bump * 0.5, m.bump * 0.06, px);
  let g = old_noise(vec3f(x * 14.0, h * 3.0, 2.0)) * 0.07 + old_noise(vec3f(x * 60.0, h * 9.0, 4.0)) * 0.05;
  let lid = bh_lid(z);
  let gape = bh_gape(x);
  let head = old_smooth(0.003, -0.001, x - lid);
  let e = max(0.0006, px * 0.7);
  let fade = old_smooth(0.006, 0.0015, px);
  let hx = (bh_face(x + e, z) - bh_face(x - e, z)) / (2.0 * e);
  let hz = (bh_face(x, z + e) - bh_face(x, z - e)) / (2.0 * e);
  let slit = old_smooth(0.0028, 0.0004, abs(z - gape)) * old_smooth(0.0, 0.003, x) * old_smooth(0.054, 0.040, x);
  let gap = old_smooth(0.0050, 0.0010, abs(x - lid - 0.0022)) * old_smooth(0.085, 0.055, abs(z));
  // Scales lie like tiles: each free edge a crescent over the next.
  let a = x / m.bump;
  let b = z / (m.bump * 0.52);
  let jb = round(b);
  var best = vec4f(1e9, 0.0, 0.0, 0.0);
  var bow = 0.0;
  for (var c = -1; c < 2; c++) {
    let j = jb + f32(c);
    let o = 0.5 * f32(((i32(j) % 2) + 2) % 2);
    for (var u = -1; u < 2; u++) {
      let i = floor(a - o) + f32(u);
      let dx = a - o - i;
      let dy = (b - j) / 1.05;
      let l = sqrt(dx * dx * 0.90 + dy * dy);
      if (l < 1.02 && dx > -0.35 && i + o < best.x) { best = vec4f(i + o, i, j, l); bow = dy; }
    }
  }
  let id = vec3f(best.y * 0.731 + 0.5, best.z * 1.317 + 0.5, 3.0);
  let r1 = old_noise(id);
  let r2 = old_noise(id + vec3f(17.0, 3.0, 1.0));
  let r3 = old_noise(id + vec3f(5.0, 29.0, 7.0));
  let body = 1.0 - head;
  let rim = old_smooth(0.84, 0.99, best.w) * body;
  let back = old_smooth(0.30, 0.66, h + g + 0.10 * rim * near);
  let low = old_smooth(-0.55, -1.0, h);
  let side = normalize(n0 - up * (dot(n0, up) * 0.66 * (1.0 - back) * (1.0 - 0.5 * low)));
  let along = bh_unit(vec3f(-1.0, 0.0, 0.0) + side * side.x);
  let row = old_noise(vec3f(x * 9.0, z * 160.0, 7.0));
  let k = 0.095 * near + 0.030;
  let n = normalize(side - along * clamp(hx * 0.55 * fade, -0.9, 0.9) - up * clamp(hz * 0.55 * fade, -0.9, 0.9) + along * (body * (k * r1 + 0.05 * rim * near)) + up * (body * (0.8 * k * r2 + 0.05 * row - 0.05 * bow * near))
    + (along * old_noise(vec3f(x * 38.0, z * 60.0, 1.0)) + up * old_noise(vec3f(x * 38.0, z * 60.0, 5.0))) * (0.05 * head) - along * (0.09 * head * old_smooth(0.13, 0.18, x)) + along * (0.05 * head));
  let rough = mix(0.12 + 0.05 * (1.0 - near), 0.34, back);
  // Thin film: many plate sizes give silver, a lean toward one size the faint blue, rose and gold.
  let c = max(abs(dot(n, d)), 0.05);
  let ct = sqrt(1.0 - (1.0 - c * c) / 1.77);
  let film = 0.5 - 0.5 * cos(12.566 * 1.83 * (92.0 + 9.0 * r3 * near + 11.0 * old_noise(vec3f(x * 5.0, h * 2.2, 8.0)) + 26.0 * back) * ct / vec3f(610.0, 550.0, 465.0));
  let gilt = mix(vec3f(0.97), film * 1.25 + 0.10, 0.36 + 0.40 * back);
  let shut = 1.0 - 0.88 * max(gap * (0.24 + 0.34 * old_noise(vec3f(z * 40.0, 1.0, 1.0))), slit);
  let f0 = m.f0 * (1.0 - 0.82 * back) * (1.0 - 0.30 * low) * (1.0 - 0.22 * rim * near) * (1.0 + 0.10 * head) * shut;
  let refl = mix(mix(vec3f(0.20, 0.21, 0.20), m.tran, low * 0.8), m.refl * (1.0 + 0.5 * r1 * near), back) * (1.0 - 0.45 * rim * near * (0.2 + back)) * shut * (1.0 - f0);
  let even = dot(gilt, vec3f(1.0 / 3.0));
  return Covered(n, rough, max(refl + (gilt - even) * f0, vec3f(0.0)), f0 * even, vec3f(0.0), vec3f(0.0));
}
fn bh_fin(m: OldMat, uv: vec2f, n: vec3f) -> Covered {
  let q = uv.x * 17.0;
  let k = q + 0.25 * max(uv.y - 0.4, 0.0) * f32((i32(floor(q)) & 1) * 2 - 1);
  let f = abs(fract(k) - 0.5) * 2.0;
  let ray = old_smooth(0.80, 0.55, f) * (0.75 + 0.25 * sin(uv.y * 60.0));
  let edge = old_smooth(0.55, 0.95, uv.y + 0.10 * old_noise(vec3f(uv.x * 9.0, uv.y * 6.0, 3.0)));
  return Covered(n, m.rough, m.refl * (0.7 + 1.8 * ray) * (1.0 - 0.35 * edge), m.f0, m.tran * (0.62 - 0.30 * ray) * (1.0 - 0.42 * edge), vec3f(0.0));
}
fn bh_fish_eye(m: OldMat, uv: vec2f, n: vec3f) -> Covered {
  let u = uv.x;
  let v = uv.y;
  let r = length(uv);
  let w = old_smooth(0.54, 0.57, sqrt(u * u * 0.92 + v * v) + 0.02 * u);
  let t = old_noise(vec3f(atan2(v, u) * 5.0, r * 7.0, 1.0));
  let refl = mix(vec3f(0.002), m.refl * (0.62 + 0.25 * t) * (1.0 - 0.75 * old_smooth(-0.15, 0.55, v)), w) * (1.0 - 0.75 * old_smooth(0.90, 0.98, r));
  return Covered(n, 0.05 + 0.20 * w, refl, 0.03 + 0.50 * w * (1.0 - old_smooth(0.80, 0.95, r)) * (1.0 - 0.6 * old_smooth(-0.1, 0.6, v)), vec3f(0.0), vec3f(0.0));
}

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
    if (pool[first + 4u] > 0u) { return bh_pelt(old_mat(first + pool[first + 4u] + BEING_ROW * ((pool[o + 8u] >> 8u) & 255u)), o, k, h, n, ax, 0.5 * fp / max(bh_f(first + 13u) * f32((pool[o + 1u] >> 16u) & 255u) / 255.0, 1e-9)); }
    let code = mix(unpack4x8unorm(pool[o + 5u]).xyz, unpack4x8unorm(pool[o + 6u]).xyz, (f32(k) + clamp(h.uv.x, 0.0, 1.0)) / 3.0);
    let m = bh_out(Covered(n, 0.4, code * code, 0.045, vec3f(0.0), vec3f(0.0)), n, vec3f(0.0));
    tissue.strand = ax;
    return m;
  }
  let w = vec3f(1.0 - h.uv.x - h.uv.y, h.uv);
  // Seen from behind, a skin is the same skin.
  let n = select(n0, -n0, dot(n0, d) > 0.0);
  var s: Hide;
  var p: array<vec3f, 3>;
  var q: array<vec3f, 3>;
  var t2: array<vec2f, 3>;
  var m = first + pool[first + 4u];
  if (it.mesh == 2u) {
    let z = bh_plate(first, id / 60u, now);
    for (var k = 0u; k < 3u; k++) {
      let c = bh_plate_corner(id % 60u, k);
      let u = f32(c.x) / 5.0;
      let tip = z.clear * old_smooth(0.55, 1.0, u);
      p[k] = bh_carried(z.bones, bh_plate_at(z, c.x, c.y), z.n).p;
      q[k] = z.q + z.d * ((u - 0.4) * z.long) + z.s * ((f32(c.y) / 6.0 - 0.5) * z.wide);
      s.q += w[k] * q[k];
      s.thin += w[k] * 0.5 * tip;
      s.col += w[k] * sqrt(mix(z.base, vec3f(0.5), 0.35 * tip) * (0.72 + 0.28 * old_smooth(0.0, 0.6, u)));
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
      t2[k] = vec2f(bh_f(o + 14u), bh_f(o + 15u));
      s.uv += w[k] * t2[k];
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
  s.t0 = t2[1] - t2[0]; s.t1 = t2[2] - t2[0];
  let x = old_mat(m);
  switch x.kind {
    case 9u: { return bh_out(bh_hide(s, Stuff(x.refl, x.tran, x.nv, x.bump, x.spot, x.lichen, x.moss, 0.0, 0.0), n, fp), n, vec3f(0.0)); }
    case 10u: { return bh_out(bh_eye(s, d, n, x.refl, x.tran, x.nv, x.spot), n, vec3f(0.0)); }
    case 12u: { return bh_out(bh_hide(s, Stuff(x.refl, x.tran, x.nv, x.bump, x.spot, x.lichen, x.moss, f32(x.vein), 1.0), n, fp), n, vec3f(0.0)); }
    case 41u: { return bh_out(bh_pupil(s, x, d, n), n, vec3f(0.0)); }
    case 42u: { return bh_out(bh_nose(s, x, n, fp), n, vec3f(0.0)); }
    case 43u: { return bh_out(bh_nail(s, x, n), n, vec3f(0.0)); }
    case 65u: { return bh_out(bh_slit(x, s.uv, n), n, vec3f(0.0)); }
    case 66u: { return bh_out(bh_wet_nose(x, s.q * being_size, n), n, vec3f(0.0)); }
    case 62u: { return bh_out(bh_silver(x, s.uv, d, n, fp), n, vec3f(0.0)); }
    case 63u: { return bh_out(bh_fin(x, s.uv, n), n, vec3f(0.0)); }
    case 64u: { return bh_out(bh_fish_eye(x, s.uv, n), n, vec3f(0.0)); }
    case 61u: { return bh_out(bh_swims(s, m, n, fp), n, vec3f(0.0)); }
    case 60u: { return bh_aloft(s, m, d, n, fp); }
    case 50u: { return bh_out(bh_bred(s, x, d, n, fp), n, vec3f(0.0)); }
    case 13u: { return bh_out(bh_cover(s, x.refl, x.bump, x.lichen, n, fp), n, x.emit * s.tone); }
    // Leaves, lamps, quills and plain things: the laid scenes' text.
    default: {
      let o = old_dress(x, s.tone, s.open, s.uv, s.q, n, fp);
      return bh_out(Covered(o.n, o.rough, o.refl, x.f0, o.tran, vec3f(0.0)), n, x.emit * s.tone);
    }
  }
}
