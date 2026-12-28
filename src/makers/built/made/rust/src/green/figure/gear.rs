use super::{
    figure::{Dress, Hat, Look, Person, Skin},
    math::*,
    mats::K,
    mesh::Mesh,
    paint::{with, P},
};
use crate::body::{bones::Fr, vector::V as V32, Body};
const W: K = K::WHITE;
fn up(p: V32) -> V {
    v(p.0 as f64, p.1 as f64, p.2 as f64)
}

pub fn eye(m: &mut Mesh, c: V, g: V, r: f64, ang: f64) {
    let t = T::new(M::look(g, v(0., 0., 1.)), c);
    let arc = |a: f64, b: f64, n: usize, r: f64| -> Vec<(f64, f64)> {
        (0..=n)
            .map(|i| {
                let x = mix(a, b, i as f64 / n as f64);
                (r * x.sin(), r * x.cos())
            })
            .collect()
    };
    with(m, P::PUPIL, |m| m.turned(&t, &arc(ang, 0.0, 8, r * 1.006), 56, 0.0, TAU, 1.0, W));
    with(m, P::PUPIL, |m| {
        m.turned(
            &t,
            &[(r * 1.0 * (ang + 0.012).sin(), r * (ang + 0.012).cos()), (r * 1.006 * ang.sin(), r * 1.006 * ang.cos())],
            56,
            0.0,
            TAU,
            0.2,
            W,
        )
    });
    with(m, P::WHITE_EYE, |m| m.turned(&t, &arc(PI, ang, 40, r), 56, 0.0, TAU, 1.0, W));
}
pub fn lash(m: &mut Mesh, a: V, b: V, p: P) {
    with(m, p, |m| m.cone(a, b, 0.0022, 0.0006, 8, true, W))
}
pub fn glasses(m: &mut Mesh, rims: &[(V, V, f64)], ears: &[V; 2]) {
    with(m, P::BRASS, |m| {
        for (c, n, r) in rims {
            m.torus(&T::new(M::look(*n, v(0., 0., 1.)), *c), *r, 0.0032, 48, 10, W)
        }
        let (a, b) = (rims[0], rims[1]);
        let d = (b.0 - a.0).norm();
        m.rod(a.0 + d * a.2, b.0 - d * b.2, 0.003, 10, W);
        for i in 0..2 {
            let (c, _, r) = rims[i];
            let d = if i == 0 { -d } else { d };
            m.rod(c + d * r, ears[i], 0.0026, 10, W)
        }
    })
}
fn frame_of(f: &Fr) -> T {
    T::new(M(up(f.f), up(f.o), up(f.a)), up(f.p))
}
pub fn collar(m: &mut Mesh, b: &Body, fr: &[Fr], who: &Person, _l: &Look) {
    let t = frame_of(&fr[b.bones.get("neck")]);
    let z = 0.004;
    with(m, P::TIN, |m| {
        m.turned(
            &t,
            &[
                (0.128, z - 0.022),
                (0.158, z - 0.018),
                (0.170, z - 0.004),
                (0.170, z + 0.012),
                (0.158, z + 0.018),
                (0.136, z + 0.016),
                (0.128, z - 0.022),
            ],
            72,
            0.0,
            TAU,
            0.7,
            W,
        )
    });
    with(m, P::BRASS, |m| {
        for i in 0..4 {
            let a = PI * (0.25 + 0.5 * i as f64);
            let q = T::new(M::rot(v(0., 0., 1.), a), v(a.cos() * 0.168, a.sin() * 0.168, z));
            m.block(&t.then(&q), v(0.018, 0.028, 0.030), 0.004, W)
        }
    });
    let _ = who;
    let c = frame_of(&fr[b.bones.get("chest")]);
    let q = c.then(&T::new(M::look(v(1., 0., 0.05), v(0., 0., 1.)), v(0.112, -0.045, 0.125)));
    with(m, P::BRASS, |m| m.turned(&q, &[(0.024, -0.03), (0.024, 0.004), (0.021, 0.006), (0.021, 0.002)], 40, 0.0, TAU, 0.4, W));
    with(m, P::CHALK, |m| m.turned(&q, &[(0.0215, 0.0025), (0.0, 0.0025)], 40, 0.0, TAU, 0.4, W));
    with(m, P::PUPIL, |m| {
        m.slab(&q.then(&T::new(M::rot(v(0., 0., 1.), 0.7), v(0.004, 0.004, 0.0035))), v(0.018, 0.002, 0.001), W)
    });
    let p: Vec<V> = (0..=22)
        .map(|i| {
            let k = i as f64 / 22.0;
            let a = -0.42 - 2.3 * k;
            c.ap(v(
                (0.122 + 0.03 * (PI * k).sin()) * a.cos(),
                (0.142 + 0.03 * (PI * k).sin()) * a.sin(),
                0.112 - 0.05 * (PI * k).sin(),
            ))
        })
        .collect();
    with(m, P::STRAP, |m| {
        for i in 0..22 {
            m.tube(p[i], p[i + 1], 0.0095, 14, W);
            let d = p[i + 1] - p[i];
            m.torus(&T::new(M::look(d, v(0., 0., 1.)), p[i]), 0.0095, 0.0028, 14, 6, W)
        }
    });
}
pub fn pack(m: &mut Mesh, b: &Body, fr: &[Fr], who: &Person) {
    let c = frame_of(&fr[b.bones.get("chest")]);
    let mut r = R::new(who.seed, 77);
    let at = |x: f64, y: f64, z: f64| c.then(&T::at(v(x, y, z)));
    with(m, who.trim, |m| m.block(&at(-0.150, 0.0, 0.085), v(0.085, 0.205, 0.215), 0.022, W));
    with(m, P::STRAP, |m| {
        for z in [0.035, 0.135] {
            m.block(&at(-0.150, 0.0, z), v(0.092, 0.212, 0.014), 0.003, W)
        }
    });
    for y in [-0.052, 0.052] {
        let t = at(-0.222, y, -0.02);
        with(m, P::TIN, |m| {
            m.turned(
                &t,
                &[
                    (0.0, 0.0),
                    (0.040, 0.0),
                    (0.042, 0.004),
                    (0.040, 0.008),
                    (0.040, 0.150),
                    (0.042, 0.154),
                    (0.040, 0.158),
                    (0.0, 0.156),
                ],
                36,
                0.0,
                TAU,
                0.5,
                W,
            );
            m.rod(t.ap(v(0., 0., 0.15)), t.ap(v(0.02, 0., 0.185)), 0.006, 10, W)
        });
        let p = [P::BRICKC, P::CREAMC, P::TEALC, P::LEMON][r.i(4)];
        with(m, p, |m| m.turned(&t, &[(0.0406, 0.03), (0.0406, 0.12)], 36, 0.0, TAU, 0.5, W))
    }
    with(m, P::BLUEC, |m| {
        let a = c.ap(v(-0.150, -0.125, 0.222));
        let e = c.ap(v(-0.150, 0.125, 0.222));
        m.rod(a, e, 0.034, 28, W)
    });
    let foot = c.ap(v(-0.165, 0.085, 0.24));
    let top = c.ap(v(-0.18, 0.10, 0.46));
    with(m, P::TIN, |m| {
        m.rod(foot, top, 0.0035, 8, W);
        let t = T::new(M::look(top - foot, v(1., 0., 0.)), top);
        for i in 0..5 {
            let a = PI * i as f64 / 5.0;
            let q: Vec<V> = (0..=16)
                .map(|k| {
                    let x = TAU * k as f64 / 16.0;
                    let w = 0.026 * x.sin();
                    t.ap(v(w * a.cos(), w * a.sin(), 0.045 * (1.0 - x.cos())))
                })
                .collect();
            m.sweep(&q, 0.0013, 6, W)
        }
    });
}
pub fn hat(m: &mut Mesh, h: Hat, head: &T, neck: &T, len: f64) {
    match h {
        Hat::None => {}
        Hat::Bowl => {
            let (rx, rz, z0) = (0.238, 0.262, len * 0.5 + 0.030);
            let a0 = (0.160f64 / rx).asin();
            let p: Vec<(f64, f64)> = (0..=48)
                .map(|i| {
                    let a = mix(a0, PI, i as f64 / 48.0);
                    (rx * a.sin().max(0.0), z0 - rz * a.cos())
                })
                .collect();
            let off = p[0].1 - 0.012;
            let p: Vec<(f64, f64)> = p.into_iter().map(|q| (q.0, q.1 - off)).collect();
            with(m, P::JAR, |m| m.turned(neck, &p, 110, 0.0, TAU, 1.0, W))
        }
        Hat::Hard => {
            let t = head.then(&T::new(M::rot(v(0.3, 1., 0.), 0.07), v(0.0, 0.0, len * 0.80)));
            let s = T::new(M(t.m.0 * 1.0, t.m.1 * 1.13, t.m.2), t.p);
            let mut p: Vec<(f64, f64)> = vec![(0.150, -0.004), (0.176, -0.008), (0.180, -0.003), (0.176, 0.002), (0.158, 0.008)];
            for i in 0..=20 {
                let a = PI * 0.5 * i as f64 / 20.0;
                p.push((0.156 * a.cos(), 0.012 + 0.118 * a.sin()))
            }
            with(m, P::LEMON, |m| {
                m.turned(&s, &p, 72, 0.0, TAU, 0.7, W);
                m.turned(&s, &[(0.150, -0.004), (0.150, 0.03), (0.10, 0.10), (0.0, 0.118)], 72, 0.0, TAU, 0.7, W);
                for y in [-0.05, 0.0, 0.05] {
                    let q: Vec<V> = (0..=20)
                        .map(|i| {
                            let a = PI * i as f64 / 20.0;
                            let k = (1.0 - (y / 0.156f64).powi(2)).sqrt();
                            s.ap(v(0.156 * k * a.cos(), y, 0.012 + 0.120 * k * a.sin()))
                        })
                        .collect();
                    m.sweep(&q, 0.0055, 10, W)
                }
            });
            with(m, P::TAPE, |m| {
                let q = s.then(&T::new(M::look(v(1., 0., 0.35), v(0., 0., 1.)), v(0.151, 0.030, 0.052)));
                m.slab(&q, v(0.030, 0.050, 0.006), W)
            })
        }
        Hat::Colander => {
            let c = len as f32 * 0.74;
            let e = V32(0.166, 0.190, 0.150);
            let f = move |p: V32| {
                let q = V32(p.0 / e.0, p.1 / e.1, (p.2 - c) / e.2);
                let l = q.len();
                let shell = ((l - 1.0) * 0.155).abs() - 0.0016;
                let el = (q.2 / l.max(1e-6)).asin();
                let row = (el / 0.135).round();
                let n = (el.cos() * 40.0).round().max(1.0);
                let az = q.1.atan2(q.0) + row * 0.08;
                let da = (az / 6.2831853 * n - (az / 6.2831853 * n).round()) * 6.2831853 / n * el.cos();
                let hole = ((da * da + (el - row * 0.135).powi(2)).sqrt()) * 0.165 - 0.0052;
                let hole = if (row as i32).rem_euclid(4) == 0 && row > 0.0 { 1.0 } else { hole };
                shell.max(-hole).max(c - 0.004 - p.2)
            };
            let t = *head;
            Skin::grow(&f, V32(-0.19, -0.21, c - 0.01), V32(0.19, 0.21, c + 0.17), 0.0019, P::TIN).into(
                m,
                &move |p| t.ap(up(p)),
                false,
            );
            with(m, P::TIN, |m| {
                let ring: Vec<V> = (0..=72)
                    .map(|i| {
                        let a = TAU * i as f64 / 72.0;
                        head.ap(v(0.169 * a.cos(), 0.193 * a.sin(), c as f64))
                    })
                    .collect();
                m.sweep(&ring, 0.0042, 10, W);
                for s in [-1.0, 1.0] {
                    let q: Vec<V> = (0..=16)
                        .map(|i| {
                            let a = PI * i as f64 / 16.0;
                            head.ap(v(0.045 * a.cos(), s * (0.192 + 0.034 * a.sin()), c as f64 + 0.004))
                        })
                        .collect();
                    m.sweep(&q, 0.0045, 10, W)
                }
            })
        }
    }
}
