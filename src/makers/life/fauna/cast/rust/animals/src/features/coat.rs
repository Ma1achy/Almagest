use crate::{
    body::*,
    deer::*,
    gait::{dot3, hang, turn_y, turn_z, Pose},
    vector::*,
    out::*,
    skin::*,
};
#[derive(Clone, Copy, Debug)]
pub struct Pig {
    pub eu: f32,
    pub ph: f32,
}
/// source: d'Eon et al. 2011, ESTIMATE (610, 550, 465 nm)
pub fn tint(p: Pig) -> V {
    let f = |a: f32, b: f32| {
        let k = 0.022 + p.eu * a + p.ph * b;
        1.0 + k - (k * k + 2.0 * k).sqrt()
    };
    V(f(0.419, 0.187), f(0.697, 0.40), f(1.37, 1.05))
}
/// source: ESTIMATE, melanin absorption slopes -3.3, -4.75 (300-1100 nm)
pub fn reflect(p: Pig, nm: f32) -> f32 {
    let x = nm / 550.0;
    let k = 0.022 + p.eu * 0.697 * x.powf(-3.33) + p.ph * 0.40 * x.powf(-4.75);
    1.0 + k - (k * k + 2.0 * k).sqrt()
}
#[derive(Clone, Copy, Debug)]
pub struct Coat {
    pub back: Pig,
    pub flank: Pig,
    pub under: Pig,
    pub leg: Pig,
    pub neck: Pig,
    pub face: Pig,
    pub patch: Pig,
    pub length: f32,
    pub lift: f32,
    pub clump: f32,
    pub spots: f32,
    pub seed: f32,
    pub rump: f32,
    pub socks: f32,
    pub tip: f32,
    pub ears: f32,
    pub band: f32,
    pub plume: f32,
}
impl Coat {
    pub const SUMMER: Coat = Coat {
        back: Pig { eu: 1.55, ph: 5.2 },
        flank: Pig { eu: 0.62, ph: 4.0 },
        under: Pig { eu: 0.10, ph: 0.55 },
        leg: Pig { eu: 0.75, ph: 3.0 },
        neck: Pig { eu: 1.0, ph: 3.6 },
        face: Pig { eu: 1.25, ph: 2.5 },
        patch: Pig { eu: 0.015, ph: 0.06 },
        length: 0.029,
        lift: 0.17,
        clump: 0.62,
        spots: 0.0,
        seed: 1.0,
        rump: 1.0,
        socks: 0.0,
        tip: 0.0,
        ears: 0.0,
        band: 1.0,
        plume: 1.0,
    };
    pub const WINTER: Coat = Coat {
        back: Pig { eu: 2.9, ph: 1.8 },
        flank: Pig { eu: 2.0, ph: 1.5 },
        under: Pig { eu: 0.22, ph: 0.35 },
        leg: Pig { eu: 1.7, ph: 1.6 },
        neck: Pig { eu: 1.9, ph: 1.3 },
        face: Pig { eu: 2.0, ph: 1.4 },
        patch: Pig { eu: 0.0, ph: 0.02 },
        length: 0.048,
        lift: 0.27,
        clump: 0.7,
        spots: 0.0,
        seed: 1.0,
        rump: 1.0,
        socks: 0.0,
        tip: 0.0,
        ears: 0.0,
        band: 1.0,
        plume: 1.0,
    };
}
fn mp(a: Pig, b: Pig, t: f32) -> Pig {
    Pig { eu: a.eu + (b.eu - a.eu) * t, ph: a.ph + (b.ph - a.ph) * t }
}
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Stuff {
    Fur,
    Nose,
    Hoof,
    Rim,
}
#[derive(Clone, Copy)]
pub struct Spot {
    pub pig: Pig,
    pub len: f32,
    pub lift: f32,
    pub stuff: Stuff,
    pub flow: V,
}
include!("spot.rs");
pub fn flows(pl: &Plan, s: &Skin) -> Vec<V> {
    let ax = |a: V, b: V| (b - a).unit();
    let nose = pl.head_at(-1.0, 0.0, 0.10) - pl.head_at(0.0, 0.0, 0.0);
    let mut f = par(s.p.len(), |i| {
        let (p, n) = (s.p[i], s.n[i]);
        let x = p.1.signum();
        let v = match s.tag[i] {
            1 => {
                let mut b = 9.0;
                let mut o = V(0.0, 0.0, -1.0);
                for k in 0..4 {
                    let m = mix(pl.neck[k], pl.neck[k + 1], 0.5);
                    let d = (p - m).len();
                    if d < b {
                        b = d;
                        o = ax(pl.neck[k + 1], pl.neck[k]);
                    }
                }
                o + V(0.0, 0.0, -0.25)
            }
            2 => nose.unit() + V(0.0, 0.0, -0.10),
            3 => {
                if p.2 > 0.6 {
                    V(-0.55, 0.0, -0.85)
                } else {
                    V(-0.12, 0.0, -1.0)
                }
            }
            4 => {
                if p.2 > 0.55 {
                    V(-0.75, 0.0, -0.75)
                } else {
                    ax(pl.stifle, pl.hock) * smooth(0.36, 0.40, p.2) + V(-0.1, 0.0, -1.0)
                }
            }
            7 => ax(pl.tail[0], pl.tail[2]),
            5 => V(-0.3, 0.0, -1.0),
            _ => V(-1.0, 0.0, -0.10 - 0.75 * n.1.abs() * smooth(0.95, 0.70, p.2)),
        };
        v.unit() + V(0.0, x * 0.0, 0.0)
    });
    for _ in 0..24 {
        f = s.smooth(&f);
    }
    par(f.len(), |i| {
        let p = s.p[i];
        let n = s.n[i];
        let a = 0.34 * noise(p * 6.0) + 0.24 * noise(p * 15.0) + 0.14 * noise(p * 37.0);
        let t = (f[i] - n * f[i].dot(n)).unit();
        (t + n.cross(t) * a).unit()
    })
}
pub struct Dressed {
    pub spots: Vec<Spot>,
    pub mats: Mats,
}
#[derive(Clone, Copy)]
pub struct Mats {
    pub skin: u32,
    pub nose: u32,
    pub hoof: u32,
    pub rim: u32,
    pub eye: u32,
    pub hair: u32,
    pub ear: u32,
}
impl Mats {
    pub fn new(k: &mut Pack) -> Mats {
        let d = Mat { kind: 4.0, refl: V::all(1.0), tran: V::all(0.0), rough: 0.7, f0: 0.03, bump: 0.0, spot: 0.0 };
        Mats {
            skin: k.material(d),
            nose: k.material(Mat { refl: V(0.020, 0.018, 0.018), rough: 0.30, f0: 0.035, kind: 7.0, ..d }),
            hoof: k.material(Mat { refl: V(0.040, 0.034, 0.028), rough: 0.42, f0: 0.045, spot: 0.25, ..d }),
            rim: k.material(Mat { refl: V(0.022, 0.016, 0.013), rough: 0.35, f0: 0.035, ..d }),
            eye: k.material(Mat { kind: 6.0, refl: V(0.024, 0.011, 0.005), rough: 0.05, f0: 0.026, ..d }),
            hair: k.material(Mat { kind: 5.0, refl: V::all(0.86), tran: V::all(0.22), rough: 0.40, f0: 0.046, ..d }),
            ear: k.material(Mat { refl: V::all(1.0), tran: V(0.30, 0.10, 0.06), rough: 0.7, ..d }),
        }
    }
}
pub fn dress(pl: &Plan, c: &Coat, s: &Skin) -> Vec<Spot> {
    let f = flows(pl, s);
    par(s.p.len(), |i| {
        let mut o = spot(pl, c, s.p[i], s.n[i], s.tag[i]);
        o.flow = f[i];
        o
    })
}
struct Dice(u64);
impl Dice {
    fn u(&mut self) -> f32 {
        self.0 = self.0.wrapping_add(0x9E3779B97F4A7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58476D1CE4E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D049BB133111EB);
        ((z ^ (z >> 31)) >> 40) as f32 / 16777216.0
    }
}
include!("hairs.rs");
pub fn extras(pl: &Plan, c: &Coat, b: &Body, q: &Pose, mt: &Mats, g: &mut Geo, hair: &mut Vec<Hair>, wide: f32, cover: f32) {
    let hm = &b.bones[HEAD as usize];
    let dirh = |v: V| hm.dir(pl.head_at(v.0, v.1, v.2) - pl.head_at(0.0, 0.0, 0.0));
    let mut r = Dice(77 + (c.seed * 100.0) as u64);
    for side in 0..2 {
        let sg = if side == 0 { 1.0 } else { -1.0 };
        let f = |v: V| V(v.0, v.1 * sg, v.2);
        let (o, l, u) = crate::head::eye_axes(pl);
        let at = f(pl.eye);
        let R = pl.eye_r * pl.head;
        let at = at + f(o) * 0.0014;
        let ctr = hm.pt(pl.head_at(at.0, at.1, at.2));
        let (oo, ll, uu) = (dirh(f(o)).unit(), dirh(f(l)).unit(), dirh(f(u)).unit());
        let base = g.p.len() as u32;
        let (nu, nv) = (40, 20);
        for i in 0..=nv {
            let a = 1.9 * i as f32 / nv as f32;
            for j in 0..=nu {
                let t = 6.2831853 * j as f32 / nu as f32;
                let (x, y, z) = (a.sin() * t.cos(), a.sin() * t.sin(), a.cos());
                let bulge = 1.0 + 0.075 * smooth(0.80, 0.0, a);
                let n = oo * z + ll * x + uu * y;
                g.vert(ctr + n * (R * bulge), n, [x, y], V::all(1.0));
            }
        }
        for i in 0..nv as u32 {
            for j in 0..nu as u32 {
                let k = base + i * (nu as u32 + 1) + j;
                let w = nu as u32 + 1;
                g.tri(k, k + 1, k + w + 1, mt.eye);
                g.tri(k, k + w + 1, k + w, mt.eye);
            }
        }
        for i in 0..46 {
            let a = (i as f32 + r.u()) / 46.0 * 2.0 - 1.0;
            let root =
                f(pl.eye + l * (0.0180 * a) + u * (0.0112 * (1.0 - a * a) + 0.0012) + o * (pl.eye_r - 0.0005 - 0.006 * a * a));
            let d = dirh(f(o * 0.95 + u * (0.10 + 0.2 * r.u()) + l * (a * 0.5 - 0.1))).unit();
            let p0 = hm.pt(pl.head_at(root.0, root.1, root.2));
            let len = 0.013 * (0.7 + 0.5 * r.u());
            let dn = dirh(f(u)).unit();
            hair.push(Hair {
                p: [
                    p0,
                    p0 + d * (len * 0.33) - dn * (len * 0.03),
                    p0 + d * (len * 0.67) - dn * (len * 0.02),
                    p0 + d * len + dn * (len * 0.10),
                ],
                r: 0.00016,
                a: code(V::all(0.012)),
                b: code(V::all(0.02)),
            });
        }
        for _ in 0..14 {
            let (a, z) = (0.235 + 0.05 * r.u(), -0.022 + 0.026 * r.u());
            let root = pl.head_at(a, 0.026 * sg, z);
            let p0 = hm.pt(root);
            let d = dirh(V(0.25 - 0.8 * r.u(), sg * 1.0, -0.55 * r.u())).unit();
            let len = 0.03 + 0.03 * r.u();
            let dn = V(0.0, 0.0, -1.0);
            hair.push(Hair {
                p: [p0, p0 + d * (len * 0.33), p0 + d * (len * 0.66) + dn * (len * 0.04), p0 + d * len + dn * (len * 0.14)],
                r: 0.00011,
                a: code(V::all(0.02)),
                b: code(V::all(0.05)),
            });
        }
        if pl.b.horn > 0.0 {
            horn(pl, hm, side, mt, g, (c.seed * 100.0) as u64);
        }
        ear(pl, c, hm, side, q.ear[side], mt, g, hair, wide, cover, &mut r);
    }
}
include!("ear.rs");
include!("horn.rs");
