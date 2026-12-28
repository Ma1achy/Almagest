use crate::m::*;
use crate::net::*;
use std::f32::consts::{PI, TAU};
#[derive(Clone, Debug)]
pub struct Arm {
    pub a: f32,
    pub w: f32,
    pub s: f32,
}
#[derive(Clone, Debug)]
pub struct Plan {
    pub seed: u64,
    pub r: f32,
    pub h: f32,
    pub shoulder: f32,
    pub hollow: f32,
    pub inner: f32,
    pub odd: f32,
    pub faces: usize,
    pub worn: f32,
    pub layer: f32,
    pub scars: usize,
    pub stone: usize,
    pub open: f32,
    pub age: f32,
    pub arms: Vec<Arm>,
}
impl Plan {
    pub fn read(s: &str) -> Plan {
        let v: Vec<f64> = s
            .split_whitespace()
            .map(|x| x.parse().expect("the bundled stone plans contain only numbers"))
            .collect();
        let f = |i: usize| v[i] as f32;
        let n = v[14] as usize;
        Plan {
            seed: v[0] as u64,
            r: f(1),
            h: f(2),
            shoulder: f(3),
            hollow: f(4),
            inner: f(5),
            odd: f(6),
            faces: v[7] as usize,
            worn: f(8),
            layer: f(9),
            scars: v[10] as usize,
            stone: v[11] as usize,
            open: f(12),
            age: f(13),
            arms: (0..n).map(|i| Arm { a: f(15 + 3 * i), w: f(16 + 3 * i), s: f(17 + 3 * i) }).collect(),
        }
    }
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Part {
    Hub,
    Thigh(usize),
    Shin(usize),
    Claw(usize, bool),
}
pub struct Block {
    pub plan: Plan,
    cuts: Vec<(V, f32)>,
    seeds: Vec<(V, usize)>,
    scars: Vec<(V, f32, f32, f32)>,
    off: V,
    flakes: [(f32, f32, f32); 3],
}
pub fn smax(a: f32, b: f32, k: f32) -> f32 {
    let h = (k - (a - b).abs()).max(0.0);
    a.max(b) + h * h * 0.25 / k
}
fn fib(i: usize, n: usize) -> V {
    let z = 1.0 - (2 * i + 1) as f32 / n as f32;
    let r = (1.0 - z * z).sqrt();
    let a = i as f32 * 2.399963;
    V(r * a.cos(), r * a.sin(), z)
}
#[derive(Clone, Copy, Default)]
pub struct Skin {
    pub seam: f32,
    pub vein: f32,
    pub layer: f32,
    pub fresh: f32,
}
impl Block {
    pub fn new(plan: Plan) -> Block {
        let mut g = Rng::new(plan.seed, 11);
        let (r, h) = (plan.r, plan.h);
        let n = plan.faces;
        let tilt = V(g.u() - 0.5, g.u() - 0.5, 0.0) * 0.5;
        let mut cuts = vec![];
        for i in 0..n {
            let q = (fib(i, n) + V(g.u() - 0.5, g.u() - 0.5, g.u() - 0.5) * 0.75).unit();
            let e = V(r * (1.0 + plan.odd * (g.u() - 0.5)), r * (1.0 - plan.odd * g.u()), h * 0.55);
            let sup = V(e.0 * q.0, e.1 * q.1, e.2 * q.2).len();
            cuts.push(((q + tilt * (q.2.max(0.0) * 0.3)).unit(), sup * (0.80 + 0.22 * g.u().sqrt())));
        }
        let mut b = Block {
            off: V(g.u() * 91.0, g.u() * 73.0, g.u() * 57.0),
            flakes: [(0.0, 0.0, 0.0); 3],
            plan,
            cuts,
            seeds: vec![],
            scars: vec![],
        };
        for k in 0..3 {
            b.flakes[k] = (0.7 + 1.3 * g.u() + k as f32, 0.012 + 0.03 * g.u(), 0.05 + 0.35 * g.u());
        }
        let m = 26 + (g.u() * 16.0) as usize;
        for i in 0..m {
            let q = (fib(i, m) + V(g.u() - 0.5, g.u() - 0.5, g.u() - 0.5) * 0.35).unit();
            let p = V(q.0 * r * 0.9, q.1 * r * 0.9, h * 0.5 + q.2 * h * 0.5);
            let own = b.owner(p);
            b.seeds.push((p, own));
        }
        for i in 0..b.plan.arms.len() {
            let a = b.plan.arms[i].a;
            for z in [0.2, 0.52] {
                b.seeds.push((V(a.cos() * r * 0.93, a.sin() * r * 0.93, h * z), 1 + i));
            }
        }
        for _ in 0..b.plan.scars {
            let q = V(g.u() - 0.5, g.u() - 0.5, (g.u() - 0.5) * 0.7).unit();
            b.scars.push((q, (g.u() - 0.5) * r * 1.2, 0.002 + 0.010 * g.u() * g.u(), g.u()));
        }
        b
    }
    fn mid(&self) -> V {
        V(0.0, 0.0, self.plan.h * 0.5)
    }
    fn warp(&self, p: V) -> V {
        let r = self.plan.r;
        let q = p * (2.6 / r) + self.off;
        let k = 0.045 * r;
        let f = p * (13.0 / r) + self.off;
        let j = 0.010 * r;
        p + V(noise(q), noise(q + V(31.0, 0.0, 7.0)), noise(q + V(0.0, 17.0, 41.0))) * k
            + V(noise(f), noise(f + V(11.0, 5.0, 0.0)), noise(f + V(3.0, 0.0, 19.0))) * j
    }
    fn limb(&self, i: usize, q: V) -> (f32, f32, f32, f32) {
        let (pl, a) = (&self.plan, &self.plan.arms[i]);
        let (r, h) = (pl.r, pl.h);
        let (s, c) = a.a.sin_cos();
        let u = q.0 * c + q.1 * s;
        let v = q.1 * c - q.0 * s;
        let side = v.abs() - a.w * r * (0.20 + 0.80 * smooth(-0.1, 0.9, u / r)) * 1.05;
        let side = side.max(-u);
        let top = pl.shoulder * h * (0.90 + 0.10 * a.s) - 0.22 * (u - r * 0.8);
        let inn = pl.inner * r;
        let thigh = side.max(q.2 - top).max(inn - u);
        let shin = side.max(q.2 - pl.hollow * h).max(u - inn).max(0.07 * r - u);
        (thigh, shin, u, v)
    }
    fn owner(&self, p: V) -> usize {
        for i in 0..self.plan.arms.len() {
            let (a, b, _, _) = self.limb(i, p);
            if a < 0.0 || b < 0.0 {
                return 1 + i;
            }
        }
        0
    }
    fn part(&self, w: Part, q: V) -> f32 {
        let r = self.plan.r;
        match w {
            Part::Hub => {
                let mut d = -1e9f32;
                for i in 0..self.plan.arms.len() {
                    let (a, b, _, _) = self.limb(i, q);
                    d = d.max(-(a.min(b)));
                }
                d
            }
            Part::Thigh(i) => self.limb(i, q).0,
            Part::Shin(i) => {
                let (_, s, u, _) = self.limb(i, q);
                s.max(0.33 * r - u)
            }
            Part::Claw(i, left) => {
                let (_, s, u, v) = self.limb(i, q);
                s.max(u - 0.33 * r).max(if left { -v } else { v })
            }
        }
    }
    fn bulk(&self, p: V) -> f32 {
        let pl = &self.plan;
        let r = pl.r;
        let q = p - self.mid();
        let k = r * (0.05 + 0.16 * pl.worn);
        let mut d = -1e9f32;
        for (n, e) in &self.cuts {
            d = smax(d, q.dot(*n) - e, k);
        }
        let u = p * (1.0 / r) + self.off;
        d -= r * (0.085 * noise(u * 1.4) + 0.040 * noise(u * 3.1) + 0.017 * noise(u * 7.3));
        smax(d, 0.01 * pl.h - p.2, 0.05 * r)
    }

    fn plates(&self, p: V, q: V, own: usize) -> f32 {
        let (mut a, mut b) = (1e9f32, 1e9f32);
        let mut pa = V::default();
        let mut pb = pa;
        for (c, o) in &self.seeds {
            if *o != own {
                continue;
            }
            let e = q - *c;
            let l = e.dot(e);
            if l < a {
                b = a;
                pb = pa;
                a = l;
                pa = *c;
            } else if l < b {
                b = l;
                pb = *c;
            }
        }
        let _ = p;
        if b > 1e8 {
            return 0.4 * self.plan.r;
        }
        (b - a) * 0.5 / (pa - pb).len().max(1e-4)
    }
    fn cut(&self, p: V, own: usize, gap: f32) -> (f32, Skin) {
        let pl = &self.plan;
        let r = pl.r;
        let q = self.warp(p);
        let u = p * (1.0 / r) + self.off;
        let s = self.plates(p, q, own).min(gap);
        let mut d = 0.0;
        let mut k = Skin { seam: s, ..Default::default() };
        let quiet = smooth(-0.35, 0.35, noise(u * 1.9 + V(5.0, 9.0, 1.0)));
        let w = 0.006 * r + 0.0016;
        d += (0.030 * r * (1.0 - 0.65 * pl.worn)) * (-(s / w).powi(2)).exp() * (0.25 + 0.75 * quiet);
        d += 0.016 * r * (-s / (0.05 * r)).exp();
        let sp = pl.layer * 2.2;
        let x = s / sp + 0.55 * noise(u * 4.0 + V(0.0, 0.0, 30.0));
        let i = x.floor();
        let f = x - i;
        let show = quiet
            * smooth(0.55, 0.05, s / (0.30 * r))
            * (0.35 + 0.65 * smooth(-0.3, 0.3, noise(V(i * 1.7, 3.0, 5.0) + self.off)));
        d += 0.42 * pl.layer * show * (smooth(0.0, 0.16, f) - f);
        k.layer = f * show;
        for (j, (fr, th, cover)) in self.flakes.iter().enumerate() {
            let n = fbm(u * *fr + V(j as f32 * 13.0, 0.0, 0.0), 4) - *cover;
            let e = smooth(-0.012, 0.014, n);
            d += th * r * e;
            k.fresh = k.fresh.max(smooth(0.0, 0.03, n) * smooth(0.30, 0.05, n));
        }
        for (n, e, w, l) in &self.scars {
            let x = p - self.mid();
            let t = x.dot(*n) - e * 0.8
                + 0.07 * r * noise(u * 2.3 + *n * 9.0)
                + 0.02 * r * noise(u * 9.0 + *n * 5.0)
                + 0.006 * r * noise(u * 31.0);
            let wide = w * (0.35 + 1.3 * smooth(-0.5, 0.5, noise(u * 2.7 + *n * 20.0)));
            let v =
                smooth(1.0, 0.55, t.abs() / wide.max(1e-4)) * smooth(-0.75, -0.2, noise(u * 1.1 + *n * 33.0));
            k.vein = k.vein.max(v);
            d += v * wide * (0.7 * l - 0.45);
        }
        let band = smooth(0.05, 0.4, noise(u * 1.3 + V(40.0, 0.0, 0.0)));
        if band > 0.0 {
            let c = p * (1.0 / (0.030 * r + 0.004)) + self.off;
            let n = noise(c);
            d += 0.010 * r * band * smooth(0.52, 0.72, n);
        }
        d += 0.0045 * r * noise(u * 24.0) + 0.0025 * r * noise(u * 55.0);
        (d, k)
    }
    pub fn whole(&self, p: V) -> f32 {
        let b = self.bulk(p);
        if b > 0.05 * self.plan.r || b < -0.14 * self.plan.r {
            return b;
        }
        let (own, gap) = self.near(p);
        let (d, _) = self.cut(p, own, gap);
        b + d
    }
    fn near(&self, p: V) -> (usize, f32) {
        let q = self.warp(p);
        if self.plan.arms.is_empty() {
            return (0, 1e3);
        }
        let mut g = 1e9f32;
        let mut own = 0;
        for i in 0..self.plan.arms.len() {
            let (a, b, _, _) = self.limb(i, q);
            let d = a.min(b);
            if d < 0.0 {
                own = 1 + i;
                g = -d;
                break;
            }
            g = g.min(d);
        }
        (own, g.min(1e3))
    }
    pub fn solid(&self, w: Part, p: V) -> f32 {
        let r = self.plan.r;
        let q = self.warp(p);
        let g = self.part(w, q) + 0.0035 * r + 0.001;
        let b = self.bulk(p);
        if g > 0.06 * r || b > 0.06 * r {
            return g.max(b);
        }
        let own = match w {
            Part::Hub => 0,
            Part::Thigh(i) | Part::Shin(i) | Part::Claw(i, _) => 1 + i,
        };
        let d = if b > -0.16 * r { self.cut(p, own, (-g).max(0.0)).0 } else { 0.0 };
        let inner = 0.006 * r * noise(p * (17.0 / r) + self.off) + 0.0035 * r * noise(p * (41.0 / r));
        smax(b + d, g + inner, 0.022 * r)
    }
    pub fn skin_at(&self, p: V) -> Skin {
        let (o, g) = self.near(p);
        let mut k = self.cut(p, o, g).1;
        let b = self.bulk(p);
        k.fresh = k.fresh.max(smooth(0.05, 0.10, -b / self.plan.r));
        k
    }

    pub fn joints(&self, i: usize) -> [(f32, f32); 3] {
        let p = &self.plan;
        let a = &p.arms[i];
        let out = self.reach(a.a, p.shoulder * p.h * 0.9);
        let u = (out - 0.10 * p.r).max(p.inner * p.r + 0.03 * p.r);
        [
            (u, p.shoulder * p.h * (0.90 + 0.10 * a.s) - 0.22 * (u - 0.8 * p.r) - 0.03 * p.h),
            (p.inner * p.r + 0.10 * p.r, p.hollow * p.h * 0.52),
            (0.09 * p.r, p.hollow * p.h * 0.42),
        ]
    }
    pub fn reach(&self, a: f32, z: f32) -> f32 {
        let (s, c) = a.sin_cos();
        let (mut lo, mut hi) = (0.0, 2.0 * self.plan.r);
        for _ in 0..24 {
            let m = 0.5 * (lo + hi);
            if self.bulk(V(c * m, s * m, z)) < 0.0 {
                lo = m
            } else {
                hi = m
            }
        }
        lo
    }
    pub fn parts(&self) -> Vec<Part> {
        let mut v = vec![Part::Hub];
        for i in 0..self.plan.arms.len() {
            v.extend([Part::Thigh(i), Part::Shin(i), Part::Claw(i, true), Part::Claw(i, false)]);
        }
        v
    }
    pub fn mesh(&self, w: Option<Part>, cell: f32) -> Mesh {
        let r = self.plan.r * 1.32;
        let h = self.plan.h * 1.12 + (if self.plan.arms.is_empty() { 0.5 } else { 0.16 }) * self.plan.r;
        skin(
            &|p| match w {
                None => self.whole(p),
                Some(w) => self.solid(w, p),
            },
            V(-r, -r, -0.05 * r),
            V(r, r, h),
            cell,
            1.9,
        )
    }
}
pub fn roll(half: f32, rad: f32, seed: u64) -> Mesh {
    let o = seed as f32 * 3.7;
    skin(
        &|p| {
            let a = p.2.atan2(p.1);
            let r = (p.1 * p.1 + p.2 * p.2).sqrt();
            let t = sat((p.0.abs() / half).powi(4));
            let k = 9.0 / half;
            r - rad * (1.0 - 0.35 * t)
                + rad
                    * 0.035
                    * ((p.0 * k * 5.0 + 0.7 * noise(V(a.cos() * 1.5, a.sin() * 1.5, p.0 * k * 0.4 + o)))
                        .sin())
                + rad * 0.05 * noise(V(a.cos() * 3.0, a.sin() * 3.0, p.0 * k + o))
                + (p.0.abs() - half).max(0.0) * 2.0
        },
        V(-half * 1.2, -rad * 1.3, -rad * 1.3),
        V(half * 1.2, rad * 1.3, rad * 1.3),
        rad / 16.0,
        2.2,
    )
}

pub struct Pose {
    pub parts: Vec<(Part, M)>,
    pub rolls: Vec<(usize, bool, M)>,
}
pub fn turn_about(k: V, at: V, a: f32) -> M {
    let (s, c) = a.sin_cos();
    let t = 1.0 - c;
    let r = [
        c + k.0 * k.0 * t,
        k.0 * k.1 * t - k.2 * s,
        k.0 * k.2 * t + k.1 * s,
        k.1 * k.0 * t + k.2 * s,
        c + k.1 * k.1 * t,
        k.1 * k.2 * t - k.0 * s,
        k.2 * k.0 * t - k.1 * s,
        k.2 * k.1 * t + k.0 * s,
        c + k.2 * k.2 * t,
    ];
    let q = V(
        r[0] * at.0 + r[1] * at.1 + r[2] * at.2,
        r[3] * at.0 + r[4] * at.1 + r[5] * at.2,
        r[6] * at.0 + r[7] * at.1 + r[8] * at.2,
    );
    let e = at - q;
    M([r[0], r[1], r[2], e.0, r[3], r[4], r[5], e.1, r[6], r[7], r[8], e.2])
}
pub fn mul(a: &M, b: &M) -> M {
    let mut o = [0f32; 12];
    for i in 0..3 {
        for j in 0..4 {
            o[i * 4 + j] = a.0[i * 4] * b.0[j]
                + a.0[i * 4 + 1] * b.0[4 + j]
                + a.0[i * 4 + 2] * b.0[8 + j]
                + if j == 3 { a.0[i * 4 + 3] } else { 0.0 };
        }
    }
    M(o)
}
impl Block {
    pub fn bend(&self, i: usize, tip: V) -> (f32, f32, f32, f32) {
        let j = self.joints(i);
        let a = self.plan.arms[i].a;
        let (s, c) = a.sin_cos();
        let hip = V(j[0].0 * c, j[0].0 * s, j[0].1);
        let e = tip - hip;
        let yaw = {
            let v = e.1 * c - e.0 * s;
            let u = e.0 * c + e.1 * s;
            if u > 0.02 {
                (v / u).atan().clamp(-0.45, 0.45)
            } else {
                0.0
            }
        };
        let u = (e.0 * e.0 + e.1 * e.1).sqrt().copysign(e.0 * c + e.1 * s);
        let l1 = ((j[1].0 - j[0].0).powi(2) + (j[1].1 - j[0].1).powi(2)).sqrt();
        let l2 = ((j[2].0 - j[1].0).powi(2) + (j[2].1 - j[1].1).powi(2)).sqrt();
        let want = (u * u + e.2 * e.2).sqrt();
        let d = want.clamp((l1 - l2).abs() * 1.02 + 1e-4, (l1 + l2) * 0.995);
        let to = e.2.atan2(u);
        let to = if to > PI * 0.5 { to - TAU } else { to };
        let k = ((l1 * l1 + d * d - l2 * l2) / (2.0 * l1 * d)).clamp(-1.0, 1.0).acos();
        let t1 = to + k;
        let kx = l1 * t1.cos();
        let kz = l1 * t1.sin();
        let t2 = (d * to.sin() - kz).atan2(d * to.cos() - kx);
        let r1 = (j[1].1 - j[0].1).atan2(j[1].0 - j[0].0);
        let r2 = (j[2].1 - j[1].1).atan2(j[2].0 - j[1].0);
        let wrap = |x: f32| x - TAU * ((x + PI) / TAU).floor();
        (wrap(t1 - r1), wrap(t2 - r2), yaw, want - d)
    }
    pub fn pose(&self, tips: &[(V, f32)], grip: f32) -> Pose {
        let mut o = Pose {
            parts: vec![(Part::Hub, M([1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0]))],
            rolls: vec![],
        };
        for (i, (tip, share)) in tips.iter().enumerate() {
            let j = self.joints(i);
            let (s, c) = self.plan.arms[i].a.sin_cos();
            let at = |k: usize| V(j[k].0 * c, j[k].0 * s, j[k].1);
            let axis = V(s, -c, 0.0);
            let (t1, mut t2, yaw, _) = self.bend(i, *tip);
            let t1 = if t1 < -1.2 { t1 + TAU } else { t1 };
            if t2 < -1.2 {
                t2 += TAU;
            }
            let (t1, t2, yaw) = (t1 * share, t2 * share, yaw * share);
            let sw = turn_about(V(0.0, 0.0, 1.0), at(0), yaw);
            let th = mul(&sw, &turn_about(axis, at(0), t1));
            let knee = th.pt(at(1));
            let lie = mul(&sw, &turn_about(axis, at(1), t2));
            let moved = lie.pt(at(1));
            let mut sh = lie;
            let e = knee - moved;
            sh.0[3] += e.0;
            sh.0[7] += e.1;
            sh.0[11] += e.2;
            o.parts.push((Part::Thigh(i), th));
            o.parts.push((Part::Shin(i), sh));
            for left in [true, false] {
                let hinge = V(c, s, 0.0) * (0.36 * self.plan.r)
                    + V(0.0, 0.0, j[2].1)
                    + V(-s, c, 0.0) * (if left { 0.035 } else { -0.035 } * self.plan.r);
                let q = turn_about(V(0.0, 0.0, 1.0), hinge, if left { -0.42 } else { 0.42 } * grip * share);
                o.parts.push((Part::Claw(i, left), mul(&sh, &q)));
            }
            let frame = |p: V| M([s, c, 0.0, p.0, -c, s, 0.0, p.1, 0.0, 0.0, 1.0, p.2]);
            let inn = V(-c, -s, 0.0);
            o.rolls.push((
                i,
                true,
                mul(&sw, &frame(at(0) + inn * (0.13 * self.plan.r) + V(0.0, 0.0, -0.10 * self.plan.h))),
            ));
            o.rolls.push((
                i,
                false,
                mul(&th, &frame(at(1) + inn * (0.02 * self.plan.r) + V(0.0, 0.0, 0.05 * self.plan.h))),
            ));
        }
        o
    }
}
