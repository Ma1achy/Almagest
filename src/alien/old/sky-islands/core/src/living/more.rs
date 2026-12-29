// What imagined worlds add to the same tracer: light that things give off, fog and falling water met on the way, rock with beds and joints asked in space, a night sky.
// All of it arrives in an optional tail of the scene file. Without the tail nothing here is ever called, and every picture stays as it was.
use crate::m::*;
#[derive(Clone, Copy)] pub struct Lamp { pub p: V, pub r: f32, /** radiant intensity, three bands */ pub i: V }
#[derive(Clone, Copy)] pub struct Fog { pub kind: u32, pub c: V, pub r: V, pub dens: f32, pub size: f32, pub seed: f32, pub q: [f32; 6] }
pub struct More { /** light given off by a square metre of each material, per steradian; true when lamps already stand for it */ pub emit: Vec<(V, bool)>, pub lamps: Vec<Lamp>, pub fog: Vec<Fog>, cell: f32, grid: std::collections::HashMap<(i32, i32, i32), Vec<u32>>, sum: Vec<f32>, full: Vec<V>, rest: f32, touch: Vec<(V, f32, f32)> }
/// Living tissue does not shine evenly: old and young patches, threads, and less where the skin turns away. Mean about a half; the lamps stand for the same mean.
pub fn alive(p: V, nv: f32, fp: f32) -> f32 { let mut a = 0.5 + 0.55 * noise(p * 9.0) + 0.4 * noise(p * 37.0) * (1.0 - fp * 30.0).max(0.0); if fp < 0.002 { a += 0.45 * noise(p * 310.0) * (1.0 - fp * 500.0); } a.max(0.06).min(1.3) * (0.4 + 0.6 * nv) }
impl More {
    /// How awake living light is at a place: a resting share, and more where something has just touched it (place, reach, strength).
    pub fn awake(&self, p: V) -> f32 { let mut a = self.rest; for (c, r, s) in &self.touch { let q = p - *c; a += s * (-q.dot(q) / (r * r)).exp(); } a.min(1.0) }
    /// Sets the state of the glow for one picture, and lifts all of it by `gain`.
    pub fn wake(&mut self, rest: f32, touch: Vec<(V, f32, f32)>, gain: f32) { self.rest = rest; self.touch = touch; let mut s = 0.0; for k in 0..self.lamps.len() { let a = self.awake(self.lamps[k].p) * gain; self.lamps[k].i = self.full[k] * a; s += self.lamps[k].i.lum(); self.sum[k] = s; } }
    pub fn read(d: &[u8], mut o: usize) -> Option<More> {
        if o + 4 > d.len() || &d[o..o + 4] != b"MOR1" { return None; } o += 4;
        let mut f = || { let v = f32::from_le_bytes(d[o..o + 4].try_into().unwrap()); o += 4; v };
        let n = f() as usize; let emit = (0..n).map(|_| { let v = V(f(), f(), f()); (v, f() > 0.5) }).collect();
        let n = f() as usize; let lamps: Vec<Lamp> = (0..n).map(|_| { let p = V(f(), f(), f()); let r = f(); Lamp { p, r, i: V(f(), f(), f()) } }).collect();
        let n = f() as usize; let fog = (0..n).map(|_| { let kind = f() as u32; let c = V(f(), f(), f()); let r = V(f(), f(), f()); let (dens, size, seed) = (f(), f(), f()); Fog { kind, c, r, dens, size, seed, q: [f(), f(), f(), f(), f(), f()] } }).collect();
        let cell = f().max(0.01); let mut grid: std::collections::HashMap<(i32, i32, i32), Vec<u32>> = Default::default(); let mut sum = vec![]; let mut s = 0.0;
        for (k, l) in lamps.iter().enumerate() { let g = |x: f32| (x / cell).floor() as i32; for a in -1..2 { for b in -1..2 { for c in -1..2 { grid.entry((g(l.p.0) + a, g(l.p.1) + b, g(l.p.2) + c)).or_default().push(k as u32); } } } s += l.i.lum(); sum.push(s); }
        let full = lamps.iter().map(|l| l.i).collect(); Some(More { emit, lamps, fog, cell, grid, sum, full, rest: 1.0, touch: vec![] })
    }
    /// One lamp picked for a point, and the weight that makes the pick fair: up to twenty-five candidates, most from the cells about the point, the rest by strength, one kept by its true share of light (resampled importance sampling, Talbot 2005; PRIOR).
    pub fn pick(&self, p: V, r: &mut Rng, worth: impl Fn(&Lamp) -> f32) -> Option<(usize, f32)> {
        if self.lamps.is_empty() { return None; } let g = |x: f32| (x / self.cell).floor() as i32; let near = self.grid.get(&(g(p.0), g(p.1), g(p.2))); let nl = near.map_or(0, |v| v.len()); let tot = *self.sum.last().unwrap(); let (a, b) = if nl > 60 { (20, 5) } else if nl > 0 { (8, 4) } else { (0, 12) };
        let inside = |l: &Lamp| (g(l.p.0) - g(p.0)).abs() <= 1 && (g(l.p.1) - g(p.1)).abs() <= 1 && (g(l.p.2) - g(p.2)).abs() <= 1; let mut w = 0.0; let mut best = 0usize; let mut bt = 0.0;
        for k in 0..a + b { let j = if k < a { near.unwrap()[((r.u() * nl as f32) as usize).min(nl - 1)] as usize } else { let x = r.u() * tot; self.sum.partition_point(|s| *s < x).min(self.lamps.len() - 1) }; let l = &self.lamps[j]; let t = worth(l); if t <= 0.0 { continue; }
            let pdf = b as f32 * l.i.lum() / tot + if nl > 0 && inside(l) { a as f32 / nl as f32 } else { 0.0 }; let q = t / pdf; w += q; if r.u() * w < q { best = j; bt = t; } }
        if bt > 0.0 { Some((best, w / bt)) } else { None }
    }
    /// Where a ray meets each body of fog: (enter, leave).
    fn span(f: &Fog, o: V, d: V, far: f32) -> Option<(f32, f32)> {
        let (lo, hi) = match f.kind { 1 => { let g = 1.4 * f.r.0 + 0.16 * f.r.2 + f.r.1.abs() + 2.0; (V(f.c.0 - g, f.c.1 - g, f.c.2 - f.r.2), V(f.c.0 + g, f.c.1 + g, f.c.2 + 0.5)) } _ => (f.c - f.r, f.c + f.r) };
        if f.kind == 0 { let s = |v: V| V(v.0 / f.r.0, v.1 / f.r.1, v.2 / f.r.2); let (p, q) = (s(o - f.c), s(d)); let (a, b, c) = (q.dot(q), p.dot(q), p.dot(p) - 1.0); let e = b * b - a * c; if e <= 0.0 { return None; } let e = e.sqrt(); let (x, y) = (((-b - e) / a).max(0.0), ((e - b) / a).min(far)); return if x < y { Some((x, y)) } else { None }; }
        let (mut a, mut b) = (0.0f32, far); for k in 0..3 { let i = 1.0 / if d[k].abs() < 1e-9 { 1e-9 } else { d[k] }; let (x, y) = ((lo[k] - o[k]) * i, (hi[k] - o[k]) * i); a = a.max(x.min(y)); b = b.min(x.max(y)); } if a < b { Some((a, b)) } else { None }
    }
    /// Light lost per metre at a point, by scattering. oct: how much detail is asked for.
    fn loss(f: &Fog, p: V, oct: i32) -> f32 {
        match f.kind {
            0 => { let mut q = p - f.c; q = V(q.0 / f.r.0, q.1 / f.r.1, q.2 / f.r.2); if q.2 < 0.0 { q.2 *= 1.0 + f.q[0]; } let e = 1.0 - q.dot(q); if e < -0.05 { return 0.0; } let s = p * (1.0 / f.size) + V(f.seed * 7.3, f.seed * 3.1, f.seed); let n = 1.5 * fbm(s, oct) - 0.25 * (fbm(s * 2.7 + V(5.0, 1.0, 2.0), (oct - 1).max(1))).abs(); let x = e * 0.85 + n - 0.42; f.dens * smooth(0.0, 0.75, x) * smooth(0.0, 0.55, e) }
            1 => falling(f, p, oct),
            _ => { let q = V((p.0 - f.c.0) / f.r.0, (p.1 - f.c.1) / f.r.1, (p.2 - f.c.2) / f.r.2); if q.2.abs() > 1.0 { return 0.0; } let e = 1.0 - q.0 * q.0 - q.1 * q.1; if e <= 0.0 { return 0.0; } let s = V(p.0, p.1, p.2 * 1.9) * (1.0 / f.size) + V(f.seed * 7.3, f.seed * 3.1, f.seed); let n = fbm(s, oct); let top = 0.55 + 0.9 * n; f.dens * smooth(0.0, 0.3, e) * smooth(top, top - 0.55, q.2) * (0.55 + 0.9 * sat(0.5 + n)) * smooth(-1.0, -0.8, q.2) }
        }
    }
    /// Depth of all fog along a ray, a few steps to a body.
    pub fn depth(&self, o: V, d: V, far: f32, n: usize, r: &mut Rng) -> f32 { let mut s = 0.0; for f in &self.fog { if let Some((a, b)) = Self::span(f, o, d, far) { let n = if f.kind == 0 && f.dens * f.r.0 < 0.4 { 1 } else { n }; let h = (b - a) / n as f32; let j = r.u(); for k in 0..n { s += h * Self::loss(f, o + d * (a + h * (k as f32 + j)), 3); } } } s }
    /// Walks the view ray through the fog. Gives the share of light that passes and one point where light turns toward the eye, picked by its share.
    pub fn walk(&self, o: V, d: V, far: f32, pix: f32, r: &mut Rng) -> (f32, Option<(f32, V)>) {
        let mut on: Vec<(f32, f32, usize)> = self.fog.iter().enumerate().filter_map(|(k, f)| Self::span(f, o, d, far).map(|(a, b)| (a, b, k))).collect(); if on.is_empty() { return (1.0, None); } on.sort_by(|a, b| a.0.total_cmp(&b.0));
        let j = r.u(); let end = on.iter().fold(0.0f32, |m, x| m.max(x.1)); let mut t = on[0].0; let (mut tr, mut lit) = (1.0f32, 0.0f32); let mut at = None; let mut left = 220; let mut first = true;
        while t < end && tr > 0.004 && left > 0 { left -= 1; let mut h = f32::MAX; let mut any = false; let mut next = end; for &(a, b, k) in &on { if t >= a && t < b { any = true; h = h.min(((b - a) / if self.fog[k].kind == 1 { 30.0 } else if self.fog[k].dens * self.fog[k].r.0 < 0.4 { 6.0 } else { 18.0 }).max(self.fog[k].size * 0.02)); } else if a > t { next = next.min(a); } } if !any { t = next + 1e-4; first = true; continue; } if first { t += h * (j - 1.0); first = false; h = h.max(1e-4); }
            let q = (t + h * 0.5).max(0.0); let p = o + d * q; let mut s = 0.0; for &(a, b, k) in &on { if q >= a && q < b { let f = &self.fog[k]; let oct = ((f.size / (2.0 * q * pix).max(1e-4)).log2().ceil() as i32 + 1).max(2).min(6); s += Self::loss(f, p, oct); } }
            if s > 0.0 { let e = 1.0 - (-s * h).exp(); let g = tr * e; lit += g; if r.u() * lit < g { at = Some((q + (r.u() - 0.5) * h).max(0.0)).map(|t| (t, o + d * t)); } tr *= 1.0 - e; } t += h; }
        (tr, at)
    }
}
/// Water that leaves a lip and falls. Followed by the moment it left, as `Drop` of planet-rivers does, and carried on to heights where nothing of the sheet is left:
/// it parts near 6 q^0.32 m (Horeni, there), clots fall as heavy bodies with drag, and drops break until air holds them up. Loss per metre is 3 x water share / drop width.
/// r: half width of the lip, wind drift at the foot, height; dens: flow per metre of lip; size: speed at the lip; q: way out (2), pull, time, wind (2).
fn falling(f: &Fog, p: V, oct: i32) -> f32 {
    let h = f.c.2 - p.2; if h < 0.0 || h > f.r.2 { return 0.0; } let q = p - f.c; let (ox, oy, g) = (f.q[0], f.q[1], f.q[2]); let lip = 6.0 * f.dens.powf(0.32); let part = h / lip; let fine = 1.0 - (-(h / (24.0 * lip)).powf(1.6)).exp(); // share of the water that is mist by now
    let vt = 24.0 * (1.0 - fine) + 5.0 * fine; let k = (h * g / (vt * vt)).min(40.0); let tau = vt / g * if k > 8.0 { k + 0.6931 } else { let e = k.exp(); (e + (e * e - 1.0).max(0.0).sqrt()).ln() }; let v = (vt * (1.0 - (-2.0 * h * g / (vt * vt)).exp()).max(1e-4).sqrt()).max(f.size); let born = f.q[3] - tau;
    let blow = fine * 0.55 * tau; let mean = V(f.q[4] * blow, f.q[5] * blow, 0.0); let sw = 0.05 * h * (0.35 + fine); let m = mean + V(noise(V(born * 0.33, f.seed, 1.0)), noise(V(born * 0.33, f.seed, 7.0)), 0.0) * sw; let x = q.0 * ox + q.1 * oy; let y = q.1 * ox - q.0 * oy; let (mx, my) = (m.0 * ox + m.1 * oy, m.1 * ox - m.0 * oy);
    let out = f.size * tau.min(1.5 + 0.2 * tau); let wy = f.r.0 * (1.0 - 0.35 * sat(part / 3.0) * (1.0 - fine)) + (0.018 + 0.085 * fine) * h; let wx = 0.10 + 0.018 * h + 0.085 * fine * h; let (a, b) = ((x - out - mx) / wx, (y - my) / wy); let e = (-a * a).exp() * (-(b * b) * (0.8 + b * b)).exp(); if e < 0.004 { return 0.0; }
    let (u, s) = (y - my, born); let big = 1.0 / (0.55 + 0.05 * h); let (c, r) = (u * big, s * 1.5); // the lattice is turned and bent, a different way for each size, so that no squares show
    let bend = noise(V(c * 0.7 + 0.31 * r, r * 0.6 - 0.27 * c, f.seed + 50.0)); let at = |k: f32, t: f32, z: f32| { let (co, si) = (t.cos(), t.sin()); let (a, b) = (c * k + 0.55 * bend, r * k * 0.95 + 0.4 * bend); noise(V(a * co - b * si, a * si + b * co, z + 0.6 * x * big * k)) }; let mut n = 0.62 * at(1.0, 0.45, f.seed) + 0.44 * at(2.3, 1.15, f.seed + 9.0) + 0.32 * at(5.1, 0.7, f.seed + 19.0); if oct > 4 { n += 0.21 * at(11.7, 1.9, f.seed + 29.0) + 0.12 * at(25.0, 0.3, f.seed + 39.0); }
    let open = smooth(0.4, 2.0, part) * (1.0 - 0.45 * fine); let clot = smooth(-0.5 + 0.55 * open, 0.15 + 0.85 * open, n); let lace = if fine > 0.02 { let z = p.2 * 0.42 + tau * 1.1; let w = V(q.0 * 0.83 + z * 0.41 - q.1 * 0.37, q.1 * 0.86 - z * 0.33 + q.0 * 0.29, z * 0.85 + 0.35 * q.0 + 0.4 * q.1) * (1.0 / (1.6 + 0.07 * h)); let b = noise(w * 0.6 + V(9.0, f.seed, 1.0)); sat(0.62 + 1.15 * fbm(w + V(f.seed + 0.9 * b, 0.7 * b, -0.8 * b), oct.max(4).min(6))) } else { 1.0 };
    let water = f.dens * 2.0 * f.r.0 / (v * wy * wx * 3.1416); let drop = 0.009 * (1.0 - fine).powi(2) + 0.0011; e * (3.0 * water / drop).min(14.0) * ((1.0 - fine) * clot * (1.0 + 0.8 * open) + fine * lace * lace)
}
/// Light of the star in fog that has thrown it about: four orders, each weaker, more even and less dimmed (after Wrenninge and others 2013; PRIOR).
pub fn cloudy(c: f32, tau: f32) -> f32 { let hg = |g: f32| 0.0795775 * (1.0 - g * g) / (1.0 + g * g - 2.0 * g * c).powf(1.5); let (mut a, mut b, mut k, mut s) = (1.0, 1.0, 1.0, 0.0); for _ in 0..4 { s += a * (-tau * b).exp() * (0.72 * hg(0.82 * k) + 0.28 * hg(-0.18 * k)); a *= 0.62; b *= 0.34; k *= 0.55; } s }
fn h1(i: i32, s: i32) -> f32 { let mut h = (i as u32).wrapping_mul(0x8da6b343) ^ (s as u32).wrapping_mul(0xd8163841); h = (h ^ (h >> 15)).wrapping_mul(0x2c1b3c6d); h = (h ^ (h >> 12)).wrapping_mul(0x297a2d39); ((h ^ (h >> 15)) & 0xffffff) as f32 / 16777216.0 }
/// Nearest cell in the plane: distance to its edge, its number, and the way to its middle.
fn block(x: f32, y: f32, s: i32) -> (f32, f32, f32, f32) { let (i, j) = (x.floor(), y.floor()); let (mut a, mut b) = (9.0f32, 9.0f32); let mut o = (0.0, 0.0, 0.0); for q in -1..2 { for p in -1..2 { let (u, v) = (i as i32 + p, j as i32 + q); let id = u.wrapping_mul(7919) ^ v.wrapping_mul(104729); let (dx, dy) = (u as f32 + 0.1 + 0.8 * h1(id, s) - x, v as f32 + 0.1 + 0.8 * h1(id, s + 1) - y); let d = dx * dx + dy * dy; if d < a { b = a; a = d; o = (h1(id, s + 2), dx, dy); } else if d < b { b = d; } } } (b.sqrt() - a.sqrt(), o.0, o.1, o.2) }
struct Face { h: f32, tone: f32, other: f32, dark: f32 }
/// Rock at a point in space: beds of uneven thickness, joints that stop at the beds, thin laminae, and a break whose height falls as length^0.8. Never asked from the plan, so walls do not streak.
fn face(p: V, l: f32, soft: f32, fp: f32, full: bool) -> Face {
    let z = p.2 + 0.07 * p.0 - 0.04 * p.1 + 0.55 * l * noise(p * (0.16 / l)) + 0.10 * l * noise(p * (0.9 / l)); let b = z / l + 0.75 * noise(V(0.3, 0.7, z / (2.6 * l))); let i = b.floor(); let f = b - i; let bed = i as i32; let (id, hard) = (h1(bed, 3), h1(bed, 5)); let e = f.min(1.0 - f) * l;
    let mut o = Face { h: 0.0, tone: 0.86 + 0.28 * id, other: smooth(0.45, 0.8, hard), dark: 0.0 }; let w = 0.9 + 0.9 * h1(bed, 7); if fp > l * 0.8 { let k = sat((fp / l - 0.8) * 0.7); o.tone = o.tone * (1.0 - k) + k; o.other = o.other * (1.0 - k) + 0.42 * k; }
    let q = V(p.0, p.1, 0.0) * (1.0 / (l * w)) + V(0.12 * noise(p * (0.8 / l)), 0.12 * noise(p * (0.8 / l) + V(3.0, 9.0, 1.0)), 0.0); let (ge, gi, gx, gy) = block(q.0 + h1(bed, 9) * 50.0, q.1 + 0.3 * z / l, bed & 1023); let g = ge * l * w;
    let open = 0.012 * l + fp; o.dark = (0.75 * smooth(open * 1.6, 0.0, g) * (0.35 + 0.65 * h1((gi * 4096.0) as i32, 11)) + 0.8 * smooth(open * 2.0, 0.0, e) * h1(bed, 13)).min(1.0) * sat(1.2 - fp / (0.05 * l)); o.tone *= 0.92 + 0.16 * gi;
    o.h += l * 0.10 * (gi - 0.5) * smooth(0.0, 0.06 * l, g) + 0.10 * l * (gx * (h1((gi * 9999.0) as i32, 1) - 0.5) + gy * (h1((gi * 9999.0) as i32, 2) - 0.5)) - 0.05 * l * o.dark + 0.05 * l * hard * smooth(0.0, 0.08 * l, e);
    if full { let lam = noise(V(p.0 / (1.7 * l), p.1 / (1.7 * l), z / (0.045 * l))); let s = sat(1.5 - fp / (0.03 * l)); o.h += 0.010 * l * lam * s * (1.0 - 0.7 * hard); o.tone *= 1.0 + 0.10 * lam * s; }
    let mut a = soft * 0.11 * l.powf(0.8); let mut k = 1.3 / l; let mut n = 0; while n < 9 && 1.0 / k > 1.4 * fp { let v = noise(p * k + V(n as f32 * 7.1, 3.0, 1.0)); o.h += a * v; if n < 5 { o.tone *= 1.0 + 0.07 * v; } a *= 0.55; k *= 2.17; n += 1; } o
}
/// Colour, tilt and gloss of rock. c1, c2: its two kinds of bed; l: bed thickness, m; deep: strength of relief; green, crust, stain: 0..1.
pub fn rock(c1: V, c2: V, l: f32, deep: f32, green: f32, crust: f32, stain: f32, p: V, n0: V, fp: f32, near: bool) -> (V, V, f32) {
    let f = face(p, l, 1.0, fp, true); let mut n = n0; if near { let e = (0.004f32).max(fp * 0.8); let g = V(face(p + V(e, 0.0, 0.0), l, 1.0, fp, true).h - f.h, face(p + V(0.0, e, 0.0), l, 1.0, fp, true).h - f.h, face(p + V(0.0, 0.0, e), l, 1.0, fp, true).h - f.h) * (deep / e); let g = g - n * g.dot(n); let s = g.len(); n = (n - g * (1.0f32.min(1.3 / s.max(1e-6)))).unit(); }
    let mut c = mix(c1, c2, f.other) * f.tone * (1.0 - 0.72 * f.dark); let wide = noise(p * (0.21 / l)) + 0.5 * noise(p * (0.77 / l)); c = c * (1.0 + 0.16 * wide); let r = smooth(0.15, 0.75, noise(p * (0.5 / l) + V(4.0, 1.0, 8.0)) + 0.35 * noise(p * (2.3 / l))); c = mix(c, c * V(1.28, 1.0, 0.72), 0.55 * r);
    let steep = smooth(0.55, 0.15, n0.2.abs()); let s = noise(V(p.0 * 0.45, p.1 * 0.45, p.2 * 0.035)) + 0.6 * noise(V(p.0 * 1.5, p.1 * 1.5, p.2 * 0.09)) + 0.5 * noise(p * 0.35); c = c * (1.0 - stain * 0.62 * steep * smooth(0.1, 0.75, s)); let mut rough = 0.88 - 0.25 * stain * steep * smooth(0.3, 0.9, s);
    let lk = noise(p * 1.9) + 0.6 * noise(p * 5.7) + 0.4 * noise(p * 17.0); let w = smooth(0.35, 0.6, lk + crust - 0.45) * crust * sat(1.2 - fp * 2.5); c = mix(c, if noise(p * 1.1) > 0.25 { V(0.34, 0.29, 0.13) } else { V(0.29, 0.31, 0.26) } * (1.0 + 0.25 * noise(p * 40.0)), 0.7 * w);
    let k = 1.15 * n0.2 + 0.30 * n.2 + 0.34 * noise(p * (0.45 / l)) + 0.22 * noise(p * (1.7 / l)) + (0.18 * noise(p * 6.0)) * sat(1.3 - fp * 6.0); let w = smooth(0.72, 1.10, k + green) * sat(green * 2.0); if w > 0.0 { let t = 0.5 + 0.5 * noise(p * 3.3) + 0.3 * noise(p * 23.0); c = mix(c, mix(V(0.030, 0.052, 0.012), V(0.095, 0.115, 0.032), sat(t)), w); rough = 1.0; if near && fp < 0.05 { let q = p * 55.0; n = (n + V(noise(q), noise(q + V(9.0, 3.0, 1.0)), noise(q + V(2.0, 8.0, 5.0))) * (0.5 * w)).unit(); } } (c, n, rough)
}
/// Ground that melted and froze to glass: flow bands, plates split by cooling, curved breaks at their rims, dust that the wind has laid in the low parts. c: the glass; dust: its colour; l: plate width; dusty: 0..1.
pub fn melt(c: V, dust: V, l: f32, dusty: f32, p: V, n0: V, fp: f32) -> (V, V, f32) {
    let w = V(noise(p * (0.6 / l)), noise(p * (0.6 / l) + V(7.0, 1.0, 3.0)), 0.0) * 0.22; let (e, id, gx, gy) = block(p.0 / l + w.0, p.1 / l + w.1, 71); let (e2, id2, _, _) = block(p.0 / (0.27 * l) + w.1, p.1 / (0.27 * l), 72); let split = id > 0.45; let g = if split { e.min(e2 * 0.27 / 0.9) } else { e } * l;
    let band = noise(V(p.0 * 0.9 / l + 2.2 * noise(p * (0.5 / l)), p.1 * 3.8 / l, 1.0)) + 0.5 * noise(V(p.0 * 2.1 / l, p.1 * 11.0 / l, 4.0)); let lie = noise(p * (0.33 / l)) + 0.5 * noise(p * (1.1 / l)) + 0.35 * noise(p * (4.1 / l)) + 0.22 * noise(p * (17.0 / l)); let crack = smooth(0.03 + fp, 0.0, g);
    let d = sat(smooth(0.28, 0.62, lie + 1.1 * dusty - 0.45 + 0.8 * smooth(0.16 * l, 0.0, g) * dusty) + 0.9 * crack * dusty); let tilt = V(gx * (id - 0.5) + 0.5 * (id2 - 0.5), gy * (0.5 - id) + 0.3 * (id2 - 0.5), 0.0) * 0.10; let chip = smooth(0.09 * l, 0.0, g) * (0.5 + 0.5 * noise(p * (9.0 / l))); let wave = V(noise(p * (2.7 / l)), noise(p * (2.7 / l) + V(4.0, 9.0, 1.0)), 0.0) * 0.045 + V(noise(p * (21.0 / l)), noise(p * (21.0 / l) + V(4.0, 9.0, 1.0)), 0.0) * (0.02 + 0.25 * chip);
    let grain = V(noise(p * 140.0), noise(p * 140.0 + V(3.0, 1.0, 8.0)), 0.0) * (0.35 * sat(1.4 - fp * 90.0)); let n = (n0 + (tilt + wave) * (1.0 - d) + grain * d).unit(); let glass = c * (1.0 + 0.45 * band) * (1.0 - 0.7 * crack) + V::all(0.03) * chip; (mix(glass, dust * (1.0 + 0.16 * noise(p * 3.0) + 0.14 * noise(p * 60.0)), d), n, (0.10 + 0.14 * id + 0.35 * chip) * (1.0 - d) + 0.95 * d)
}
/// Discs in the sky: other bodies of the system, lit by the same star. One: bearing, height, half width (degrees), colour (3), kind (0 rock, 1 banded gas), tilt.
#[derive(Clone, Copy)] pub struct Orb { pub d: V, pub r: f32, pub c: V, pub kind: f32, pub tilt: f32 }
pub struct Heaven { pub orbs: Vec<Orb>, pub stars: f32, pub glow: V, pub pix: f32, pub star: V }
impl Heaven {
    /// Light from beyond the air, before the air dims it. Star counts and brightness in the units of the sunlight: a star of magnitude 0 sheds 2.5e-6 lux (PRIOR), full sun 1.3e5.
    pub fn at(&self, d: V, sun: V) -> (V, bool) {
        for o in &self.orbs { let c = d.dot(o.d); let r = o.r.to_radians(); if c < r.cos() { continue; } let (a, b) = basis(o.d); let (x, y) = (d.dot(a) / r.sin(), d.dot(b) / r.sin()); let q = x * x + y * y; if q >= 1.0 { continue; } let z = (1.0 - q).sqrt(); let n = (a * x + b * y - o.d * z).unit(); let l = n.dot(sun); let lit = smooth(-0.03, 0.03, l) * l.max(0.0).powf(if o.kind > 0.5 { 0.9 } else { 0.62 }); let up = V(o.tilt.sin(), 0.35, o.tilt.cos()).unit(); let lat = n.dot(up);
            let k = if o.kind > 0.5 { let w = lat + 0.018 * fbm(V(n.0 * 5.0, n.1 * 5.0, lat * 26.0), 5); let t = 0.5 + 0.34 * noise(V(w * 9.0, 0.3, 4.0)) + 0.24 * noise(V(w * 23.0, 1.3, 4.0)) + 0.12 * noise(V(w * 61.0, 2.3, 4.0)); mix(V(0.62, 0.52, 0.42), V(1.12, 1.06, 0.98), sat(t)) } else { let m = fbm(n * 2.3 + V(o.tilt * 9.0, 1.0, 2.0), 6); let f = fbm(n * 11.0 + V(3.0, o.tilt * 5.0, 2.0), 5); V::all((0.86 - 0.42 * smooth(-0.05, 0.25, m) + 0.30 * f).max(0.2)) };
            // the star behind the body: its light bent round the rim by the air there, a thin ring, reddened, brightest where the star stands nearest
            let ring = if o.d.dot(sun) > r.cos() { let near = smooth(-0.6, 1.0, (d - o.d).unit().dot((sun - o.d * o.d.dot(sun)).unit())); V(1.25, 0.62, 0.27) * (self.star.lum() * (0.12 + near * near) * 70.0 * (-(1.0 - q.sqrt()) / 0.006).exp()) } else { V::all(0.0) };
            return (self.star * o.c * k * (lit * 0.3183) + ring, true); }
        if self.stars <= 0.0 { return (self.glow, false); } let mut s = self.glow; let g = 46.0; let a = [d.0.abs(), d.1.abs(), d.2.abs()]; let ax = if a[0] > a[1] && a[0] > a[2] { 0 } else if a[1] > a[2] { 1 } else { 2 }; let m = d[ax]; let (u, v) = (d[(ax + 1) % 3] / m.abs(), d[(ax + 2) % 3] / m.abs()); let (i, j) = ((u * g).floor() as i32, (v * g).floor() as i32); let fc = ax as i32 * 2 + (m > 0.0) as i32;
        let river = { let w = V(0.52, -0.31, 0.79).unit(); let b = d.dot(w); let n = fbm(d * 5.0, 6); let gap = smooth(0.02, 0.30, fbm(d * 7.0 + V(9.0, 2.0, 4.0), 6) + 0.10 * (-(b / 0.07).powi(2)).exp()); (-(b / (0.17 + 0.10 * n)).powi(2)).exp() * (0.55 + 0.9 * n.max(-0.5)) * (1.0 - 0.72 * gap) }; s += V(1.05, 1.0, 1.02) * (river.max(0.0) * 1.7e-7 * self.stars);
        for k in 0..5 { let id = fc.wrapping_mul(7_340_033) ^ i.wrapping_mul(7919) ^ j.wrapping_mul(104_729) ^ (k * 15_485_863); if h1(id, 1) > 0.30 + 0.45 * river { continue; } let (x, y) = ((i as f32 + h1(id, 2)) / g, (j as f32 + h1(id, 3)) / g); let mut c = [0.0; 3]; c[ax] = m.signum(); c[(ax + 1) % 3] = x; c[(ax + 2) % 3] = y; let q = V(c[0], c[1], c[2]).unit(); let e = (1.0 - q.dot(d)).max(0.0) * 2.0 / (self.pix * self.pix); if e > 4.0 { continue; } let mag = 6.6 + 1.9 * h1(id, 4).max(1e-5).log10(); let t = h1(id, 5); let f = 3.9e-10 * 10f32.powf(-0.4 * mag) * self.stars; s += mix(V(1.25, 0.95, 0.68), V(0.82, 0.96, 1.28), t) * (f * (-e * 1.4).exp() * 0.446 / (self.pix * self.pix)); }
        (s, false)
    }
}
