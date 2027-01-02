use super::{math::*, mats::*};
#[derive(Clone, Copy)]
pub struct Sun {
    pub at: V,
    pub rad: f64,
    pub temp: f64,
    pub share: f64,
    pub via: Option<Via>,
}

#[derive(Clone, Copy)]
pub struct Via {
    pub c: V,
    pub axis: V,
    pub lean: f64,
    pub reach: f64,
    pub soft: f64,
    pub sectors: usize,
    pub phase: f64,
    pub beam: bool,
    pub wide: f64,
}
impl Via {
    fn dir(&self, p: V) -> V {
        if self.beam {
            return self.axis;
        }
        let q = p - self.c;
        let mut e = q - self.axis * q.dot(self.axis);
        if self.sectors > 0 {
            let (x, y) = frame(self.axis);
            let st = TAU / self.sectors as f64;
            let a = (e.dot(y).atan2(e.dot(x)) + PI - self.phase) / st;
            let a = a.round() * st + self.phase;
            e = -(x * a.cos() + y * a.sin())
        }
        (e.norm() * -self.lean.cos() + self.axis * self.lean.sin()).norm()
    }
}
impl Sun {
    pub fn half(&self, l: f64) -> f64 {
        self.via.map_or(self.rad / l, |w| w.soft)
    }
    pub fn see(&self, p: V, b: &Band) -> (V, f64, V) {
        if let Some(w) = &self.via {
            let k = if w.wide > 0.0 && (p - w.c).cross(w.axis).len() > w.wide { 0.0 } else { 1.0 };
            return (w.dir(p), w.reach, b.body(self.temp) * (SUN_SR * self.share * k));
        }
        let d = self.at - p;
        let l = d.len();
        (d / l, l, b.body(self.temp) * (PI * (self.rad / l).powi(2) * self.share))
    }
}
pub struct Seen {
    pub light: V,
    pub through: V,
    pub near: f64,
}
pub trait Far: Sync + Send {
    fn look(&self, b: &Band, suns: &[Sun], o: V, d: V, far: f64, angle: f64, rough: bool, dice: f64) -> Option<Seen>;
    fn shade(&self, b: &Band, p: V, d: V) -> V;
    fn tell(&self) -> Option<Vec<f64>> {
        None
    }
    fn fume(&self) -> Option<Vec<u32>> {
        None
    }
    fn puffs(&self) -> Option<Vec<f64>> {
        None
    }
    fn ring(&self) -> Option<Vec<f64>> {
        None
    }
}
#[derive(Clone, Copy, PartialEq)]
pub enum Kind {
    Living,
    Bare,
    Ice,
}
pub struct Globe {
    pub c: V,
    pub r: f64,
    pub turn: M,
    pub kind: Kind,
    pub seed: u32,
    pub air: f64,
    pub cloud: f64,
    pub sea: f64,
    pub towns: f64,
    pub tint: [f64; 8],
    table: Vec<[f64; 3]>,
}
pub fn ball(o: V, d: V, c: V, r: f64) -> Option<(f64, f64)> {
    let q = o - c;
    let b = q.dot(d);
    let cc = (q - d * b).len();
    if cc > r {
        return None;
    }
    let h = ((r - cc) * (r + cc)).sqrt();
    Some((-b - h, -b + h))
}
const TOP: f64 = 70e3;
const HR: f64 = 8.4e3;
const HM: f64 = 1.3e3;
const NH: usize = 48;
const NM: usize = 128;
include!("globe_surface.rs");
impl Far for Globe {
    fn tell(&self) -> Option<Vec<f64>> {
        let t = &self.turn;
        let k = match self.kind {
            Kind::Living => 0.0,
            Kind::Bare => 1.0,
            Kind::Ice => 2.0,
        };
        let mut o = vec![
            self.c.0,
            self.c.1,
            self.c.2,
            self.r,
            t.0 .0,
            t.0 .1,
            t.0 .2,
            t.1 .0,
            t.1 .1,
            t.1 .2,
            t.2 .0,
            t.2 .1,
            t.2 .2,
            k,
            self.seed as f64,
            self.air,
            self.cloud,
            self.sea,
            self.towns,
        ];
        o.extend(self.tint);
        Some(o)
    }
    fn look(&self, b: &Band, suns: &[Sun], o: V, d: V, far: f64, angle: f64, rough: bool, dice: f64) -> Option<Seen> {
        let top = if self.air > 0.0 { TOP } else { 0.0 };
        let (a, e) = ball(o, d, self.c, self.r + top)?;
        if e <= 0.0 || a > far {
            return None;
        }
        let a = a.max(0.0);
        let hit = ball(o, d, self.c, self.r).map(|h| h.0).filter(|&t| t > 0.0 && t < far);
        let end = hit.unwrap_or(e).min(far);
        let mut light = V::default();
        let mut through = V::all(1.0);
        if self.air > 0.0 && b.kind != BandKind::Thermal {
            let be = self.betas(b);
            let n = if rough { 6 } else { 22 };
            let mid = clamp((self.c - o).dot(d), a, end);
            let mut last = a;
            let mut cum = [0.0; 3];
            for i in 0..n {
                let x = (i + 1) as f64 / n as f64;
                let t = if hit.is_some() {
                    a + (end - a) * (1.0 - (1.0 - x).powf(1.6))
                } else if x < 0.5 {
                    mid - (mid - a) * (1.0 - 2.0 * x).powf(1.5)
                } else {
                    mid + (end - mid) * (2.0 * x - 1.0).powf(1.5)
                };
                let dt = t - last;
                if dt <= 0.0 {
                    continue;
                }
                let q = o + d * (last + dt * (0.5 + 0.8 * (dice - 0.5)));
                last = t;
                let r = q - self.c;
                let l = r.len();
                let h = l - self.r;
                let k = Self::dens(h.max(0.0));
                let half = [cum[0] + k[0] * dt * 0.5, cum[1] + k[1] * dt * 0.5, cum[2] + k[2] * dt * 0.5];
                for j in 0..3 {
                    cum[j] += k[j] * dt
                }
                for s in suns {
                    let (sd, _, e) = s.see(q, b);
                    let m = r.dot(sd) / l;
                    let sp = self.path(h, m);
                    if sp[0] > 1e8 {
                        continue;
                    }
                    let tr = self.dim([half[0] + sp[0], half[1] + sp[1], half[2] + sp[2]], &be);
                    let c = d.dot(sd);
                    let pr = phase_cs(c, 0.0);
                    let pm = phase_hg(c, 0.76);
                    light += e * tr * (be.0 * (k[0] * (pr + 0.022)) + be.1 * (k[1] * pm)) * dt
                }
            }
            through = self.dim(cum, &be)
        }
        if let Some(t) = hit {
            let n = (o + d * t - self.c).norm();
            let mu = n.dot(-d).max(0.03);
            light += through * self.ground(b, suns, n, d, angle * t / self.r / mu.sqrt(), rough);
            return Some(Seen { light, through: V::default(), near: a.max(t * 0.0) });
        }
        Some(Seen { light, through, near: a })
    }
    fn shade(&self, b: &Band, p: V, d: V) -> V {
        let q = p - self.c;
        let m = q.dot(d);
        let c = (q - d * m).len();
        if m >= 0.0 {
            if self.air > 0.0 && q.len() < self.r + TOP {
                return self.dim(self.path(q.len() - self.r, m / q.len()), &self.betas(b));
            }
            return V::all(1.0);
        }
        if c < self.r {
            return V::default();
        }
        if self.air <= 0.0 || c > self.r + TOP {
            return V::all(1.0);
        }
        let k = self.path(c - self.r, 0.0);
        self.dim([2.0 * k[0], 2.0 * k[1], 2.0 * k[2]], &self.betas(b))
    }
}
