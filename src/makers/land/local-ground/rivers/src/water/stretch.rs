use crate::{planet_water::{Optics, Record}, foam::Lace};
use crate::{
    course::*, draw::*, flow::*, heaven::*, land::*, vector::*, paint::*, pat::*, place::*, ripple::*, scenes::*,
    stone::*,
};
#[derive(Clone)]
pub struct Stuff {
    pub bank: f32,
    pub bar: f32,
    pub riffle: f32,
    pub steps: (f32, f32),
    pub mid: f32,
    pub big: (f32, f32),
    pub rocks: Vec<(&'static str, f32, f32)>,
    pub sand: V,
    pub dark: V,
    pub green: f32,
    pub turf: V,
    pub hills: f32,
    pub weed: f32,
    pub moss: f32,
    pub lichen: f32,
}
pub struct Stretch {
    pub c: Course,
    pub st: Stuff,
    pub seed: u32,
    pub g: f32,
    pub land: Box<dyn Fn(f32, f32) -> f32 + Sync>,
    pub plain: f32,
    pub lakes: Vec<Course>,
    pub r: f32,
    pub free: Option<Free>,
    pub stage: f32,
}
pub struct Free {
    pub level: Box<dyn Fn(f32, f32) -> f32 + Sync>,
    pub ground: Box<dyn Fn(f32, f32) -> f32 + Sync>,
    pub still: bool,
}
impl Stretch {
    pub fn fall(&self, a: &At) -> f32 {
        let (k, l) = self.st.steps;
        if k <= 0.0 {
            return a.v.z;
        }
        let l = l * a.v.w;
        let t = a.s / l
            + 0.35 * g2(a.s / l * 0.7, 3.0, self.seed + 5)
            + 0.10 * g2(a.n / a.v.w * 2.2, a.s / l * 0.5, self.seed + 6);
        let f = t - t.floor();
        let drop = a.v.slope * l;
        let steep = 0.14;
        let shape = if f < 1.0 - steep {
            0.0
        } else {
            let q = (f - 1.0 + steep) / steep;
            q * q * (3.0 - 2.0 * q)
        };
        a.v.z + k * drop * (f - shape)
    }
    pub fn level(&self, x: f32, y: f32) -> f32 {
        if let Some(f) = &self.free {
            return (f.level)(x, y) + self.stage;
        }
        self.stage
            + match self.c.near(x, y, self.r) {
                Some(a) => {
                    let z = self.fall(&a);
                    z - (a.v.k * a.n * a.v.u * a.v.u / self.g).clamp(-0.05, 0.05)
                        * smooth(1.2, 0.5, a.n.abs() / a.v.w)
                }
                None => -1e9,
            }
    }
    fn wob(&self, x: f32, y: f32, w: f32) -> f32 {
        w * (0.10 * g2(x / (1.1 * w), y / (1.1 * w), self.seed + 11)
            + 0.05 * g2(x / (0.35 * w), y / (0.35 * w), self.seed + 12)
            + 0.02 * g2(x / (0.12 * w), y / (0.12 * w), self.seed + 13))
    }
    pub fn base(&self, x: f32, y: f32) -> f32 {
        if let Some(f) = &self.free {
            return (f.ground)(x, y) + 0.02 * g2(x / 0.9, y / 0.9, self.seed + 51);
        }
        let Some(a) = self.c.near(x, y, self.r) else { return (self.land)(x, y) };
        let v = &a.v;
        let st = &self.st;
        let w = v.w;
        let n = a.n + self.wob(x, y, w);
        let zw = self.fall(&a);
        let turn = (v.k * w * 3.0).clamp(-1.0, 1.0);
        let half = 0.5 * w;
        let u = n / half;
        let out = -turn * u.signum();
        let bend = out.max(-1.0) * st.bar;
        let z = if u.abs() < 1.0 {
            let c = (-turn * 0.45 * st.bar).clamp(-0.6, 0.6);
            let q = if u > c { (u - c) / (1.0 - c) } else { (c - u) / (1.0 + c) };
            let p = 2.2 + 2.0 * (bend.max(0.0));
            let sec = 1.0 - q.powf(p);
            let pool = 1.0
                + st.riffle * (g2(a.s / (3.1 * w), 0.5, self.seed + 21) * 1.6 + 0.8 * turn.abs())
                + 0.25 * g2(x / (0.5 * w), y / (0.5 * w), self.seed + 22);
            let scour = if st.steps.0 > 0.0 {
                let k = (self.fall(&At { s: a.s - 0.35 * w, ..a }) - zw).max(0.0);
                1.0 + 1.2 * k / v.d.max(0.05)
            } else {
                1.0
            };
            zw - 1.45 * v.d * sec * pool.max(0.18) * scour.min(2.5)
        } else {
            let e = n.abs() - half;
            let hb = st.bank * (1.0 + 0.35 * g2(x / (2.4 * w), y / (2.4 * w), self.seed + 31));
            let cut = 1.0 - (-e / (0.45 * hb + 0.02 * w)).exp();
            let gentle = {
                let t = e / (0.9 * w + 3.0 * hb);
                0.72 * (1.0 - (-1.6 * t).exp()) + 0.28 * smooth(0.9, 1.5, t)
            };
            let k = smooth(-0.55, 0.35, bend + 0.35 * (1.0 - st.bar));
            let b = hb * (gentle + (cut - gentle) * k);
            let far = smooth(0.25, self.plain, e / w);
            let bumps = st.hills
                * (0.6 * g2(x / 23.0, y / 23.0, self.seed + 41) + 0.3 * g2(x / 7.0, y / 7.0, self.seed + 42));
            let l = (self.land)(x, y);
            zw + b + bumps * smooth(0.0, 1.5 * w, e) + ((l - zw - b).max(-0.6 * b)) * far
        };
        let z = z + 0.05 * w.min(6.0) * 0.12 * g2(x / 0.9, y / 0.9, self.seed + 51);
        let mut z = z;
        for l in &self.lakes {
            if let Some(b) = l.near(x, y, 3.0 * w) {
                let q = b.n.abs() / (0.5 * b.v.w);
                let dish = b.v.z - 0.9 * v.d * (1.0 - q * q);
                if q < 1.0 {
                    z = z.min(dish);
                } else {
                    z = z.min(dish.max(b.v.z) + (q - 1.0) * 0.7 * st.bank);
                }
            }
        }
        z
    }

    pub fn turf(&self, x: f32, y: f32) -> f32 {
        if self.free.is_some() {
            let up = (self.base(x, y) - self.level(x, y)) / self.st.bank;
            let e = 0.35;
            let sl = (self.base(x + e, y) - self.base(x - e, y))
                .hypot(self.base(x, y + e) - self.base(x, y - e))
                / (2.0 * e);
            return smooth(1.15, 0.7, sl)
                * self.st.green
                * smooth(
                    0.45,
                    1.0,
                    up + 0.4 * g2(x / 1.9, y / 1.9, self.seed + 81)
                        + 0.5 * g2(x / 7.0, y / 7.0, self.seed + 84),
                );
        }
        let Some(a) = self.c.near(x, y, 30.0 * self.c.p[0].w) else { return self.st.green };
        let e = (2.0 * a.n / a.v.w).abs() - 1.0;
        let up = self.base(x, y) - self.fall(&a);
        self.st.green
            * smooth(
                0.25,
                0.7,
                up / self.st.bank
                    + 0.35 * g2(x / 1.9, y / 1.9, self.seed + 81)
                    + 0.2 * g2(x / 0.4, y / 0.4, self.seed + 82),
            )
            * smooth(
                0.02,
                0.05 + 0.20 * smooth(0.3, -0.3, -(a.v.k * a.v.w * 3.0).clamp(-1.0, 1.0) * a.n.signum()),
                e + 0.12 * g2(x / (0.3 * a.v.w), y / (0.3 * a.v.w), self.seed + 83),
            )
    }
    pub fn drift(&self, x: f32, y: f32) -> (f32, f32) {
        if self.free.as_ref().map_or(false, |f| f.still) {
            return (0.0, 0.0);
        }
        match self.c.near(x, y, self.r) {
            Some(a) => {
                let q = (2.0 * a.n / a.v.w).abs();
                let s = 1.25 * a.v.u * (1.0 - q * q).max(0.05).powf(0.45);
                (a.tx * s, a.ty * s)
            }
            None => (0.0, 0.0),
        }
    }
}

pub struct Skin {
    pub t: Tiles,
    pub lace: Lace,
    pub flow: Flow,
    pub rough: f32,
    pub wind: f32,
    pub foam: f32,
    pub depth: f32,
    pub opt: Optics,
    pub fr: f32,
    pub g: f32,
    pub seed: u32,
    pub paws: f32,
    pub way: f32,
    pub care: u8,
    pub churn: Option<Box<dyn Fn(f32, f32) -> (f32, f32) + Sync>>,
}
#[derive(Clone, Copy, Default)]
pub struct Skn {
    pub z: f32,
    pub foam: f32,
    pub bub: f32,
    pub var: f32,
    pub lump: f32,
    pub sx: f32,
    pub sy: f32,
}
impl Skin {
    pub fn at(&self, s: &Stretch, x: f32, y: f32, fp: f32, level: f32) -> Skn {
        tally(2, 1);
        let (a, inn) = self.flow.at(x, y);
        let far = s.drift(x, y);
        let here = {
            let (a, k) = (a, inn);
            (a[1] * k + far.0 * (1.0 - k), a[2] * k + far.1 * (1.0 - k))
        };
        let vel = |x: f32, y: f32| {
            tally(2, 1);
            let _ = here;
            let (a, k) = self.flow.at(x, y);
            let f = s.drift(x, y);
            (a[1] * k + f.0 * (1.0 - k), a[2] * k + f.1 * (1.0 - k))
        };
        let d = if inn > 0.0 { a[0] * inn + self.depth * (1.0 - inn) } else { self.depth };
        let v = (a[1] * inn + far.0 * (1.0 - inn), a[2] * inn + far.1 * (1.0 - inn));
        let sp = v.0.hypot(v.1);
        let mut o = Skn { z: level + a[3] * inn, ..Skn::default() };
        if d < 1e-3 && inn > 0.5 {
            return o;
        }
        let ch = self.churn.as_ref().map_or((0.0, 0.0), |f| f(x, y));
        let foam0 = (a[4] * inn * self.foam + ch.0).min(1.0);
        o.bub = (a[5] * inn * self.foam + ch.1).min(1.0);
        let slack = a[6] * inn;
        let mut calm = 1.0f32;
        if self.care < 2 && self.depth > 0.7 && sp > 0.25 {
            let sc = 1.1 * self.depth;
            let (mut wsum, mut c, mut h) = (1e-9, 0.0, 0.0);
            self.t.patches(
                x,
                y,
                1.9 * sc,
                (2.2 * sc / sp.max(0.3)).clamp(1.0, 9.0),
                self.seed + 700,
                &vel,
                |w, u, q, _, _, id| {
                    let r0 = sc * (0.45 + 0.55 * bit(id, 5));
                    let r = (u - sc * (bit(id, 6) - 0.5)).hypot(q - sc * (bit(id, 7) - 0.5)) / r0;
                    wsum += w;
                    if bit(id, 8) < 0.7 {
                        let rim = (-((r - 1.0) / 0.22).powi(2)).exp();
                        c += w * (rim * 1.1 - 0.75 * smooth(1.0, 0.6, r));
                        h += w * (smooth(1.0, 0.0, r) * 0.6 - 0.5 * rim);
                    }
                },
            );
            calm = (1.0 + c / wsum * smooth(0.3, 0.9, sp)).max(0.12);
            o.z += h / wsum * 0.05 * sp * sp / self.g;
        }
        let turb = smooth(0.10, 0.42, sp) * (sp / 1.0).powf(0.85) * self.rough * (1.0 - 0.55 * slack) * calm
            + 1.6 * o.bub;
        let gust = if self.wind > 0.0 {
            let (c, q) = (self.way.cos(), self.way.sin());
            let (p, r) = (x * c + y * q, y * c - x * q);
            let g = 0.5
                + self.paws
                    * (0.9 * g2(p / 60.0, r / 22.0, self.seed + 801)
                        + 0.5 * g2(p / 17.0, r / 8.0, self.seed + 802)
                        + 0.35 * g2(p / 190.0, r / 6.0, self.seed + 803));
            self.wind * sat(g).powf(1.5)
        } else {
            0.0
        };
        const TURB: [f32; BANDS] = [0.050, 0.070, 0.045, 0.016];
        const WIND: [f32; BANDS] = [0.004, 0.016, 0.034, 0.040];
        let mut sx = 0.0;
        let mut sy = 0.0;
        for b in 0..BANDS {
            let shallow = smooth(0.0, 0.10 * self.t.side[b], d);
            let amp = ((TURB[b] * turb).powi(2) + (WIND[b] * gust).powi(2)).sqrt() * shallow;
            let amp = 0.24 * (amp / 0.24).tanh();
            if amp < 1e-4 {
                continue;
            }
            if self.care > 0 && amp < 0.006 || self.care > 1 && b == 3 {
                o.var += amp * amp;
                continue;
            }
            let short = self.t.side[b] / 11.0;
            let f = smooth(1.6, 3.6, short / fp);
            if f > 0.0 {
                let r = self.t.at(b, x, y, &vel);
                let s2 = self.t.side[b] / 6.2831853 / 9.0;
                let crest = r.h / s2;
                o.z += f * amp * (r.h + 0.18 * s2 * (crest * crest - 1.0).clamp(-1.0, 3.0) * amp / 0.24);
                sx += f * amp * r.sx;
                sy += f * amp * r.sy;
            }
            o.var += (1.0 - f * f) * amp * amp;
        }
        o.sx = sx;
        o.sy = sy;
        if foam0 > 0.004 {
            let (mut c, mut l, mut wsum) = (0.0, 0.0, 1e-9);
            self.t.patches(
                x,
                y,
                2.4,
                (2.6 / sp.max(0.25)).clamp(0.8, 8.0),
                self.seed + 900,
                &vel,
                |w, u, q, a, _, id| {
                    let (cs, sn) = (a.cos(), a.sin());
                    let r = self.lace.cover(
                        u * cs + q * sn + 91.0 * bit(id, 2),
                        q * cs - u * sn + 87.0 * bit(id, 3),
                        foam0,
                        fp,
                    );
                    tally(1, 2);
                    let w = w * w;
                    c += w * r.0;
                    l += w * r.1;
                    wsum += w;
                },
            );
            o.foam = c / wsum;
            o.lump = l / wsum;
            let thick = smooth(0.35, 0.95, foam0);
            o.z += o.foam * thick * (0.012 + 0.016 * o.lump) * smooth(0.06, 0.01, fp);
        }
        o
    }
}

pub struct Face {
    pub mid: f32,
    pub half: f32,
    pub n: usize,
    pub top: f32,
    pub at: Box<dyn Fn(f32, f32, f32) -> G + Sync>,
}
pub struct Shot {
    pub cam: Cam,
    pub sky: Heaven,
    pub water: Record,
    pub time: f32,
    pub rough: f32,
    pub wind: f32,
    pub paws: f32,
    pub foam: f32,
    pub life: f32,
    pub about: (f32, f32),
    pub cell: f32,
    pub n: usize,
    pub weather: Weather,
    pub far: f32,
    pub fine: f32,
    pub liquid: (f32, f32),
    pub paint: Option<Box<dyn Fn(f32, f32, f32, &mut G) + Sync>>,
    pub small: Option<Box<dyn Fn(f32, f32, f32) -> f32 + Sync>>,
    pub over: Option<Box<dyn Fn(f32, f32, f32, f32, &mut G) + Sync>>,
    pub spray: Vec<Spray>,
    pub set: Vec<Put>,
    pub ice: Option<Record>,
    pub care: u8,
    pub stain: V,
    pub cliff: Option<Face>,
    pub veil: f32,
    pub churn: Option<Box<dyn Fn(f32, f32) -> (f32, f32) + Sync>>,
    pub warp: f32,
}
pub const THIN: f32 = 0.16;
pub fn view(eye: V, look: V, fov: f32, scale: f32) -> Cam {
    Cam { eye, look, fov, lens: 0.0, focus: 1.0, w: (1920.0 * scale) as usize, h: (1080.0 * scale) as usize }
}
pub struct Soil {
    pub c: V,
    pub dark: V,
    pub crumb: f32,
    pub cover: f32,
    pub rough: f32,
    pub seed: u32,
}
fn lay(g: &Grit, st: &Strewn, x: f32, y: f32, fp: f32, z: f32, s: &Soil, flow: (f32, f32), on: f32) -> G {
    let (b, d) = bank(st, x, y, fp, flow, 0.7 * on);
    let (h, t, gap) = crate::soil::crumbs(x, y, s.crumb, s.cover, fp, s.seed);
    let r = s.rough * rough2(x, y, 0.4, 0.8, fp, s.seed + 9);
    let p = 0.5
        + 0.5
            * (0.7 * g2(x / 1.7, y / 1.7, s.seed + 20)
                + 0.5 * g2(x / 0.45, y / 0.45, s.seed + 21)
                + 0.35 * g2(x / 9.0, y / 9.0, s.seed + 22));
    let mut c =
        mix(s.c, s.dark, smooth(0.25, 0.85, p)) * (1.0 + 0.30 * t) * (1.0 - 0.30 * gap) * (1.0 - 0.18 * d);
    let mut top = h + r;
    let mut a: f32 = 1.0;
    for k in 0..g.loads.len() {
        let q = g.at(k, x, y, fp);
        if q.on > 0.0 || q.gap > 0.0 {
            c = mix(c * (1.0 - 0.45 * q.gap), q.c, q.on);
            top = top.max(q.h - 0.2 * h);
            a = a.min(1.0 - 0.1 * q.on);
        }
    }
    G { z: z + b + top, c, a, q: 0.0, ..G::default() }
}

static NOW: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
pub fn now() -> f32 {
    f32::from_bits(NOW.load(std::sync::atomic::Ordering::Relaxed))
}
pub fn set_now(t: f32) {
    NOW.store(t.to_bits(), std::sync::atomic::Ordering::Relaxed);
}
pub struct Wet {
    pub cam: Cam,
    pub near: At,
    pub over: Option<Box<dyn Fn(f32, f32, f32, f32, &mut G) + Sync>>,
    pub sun: V,
    pub about: (f32, f32),
    pub cell: f32,
    pub n: usize,
    pub liquid: (f32, f32),
    pub life: f32,
    pub time: f32,
    pub water: Record,
    pub rough: f32,
    pub wind: f32,
    pub foam: f32,
    pub paws: f32,
    pub care: u8,
    pub ice: Option<Record>,
    pub spray: Vec<Spray>,
    pub stain: V,
    pub cliff: Option<Face>,
    pub veil: f32,
    pub far: f32,
    pub churn: Option<Box<dyn Fn(f32, f32) -> (f32, f32) + Sync>>,
}
pub fn plan(s: &'static Stretch, q: Shot) -> (Place<'static>, Wet) {
    let cam = q.cam;
    let st: &'static Stuff = &s.st;
    let seed = s.seed;
    let foot = s.base(cam.eye.0, cam.eye.1).max(s.level(cam.eye.0, cam.eye.1));
    let high = (cam.eye.2 - foot).max(0.12);
    let near =
        s.c.near(q.about.0, q.about.1, s.r)
            .expect("each river site centres its map within reach of its course");
    let v = near.v;
    let past = |r: f32| Past { round: r, wind: 0.0, age: 0.35 };
    let of: Vec<(&'static str, f32, Past)> = st.rocks.iter().map(|r| (r.0, r.1, past(r.2))).collect();
    let rest = Rest { bury: (0.12, 0.62), heap: true, lean: 0.13, flow: (near.tx * 0.40, near.ty * 0.40) };
    let w = v.w;
    let mid = st.mid;
    let place = move |x: f32, y: f32| -> (f32, f32) {
        if s.free.is_some() {
            let up = (s.base(x, y) - s.level(x, y)) / s.st.bank;
            let patch = 0.8 + 0.8 * g2(x / 2.6, y / 2.6, seed + 61) + 0.5 * g2(x / 0.8, y / 0.8, seed + 62);
            return (
                smooth(1.3, 0.4, up + 0.4 * g2(x / 3.0, y / 3.0, seed + 65)) * patch.max(0.0),
                2f32.powf(0.5 - 0.8 * up.clamp(-1.0, 1.5) + 0.8 * g2(x / 9.0, y / 9.0, seed + 63)),
            );
        }
        match s.c.near(x, y, 4.0 * w) {
            None => (0.0, 1.0),
            Some(a) => {
                let u = 2.0 * a.n / a.v.w;
                let out = -(a.v.k * a.v.w * 3.0).clamp(-1.0, 1.0) * u.signum();
                let e = (u.abs() - 1.0).max(0.0);
                let o = smooth(-0.25, 0.45, out);
                let keep = smooth(1.5 + 0.5 * st.bar, 0.55, e * (1.0 + 0.4 * (1.0 - st.bar))) * (1.0 - o)
                    + smooth(0.16, 0.02, e) * o;
                let patch = 0.75
                    + 0.7 * g2(x / (0.45 * w), y / (0.45 * w), seed + 61)
                    + 0.35 * g2(x / (0.13 * w), y / (0.13 * w), seed + 62);
                (
                    keep * patch.max(0.0)
                        * smooth(1.35, 0.5, e + 0.5 * g2(x / (0.8 * w), y / (0.8 * w), seed + 65)),
                    2f32.powf(0.9 * (1.0 - e.min(1.4)) - 0.5 + 0.9 * g2(x / w, y / w, seed + 63)),
                )
            }
        }
    };
    let mut a = Load {
        law: Law::Sorted { mid: 1.0, wide: 1e6, cover: 0.42 },
        where_: Box::new(move |x, y, d| {
            let (k, m) = place(x, y);
            let t = (d * 0.72 / (mid * m)).log2() / 1.75;
            let t2 = if t < 0.0 { t * 0.62 } else { t };
            k * (-t2 * t2).exp()
        }),
        of: of.clone(),
        rest,
        top: (mid * 7.0).min(1.2),
        least: (mid * 0.02).max(0.003),
        seed: seed + 71,
    };
    a.top = a.top.max(0.02);
    let mut loads = vec![];
    if st.big.1 > 0.0 {
        let (b, c) = st.big;
        loads.push(Load {
            law: Law::Broken { big: b, cover: c, f: 1.6 },
            where_: Box::new(move |x, y, _| {
                let (k, _) = place(x, y);
                k.min(1.0) * (0.35 + 1.1 * sat(0.5 + 1.2 * g2(x / (0.6 * w), y / (0.6 * w), seed + 64)))
            }),
            of: of.iter().map(|r| (r.0, r.1, past(r.2.round * 0.75))).collect(),
            rest: Rest { bury: (0.18, 0.5), heap: false, lean: 0.2, flow: (0.0, 0.0) },
            top: b,
            least: b * 0.22,
            seed: seed + 72,
        });
    }
    loads.push(a);
    let soil = Soil {
        c: st.sand,
        dark: st.dark,
        crumb: (mid * 0.25).clamp(0.003, 0.02),
        cover: 0.6,
        rough: 0.012,
        seed: seed + 73,
    };
    let paint = q.paint;
    let small = q.small;
    let over = q.over;
    let f = (cam.look - cam.eye).unit();
    let web = move |h: f32, far: f32| {
        let half = cam.fov.to_radians() * 0.5;
        let v = (half.tan() * cam.h as f32 / cam.w as f32).atan();
        let down = (-f.2).asin() + v;
        let wide = half / (f.2.abs().asin() + 0.6 * v * (f.2 < 0.0) as i32 as f32).cos().max(0.3);
        Web::Rings {
            foot: (cam.eye.0, cam.eye.1),
            high: h,
            az: f.1.atan2(f.0),
            half: wide.min(3.0),
            px: cam.px(),
            near: if down > 1.5 { 0.0001 } else { h / down.tan().max(0.02) },
            far,
        }
    };
    let ground = Box::new(move |x: f32, y: f32, fp: f32, g: &Grit, sw: &Strewn| {
        let z = s.base(x, y);
        let (k, _) = place(x, y);
        let mut o = lay(g, sw, x, y, fp, z, &soil, (-near.tx, -near.ty), 1.0);
        let lv = s.level(x, y);
        let up = z - lv;
        let gr = s.turf(x, y) * smooth(0.6, 0.15, k);
        if gr > 0.0 {
            let n = 0.5 + 0.5 * g2(x / 3.7, y / 3.7, seed + 83);
            let m = g2(x / 21.0, y / 21.0, seed + 84);
            let c = mix(st.turf, V(st.turf.0 * 1.35, st.turf.1 * 1.12, st.turf.2 * 0.9), sat(n + 0.5 * m))
                * (1.0 + 0.35 * rough2(x, y, 0.5, 0.35, fp, seed + 85));
            o.c = mix(o.c, c, 0.92 * gr);
            o.z += gr * 0.03 * rough2(x, y, 0.25, 0.5, fp, seed + 86).max(-0.5);
        }
        if st.weed > 0.0 && up < 0.0 {
            let t = st.weed
                * smooth(
                    -0.1,
                    0.5,
                    g2(x / 0.7, y / 0.7, seed + 87) + 0.5 * g2(x / 0.12, y / 0.12, seed + 88),
                )
                * smooth(0.0, -0.08, up);
            o.c = mix(o.c, V(0.055, 0.060, 0.022), 0.75 * t);
        }
        if let Some(p) = &paint {
            p(x, y, fp, &mut o);
        }
        let main = if s.free.is_some() { None } else { s.c.near(x, y, s.r.min(w + fp)) }.map_or(0.0, |a| {
            if fp > a.v.w * THIN {
                ((0.5 * a.v.w).min(a.n.abs() + 0.5 * fp) - (-0.5 * a.v.w).max(a.n.abs() - 0.5 * fp)).max(0.0)
                    / fp
            } else {
                0.0
            }
        });
        let sh = main.max(small.as_ref().map_or(0.0, |f| f(x, y, fp))).min(1.0);
        if sh > 0.003 {
            o.way = 5;
            o.deep = sh;
            o.a = 0.012;
            if main > 0.0 {
                o.z = o.z.max(lv);
            }
        }
        o
    });
    let weather = Weather { tide: -1e4, moss: st.moss, lichen: st.lichen, ..q.weather };
    let wet = Wet {
        cam,
        near,
        over,
        sun: q.sky.sun,
        about: q.about,
        cell: q.cell,
        n: q.n,
        liquid: q.liquid,
        life: q.life,
        time: q.time,
        water: q.water,
        rough: q.rough,
        wind: q.wind,
        foam: q.foam,
        paws: q.paws,
        care: q.care,
        ice: q.ice,
        spray: q.spray,
        stain: q.stain,
        cliff: q.cliff,
        veil: q.veil,
        far: q.far,
        churn: q.churn,
    };
    (
        Place {
            web: web(high, q.far),
            cam,
            base: Box::new(move |x, y| s.base(x, y)),
            loads,
            ground,
            weather,
            sky: q.sky,
            water: None,
            set: q.set,
            reach: 1.0,
            fine: q.fine,
        },
        wet,
    )
}
pub fn skin_of(s: &Stretch, q: &mut Wet, flow: Flow, seed: u32) -> Skin {
    let (near, v) = (q.near, q.near.v);
    Skin {
        t: Tiles::new(q.time, v.u, v.d, q.liquid.0, q.liquid.1, seed + 3),
        lace: Lace::new(7),
        flow,
        rough: q.rough,
        wind: q.wind,
        foam: q.foam,
        depth: v.d,
        opt: q.water.optics(5778.0),
        fr: v.u / (s.g * v.d).sqrt(),
        g: q.liquid.0,
        seed: seed + 5,
        paws: q.paws,
        way: near.ty.atan2(near.tx) + 0.5,
        churn: q.churn.take(),
        care: q.care,
    }
}
