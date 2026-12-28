use crate::{coat::*, deer::*, gait::*, m::*};
pub struct Ground {
    nets: Vec<(f32, f32, f32, usize, Vec<f32>)>,
    pub water: Option<f32>,
}
impl Ground {
    pub fn top(&self, x: f32, y: f32) -> f32 {
        self.at(x, y).max(self.water.unwrap_or(-1e9))
    }
    pub fn of(f: &[f32]) -> Ground {
        if f.is_empty() {
            return Ground::flat();
        }
        let n = f[3] as usize;
        Ground { nets: vec![(f[0], f[1], f[2], n, f[4..4 + n * n].to_vec())], water: None }
    }
    pub fn flat() -> Ground {
        Ground { nets: vec![], water: None }
    }
    pub fn at(&self, x: f32, y: f32) -> f32 {
        for (x0, y0, d, n, z) in &self.nets {
            let (u, v) = ((x - x0) / d, (y - y0) / d);
            if u < 0.0 || v < 0.0 || u >= (*n - 1) as f32 || v >= (*n - 1) as f32 {
                continue;
            }
            let (i, j) = (u as usize, v as usize);
            let (p, q) = (u - i as f32, v - j as f32);
            let g = |a: usize, b: usize| z[b * n + a];
            return (g(i, j) * (1.0 - p) + g(i + 1, j) * p) * (1.0 - q) + (g(i, j + 1) * (1.0 - p) + g(i + 1, j + 1) * p) * q;
        }
        0.0
    }
}
pub fn four(seed: f32, k: i32) -> [f32; 4] {
    let mut r = Rng::new((seed * 977.0) as i64 as u64, k as i64 as u64);
    [r.u(), r.u(), r.u(), r.u()]
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Doing {
    Alert,
    Graze,
    Look,
    Go(f32),
}
#[derive(Clone, Copy, Debug)]
pub enum Who {
    Doe,
    Buck,
    Fawn,
    Ox,
    Fox,
    Wolf,
    Gazelle,
    Marmot,
}
#[derive(Clone, Debug)]
pub struct Actor {
    pub x: f32,
    pub y: f32,
    pub head: f32,
    pub doing: Doing,
    pub seed: f32,
    pub who: Who,
    pub winter: bool,
    pub sees: Option<(f32, f32)>,
    pub curve: f32,
}
/// source: ESTIMATE, 5% size and 20% pigment spread (withers, m)
pub fn person(a: &Actor) -> (f32, Build, Coat) {
    let r = four(a.seed, 1);
    let q = four(a.seed, 2);
    let s = |x: f32, k: f32| 1.0 + (x - 0.5) * 2.0 * k;
    let mut b = Build {
        leg: s(r[0], 0.03),
        neck: s(r[1], 0.05),
        thick_neck: s(r[2], 0.05),
        girth: s(r[3], 0.07),
        belly: 1.0 + 0.18 * q[0],
        bone: s(q[1], 0.05),
        muscle: s(q[2], 0.05),
        head: s(q[3], 0.03),
        muzzle: s(r[2], 0.04),
        ear: s(q[1], 0.06),
        length: s(r[1], 0.03),
        rump: s(r[0], 0.05),
        ..Build::ONE
    };
    let mut c = if a.winter { Coat::WINTER } else { Coat::SUMMER };
    let k = s(four(a.seed, 3)[0], 0.20);
    let e = s(four(a.seed, 3)[1], 0.25);
    for p in [&mut c.back, &mut c.flank, &mut c.leg, &mut c.neck, &mut c.face] {
        p.eu *= k * e;
        p.ph *= k;
    }
    c.seed = 1.0 + (a.seed * 7.31) % 50.0;
    let mut h = 0.90 * s(r[3], 0.05);
    let sc = |c: &mut Coat,
              back: (f32, f32),
              flank: (f32, f32),
              under: (f32, f32),
              leg: (f32, f32),
              neck: (f32, f32),
              face: (f32, f32)| {
        let q = |x: (f32, f32)| Pig { eu: x.0 * k * e, ph: x.1 * k };
        c.back = q(back);
        c.flank = q(flank);
        c.under = q(under);
        c.leg = q(leg);
        c.neck = q(neck);
        c.face = q(face);
    };
    match a.who {
        Who::Ox => {
            h *= 1.62;
            b = Build {
                leg: 0.90 * b.leg,
                neck: 0.80,
                thick_neck: 1.55,
                girth: 1.30 * b.girth,
                belly: 1.35,
                bone: 1.42,
                muscle: 1.25,
                head: 1.18,
                muzzle: 1.45,
                ear: 0.72,
                length: 1.06,
                rump: 1.05,
                tail: 3.4,
                brush: 0.75,
                horn: 0.42,
                horn_kind: 1,
                eye: 0.80,
                skull: 1.10,
                ..b
            };
            sc(&mut c, (5.5, 3.0), (3.6, 2.6), (1.6, 1.4), (5.0, 2.0), (6.5, 2.4), (6.0, 2.0));
            c.length *= 1.1;
            c.rump = 0.0;
            c.band = 0.0;
            c.plume = 0.7;
        }
        Who::Gazelle => {
            h *= 0.78;
            b.horn = 0.36;
            b.horn_kind = 1;
            b.leg *= 1.06;
            b.bone *= 0.88;
            b.girth *= 0.94;
            b.ear *= 0.95;
            sc(&mut c, (0.7, 3.2), (0.5, 2.6), (0.02, 0.05), (0.4, 1.6), (0.6, 2.4), (0.5, 1.8));
            c.length *= 0.7;
        }
        Who::Fox | Who::Wolf => {
            let wolf = matches!(a.who, Who::Wolf);
            h *= if wolf { 0.86 } else { 0.42 };
            b = Build {
                paw: 1.0,
                cannon: 0.66,
                ankle: 0.50,
                leg: if wolf { 0.98 } else { 0.90 } * b.leg,
                neck: if wolf { 0.60 } else { 0.50 },
                thick_neck: if wolf { 1.35 } else { 1.15 },
                girth: 0.86 * b.girth,
                belly: 0.72,
                bone: if wolf { 1.18 } else { 1.10 },
                muscle: 0.88,
                head: if wolf { 1.22 } else { 1.42 },
                muzzle: if wolf { 0.98 } else { 0.74 },
                snout: if wolf { 0.80 } else { 0.78 },
                skull: 1.16,
                front: 1.0,
                eye: 0.66,
                ear: if wolf { 0.78 } else { 1.12 },
                ear_w: 1.15,
                ear_tri: 1.0,
                length: if wolf { 1.02 } else { 1.12 },
                rump: 0.92,
                tail: if wolf { 2.6 } else { 3.4 },
                brush: 1.6,
                ..b
            };
            if wolf {
                sc(&mut c, (3.6, 1.0), (1.5, 0.9), (0.25, 0.4), (0.7, 0.9), (1.8, 0.9), (1.4, 0.9));
                c.length *= 1.35;
                c.lift = 0.20;
                c.clump = 0.45;
                c.plume = 1.3;
            } else {
                sc(&mut c, (0.55, 5.4), (0.30, 4.8), (0.02, 0.08), (0.45, 4.6), (0.4, 5.0), (0.35, 4.6));
                c.length *= 0.95;
                c.lift = 0.19;
                c.clump = 0.4;
                c.socks = 1.0;
                c.tip = 1.0;
                c.ears = 0.9;
                c.plume = 1.5;
            }
            c.rump = 0.0;
            c.band = 0.0;
        }
        Who::Marmot => {
            h *= 0.215;
            b = Build {
                paw: 1.0,
                cannon: 0.55,
                ankle: 0.45,
                leg: 0.62,
                neck: 0.42,
                thick_neck: 1.55,
                girth: 1.45 * b.girth,
                belly: 1.5,
                bone: 1.45,
                muscle: 1.0,
                head: 1.42,
                muzzle: 0.98,
                snout: 0.62,
                skull: 1.14,
                front: 0.25,
                eye: 0.62,
                ear: 0.30,
                ear_w: 1.5,
                ear_tri: 0.0,
                length: 1.02,
                rump: 1.0,
                tail: 2.4,
                brush: 1.3,
                ..b
            };
            sc(&mut c, (3.4, 2.2), (2.0, 2.0), (0.9, 1.8), (1.4, 2.0), (2.4, 2.0), (3.0, 1.6));
            c.length *= 0.55;
            c.lift = 0.24;
            c.clump = 0.4;
            c.rump = 0.0;
            c.band = 0.0;
            c.plume = 1.4;
        }
        Who::Doe => {}
        Who::Buck => {
            h *= 1.09;
            b.thick_neck *= 1.22;
            b.muscle *= 1.10;
            b.girth *= 1.05;
            b.bone *= 1.07;
            b.head *= 0.98;
            b.horn = 0.36;
        }
        Who::Fawn => {
            h *= 0.62;
            b.leg = 1.09;
            b.head = 1.24;
            b.muzzle = 0.90;
            b.ear = 1.18;
            b.neck = 0.86;
            b.thick_neck = 0.86;
            b.girth = 0.90;
            b.belly = 0.92;
            b.muscle = 0.88;
            b.bone = 1.10;
            b.length = 0.92;
            b.rump = 0.85;
            c.spots = 0.9;
            c.length *= 0.80;
        }
    }
    (h, b, c)
}
struct Lane<'a> {
    g: &'a Ground,
    x: f32,
    y: f32,
    a: f32,
    c: f32,
    h: f32,
}
impl Way for Lane<'_> {
    fn at(&self, s: f32) -> (f32, f32, f32) {
        let d = |s: f32| self.a + self.c * (s * 0.35).sin();
        let n = 24;
        let (mut x, mut y) = (self.x / self.h, self.y / self.h);
        let q = s / n as f32;
        for i in 0..n {
            let a = d((i as f32 + 0.5) * q);
            x += a.cos() * q;
            y += a.sin() * q;
        }
        (x, y, d(s))
    }
    fn high(&self, x: f32, y: f32) -> f32 {
        self.g.at(x * self.h, y * self.h) / self.h
    }
}
fn now_and_then(t: f32, seed: f32, k: i32, every: f32, long: f32) -> f32 {
    let s = t / every + four(seed, k)[0];
    let i = s.floor();
    let r = four(seed + i * 0.37, k + 100);
    let at = r[0] * (1.0 - long / every).max(0.0);
    let u = ((s - i) - at) * every / long;
    if r[1] < 0.75 && u > 0.0 && u < 1.0 {
        let q = 1.0 - (2.0 * u - 1.0).powi(2);
        q * q
    } else {
        0.0
    }
}
fn hold(t: f32, seed: f32, k: i32, every: f32) -> f32 {
    let s = t / every + four(seed, k)[0] * 7.0;
    let i = s.floor();
    let v = |i: f32| four(seed + i * 0.71, k + 200)[2] * 2.0 - 1.0;
    let u = ((s - i) * every / 0.7).min(1.0);
    let e = u * u * (3.0 - 2.0 * u);
    v(i - 1.0) + (v(i) - v(i - 1.0)) * e
}

pub fn act(p: &Plan, a: &Actor, g: &Ground, h: f32, t: f32, grav: f32) -> (Pose, M) {
    let lane = Lane { g, x: a.x, y: a.y, a: a.head, c: a.curve, h };
    let mut q;
    let m;
    if let Doing::Go(v) = a.doing {
        let st = stride(v / (grav * h).sqrt());
        let r = moving(p, &st, &lane, t * (grav / h).sqrt(), four(a.seed, 5)[0]);
        q = r.0;
        m = r.1;
        q.tail_side = 0.0;
        if v > 4.0 {
            q.tail = 1.1;
        }
    } else {
        q = Pose::stand(p);
        let r = four(a.seed, 6);
        let s = four(a.seed, 7);
        let graze = a.doing == Doing::Graze;
        m = hang(&turn_z(a.head), V::all(0.0), V(a.x / h, a.y / h, g.at(a.x, a.y) / h));
        let back = m.inv();
        let ease = if r[3] < 0.5 { 2 } else { 3 };
        let slack = if graze { 0.0 } else { 1.0 };
        for i in 0..4 {
            let u = four(a.seed, 10 + i as i32);
            let pair = 0.10 * (four(a.seed, 9)[(i / 2) as usize] - 0.5);
            let mut dx = 0.06 * (u[0] - 0.5) + if i & 1 == 0 { 1.0 } else { -1.0 } * (pair + 0.045 * pair.signum());
            if graze && i < 2 {
                dx = if (i == 0) == (r[0] < 0.5) { 0.16 + 0.05 * u[0] } else { -0.05 - 0.05 * u[0] };
            }
            if i == ease {
                dx += 0.05 * slack;
            }
            let dy = 0.03 * (u[1] - 0.5)
                + if graze && i < 2 {
                    if i == 0 {
                        0.03
                    } else {
                        -0.03
                    }
                } else {
                    0.0
                };
            let f = toe(p, i) + V(dx, dy, 0.0);
            let w = m.pt(f);
            let z = g.at(w.0 * h, w.1 * h) / h;
            let l = back.pt(V(w.0, w.1, z));
            q.feet[i].toe = l;
            if i == ease {
                q.feet[i].heel = 0.30 * slack;
                q.feet[i].sink = -0.05;
            } else {
                q.feet[i].sink = 0.05;
            }
        }
        let sway = 0.010 * noise(V(t * 0.21, a.seed, 3.0));
        let side = if ease == 2 { -1.0 } else { 1.0 };
        q.root = V(0.0, side * -0.012 * slack + sway, 0.0);
        q.roll = -side * 0.045 * slack;
        q.breath = 0.5 + 0.5 * (t * 6.2831853 / 3.2 + r[1] * 6.0).sin();
        let zf = 0.5 * (q.feet[0].toe.2 + q.feet[1].toe.2);
        let zh = 0.5 * (q.feet[2].toe.2 + q.feet[3].toe.2);
        q.pitch = ((zf - zh) / 0.84).atan() - if graze { 0.045 } else { 0.0 };
        q.root.2 = zh - 0.010;
        let turn = hold(t, a.seed, 20, 5.0);
        q.bend = 0.10 * (s[0] - 0.5) + 0.06 * turn;
        let want = a.sees.map(|(x, y)| {
            let mut d = (y - a.y).atan2(x - a.x) - a.head;
            while d > 3.1416 {
                d -= 6.2832;
            }
            while d < -3.1416 {
                d += 6.2832;
            }
            d
        });
        if graze {
            q.neck_yaw = 0.45 * (s[1] - 0.5) * 2.0 + 0.10 * turn;
            let bite = 0.012 * (t * 6.2831853 * 0.9 + r[2] * 6.0).sin();
            let ground = |q: &Pose| {
                let b = bones(p, q).0;
                let mo = b[HEAD as usize].pt(p.head_at(0.292, 0.0, -0.016));
                let w = m.pt(mo);
                let wet = g.water.map(|l| l > g.at(w.0 * h, w.1 * h)).unwrap_or(false);
                w.2 - g.top(w.0 * h, w.1 * h) / h + if wet { 0.045 } else { 0.0 }
            };
            let (mut lo, mut hi) = (0.0f32, 3.2f32);
            q.nod = -0.62 + bite * 2.0;
            for _ in 0..16 {
                let mid = 0.5 * (lo + hi);
                q.neck = [0.46, 0.26, 0.17, 0.11].map(|k| -k * mid);
                if ground(&q) > 0.045 + bite {
                    lo = mid;
                } else {
                    hi = mid;
                }
            }
            q.tilt = 0.10 * turn;
        } else {
            let y = match (a.doing, want) {
                (Doing::Alert, Some(d)) => d.max(-1.9).min(1.9),
                _ => 0.9 * turn,
            };
            q.neck_yaw = y * 0.62;
            q.look = y * 0.38;
            q.bend += 0.05 * y;
            let up = if a.doing == Doing::Alert { 0.05 } else { -0.10 + 0.10 * s[2] };
            q.neck = [-0.25 + up, up, up * 0.6, 0.10];
            q.neck[0] += 0.10 * s[3];
            q.nod = if a.doing == Doing::Alert { 0.10 } else { -0.05 } + 0.06 * hold(t, a.seed, 21, 3.7);
            q.tilt = 0.05 * hold(t, a.seed, 22, 4.3);
        }
        q.tail = 0.05;
        q.tail_side = 0.8 * now_and_then(t, a.seed, 30, 4.0, 0.7) * (t * 22.0).sin();
        for i in 0..2 {
            let f = now_and_then(t, a.seed, 31 + i as i32, 2.6, 0.32);
            let w = 0.5 + 0.5 * hold(t, a.seed, 35 + i as i32, 2.9);
            q.ear[i] =
                if a.doing == Doing::Alert { (0.10 * w + 0.5 * f, 0.0) } else { (0.15 + 0.65 * w + 0.4 * f, 0.10 + 0.35 * f) };
        }
    }
    let (z0, p0) = (q.root.2, q.pitch);
    let most = if let Doing::Go(v) = a.doing {
        if v / (grav * h).sqrt() > 1.4 {
            0.025
        } else {
            0.06
        }
    } else {
        0.14
    };
    for _ in 0..4 {
        let sh = bones(p, &q).1;
        let f = sh[0].max(sh[1]);
        let r = sh[2].max(sh[3]);
        if f.max(r) < 0.002 {
            break;
        }
        q.root.2 -= 1.1 * (r + 0.25 * f);
        q.pitch -= 0.9 * (f - r) / 0.84;
        q.root.2 = q.root.2.max(z0 - most);
        q.pitch = q.pitch.max(p0 - most * 0.9).min(p0 + most * 0.9);
    }
    (q, m)
}
