use crate::{geo::*, m::*};
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct C4(pub f32, pub f32, pub f32, pub f32);
pub const NM: [f32; 4] = [610.0, 550.0, 465.0, 350.0];
const WIDE: [f32; 4] = [34.0, 38.0, 24.0, 24.0];
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Band {
    Eye,
    Bee,
    Near,
}
impl C4 {
    pub fn v(self, b: Band) -> V {
        match b {
            Band::Eye => V(self.0, self.1, self.2),
            Band::Bee => V(self.1, self.2, self.3),
            Band::Near => {
                let m = self.0;
                V::all((0.12 + 1.1 * m).min(0.8))
            }
        }
    }
    pub const fn all(x: f32) -> C4 {
        C4(x, x, x, x)
    }
    pub fn by(self, k: f32) -> C4 {
        C4(self.0 * k, self.1 * k, self.2 * k, self.3 * k)
    }
}
pub fn bands(b: Band) -> [usize; 3] {
    match b {
        Band::Eye | Band::Near => [0, 1, 2],
        Band::Bee => [1, 2, 3],
    }
}
#[derive(Clone, Copy, Debug)]
pub enum Film {
    None,
    Thin { n: f32, nm: f32, gain: f32 },
    Twist { nm: f32, wide: f32, peak: f32 },
}
impl Film {
    pub fn back(&self, c: f32, b: Band) -> V {
        let k = bands(b);
        let c = c.abs();
        match *self {
            Film::None => O,
            Film::Thin { n, nm, gain } => {
                let ct = (1.0 - (1.0 - c * c) / (n * n)).sqrt();
                let r0 = ((n - 1.0) / (n + 1.0)).powi(2);
                let r = r0 + (1.0 - r0) * (1.0 - c).powi(5);
                let g = |i: usize| {
                    let l = NM[k[i]];
                    let w = WIDE[k[i]];
                    let ph = 12.566371 * n * nm * ct / l;
                    let blur = (-0.5 * (ph * w / l).powi(2)).exp();
                    let s = 0.5 - 0.5 * ph.cos() * blur;
                    gain * 4.0 * r * s / ((1.0 - r) * (1.0 - r) + 4.0 * r * s)
                };
                V(g(0), g(1), g(2))
            }
            Film::Twist { nm, wide, peak } => {
                let ct = (1.0 - (1.0 - c * c) / 2.43).sqrt();
                let l0 = nm * ct;
                let g = |i: usize| {
                    let l = NM[k[i]];
                    let s2 = wide * wide;
                    let w = WIDE[k[i]];
                    let q = s2 + w * w;
                    peak * (s2 / q).sqrt() * (-(l0 - l) * (l0 - l) / (2.0 * q)).exp()
                };
                V(g(0), g(1), g(2))
            }
        }
    }
}
#[derive(Clone, Copy, Debug)]
pub enum Pat {
    None,
    Shell { pit: f32, deep: f32, bow: f32, grain: f32, dust: f32, warm: f32 },
    Wing(u32),
    Clear { nm: [f32; 2], wave: f32, gain: f32 },
    Eye { facet: f32, dark: f32, ring: f32 },
    Petal { veins: f32 },
    Leaf { veins: f32 },
    Soil,
    Rock { grain: f32 },
    Snail,
    Stem,
    Skin { cell: f32, deep: f32 },
}
#[derive(Clone, Copy, Debug)]
pub struct Skin {
    pub kd: C4,
    pub kt: C4,
    pub r1: f32,
    pub f0: f32,
    pub film: Film,
    pub r2: f32,
    pub pass: C4,
    pub mfp: f32,
    pub glass: bool,
    pub pat: Pat,
    pub hair: [f32; 2],
    pub glow: C4,
}
pub const PLAIN: Skin = Skin {
    kd: C4::all(0.3),
    kt: C4::all(0.0),
    r1: 0.5,
    f0: 0.04,
    film: Film::None,
    r2: 0.2,
    pass: C4::all(0.0),
    mfp: 0.0,
    glass: false,
    pat: Pat::None,
    hair: [0.25, 0.3],
    glow: C4::all(0.0),
};
impl Skin {
    fn film_on(&self) -> bool {
        !matches!(self.film, Film::None)
    }
}
#[derive(Clone, Copy)]
pub struct Lit {
    pub n: V,
    pub kd: V,
    pub kt: V,
    pub r1: f32,
    pub f0: f32,
    pub film: Film,
    pub r2: f32,
    pub pass: V,
    pub mfp: f32,
    pub glass: bool,
}
pub struct At {
    pub p: V,
    pub n: V,
    pub ng: V,
    pub uv: [f32; 4],
    pub c: V,
    pub k: f32,
    pub du: V,
    pub dv: V,
    pub dir: V,
    pub px: f32,
}
pub fn cells(x: f32, y: f32, loose: f32) -> (f32, f32, V, f32, f32) {
    let (i, j) = (x.floor(), y.floor());
    let (mut a, mut b) = (9.0f32, 9.0f32);
    let mut id = O;
    let (mut ox, mut oy) = (0.0, 0.0);
    for q in -1..2 {
        for p in -1..2 {
            let (u, v) = (i + p as f32, j + q as f32);
            let (dx, dy) = (u + 0.5 + loose * (hash(u, v, 1.0) - 0.5) - x, v + 0.5 + loose * (hash(u, v, 2.0) - 0.5) - y);
            let d = dx * dx + dy * dy;
            if d < a {
                b = a;
                a = d;
                id = V(u, v, 0.0);
                ox = -dx;
                oy = -dy;
            } else if d < b {
                b = d;
            }
        }
    }
    (a.sqrt(), b.sqrt(), id, ox, oy)
}
pub fn hash(x: f32, y: f32, z: f32) -> f32 {
    let mut h = (x as i32 as u32).wrapping_mul(0x8da6b343)
        ^ (y as i32 as u32).wrapping_mul(0xd8163841)
        ^ ((z * 16.0) as i32 as u32).wrapping_mul(0xcb1ab31f);
    h = (h ^ (h >> 15)).wrapping_mul(0x2c1b3c6d);
    h = (h ^ (h >> 12)).wrapping_mul(0x297a2d39);
    ((h ^ (h >> 15)) & 0xffffff) as f32 / 16777216.0
}
fn tilt(n: V, du: V, dv: V, gx: f32, gy: f32) -> V {
    let q = n - du * gx - dv * gy;
    q.unit()
}
fn hex(x: f32, y: f32) -> (f32, f32) {
    let h = 0.8660254;
    let f = |ox: f32, oy: f32| {
        let a = ((x - ox) / 1.0).round() + ox;
        let b = ((y - oy) / (2.0 * h)).round() * 2.0 * h + oy;
        (x - a, y - b)
    };
    let (p, q) = (f(0.0, 0.0), f(0.5, h));
    if p.0 * p.0 + p.1 * p.1 < q.0 * q.0 + q.1 * q.1 {
        p
    } else {
        q
    }
}
include!("skin_colour.rs");
include!("reflection.rs");
include!("strand.rs");
