use crate::land::*;
use crate::light::*;
use crate::vector::*;
use crate::scene::*;
use std::f32::consts::PI;
#[derive(Clone, Copy)]
pub struct Cam {
    pub eye: V,
    pub f: V,
    pub r: V,
    pub u: V,
    pub tan: f32,
    pub w: usize,
    pub h: usize,
    pub lens: f32,
    pub sharp: f32,
}
impl Cam {
    pub fn new(eye: V, at: V, fov: f32, w: usize, h: usize) -> Cam {
        let f = (at - eye).unit();
        let r = f.cross(V(0.0, 0.0, 1.0)).unit();
        Cam { eye, f, r, u: r.cross(f), tan: (fov.to_radians() * 0.5).tan(), w, h, lens: 0.0, sharp: 10.0 }
    }
    pub fn pix(&self) -> f32 {
        2.0 * self.tan / self.w as f32
    }
}

#[derive(Clone, Debug)]
pub struct Noise {
    pub p: V,
    pub t: f32,
    pub e: [f32; 3],
    pub steady: bool,
}
pub struct World<'a> {
    pub s: &'a Scene,
    pub land: &'a Land,
}
impl<'a> World<'a> {
    pub fn made_of(&self, it: &Item, p: V, n: V, q: V, px: f32) -> Surf {
        match it.mat {
            Mat::Land => self.land.surf(p, n, px),
            Mat::Melt => {
                let mut s = Surf::default();
                s.t = 1390.0;
                s.stuff = 5;
                s
            }
            Mat::Stone(b) => {
                let b = &self.s.blocks[b];
                let k = b.skin_at(q);
                let r = b.plan.r;
                let (col, rough) = STONES[b.plan.stone.min(4)];
                let f = q * (1.0 / r) + V::all((b.plan.seed % 97) as f32);
                let a = fbm(f * 2.1, 4);
                let c2 = fbm(f * 11.0, 4);
                let mut s = Surf { rough: rough + 0.12 * c2, ..Default::default() };
                let mut c = col * (0.92 + 0.55 * a + 0.45 * c2 + 0.35 * (it.luck - 0.5));
                c = c * (1.0 + 0.22 * (k.layer - 0.4));
                let bands = smooth(0.0, 0.5, noise(f * 0.8))
                    * 0.16
                    * (k.seam * 9.0 / b.plan.layer.max(0.004) * 0.12 + 1.2 * a).sin();
                c = c * (1.0 + bands);
                let gr = q * it.size * 260.0;
                if px * 260.0 < 1.2 {
                    let w = noise(gr);
                    if w > 0.55 {
                        c = mix(c, V(0.32, 0.31, 0.27), 0.5);
                        s.rough *= 0.6;
                    } else if w < -0.62 {
                        c = mix(c, V(0.05, 0.055, 0.03), 0.6);
                    }
                }
                c = mix(c, c * 0.55, smooth(0.010 * r, 0.0, k.seam));
                c = mix(c, col * 1.35 * (0.9 + 0.3 * c2), k.fresh * 0.55);
                c = mix(c, VEIN * (0.7 + 0.35 * c2), k.vein * 0.85);
                s.rough -= 0.15 * k.vein;
                let up = smooth(0.45, 0.95, n.2);
                let foot = smooth(0.28 * r * it.size, 0.0, p.2 - self.land.broad(p.0, p.1) - 0.05);
                let dust = sat(up * it.dust * (0.5 + 0.9 * smooth(-0.3, 0.3, a))
                    + 0.55 * foot * it.dust
                    + 0.5 * it.dust * smooth(0.012 * r, 0.0, k.seam) * up);
                c = mix(c, DUST * (0.9 + 0.3 * c2), dust * 0.85);
                s.rough = (s.rough + (0.95 - s.rough) * dust).clamp(0.12, 1.0);
                s.col = V(c.0.clamp(0.012, 0.7), c.1.clamp(0.012, 0.7), c.2.clamp(0.012, 0.7));
                s.stuff = if dust > 0.6 {
                    2
                } else if b.plan.stone == 2 {
                    1
                } else {
                    0
                };
                for (fr, am) in [(45.0, 0.13), (130.0, 0.12), (420.0, 0.09)] {
                    if px * fr < 0.7 {
                        s.bump += it.m.dir(grad(q * it.size, fr)) * (am * (1.0 - 0.6 * dust) / it.size);
                    }
                }
                s.t = self.land.heat(p.0, p.1).min(520.0) * 0.4 + 483.0 * 0.6 + it.warm + 0.4 * a;
                s
            }
            Mat::Muscle => {
                let b = noise(q * 60.0);
                Surf {
                    col: V(0.052, 0.040, 0.034) * (1.0 + 0.4 * b),
                    rough: 0.33,
                    f0: 0.030,
                    t: 484.0 + it.warm * 1.6,
                    bump: V::default(),
                    stuff: 4,
                    soft: 0.5,
                }
            }
            Mat::Crystal(k) => {
                let c = [V(0.62, 0.59, 0.53), V(0.60, 0.44, 0.22), V(0.30, 0.31, 0.32)][k as usize % 3];
                let f = fbm(p * 7.0, 3);
                let foot = smooth(0.5, 0.0, q.2);
                Surf {
                    col: mix(c * (0.75 + 0.6 * f), DUST, 0.45 * foot * it.dust),
                    rough: 0.04 + 0.12 * sat(0.5 + f),
                    f0: 0.055,
                    t: 500.0 + it.warm,
                    bump: grad(p, 90.0) * 0.03,
                    stuff: 3,
                    soft: 0.62,
                }
            }
            Mat::Reef(k) => {
                let f = fbm(p * 3.1 + V(k as f32, 0.0, 0.0), 5);
                let c =
                    [V(0.30, 0.245, 0.19), V(0.19, 0.125, 0.095), V(0.36, 0.335, 0.29), V(0.12, 0.115, 0.10)]
                        [k as usize % 4];
                let tip = smooth(0.55, 1.0, q.2);
                let c = c * (0.8 + 0.7 * f) * (0.75 + 0.6 * tip);
                Surf {
                    col: mix(c, DUST, 0.7 * it.dust * smooth(0.5, 0.95, n.2)),
                    rough: 0.55 + 0.3 * f,
                    f0: 0.045,
                    t: 485.0 + it.warm,
                    bump: grad(p, 38.0) * 0.12 + grad(p, 140.0) * 0.10,
                    stuff: 0,
                    soft: 0.25,
                }
            }
        }
    }
}
pub fn around_all(r: &mut Rng) -> V {
    let z = 1.0 - 2.0 * r.u();
    let q = (1.0 - z * z).max(0.0).sqrt();
    let p = 2.0 * PI * r.u();
    V(q * p.cos(), q * p.sin(), z)
}
