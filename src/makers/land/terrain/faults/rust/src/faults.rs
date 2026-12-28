use crate::{forms::scatter, laws, math::*, terrain_noise::*, patch::Frame, plates::*};
#[derive(Clone, Copy, PartialEq, Debug)] pub enum Kind {   Open,   Thrust,   Slip }
#[derive(Clone, Copy, Debug)] pub struct Fault { pub x: f64, pub y: f64, pub c: f64, pub s: f64, pub len: f32, pub drop: f32, pub gape: f32, pub side: f32, pub kind: Kind, pub id: u32,   /** 0..1: how late in the story it came */ pub when: f32,   pub whole: f32 }
fn u(h: u32, k: i32) -> f32 { (hash(h as i32, k, 9, 0x77) >> 8) as f32 / 16777216.0 }
fn bump(h: u32, k: i32) -> f32 { (u(h, k) + u(h, k + 40) + u(h, k + 80) - 1.5) * 2.0 }
impl Fault {
    /// source: ESTIMATE, 2-3% bend of length (m)
    #[inline] pub fn bend(&self, l: f64, fine: f32) -> f32 { let mut a = 0f32; let mut w = self.len * 0.45; let mut k = 0; while w > fine * 2.0 && k < 9 { a += smooth(2.0, 4.0, w / fine) * 0.030 * w * noise([l / w as f64, 0.37 + (self.id & 1023) as f64, k as f64 * 3.1], 7100); w *= 0.41; k += 1 } a }
    /// Place along (-1..1) and across (m) a break, its wandering taken off.
    #[inline] pub fn read(&self, x: f64, y: f64, fine: f32) -> (f32, f32) { let (p, q) = (x - self.x, y - self.y); let l = p * self.c + q * self.s; let a = (q * self.c - p * self.s) as f32; let s = 2.0 * l as f32 / self.len; if s.abs() > 1.3 { return (s, a) } (s, a - self.bend(l, fine)) }
    pub fn spot(&self, l: f64, a: f64) -> (f64, f64) { let a = a + self.bend(l, 0.05) as f64; (self.x + l * self.c - a * self.s, self.y + l * self.s + a * self.c) }
    pub fn reach(&self) -> f64 { 0.5 * self.len as f64 }
}
#[derive(Clone, Copy, Debug)] pub struct Ask { pub strain: f32, pub strike: f64, pub face: f32, pub kind: Kind, pub lmax: f32, pub gape: f32, pub drop: f32 }
pub fn population(f: &Frame, half: f64, lmin: f32, lmax: f32, seed: u32, ask: &dyn Fn(f64, f64) -> Ask) -> Vec<Fault> {
    let mut o = vec![]; let mut l = lmax; let mut m = 0; while l > lmin {
        let lo = (l * 0.5).max(lmin); let gap = (l * 0.9) as f64;   let cap = ((half * 1.45).min(l as f64 * 70.0 + 150.0) + 0.6 * l as f64) / f.r; let real = std::f64::consts::FRAC_PI_2 * f.r / (((std::f64::consts::FRAC_PI_2 * f.r / gap) as usize).max(2).next_power_of_two() as f64);
        for t in 0..3u32 { for (d, h) in scatter(f.r, f.d, cap, gap, seed.wrapping_add(m * 131 + t * 17)) { let Some((x, y)) = f.xy(d) else { continue }; let a = ask(x, y); if a.strain <= 0.0 { continue }
            let n = laws::count(a.strain, a.gape, lo, lmin.min(a.lmax * 0.01), a.lmax) - laws::count(a.strain, a.gape, l, lmin.min(a.lmax * 0.01), a.lmax); let want = n * (real * real) as f32 / 3.0; if u(h, 1) > want { continue }
            let (p, q) = (pow(lo, -laws::C), pow(l, -laws::C)); let len = pow(mix(p, q, u(h, 2)), -1.0 / laws::C); let th = a.strike + 0.10 * bump(h, 3) as f64; let grown = exp(0.35 * bump(h, 4)); whole(&mut o, x, y, th, len, a, grown, h) } } l = lo; m += 1 } o
}
/// A long break is a row of parts that step aside and pass each other: overlap is about 4.2 times the step (Long 2011), and where a part has grown far past its fellow the ramp between them is cut through.
fn whole(o: &mut Vec<Fault>, x: f64, y: f64, th: f64, len: f32, a: Ask, grown: f32, h: u32) {
    let (c, s) = (cos(th), sin(th)); let parts = if len < 60.0 { 1 } else { 1 + (u(h, 5) * 2.6 + (len / 900.0).max(1.0).ln() * 0.9) as usize }; let face = if u(h, 6) < 0.86 { a.face } else { -a.face };
    let (drop, gape) = (a.drop * len * grown * face, a.gape * len * grown); let mut at = -0.5 * len; let when = u(h, 7);
    let cuts: Vec<f32> = { let w: Vec<f32> = (0..parts).map(|k| 0.6 + 0.9 * u(h, 20 + k as i32)).collect(); let t: f32 = w.iter().sum(); w.iter().map(|v| v / t * len).collect() }; let mut off = 0f32;
    for (k, seg) in cuts.iter().enumerate() { let step = if parts > 1 { seg * 0.05 * exp(0.6 * bump(h, 30 + k as i32)) } else { 0.0 }; let over = laws::RELAY * step; let l = seg + if parts > 1 { over } else { 0.0 }; let mid = at + 0.5 * seg; at += seg; let env = laws::along((2.0 * mid / len).clamp(-0.98, 0.98)).max(0.25); let id = hash(h as i32, k as i32, 3, 11);
        let turn_ = 0.05 * bump(h, 50 + k as i32) as f64; let (c2, s2) = (cos(th + turn_), sin(th + turn_)); let f = Fault { x: x + mid as f64 * c - off as f64 * s, y: y + mid as f64 * s + off as f64 * c, c: c2, s: s2, len: l, drop: drop * env, gape: gape * env, side: 0.0, kind: a.kind, id, when, whole: if k == 0 { len } else { 0.0 } }; o.push(f);
        if k + 1 < parts { let way = if u(h, 60 + k as i32) < 0.5 { -1.0 } else { 1.0 };
            if u(h, 70 + k as i32) < 0.55 { let (ex, ey) = (x + at as f64 * c - (off + way * step * 0.5) as f64 * s, y + at as f64 * s + (off + way * step * 0.5) as f64 * c); let t2 = th + way as f64 * 0.62; o.push(Fault { x: ex, y: ey, c: cos(t2), s: sin(t2), len: step * 2.1, drop: drop * env * 0.35, gape: (gape * env * 0.45).min(step * 0.06), side: 0.0, kind: a.kind, id: id ^ 0x5bd1, when, whole: 0.0 }) } off += way * step } }
}
pub struct Bins { n: usize, half: f64, v: Vec<Vec<u32>> }
impl Bins {
    pub fn new(fs: &[Fault], half: f64, n: usize, wide: &dyn Fn(&Fault) -> f64) -> Bins { let mut v = vec![vec![]; n * n]; let c = 2.0 * half / n as f64; for (k, f) in fs.iter().enumerate() { let r = wide(f) + 0.08 * f.len as f64; let l = f.reach() + r; let (ex, ey) = ((l * f.c.abs() + r * f.s.abs()), (l * f.s.abs() + r * f.c.abs())); let q = |z: f64| (((z + half) / c).floor()).clamp(0.0, n as f64) as usize; let (x0, x1, y0, y1) = (q(f.x - ex), (q(f.x + ex) + 1).min(n), q(f.y - ey), (q(f.y + ey) + 1).min(n));
        for y in y0..y1 { for x in x0..x1 { let (px, py) = ((x as f64 + 0.5) * c - half - f.x, (y as f64 + 0.5) * c - half - f.y); let a = (py * f.c - px * f.s).abs(); if a < r + 0.75 * c { v[y * n + x].push(k as u32) } } } } Bins { n, half, v } }
    #[inline] pub fn at(&self, x: f64, y: f64) -> &[u32] { let c = 2.0 * self.half / self.n as f64; let q = |z: f64| (((z + self.half) / c) as usize).min(self.n - 1); if x.abs() >= self.half || y.abs() >= self.half { return &[] } &self.v[q(y) * self.n + q(x)] }
}
