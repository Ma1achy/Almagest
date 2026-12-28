use crate::{kinds::*, vector::*, pat::*};

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Past {
    pub round: f32,
    pub wind: f32,
    pub age: f32,
}
#[derive(Clone)]
pub struct Solid {
    pub k: usize,
    pub seed: u32,
    pub size: f32,
    pub past: Past,
    half: V,
    planes: Vec<(V, f32, bool)>,
    bites: Vec<(V, f32)>,
    blobs: Vec<(V, V, f32)>,
    pub bed: V,
    vein: (V, f32),
    wind: Vec<V>,
    top: f32,
}
#[inline]
fn smax(a: f32, b: f32, k: f32) -> f32 {
    if k <= 1e-6 {
        return a.max(b);
    }
    let h = (k - (a - b).abs()).max(0.0) / k;
    a.max(b) + h * h * k * 0.25
}
pub fn beds(t: f32, s: u32) -> (u32, f32, f32) {
    let i = t.floor();
    let w = |k: f32| k + 0.6 * bit(hash(k as i32, 3, 0, s), 1) - 0.3;
    let (mut a, mut b, mut n) = (w(i), w(i + 1.0), i);
    if t < a {
        b = a;
        a = w(i - 1.0);
        n = i - 1.0;
    } else if t > b {
        a = b;
        b = w(i + 2.0);
        n = i + 1.0;
    }
    let h = hash(n as i32, 5, 0, s);
    (h, (t - a).min(b - t), bit(h, 2))
}
impl Solid {
    pub fn new(k: usize, seed: u32, size: f32, past: Past) -> Solid {
        let K = &KINDS[k];
        let mut r = Rng::new(seed as u64 + 1, k as u64 * 131 + 7);
        let mut dir = |r: &mut Rng| {
            let z = 2.0 * r.u() - 1.0;
            let a = 6.2831853 * r.u();
            let q = (1.0 - z * z).sqrt();
            V(q * a.cos(), q * a.sin(), z)
        };
        let sp = |r: &mut Rng, x: f32, w: f32| (x * (1.0 + w * (r.u() + r.u() - 1.0))).min(1.0);
        let b = sp(&mut r, K.axes.0, 0.32);
        let c = if K.parts == Parts::Column {
            K.axes.1 * (0.5 + 0.9 * r.u())
        } else {
            sp(&mut r, K.axes.1, 0.45).min(b)
        };
        let half = V(0.5, 0.5 * b, 0.5 * c);
        let mut planes: Vec<(V, f32, bool)> = vec![];
        let mut bites = vec![];
        let mut blobs = vec![];
        let j = |r: &mut Rng, a: f32| a * (r.u() + r.u() - 1.0);
        match K.parts {
            Parts::Block | Parts::Clinker => {
                let skew = if K.parts == Parts::Clinker { 0.8 } else { 0.34 };
                for a in 0..3 {
                    for s in [-1.0f32, 1.0] {
                        let mut n = V::default();
                        match a {
                            0 => n.0 = s,
                            1 => n.1 = s,
                            _ => n.2 = s,
                        }
                        let n = (n + V(j(&mut r, skew), j(&mut r, skew), j(&mut r, skew))).unit();
                        planes.push((n, half[a] * (0.86 + 0.16 * r.u()), true));
                    }
                }
                for _ in 0..(3 + (r.u() * 5.0) as i32) {
                    let n = dir(&mut r);
                    let reach =
                        ((n.0 * half.0).powi(2) + (n.1 * half.1).powi(2) + (n.2 * half.2).powi(2)).sqrt();
                    planes.push((n, reach * (0.86 + 0.34 * r.u()), r.u() < 0.6));
                }
                for _ in 0..(2 + (r.u() * 5.0) as i32) {
                    let n = dir(&mut r);
                    let rr = 0.25 + 0.9 * r.u();
                    let at = V(n.0 * half.0, n.1 * half.1, n.2 * half.2) * 1.28;
                    bites.push((at + n.unit() * (rr * 0.93), rr));
                }
            }
            Parts::Slab => {
                planes.push((V(j(&mut r, 0.05), j(&mut r, 0.05), 1.0).unit(), half.2, true));
                planes.push((V(j(&mut r, 0.06), j(&mut r, 0.06), -1.0).unit(), half.2, true));
                let n = 4 + (r.u() * 3.0) as i32;
                for i in 0..n {
                    let a = (i as f32 + 0.8 * r.u()) / n as f32 * 6.2831853;
                    let d = V(a.cos(), a.sin(), j(&mut r, 0.35)).unit();
                    planes.push((
                        d,
                        ((d.0 * half.0).powi(2) + (d.1 * half.1).powi(2)).sqrt() * (0.80 + 0.22 * r.u()),
                        true,
                    ));
                }
            }
            Parts::Column => {
                let n = [5, 6, 6, 6, 7][(r.u() * 5.0) as usize];
                for i in 0..n {
                    let a = (i as f32 + 0.35 * (r.u() - 0.5)) / n as f32 * 6.2831853;
                    planes.push((V(a.cos(), a.sin(), 0.0), 0.44 * (0.92 + 0.16 * r.u()), true));
                }
                planes.push((V(j(&mut r, 0.10), j(&mut r, 0.10), 1.0).unit(), half.2, true));
                planes.push((V(j(&mut r, 0.10), j(&mut r, 0.10), -1.0).unit(), half.2, true));
                bites.push((V(j(&mut r, 0.4), j(&mut r, 0.4), half.2 + 1.42), 1.46));
                for _ in 0..2 {
                    let a = 6.28 * r.u();
                    bites.push((
                        V(a.cos() * 0.75, a.sin() * 0.75, half.2 * if r.u() < 0.5 { 1.1 } else { -1.1 }),
                        0.32 + 0.1 * r.u(),
                    ));
                }
            }
            Parts::Shell => {
                for _ in 0..5 {
                    let n = dir(&mut r);
                    let reach =
                        ((n.0 * half.0).powi(2) + (n.1 * half.1).powi(2) + (n.2 * half.2).powi(2)).sqrt();
                    planes.push((n, reach * (0.8 + 0.2 * r.u()), true));
                }
                for i in 0..17 {
                    let n = dir(&mut r);
                    let reach =
                        ((n.0 * half.0).powi(2) + (n.1 * half.1).powi(2) + (n.2 * half.2).powi(2)).sqrt();
                    let rr = if i < 9 { 1.1 + 2.2 * r.u() } else { 0.16 + 0.35 * r.u() };
                    bites.push((
                        n * (reach * if i < 9 { 0.76 + 0.2 * r.u() } else { 0.84 + 0.12 * r.u() } + rr),
                        rr,
                    ));
                }
            }
            Parts::Drop => {
                let n = 1 + (r.u() * 2.99) as i32;
                blobs.push((V::default(), half, 0.0));
                for _ in 0..n {
                    let d = dir(&mut r);
                    let s = 0.35 + 0.35 * r.u();
                    blobs.push((V(d.0 * half.0, d.1 * half.1, d.2 * half.2) * 0.72, half * s, 0.0));
                }
                if K.name == "flint" {
                    for _ in 0..(1 + (r.u() * 2.0) as i32) {
                        let n = dir(&mut r);
                        bites.push((n * (0.95 + 0.12 * r.u()), 0.80));
                    }
                }
            }
            Parts::Prisms => {
                for i in 0..22 {
                    let a = 6.2831853 * r.u();
                    let t = r.u().sqrt();
                    let at = V(a.cos() * t * 0.40, a.sin() * t * 0.40 * b / 0.85, -half.2 * 0.8);
                    let l = V(at.0 * 1.0 + j(&mut r, 0.35), at.1 * 1.0 + j(&mut r, 0.35), 0.9).unit();
                    let w = if i < 7 { 0.075 + 0.06 * r.u() } else { 0.03 + 0.04 * r.u() };
                    blobs.push((at, l * (w * (4.0 + 5.0 * r.u())).min(half.2 * 2.0), w));
                }
            }
            Parts::Cubes => {
                for i in 0..22 {
                    let d = dir(&mut r);
                    let s = if i < 4 { 0.22 + 0.12 * r.u() } else { 0.05 + 0.12 * r.u() };
                    let t = r.u().sqrt() * (1.0 - s);
                    blobs.push((V(d.0 * half.0 * t, d.1 * half.1 * t, d.2 * half.2 * t), dir(&mut r), s));
                }
            }
        }
        let bed = if K.parts == Parts::Slab || K.parts == Parts::Column {
            V(0.0, 0.0, 1.0)
        } else {
            V(j(&mut r, 0.7), j(&mut r, 0.7), 1.0).unit()
        };
        let vn = dir(&mut r);
        let vein = (vn, 0.18 * (r.u() - 0.5));
        let a0 = 6.28 * r.u();
        let wind = (0..3)
            .map(|i| {
                let a = a0 + [0.0, 2.3, 4.0][i] + j(&mut r, 0.5);
                V(a.cos(), a.sin(), 0.75 + 0.5 * r.u()).unit()
            })
            .collect();
        Solid { k, seed, size, past, half, planes, bites, blobs, bed, vein, wind, top: half.2 }
    }
    pub fn block(k: usize, seed: u32, size: f32, past: Past, half: V) -> Solid {
        let mut s = Solid::new(k, seed, size, past);
        let mut r = Rng::new(seed as u64, 991);
        let mut j = |a: f32| a * (r.u() + r.u() - 1.0);
        s.half = half;
        s.top = half.2;
        s.planes.clear();
        s.bites.clear();
        for a in 0..3 {
            for q in [-1.0f32, 1.0] {
                let mut n = V::default();
                match a {
                    0 => n.0 = q,
                    1 => n.1 = q,
                    _ => n.2 = q,
                }
                let n = (n + V(j(0.10), j(0.10), j(0.07))).unit();
                s.planes.push((n, half[a] * (0.97 + j(0.05)), true));
            }
        }
        for _ in 0..3 {
            let n = V(j(1.0), j(1.0), j(0.8)).unit();
            let reach = n.0.abs() * half.0 + n.1.abs() * half.1 + n.2.abs() * half.2;
            s.planes.push((n, reach * (0.86 + j(0.12)), true));
        }
        s.bed = V(j(0.06), j(0.06), 1.0).unit();
        s
    }
    pub fn prism(k: usize, seed: u32, size: f32, past: Past, sides: &[(f32, f32, f32)], tall: f32) -> Solid {
        let mut s = Solid::block(k, seed, size, past, V(0.5, 0.5, tall));
        let mut r = Rng::new(seed as u64, 77);
        let (a, b) = (s.planes[4], s.planes[5]);
        s.planes = sides.iter().map(|q| (V(q.0, q.1, 0.0), q.2, true)).collect();
        s.planes.push(a);
        s.planes.push(b);
        s.bites.clear();
        let c = 1.1 + r.u();
        s.bites.push((V(0.2 * (r.u() - 0.5), 0.2 * (r.u() - 0.5), tall + c * 0.965), c));
        s.bed = V(0.0, 0.0, 1.0);
        s
    }
    pub fn half(&self) -> V {
        if self.past.wind > 0.0 {
            V(self.half.0, self.half.1, self.half.2 * (1.0 - 0.15 * self.past.wind))
        } else {
            self.half
        }
    }
    fn egg(&self, p: V, h: V) -> f32 {
        let q = V(p.0 / h.0, p.1 / h.1, p.2 / h.2);
        let l = q.len();
        let g = V(q.0 / h.0, q.1 / h.1, q.2 / h.2).len();
        if g < 1e-6 {
            return -h.0.min(h.1).min(h.2);
        }
        l * (l - 1.0) / g
    }
    pub fn along(&self, p: V) -> f32 {
        let K = &KINDS[self.k];
        let mut t = p.dot(self.bed) * self.size;
        if K.fold > 0.0 {
            let l = 0.12f32.min(self.size * 0.5);
            let q = p * (self.size / l);
            t += K.fold * l * (0.30 * gn(q * 0.7, self.seed + 90) + 0.12 * gn(q * 1.9, self.seed + 91));
        }
        t
    }
    pub fn d(&self, p: V, fp: f32) -> f32 {
        let K = &KINDS[self.k];
        let s = self.seed;
        let (sz, inv) = (self.size, 1.0 / self.size);
        let round = self.past.round;
        let edge = K.edge + 0.10 * round.min(0.5) + 0.02 * self.past.age;
        let amp = K.rough * sz.powf(0.8) * inv * 1.7 * (1.0 - 0.93 * smooth(0.1, 0.7, round));
        let mut e: f32;
        let jag = if K.parts == Parts::Slab && K.beds.0 > 0.0 {
            let (id, ed, _) = beds(self.along(p) / K.beds.0.max(0.022 * sz), s + 40);
            Some((id, ed))
        } else {
            None
        };
        match K.parts {
            Parts::Prisms => {
                e = self.egg(
                    p + V(0.0, 0.0, self.half.2 * 0.85),
                    V(self.half.0, self.half.1, self.half.2 * 0.45),
                ) + 0.05 * gn(p * 9.0, s);
                for (at, l, w) in &self.blobs {
                    let q = p - *at;
                    let ax = l.unit();
                    let h = l.len();
                    let z = q.dot(ax);
                    let o = q - ax * z;
                    let (a, b) = basis(ax);
                    let (x, y) = (o.dot(a), o.dot(b));
                    let mut hex: f32 = -1.0;
                    for i in 0..6 {
                        let t = i as f32 * 1.0472;
                        hex =
                            hex.max(x * t.cos() + y * t.sin() + 0.12 * w * ((i * 7 % 5) as f32 / 4.0 - 0.5));
                    }
                    let mut tip: f32 = -1.0;
                    for i in 0..6 {
                        let t = i as f32 * 1.0472;
                        tip = tip.max(
                            (x * t.cos() + y * t.sin()) * 0.785
                                + (z - h) * 0.62
                                + if i % 2 == 0 { 0.15 * w } else { 0.0 },
                        );
                    }
                    let c = (hex - *w).max(tip);
                    e = e.min(c);
                }
                return e + 0.0006 * gn(p * 60.0, s);
            }
            Parts::Cubes => {
                e = 9.0;
                for (i, (at, ax, w)) in self.blobs.iter().enumerate() {
                    let q = p - *at;
                    let (a, b) = basis(*ax);
                    let v = V(q.dot(a).abs(), q.dot(b).abs(), q.dot(*ax).abs());
                    let m = v.0.max(v.1).max(v.2);
                    let md = v.0 + v.1 + v.2 - m - v.0.min(v.1).min(v.2);
                    let mut c = m - w;
                    if i % 3 != 0 {
                        let f = md / w;
                        c = c
                            .max(m - w + 0.0)
                            .max((w * (0.72 + 0.28 * (f * 7.0).ceil() / 7.0)).min(*w) - w + (m - w));
                        c = c.max(
                            -((w * (1.0 - 0.22 * (1.0 - (f * 6.0).ceil() / 6.0).max(0.0))) - m).min(0.02),
                        );
                    }
                    e = e.min(c);
                }
                return e + 0.0010 * gn(p * 30.0, s);
            }
            Parts::Drop => {
                e = 9.0;
                for (at, h, _) in &self.blobs {
                    let c = self.egg(p - *at, *h);
                    let k = 0.10;
                    let q = (k - (e - c).abs()).max(0.0) / k;
                    e = e.min(c) - q * q * k * 0.25;
                }
                e += 0.035 * gn(p * 3.4, s);
                if K.name == "pillow" {
                    let c = cell3(p * 5.0 + V::all(0.25 * gn(p * 6.0, s + 3)), s + 5);
                    e += 0.020 * smooth(0.10, 0.0, c.e);
                    e += 0.008
                        * (p.0 * 46.0 + 3.0 * gn(p * 4.0, s + 6)).sin()
                        * smooth(-0.2, 0.5, gn(p * 2.1, s + 7));
                }
            }
            _ => {
                e = -9.0;
                let mut e2 = -9.0f32;
                for (i, (n, d0, _)) in self.planes.iter().enumerate() {
                    let mut v = p.dot(*n) - d0;
                    if let Some((id, _)) = jag {
                        if n.2.abs() < 0.6 {
                            v += 0.10 * bit(id, 9 + i as u32 / 2).powi(2)
                                + 0.03 * bit(id, 5)
                                + 0.05 * (0.5 + gn(p * 4.0 + V::all(bit(id, 3) * 40.0), s + 81)) * bit(id, 6);
                        }
                    }
                    if v < e - 0.16 {
                        continue;
                    }
                    v += amp * rough3(p + V::all(i as f32 * 3.1), 0.55, 0.8, fp, s + 11 * i as u32);
                    if v > e {
                        e2 = e;
                    } else {
                        e2 = e2.max(v);
                    }
                    e = if e < -8.0 { v } else { smax(e, v, edge) };
                }
                if round < 0.6 && e2 > -0.10 {
                    let chip = |l: f32, q: u32| {
                        let c = cell3(p * (1.0 / l) + V::all(0.3 * gn(p * (2.0 / l), s + 87)), s + 88 + q);
                        let b = bit(c.id, 3);
                        (if b < 0.55 { 0.02 } else { 0.10 + 0.55 * (b - 0.55) / 0.45 })
                            * l
                            * (1.0 - 0.8 * c.d1)
                    };
                    let w = chip(0.15, 0).max(chip(0.055, 1))
                        * if K.parts == Parts::Slab { 0.35 } else { 1.0 }
                        * (1.0 + self.past.age);
                    let v = (e + e2) * 0.7071 + w * 0.7071 + 0.3 * amp * gn(p * 24.0, s + 86);
                    if v > e - 0.02 {
                        e = smax(e, v, 0.004 + 0.5 * K.edge);
                    }
                }
                if K.parts == Parts::Clinker {
                    e +=
                        0.10 * gn(p * 2.6, s + 70) + 0.05 * gn(p * 6.1, s + 71) + 0.02 * gn(p * 14.0, s + 72);
                }
            }
        }
        if round > 0.0 && !self.planes.is_empty() {
            let q = self.egg(p, self.half * 0.97) + 0.022 * gn(p * 2.3, s + 80);
            let t = smooth(0.12, 0.85, round);
            e = e * (1.0 - t) + q * t;
        }
        {
            let q = V(p.0 / self.half.0, p.1 / self.half.1, p.2 / self.half.2);
            let l = q.0.abs().max(q.1.abs()).max(q.2.abs());
            let l = if l > 0.9 {
                let k = (q.0.powi(4) + q.1.powi(4) + q.2.powi(4)).sqrt().sqrt();
                k.min(l * 1.12)
            } else {
                l
            };
            if l > 0.9 && K.parts != Parts::Drop {
                e = smax(e, (l - 1.10) * p.len() / l, 0.03);
            }
        }
        let near = e.abs() < 0.12;
        if self.past.wind > 0.0 {
            for (i, n) in self.wind.iter().enumerate() {
                let reach =
                    ((n.0 * self.half.0).powi(2) + (n.1 * self.half.1).powi(2) + (n.2 * self.half.2).powi(2))
                        .sqrt();
                let w = self.past.wind * (1.0 - 0.18 * i as f32);
                let mut v = p.dot(*n) - reach * (1.0 - 0.42 * w);
                if near {
                    let q = p - *n * p.dot(*n);
                    v += 0.010 * w * gn(V(q.0 * 5.0, q.1 * 5.0, q.2 * 15.0), s + 60);
                    let c = cell3(V(p.0 * 9.0, p.1 * 9.0, p.2 * 5.0), s + 61);
                    v += 0.016 * w * smooth(0.38, 0.05, c.d1) * (bit(c.id, 5) > 0.45) as i32 as f32;
                }
                e = smax(e, v, 0.018);
            }
        }
        for (i, (c, r)) in self.bites.iter().enumerate() {
            let q = p - *c;
            let l = q.len();
            let mut v = r - l;
            if v < e - 0.1 {
                continue;
            }
            if K.parts == Parts::Shell {
                let a = V(c.0 * 0.62, c.1 * 0.62, c.2 * 0.62) + V(0.2, 0.1, 0.0) * (bit(s, i as u32) - 0.3);
                let t = (p - a).len();
                v += 0.0022
                    * (t * (60.0 + 60.0 / (0.3 + t))).sin()
                    * smooth(0.02, 0.2, t)
                    * smooth(-0.1, 0.4, gn(p * 5.0, s + i as u32));
            } else {
                v += 0.35 * amp * rough3(p, 0.3, 0.8, fp, s + 200 + i as u32);
            }
            e = smax(e, v, edge * 0.35 + 0.10 * round);
        }
        if e.abs() > 0.12 {
            return e;
        }
        if K.onion.1 > 0.0 {
            let th = (K.onion.0 * inv).min(0.05).max(0.02);
            let g = (gn(p * 1.9, s + 20) + 0.25 * gn(p * 6.0, s + 21)) * 2.6 * (0.4 + self.past.age);
            for q in 0..2 {
                e += K.onion.1 * th * smooth(0.0, 0.03 + fp * 2.0, g - 0.25 - 0.55 * q as f32);
            }
        }
        if K.beds.0 > 0.0 && K.beds.1 > 0.0 {
            let l = K.beds.0.max(0.022 * sz);
            let (_, ed, hard) = beds(self.along(p) / l, s + 40);
            let f = smooth(1.0, 3.0, l * inv / fp);
            let give = K.beds.1 * l * inv * (1.0 - 0.8 * round);
            e += f
                * give
                * ((1.0 - hard) * 0.9 + 0.9 * smooth(0.12, 0.0, ed))
                * smooth(0.98, 0.75, self.normalish(p).dot(self.bed).abs());
        }
        if K.parts == Parts::Slab {
            let th = K.beds.0.max(0.022 * sz) * inv * 0.8;
            for q in 0..3 {
                let g = gn(V(p.0 * 2.3, p.1 * 2.3, q as f32 * 7.0 + p.2.signum() * 3.0), s + 83)
                    + 0.35 * gn(V(p.0 * 8.0, p.1 * 8.0, q as f32), s + 84)
                    + 0.12 * gn(p * 30.0, s + 85);
                e += th * 0.55 * smooth(0.0, 0.03, g - 0.02 - 0.12 * q as f32);
            }
        }
        if K.cross > 0.0 {
            let t = self.lamina(p);
            e += 0.0011 * inv.min(8.0) * (t * 6.2832).sin() * smooth(1.5, 4.0, 0.006 * inv / fp);
        }
        if K.vein > 0.0 {
            let w = K.vein * inv * 0.5;
            let v = (p.dot(self.vein.0) - self.vein.1 + 0.05 * gn(p * 2.0, s + 95)).abs();
            e -= 0.5 * w.min(0.02) * smooth(w, w * 0.7, v) * (1.0 - round);
        }
        if K.lumps.1 > 0.0 {
            let l = K.lumps.0 * inv;
            if l > 2.5 * fp {
                let squash = if K.name == "welded ash" { 3.2 } else { 1.0 };
                let q = V(p.0 / l, p.1 / l, p.2 / l * squash);
                let c = cell3(q, s + 30);
                let rr = 0.30 + 0.22 * bit(c.id, 6);
                if bit(c.id, 5) < K.lumps.1 * 1.4 {
                    let h = (1.0 - (c.d1 / rr).powi(2)).max(-1.0);
                    let out = if squash > 1.0 { -0.05 } else { 0.24 * (bit(c.id, 7) - 0.18) * (1.0 - round) };
                    e -= out * l * smooth(-0.2, 0.6, h) * h.max(0.0).sqrt().min(1.0);
                    e += 0.05 * l * smooth(-0.45, -0.1, h) * smooth(0.1, -0.1, h) * (1.0 - round);
                }
            }
        }
        if K.pits.1 > 0.0 {
            let mut l = K.pits.0 * inv;
            if l < 0.013 {
                l = 0.0;
            }
            for q in 0..3 {
                if l < 2.2 * fp {
                    break;
                }
                let c = cell3(p * (1.0 / l), s + 50 + q);
                if bit(c.id, 5) < K.pits.1 {
                    let rr = (0.22 + 0.33 * bit(c.id, 6)) * l;
                    e = smax(e, rr - c.d1 * l, 0.10 * l);
                }
                l *= if q == 0 { 2.3 } else { 0.2 };
            }
        }
        if K.comb.0 > 0.0 {
            let l = (K.comb.0 * inv).min(0.16);
            if l > 3.0 * fp {
                let up = self.normalish(p).2;
                let on = smooth(-0.25, 0.25, gn(p * 1.7, s + 55) + 0.25 - 0.9 * smooth(0.45, 0.8, up));
                if on > 0.0 {
                    let c = cell3(
                        V(p.0 / l, p.1 / l, p.2 / l * 1.25) + V::all(0.22 * gn(p * (2.0 / l), s + 57)),
                        s + 56,
                    );
                    let w = 0.07 + 0.08 * bit(c.id, 4);
                    e += on
                        * (K.comb.1 * inv).min(l * 0.62)
                        * (0.35 + 0.65 * bit(c.id, 5))
                        * smooth(w * 0.35, w + 0.24, c.e);
                }
            }
        }
        if K.flute.0 > 0.0 {
            let l = (K.flute.0 * inv).max(0.035);
            if l > 3.0 * fp {
                let n = self.normalish(p);
                let side = V(-n.1, n.0, 0.0);
                let t = if side.len() > 0.05 { p.dot(V(0.94, 0.34, 0.0)) } else { p.0 };
                let on = smooth(-0.35, 0.1, p.2 / self.top)
                    * smooth(1.02, 0.75, p.2 / self.top)
                    * smooth(0.97, 0.80, n.2)
                    * smooth(-0.1, 0.25, n.2 + 0.2)
                    * smooth(-0.25, 0.25, gn(p * 1.5, s + 66));
                if on > 0.0 {
                    let u = t / l + 0.35 * gn(p * 3.0, s + 65);
                    e += on * (K.flute.1 * inv).min(l * 0.45) * (3.14159 * u).sin().abs();
                }
            }
        }
        if K.thumb > 0.0 {
            let c = cell3(p * (1.0 / K.thumb), s + 75);
            let h = 1.0 - (c.d1 / 0.72).powi(2);
            e += 0.17 * K.thumb * h.max(0.0);
            let c = cell3(p * (2.4 / K.thumb), s + 76);
            e += 0.05 * K.thumb * (1.0 - (c.d1 / 0.7).powi(2)).max(0.0);
        }
        e
    }
    fn normalish(&self, p: V) -> V {
        V(
            p.0 / (self.half.0 * self.half.0),
            p.1 / (self.half.1 * self.half.1),
            p.2 / (self.half.2 * self.half.2),
        )
        .unit()
    }
    pub fn lamina(&self, p: V) -> f32 {
        let K = &KINDS[self.k];
        let t = self.along(p);
        let (id, _, _) = beds(t / K.beds.0.max(0.022 * self.size), self.seed + 40);
        let a = 6.28 * bit(id, 11);
        let m = p * self.size;
        (t + K.cross * (0.6 + 0.8 * bit(id, 12)) * (m.0 * a.cos() + m.1 * a.sin())) / 0.007
            + 0.6 * gn(m * 18.0, self.seed + 41)
    }
    pub fn vein(&self, p: V) -> f32 {
        let K = &KINDS[self.k];
        if K.vein <= 0.0 {
            return 0.0;
        }
        let w = K.vein / self.size * 0.5;
        let v = (p.dot(self.vein.0) - self.vein.1 + 0.05 * gn(p * 2.0, self.seed + 95)).abs();
        smooth(w * 1.05, w * 0.95, v)
    }
    pub fn bitten(&self, p: V) -> f32 {
        let mut b = 0.0f32;
        for (c, r) in &self.bites {
            b = b.max(smooth(0.014, 0.004, ((p - *c).len() - r).abs()));
        }
        b
    }
}
pub struct Skin {
    pub pos: Vec<V>,
    pub nrm: Vec<V>,
    pub col: Vec<[u8; 4]>,
    pub idx: Vec<[u32; 3]>,
}
pub fn mesh(s: &Solid, n: usize) -> Skin {
    let h = s.half;
    let m = 1.22;
    let step = 2.0 * h.0.max(h.2) * m / n as f32;
    let c = [
        (2.0 * h.0 * m / step) as usize + 3,
        (2.0 * h.1 * m / step) as usize + 3,
        (2.0 * h.2 * m / step) as usize + 3,
    ];
    let lo = V(-(c[0] as f32) * 0.5 * step, -(c[1] as f32) * 0.5 * step, -(c[2] as f32) * 0.5 * step);
    let at = |i: usize, j: usize, k: usize| lo + V(i as f32, j as f32, k as f32) * step;
    let (nx, ny, nz) = (c[0] + 1, c[1] + 1, c[2] + 1);
    let mut f = vec![1.0f32; nx * ny * nz];
    let id = |i: usize, j: usize, k: usize| (k * ny + j) * nx + i;
    let b = 6;
    let half = 0.5 * (b as f32) * step;
    for kb in (0..nz).step_by(b) {
        for jb in (0..ny).step_by(b) {
            for ib in (0..nx).step_by(b) {
                let mid = at(ib, jb, kb) + V::all(half);
                let d = s.d(mid, step);
                if d.abs() > half * 1.8 + 0.022
                    && (d.abs() > half * 3.0 + 0.10
                        || (0..8).all(|q| {
                            let v = s.d(
                                mid + V(
                                    if q & 1 > 0 { half } else { -half },
                                    if q & 2 > 0 { half } else { -half },
                                    if q & 4 > 0 { half } else { -half },
                                ),
                                step,
                            );
                            v * d > 0.0 && v.abs() > 0.35 * half
                        }))
                {
                    for k in kb..(kb + b).min(nz) {
                        for j in jb..(jb + b).min(ny) {
                            for i in ib..(ib + b).min(nx) {
                                f[id(i, j, k)] = d;
                            }
                        }
                    }
                    continue;
                }
                for k in kb..(kb + b).min(nz) {
                    for j in jb..(jb + b).min(ny) {
                        for i in ib..(ib + b).min(nx) {
                            f[id(i, j, k)] = s.d(at(i, j, k), step);
                        }
                    }
                }
            }
        }
    }
    let mut vid = vec![u32::MAX; nx * ny * nz];
    let mut pos: Vec<V> = vec![];
    let mut idx = vec![];
    for k in 0..c[2] {
        for j in 0..c[1] {
            for i in 0..c[0] {
                let g = |q: usize| f[id(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2 & 1))];
                let mut sg = 0;
                for q in 0..8 {
                    if g(q) < 0.0 {
                        sg |= 1 << q;
                    }
                }
                if sg == 0 || sg == 255 {
                    continue;
                }
                let mut p = V::default();
                let mut m = 0.0;
                for q in 0..8usize {
                    for a in 0..3 {
                        let r = q | 1 << a;
                        if r == q {
                            continue;
                        }
                        let (x, y) = (g(q), g(r));
                        if (x < 0.0) != (y < 0.0) {
                            let t = x / (x - y);
                            let mut v = V((q & 1) as f32, (q >> 1 & 1) as f32, (q >> 2 & 1) as f32);
                            match a {
                                0 => v.0 = t,
                                1 => v.1 = t,
                                _ => v.2 = t,
                            }
                            p += v;
                            m += 1.0;
                        }
                    }
                }
                vid[id(i, j, k)] = pos.len() as u32;
                pos.push(at(i, j, k) + p * (step / m));
            }
        }
    }
    for k in 1..c[2] {
        for j in 1..c[1] {
            for i in 1..c[0] {
                let a = f[id(i, j, k)] < 0.0;
                let mut q = |b: bool, v: [u32; 4]| {
                    if a != b && v.iter().all(|&x| x != u32::MAX) {
                        if a {
                            idx.push([v[0], v[1], v[2]]);
                            idx.push([v[0], v[2], v[3]]);
                        } else {
                            idx.push([v[0], v[2], v[1]]);
                            idx.push([v[0], v[3], v[2]]);
                        }
                    }
                };
                q(
                    f[id(i + 1, j, k)] < 0.0,
                    [vid[id(i, j - 1, k - 1)], vid[id(i, j, k - 1)], vid[id(i, j, k)], vid[id(i, j - 1, k)]],
                );
                q(
                    f[id(i, j + 1, k)] < 0.0,
                    [vid[id(i - 1, j, k - 1)], vid[id(i - 1, j, k)], vid[id(i, j, k)], vid[id(i, j, k - 1)]],
                );
                q(
                    f[id(i, j, k + 1)] < 0.0,
                    [vid[id(i - 1, j - 1, k)], vid[id(i, j - 1, k)], vid[id(i, j, k)], vid[id(i - 1, j, k)]],
                );
            }
        }
    }
    let (mut nrm, mut col) = (Vec::with_capacity(pos.len()), Vec::with_capacity(pos.len()));
    let e = step * 0.55;
    for p in pos.iter_mut() {
        let g = |p: V| {
            V(
                s.d(p + V(e, 0.0, 0.0), step) - s.d(p - V(e, 0.0, 0.0), step),
                s.d(p + V(0.0, e, 0.0), step) - s.d(p - V(0.0, e, 0.0), step),
                s.d(p + V(0.0, 0.0, e), step) - s.d(p - V(0.0, 0.0, e), step),
            )
        };
        let a = g(*p);
        let l = (a.len() / (2.0 * e)).max(0.5);
        let u = a.unit();
        let d = s.d(*p, step);
        *p = *p - u * (d / l).max(-0.6 * step).min(0.6 * step);
        nrm.push(u);
        let o = |r: f32| sat((r - s.d(*p + u * r, step)) / r * 0.9);
        let w = sat((r_in(s, *p, u, 0.05, step)) * 1.6);
        let q = |x: f32| (x * 255.0) as u8;
        col.push([q(o(0.035)), q(o(0.12)), q(w), 255]);
    }
    Skin { pos, nrm, col, idx }
}
fn r_in(s: &Solid, p: V, u: V, r: f32, step: f32) -> f32 {
    sat((r + s.d(p - u * r, step)) / r)
}
