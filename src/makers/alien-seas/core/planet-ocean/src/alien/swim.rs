use super::{grow::*, mesh::*};
use crate::core::*;
use planet_water::noise::{grad2, grad3, hash, unit as frac, Rand};
use std::f32::consts::{PI, TAU};

/// source: Gazzola et al. (2014)
/// source: Sanchez-Rodriguez et al. (2023)
/// source: ESTIMATE, f = 2 L^-0.55 (between measured 0.5 and 1)
pub fn cruise(len: f32, nu: f32) -> (f32, f32, f32) {
    let a = 0.2 * len;
    let f = 2.0 * len.powf(-0.55);
    let sw = TAU * f * a * len / nu;
    let re = (0.03 * sw.powf(4.0 / 3.0)).min(3.3 / TAU * sw);
    (re * nu / len, f, a)
}
#[derive(Clone, Debug)]
pub struct Bell {
    pub wide: f32,
    pub fine: f32,
    pub lobes: u32,
    pub cutin: f32,
    pub ribs: u32,
    pub veils: u32,
    pub veil: f32,
    pub threads: u32,
    pub thread: f32,
    pub organ: f32,
}
pub fn bell_of(seed: u32, wide: f32) -> Bell {
    let mut q = Rand(seed as u64 * 7919 + 13);
    let q = &mut q;
    let fine = if q.u() < 0.55 { r(q, 0.24, 0.42) } else { r(q, 0.62, 1.25) };
    let lobes = [6, 7, 9, 10, 14, 18][(q.u() * 6.0) as usize];
    let thr = q.u() < 0.18;
    Bell {
        wide,
        fine,
        lobes,
        cutin: r(q, 0.01, 0.09),
        ribs: lobes * if q.u() < 0.5 { 1 } else { 2 },
        veils: if q.u() < 0.35 { 0 } else { 2 + (q.u() * 3.0) as u32 },
        veil: r(q, 0.5, 1.9),
        threads: if thr { lobes * 2 } else { 0 },
        thread: r(q, 0.8, 2.6),
        organ: r(q, 0.18, 0.40),
    }
}

pub fn pulse(x: f32) -> f32 {
    let x = x.rem_euclid(1.0);
    if x < 0.22 {
        smooth(0.0, 0.22, x)
    } else {
        1.0 - smooth(0.22, 0.60, x)
    }
}

pub fn bell_beat(wide: f32) -> f32 {
    0.27 * wide.powf(-0.6)
}
pub fn bell(k: &Bell, x: f32, flow: V3, h: Parts, e: f32, q: &mut Rand) -> Mesh {
    let mut m = Mesh::default();
    let w = k.wide * 0.5;
    let nv = (sides(w, e, 72).max(k.lobes as usize * if e < w * 0.02 { 5 } else { 2 })).max(8);
    let nu = (nv / 3).clamp(5, 26);
    let hh = k.fine * k.wide;
    let sd = (q.u() * 1e6) as u32;
    let shape = |u: f32, a: f32, inner: f32| -> (V3, f32) {
        let c = pulse(x - 0.10 * u);
        let s = u * PI * 0.5;
        let rim = 1.0 - k.cutin * (0.5 + 0.5 * (k.lobes as f32 * a).cos()).powi(2) * u.powi(3) * 2.0;
        let r = w
            * s.sin().max(0.0).powf(0.82)
            * (1.0 - 0.30 * c * u)
            * inner
            * (1.0 + 0.03 * grad3(a.cos() * 1.3, a.sin() * 1.3, u, sd));
        let z = -hh * (1.0 - s.cos().max(0.0).powf(0.9)) * (1.0 + 0.16 * c) * rim - 0.10 * w * u.powi(4) * c;
        ([r * a.cos(), r * a.sin(), z - (1.0 - inner) * w * 0.55], rim)
    };
    m.sheet(nu, nv, h.stem, true, &|u, v| (shape(u, v * TAU, 1.0).0, 0.9, smooth(0.88, 1.0, u)));
    m.sheet(nu, nv, h.stem, true, &|u, v| (shape(u * 0.97, v * TAU, 0.88).0, 0.9, 0.0));
    if e < w * 0.03 {
        for i in 0..k.ribs {
            let a = TAU * i as f32 / k.ribs as f32;
            let p: Vec<V3> = (0..=9)
                .map(|j| shape(0.20 + 0.076 * j as f32, a + 0.02 * (j as f32 * 1.7 + i as f32).sin(), 0.90).0)
                .collect();
            m.tube(&p, &|u| w * 0.011 * (1.3 - 0.7 * u), sides(w * 0.011, e, 5), h.tip, 1.0, 0.3, &|_, _| {
                1.0
            });
        }
    }
    let o = k.organ * w;
    let folds = 3 + (sd % 4);
    m.lathe(
        [0.0, 0.0, -0.36 * hh - 0.10 * w],
        [0.0, 0.0, 1.0],
        10,
        (nv / 2).max(8),
        h.bulb,
        0.5,
        &|u, a| {
            let b = u * TAU;
            let f = 1.0 + 0.30 * (folds as f32 * a).cos();
            (
                o * f * (0.72 + 0.30 * b.cos()),
                o * 0.55 * b.sin() + 0.12 * o * (2.0 * folds as f32 * a).sin(),
            )
        },
    );
    for i in 0..k.veils {
        let a = TAU * (i as f32 + r(q, 0.0, 0.3)) / k.veils as f32;
        let l = k.veil * k.wide * r(q, 0.7, 1.15);
        let p = wander(
            [0.10 * w * a.cos(), 0.10 * w * a.sin(), -0.45 * hh],
            [0.25 * a.cos(), 0.25 * a.sin(), -1.0],
            l,
            18,
            add([0.0, 0.0, -0.5], flow, 1.0),
            0.8,
            q,
        );
        let fr = frames(&p);
        let ph = r(q, 0.0, 9.0);
        let n2 = if e < w * 0.01 { 8 } else { 3 };
        m.sheet(18 * if e < w * 0.01 { 4 } else { 1 }, n2, h.blade, false, &|u, v| {
            let k = u * 18.0;
            let j = (k as usize).min(17);
            let c = mix3(p[j], p[j + 1], k - j as f32);
            let y = v - 0.5;
            let ww = w * 0.42 * (1.0 - 0.75 * u) * (0.4 + (u * 8.0).min(0.6));
            let z = 0.42
                * ww
                * (2.0 * y.abs()).powf(1.6)
                * (u * l / w * 11.0 + ph + if y > 0.0 { 2.1 } else { 0.0 } + 0.9 * grad2(u * 9.0, ph, sd))
                    .sin();
            (add(add(c, fr[j].0, y * ww), fr[j].1, z), 1.0, smooth(0.35, 0.5, y.abs()) * 0.6)
        });
    }
    for i in 0..k.threads {
        let a = TAU * (i as f32 + r(q, -0.2, 0.2)) / k.threads as f32;
        let (o, _) = shape(1.0, a, 1.0);
        let l = k.thread * k.wide * r(q, 0.3, 1.0);
        let p =
            wander(o, [0.4 * a.cos(), 0.4 * a.sin(), -1.0], l, 14, add([0.0, 0.0, -0.8], flow, 1.4), 0.9, q);
        m.tube(&p, &|u| w * 0.007 * (1.0 - 0.6 * u), 3, h.tip, 1.0, 0.6, &|_, _| 1.0);
    }
    m
}
pub fn string(size: f32, count: usize, t: f32, h: Parts, e: f32, q: &mut Rand) -> (Mesh, Vec<V3>) {
    let mut m = Mesh::default();
    let len = size * count as f32 * 0.55;
    let a0 = r(q, 0.0, TAU);
    let p = wander(
        [0.0; 3],
        [a0.cos(), a0.sin(), r(q, -0.3, 0.3)],
        len,
        40,
        [0.0, 0.0, 0.5 * q.n() as f32],
        1.5,
        q,
    );
    let fr = frames(&p);
    let mut seeds = vec![];
    let n = sides(size * 0.3, e, 16);
    for i in 0..count {
        let k = (i as f32 + 0.5) / count as f32 * 40.0;
        let j = (k as usize).min(39);
        let c = mix3(p[j], p[j + 1], k - j as f32);
        let d = unit(add(p[j + 1], p[j], -1.0));
        let a = i as f32 * 2.65;
        let s = add(mul(fr[j].0, a.cos()), fr[j].1, a.sin());
        let ax = unit(add(s, d, 0.75));
        let beat = pulse(t * 1.1 - i as f32 * 0.31);
        let big = size * r(q, 0.85, 1.1);
        m.lathe(add(c, s, 0.10 * size), ax, (n / 2).max(4), n, h.stem, 0.9, &|u, a| {
            (
                big * 0.24
                    * (1.0 - 0.16 * beat)
                    * (PI * (0.10 + 0.82 * u)).sin().max(0.0).powf(0.6)
                    * (1.0 + 0.04 * (a * 6.0).cos()),
                big * u,
            )
        });
        let g = add(add(c, s, 0.10 * size), ax, 0.24 * big);
        m.ball(g, [big * 0.070, big * 0.055, big * 0.085], sides(big * 0.07, e, 9), h.bulb, 0.0);
        seeds.push(g);
    }
    (m, seeds)
}

#[derive(Clone, Debug)]
pub struct Ribbon {
    pub len: f32,
    pub tall: f32,
    pub thick: f32,
    pub fin: f32,
    pub waves: f32,
    pub chest: f32,
    pub level: f32,
    pub rays: u32,
    pub feelers: u32,
    pub curl: f32,
}
pub fn ribbon_of(seed: u32, len: f32) -> Ribbon {
    let mut q = Rand(seed as u64 * 104729 + 7);
    let q = &mut q;
    let fin = r(q, 0.05, 0.12);
    Ribbon {
        len,
        tall: r(q, 0.05, 0.13),
        thick: r(q, 0.025, 0.05),
        fin,
        waves: (1.0 / (20.0 * fin * 0.30)).clamp(1.6, 7.0),
        chest: r(q, 0.12, 0.30),
        level: if q.u() < 0.45 { 1.0 } else { 0.0 },
        rays: 40 + (q.u() * 60.0) as u32,
        feelers: if q.u() < 0.4 { 2 } else { 0 },
        curl: r(q, -0.6, 0.6),
    }
}
pub fn ribbon(k: &Ribbon, t: f32, h: Parts, e: f32, q: &mut Rand) -> (Mesh, Vec<V3>) {
    let mut m = Mesh::default();
    let l = k.len;
    let f = cruise(l, 1.2e-6).1 * 0.7;
    let n = ((l / (e * 30.0).max(0.01)).sqrt() * 3.0).clamp(10.0, 60.0) as usize;
    let ph = r(q, 0.0, TAU);
    let spine = |u: f32| -> V3 {
        let c = k.curl * (u - 0.3);
        let sway = 0.018 * l * (TAU * (1.1 * u - f * 0.5 * t) + ph).sin() * u;
        [
            l * (0.5 - u) * (1.0 - 0.08 * c * c),
            l * 0.5 * c * (u - 0.3) + sway,
            0.03 * l * (TAU * (0.7 * u) + ph).sin(),
        ]
    };
    let path: Vec<V3> = (0..=n).map(|i| spine(i as f32 / n as f32)).collect();
    let prof = |u: f32| {
        (((u / k.chest).min(1.0) * PI * 0.5).sin().max(0.0).powf(0.62))
            * (1.0 - smooth(k.chest, 1.02, u)).powf(0.8).max(0.02)
    };
    let (ha, ta) = (k.tall * l * 0.5, k.thick * l * 0.5);
    let nv = sides(ha, e, 28).max(6);
    let at = |u: f32, up: f32, side: f32| -> V3 {
        let x = (u.clamp(0.0, 0.9999)) * n as f32;
        let i = x as usize;
        let c = mix3(path[i], path[i + 1], x - i as f32);
        let d = unit(add(path[i], path[i + 1], -1.0));
        let s = unit(cross([0.0, 0.0, 1.0], d));
        let z = cross(d, s);
        add(add(c, s, side), z, up)
    };
    m.sheet(n, nv, h.stem, true, &|u, v| {
        let a = v * TAU;
        let p = prof(u);
        let gill = 1.0 + 0.05 * smooth(0.10, 0.14, u) * smooth(0.30, 0.2, u) * (u * 260.0).sin();
        (at(u, ha * p * a.sin(), ta * p * gill * a.cos() * (1.0 - 0.25 * a.sin().abs())), 0.0, 0.0)
    });
    let eye = 0.16 * ha.max(ta);
    for s in [-1.0f32, 1.0] {
        let u = k.chest * 0.32;
        let p = prof(u);
        let c = at(u, 0.30 * ha * p, s * ta * p * 0.90);
        let ne = sides(eye, e, 14);
        if eye > e {
            m.ball(c, [eye, eye * 0.7, eye], ne, h.tip, 0.0);
        }
    }
    let nr = (n * 3).min(150);
    for s in [-1.0f32, 1.0] {
        m.sheet(nr, 4, h.blade, false, &|u, v| {
            let w = 0.06 + 0.94 * u;
            let b = prof(w);
            let hgt = k.fin * l * (PI * (0.06 + 0.90 * u)).sin().max(0.0).powf(0.6);
            let a = TAU * (k.waves * u - f * t) + ph + if s > 0.0 { 0.0 } else { 0.6 };
            let swing = 0.95 * (u * 6.0).min(1.0);
            let lean = swing * a.sin();
            let back = swing * 0.35 * (a + 0.7).cos();
            let r = hgt * v;
            let (o, z) = (r * lean.cos(), r * lean.sin() * (0.35 + 0.65 * v));
            let _ = back;
            if k.level > 0.5 {
                (at(w + 0.03 * v, -0.15 * ha * b + z, s * (ta * b * 0.86 + o)), 0.9, v * v)
            } else {
                (at(w + 0.03 * v, s * (ha * b * 0.95 + o), z), 0.9, v * v)
            }
        });
    }
    m.sheet(8, 6, h.blade, false, &|u, v| {
        let y = v - 0.5;
        let a = TAU * (k.waves * 0.9 - f * t) + ph;
        let q = at(0.965, y * l * 0.09 * (0.3 + u), 0.03 * l * u * a.sin());
        ([q[0] - l * 0.10 * u * (1.0 - 0.8 * (2.0 * y).powi(2)), q[1], q[2]], 0.9, 0.0)
    });
    for i in 0..k.feelers {
        let s = if i == 0 { -1.0 } else { 1.0 };
        let p = wander(
            at(0.02, 0.0, s * ta * 0.3),
            [1.0, s * 0.6, 0.1],
            l * 0.35,
            12,
            [-1.3, s * 0.3, -0.2],
            0.6,
            q,
        );
        m.tube(&p, &|u| 0.0022 * l * (1.0 - 0.7 * u), 4, h.tip, 1.0, 0.0, &|_, _| 1.0);
    }
    let dots = (0..14)
        .map(|i| {
            let u = 0.13 + 0.058 * i as f32;
            at(u, -0.35 * ha * prof(u), ta * prof(u) * 1.02 * if i % 2 == 0 { 1.0 } else { -1.0 })
        })
        .collect();
    (m, dots)
}
trait Pipe: Sized {
    fn pipe<R>(self, f: impl FnOnce(Self) -> R) -> R {
        f(self)
    }
}
impl<T> Pipe for T {}
#[derive(Clone, Debug)]
pub struct Walker {
    pub len: f32,
    pub wide: f32,
    pub high: f32,
    pub plates: u32,
    pub legs: u32,
    pub leg: f32,
    pub spines: f32,
    pub star: u32,
}
pub fn walker_of(seed: u32, len: f32) -> Walker {
    let mut q = Rand(seed as u64 * 15485863 + 3);
    let q = &mut q;
    let star = if q.u() < 0.35 { 3 + 2 * (q.u() * 2.0) as u32 } else { 0 };
    Walker {
        len,
        wide: if star > 0 { 1.0 } else { r(q, 0.55, 0.9) },
        high: r(q, 0.12, 0.26),
        plates: 6 + (q.u() * 7.0) as u32,
        legs: if star > 0 { star } else { 4 + (q.u() * 5.0) as u32 },
        leg: r(q, 0.45, 0.85),
        spines: if q.u() < 0.35 { r(q, 0.03, 0.08) } else { 0.0 },
        star,
    }
}
pub fn walker(k: &Walker, t: f32, h: Parts, e: f32, q: &mut Rand) -> Mesh {
    let mut m = Mesh::default();
    let l = k.len;
    let (a, b, c) = (0.5 * l, 0.5 * l * k.wide, l * k.high);
    let lift = 0.17 * l * k.leg;
    let nv = sides(b, e, 44).max(8);
    let sd = (q.u() * 1e6) as u32;
    let np = k.plates;
    let skin = |x: f32, y: f32, out: f32| -> V3 {
        let ro = (x * x + y * y).min(1.0);
        let keel =
            0.16 * (-((y.abs() - 0.32) / 0.10).powi(2)).exp() * (1.0 - ro) * (1.0 + 0.5 * (x * 21.0).sin());
        let z = (1.0 - ro.powf(0.9)).max(0.0).powf(0.62) + keel - 0.42 * smooth(0.55, 1.0, ro) * lift / c;
        [
            a * x * (1.0 + out),
            b * y * (1.0 + out),
            lift + c * z * (1.0 + out) + 0.02 * l * grad2(x * 3.0, y * 3.0, sd),
        ]
    };
    if k.star == 0 {
        for i in 0..np {
            let (x0, x1) = (1.0 - 2.0 * i as f32 / np as f32, 1.0 - 2.0 * (i as f32 + 1.28) / np as f32);
            m.sheet(6, nv / 2 + 2, h.stem, false, &|u, v| {
                let x = mix(x0, x1.max(-1.0), u);
                let w = (1.0 - x * x).max(0.0).sqrt();
                let y = (2.0 * v - 1.0) * w;
                let edge = smooth(0.72, 1.0, u);
                (
                    skin(
                        x,
                        y,
                        0.004 + 0.075 * u - 0.030 * edge * edge + 0.007 * (v * 46.0 + i as f32).sin() * u,
                    ),
                    0.0,
                    0.0,
                )
            });
            if k.spines > 0.0 {
                for j in 0..5 {
                    let y = (j as f32 - 2.0) * 0.38 * (1.0 - x1.max(-0.98).powi(2)).max(0.0).sqrt();
                    let p = skin(x1.max(-0.96), y, 0.03);
                    let d = unit([p[0] - 0.4 * a, p[1], p[2] - lift + 0.3 * c]);
                    m.round(
                        &[
                            p,
                            add(p, d, 0.5 * k.spines * l),
                            add(p, add(d, [-0.5, 0.0, 0.1], 0.4), k.spines * l),
                        ],
                        0.012 * l,
                        0.001 * l,
                        sides(0.012 * l, e, 6),
                        h.stem,
                    );
                }
            }
        }
    } else {
        m.sheet(nv / 2, nv, h.stem, true, &|u, v| {
            let an = v * TAU;
            let arm = 1.0 + 0.16 * (k.star as f32 * an).cos();
            let ring = 0.022 * (u * np as f32 * TAU).sin().powi(3);
            (skin(u * arm * an.cos(), u * arm * an.sin(), ring), 0.0, 0.0)
        });
    }
    m.sheet(4, nv, h.blade, true, &|u, v| {
        let an = v * TAU;
        let r = 0.94 * (1.0 - u);
        (
            add(skin(r * an.cos(), r * an.sin(), 0.0), [0.0, 0.0, 0.0], 1.0)
                .pipe(|p| [p[0], p[1], lift - 0.10 * c * (1.0 - r * r)]),
            0.0,
            0.0,
        )
    });
    let beat = 0.9 / l.max(0.05).sqrt();
    let total = if k.star > 0 { k.star * 2 } else { k.legs * 2 };
    for i in 0..total {
        let (hip, out) = if k.star > 0 {
            let an = TAU * i as f32 / total as f32;
            ([0.62 * a * an.cos(), 0.62 * b * an.sin(), lift * 0.8], [an.cos(), an.sin(), 0.0])
        } else {
            let s = if i % 2 == 0 { 1.0 } else { -1.0 };
            let x = mix(0.62, -0.62, (i / 2) as f32 / (k.legs - 1) as f32);
            ([a * x, s * b * 0.60 * (1.0 - x * x * 0.5), lift * 0.8], unit([x * 0.7, s, 0.0]))
        };
        let g = (t * beat + 0.5 * (i % 2) as f32 + 0.17 * (i / 2) as f32).rem_euclid(1.0);
        let stride = 0.22 * l * k.leg;
        let (dx, dz) = if g < 0.66 {
            (0.5 - g / 0.66, 0.0)
        } else {
            let s = (g - 0.66) / 0.34;
            (s - 0.5, (PI * s).sin() * 0.10 * l)
        };
        let reach = 0.40 * l * k.leg * r(q, 0.9, 1.1) + 0.12 * b;
        let foot = [hip[0] + out[0] * reach + dx * stride, hip[1] + out[1] * reach, dz];
        let knee =
            add(add(mix3(hip, foot, 0.42), [0.0, 0.0, 1.0], 0.10 * reach + lift * 0.35), out, 0.05 * l);
        let th = 0.034 * l;
        let mid = mix3(knee, foot, 0.55);
        m.tube(
            &[hip, mix3(hip, knee, 0.5), knee],
            &|u| th * (1.0 - 0.25 * u) * (1.0 + 0.25 * (2.0 * u - 1.0).powi(4)),
            sides(th, e, 9),
            h.stem,
            0.8,
            0.0,
            &|_, _| 1.0,
        );
        m.tube(
            &[knee, add(mid, out, 0.03 * l), foot],
            &|u| th * (0.95 - 0.72 * u) * (1.0 + 0.3 * (1.0 - u).powi(8)),
            sides(th * 0.7, e, 8),
            h.stem,
            1.0,
            0.0,
            &|_, _| 1.0,
        );
        m.ball(knee, [th * 1.12; 3], sides(th, e, 9), h.stem, 0.0);
    }
    if k.star == 0 {
        for s in [-1.0f32, 1.0] {
            blade(
                &mut m,
                [a * 0.86, s * b * 0.20, lift * 0.75],
                [1.0, 0.45 * s, -0.15],
                [0.0; 3],
                l * 0.20,
                l * 0.10,
                0.10,
                0.5,
                h.blade,
                e,
                q,
            );
            for j in 0..4 {
                let c0 = skin(0.93 - 0.02 * j as f32, s * (0.06 + 0.085 * j as f32), -0.01);
                m.ball(c0, [0.007 * l; 3], sides(0.007 * l, e, 6), h.tip, 0.0);
            }
        }
    }
    m
}
pub fn dart(x: f32, h: Parts, e: f32) -> Mesh {
    let mut m = Mesh::default();
    let n = if e < 0.006 {
        14
    } else if e < 0.03 {
        8
    } else {
        4
    };
    let a = TAU * x;
    let bend = |u: f32| 0.05 * (TAU * 0.9 * u - a).sin() * u * u;
    m.sheet(n, (n * 3 / 4).max(4), h.stem, true, &|u, v| {
        let b = v * TAU;
        let p = (PI * u.powf(0.72)).sin().max(0.0).powf(0.75);
        (
            [
                0.5 - u,
                bend(u) + 0.052 * p * b.cos(),
                0.135 * p * b.sin() * if b.sin() < 0.0 { 1.15 } else { 0.9 },
            ],
            0.0,
            0.0,
        )
    });
    for s in [-1.0f32, 1.0] {
        m.sheet((n / 2).max(2), 3, h.blade, false, &|u, v| {
            let r = 0.22 * u;
            let z = 0.75 * u * (a + 0.8 * v - 1.2 * u).sin();
            (
                [
                    0.16 - 0.17 * v - 0.16 * u + 0.05 * u * v,
                    bend(0.4) + s * (0.045 + r * z.cos()),
                    r * z.sin(),
                ],
                0.8,
                0.0,
            )
        });
    }
    m.sheet(3, 3, h.blade, false, &|u, v| {
        (
            [
                -0.44 - 0.17 * u,
                bend(0.94 + 0.2 * u),
                (v - 0.5) * (0.06 + 0.34 * u) * (1.0 - 0.35 * (1.0 - (2.0 * v - 1.0).abs()) * u),
            ],
            0.7,
            0.0,
        )
    });
    if n >= 8 {
        for s in [-1.0f32, 1.0] {
            m.ball([0.37, s * 0.030, 0.025], [0.019, 0.008, 0.019], 7, h.tip, 0.0);
        }
    }
    m
}
pub fn school(count: usize, len: f32, mid: V3, size: V3, head: f32, t: f32, seed: u32) -> Vec<(V3, V3, u32)> {
    let side = (count as f32).cbrt();
    let flow = |p: V3| -> V3 {
        let q = [p[0] * 1.4, p[1] * 1.4, p[2] * 2.0];
        let c = |s: u32, o: f32| grad3(q[0] + o, q[1], q[2] + 0.05 * t, seed ^ s);
        let swirl = 0.55 * c(5, 0.0);
        [(head + swirl).cos() - 0.35 * p[1], (head + swirl).sin() + 0.35 * p[0], 0.40 * c(6, 3.0)]
    };
    let mut v = vec![];
    let n = side.ceil() as i32;
    for k in 0..n {
        for j in 0..n {
            for i in 0..n {
                if v.len() >= count {
                    return v;
                }
                let h = hash(i, j, k, seed);
                let j3 = [frac(h), frac(h.rotate_left(11)), frac(h.rotate_left(21))];
                let u = [
                    ((i as f32 + j3[0]) / n as f32) * 2.0 - 1.0,
                    ((j as f32 + j3[1]) / n as f32) * 2.0 - 1.0,
                    ((k as f32 + j3[2]) / n as f32) * 2.0 - 1.0,
                ];
                let ro = dot(u, u).sqrt();
                if ro > 1.0 + 0.35 * grad3(u[0] * 1.5, u[1] * 1.5, u[2] * 1.5, seed) {
                    continue;
                }
                let d = flow(u);
                let w = [
                    0.18 * grad3(u[0] * 2.0, u[1] * 2.0, 0.2 * t, seed ^ 8),
                    0.18 * grad3(u[0] * 2.0, u[1] * 2.0, 0.2 * t + 7.0, seed ^ 9),
                    0.0,
                ];
                let p = add(
                    [u[0] + w[0], u[1] + w[1], u[2] + 0.35 * grad2(u[0] * 1.3, u[1] * 1.3, seed ^ 10)],
                    [0.0; 3],
                    0.0,
                );
                let _ = len;
                v.push((
                    [mid[0] + size[0] * p[0], mid[1] + size[1] * p[1], mid[2] + size[2] * p[2]],
                    unit(d),
                    h,
                ));
            }
        }
    }
    v
}
pub fn giant(len: f32, t: f32, h: Parts, e: f32, q: &mut Rand) -> (Mesh, Vec<V3>) {
    let mut m = Mesh::default();
    let l = len;
    let n = 44;
    let sd = (q.u() * 1e6) as u32;
    let f = 0.10 * (20.0 / l).powf(0.6);
    let sway = |u: f32| {
        [
            0.0,
            0.020 * l * u * (TAU * (0.6 * u - 0.5 * f * t)).sin(),
            0.035 * l * u * (TAU * (0.8 * u - f * t)).sin(),
        ]
    };
    let prof = |u: f32| {
        0.085
            * l
            * ((u / 0.18).min(1.0) * PI * 0.5).sin().max(0.0).powf(0.45)
            * (1.0 - smooth(0.30, 1.04, u)).powf(0.75).max(0.03)
    };
    let nv = sides(0.08 * l, e, 40).max(12);
    m.sheet(n, nv, h.stem, true, &|u, v| {
        let a = v * TAU;
        let r = prof(u);
        let s = sway(u);
        let groove = 1.0 - 0.025 * smooth(0.0, -0.5, a.sin()) * smooth(0.62, 0.4, u) * (a * 46.0).cos();
        let old = 1.0 + 0.03 * grad3(u * 9.0, a.cos() * 2.0, a.sin() * 2.0, sd);
        (
            [
                l * (0.5 - u) + s[0],
                s[1] + r * a.cos() * 1.22 * groove * old,
                s[2] + r * a.sin() * if a.sin() > 0.0 { 0.62 } else { 0.86 } * groove * old,
            ],
            0.0,
            0.0,
        )
    });
    for i in 0..9 {
        let u0 = 0.23 + 0.062 * i as f32;
        let big = (PI * (0.16 + 0.80 * i as f32 / 8.0)).sin().max(0.0).powf(0.7);
        for s in [-1.0f32, 1.0] {
            let a = TAU * (f * t + 0.105 * i as f32);
            let span = 0.185 * l * big;
            m.sheet(30, 12, h.stem, false, &|x, v| {
                let c = sway(u0);
                let notch = 1.0
                    - 0.10 * smooth(0.45, 1.0, v) * (0.5 + 0.9 * grad2(x * 9.0, i as f32 * 3.7 + s, sd ^ 5));
                let chord = 0.088 * l * (1.0 - 0.40 * x) * (1.0 - x.powi(5)).max(0.0).sqrt() * notch * big;
                let up = 0.52 * (a - 0.9 * x).sin() * x - 0.10;
                let sweep = 0.10 * l * x * x;
                let y = 1.06 * prof(u0) + span * x * up.cos();
                let twist = 0.35 * (a - 0.9 * x + 1.5).sin() * x;
                let w = v - 0.35;
                (
                    [
                        l * (0.5 - u0) - sweep - chord * w,
                        c[1] + s * y,
                        c[2] - 0.15 * prof(u0)
                            + span * x * up.sin()
                            + chord * w * twist
                            + 0.011 * l * (1.0 - x) * (1.0 - (2.0 * v - 1.0).powi(2)).max(0.0),
                    ],
                    0.12,
                    0.0,
                )
            });
            m.sheet(30, 12, h.stem, false, &|x, v| {
                let c = sway(u0);
                let notch = 1.0
                    - 0.10 * smooth(0.45, 1.0, v) * (0.5 + 0.9 * grad2(x * 9.0, i as f32 * 3.7 + s, sd ^ 5));
                let chord = 0.088 * l * (1.0 - 0.40 * x) * (1.0 - x.powi(5)).max(0.0).sqrt() * notch * big;
                let up = 0.52 * (a - 0.9 * x).sin() * x - 0.10;
                let sweep = 0.10 * l * x * x;
                let y = 1.06 * prof(u0) + span * x * up.cos();
                let twist = 0.35 * (a - 0.9 * x + 1.5).sin() * x;
                let w = v - 0.35;
                (
                    [
                        l * (0.5 - u0) - sweep - chord * w,
                        c[1] + s * y,
                        c[2] - 0.15 * prof(u0) + span * x * up.sin() + chord * w * twist
                            - 0.007 * l * (1.0 - x) * (1.0 - (2.0 * v - 1.0).powi(2)).max(0.0),
                    ],
                    0.12,
                    0.0,
                )
            });
        }
    }
    for i in 0..26 {
        let a = TAU * i as f32 / 26.0;
        let p: Vec<V3> = (0..=12)
            .map(|j| {
                let x = j as f32 / 12.0;
                let long = 0.80 + 0.45 * frac(hash(i, 3, 1, sd)) - 0.35 * a.sin().max(0.0);
                let r = prof(0.07) * (0.80 + 0.95 * (x * 1.9).sin() * 0.62);
                [l * (0.450 + 0.090 * x * long), r * a.cos() * 1.3, r * a.sin() * 0.85 - 0.020 * l * x * x]
            })
            .collect();
        m.tube(
            &p,
            &|u| 0.0030 * l * (1.0 - 0.85 * u),
            sides(0.004 * l, e, 7),
            h.stem,
            1.0,
            0.0,
            &|_, _| 1.0,
        );
        let b = a + TAU / 26.0;
        let deep = 0.55 + 0.25 * frac(hash(i, 5, 1, sd));
        m.sheet(10, 4, h.blade, false, &|u, v| {
            let x = u * deep * (1.0 - 0.35 * (2.0 * v - 1.0).abs().mul_add(-1.0, 1.0));
            let r = prof(0.07) * (0.80 + 0.95 * (x * 1.9).sin() * 0.62);
            let w = mix(a, b, v);
            (
                [l * (0.450 + 0.080 * x), r * 1.3 * w.cos(), r * 0.85 * w.sin() - 0.020 * l * x * x],
                0.7,
                0.0,
            )
        });
    }
    for s in [-1.0f32, 1.0] {
        m.sheet(10, 6, h.stem, false, &|u, v| {
            let c = sway(1.0);
            let y = u * 0.13 * l;
            (
                [
                    -0.49 * l - 0.10 * l * u * u - 0.055 * l * (v - 0.2) * (1.0 - 0.6 * u),
                    c[1] + s * y,
                    c[2] + 0.05 * l * u * (TAU * (0.95 - f * t)).sin(),
                ],
                0.1,
                0.0,
            )
        });
    }
    let dots = (0..30)
        .map(|i| {
            let u = 0.14 + 0.024 * i as f32;
            let s = sway(u);
            [
                l * (0.5 - u),
                s[1] + 1.1 * prof(u) * if i % 2 == 0 { 0.93 } else { -0.93 },
                s[2] - 0.30 * prof(u),
            ]
        })
        .collect();
    (m, dots)
}

pub fn run(u: f32, t: f32, every: f32) -> f32 {
    let x = (t / every).rem_euclid(1.0) * 2.2 - u;
    if x < 0.0 {
        0.0
    } else {
        (x * 14.0).min(1.0) * (-x * 5.5).exp()
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn speeds_are_those_of_real_swimmers() {
        let (u, f, _) = cruise(0.25, 1.1e-6);
        assert!(u > 0.2 && u < 2.0 && f > 2.0 && f < 12.0, "{u} {f}");
        let (u, f, a) = cruise(20.0, 1.1e-6);
        assert!(u > 0.8 && u < 8.0 && f < 1.0, "{u} {f}");
        let st = a * f / u;
        assert!(st > 0.15 && st < 0.5, "Strouhal {st}");
    }
    #[test]
    fn a_pulse_rests() {
        assert!(pulse(0.22) > 0.99 && pulse(0.75) == 0.0 && pulse(0.0) == 0.0);
        assert!((pulse(0.21999) - pulse(0.22001)).abs() < 1e-2);
    }
    #[test]
    fn bodies_are_sound_and_repeat() {
        let h = Parts::default();
        for s in 0..6 {
            let f = |t| {
                (
                    bell(&bell_of(s, 0.4), t, [0.0; 3], h, 0.003, &mut Rand(3)).p,
                    ribbon(&ribbon_of(s, 1.4), t, h, 0.004, &mut Rand(3)).0.p,
                    walker(&walker_of(s, 0.3), t, h, 0.002, &mut Rand(3)).p,
                )
            };
            let (a, b) = (f(0.4), f(0.4));
            assert_eq!(a, b);
            assert!(
                a.0.iter().chain(&a.1).chain(&a.2).all(|p| p.iter().all(|x| x.is_finite() && x.abs() < 6.0)),
                "{s}"
            );
        }
        let g = giant(40.0, 3.0, h, 0.1, &mut Rand(1));
        assert!(g.0.p.iter().all(|p| p.iter().all(|x| x.abs() < 40.0)));
    }
    #[test]
    fn a_school_does_not_jump() {
        let a = school(400, 0.1, [0.0; 3], [2.0, 2.0, 1.0], 0.3, 1.0, 5);
        let b = school(400, 0.1, [0.0; 3], [2.0, 2.0, 1.0], 0.3, 1.04, 5);
        assert_eq!(a.len(), b.len());
        for (x, y) in a.iter().zip(&b) {
            let d = add(x.0, y.0, -1.0);
            assert!(dot(d, d).sqrt() < 0.06);
        }
    }
    #[test]
    fn flashes_run_and_die() {
        assert_eq!(run(0.9, 0.1, 4.0), 0.0);
        assert!(run(0.0, 0.2, 4.0) > run(0.0, 1.8, 4.0));
    }
}
