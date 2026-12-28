use crate::{vector::*, noise::*};
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Kind {
    Quartzite,
    Limestone,
    Basalt,
}
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum From {
    Plateau,
    Towers,
    CaveRoof,
    Wall,
    Flow,
}
#[derive(Clone, Copy, Debug)]
pub struct Record {
    pub seed: u32,
    pub kind: Kind,
    pub from: From,
    pub r: f32,
    pub t: f32,
    pub bed: f32,
    pub joints: [f32; 2],
    pub dip: (f32, f32),
    pub age: f32,
    pub wet: f32,
}
#[derive(Clone, Debug)]
pub struct Pillar {
    pub c: (f32, f32),
    pub face: Vec<(f32, f32, f32)>,
    pub top: f32,
    pub foot: f32,
    pub hang: f32,
    pub keel: f32,
    pub pow: f32,
    pub steps: f32,
    pub lean: (f32, f32),
    pub cap: (f32, f32),
}
#[derive(Clone, Copy, Debug)]
pub struct Cut {
    pub n: V,
    pub d: f32,
    pub fresh: bool,
}
#[derive(Clone, Copy, Debug)]
pub struct Hole {
    pub a: V,
    pub b: V,
    pub r: f32,
    pub flat: f32,
}
#[derive(Clone, Copy, Debug)]
pub struct Cleft {
    pub n: (f32, f32),
    pub d: f32,
    pub w: f32,
    pub deep: f32,
}
#[derive(Clone, Copy, Debug)]
pub struct Seep {
    pub p: V,
    pub out: V,
    pub wide: f32,
    pub long: f32,
}
#[derive(Clone)]
pub struct Isle {
    pub rec: Record,
    pub pil: Vec<Pillar>,
    pub cuts: Vec<Cut>,
    pub holes: Vec<Hole>,
    pub clefts: Vec<Cleft>,
    pub seeps: Vec<Seep>,
    pub sweep: (f32, f32),
    pub level: f32,
    pub origin: (f32, f32),
    pub mossy: f32,
    key: u32,
    e1: (f32, f32),
    e2: (f32, f32),
    g1: (f32, f32),
    g2: (f32, f32),
    sizes: Vec<(f32, f32)>,
    pub big: f32,
    bound: f32,
}
fn smax(a: f32, b: f32, k: f32) -> f32 {
    let h = (k - (a - b).abs()).max(0.0) / k;
    a.max(b) + h * h * k * 0.25
}
fn smin(a: f32, b: f32, k: f32) -> f32 {
    -smax(-a, -b, k)
}
fn frac(x: f32) -> f32 {
    x - x.floor()
}
thread_local! { static NEAR: std::cell::RefCell<Vec<(V, f32, u32)>> = std::cell::RefCell::new(vec![(V(1e9, 0.0, 0.0), 0.0, 0); 65536]); static KEPT: std::cell::RefCell<Vec<(u128, f32)>> = std::cell::RefCell::new(vec![(u128::MAX, 0.0); 8192]); }
#[inline]
fn grade(fp: f32) -> usize {
    if fp < 0.16 {
        0
    } else if fp < 0.45 {
        1
    } else if fp < 1.2 {
        2
    } else {
        3
    }
}
fn soft_of(k: Kind) -> (V, V) {
    match k {
        Kind::Quartzite => (V(0.225, 0.170, 0.130), V(0.205, 0.128, 0.088)),
        Kind::Limestone => (V(0.230, 0.222, 0.200), V(0.200, 0.180, 0.145)),
        Kind::Basalt => (V(0.105, 0.100, 0.096), V(0.120, 0.082, 0.062)),
    }
}
impl Record {
    pub fn draw(seed: u32) -> Record {
        let h = hash(seed as i32, 3, 1, 77);
        let u = |k| bit(h, k);
        let kind = if u(1) < 0.5 {
            Kind::Quartzite
        } else if u(1) < 0.84 {
            Kind::Limestone
        } else {
            Kind::Basalt
        };
        let from = match kind {
            Kind::Quartzite => {
                if u(2) < 0.6 {
                    From::Plateau
                } else {
                    From::Wall
                }
            }
            Kind::Limestone => {
                if u(2) < 0.6 {
                    From::Towers
                } else {
                    From::CaveRoof
                }
            }
            Kind::Basalt => From::Flow,
        };
        let r = 60.0 * (4.5f32).powf(u(3));
        let tall = match from {
            From::Plateau => 1.5 + 1.4 * u(4),
            From::Towers => 2.2 + 1.8 * u(4),
            From::CaveRoof => 0.9 + 0.7 * u(4),
            From::Wall => 2.0 + 1.6 * u(4),
            From::Flow => 1.1 + 0.9 * u(4),
        };
        let a = u(5) * 3.1416;
        Record {
            seed,
            kind,
            from,
            r,
            t: (r * tall).min(680.0),
            bed: match kind {
                Kind::Quartzite => 7.0 + 9.0 * u(6),
                Kind::Limestone => 14.0 + 18.0 * u(6),
                Kind::Basalt => 26.0 + 20.0 * u(6),
            },
            joints: [a, a + 1.25 + 0.6 * u(7)],
            dip: (u(8) * 6.283, 0.02 + 0.10 * u(9)),
            age: 2.0 * (60f32).powf(u(10)),
            wet: 0.25 + 0.75 * u(11),
        }
    }
}
impl Isle {
    pub fn new(rec: Record) -> Isle {
        let s = rec.seed;
        let (r, t) = (rec.r, rec.t);
        let h0 = hash(s as i32, 9, 4, 5);
        let n = match rec.from {
            From::Plateau => 6,
            From::Towers => 5,
            From::CaveRoof => 6,
            From::Wall => 4,
            From::Flow => 5,
        } + (bit(h0, 1) * 3.0) as usize;
        let (e1, e2) =
            ((rec.joints[0].cos(), rec.joints[0].sin()), (rec.joints[1].cos(), rec.joints[1].sin()));
        let mut pil: Vec<Pillar> = vec![];
        let main = bit(h0, 2) * 6.283;
        for k in 0..n {
            let h = hash(s as i32, k as i32, 11, 6);
            let u = |q| bit(h, q);
            let a = main + k as f32 * 2.4 + 0.7 * u(1);
            let far = |a0: f32, b0: f32| a0 + (b0 - a0) * u(2);
            let (w, q, z0, down) = if k == 0 {
                match rec.from {
                    From::Plateau => (0.50 + 0.14 * u(3), 0.0, 0.0, 1.0),
                    From::Towers => (0.36 + 0.10 * u(3), 0.0, 0.0, 1.0),
                    From::CaveRoof => (0.44, 0.0, 0.0, 0.34),
                    From::Wall => (0.40 + 0.1 * u(3), 0.0, 0.0, 1.0),
                    From::Flow => (0.50 + 0.1 * u(3), 0.0, 0.0, 0.8),
                }
            } else {
                match rec.from {
                    From::Plateau => {
                        (0.20 + 0.22 * u(3), far(0.40, 0.86), 0.10 * u(4) * u(4), 0.16 + 0.80 * u(5) * u(5))
                    }
                    From::Towers => {
                        (0.15 + 0.17 * u(3), far(0.30, 0.72), 0.10 + 0.46 * u(4), 0.42 + 0.56 * u(5))
                    }
                    From::CaveRoof => (
                        0.22 + 0.16 * u(3),
                        far(0.50, 0.84),
                        0.06 * u(4),
                        if k <= 2 { 1.0 } else { 0.22 + 0.5 * u(5) },
                    ),
                    From::Wall => {
                        (0.18 + 0.16 * u(3), far(0.2, 0.9), 0.30 * u(4).powf(1.4), 0.40 + 0.6 * u(5))
                    }
                    From::Flow => (0.24 + 0.22 * u(3), far(0.36, 0.76), 0.05 * u(4), 0.30 + 0.70 * u(5)),
                }
            };
            let c = if rec.from == From::Wall && k > 0 {
                let x = if k & 1 == 1 { q } else { -q };
                let y = (u(1) - 0.5) * 0.24;
                (e1.0 * x + e2.0 * y, e1.1 * x + e2.1 * y)
            } else {
                (a.cos() * q, a.sin() * q)
            };
            let top = -t * z0;
            let foot = top - (t + top) * down;
            let mut face = vec![];
            for (e, m) in [(e1, 0.80 + 0.45 * u(8)), (e2, 0.80 + 0.45 * u(9))] {
                for sg in [-1.0f32, 1.0] {
                    let j = 0.16 * (bit(h, 10 + face.len() as u32) - 0.5);
                    let (cj, sj) = (j.cos(), j.sin());
                    let nx = -e.1;
                    let ny = e.0;
                    face.push((
                        (nx * cj - ny * sj) * sg,
                        (nx * sj + ny * cj) * sg,
                        w * r * m * (0.78 + 0.44 * bit(h, 16 + face.len() as u32)),
                    ));
                }
            }
            for q in 0..3 {
                if bit(h, 24 + q) < 0.8 {
                    let a = rec.joints[0]
                        + 0.785
                        + 1.571 * (q as f32 + (bit(h, 27 + q) * 4.0).floor())
                        + 0.5 * (bit(h, 30 + q) - 0.5);
                    face.push((a.cos(), a.sin(), w * r * (0.86 + 0.30 * bit(h, 33 + q))));
                }
            }
            let (hang, keel, pow, steps) = match rec.from {
                From::Plateau => {
                    (0.16 + 0.22 * u(36), 0.10 + 0.20 * u(37), 0.62 + 0.55 * u(38), 3.0 + 3.0 * u(39))
                }
                From::Towers => {
                    (0.34 + 0.25 * u(36), 0.16 + 0.25 * u(37), 1.1 + 0.8 * u(38), 3.0 + 3.0 * u(39))
                }
                From::CaveRoof => {
                    (0.34 + 0.2 * u(36), 0.40 + 0.25 * u(37), 1.0 + 0.5 * u(38), 4.0 + 3.0 * u(39))
                }
                From::Wall => (0.26 + 0.3 * u(36), 0.14 + 0.25 * u(37), 0.9 + 0.7 * u(38), 3.0 + 3.0 * u(39)),
                From::Flow => (0.26 + 0.2 * u(36), 0.25 + 0.25 * u(37), 0.7 + 0.5 * u(38), 2.5 + 2.0 * u(39)),
            };
            let ln = if k == 0 { 0.05 } else { 0.08 };
            pil.push(Pillar {
                c: (c.0 * r, c.1 * r),
                face,
                top,
                foot,
                hang,
                keel,
                pow,
                steps,
                lean: (ln * (u(40) - 0.5) * 2.0, ln * (u(41) - 0.5) * 2.0),
                cap: (0.5 * (u(42) - 0.5), 0.5 * (u(43) - 0.5)),
            });
        }
        let mut cuts = vec![];
        for k in 0..3 {
            let h = hash(s as i32, k, 12, 6);
            let u = |q| bit(h, q);
            if u(1) > 0.75 {
                continue;
            }
            let e = if u(2) < 0.5 { e1 } else { e2 };
            let sg = if u(3) < 0.5 { -1.0 } else { 1.0 };
            let tilt = -0.10 - 0.42 * u(4);
            let nn = V(-e.1 * sg, e.0 * sg, tilt).unit();
            let mid = V(0.0, 0.0, -t * (0.25 + 0.3 * u(5)));
            cuts.push(Cut {
                n: nn,
                d: nn.dot(mid) + r * (0.60 + 0.22 * u(6)),
                fresh: u(7) < (30.0 / rec.age).min(0.8),
            });
        }
        let mut holes = vec![];
        let nh = match rec.from {
            From::CaveRoof => 2,
            From::Towers => 1 + (bit(h0, 5) < 0.4) as i32,
            From::Wall => (bit(h0, 5) < 0.75) as i32,
            From::Plateau => (bit(h0, 5) < 0.5) as i32,
            From::Flow => 0,
        };
        for k in 0..nh {
            let h = hash(s as i32, k, 13, 6);
            let u = |q| bit(h, q);
            let e = if u(1) < 0.5 { e1 } else { e2 };
            let f = if u(1) < 0.5 { e2 } else { e1 };
            let off = r * (0.30 + 0.24 * u(2)) * if u(3) < 0.5 { -1.0 } else { 1.0 };
            let z = match rec.from {
                From::CaveRoof => -t * (0.62 + 0.18 * u(4)),
                _ => -t * (0.30 + 0.40 * u(4)),
            };
            let q = r * (0.12 + 0.12 * u(5)) * if rec.from == From::CaveRoof { 1.5 } else { 1.0 };
            let c = V(f.0 * off, f.1 * off, z);
            let l = r * 1.6;
            let through = u(6) < 0.7;
            holes.push(Hole {
                a: c + V(e.0 * l, e.1 * l, 0.04 * l),
                b: if through {
                    c - V(e.0 * l, e.1 * l, -0.03 * l)
                } else {
                    c + V(e.0 * r * 0.22, e.1 * r * 0.22, 0.0)
                },
                r: q,
                flat: 1.25 + 0.7 * u(7),
            });
        }
        let mut clefts = vec![];
        for k in 0..6 {
            let h = hash(s as i32, k, 14, 6);
            let u = |q| bit(h, q);
            let e = if u(1) < 0.55 { e1 } else { e2 };
            clefts.push(Cleft {
                n: (-e.1, e.0),
                d: r * 1.5 * (u(2) - 0.5),
                w: 0.8 + 3.2 * u(3) * u(3) * (0.6 + r / 300.0),
                deep: t * (0.12 + 0.6 * u(4) * u(4)),
            });
        }
        let det = e1.0 * e2.1 - e1.1 * e2.0;
        let (g1, g2) = ((e2.1 / det, -e2.0 / det), (-e1.1 / det, e1.0 / det));
        let l0 = (r * 0.19).clamp(3.0, 46.0);
        let mut sizes = vec![];
        let mut l = l0;
        let mut rest = 1.0;
        let mut q = 0;
        while l > 0.10 {
            let k = rest * [0.44, 0.42, 0.40, 0.36, 0.34, 0.30, 0.30, 0.30][q.min(7)];
            sizes.push((l, k));
            rest -= k;
            l /= 2.45;
            q += 1;
        }
        let mut o = Isle {
            rec,
            pil,
            cuts,
            holes,
            clefts,
            seeps: vec![],
            sweep: {
                let a = 6.283 * bit(h0, 7);
                let q = 0.42 * bit(h0, 8);
                (a.cos() * q, a.sin() * q)
            },
            level: 0.0,
            origin: (0.0, 0.0),
            mossy: 1.0,
            key: hash(rec.seed as i32, rec.r.to_bits() as i32, rec.t.to_bits() as i32, rec.kind as u32),
            e1,
            e2,
            g1,
            g2,
            sizes,
            big: l0,
            bound: 0.0,
        };
        o.bound = o.reach_plan();
        o
    }
    fn reach_plan(&self) -> f32 {
        self.pil
            .iter()
            .map(|p| {
                p.c.0.hypot(p.c.1)
                    + p.face.iter().map(|f| f.2).fold(0.0, f32::max) * 1.45
                    + 0.1 * (p.top - p.foot)
            })
            .fold(0.0, f32::max)
            + self.big
            + 0.45 * self.rec.r
    }
    pub fn lo(&self) -> V {
        let b = self.bound;
        V(-b, -b, self.pil.iter().map(|p| p.foot).fold(0.0, f32::min) - self.big * 1.2)
    }
    pub fn hi(&self) -> V {
        let b = self.bound;
        V(b, b, self.pil.iter().map(|p| p.top).fold(-1e9, f32::max) + self.rec.r * 0.30 + self.big)
    }
    pub fn beds(&self, p: V) -> f32 {
        let (d, k) = self.rec.dip;
        let (x, y) = (p.0 + self.origin.0, p.1 + self.origin.1);
        p.2 + self.level
            + k * (x * d.cos() + y * d.sin())
            + 0.22 * self.rec.bed * gn(V(x / 210.0, y / 210.0, 0.5), 900)
    }

    pub fn bed(&self, h: f32) -> (i32, f32, f32, f32) {
        let l = self.rec.bed;
        let y = h / l;
        let i = y.floor();
        let edge = |i: f32| i + 0.62 * (bit(hash(i as i32, 0, 1, 901), 1) - 0.5);
        let (mut a, mut b, mut k) = (edge(i), edge(i + 1.0), i);
        if y < a {
            b = a;
            a = edge(i - 1.0);
            k = i - 1.0;
        } else if y >= b {
            a = b;
            b = edge(i + 2.0);
            k = i + 1.0;
        }
        let h = hash(k as i32, 0, 2, 902);
        let hard = bit(h, 1);
        (k as i32, (y - a) / (b - a), hard, (b - a) * l)
    }
    fn recess(&self, p: V) -> f32 {
        let l = self.rec.bed;
        let (_, f, hard, th) = self.bed(self.beds(p));
        let edge = smooth(0.0, 0.10, f) * smooth(1.0, 0.86, f);
        let soft = smooth(0.42, 0.10, hard);
        let eat = match self.rec.kind {
            Kind::Quartzite => 1.0,
            Kind::Limestone => 0.42,
            Kind::Basalt => 0.30,
        };
        let slow = 0.65 + 0.5 * gn(V(p.0 / (6.0 * l), p.1 / (6.0 * l), p.2 / (9.0 * l)), 903);
        eat * slow.max(0.1)
            * (soft * edge * (0.75 * th).min(0.10 * self.rec.r + 4.0)
                - 0.16 * l * smooth(0.6, 0.95, hard) * edge)
    }
    fn turf(&self, p: V) -> f32 {
        let r = self.rec.r;
        let s = self.rec.seed;
        let rough = match self.rec.from {
            From::Towers => 0.16,
            From::Wall => 0.12,
            _ => 0.055,
        };
        r * (rough * gn(V(p.0 / (0.55 * r), p.1 / (0.55 * r), 0.3), s + 21)
            + 0.4 * rough * gn(V(p.0 / (0.2 * r), p.1 / (0.2 * r), 0.3), s + 22))
    }

    pub fn mass(&self, p: V) -> f32 {
        let q = p.0.hypot(p.1);
        if q > self.bound + 60.0 {
            return self.bound - q;
        }
        let r = self.rec.r;
        let k = (-p.2 / self.rec.t).clamp(0.0, 1.0);
        let k = k * k * r;
        let p0 = p;
        let p = V(p.0 - self.sweep.0 * k, p.1 - self.sweep.1 * k, p.2);
        let (rec, turf) = (self.recess(p), self.turf(p));
        let wob = 0.035 * r * gn(p * (1.0 / (0.42 * r)), self.rec.seed + 23);
        let mut m = -1e9f32;
        let hard = 0.05 * r + 2.0;
        for c in &self.pil {
            let tall = c.top - c.foot;
            let h = (c.top - p.2) / tall;
            let k = h.clamp(0.0, 1.2);
            let (x, y) = (p.0 - c.c.0 - c.lean.0 * k * tall, p.1 - c.c.1 - c.lean.1 * k * tall);
            let mut s = 1.0 - 0.14 * (1.0 - k / 0.07).max(0.0).powi(2);
            if k > c.hang {
                let u = ((k - c.hang) / (1.0 - c.hang)).min(1.15);
                let v = u * c.steps;
                let st = (v.floor() + smooth(0.35, 0.75, frac(v))) / c.steps;
                let u = 0.35 * u + 0.65 * st;
                s = 1.0 + (c.keel - 1.0) * u.powf(c.pow).min(1.1);
            }
            let mut d = 1e9f32;
            for f in &c.face {
                let e = f.2 * s - (x * f.0 + y * f.1);
                d = d.min(e);
            }
            let top = c.top + turf + (x * c.cap.0 + y * c.cap.1) * 0.35 - p.2;
            let bot = p.2 - c.foot - (x * c.cap.0 + y * c.cap.1) * 1.4;
            let v = (d - rec - wob).min(top * 0.92).min(bot * 0.75 + 0.0);
            m = smax(m, v, hard);
        }
        let p = p0;
        for c in &self.cuts {
            m = m.min(c.d - p.dot(c.n) + 0.6 * wob);
        }
        for h in &self.holes {
            let ab = h.b - h.a;
            let u = ((p - h.a).dot(ab) / ab.dot(ab)).clamp(0.0, 1.0);
            let mut q = p - (h.a + ab * u);
            q.2 /= if q.2 > 0.0 { h.flat } else { h.flat * 0.8 };
            let w = 1.0 + 0.35 * gn(p * (1.0 / (1.6 * h.r)), self.rec.seed + 24);
            m = smin(m, q.len() - h.r * w, 0.25 * h.r);
        }
        for c in &self.clefts {
            let a0 = p.0 * c.n.0 + p.1 * c.n.1 - c.d;
            if a0.abs() > c.w * 2.0 + 6.0 + 0.04 * r {
                continue;
            }
            let a = (a0 - 0.04 * r * gn(V(p.0 / (0.5 * r), p.1 / (0.5 * r), p.2 / r), 904)).abs();
            if a > c.w * 2.0 + 6.0 {
                continue;
            }
            let e = -(p.2) / c.deep;
            let w = c.w * (1.3 - e).clamp(-3.0, 1.0);
            let into = m.max(0.0);
            let keep = 0.16 * r;
            m = m.min(a - w + 0.9 * (into - keep).max(0.0));
        }
        m
    }
    fn mass_near(&self, p: V, h: f32) -> f32 {
        let q = p * (1.0 / h);
        let (i, j, k) = (q.0.floor(), q.1.floor(), q.2.floor());
        let (u, v, w) = (q.0 - i, q.1 - j, q.2 - k);
        let g = |a: i32, b: i32, c: i32| {
            let n = hash(i as i32 + a, j as i32 + b, k as i32 + c, self.rec.seed ^ (h * 64.0) as u32);
            let at = V((i + a as f32) * h, (j + b as f32) * h, (k + c as f32) * h);
            let slot = n as usize & 65535;
            if let Some(v) = NEAR.with(|t| {
                let t = t.borrow();
                if t[slot].0 == at && t[slot].2 == self.key {
                    Some(t[slot].1)
                } else {
                    None
                }
            }) {
                return v;
            }
            let v = self.mass(at);
            NEAR.with(|t| t.borrow_mut()[slot] = (at, v, self.key));
            v
        };
        let l = |a: f32, b: f32, t: f32| a + (b - a) * t;
        l(
            l(l(g(0, 0, 0), g(1, 0, 0), u), l(g(0, 1, 0), g(1, 1, 0), u), v),
            l(l(g(0, 0, 1), g(1, 0, 1), u), l(g(0, 1, 1), g(1, 1, 1), u), v),
            w,
        )
    }
    #[inline]
    fn body(&self, p: V, fp: f32) -> f32 {
        self.mass_near(p, [0.5, 1.0, 1.8, 3.0][grade(fp)])
    }
    #[inline]
    fn block(&self, p: V, h: f32, l: f32, k: i32) -> [i32; 3] {
        let s = self.rec.seed;
        let (la, lb, lc) = self.edges(l);
        let g = gn(p * (0.36 / l), s + 30 + k as u32);
        let e = gn(p * (0.41 / l), s + 130 + k as u32);
        let (ka, kb) = match self.rec.kind {
            Kind::Limestone => (0.62, 0.42),
            Kind::Quartzite => (0.34, 0.20),
            Kind::Basalt => (0.2, 0.15),
        };
        let w = h / lc + kb * g;
        let iw = w.floor() as i32;
        let hw = hash(iw, k, 3, s + 31);
        let iu = ((p.0 * self.e1.0 + p.1 * self.e1.1) / la + bit(hw, 1) + ka * e).floor() as i32;
        let v = (p.0 * self.e2.0 + p.1 * self.e2.1) / lb + bit(hw, 2) + 0.5 * bit(hash(iu, iw, k, s + 33), 1)
            - ka * g;
        [iu, v.floor() as i32, iw]
    }
    fn edges(&self, l: f32) -> (f32, f32, f32) {
        match self.rec.kind {
            Kind::Quartzite => (1.15 * l, 0.85 * l, 0.62 * l),
            Kind::Limestone => (l, 0.9 * l, 1.15 * l),
            Kind::Basalt => (0.9 * l, 0.9 * l, 2.2 * l),
        }
    }
    fn name(&self, i: [i32; 3], k: i32) -> u32 {
        hash(i[0], i[1], i[2], self.rec.seed + 34 + 7 * k as u32)
    }
    fn middle(&self, i: [i32; 3], l: f32, k: i32) -> V {
        let s = self.rec.seed;
        let (la, lb, lc) = self.edges(l);
        let hw = hash(i[2], k, 3, s + 31);
        let u = (i[0] as f32 + 0.5 - bit(hw, 1)) * la;
        let v = (i[1] as f32 + 0.5 - bit(hw, 2) - 0.5 * bit(hash(i[0], i[2], k, s + 33), 1)) * lb;
        let (x, y) = (self.g1.0 * u + self.g2.0 * v, self.g1.1 * u + self.g2.1 * v);
        V(x, y, (i[2] as f32 + 0.5) * lc - self.beds(V(x, y, 0.0)))
    }
    fn column(&self, p: V, l: f32) -> (V, [i32; 3], f32) {
        let s = self.rec.seed;
        let bw = 0.05 * gn(p * (1.0 / 40.0), s + 40);
        let (_, e, h, x, y) = cell2(p.0 / l + bw * 3.0 + 0.012 * p.2 / l, p.1 / l - bw * 3.0, 0.62, s + 41);
        let tall = 3.2 * l;
        let w = p.2 / tall + bit(h, 9);
        let iw = w.floor();
        (V(p.0 + x * l, p.1 + y * l, p.2 + (iw + 0.5 - w) * tall), [h as i32, iw as i32, 5], e * l)
    }
    fn vote(&self, i: [i32; 3], l: f32, k: usize, col: Option<V>, fp: f32) -> f32 {
        let h = self.name(i, k as i32);
        let k0 = k;
        let k = k + if l < 3.0 { 16 * grade(fp) } else { 0 };
        let slot = (h ^ (k as u32).wrapping_mul(0x9e37)) as usize & 8191;
        let key = (i[0] as u32 as u128)
            | (i[1] as u32 as u128) << 32
            | ((i[2] as u32 & 0xffffff) as u128) << 64
            | (k as u128) << 88
            | (self.key as u128) << 96;
        let c = col.unwrap_or_else(|| self.middle(i, l, k0 as i32));
        let luck = if self.rec.kind == Kind::Limestone { 0.24 } else { 0.32 };
        let grp =
            if l < 0.8 { 1.0 } else { 1.0 + 0.9 * gn(c * (1.0 / (5.0 * l)), self.rec.seed + 35 + k0 as u32) };
        let v = if l < 3.0 { self.body(c, fp) } else { self.mass(c) }
            + l * luck * 2.0 * (bit(h, 7) - 0.5) * grp.max(0.15);
        KEPT.with(|t| t.borrow_mut()[slot] = (key, v));
        v
    }

    pub fn solid(&self, p: V, fp: f32) -> f32 {
        let m = self.body(p, fp);
        let near = 0.8 * self.big + 2.0;
        if m.abs() > near {
            return m;
        }
        let mut v = 0.0;
        let mut rest = 1.0;
        let s = self.rec.seed;
        let hb = self.beds(p);
        for (k, (l, share)) in self.sizes.iter().enumerate() {
            let on = smooth(2.2, 4.4, l / fp);
            if on <= 0.0 {
                break;
            }
            let share = share * on;
            v += share
                * if self.rec.kind == Kind::Basalt && *l < 14.0 && *l > 1.6 {
                    let (c, i, _) = self.column(p, *l);
                    self.vote(i, *l, k, Some(c), fp)
                } else {
                    self.vote(self.block(p, hb, *l, k as i32), *l, k, None, fp)
                };
            rest -= share;
        }
        v += rest * m;
        let round = match self.rec.kind {
            Kind::Limestone => 0.34,
            Kind::Quartzite => 0.13,
            Kind::Basalt => 0.05,
        };
        v += round
            * (2.2 * gn(p * 0.21, s + 50) * smooth(12.0, 3.0, fp)
                + 0.9 * gn(p * 0.55, s + 51) * smooth(4.0, 1.0, fp)
                + 0.35 * gn(p * 1.7, s + 52) * smooth(1.2, 0.3, fp)
                + 0.13 * gn(p * 5.3, s + 53) * smooth(0.4, 0.1, fp)
                + 0.05 * gn(p * 15.0, s + 54) * smooth(0.13, 0.03, fp));
        if fp < 0.25 {
            v += 0.05 * facet(p * 1.1, 0.8, s + 55) + 0.02 * facet(p * 3.7, 0.8, s + 56);
        }
        v = v.min(m + 0.14 * self.big + 1.2);
        if self.rec.kind == Kind::Limestone && fp < 2.0 {
            let u = gn(V(p.0 / 1.9, p.1 / 1.9, p.2 / 26.0), s + 57);
            v -= 0.35 * smooth(0.15, 0.5, u) * smooth(2.0, 0.7, fp);
        }
        v
    }
    pub fn paint(&self, p: V, n: V, fp: f32, near: bool) -> (V, V, f32) {
        let s = self.rec.seed;
        let hb = self.beds(p);
        let (id, f, hard, th) = self.bed(hb);
        let hv = hash(id, 0, 3, 905);
        let keep = |l: f32| smooth(1.2, 3.0, l / fp);
        if !near {
            let c = mix(soft_of(self.rec.kind).0, soft_of(self.rec.kind).1, 0.5)
                * (0.62 + 0.25 * gn(p * (1.0 / 40.0), s + 60));
            let green = smooth(0.30, 0.75, n.2 + 0.3 * gn(p * (1.0 / 9.0), s + 76)) * self.mossy;
            return (mix(c, V(0.055, 0.072, 0.02), green), n, 1.0);
        }
        let (skin, soft, fresh, iron) = match self.rec.kind {
            Kind::Quartzite => (
                V(0.225, 0.170, 0.130),
                V(0.205, 0.128, 0.088),
                V(0.42, 0.315, 0.235),
                V(0.34, 0.165, 0.085),
            ),
            Kind::Limestone => (
                V(0.230, 0.222, 0.200),
                V(0.200, 0.180, 0.145),
                V(0.45, 0.405, 0.325),
                V(0.36, 0.245, 0.135),
            ),
            Kind::Basalt => (
                V(0.105, 0.100, 0.096),
                V(0.120, 0.082, 0.062),
                V(0.155, 0.150, 0.146),
                V(0.19, 0.105, 0.058),
            ),
        };
        let bedc = mix(mix(soft, skin, smooth(0.2, 0.6, hard)), skin, 1.0 - keep(th))
            * (1.0 + 0.30 * bell(hv, 2) * keep(th)).clamp(0.55, 1.6);
        let lam = gn(V(hb / 1.9, bit(hv, 3) * 40.0, 0.5), 906) * keep(1.9)
            + 0.7 * gn(V(hb / 0.5, bit(hv, 3) * 40.0, 0.5), 907) * keep(0.5)
            + 0.5 * gn(V((hb + 0.25 * (p.0 + p.1)) / 0.16, 3.0, 0.5), 908) * keep(0.16);
        let wide = gn(p * (1.0 / 95.0), s + 60) + 0.6 * gn(p * (1.0 / 31.0), s + 61);
        let speck = grain(p, 1.4, fp, s + 62);
        let mut c = bedc * ((0.10 * lam * (1.0 - 0.4 * hard) + 0.26 * wide + 0.16 * speck).exp());
        let _ = f;
        let warm = gn(p * (1.0 / 38.0), s + 63) + 0.7 * gn(p * (1.0 / 11.0), s + 64);
        c = mix(c, iron * (c.lum() / iron.lum()), 0.40 * smooth(0.0, 0.8, warm));
        let e = p + n * (0.8 + 1.5 * fp);
        let mut dry = smooth(0.05, -0.55, n.2) * 0.55;
        for (u, k) in [(5.0f32, 0.35f32), (16.0, 0.30)] {
            if self.mass(V(e.0, e.1, e.2 + u)) > 0.0 {
                dry += k;
            }
        }
        let dry = sat(dry);
        c = mix(
            c,
            mix(fresh, iron, sat(0.45 + 0.5 * warm)) * (1.0 + 0.2 * speck),
            0.62 * dry * smooth(-0.6, 0.3, wide),
        );
        for q in &self.cuts {
            if q.fresh {
                let d = (q.d - p.dot(q.n)).abs();
                let near = 0.05 * self.rec.r + 3.0;
                c = mix(
                    c,
                    fresh * (1.0 + 0.18 * speck + 0.1 * wide),
                    0.75 * smooth(near, 0.4 * near, d)
                        * smooth(-0.8, 0.1, gn(p * (1.0 / 24.0), s + 65) + 0.35),
                );
            }
        }
        for l in [9.0f32, 3.4, 1.3] {
            if l > 2.5 * fp {
                let q = p + n * (0.3 * l);
                let h = self.name(self.block(q, self.beds(q), l, 90), 90);
                if bit(h, 5) < 0.045 {
                    c = mix(c, fresh * (1.0 + 0.2 * speck), 0.6 * (1.0 - dry));
                }
            }
        }
        let steep = smooth(0.75, 0.35, n.2.abs());
        let mut wet = 0.0f32;
        for q in &self.seeps {
            let d = p - q.p;
            if d.2 > 1.0 || d.2 < -q.long {
                continue;
            }
            let side = V(-q.out.1, q.out.0, 0.0);
            let x = d.dot(side);
            let y = d.dot(q.out);
            let w = q.wide * (1.0 + 0.9 * (-d.2 / q.long));
            let a = (x + 0.25 * w * gn(V(p.2 / 14.0, p.0 / 40.0, 0.5), s + 66)) / w;
            if y.abs() < 0.35 * self.rec.r {
                wet = wet.max((-a * a).exp() * (1.0 + d.2 / q.long).max(0.0).sqrt());
            }
        }
        let st = |a: f32, b: f32, q: u32| gn(V(p.0 / a, p.1 / a, p.2 / b), s + q);
        let streak =
            st(3.4, 80.0, 67) + 0.7 * st(1.2, 40.0, 68) * keep(1.2) + 0.5 * st(0.35, 14.0, 69) * keep(0.35);
        let zone = st(26.0, 160.0, 70) + 0.35 * (self.rec.wet - 0.5);
        let run = smooth(0.0, 0.7, streak + 1.2 * zone) * steep * (1.0 - 0.8 * dry);
        c = mix(c, c * 0.30 + V::all(0.008), 0.72 * run * (0.4 + 0.6 * self.rec.wet));
        let wet = sat(wet + 0.35 * run * self.rec.wet);
        c = c * (1.0 - 0.52 * wet);
        let mut rough = 0.9 - 0.58 * wet;
        let li = gn(p * 0.8, s + 71)
            + 0.6 * gn(p * 2.9, s + 72) * keep(0.4)
            + 0.5 * gn(p * 9.0, s + 73) * keep(0.12);
        let w = smooth(0.25, 0.55, li) * (1.0 - wet) * (1.0 - dry) * 0.42;
        c = mix(c, if gn(p * 0.5, s + 74) > 0.35 { V(0.33, 0.28, 0.13) } else { V(0.27, 0.285, 0.235) }, w);
        let alive = self.mossy;
        let damp = self.rec.wet;
        let mz = 0.9 * n.2
            + 0.55 * gn(p * (1.0 / 17.0), s + 75)
            + 0.42 * gn(p * (1.0 / 5.0), s + 76)
            + 0.35 * gn(p * 0.8, s + 77) * keep(1.2)
            + 0.25 * gn(p * 3.5, s + 78) * keep(0.3);
        let mo = smooth(0.42, 0.80, mz + 0.55 * damp - 0.42 + 0.55 * wet)
            * alive
            * (1.0 - 0.75 * dry * (1.0 - wet));
        if mo > 0.0 {
            let t = sat(0.5 + 0.7 * gn(p * 0.35, s + 79) + 0.35 * speck);
            c = mix(
                c,
                mix(V(0.030, 0.046, 0.013), V(0.082, 0.098, 0.028), t) * (1.0 + 0.45 * speck),
                0.93 * mo,
            );
            rough = rough + (1.0 - rough) * mo;
        }
        let mut n = n;
        if near {
            let e = (0.7 * fp).max(0.002);
            let f = |q: V| {
                let mut v = 0.0;
                let mut a = 0.055f32;
                let mut l = 2.2f32;
                for k in 0..9 {
                    if l < 2.0 * fp {
                        break;
                    }
                    v += a * gn(q * (1.0 / l), s + 80 + k) * smooth(2.0, 4.0, l / fp);
                    l *= 0.45;
                    a *= 0.50;
                }
                let y = self.beds(q);
                v + 0.05 * gn(V(y / 0.5, bit(hv, 3) * 40.0, 0.5), 907) * keep(0.5)
                    + if mo > 0.3 { 0.018 * gn(q * 26.0, s + 81) * smooth(0.08, 0.01, fp) } else { 0.0 }
            };
            let a = f(p);
            let g = V(f(p + V(e, 0.0, 0.0)) - a, f(p + V(0.0, e, 0.0)) - a, f(p + V(0.0, 0.0, e)) - a)
                * (1.0 / e);
            let g = g - n * g.dot(n);
            let k = g.len();
            n = (n - g * (1.0f32.min(0.9 / k.max(1e-6)))).unit();
        }
        (V(c.0.max(0.008), c.1.max(0.008), c.2.max(0.007)), n, rough)
    }
    pub fn grad(&self, p: V, e: f32) -> (f32, V) {
        let f = |q: V| self.solid(q, e);
        let v = f(p);
        (
            v,
            V(
                f(p + V(e, 0.0, 0.0)) - f(p - V(e, 0.0, 0.0)),
                f(p + V(0.0, e, 0.0)) - f(p - V(0.0, e, 0.0)),
                f(p + V(0.0, 0.0, e)) - f(p - V(0.0, 0.0, e)),
            ) * (0.5 / e),
        )
    }
}
