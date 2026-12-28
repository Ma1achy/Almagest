use crate::{body::*, loft::*, vector::*, out::*, skin::*};
#[derive(Clone, Debug)]
pub struct Fish {
    pub len: f32,
    pub high: f32,
    pub wide: f32,
    pub fork: f32,
    pub row: f32,
    pub mirror: f32,
    pub back: V,
    pub belly: V,
    pub seed: f32,
}
impl Fish {
    pub const HERRING: Fish = Fish {
        len: 0.24,
        high: 0.97,
        wide: 0.86,
        fork: 1.0,
        row: 0.0165,
        mirror: 0.80,
        back: V(0.020, 0.055, 0.075),
        belly: V(0.62, 0.64, 0.62),
        seed: 1.0,
    };
    /// Tail beats a second at speed v: a stride of 0.7 of the length for each beat (0.6 to 0.8 measured, Bainbridge 1958 and later, SEARCH).
    pub fn beat(&self, v: f32) -> f32 {
        (v / (0.70 * self.len)).max(0.6)
    }
}
pub struct FishShape {
    pub skin: Skin,
    uv: Vec<[f32; 2]>,
}
const TOP: [(f32, f32, f32, f32); 16] = [
    (0.000, 0.0085, 0.0130, 0.0070),
    (0.010, 0.0170, 0.0235, 0.0125),
    (0.03, 0.0285, 0.0390, 0.0205),
    (0.075, 0.0470, 0.0640, 0.0315),
    (0.14, 0.066, 0.084, 0.0405),
    (0.23, 0.083, 0.103, 0.048),
    (0.34, 0.090, 0.113, 0.051),
    (0.46, 0.085, 0.106, 0.048),
    (0.58, 0.069, 0.086, 0.039),
    (0.69, 0.050, 0.060, 0.027),
    (0.78, 0.034, 0.038, 0.017),
    (0.84, 0.0265, 0.028, 0.0115),
    (0.885, 0.0255, 0.0265, 0.0070),
    (0.905, 0.0250, 0.0258, 0.0042),
    (0.922, 0.0215, 0.0222, 0.0024),
    (0.936, 0.0130, 0.0135, 0.0012),
];
pub fn shape(f: &Fish, cell: f32) -> FishShape {
    let n: Vec<Node> = TOP
        .iter()
        .map(|q| Node {
            p: V(q.0, 0.0, 0.011 * (1.0 - q.0 / 0.11).max(0.0).powi(2)),
            up: V(0.0, 0.0, 1.0),
            b0: 0,
            b1: 0,
            w1: 0.0,
            k: 0.004,
            s: Sec { up: q.1 * f.high, dn: q.2 * f.high, w: q.3 * f.wide, eu: 1.95, ed: 1.85 },
        })
        .collect();
    let body = Body::plain(&[Loft::new(20, &n, 5)], vec![ID]);
    let skin = grow(&body, cell, 0);
    let uv = skin
        .p
        .iter()
        .map(|p| {
            let i = TOP.iter().position(|q| q.0 > p.0).unwrap_or(15).max(1);
            let (a, b) = (TOP[i - 1], TOP[i]);
            let t = sat((p.0 - a.0) / (b.0 - a.0));
            let h = if p.2 > 0.0 { a.1 + (b.1 - a.1) * t } else { a.2 + (b.2 - a.2) * t } * f.high;
            [p.0, p.2 / h.max(1e-4)]
        })
        .collect();
    FishShape { skin, uv }
}
#[derive(Clone, Copy)]
pub struct FishMats {
    pub scale: u32,
    pub fin: u32,
    pub eye: u32,
}
impl FishMats {
    pub fn new(k: &mut Pack, f: &Fish) -> FishMats {
        let d = Mat { kind: 11.0, refl: f.back, tran: f.belly, rough: 0.30, f0: f.mirror, bump: f.row, spot: 0.0 };
        FishMats {
            scale: k.material(d),
            fin: k.material(Mat {
                kind: 10.0,
                refl: V(0.045, 0.055, 0.055),
                tran: V(0.66, 0.70, 0.70),
                rough: 0.3,
                f0: 0.04,
                bump: 0.0,
                spot: 0.0,
            }),
            eye: k.material(Mat {
                kind: 12.0,
                refl: V(0.085, 0.09, 0.075),
                tran: V::all(0.0),
                rough: 0.05,
                f0: 0.02,
                bump: 0.0,
                spot: 0.0,
            }),
        }
    }
}
#[derive(Clone, Copy, Debug)]
pub struct Swim {
    pub phase: f32,
    pub power: f32,
    pub turn: f32,
    pub spread: f32,
    pub seed: f32,
}
/// Side swing of the middle line at x: 0.02 - 0.0825 x + 0.1625 x^2 of the length, one wave on the body (Videler and Hess 1984, SEARCH).
pub fn swing(s: &Swim, x: f32) -> f32 {
    let a = 0.02 - 0.0825 * x + 0.1625 * x * x;
    s.power * a * (6.2831853 * (x - s.phase)).sin() + s.turn * 0.5 * (x - 0.35).powi(2) * if x > 0.35 { 1.0 } else { 0.6 }
}
fn bend(s: &Swim, p: V) -> V {
    let x = p.0;
    let e = 0.004;
    let d = (swing(s, x + e) - swing(s, x - e)) / (2.0 * e);
    let l = (1.0 + d * d).sqrt();
    V(x - 0.35 - p.1 * d / l, swing(s, x) + p.1 / l, p.2)
}

pub fn swimming(f: &Fish, sh: &FishShape, s: &Swim, mt: &FishMats, fine: bool) -> Geo {
    let mut g = Geo::default();
    let p: Vec<V> = sh.skin.p.iter().map(|q| bend(s, *q)).collect();
    let n = normals(&p, &sh.skin.f);
    for i in 0..p.len() {
        g.vert(p[i], n[i], sh.uv[i], V::all(1.0));
    }
    for t in &sh.skin.f {
        g.tri(t[0], t[1], t[2], mt.scale);
    }
    let mut fan = |foot: &dyn Fn(f32) -> V, edge: &dyn Fn(f32) -> V, nu: usize, nv: usize| {
        let b = g.p.len() as u32;
        for i in 0..=nu {
            let u = i as f32 / nu as f32;
            let (a, c) = (foot(u), edge(u));
            for j in 0..=nv {
                let v = j as f32 / nv as f32;
                let mut q = mix(a, c, v);
                let soft = ((q - a).len() / 0.12).min(1.0);
                q.1 += v
                    * v
                    * soft
                    * (0.010 * (6.2831853 * (u * 0.8 + s.seed * 7.0) + 6.2831853 * s.phase).sin()
                        + 0.012 * (9.0 * u + 40.0 * s.seed).sin() * v);
                g.vert(bend(s, q), V(0.0, 1.0, 0.0), [u, v], V::all(1.0));
            }
        }
        let w = nv as u32 + 1;
        for i in 0..nu as u32 {
            for j in 0..nv as u32 {
                let k = b + i * w + j;
                g.tri(k, k + 1, k + w + 1, mt.fin);
                g.tri(k, k + w + 1, k + w, mt.fin);
            }
        }
    };
    let (nu, nv) = if fine { (16, 8) } else { (6, 3) };
    let hi = f.high;
    let sp = s.spread;
    let grip = 0.80 + 0.20 * sp;
    for z in [1.0f32, -1.0] {
        fan(
            &|u| V(0.930 - 0.040 * u.powf(1.6), 0.0, z * 0.0235 * hi * u.powf(0.8)),
            &|u| {
                let r = u.powf(1.15);
                let tip = smooth(0.86, 1.0, u);
                V(
                    0.968 + (0.128 * r.powf(1.35) - 0.030 * tip * tip) * f.fork + 0.0022 * (u * 47.0).sin(),
                    0.0,
                    z * (0.002 + (0.128 - 0.008 * z) * grip * r.powf(1.05) - 0.006 * tip),
                )
            },
            nu,
            nv,
        );
    }
    fan(
        &|u| V(0.43 + 0.13 * u, 0.0, (0.083 - 0.018 * u) * hi),
        &|u| {
            let lift = smooth(-0.10, 0.16, u) * (1.0 - u).powf(1.2);
            V(0.478 + 0.120 * u - 0.012 * (1.0 - u), 0.0, 0.070 * hi + (0.074 * lift + 0.010) * (0.30 + 0.70 * sp) - 0.012 * u)
        },
        nu,
        nv,
    );
    fan(
        &|u| V(0.70 + 0.12 * u, 0.0, (-0.055 + 0.026 * u) * hi),
        &|u| {
            V(0.722 + 0.115 * u, 0.0, -0.055 * hi + 0.024 * u - 0.034 * (1.0 - 0.6 * u) * smooth(-0.1, 0.2, u) * (0.5 + 0.5 * sp))
        },
        nu,
        nv,
    );
    for y in [1.0f32, -1.0] {
        fan(
            &|u| V(0.202 + 0.006 * u, y * 0.030 * f.wide, (-0.066 - 0.011 * u) * hi),
            &|u| {
                let l = 0.105 * (1.0 - 0.50 * u.powf(0.8)) * smooth(-0.35, 0.12, u);
                let o = 0.10 + 0.75 * sp * sp;
                V(
                    0.205 + l * (1.0 - 0.3 * o),
                    y * (0.031 * f.wide + l * 0.55 * o),
                    (-0.070 - 0.020 * u) * hi - l * (0.10 + 0.35 * o),
                )
            },
            nu,
            nv,
        );
        fan(
            &|u| V(0.488 + 0.034 * u, y * 0.013, -0.096 * hi),
            &|u| V(0.548 - 0.006 * u, y * 0.017, (-0.101 - 0.013 * (1.0 - u)) * hi),
            nu / 2,
            nv,
        );
    }
    for y in [1.0f32, -1.0] {
        let c = bend(s, V(0.069, y * 0.0308 * f.wide, 0.004 * hi));
        let o = V(-0.31, y, 0.08).unit();
        let (a, b) = basis(o);
        let r = 0.0212;
        let base = g.p.len() as u32;
        let (m, n) = if fine { (28u32, 10u32) } else { (10, 4) };
        for i in 0..=n {
            let t = 1.35 * i as f32 / n as f32;
            for j in 0..=m {
                let h = 6.2831853 * j as f32 / m as f32;
                let v = o * t.cos() + a * (t.sin() * h.cos()) + b * (t.sin() * h.sin());
                let q = c + (v - o * (v.dot(o) * 0.80)) * r;
                g.vert(q, (v + o * 1.6).unit(), [t.sin() * h.cos(), t.sin() * h.sin()], V::all(1.0));
            }
        }
        for i in 0..n {
            for j in 0..m {
                let k = base + i * (m + 1) + j;
                g.tri(k, k + 1, k + m + 2, mt.eye);
                g.tri(k, k + m + 2, k + m + 1, mt.eye);
            }
        }
    }
    let l = f.len;
    for p in &mut g.p {
        *p = V(-p.0 * l, -p.1 * l, p.2 * l);
    }
    for n in &mut g.n {
        *n = V(-n.0, -n.1, n.2);
    }
    g
}
