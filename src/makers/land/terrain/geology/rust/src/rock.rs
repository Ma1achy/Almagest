use crate::{globe::*, grid::*, math::*, terrain_noise::*, plates::*};

#[derive(Clone, Copy, PartialEq, Debug)]
#[repr(u8)]
pub enum Kind {
    Shale,
    Silt,
    Sand,
    Lime,
    Pebble,
    Basalt,
    Ash,
    Granite,
    Gneiss,
    Salt,
    Ice,
    DirtyIce,
    Breccia,
    Soil,
}
/// What a rock is, not how it looks. soft: against ordinary rock (over five orders of magnitude in nature, Stock and Montgomery 1999, PRIOR; squeezed here so that one map can hold them). hold: steepest slope it keeps.
/// joint: spacing over bed thickness (near 1, SEARCH: Bai and Pollard 2000 and later). grain m. fe: share of rusted iron. bed: usual bed thickness, m.
pub struct Mat {
    pub soft: f32,
    pub hold: f32,
    pub joint: f32,
    pub grain: f32,
    pub fe: f32,
    pub bed: f32,
}
pub const MATS: [Mat; 14] = [
    Mat { soft: 2.8, hold: 0.62, joint: 0.8, grain: 4e-6, fe: 0.05, bed: 0.18 },
    Mat { soft: 1.9, hold: 0.8, joint: 0.9, grain: 3e-5, fe: 0.35, bed: 0.35 },
    Mat { soft: 0.62, hold: 2.6, joint: 1.1, grain: 3e-4, fe: 0.22, bed: 1.6 },
    Mat { soft: 0.55, hold: 3.0, joint: 1.0, grain: 2e-5, fe: 0.04, bed: 0.9 },
    Mat { soft: 0.9, hold: 1.8, joint: 1.6, grain: 2e-2, fe: 0.25, bed: 2.4 },
    Mat { soft: 0.6, hold: 2.4, joint: 0.5, grain: 2e-4, fe: 0.08, bed: 5.0 },
    Mat { soft: 2.2, hold: 0.9, joint: 2.0, grain: 1e-4, fe: 0.18, bed: 0.8 },
    Mat { soft: 0.42, hold: 2.8, joint: 1.0, grain: 4e-3, fe: 0.03, bed: 7.0 },
    Mat { soft: 0.5, hold: 2.2, joint: 1.0, grain: 2e-3, fe: 0.06, bed: 1.2 },
    Mat { soft: 5.0, hold: 0.5, joint: 3.0, grain: 5e-3, fe: 0.05, bed: 3.0 },
    Mat { soft: 1.0, hold: 1.4, joint: 2.0, grain: 1e-3, fe: 0.0, bed: 12.0 },
    Mat { soft: 1.4, hold: 1.0, joint: 2.0, grain: 5e-4, fe: 0.0, bed: 6.0 },
    Mat { soft: 1.6, hold: 0.8, joint: 2.5, grain: 1e-3, fe: 0.05, bed: 9.0 },
    Mat { soft: 3.0, hold: 0.55, joint: 0.0, grain: 2e-4, fe: 0.15, bed: 0.5 },
];

#[derive(Clone, Copy, Debug)]
pub struct Bed {
    pub top: f32,
    pub thick: f32,
    pub kind: Kind,
    pub tone: f32,
    pub fe: f32,
    pub soft: f32,
}
pub struct Pile {
    pub beds: Vec<Bed>,
    look: Vec<u32>,
    sum: Vec<[f64; 3]>,
}
pub const LONG: f32 = 40000.0;
const RES: f32 = 0.25;
impl Pile {
    pub fn new(seed: u32, flows: bool, ice: bool) -> Pile {
        let mut q = Rng(seed.wrapping_mul(271) + if flows { 9000 } else { 0 });
        let mut beds = vec![];
        let mut z = 0f32;
        let mut sea = 0.0f32;
        let mut last = Kind::Soil;
        while z < LONG {
            // source: log-normal formation thickness (search)
            let full = exp(3.7 + 0.85 * q.n()).clamp(6.0, 520.0);
            sea = 0.72 * sea + 0.75 * q.n();
            let u = q.u();
            let mut kind = if ice {
                if u < 0.75 {
                    Kind::Ice
                } else {
                    Kind::DirtyIce
                }
            } else if flows {
                if u < 0.8 {
                    Kind::Basalt
                } else {
                    Kind::Ash
                }
            } else if sea > 0.75 {
                if u < 0.65 {
                    Kind::Shale
                } else {
                    Kind::Lime
                }
            } else if sea > -0.05 {
                if u < 0.55 {
                    Kind::Lime
                } else if u < 0.8 {
                    Kind::Shale
                } else {
                    Kind::Sand
                }
            } else if u < 0.5 {
                Kind::Sand
            } else if u < 0.84 {
                Kind::Silt
            } else if u < 0.93 {
                Kind::Pebble
            } else {
                Kind::Ash
            };
            if kind == last && !flows && !ice {
                kind = if kind == Kind::Shale { Kind::Sand } else { Kind::Shale }
            }
            last = kind;
            let red = if sea < -0.05 && !flows { 0.35 + 0.5 * q.u() } else { 0.0 };
            let ft = 0.8 * q.n();
            let m = &MATS[kind as usize];
            let massive = if matches!(kind, Kind::Sand | Kind::Lime) && q.u() < 0.35 { 7.0 } else { 1.0 };
            let parts = 0.12 + 0.3 * q.u();
            let end = z + full;
            while z < end {
                let soft = q.u() < parts && beds.last().map(|b: &Bed| b.kind == kind).unwrap_or(false);
                let (k, t) = if soft && !ice {
                    (if flows { Kind::Ash } else { Kind::Shale }, exp(-1.6 + 0.7 * q.n()))
                } else {
                    (kind, m.bed * massive * exp(0.75 * q.n()))
                };
                let t = t.clamp(0.06, 60.0).min((end - z).max(0.06));
                let mm = &MATS[k as usize];
                beds.push(Bed {
                    top: z,
                    thick: t,
                    kind: k,
                    tone: (0.55 * ft + 0.5 * q.n()).clamp(-1.6, 1.6),
                    fe: (mm.fe + red * (0.7 + 0.5 * q.u())).min(1.0),
                    soft: mm.soft * exp(0.22 * q.n()),
                });
                z += t
            }
        }
        let n = (LONG / RES) as usize;
        let mut look = vec![0u32; n + 2];
        let mut j = 0;
        for (i, l) in look.iter_mut().enumerate() {
            while j + 1 < beds.len() && beds[j + 1].top <= i as f32 * RES {
                j += 1
            }
            *l = j as u32
        }
        let mut sum = vec![[0f64; 3]; n + 2];
        for i in 0..=n {
            let b = &beds[look[i] as usize];
            for (k, v) in [b.soft.log2(), b.tone, b.fe].into_iter().enumerate() {
                sum[i + 1][k] = sum[i][k] + v as f64
            }
        }
        Pile { beds, look, sum }
    }
    #[inline]
    pub fn at(&self, u: f32) -> &Bed {
        let u = u.clamp(0.0, LONG - 1.0);
        let mut j = self.look[(u / RES) as usize] as usize;
        while j + 1 < self.beds.len() && self.beds[j + 1].top <= u {
            j += 1
        }
        &self.beds[j]
    }
    #[inline]
    pub fn mean(&self, u: f32, w: f32) -> [f32; 3] {
        let f = |x: f32, k: usize| {
            let y = (x / RES).clamp(0.0, LONG / RES - 1.0);
            let i = y as usize;
            self.sum[i][k] + (self.sum[i + 1][k] - self.sum[i][k]) * (y - i as f32) as f64
        };
        let w = w.max(2.0 * RES);
        let (a, b) = ((u - 0.5 * w).max(0.0), (u + 0.5 * w).max(w * 0.5));
        let d = ((b - a) / RES) as f64;
        [((f(b, 0) - f(a, 0)) / d) as f32, ((f(b, 1) - f(a, 1)) / d) as f32, ((f(b, 2) - f(a, 2)) / d) as f32]
    }
}
#[derive(Clone, Copy, Default, Debug)]
pub struct Lie {
    pub top: f32,
    pub cover: f32,
    pub start: f32,
    pub pluton: f32,
    pub grain: f32,
    pub salt: f32,
}
impl Struct {
    /// source: Fars fold spacing 14 +- 3 km (search)
    pub fn folds(&self, d: V, x: f32, st: f32, dx: f32) -> f32 {
        let s = self.rc.seed;
        let amp = 1250.0
            * smooth(1.2e5, -2.0e4, x)
            * smooth(-0.5, 5.0, st + 5.0 * smooth(1.2e5, 0.0, x))
            * smooth(9e3, 3e3, dx);
        if amp < 1.0 {
            return 0.0;
        }
        let k = 14.0e3 / self.rc.gr().max(0.2).sqrt();
        let phase = x / k + 0.75 * swell(d, 95.0, s + 500) + 0.12 * swell(d, 22.0, s + 501);
        let t = phase - phase.floor();
        let id = phase.floor() as i32;
        let own = 0.62
            + 0.38 * ((hash(id, 1, 2, s) & 255) as f32 / 255.0)
            + 0.42 * swell(d, 62.0, s + 510 + (id & 63) as u32);
        let y = if t < 0.64 { t / 0.64 } else { (1.0 - t) / 0.36 };
        let bend = y * y * (3.0 - 2.0 * y);
        amp * own.clamp(0.05, 1.35) * bend - 0.5 * amp
    }
    pub fn breaks(&self, d: V) -> f32 {
        let s = self.rc.seed;
        let v = 2.1 * swell(d, 150.0, s + 520) + 0.05 * swell(d, 9.0, s + 521);
        let f = v.floor();
        let step = |k: f32| ((hash(k as i32, 4, 4, s) & 255) as f32 / 255.0 - 0.5) * 420.0;
        mix(step(f - 1.0), step(f), smooth(0.0, 0.006, v - f))
    }
    pub fn lie(&self, d: V, dx: f32) -> Lie {
        let s = self.rc.seed;
        if self.lid.plates == 1 {
            return Lie {
                top: self.base(d, 3e4) + 2500.0,
                cover: 2.0e4,
                start: 6000.0 + 5000.0 * swell(d, 3000.0, s + 530),
                pluton: -1.0,
                grain: 0.0,
                salt: 0.0,
            };
        }
        let x = self.rd(&self.fold, d);
        let st = self.rd(&self.strain, d);
        let bared = self.rd(&self.bared, d);
        let cover = self.rd(&self.cover, d);
        let flat = self.rd(&self.float, d)
            + self.sea
            + 170.0 * swell(d, 2600.0, s + 340)
            + 120.0 * swell(d, 900.0, s + 341);
        let r = self.rd(&self.rift, d);
        let o = self.rd(&self.open, d);
        let g = if r.abs() < 3.5e5 && o > 0.2 { self.graben(d, r, o) } else { 0.0 };
        let p = |f: f64| {
            let p = d3(d);
            let k = self.rc.radius / f;
            [p[0] * k, p[1] * k, p[2] * k]
        };
        let gr =
            noise(p(3.4e4), s + 540) + 0.4 * noise(p(1.1e4), s + 541) + 0.35 * smooth(0.0, 12.0, st) - 0.5;
        let tilt = 60.0 * swell(d, 300.0, s + 531) + 90.0 * swell(d, 120.0, s + 532);
        Lie {
            top: flat + 260.0 + self.lift(d) + bared + self.folds(d, x, st, dx) + self.breaks(d) + g + tilt,
            cover,
            start: 14000.0 + 9000.0 * swell(d, 5200.0, s + 533),
            pluton: gr,
            grain: x * 0.85 + 2600.0 * swell(d, 70.0, s + 534) + 500.0 * swell(d, 14.0, s + 535),
            salt: 0.0,
        }
    }
}
#[derive(Clone, Copy, Debug)]
pub struct Rock {
    pub kind: Kind,
    pub u: f32,
    pub flows: bool,
    pub soft: f32,
    pub tone: f32,
    pub fe: f32,
    pub bed: f32,
    pub mass: f32,
}
pub struct Rocks {
    pub beds: Pile,
    pub flows: Pile,
    pub ice: bool,
}
impl Rocks {
    pub fn new(s: &Struct) -> Rocks {
        let ice = s.rc.ice > 0.5;
        Rocks {
            beds: Pile::new(s.rc.seed, s.lid.plates == 1, ice),
            flows: Pile::new(s.rc.seed + 1, true, ice),
            ice,
        }
    }

    #[inline]
    pub fn at(&self, l: &Lie, z: f32, w: f32, lava: f32) -> Rock {
        if lava.is_finite() {
            let u = 3000.0 + (lava - z);
            let m = self.flows.mean(u, w);
            let b = self.flows.at(u);
            return Rock {
                kind: b.kind,
                u,
                flows: true,
                soft: m[0],
                tone: m[1],
                fe: m[2],
                bed: b.thick,
                mass: 0.0,
            };
        }
        if l.salt > 0.5 {
            let v = 900.0 + (z * 0.9 + l.grain * 0.35).rem_euclid(3000.0);
            let m = self.beds.mean(v, w);
            return Rock {
                kind: Kind::Salt,
                u: v,
                flows: false,
                soft: 1.3,
                tone: 1.3 * m[1],
                fe: 0.10 + 0.5 * m[2],
                bed: 3.0,
                mass: 0.5,
            };
        }
        let dep = l.top - z;
        let u = l.start + dep;
        if dep < l.cover {
            let m = self.beds.mean(u, w);
            let b = self.beds.at(u);
            Rock { kind: b.kind, u, flows: false, soft: m[0], tone: m[1], fe: m[2], bed: b.thick, mass: 0.0 }
        } else {
            let g = smooth(0.0, 0.05, l.pluton);
            let v = (l.grain * 0.93 + dep * 0.37).rem_euclid(LONG - 2000.0);
            let m = self.beds.mean(v, w.max(2.0) * 1.5);
            let k = if l.pluton > 0.02 { Kind::Granite } else { Kind::Gneiss };
            let mt = &MATS[k as usize];
            let b = self.beds.at(v);
            Rock {
                kind: k,
                u: v,
                flows: false,
                soft: mt.soft.log2() + 0.35 * (m[0] - 0.3) * (1.0 - g),
                tone: 0.8 * m[1] * (1.0 - g) - 0.2 * g,
                fe: mt.fe + 0.1 * m[2] * (1.0 - g),
                bed: mix(b.thick, 6.0, g),
                mass: 0.35 + 0.65 * g,
            }
        }
    }
}
