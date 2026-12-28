use super::{
    vector::V,
    map::*,
    noise::{bell, gn, hash},
    site::*,
};
use crate::core::*;
use crate::shore::Surf;
pub struct Coast {
    pub site: Site,
    pub map: Map,
    pub at: [f32; 2],
    pub seed: u32,
    pub tide: f32,
    pub linger: f32,
    pub l0: f32,
    cs: [f32; 2],
    pub strength: f32,
}
#[derive(Clone, Copy, Debug, Default)]
pub struct Loc {
    pub x: f32,
    pub y: f32,
    pub t: f64,
    pub h: [f32; 4],
    pub s: [f32; 4],
    pub xi: f32,
    pub k: f32,
    pub d: f32,
    pub dx: f32,
    pub dy: f32,
    pub rc: f32,
    pub rs: f32,
    pub wall: f32,
    pub wx: f32,
    pub wy: f32,
    pub kr: f32,
    pub lag: f32,
    pub tr: f32,
    pub q: f32,
    pub ux: f32,
    pub uy: f32,
    pub slope: f32,
    pub up: f32,
    pub past: f32,
    pub c: f32,
    pub a: f32,
    pub rag: f32,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Wave {
    pub n: i32,
    pub behind: f32,
    pub age: f32,
    pub h: f32,
    pub s: f32,
    pub size: f32,
}
pub fn size(n: i32, c: f32, sd: u32) -> f32 {
    let g = |k: u32| {
        let b = |j: i32| bell(hash(n + j, k as i32, 0, sd), 1);
        (0.55 * b(-1) + b(0) + 0.55 * b(1)) / 1.267
    };
    let u = c / 85.0;
    let v = |k: u32| 3.6 * gn(V(u, n as f32 * 0.71, k as f32 * 3.7), sd + 5);
    let a = (0.86 * g(1) + 0.5 * v(1)) * 0.5;
    let b = (0.86 * g(2) + 0.5 * v(2)) * 0.5;
    a.hypot(b).clamp(0.12, 1.9)
}
fn late(n: i32, c: f32, sd: u32) -> f32 {
    (0.10 * bell(hash(n, 9, 9, sd), 2) + 0.10 * gn(V(c / 60.0, n as f32 * 0.63, 0.5), sd + 6))
        .clamp(-0.33, 0.33)
}
fn pick(v: &[f32; 4], z: f32) -> f32 {
    let mut i = 0;
    while i < 2 && z > SIZES[i + 1] {
        i += 1;
    }
    let f = ((z - SIZES[i]) / (SIZES[i + 1] - SIZES[i])).clamp(-0.6, 1.2);
    v[i] + (v[i + 1] - v[i]) * f
}

pub const LF: f32 = 2.4;
pub fn face(f: f32, h: f32, s: f32, pl: f32, g: f32) -> (f32, f32) {
    let bez = |t: f32, a: [f32; 2], b: [f32; 2], c: [f32; 2], d: [f32; 2]| {
        let u = 1.0 - t;
        let w = [u * u * u, 3.0 * u * u * t, 3.0 * u * t * t, t * t * t];
        (
            (w[0] * a[0] + w[1] * b[0] + w[2] * c[0] + w[3] * d[0]) * h,
            (w[0] * a[1] + w[1] * b[1] + w[2] * c[1] + w[3] * d[1]) * h,
        )
    };
    let mixp = |a: (f32, f32), b: (f32, f32), k: f32| (mix(a.0, b.0, k), mix(a.1, b.1, k));
    let toe = [LF, 0.0];
    let steep = bez(f, [0.0, 1.0], [0.42, 1.0], [0.30, 0.02], toe);
    let bore = bez(f, [0.0, 1.0], [0.55, 1.02], [0.70, 0.02], toe);
    let sp = smooth(0.0, 1.4, s);
    let spill = mixp(steep, bore, sp);
    if pl <= 0.0 || s <= 0.0 {
        return spill;
    }
    let si = plunge(h, g);
    let e = (s / si).min(1.0);
    let tau = e * si;
    let u0 = 0.72 * (g * h).sqrt();
    let arc = |q: f32| (u0 * q, h - 0.5 * g * q * q * 0.92);
    let tip = arc(tau);
    let p = if f < 0.30 {
        arc(tau * f / 0.30)
    } else if f < 0.55 {
        let u = 1.0 - (f - 0.30) / 0.25;
        let q = arc(tau * u);
        let th = h * (0.03 + 0.17 * (1.0 - u * u)) * smooth(1.0, 0.9, u).max(0.12);
        (q.0 - 0.35 * th * u, q.1 - th)
    } else {
        let t = (f - 0.55) / 0.45;
        bez(
            t,
            [0.0, 0.80],
            [mix(0.22, -0.52, e), mix(0.62, 0.72, e)],
            [mix(0.32, -0.06, e), -0.05 * e],
            toe,
        )
    };
    let _ = tip;
    let out = mixp(steep, p, smooth(0.0, 0.18, e));
    let shut = smooth(si, si + 0.55, s);
    mixp(spill, mixp(out, bore, shut), pl)
}

pub fn plunge(h: f32, g: f32) -> f32 {
    (2.0 * h / (0.92 * g)).sqrt()
}
/// Share of plunging by Iribarren number at breaking (Battjes 1974: spilling below .4, plunging to 2.0, then surging).
pub fn throws(xi: f32) -> f32 {
    smooth(0.24, 0.46, xi) * smooth(2.4, 1.7, xi)
}
impl Coast {
    pub fn new(site: Site, map: Map, at: [f32; 2], seed: u32, tide: f32) -> Coast {
        let l0 = map.g * map.swell.period * map.swell.period / std::f32::consts::TAU;
        let cs = [map.swell.dir.cos(), map.swell.dir.sin()];
        Coast { site, map, at, seed, tide, linger: 1.0, l0, cs, strength: 1.0 }
    }
    pub fn period(&self) -> f32 {
        self.map.swell.period
    }
    #[inline]
    pub fn bed(&self, x: f32, y: f32, fp: f32) -> Bed {
        let mut b = self.site.sand(x + self.at[0], y + self.at[1], fp);
        b.z -= self.tide;
        b
    }
    pub fn loc(&self, x: f32, y: f32) -> Loc {
        use at::*;
        let p = &self.map.p;
        let (gx, gy) = (x + self.at[0], y + self.at[1]);
        let m = p.half * 0.985 - 2.0 * p.texel();
        let (qx, qy) = (gx.clamp(p.cx - m, p.cx + m), gy.clamp(p.cy - m, p.cy + m));
        let v = p.soft(qx, qy);
        let w = std::f64::consts::TAU / self.period() as f64;
        let mut o = Loc { x: gx, y: gy, ..Default::default() };
        o.t = v[T] as f64 + ((gx - qx) as f64 * self.map.kx + (gy - qy) as f64 * self.map.ky) / w;
        o.h = [v[H], v[H + 1], v[H + 2], v[H + 3]];
        o.s = [v[S], v[S + 1], v[S + 2], v[S + 3]];
        let l = v[DX].hypot(v[DY]).max(1e-4);
        o.dx = v[DX] / l;
        o.dy = v[DY] / l;
        o.xi = v[XI];
        o.k = v[K].max(0.01);
        o.d = -v[BED];
        o.a = v[A];
        let e = smooth(0.985, 0.90, p.edge(qx, qy));
        o.rc = v[RC] * e;
        o.rs = v[RS] * e;
        o.wall = v[D];
        o.wx = v[WX];
        o.wy = v[WY];
        o.kr = v[KR];
        o.lag = v[LAG];
        o.tr = v[TR];
        o.q = v[Q] * e;
        o.ux = v[UX] * e;
        o.uy = v[UY] * e;
        o.slope = v[SLOPE].max(0.012);
        o.up = v[UP].min(
            if o.kr > 0.0 && o.wall < 3.0 * self.map.swell.hs { 0.12 } else { 0.45 } * self.map.swell.hs,
        );
        o.past = v[PAST];
        o.c = -self.cs[1] * gx + self.cs[0] * gy;
        let _ = l;
        o
    }
    fn beat(&self, t: f64, l: &Loc) -> f64 {
        (t - l.t) / self.period() as f64
    }
    fn last(&self, q: f64, c: f32) -> i32 {
        let mut n = q.floor() as i32 + 1;
        for _ in 0..3 {
            if (n as f64 + late(n, c, self.seed) as f64) <= q {
                break;
            }
            n -= 1;
        }
        n
    }
    pub fn wave(&self, l: &Loc, q: f64, n: i32) -> Wave {
        let z = size(n, l.c, self.seed);
        let age = ((q - n as f64 - late(n, l.c, self.seed) as f64) * self.period() as f64) as f32;
        let c = std::f32::consts::TAU / self.period() / l.k;
        Wave { n, behind: age * c, age, h: pick(&l.h, z).max(0.0), s: pick(&l.s, z) + l.rag, size: z }
    }
    /// Measured size: Stockdon and others 2006. Motion: thrown up the slope and pulled back by gravity (Shen and Meyer 1963).
    pub fn wash(&self, l: &Loc, n: i32, a: f32) -> (f32, f32, f32) {
        let g = self.map.g;
        let hs = self.map.swell.hs * l.a.clamp(0.05, 1.3);
        let (_, s) = runup(l.slope as f64, hs as f64, self.period() as f64, g as f64);
        let z = size(n, l.c, self.seed);
        let r = 0.5 * s as f32 * 1.1 / 1.4
            * z
            * (1.0
                + 0.22 * gn(V(l.y / 17.0, n as f32 * 1.37, l.x / 40.0), self.seed + 21)
                + 0.22 * gn(V(l.y / 4.6, n as f32 * 1.37, 0.4), self.seed + 22)
                + 0.08 * gn(V(l.y / 1.1, n as f32 * 1.37, 0.4), self.seed + 23));
        let len = 2.0 * (2.0 * r / g).max(0.0).sqrt() / l.slope;
        let len = len.clamp(1.0, 2.6 * self.period());
        let u = a / len;
        (
            if (0.0..=1.0).contains(&u) {
                let v = if u < 0.44 { u / 0.44 } else { 1.0 - (u - 0.44) / 0.56 };
                r * (1.0 - (1.0 - v) * (1.0 - v))
            } else {
                -9.0
            },
            r,
            len,
        )
    }
    pub fn setup(&self, l: &Loc) -> f32 {
        let hs = self.map.swell.hs * l.a.clamp(0.05, 1.3);
        runup(l.slope as f64, hs as f64, self.period() as f64, self.map.g as f64).0 as f32
    }
    #[cfg(test)]
    pub fn at(&self, x: f32, y: f32, t: f64) -> Surf {
        let l = self.loc(x, y);
        self.surf(&l, x, y, t, 0.05, true)
    }
}

#[path = "breaking.rs"]
mod breaking;

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn sizes_spread_as_measured() {
        let mut v: Vec<f32> = (0..20000).map(|n| size(n, 0.0, 7)).collect();
        v.sort_by(|a, b| b.total_cmp(a));
        let third = v[..6667].iter().sum::<f32>() / 6667.0;
        assert!((third - 1.0).abs() < 0.08, "highest third {third}");
    }
    #[test]
    fn lip_falls_like_a_stone() {
        let h = 2.0;
        let s = plunge(h, 9.81);
        let (x, z) = face(0.2999, h, s, 1.0, 9.81);
        assert!(z.abs() < 0.12 * h && x > 0.8 * h && x < 1.4 * h, "{x} {z}");
    }

    fn plane(sl: f32, hs: f32, per: f32) -> Coast {
        let bed = move |x: f32, _: f32| (-sl * x).max(-7.0);
        let m = Map::solve(&Input {
            n: 200,
            cx: 90.0,
            cy: 0.0,
            half: 110.0,
            swell: Swell { hs, period: per, dir: std::f32::consts::PI },
            bed: &bed,
            hard: &|_, _| 0.0,
            g: 9.81,
        });
        Coast::new(Site::new(0, 4), m, [0.0; 2], 4, 0.0)
    }
    /// source: Stockdon et al. (2006)
    #[test]
    fn wash_reaches_as_far_as_measured() {
        for (sl, hs, per) in [(0.05f32, 1.5f32, 10.0f32), (0.10, 1.0, 8.0)] {
            let c = plane(sl, hs, per);
            let l = c.loc(-1.0, 0.0);
            let mut v: Vec<f32> = (0..3000).map(|n| c.setup(&l) + c.wash(&l, n, 0.0).1).collect();
            v.sort_by(|a, b| b.total_cmp(a));
            let (up, s) = runup(l.slope as f64, (hs * l.a) as f64, per as f64, 9.81);
            let want = 1.1 * (up + 0.5 * s) as f32;
            let got = v[60];
            println!("slope {sl}: one in fifty {got:.2} m, formula {want:.2} m (slope read {:.3})", l.slope);
            assert!((got / want - 1.0).abs() < 0.2);
        }
    }
    #[test]
    fn waves_break_at_the_measured_depth() {
        let c = plane(0.03, 1.5, 10.0);
        let mut at = 0.0;
        for i in 0..1800 {
            let x = 190.0 - i as f32 * 0.1;
            let l = c.loc(x, 0.0);
            if l.s[2] > 0.0 {
                at = l.h[2] / l.d;
                println!("breaks at {x:.1} m, height {:.2}, depth {:.2}, ratio {at:.2}", l.h[2], l.d);
                break;
            }
        }
        assert!(at > 0.65 && at < 1.2, "{at}");
    }
    #[test]
    fn same_moment_same_bits() {
        let a = plane(0.05, 1.2, 9.0);
        std::env::set_var("THREADS", "1");
        let b = plane(0.05, 1.2, 9.0);
        std::env::remove_var("THREADS");
        assert_eq!(a.map.stamp(), b.map.stamp());
        let t = 86400.0 * 365.0 * 1e3 + 12.34;
        let f = |c: &Coast| {
            (0..400)
                .map(|i| {
                    let u = c.at(i as f32 * 0.4 - 20.0, 3.0, t);
                    (u.h.to_bits(), u.life.to_bits(), u.run.to_bits())
                })
                .collect::<Vec<_>>()
        };
        let first = f(&a);
        for k in 0..50 {
            a.at(5.0, 1.0, k as f64 * 0.04);
        }
        assert_eq!(first, f(&a));
        assert_eq!(first, f(&b));
    }
    #[test]
    fn no_place_jumps() {
        let c = plane(0.05, 1.2, 9.0);
        let mut worst = 0f32;
        for i in 0..60 {
            let x = 20.0 + i as f32 * 2.3;
            let mut was = c.at(x, 0.0, 500.0).h;
            for k in 1..1200 {
                let u = c.at(x, 0.0, 500.0 + k as f64 / 60.0);
                if u.fresh < 0.05 {
                    worst = worst.max((u.h - was).abs());
                }
                was = u.h;
            }
        }
        println!("largest step in a sixtieth of a second {worst:.3} m");
        assert!(worst < 0.15, "{worst}");
    }
}
