use crate::{draw::*, heaven::*, kinds::*, land::*, vector::*, paint::*, pat::*, place::*, stone::*};
pub struct Load<'a> {
    pub law: Law,
    pub where_: Box<dyn Fn(f32, f32, f32) -> f32 + Sync + 'a>,
    pub of: Vec<(&'static str, f32, Past)>,
    pub rest: Rest,
    pub top: f32,
    pub least: f32,
    pub seed: u32,
}
pub type Ground<'a> = Box<dyn Fn(f32, f32, f32) -> G + Sync + 'a>;
pub struct Place<'a> {
    pub cam: Cam,
    pub web: Web,
    pub base: Box<dyn Fn(f32, f32) -> f32 + Sync + 'a>,
    pub loads: Vec<Load<'a>>,
    pub ground: Box<dyn Fn(f32, f32, f32, &Grit, &Strewn) -> G + Sync + 'a>,
    pub weather: Weather,
    pub sky: Heaven,
    pub water: Option<Water>,
    pub set: Vec<Put>,
    pub reach: f32,
    pub fine: f32,
}
pub struct Put {
    pub s: Solid,
    pub n: usize,
    pub at: (f32, f32),
    pub d: f32,
    pub yaw: f32,
    pub sink: f32,
    pub lean: (f32, f32),
    pub z: Option<f32>,
}
pub struct Grit<'a, 'b> {
    pub loads: &'b [Load<'a>],
    pub weather: Weather,
    mean: Vec<Vec<(V, f32)>>,
}
#[derive(Clone, Copy, Default)]
pub struct Speck {
    pub h: f32,
    pub c: V,
    pub on: f32,
    pub gap: f32,
}
impl<'a, 'b> Grit<'a, 'b> {
    pub fn new(loads: &'b [Load<'a>], weather: Weather) -> Self {
        let mean = loads
            .iter()
            .map(|l| {
                let t: f32 = l.of.iter().map(|q| q.1).sum();
                let mut u = 0.0;
                l.of.iter()
                    .map(|q| {
                        u += q.1 / t;
                        (mean(kind(q.0), &weather, q.2.age), u)
                    })
                    .collect()
            })
            .collect();
        Grit { loads, weather, mean }
    }
    pub fn at(&self, k: usize, x: f32, y: f32, fp: f32) -> Speck {
        let L = &self.loads[k];
        let mut o = Speck::default();
        let ms = &self.mean[k];
        let avg = {
            let mut a = V::default();
            let mut p = 0.0;
            for (c, u) in ms {
                a += *c * (u - p);
                p = *u;
            }
            a
        };
        let mut left = 1.0;
        for l in 0..22u32 {
            let D = class(l);
            if D < L.least {
                break;
            }
            if D * 0.5 > L.top || D * 0.5 > SOLID * fp {
                continue;
            }
            let share = (L.law.share(D) * (L.where_)(x, y, D)).min(0.42);
            if share <= 0.0005 {
                continue;
            }
            let f = smooth(1.6, 3.4, D / fp);
            if f < 1.0 {
                let q = share * (1.0 - f) * left;
                o.c = if o.on + q > 0.0 { (o.c * o.on + avg * q) * (1.0 / (o.on + q)) } else { avg };
                o.on += q * (1.0 - o.on * 0.0);
                o.gap += 0.3 * q;
                left *= 1.0 - share * (1.0 - f);
                if f <= 0.0 {
                    continue;
                }
            }
            around(l, x, y, 0.62 * D, L.seed, |q| {
                if !there(q.h, share) || q.d > SOLID * fp || q.d > L.top {
                    return;
                }
                let a = 6.2831853 * bit(q.h, 22);
                let (c, s) = (a.cos(), a.sin());
                let (dx, dy) = (x - q.x, y - q.y);
                let wide = 0.62 + 0.36 * bit(q.h, 30);
                let (u, v) = ((dx * c + dy * s) / (0.48 * q.d), (dy * c - dx * s) / (0.48 * q.d * wide));
                let r2 = u * u + v * v;
                if r2 > 1.3 {
                    return;
                }
                let mut m = 0.0f32;
                for i in 0..5 {
                    let t = i as f32 * 1.2566 + 0.9 * bit(q.h, 31 + i);
                    m = m.max((u * t.cos() + v * t.sin()) / (0.72 + 0.26 * bit(q.h, 37 + i)));
                }
                let i = ms.iter().position(|c| bit(q.h, 5) <= c.1).unwrap_or(0);
                let round = L.of[i].2.round;
                let e = m * (1.0 - round) + r2.sqrt() * round;
                if e >= 1.0 {
                    if e < 1.3 {
                        o.gap = o.gap.max(0.6 * f * (1.3 - e) / 0.3);
                    }
                    return;
                }
                let tall = 0.5 * q.d * (KINDS[kind(L.of[i].0)].axes.1).min(0.8) * (0.7 + 0.6 * bit(q.h, 42));
                let bury = L.rest.bury.0 + (L.rest.bury.1 - L.rest.bury.0) * bit(q.h, 25).powf(1.4);
                let flat = (1.0 - e * e).sqrt() * round
                    + (1.0 - round)
                        * ((1.0 - e) * 3.0)
                            .min(1.0 + 0.35 * u * (bit(q.h, 43) - 0.5) + 0.35 * v * (bit(q.h, 44) - 0.5));
                let z = f * tall * (2.0 * (1.0 - bury) * 0.5 + 0.5 * flat - 0.1) * smooth(0.0, 0.25, flat);
                if z > o.h {
                    o.h = z;
                    let t = 2.0 * bit(q.h, 24) - 1.0;
                    let c = ms[i].0 * (1.0 + 0.34 * t) * V(1.0 + 0.05 * t, 1.0, 1.0 - 0.07 * t);
                    o.c = mix(o.c, c, f);
                    o.on = o.on + (1.0 - o.on) * f;
                }
            });
        }
        o.on = sat(o.on);
        o.gap = sat(o.gap);
        o
    }
}
const S0: f32 = 0.95;
pub fn bank(st: &Strewn, x: f32, y: f32, fp: f32, flow: (f32, f32), much: f32) -> (f32, f32) {
    let (mut h, mut c) = (0.0f32, 0.0f32);
    st.near(x, y, fp * 7.0, |s| {
        let (o, r) = s.out(x, y);
        let k = s.d * 0.5;
        if o > 1.6 * k {
            return;
        }
        let (dx, dy) = ((x - s.p.0) / r.max(1e-4), (y - s.p.1) / r.max(1e-4));
        let along = dx * flow.0 + dy * flow.1;
        let o = o.max(0.0);
        let tall = (s.half.2 * s.d).min(k);
        let rise = 0.34 * tall * (-o / (0.20 * k)).exp() * (0.55 - 0.45 * along).max(0.1)
            + 0.26 * tall * smooth(0.55, 0.98, along) * (-o / (0.75 * k)).exp()
            - 0.10
                * tall
                * (-((o - 0.30 * k) / (0.22 * k)).powi(2)).exp()
                * smooth(0.1, -0.8, along).max(0.25);
        h += rise * much;
        c = c.max((-o / (0.10 * k + fp)).exp());
    });
    (h, c)
}
