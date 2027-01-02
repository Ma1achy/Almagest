use super::{
    globe::*,
    grow::{Craft, Fire},
    math::*,
    mats::*,
    size::{fuel, Burn},
    trace::Scene,
};
pub struct Jet {
    pub p: V,
    pub dir: V,
    pub x: V,
    pub y: V,
    pub at: Vec<(f64, f64)>,
    pub re: f64,
    pub all: f64,
    pub b: Burn,
    pub t0: f64,
    pub rho: f64,
    pub grit: f64,
    pub mach: f64,
    pub over: f64,
    pub pa: f64,
    pub speed: f64,
    pub time: f64,
    pub long: f64,
    pub theta: f64,
    pub film: f64,
    pub seed: u32,
    pub on: f64,
}
fn nu(m: f64, g: f64) -> f64 {
    let k = ((g + 1.0) / (g - 1.0)).sqrt();
    let q = (m * m - 1.0).max(0.0).sqrt();
    k * (q / k).atan() - q.atan()
}
pub struct Gas {
    pub take: V,
    pub toss: V,
    pub t: f64,
    pub own: V,
}
include!("jet.rs");
pub fn jets(c: &Craft, t: &T, pick: &dyn Fn(&Fire) -> bool, pa: f64, time: f64, on: f64) -> Vec<Jet> {
    let level = c.level;
    let mut g: Vec<Vec<Fire>> = vec![];
    for f in c.fires.iter().filter(|f| pick(f)) {
        let pt = c.pieces[f.piece].at;
        let mut f = *f;
        f.p = t.ap(pt.ap(f.p));
        f.dir = t.m.ap(pt.m.ap(f.dir)).norm();
        match g.iter_mut().find(|q| {
            q[0].stage == f.stage && q[0].piece == f.piece && q[0].burn == f.burn && (q[0].re / f.re - 1.0).abs() < 0.05
        }) {
            Some(q) => q.push(f),
            None => g.push(vec![f]),
        }
    }
    g.iter().map(|q| Jet::new(q, pa, time, level, on)).collect()
}
#[derive(Clone, Copy)]
pub struct Puff {
    pub p: V,
    pub r: f64,
    pub k: f64,
    pub al: f64,
}
pub struct Smoke {
    pub lo: V,
    pub hi: V,
    puffs: Vec<Puff>,
    ground: f64,
    n: [usize; 3],
    cell: f64,
    dens: Vec<f32>,
    pale: Vec<f32>,
    sun: Vec<f32>,
    sky: Vec<f32>,
    glow: Vec<[f32; 3]>,
    pub g: f64,
    pub fine: f64,
    pub seed: u32,
    pub drift: V,
    sunl: V,
    sund: V,
    pub skyl: V,
}
include!("smoke.rs");
pub struct Entry {
    pub p: V,
    pub dir: V,
    pub r: f64,
    pub speed: f64,
    pub rho: f64,
    pub time: f64,
    pub long: f64,
}
impl Entry {
    /// source: Sutton & Graves (1.74e-4, search; W/m2, K)
    pub fn heat(r: f64, v: f64, rho: f64) -> (f64, f64) {
        let q = 1.74e-4 * (rho / r).sqrt() * v.powi(3);
        (q, (q / (0.85 * SIGMA)).powf(0.25))
    }
}
impl Far for Entry {
    fn fume(&self) -> Option<Vec<u32>> {
        Some(crate::fume::entry(self))
    }
    fn look(&self, b: &Band, _: &[Sun], o: V, d: V, far: f64, angle: f64, rough: bool, dice: f64) -> Option<Seen> {
        let c = self.p - self.dir * (self.long * 0.45);
        let (a, e) = ball(o, d, c, self.long * 0.62)?;
        let (a, e) = (a.max(0.0), e.min(far));
        if a >= e {
            return None;
        }
        let n = if rough { 16 } else { 130 };
        let h = (e - a) / n as f64;
        let (x, y) = frame(self.dir);
        let mut l = V::default();
        let mut tr = V::all(1.0);
        let mut near = far;
        let r = self.r;
        let stand = r * 0.10;
        let (_, wall) = Entry::heat(r * 1.9, self.speed, self.rho);
        for i in 0..n {
            let t = a + h * (i as f64 + dice);
            let q = o + d * t - self.p;
            let s = q.dot(self.dir);
            let (u, w) = (q.dot(x), q.dot(y));
            let rr = (u * u + w * w).sqrt();
            let back = stand * 1.6 - s;
            if back < 0.0 {
                continue;
            }
            let shock = r * 1.12 * (back / (r * 0.55)).sqrt().min(1.0 + 0.16 * (back / r).max(0.0).powf(0.62));
            if rr > shock * 1.15 {
                continue;
            }
            let adv = self.time * self.speed * 0.02;
            let nn = fbm(v(u / r * 2.2, w / r * 2.2, (s + adv) / r * 0.35), 6, 0.62, angle * t / r * 2.2, 211);
            let lay = (0.75 + 0.9 * nn).max(0.1)
                * (-((rr - shock * 0.96) / (0.10 * r + 0.05 * back)).powi(2)).exp()
                * (-(back / (1.3 * r))).exp()
                + {
                    let bow = s + rr * rr / (3.8 * r);
                    7.0 * (-(bow / (0.055 * r)).abs()).exp()
                        * step(-0.32 * r, 0.02 * r, s)
                        * (1.0 - step(shock * 0.85, shock * 1.1, rr))
                };
            let wake = step(0.0, 0.4 * r, -s)
                * (-((rr + 0.35 * r * nn) / (r * (0.62 + 0.03 * back / r))).powi(4)).exp()
                * (-(back / (self.long * 0.30))).exp()
                * (0.35 + 2.1 * nn).max(0.0).powf(1.3)
                * 1.6;
            let k = self.rho * 1.2e3 * (self.speed / 7600.0).powi(5);
            let grit = 0.22 * k * wake / r;
            let ablt = wall * 0.93 * (-(back / (self.long * 0.8))).exp();
            let take = v(0.9, 1.0, 1.18) * grit;
            let own = if b.kind == BandKind::Visible {
                (V(1.0, 0.42, 0.30) * lay + V(1.0, 0.36, 0.20) * wake * 0.25) * (k * 90.0 / r)
            } else {
                V::default()
            };
            let e2 = take * h;
            if near == far && (lay > 1e-3 || wake > 1e-3) {
                near = t
            }
            l += tr * (b.body(ablt) * take + own) * h;
            tr = tr * e2.map(|x| (-x).exp())
        }
        if near == far {
            None
        } else {
            Some(Seen { light: l, through: tr, near })
        }
    }
    fn shade(&self, _: &Band, _: V, _: V) -> V {
        V::all(1.0)
    }
}
