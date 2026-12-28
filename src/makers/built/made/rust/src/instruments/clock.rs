use super::{ground::Pose, math::*};
pub const MU: f64 = 3.986004418e14;
pub const RE: f64 = 6.371e6;
#[derive(Clone, Copy, Debug)]
pub struct Orbit {
    pub high: f64,
    pub tilt: f64,
    pub node: f64,
    pub start: f64,
    pub plate: f64,
    pub dull: f64,
    pub shine: f64,
    pub spread: f64,
}
#[derive(Clone, Copy, Debug)]
pub struct Watcher {
    pub lat: f64,
    pub turn: f64,
}
impl Watcher {
    pub fn frame(&self) -> (V, V, V, V) {
        let up = v(self.lat.cos() * self.turn.cos(), self.lat.cos() * self.turn.sin(), self.lat.sin());
        let east = v(-self.turn.sin(), self.turn.cos(), 0.);
        (up * RE, east, up.cross(east), up)
    }
}
pub struct Glimpse {
    pub to: V,
    pub dist: f64,
    pub lit: bool,
    pub mag: f64,
}
impl Orbit {
    pub fn rate(&self) -> f64 {
        (MU / (RE + self.high).powi(3)).sqrt()
    }
    pub fn at(&self, t: f64) -> V {
        let u = self.start + self.rate() * t;
        let r = RE + self.high;
        let p = v(u.cos(), u.sin() * self.tilt.cos(), u.sin() * self.tilt.sin()) * r;
        v(p.0 * self.node.cos() - p.1 * self.node.sin(), p.0 * self.node.sin() + p.1 * self.node.cos(), p.2)
    }
    pub fn seen(&self, t: f64, w: &Watcher, sun: V) -> Glimpse {
        let p = self.at(t);
        let (o, e, n, u) = w.frame();
        let q = p - o;
        let dist = q.len();
        let to = q / dist;
        let s = p.dot(sun);
        let lit = s > 0.0 || (p - sun * s).len() > RE;
        let mut f = 0.0;
        if lit {
            let c = clamp((-to).dot(sun), -1.0, 1.0);
            let b = c.acos();
            f += self.plate * self.dull * 2.0 / (3.0 * PI * PI) * (b.sin() + (PI - b) * b.cos()) * 4.0 / PI / (dist * dist);
            let nn = -p.norm();
            let m = nn * (2.0 * nn.dot(sun)) - sun;
            let off = m.dot(-to).clamp(-1.0, 1.0).acos();
            let sg = self.spread;
            f += self.plate * self.shine * nn.dot(sun).abs() * (-0.5 * (off / sg).powi(2)).exp() / (TAU * sg * sg) / (dist * dist)
        }
        Glimpse { to: v(to.dot(e), to.dot(n), to.dot(u)), dist, lit, mag: if f > 0.0 { -26.74 - 2.5 * f.log10() } else { 99.0 } }
    }
}
pub fn shell(seed: u64, planes: usize, each: usize, high: f64, tilt: f64) -> Vec<Orbit> {
    let mut r = R::new(seed, 1);
    (0..planes * each)
        .map(|i| {
            let (a, b) = (i / each, i % each);
            Orbit {
                high: high * (1.0 + 0.002 * r.n()),
                tilt,
                node: TAU * a as f64 / planes as f64,
                start: TAU * (b as f64 / each as f64 + a as f64 * 0.37 / each as f64) + 0.01 * r.n(),
                plate: r.r(6.0, 24.0),
                dull: 0.10,
                shine: 0.10,
                spread: r.r(0.02, 0.05),
            }
        })
        .collect()
}
pub fn strays(seed: u64, n: usize) -> Vec<Orbit> {
    (0..n)
        .map(|i| {
            let mut r = R::new(seed, 100 + i as u64);
            Orbit {
                high: 4.2e5 * (1.0 + 4.0 * r.u() * r.u()),
                tilt: [0.9, 1.71, 1.29, 1.13][r.i(4)] + 0.02 * r.n(),
                node: r.r(0., TAU),
                start: r.r(0., TAU),
                plate: 3.0 * (1.0 + 9.0 * r.u().powi(3)) * if r.u() < 0.012 { 70.0 } else { 1.0 },
                dull: 0.2,
                shine: 0.05,
                spread: 0.06,
            }
        })
        .collect()
}
pub fn clear_night(seed: u64, night: i64, clear: f64) -> bool {
    let f = |k: i64, s: u64| unit(hash2(seed ^ s, k as u64));
    let run = night.div_euclid(3);
    0.55 * f(run, 7) + 0.45 * f(night, 9) < clear_level(clear)
}
fn clear_level(p: f64) -> f64 {
    let (a, b) = (0.55, 0.45);
    let lim = |x: f64| -> f64 {
        if x < b {
            x * x / (2.0 * a * b)
        } else if x < a {
            (x - b * 0.5) / a
        } else {
            1.0 - (1.0 - x).powi(2) / (2.0 * a * b)
        }
    };
    let (mut l, mut h) = (0.0, 1.0);
    for _ in 0..50 {
        let m = (l + h) * 0.5;
        if lim(m) < p {
            l = m
        } else {
            h = m
        }
    }
    l
}
#[derive(Clone, Copy)]
pub struct Air {
    pub clear: bool,
    pub wind: f64,
    pub wet: f64,
}

pub fn roof(since: f64, until: f64, a: &Air) -> f64 {
    if !a.clear || a.wind > 18.0 || a.wet > 0.95 {
        return 0.0;
    }
    let go = |x: f64| {
        let t = clamp(x / 240.0, 0.0, 1.0);
        t * t * (3.0 - 2.0 * t)
    };
    go(since).min(go(until))
}
pub fn tracked(seed: u64, t: f64, lat: f64) -> Pose {
    let hold = 1200.0;
    let k = (t / hold).floor();
    let mark = |k: f64| {
        let mut r = R::new(seed, k as i64 as u64);
        (r.r(-0.9, 0.9), lat - r.r(0.2, 0.9))
    };
    let at = |k: f64, t: f64| -> V {
        let (ha0, dec) = mark(k);
        let ha = ha0 + 7.2921e-5 * (t - k * hold);
        let (sh, ch) = ha.sin_cos();
        v(-dec.cos() * sh, dec.sin() * lat.cos() - dec.cos() * ch * lat.sin(), dec.sin() * lat.sin() + dec.cos() * ch * lat.cos())
    };
    let u = t - k * hold;
    let slew = 150.0;
    let d = if u < slew {
        let s = u / slew;
        let s = s * s * (3.0 - 2.0 * s);
        let (a, b) = (at(k - 1.0, k * hold), at(k, t));
        let c = a.dot(b).clamp(-1.0, 1.0).acos();
        if c < 1e-6 {
            b
        } else {
            (a * ((1.0 - s) * c).sin() + b * (s * c).sin()) / c.sin()
        }
    } else {
        at(k, t)
    };
    Pose { az: d.0.atan2(d.1), alt: d.2.clamp(0.09, 1.0).asin(), open: 1.0, lat }
}
