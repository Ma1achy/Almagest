//! source: ESTIMATE, flora host sizes (mm)
use crate::{geo::*, look::*, math::*, trace::Scene};
pub struct Skins {
    pub petal: u32,
    pub leaf: u32,
    pub blade: u32,
    pub stem: u32,
    pub pollen: u32,
    pub soil: u32,
    pub hair: u32,
    pub dew: u32,
    pub dry: u32,
    pub bark: u32,
    pub stone: u32,
}
pub fn skins(s: &mut Scene) -> Skins {
    let p = PLAIN;
    Skins {
        petal: s.skin(Skin { kd: C4::all(0.62), kt: C4::all(0.42), r1: 0.5, f0: 0.03, pat: Pat::Petal { veins: 15.0 }, ..p }),
        leaf: s.skin(Skin {
            kd: C4(0.058, 0.098, 0.030, 0.02),
            kt: C4(0.060, 0.135, 0.016, 0.004),
            r1: 0.38,
            f0: 0.04,
            pat: Pat::Leaf { veins: 8.0 },
            ..p
        }),
        blade: s.skin(Skin {
            kd: C4(0.072, 0.115, 0.034, 0.02),
            kt: C4(0.075, 0.15, 0.018, 0.004),
            r1: 0.36,
            f0: 0.04,
            pat: Pat::Leaf { veins: -4.0 },
            ..p
        }),
        stem: s.skin(Skin { kd: C4(0.10, 0.135, 0.050, 0.03), r1: 0.42, f0: 0.04, pat: Pat::Stem, ..p }),
        pollen: s.skin(Skin { kd: C4(0.78, 0.48, 0.06, 0.05), r1: 0.6, f0: 0.03, pat: Pat::Skin { cell: 0.05, deep: 0.9 }, ..p }),
        soil: s.skin(Skin { kd: C4(0.10, 0.072, 0.048, 0.03), f0: 0.0, r1: 0.9, pat: Pat::Soil, ..p }),
        hair: s.skin(Skin { hair: [0.28, 0.3], ..p }),
        dew: s.skin(Skin { glass: true, ..p }),
        dry: s.skin(Skin {
            kd: C4(0.30, 0.225, 0.12, 0.06),
            kt: C4(0.22, 0.15, 0.06, 0.01),
            r1: 0.5,
            f0: 0.035,
            pat: Pat::Leaf { veins: 7.0 },
            ..p
        }),
        bark: s.skin(Skin { kd: C4(0.14, 0.105, 0.075, 0.04), f0: 0.02, r1: 0.8, pat: Pat::Soil, ..p }),
        stone: s.skin(Skin { kd: C4(0.30, 0.28, 0.25, 0.18), f0: 0.03, r1: 0.7, pat: Pat::Rock { grain: 0.75 }, ..p }),
    }
}
#[derive(Clone)]
pub struct Sheet<'a> {
    pub l: f32,
    pub w: &'a [f32],
    pub wide: f32,
    pub curl: f32,
    pub curl2: f32,
    pub cup: f32,
    pub ruff: f32,
    pub notch: f32,
    pub cell: f32,
    pub seed: f32,
    pub c: &'a dyn Fn(f32, f32) -> V,
}
impl Sheet<'_> {
    pub fn put(&self, g: &mut Geo, m: &M, skin: u32) {
        let nu = ((self.l / self.cell) as usize).clamp(6, 160);
        let nv = ((2.0 * self.wide / self.cell) as usize).clamp(4, 120);
        let mut line = vec![(O, 0.0f32)];
        let (mut p, st) = (O, self.l / nu as f32);
        for i in 0..nu {
            let u = (i as f32 + 0.5) / nu as f32;
            let a = self.curl * u + self.curl2 * u * u * u;
            p += V(a.cos(), 0.0, a.sin()) * st;
            line.push((p, a));
        }
        let line = &line;
        g.sheet(nu, nv, false, skin, &|u, v| {
            let y = 2.0 * v - 1.0;
            let k = self.notch * (-(y / 0.22) * (y / 0.22)).exp() * smooth(0.75, 1.0, u)
                + 0.5 * self.notch * noise(V(y * 3.0, self.seed, 4.0)) * smooth(0.8, 1.0, u);
            let uu = (u * (1.0 - k)).max(0.0);
            let x = uu * nu as f32;
            let i = (x as usize).min(nu - 1);
            let f = x - i as f32;
            let (a, b) = (line[i], line[i + 1]);
            let q = mix(a.0, b.0, f);
            let an = lerp(a.1, b.1, f);
            let n = V(-an.sin(), 0.0, an.cos());
            let w = self.wide * list(self.w, u);
            let e = self.ruff
                * (noise(V(u * 4.0, y * 1.6, self.seed)) + 0.6 * noise(V(u * 9.0, y * 3.7, self.seed + 9.0)) * y.abs())
                * smooth(0.0, 0.5, u);
            let p = q + Y * (y * w * (1.0 - 0.12 * self.cup.abs() * y * y)) + n * (self.cup * w * y * y + e);
            Vert { p: m.pt(p), n: O, uv: [u, v, uu * self.l, y * w], c: (self.c)(u, y), k: 1.0 }
        });
    }
}
fn white(_: f32, _: f32) -> V {
    V::all(1.0)
}
pub fn stem(g: &mut Geo, k: &Skins, p: &[V], r: f32, c: V) {
    g.tube(&curve(p, 10), &|_| r, 20, c, k.stem);
}
pub fn down(g: &mut Geo, k: &Skins, p: &[V], rad: f32, n: usize, l: f32, r: &mut Rng) {
    let c = curve(p, 10);
    for _ in 0..n {
        let i = (r.u() * (c.len() - 1) as f32) as usize;
        let t = r.u();
        let q = c[i] * (1.0 - t) + c[i + 1] * t;
        let ax = (c[i + 1] - c[i]).unit();
        let (a, b) = basis(ax);
        let an = 6.2831853 * r.u();
        let d = a * an.cos() + b * an.sin();
        let l = l * r.r(0.5, 1.2);
        let e = (d + V(r.g(), r.g(), r.g()) * 0.3).unit();
        g.strand(
            &[q + d * rad * 0.95, q + d * rad + e * (0.5 * l), q + d * rad + e * l + ax * (0.2 * l)],
            &|t| 0.012 * (1.0 - 0.8 * t),
            &|_| V(0.75, 0.78, 0.68),
            k.hair,
        );
    }
}
fn floret(g: &mut Geo, k: &Skins, m: &M, l: f32, lobe: f32, spread: f32, c0: V, c1: V, r: &mut Rng, fine: f32) {
    let bend = r.r(-0.18, 0.34);
    let line: Vec<V> = (0..=8)
        .map(|i| {
            let t = i as f32 / 8.0;
            m.pt(V(l * t, 0.0, bend * l * t * t))
        })
        .collect();
    let end = line[8];
    let ax = (line[8] - line[7]).unit();
    let n = if fine > 0.05 { 6 } else { 12 };
    let b = g.v.len();
    g.tube(&line, &|t| lerp(0.13, 0.24, t * t), n, V::all(1.0), k.petal);
    for v in &mut g.v[b..] {
        v.c = mix(c0, c1, v.uv[0]) * 1.5;
    }
    let f = M::look(end - ax * 0.15, ax, m.dir(Z));
    let a0 = r.u() * 6.28;
    for i in 0..5 {
        let a = a0 + i as f32 * 1.2566 + 0.12 * r.g();
        let tw = f.by(&M::turn(X, a)).by(&M::at(V(0.0, 0.0, 0.24))).by(&M::turn(Y, -spread * 0.5));
        let j = 0.95 + 0.12 * r.g();
        let c1 = c1 * j;
        Sheet {
            l: lobe * r.r(0.85, 1.12),
            w: &[0.75, 1.0, 0.9, 0.7, 0.42, 0.05],
            wide: 0.21,
            curl: spread * r.r(0.2, 1.3),
            curl2: 0.55 * r.g(),
            cup: 0.55,
            ruff: 0.05,
            notch: 0.0,
            cell: 0.16 + fine,
            seed: r.u() * 50.0,
            c: &|_, _| c1,
        }
        .put(g, &tw, k.petal);
    }
    let r2 = r.r(0.55, 1.05);
    let side = V(r.g(), r.g(), r.g()) * 1.3;
    let s: Vec<V> = (0..=6)
        .map(|i| {
            let t = i as f32 / 6.0;
            end - ax * 1.0 + ax * ((lobe * 1.25 + 1.0) * t) + m.dir(Z) * (0.4 * t * t)
        })
        .collect();
    g.tube(&s, &|t| 0.055 * (1.0 - 0.6 * t), 6, c0 * 1.0, k.petal);
    g.tube(
        &s[2..5].iter().map(|p| *p).collect::<Vec<_>>(),
        &|_| 0.095,
        7,
        mix(c0 * 0.5, V(0.36, 0.20, 0.36), 0.5) * (0.8 + 0.5 * r.u()),
        k.petal,
    );
    for _ in 0..if fine > 0.05 { 0 } else { 26 } {
        let q = s[4] + V(r.g(), r.g(), r.g()).unit() * r.r(0.10, 0.17);
        g.ball(q, V::all(0.024), 4, V(1.15, 1.6, 9.0), k.pollen);
    }
}
include!("garden/knapweed.rs");
include!("garden/rose.rs");
include!("garden/grass.rs");
include!("garden/meadow.rs");
pub fn dandelion(g: &mut Geo, k: &Skins, seed: u64) {
    let mut r = Rng::new(seed, 29);
    let n = 172;
    for i in 0..n {
        let q = ((i as f32 + 0.5) / n as f32).sqrt();
        let a = i as f32 * 2.3999632 + 0.12 * r.g();
        let el = lerp(1.35, 0.10, q.powf(1.25)) + 0.10 * r.g();
        let d = V(a.cos() * el.cos(), a.sin() * el.cos(), el.sin());
        let o = V(a.cos(), a.sin(), 0.0) * (6.0 * q) + Z * (2.2 * (1.0 - q * q));
        let m = M::look(o, d, Z).by(&M::turn(X, 0.25 * r.g()));
        let l = lerp(8.5, 16.5, q.powf(0.8)) * r.r(0.88, 1.08);
        let sd = r.u() * 50.0;
        let j = V(1.0 + 0.05 * r.g(), 1.0 + 0.07 * r.g(), 1.0);
        let wide = r.r(0.85, 1.15);
        let deep = 1.0 - q;
        Sheet {
            l,
            w: &[0.35, 0.5, 0.8, 0.98, 1.0, 1.0, 0.98],
            wide,
            curl: -0.15 + 0.15 * r.g(),
            curl2: 0.25 - 0.55 * q + 0.35 * r.g(),
            cup: 0.30 + 0.4 * deep,
            ruff: 0.12,
            notch: 0.0,
            cell: 0.20,
            seed: sd,
            c: &|u, y| {
                let line = 1.0 - 0.10 * smooth(0.75, 1.0, ((y * 2.5 + 0.5).fract() - 0.5).abs() * 2.0);
                V(1.32, lerp(0.84, 0.98, u) - 0.12 * deep, 0.035) * j * line
            },
        }
        .put(g, &m, k.petal);
        let b = g.v.len();
        let nv = ((2.0 * wide / 0.20) as usize).clamp(4, 120) + 1;
        for x in 0..nv {
            let y = x as f32 / (nv - 1) as f32;
            let t = (y * 5.0).fract();
            let v = &mut g.v[b - nv + x];
            v.p = v.p - m.dir(X) * (0.45 * (2.0 * t - 1.0).abs().powf(1.5));
        }
        if i < 120 {
            let s0 = m.pt(V(l * 0.30, 0.0, 0.25));
            let up = (d * 0.75 + Z * 0.55).unit();
            let h = r.r(2.6, 4.0);
            let e = s0 + up * h;
            g.tube(&[s0, s0 + up * (0.5 * h), e], &|_| 0.085, 6, V(1.25, 0.85, 0.10), k.petal);
            let (x, y) = basis(up);
            let an = r.u() * 6.28;
            for sg in [-1.0f32, 1.0] {
                let dd = (x * an.cos() + y * an.sin()) * sg;
                let p: Vec<V> = (0..9)
                    .map(|i| {
                        let t = i as f32 / 8.0 * 4.2;
                        e + dd * (0.42 * t.sin()) + up * (0.42 * (1.0 - t.cos()) * 0.9 + 0.0)
                    })
                    .collect();
                g.tube(&p, &|_| 0.05, 5, V(1.3, 0.85, 0.08), k.petal);
            }
            for _ in 0..9 {
                let t = r.u();
                g.ball(
                    s0 + up * (h * (0.45 + 0.5 * t)) + V(r.g(), r.g(), r.g()).unit() * 0.10,
                    V::all(0.022),
                    4,
                    V(1.2, 0.95, 0.5),
                    k.pollen,
                );
            }
        }
    }
    for i in 0..26 {
        let a = i as f32 * 0.4833 + 0.05 * r.g();
        let m = M::turn(Z, a).by(&M::at(V(5.4, 0.0, -1.0))).by(&M::turn(Y, 1.0 + 0.2 * r.g()));
        Sheet {
            l: 12.0,
            w: &[1.0, 1.0, 0.8, 0.5, 0.1],
            wide: 1.3,
            curl: 0.5,
            curl2: 0.4,
            cup: 0.2,
            ruff: 0.1,
            notch: 0.0,
            cell: 0.5,
            seed: i as f32,
            c: &white,
        }
        .put(g, &m, k.leaf);
    }
}
pub fn lichen(g: &mut Geo, k: &Skins, at: &dyn Fn(f32, f32) -> (V, V), wide: f32, n: usize, r: &mut Rng) {
    for _ in 0..n {
        let (x, y) = (r.r(-wide, wide), r.r(-wide, wide));
        let rad = wide * 0.05 * (0.5 + 2.2 * r.u().powi(3));
        let hue = r.u();
        let c = if hue < 0.18 {
            V(1.55, 0.85, 0.14)
        } else if hue < 0.75 {
            V(1.05, 1.12, 0.95)
        } else {
            V(0.45, 0.45, 0.42)
        };
        let sd = r.u() * 90.0;
        g.sheet(9, 60, true, k.stone, &|u, v| {
            let a = v * 6.2831853;
            let lobes = 1.0
                + 0.22 * noise(V(a.cos() * 1.3, a.sin() * 1.3, sd))
                + 0.16 * noise(V(a.cos() * 4.0, a.sin() * 4.0, sd + 3.0))
                + 0.10 * noise(V(a.cos() * 9.0, a.sin() * 9.0, sd + 6.0));
            let q = rad * lobes * u;
            let (p, nn) = at(x + q * a.cos(), y + q * a.sin());
            let th =
                rad * 0.035 * (1.0 - u.powi(6)) * (0.8 + 0.7 * noise(V(q * 6.0 * a.cos() / rad, q * 6.0 * a.sin() / rad, sd)));
            Vert {
                p: p + nn * (th - 0.02),
                n: O,
                uv: [u, v, q * a.cos(), q * a.sin()],
                c: c * lerp(0.75, 1.1, smooth(0.5, 0.95, u)) * (1.0 + 0.35 * noise(V(q * a.cos() * 2.0, q * a.sin() * 2.0, sd))),
                k: 1.0,
            }
        });
    }
}
