use super::{
    grow::*,
    mesh::*,
    plan::*,
    swim::{bell, string, Bell},
};
use crate::core::*;
use animals::{
    body::{Body, ID},
    loft::{Loft, Node, Sec},
    vector::V,
    skin,
};
use planet_water::noise::{grad2, grad3, hash, unit as frac, Rand};
use std::f32::consts::{PI, TAU};
#[derive(Clone, Copy, Default, Debug)]
pub struct Skins {
    pub hide: u16,
    pub film: u16,
    pub eye: u16,
    pub gill: u16,
    pub lamp: u16,
    pub organ: u16,
    pub jelly: Parts,
}
#[derive(Clone)]
pub struct Grown {
    pub m: Mesh,
    pub lamps: Vec<V3>,
}
#[derive(Clone, Default)]
pub struct Trunk {
    p: Vec<V3>,
    q: Vec<Q>,
    f: Vec<[u32; 3]>,
    h: Vec<u8>,
}
fn v(p: V3) -> V {
    V(p[0], p[1], p[2])
}
fn w(p: V) -> V3 {
    [p.0, p.1, p.2]
}
pub fn on(k: &Plan, u: f32, a: f32, out: f32) -> V3 {
    let r = k.wide(u);
    let d = r * k.deep * if a.sin() < 0.0 { 1.06 } else { 0.96 };
    [0.5 - u, (r + out) * a.cos(), arch(k, u) + (d + out) * a.sin()]
}
fn arch(k: &Plan, u: f32) -> f32 {
    k.arch * (0.25 - (u - 0.5).powi(2))
}
pub fn trunk(k: &Plan, e: f32) -> Trunk {
    let wide = k.girth.iter().fold(0f32, |a, b| a.max(*b));
    let mut t = Trunk::default();
    let sd = k.seed;
    let big = k.len > 6.0;
    if e > 0.010 {
        let n = ((0.5 / e.sqrt()) as usize).clamp(6, 16);
        let m = sides(wide * k.deep.max(1.0), e, 14).max(5);
        for i in 0..=n {
            let u = 0.004 + 0.992 * (i as f32 / n as f32).powf(1.25);
            for j in 0..=m {
                let a = TAU * (j % m) as f32 / m as f32;
                t.p.push(on(k, u, a, 0.0));
                t.q.push([u, 0.5 + 0.5 * a.sin(), 0.0, 0.0]);
            }
        }
        for i in 0..n {
            for j in 0..m {
                let a = (i * (m + 1) + j) as u32;
                let b = a + m as u32 + 1;
                t.f.push([a, b, b + 1]);
                t.f.push([a, b + 1, a + 1]);
                t.h.push(0);
                t.h.push(0);
            }
        }
        return t;
    }
    let node = |u: f32| {
        let (r, d) = (k.wide(u), k.wide(u) * k.deep);
        Node {
            p: V(0.5 - u, 0.0, arch(k, u)),
            up: V(0.0, 0.0, 1.0),
            b0: 0,
            b1: 0,
            w1: 0.0,
            k: 0.02,
            s: Sec {
                up: 0.96 * d,
                dn: 1.06 * d,
                w: r,
                eu: 2.0 + 0.7 * frac(hash(sd as i32, 1, 1, 9)),
                ed: 2.0 + 0.9 * frac(hash(sd as i32, 2, 1, 9)),
            },
        }
    };
    let mut flesh = vec![Loft::new(
        0,
        &[0.006, 0.022, 0.05, 0.085, 0.13, 0.20, 0.29, 0.39, 0.50, 0.61, 0.72, 0.82, 0.90, 0.96, 0.995]
            .map(node),
        3,
    )];
    let spindle = |a: V3, b: V3, th: f32, wi: f32, up: V3, melt: f32| {
        let n: Vec<Node> = (0..6)
            .map(|i| {
                let x = i as f32 / 5.0;
                let s = (PI * (0.10 + 0.82 * x)).sin().max(0.0).powf(0.7);
                Node {
                    p: v(mix3(a, b, x)),
                    up: v(up),
                    b0: 0,
                    b1: 0,
                    w1: 0.0,
                    k: melt,
                    s: Sec::new(th * s, th * s, wi * s),
                }
            })
            .collect();
        Loft::new(1, &n, 2)
    };
    for f in &k.fins {
        if f.soft > 0.9 {
            let r = k.wide(f.at);
            for s in if f.pair { vec![1.0, -1.0] } else { vec![1.0f32] } {
                let a0 = side(f.round, s);
                let p: Vec<Node> = (0..9)
                    .map(|i| {
                        let u = f.at + f.base * (i as f32 / 8.0 - 0.5);
                        let u = u.clamp(0.02, 0.97);
                        let q = on(k, u, a0, -0.10 * r);
                        Node {
                            p: v(q),
                            up: V(0.0, a0.cos(), a0.sin()),
                            b0: 0,
                            b1: 0,
                            w1: 0.0,
                            k: 0.02 + 0.15 * r,
                            s: Sec::new(0.22 * k.wide(u), 0.22 * k.wide(u), 0.10 * k.wide(u)),
                        }
                    })
                    .collect();
                flesh.push(Loft::new(1, &p, 2));
            }
            continue;
        }
        for s in if f.pair { vec![1.0, -1.0] } else { vec![1.0f32] } {
            let a0 = side(f.round, s);
            let r = k.wide(f.at);
            let o = on(k, f.at, a0, -0.35 * r);
            let d = out(a0, k.deep);
            let tip = add(add(o, d, 0.35 * r + 0.42 * f.span), [-1.0, 0.0, 0.0], 0.35 * f.sweep * f.span);
            flesh.push(spindle(
                o,
                tip,
                (0.055 * f.base + 0.10 * r).min(0.35 * r),
                0.36 * f.base,
                unit(cross(d, [1.0, 0.0, 0.0])),
                0.6 * r,
            ));
        }
    }
    if k.eyes > 0 {
        for i in 0..k.eyes {
            for s in [1.0f32, -1.0] {
                let (c, r) = socket(k, i, s);
                let n = [
                    add(c, [0.9 * r, 0.0, 0.25 * r], 1.0),
                    add(c, [0.0, 0.0, 0.42 * r], 1.0),
                    add(c, [-1.3 * r, 0.0, 0.2 * r], 1.0),
                ]
                .map(|p| Node {
                    p: v(p),
                    up: V(0.0, 0.0, 1.0),
                    b0: 0,
                    b1: 0,
                    w1: 0.0,
                    k: 1.1 * r,
                    s: Sec::new(0.75 * r, 0.75 * r, 0.62 * r),
                });
                flesh.push(Loft::new(2, &n, 3));
            }
        }
    }
    let b = Body::plain(&flesh, vec![ID]);
    let h = (e * 2.6).clamp(if big { 0.0032 } else { 0.0055 }, 0.016).min(0.42 * wide * k.deep.min(1.0));
    let s = skin::grow(&b, h, 0);
    t.f = s.f;
    t.h = vec![0; t.f.len()];
    let folds = if k.sift > 0.55 && k.len > 1.2 { 1.0 } else { 0.0 };
    let np = 7.0 + 16.0 * frac(hash(sd as i32, 5, 1, 9));
    let slits = 3.0 + (4.0 * frac(hash(sd as i32, 6, 1, 9))).floor();
    for (p, n) in s.p.iter().zip(&s.n) {
        let (p, n) = (w(*p), w(*n));
        let u = (0.5 - p[0]).clamp(0.0, 1.0);
        let z = p[2] - arch(k, u);
        let r = k.wide(u).max(0.004);
        let a = (z / k.deep).atan2(p[1]);
        let side_ = (p[1].abs() / r).min(1.3);
        let mut d = 0.0;
        let ro = ((p[1] / r).powi(2) + (z / r / k.deep).powi(2)).sqrt();
        let body = smooth(1.45, 1.1, ro);
        let gape = 0.05 + 0.11 * k.gape;
        let lip = -0.22 * r * k.deep - 0.25 * (u / gape).powi(2) * r * k.deep;
        let m =
            (-((z - lip) / (0.10 * r * k.deep + 0.0025)).powi(2)).exp() * smooth(gape, 0.75 * gape, u) * body;
        d -= 0.34 * r * m;
        let rim = (-(((z - lip).abs() - 0.24 * r * k.deep) / (0.10 * r * k.deep)).powi(2)).exp()
            * smooth(gape * 1.05, 0.8 * gape, u)
            * body;
        d += 0.07 * r * rim;
        let gu = (u - 0.165 - 0.05 * (z / r / k.deep)) / 0.085;
        if gu > 0.0 && gu < 1.0 && k.gill < 0.05 {
            let c = (gu * slits * TAU).cos().max(0.0).powi(6);
            d -= 0.10 * r * c * smooth(0.45, 0.8, side_) * smooth(0.0, 0.06, gu.min(1.0 - gu)) * body;
        }
        if folds > 0.0 {
            let low = smooth(0.15, -0.35, a.sin()) * smooth(0.56, 0.42, u) * smooth(0.03, 0.10, u);
            let wob = 0.4 * grad2(u * 7.0, 3.0, sd);
            d -= 0.075 * r * low * (0.5 + 0.5 * (a * 23.0 + wob).cos()).powi(3) * body;
        }
        if k.plates > 0.25 {
            let x = (u - 0.10) * np;
            if x > 0.0 && u < 0.93 {
                let arc = 0.30 * a.sin().powi(2);
                let f = (x + arc).fract();
                let up = smooth(-0.55, -0.2, a.sin());
                d += k.plates * 0.11 * r * (f - 0.45 - 1.1 * smooth(0.86, 1.0, f)) * up * body;
                let ridge = (a * 5.0).cos().powi(8);
                d += 0.05 * r * k.plates * ridge * f * up * body;
            }
        }
        if big {
            let q = [u * 9.0, a.cos() * 1.6, a.sin() * 1.6];
            d += r
                * (0.030 * grad3(q[0], q[1], q[2], sd)
                    + 0.016 * grad3(q[0] * 3.1, q[1] * 3.1, q[2] * 3.1, sd ^ 1));
            let crease =
                (1.0 - (grad3(u * 26.0, a.cos() * 1.2, a.sin() * 1.2, sd ^ 2) * 3.4).abs()).max(0.0).powi(4);
            d -= 0.020 * r * crease * smooth(0.10, 0.2, u);
            d += 0.10
                * r
                * (-(((a.sin() - 0.99) / 0.03).powi(2))).exp()
                * smooth(0.5, 0.7, u)
                * (0.5 + 0.5 * (u * 60.0).sin())
                * body;
        }
        t.p.push(add(p, n, d));
        t.q.push([u, 0.5 + 0.5 * a.sin(), 0.0, 0.0]);
    }
    t
}
fn side(round: f32, s: f32) -> f32 {
    if s > 0.0 {
        round
    } else {
        PI - round
    }
}
fn out(a: f32, deep: f32) -> V3 {
    unit([0.0, a.cos(), a.sin() * mix(1.0, deep, 0.3)])
}
fn socket(k: &Plan, i: u32, s: f32) -> (V3, f32) {
    let u = 0.075 + 0.02 * k.snout.min(2.0) + 0.045 * i as f32;
    let r = (0.42 * k.eye * k.wide(u + 0.06) * if i == 0 { 1.0 } else { 0.62 }).max(0.004)
        * if k.len > 6.0 { 0.95 } else { 1.0 }
        * 1.7;
    (on(k, u, side(0.42 + 0.16 * i as f32, s), -0.52 * r), r)
}
struct Line<'a> {
    k: &'a Plan,
    ph: f32,
    turn: f32,
}
impl Line<'_> {
    fn at(&self, u: f32) -> V3 {
        let k = self.k;
        let th = TAU * k.coil * (u - 0.5);
        let (mut x, mut y, mut z) = if k.coil > 0.05 {
            let r = 1.0 / (TAU * k.coil);
            (-r * th.sin(), 0.28 * (u - 0.5) * k.coil, r * (1.0 - th.cos()) - r * 0.6)
        } else {
            (0.5 - u, 0.0, 0.0)
        };
        // source: Videler & Hess (through reef-life)
        let env = (0.02 - 0.0825 * u + 0.1625 * u * u) * k.swing / 0.2;
        let s = env * (TAU * (k.waves * u - self.ph)).sin();
        if k.level {
            z += s;
        } else {
            y += s;
        }
        y += self.turn * (u - 0.35) * (u - 0.35).abs() * 0.9;
        x += 0.0;
        [x, y, z]
    }
    fn frame(&self, u: f32) -> (V3, V3, V3, V3) {
        let e = 0.004;
        let o = self.at(u);
        let f = unit(add(self.at(u - e), self.at(u + e), -1.0));
        let up = if self.k.coil > 0.05 {
            let th = TAU * self.k.coil * (u - 0.5);
            [th.sin(), 0.0, th.cos()]
        } else {
            [0.0, 0.0, 1.0]
        };
        let l = unit(cross(up, f));
        (o, f, l, cross(f, l))
    }
    fn carry(&self, p: V3) -> V3 {
        let u = 0.5 - p[0];
        let c = u.clamp(-0.02, 1.02);
        let (o, f, l, t) = self.frame(c);
        add(add(add(o, f, c - u), l, p[1]), t, p[2])
    }
}
pub fn stroke(k: &Plan, gone: f32) -> f32 {
    gone / match k.drive {
        Drive::Wave => 0.70,
        Drive::Flap => 1.1 * k.fins.first().map_or(0.5, |f| 2.0 * f.span).max(0.3),
        Drive::Ripple => 0.62 * k.fins.first().map_or(0.8, |f| f.base) / k.waves,
        Drive::Row => 1.6 * k.paddle,
        Drive::Jet => 0.62,
    }
}

pub fn grow(k: &Plan, kept: &Trunk, ph: f32, t: f32, turn: f32, h: Skins, e: f32) -> Grown {
    let mut q = Rand(k.seed as u64 * 31 + 7);
    let q = &mut q;
    let mut m = Mesh::default();
    let mut lamps = vec![];
    if k.bell > 0.0 {
        return jelly(k, ph, t, h, e);
    }
    let line = Line { k, ph, turn };
    let r0 = k.girth.iter().fold(0f32, |a, b| a.max(*b));
    let fine = e < 0.006;
    for (p, c) in kept.p.iter().zip(&kept.q) {
        m.at(*p, *c);
    }
    for f in &kept.f {
        m.tri(f[0], f[1], f[2], h.hide);
    }
    for (fi, f) in k.fins.iter().enumerate() {
        for s in if f.pair { vec![1.0f32, -1.0] } else { vec![1.0f32] } {
            let a0 = side(f.round, s);
            let d0 = out(a0, k.deep);
            let up = unit(cross([1.0, 0.0, 0.0], d0));
            let nrm = mul(up, s);
            if f.soft > 0.9 {
                let nu = ((f.base / (e * 7.0).max(0.004)) as usize).clamp(8, 110);
                let nv = if fine { 7 } else { 3 };
                let late = if s > 0.0 { 0.0 } else { 0.5 * (fi % 2) as f32 };
                m.sheet(nu, nv, h.film, false, &|x, y| {
                    let u = f.at + f.base * (x - 0.5);
                    let o = on(k, u, a0, -0.04 * r0);
                    let long = f.span
                        * (PI * (0.05 + 0.90 * x)).sin().max(0.0).powf(0.45)
                        * (1.0 - 0.16 * f.cut * (0.5 + 0.5 * (x * 40.0).cos()) * y)
                        * (1.0 + 0.05 * (x * 31.0 + fi as f32).sin() * y);
                    let a = TAU * (k.waves * x - ph + late);
                    let lean = 0.95 * a.sin() * (x * 7.0).min(1.0) * (0.35 + 0.65 * y);
                    let r = long * y;
                    (
                        add(add(add(o, d0, r * lean.cos()), nrm, r * lean.sin()), [-1.0, 0.0, 0.0], 0.10 * r),
                        smooth(0.0, 0.18, y) * 0.95,
                        0.35 * y * y,
                    )
                });
                continue;
            }
            let nu = ((f.span / (e * 9.0).max(0.004)) as usize).clamp(5, 34);
            let nv = sides(0.5 * f.base, e, 26).max(8);
            let beats = k.drive == Drive::Flap && f.pair;
            let still = if k.drive == Drive::Flap { 1.0 } else { 0.0 };
            let lag = 0.16 * fi as f32;
            m.sheet(nu, nv, h.film, true, &|y, a| {
                let a = a * TAU;
                let chord = 0.5 * f.base * mix(1.0, f.tip, y.powf(0.8)) * (1.0 - y.powi(6)).max(0.0).sqrt();
                let c = a.cos();
                let mut x = chord * c;
                let notch = 1.0
                    - f.cut * 0.35 * smooth(0.2, -1.0, c) * y * (0.5 + 0.5 * (y * 34.0 + fi as f32).cos());
                if c < 0.0 {
                    x *= notch * (1.0 + 0.05 * grad2(y * 9.0, fi as f32 * 3.0 + s, k.seed));
                }
                let th = chord * 0.13 * a.sin() * (1.0 - 0.80 * y) * (1.0 + 0.6 * c);
                let g = f.span * y;
                let w = TAU * (ph - lag);
                let up_ = if beats {
                    (0.62 * (w - 1.25 * y).sin() + 0.10) * y.powf(0.55)
                } else {
                    0.10 * (w - y).sin() * y * (1.0 - still) - 0.12 * y
                };
                let twist = if beats { -0.42 * (w - 1.25 * y - 0.35 * f.soft).cos() * y } else { 0.12 * y }
                    - f.soft
                        * 0.35
                        * y
                        * y
                        * (w - 2.0 * y).cos()
                        * if beats { smooth(0.4, -1.0, c) } else { 0.15 };
                let o = on(k, f.at, a0, -0.22 * r0.min(k.wide(f.at)));
                let p = add(add(o, d0, g * up_.cos()), nrm, g * up_.sin() + th * up_.cos() + x * twist.sin());
                (
                    add(p, [1.0, 0.0, 0.0], x * twist.cos() - f.sweep * f.span * y.powf(1.35)),
                    smooth(0.25, 0.75, y).max(smooth(0.1, -0.7, c) * smooth(0.08, 0.3, y)) * 0.85,
                    0.3 * y.powi(3),
                )
            });
        }
    }
    if k.tail > 0.03 {
        let n = if fine { 26 } else { 9 };
        let hh = 0.5 * k.tail;
        let y0 = k.wide(0.955) * if k.level { 1.0 } else { k.deep };
        m.sheet(n, if fine { 9 } else { 4 }, h.film, false, &|x, y| {
            let s = 2.0 * x - 1.0;
            let sp = s.abs();
            let long = hh
                * (0.55 + 0.75 * sp.powf(1.3) * (0.5 + 0.9 * k.fork))
                * (1.0 - 0.75 * k.fork * (1.0 - sp).powf(1.4))
                * (1.0 - 0.5 * sp.powi(8));
            let z = s * (y0 + (hh - y0).max(0.0) * y.powf(0.7));
            let b = -(0.45 + long * y + 0.12 * hh * sp * y);
            let ripple = 0.012 * (y * 5.0 + s * 3.0).sin() * y;
            (
                if k.level { [b, z, arch(k, 0.96) + ripple] } else { [b, ripple, arch(k, 0.96) + z] },
                smooth(0.05, 0.4, y) * 0.9,
                0.3 * y,
            )
        });
    }
    // source: Ford (2019), krill paddle phase lag
    for i in 0..k.rows {
        let u = mix(0.20, 0.88, i as f32 / (k.rows - 1).max(1) as f32);
        let size = k.paddle * (PI * mix(0.18, 0.86, i as f32 / k.rows as f32)).sin().max(0.2);
        for s in [1.0f32, -1.0] {
            let a0 = side(-0.62, s);
            let o = on(k, u, a0, -0.10 * k.wide(u));
            let c = TAU * (ph + 0.22 * i as f32);
            let back = 0.75 * c.sin() + 0.2;
            let open = 0.35 + 0.65 * smooth(-0.3, 0.6, -c.cos());
            let d = unit([-back, 0.62 * s, -0.75]);
            let x = unit(cross(d, [0.0, s * 0.5, 0.6]));
            let nu = if fine { 12 } else { 4 };
            let nv = if fine { 9 } else { 5 };
            m.sheet(nu, nv, h.film, true, &|y, a| {
                let a = a * TAU;
                let wide = 0.5
                    * k.blade
                    * size
                    * (PI * (0.10 + 0.85 * y)).sin().max(0.0).powf(0.6)
                    * mix(0.35, 1.0, smooth(0.15, 0.5, y))
                    * open.max(0.5);
                let droop = 0.25 * size * y * y * c.cos();
                (
                    add(
                        add(add(o, d, size * y), x, wide * a.cos()),
                        cross(d, x),
                        wide * 0.14 * a.sin() * (1.0 - 0.7 * y) + droop,
                    ),
                    smooth(0.25, 0.6, y) * 0.8,
                    0.4 * y * y,
                )
            });
        }
    }
    let n = k.arms;
    for i in 0..n {
        let a = TAU * (i as f32 + 0.5) / n as f32;
        let dir = if k.arms_behind { -1.0 } else { 1.0 };
        let u = if k.arms_behind { 0.925 } else { 0.05 };
        let o = on(k, u, a, -0.55 * k.wide(u));
        let root = 0.42 * k.wide(u);
        let l = k.arm[0] * r(q, 0.7, 1.1);
        let nn = if fine { 22 } else { 9 };
        let spread = if k.drive == Drive::Jet { 0.30 } else { 0.55 };
        let w0 = r(q, 0.0, TAU);
        let path: Vec<V3> = (0..=nn)
            .map(|j| {
                let x = j as f32 / nn as f32;
                let wave = 0.075 * l * x * (TAU * (1.3 * x - 0.35 * t) + w0).sin();
                let fold = if k.arms_behind || k.drive == Drive::Jet { 1.0 } else { 1.0 - 1.35 * x };
                add(
                    o,
                    [
                        dir * l * (x * fold.max(-0.4) * 0.85),
                        (spread * l * x * (1.0 - 0.45 * x) + wave) * a.cos(),
                        (spread * l * x * (1.0 - 0.45 * x) + wave) * a.sin() - 0.05 * l * x * x,
                    ],
                    1.0,
                )
            })
            .collect();
        let th = k.arm[1] * (r0 / 0.09).clamp(0.5, 1.6);
        let sd = sides(th, e, 12);
        m.tube(
            &path,
            &|x| mix(root.min(th), th * (1.0 - x).powf(0.7).max(0.10) * 1.1, smooth(0.0, 0.20, x)),
            sd,
            h.hide,
            1.0,
            0.0,
            &|x, a| {
                if fine {
                    1.0 + 0.10 * (x * 70.0).sin() * smooth(0.3, 1.0, -(a - w0).cos())
                } else {
                    1.0
                }
            },
        );
        let tip = path[nn];
        let td = unit(add(path[nn], path[nn - 1], -1.0));
        if k.club > 0.05 {
            let l2 = 0.22 * l * k.club;
            blade(&mut m, add(tip, td, -0.6 * l2), td, [0.0; 3], 1.6 * l2, 0.5 * l2, 0.05, 0.0, h.film, e, q);
        }
        if k.lamp_at == 1 && k.lamps > 0 {
            lamps.push(tip);
        }
    }
    for i in 0..k.feelers * 2 {
        let s = if i % 2 == 0 { 1.0f32 } else { -1.0 };
        let l = 0.45 + 0.5 * frac(hash(k.seed as i32, i as i32, 3, 3));
        let o = on(k, 0.03, side(0.25, s), 0.0);
        let path: Vec<V3> = (0..=14)
            .map(|j| {
                let x = j as f32 / 14.0;
                add(
                    o,
                    [
                        l * (0.55 * x - 0.85 * x * x),
                        s * l * 0.62 * x * (1.0 - 0.3 * x),
                        l * (0.10 * x + 0.05 * x * (TAU * (x - 0.3 * t)).sin()) * (1.0 + i as f32 * 0.4),
                    ],
                    1.0,
                )
            })
            .collect();
        m.tube(&path, &|x| 0.0042 * (1.0 - 0.75 * x), sides(0.004, e, 6), h.hide, 1.0, 0.2, &|_, _| 1.0);
    }
    if k.sift > 0.3 && k.eats == 0 && e < 0.02 {
        let nr = 9 + (k.sift * 13.0) as usize;
        let rr = k.wide(0.10) * (0.7 + 0.8 * k.gape);
        let long = rr * (0.7 + 0.9 * k.sift);
        for i in 0..nr {
            let a = PI * (0.98 + 1.04 * i as f32 / (nr - 1) as f32);
            let b = PI * (0.98 + 1.04 * (i as f32 + 0.92) / (nr - 1) as f32);
            let at = |x: f32, a: f32| {
                let sw = 1.0 + 0.55 * (x * 1.7).sin();
                let o = on(k, 0.045, a, 0.0);
                [
                    o[0] + long * x * (1.0 - 0.25 * x),
                    o[1] * sw * 1.05,
                    arch(k, 0.04) + (o[2] - arch(k, 0.04)) * sw - 0.05 * long * x,
                ]
            };
            let p: Vec<V3> = (0..=9).map(|j| at(j as f32 / 9.0, a)).collect();
            let th = 0.055 * rr;
            m.tube(&p, &|x| th * (1.0 - 0.8 * x), sides(th, e, 7), h.hide, 1.0, 0.0, &|_, _| 1.0);
            if fine && i + 1 < nr {
                let dp = 0.6 + 0.35 * frac(hash(i as i32, 7, 1, k.seed));
                m.sheet(6, 3, h.film, false, &|x, y| {
                    (at(x * dp * (1.0 - 0.3 * (1.0 - (2.0 * y - 1.0).abs())), mix(a, b, y)), 0.9, 0.0)
                });
            }
        }
    }
    if k.gill > 0.03 {
        let c = 3;
        for s in [1.0f32, -1.0] {
            for i in 0..c {
                let u = 0.17 + 0.035 * i as f32;
                let o = on(k, u, side(0.30 + 0.25 * i as f32, s), -0.02 * r0);
                let d = unit([-0.75, 0.62 * s, 0.35 - 0.2 * i as f32]);
                let l = k.gill * r(q, 0.8, 1.2);
                let path = wander(o, d, l, 9, [-0.9, 0.0, 0.05 * (TAU * 0.3 * t + i as f32).sin()], 0.4, q);
                m.tube(
                    &path,
                    &|x| 0.05 * l * (1.0 - 0.8 * x),
                    sides(0.05 * l, e, 7),
                    h.gill,
                    1.0,
                    0.0,
                    &|_, _| 1.0,
                );
                let nb = if fine { 13 } else { 5 };
                for j in 1..nb {
                    let x = j as f32 / nb as f32 * 9.0;
                    let g = (x as usize).min(8);
                    let p = mix3(path[g], path[g + 1], x - g as f32);
                    let td = unit(add(path[g + 1], path[g], -1.0));
                    let (b0, b1) = basis(td);
                    for v2 in 0..3 {
                        let an = v2 as f32 * 2.1 + j as f32;
                        let sd = add(mul(b0, an.cos()), b1, an.sin());
                        blade(
                            &mut m,
                            p,
                            unit(add(sd, td, 0.5)),
                            [-0.3, 0.0, 0.0],
                            l * 0.32 * (1.0 - 0.6 * j as f32 / nb as f32),
                            l * 0.055,
                            0.1,
                            0.0,
                            h.gill,
                            e * 2.0,
                            q,
                        );
                    }
                }
            }
        }
    }
    if k.crest > 0.15 && e < 0.02 {
        let n = 6 + (k.crest * 12.0) as usize;
        let tall = 0.06 + 0.13 * k.crest;
        let mut tips: Vec<Vec<V3>> = vec![];
        for i in 0..n {
            let u = mix(0.18, 0.72, i as f32 / (n - 1) as f32);
            let l = tall * (PI * (0.12 + 0.8 * i as f32 / n as f32)).sin();
            let sunk = 0.20 * r0;
            let o = on(k, u, PI * 0.5, -sunk);
            let l = l + sunk;
            let old = 1.0 - 0.45 * smooth(0.86, 1.0, frac(hash(i as i32, 12, 3, k.seed)));
            let bow = 0.8 + 0.5 * frac(hash(i as i32, 13, 3, k.seed));
            let nn = if fine { 14 } else { 5 };
            let p: Vec<V3> = (0..=nn)
                .map(|j| {
                    let x = old * j as f32 / nn as f32;
                    add(
                        o,
                        [
                            -l * bow * (0.10 * x + 0.72 * x * x),
                            0.012 * l * (x * 5.0 + i as f32).sin(),
                            l * (x - 0.16 * x * x * x),
                        ],
                        1.0,
                    )
                })
                .collect();
            let r0_ = 0.0085 * (0.6 + k.crest) * (0.85 + 0.3 * frac(hash(i as i32, 14, 3, k.seed)));
            m.tube(
                &p,
                &|x| {
                    r0_ * ((1.0 - x).powf(0.75) + 0.04)
                        * (0.35
                            + 0.65 * smooth(0.0, 0.8 * sunk / l, x)
                            + 0.35 * (-((x - sunk / l) / 0.09).powi(2)).exp())
                },
                sides(0.01, e, 12),
                h.hide,
                0.62,
                0.0,
                &|x, a| 1.0 + 0.07 * (x * 46.0).sin() * a.cos(),
            );
            tips.push(p);
        }
        if k.seed % 2 == 0 {
            m.sheet((n - 1) * if fine { 8 } else { 3 }, if fine { 12 } else { 3 }, h.film, false, &|x, y| {
                let g = x * (n - 1) as f32;
                let i = (g as usize).min(n - 2);
                let f = g - i as f32;
                let at = |t: &Vec<V3>, y: f32| {
                    let g = y * (t.len() - 1) as f32;
                    let i = (g as usize).min(t.len() - 2);
                    mix3(t[i], t[i + 1], g - i as f32)
                };
                let torn = 0.10 * grad2(x * 23.0, 2.0, k.seed);
                let y = 0.94 * y * (1.0 - (0.34 + torn) * (PI * f).sin().max(0.0).powf(0.8));
                let belly = 0.006 * (PI * f).sin() * (y * 9.0 + 2.0 * t + i as f32).sin();
                (
                    add(mix3(at(&tips[i], y), at(&tips[i + 1], y), f), [0.0, 1.0, 0.0], belly),
                    0.9 * smooth(0.0, 0.2, y),
                    0.0,
                )
            });
        }
    }
    for i in 0..k.eyes {
        for s in [1.0f32, -1.0] {
            let (c, r) = socket(k, i, s);
            if r < 0.4 * e {
                continue;
            }
            let o = unit([0.30, s, 0.22]);
            let n = sides(r, e, 26).max(6);
            m.lathe(c, o, (n / 2).max(4), n, h.eye, 0.0, &|x, _| (r * (PI * x).sin(), r * (PI * x).cos()));
        }
    }
    if k.len > 6.0 && k.clear < 0.25 {
        let r = 0.05 * r0;
        if r > 0.4 * e {
            for s in [1.0f32, -1.0] {
                for i in 0..11 {
                    let x = i as f32 / 10.0;
                    let u = mix(0.035, 0.21, x);
                    let a = side(0.62 - 0.55 * x + 0.10 * (x * 7.0).sin(), s);
                    let r = r * mix(0.6, 1.1, (PI * x).sin());
                    let c = on(k, u, a, -0.55 * r);
                    let o = out(a, k.deep);
                    m.lathe(c, o, 8, sides(r, e, 16).max(7), h.hide, 0.0, &|x, _| {
                        (r * (1.5 - 1.05 * x), r * (0.35 + 0.75 * (PI * x).sin()))
                    });
                    m.lathe(c, o, 3, sides(r, e, 14).max(7), h.eye, 0.0, &|x, _| {
                        (0.62 * r * (1.0 - x) + 1e-4, 0.62 * r)
                    });
                }
            }
        }
    }
    if k.clear > 0.25 && e < 0.02 {
        let c = 0.45 + 0.1 * frac(k.seed);
        m.ball(
            [0.5 - c * 0.7, 0.0, arch(k, 0.35)],
            [0.13, 0.42 * r0, 0.42 * r0 * k.deep],
            sides(0.05, e, 16),
            h.organ,
            0.0,
        );
    }
    if k.lamps > 0 {
        let dot_ = |m: &mut Mesh, p: V3| {
            let r = 0.0075;
            if r > 0.35 * e {
                m.ball(p, [r; 3], sides(r, e, 9), h.lamp, 0.0);
            }
        };
        match k.lamp_at {
            0 | 3 => {
                for i in 0..k.lamps {
                    let row = i % 2;
                    let u = mix(0.12, 0.90, (i / 2) as f32 / (k.lamps / 2).max(1) as f32);
                    let a = if k.lamp_at == 0 {
                        side(-1.12, if row == 0 { 1.0 } else { -1.0 })
                    } else {
                        side(-0.12 + 0.10 * (i as f32 * 0.9).sin(), if row == 0 { 1.0 } else { -1.0 })
                    };
                    let p = on(k, u, a, 0.002);
                    dot_(&mut m, p);
                    lamps.push(p);
                }
            }
            2 => {
                let l = 0.16 + 0.24 * frac(hash(k.seed as i32, 9, 9, 9));
                let o = on(k, 0.09, PI * 0.5, -0.004);
                let p: Vec<V3> = (0..=10)
                    .map(|j| {
                        let x = j as f32 / 10.0;
                        add(
                            o,
                            [
                                l * (1.25 * x * x + 0.15 * x),
                                0.02 * l * (t * 0.8 + 2.0 * x).sin() * x,
                                l * (0.95 * x - 0.75 * x * x * x),
                            ],
                            1.0,
                        )
                    })
                    .collect();
                m.tube(&p, &|x| 0.0055 * (1.0 - 0.5 * x), sides(0.005, e, 6), h.hide, 1.0, 0.0, &|_, _| 1.0);
                m.ball(p[10], [0.020, 0.016, 0.016], sides(0.02, e, 12), h.lamp, 0.0);
                lamps.push(p[10]);
            }
            _ => {
                for f in &k.fins {
                    if lamps.len() < 8 {
                        lamps.push(on(k, f.at, f.round, 0.02));
                    }
                }
            }
        }
    }
    let still = m.p.clone();
    for p in m.p.iter_mut() {
        *p = line.carry(*p);
    }
    for p in lamps.iter_mut() {
        *p = line.carry(*p);
    }
    m.again();
    m.r = still;
    Grown { m, lamps }
}
fn jelly(k: &Plan, ph: f32, t: f32, h: Skins, e: f32) -> Grown {
    let mut q = Rand(k.seed as u64 + 5);
    if k.chain > 1 {
        let size = 1.0 / (k.chain as f32 * 0.55).max(3.0) * 3.0;
        let (m, l) = string(size, k.chain as usize, t, h.jelly, e, &mut q);
        let l = if k.lamps > 0 { l.into_iter().step_by(2).collect() } else { vec![] };
        return Grown { m, lamps: l };
    }
    let b = Bell {
        wide: 1.0,
        fine: k.bell,
        lobes: k.lobes,
        cutin: 0.02 + 0.14 * k.club.max(0.1) * frac(hash(k.seed as i32, 4, 4, 1)),
        ribs: k.lobes * if k.lobes < 7 { 2 } else { 1 },
        veils: k.veils,
        veil: 0.4 + 1.6 * k.arm[0],
        threads: k.threads,
        thread: 0.7 + 1.9 * k.arm[0],
        organ: 0.18 + 0.25 * k.gape,
    };
    let m = bell(&b, ph, [0.1, 0.05, 0.0], h.jelly, e, &mut q);
    let n = if k.lamps > 0 { k.lobes.min(12) } else { 0 };
    let lamps = (0..n)
        .map(|i| {
            let a = TAU * i as f32 / n as f32;
            [0.47 * a.cos(), 0.47 * a.sin(), -0.88 * k.bell]
        })
        .collect();
    Grown { m, lamps }
}
#[cfg(test)]
mod tests {
    use super::super::world::*;
    use super::*;
    fn sea() -> Sea {
        Sea {
            seed: 3,
            light: 0.4,
            best: 480.0,
            see: 40.0,
            depth: 6.0,
            clear: 3.0,
            bar: 1.6,
            warm: 20.0,
            oxygen: 1.0,
            lime: 1.0,
            grown: 0.5,
            spring: 0.0,
            shelter: 0.5,
            roof: false,
        }
    }
    #[test]
    fn bodies_are_sound_closed_and_repeat() {
        let _ = world("earth");
        let l = tries(&sea(), 24);
        assert_eq!(l.len(), 24);
        for k in &l {
            let tr = trunk(k, 0.006);
            assert!(tr.f.len() > 300 || k.bell > 0.0, "{} {}", k.id, tr.f.len());
            let a = grow(k, &tr, 0.3, 1.0, 0.0, Skins::default(), 0.006);
            let b = grow(k, &tr, 0.3, 1.0, 0.0, Skins::default(), 0.006);
            assert_eq!(a.m.p, b.m.p);
            assert!(
                a.m.p.iter().chain(&a.m.n).all(|p| p.iter().all(|x| x.is_finite() && x.abs() < 4.0)),
                "{}",
                k.id
            );
        }
    }
    #[test]
    fn a_beat_ends_where_it_began_and_never_jumps() {
        for k in tries(&sea(), 12).iter().filter(|k| k.bell <= 0.0) {
            let tr = trunk(k, 0.02);
            let g = |ph: f32| grow(k, &tr, ph, 1.0, 0.0, Skins::default(), 0.02).m.p;
            let (a, b, c) = (g(0.0), g(1.0), g(0.02));
            for ((x, y), z) in a.iter().zip(&b).zip(&c) {
                let d = |p: V3, q: V3| {
                    let v = add(p, q, -1.0);
                    dot(v, v).sqrt()
                };
                assert!(d(*x, *y) < 2e-3, "{} {}", k.id, d(*x, *y));
                assert!(d(*x, *z) < 0.12, "{} {}", k.id, d(*x, *z));
            }
        }
    }
    #[test]
    fn time_a_trunk() {
        for k in tries(&sea(), 6).iter().filter(|k| k.bell <= 0.0) {
            let t0 = std::time::Instant::now();
            let t = trunk(k, 0.0022);
            let a = t0.elapsed().as_secs_f32();
            let g = grow(k, &t, 0.0, 0.0, 0.0, Skins::default(), 0.0022);
            println!(
                "TIME {} trunk {a:.2} s, {} faces; grown {:.2} s, {} faces",
                k.id,
                t.f.len(),
                t0.elapsed().as_secs_f32() - a,
                g.m.f.len()
            );
        }
    }
    #[test]
    fn less_on_screen_less_to_draw() {
        for k in tries(&sea(), 8).iter().filter(|k| k.bell <= 0.0) {
            let n = |e: f32| grow(k, &trunk(k, e), 0.0, 0.0, 0.0, Skins::default(), e).m.f.len();
            assert!(n(0.03) * 5 < n(0.003), "{} {} {}", k.id, n(0.03), n(0.003));
        }
    }
}
