use super::{
    grow::*,
    kit::*,
    math::*,
    mats::*,
    mesh::*,
    parts::{self, Hand},
    record::{Rec, J},
    size::*,
};
pub fn rover(j: &J, r: &Rec) -> Craft {
    let mut c = Craft { id: r.id.clone(), ..Default::default() };
    let level = j.n("craft.level", j.n("when", 1971.0));
    let st = style(j, r, level);
    let hd = Hand::of(r);
    let w = World::of(j);
    let load = j.n("need.load", 100.0);
    let crew = if j.get("need.crew").is_some() { r.crew } else { 0.0 };
    let shut = j.n("craft.closed", 0.0) > 0.0;
    let all = (load + crew * (r.raw.n("need.each", 180.0)).min(300.0) + if shut { crew * 900.0 } else { 0.0 }) * 1.45 + 90.0;
    let n = j.n("craft.wheels", if crew > 0.0 && !shut { 4.0 } else { 6.0 }) as usize;
    let pair = n / 2;
    let bear = j.n("place.bears", 4500.0);
    let area = all * w.g / n as f64 / bear;
    let rad = (j.n("need.stone", 0.35) * 1.15).max((area / 0.35).sqrt() * 0.55).max(0.1);
    let wide = (area / (rad * 0.75)).clamp(rad * 0.45, rad * 1.1);
    let len = (rad * 2.35 * (pair as f64 - 1.0)).max(if crew > 0.0 { r.height * 1.35 } else { rad * 3.0 });
    let half = (len * 0.36).max(rad * 1.3).max(if crew > 1.0 { r.height * 0.50 } else { 0.0 });
    let clear = rad * 1.25;
    let mut m = Mesh::new();
    c.fact("mass", all);
    c.fact("wheel", rad);
    c.fact("bearing", all * w.g / n as f64 / (wide * rad * 0.75));
    for s in [-1.0, 1.0] {
        for i in 0..pair {
            let y = len * (i as f64 / (pair as f64 - 1.0) - 0.5);
            let p = v(s * (half + wide * 0.5), y, rad);
            let t = T::new(M::look(v(s, 0., 0.), v(0., 0., 1.)), p);
            let mesh_ = level < 2030.0 && w.air < 0.01;
            if mesh_ {
                let ns = 46;
                for e in 0..ns {
                    for sg in [-1.0, 1.0] {
                        let q: Vec<V> = (0..=6)
                            .map(|k| {
                                let u = k as f64 / 6.0;
                                let a = TAU * e as f64 / ns as f64 + sg * u * 0.5;
                                let rr = rad * (1.0 - 0.10 * (2.0 * u - 1.0).powi(2));
                                t.ap(round(a) * rr + v(0., 0., (u - 0.5) * wide))
                            })
                            .collect();
                        for w in q.windows(2) {
                            m.tube(w[0], w[1], rad * 0.008, 4, K::STEEL)
                        }
                    }
                }
                for e in 0..18 {
                    let a = TAU * e as f64 / 18.0;
                    for sg in [-1.0, 1.0] {
                        m.slab(
                            &t.then(&T::new(
                                M::look(round(a), v(0., 0.5 * sg, 1.0)),
                                round(a) * (rad * 1.002) + v(0., 0., sg * wide * 0.2),
                            )),
                            v(wide * 0.40, rad * 0.07, rad * 0.012),
                            K::TITAN,
                        )
                    }
                }
            } else {
                m.turned(
                    &t,
                    &[
                        (rad * 0.86, -wide * 0.5),
                        (rad, -wide * 0.42),
                        (rad * 1.01, 0.0),
                        (rad, wide * 0.42),
                        (rad * 0.86, wide * 0.5),
                    ],
                    64,
                    0.0,
                    TAU,
                    0.6,
                    if native(&st) { K::ALU } else { st.frame },
                );
                for e in 0..24 {
                    let a = TAU * e as f64 / 24.0;
                    m.beam(
                        t.ap(round(a) * (rad * 1.012) + v(0., 0., -wide * 0.42)),
                        t.ap(round(a + 0.08) * (rad * 1.012) + v(0., 0., wide * 0.42)),
                        rad * 0.03,
                        rad * 0.05,
                        t.m.ap(round(a)),
                        if native(&st) { K::ALU } else { st.skirt },
                    )
                }
            }
            m.rod(t.ap(v(0., 0., -wide * 0.38)), t.ap(v(0., 0., wide * 0.20)), rad * 0.30, 28, K::TITAN);
            for e in 0..6 {
                let a = TAU * e as f64 / 6.0;
                m.tube(t.ap(round(a) * rad * 0.28), t.ap(round(a + 0.35) * rad * 0.93), rad * 0.022, 8, K::TITAN)
            }
            let hub = p - v(s * wide * 0.42, 0., 0.);
            if n >= 6 {
                let bog = v(s * half * 0.88, len * if i == 0 { -0.18 } else { 0.10 }, clear + rad * 0.75);
                let kn = v(hub.0 - s * 0.05, hub.1, rad * 1.75);
                m.rod(hub, kn, rad * 0.10, 12, K::TITAN);
                m.sweep(&[kn, kn.mix(bog, 0.6) + v(0., 0., rad * 0.35), bog], rad * 0.10, 12, K::TITAN)
            } else {
                let b = v(s * half * 0.45, y * 0.86, clear + rad * 0.30);
                m.rod(hub, b, rad * 0.06, 10, K::ALU);
                m.rod(hub + v(0., 0., rad * 0.32), b + v(0., 0., rad * 0.22), rad * 0.05, 10, K::ALU);
                m.turned(
                    &T::new(M::ONE, v(p.0, p.1, rad)),
                    &(0..=8)
                        .map(|k| {
                            let _ = k;
                            (0.0, 0.0)
                        })
                        .collect::<Vec<_>>(),
                    4,
                    0.0,
                    0.1,
                    0.1,
                    K::ALU,
                )
            }
        }
        if n < 6 {
            for i in 0..pair {
                let y = len * (i as f64 / (pair as f64 - 1.0) - 0.5);
                let g: Vec<Vec<V>> = (0..=14)
                    .map(|k| {
                        let a = PI * (0.12 + 0.76 * k as f64 / 14.0);
                        [-0.62, 0.62]
                            .iter()
                            .map(|e| v(s * (half + wide * 0.5 + e * wide), y + rad * 1.18 * a.cos(), rad + rad * 1.18 * a.sin()))
                            .collect()
                    })
                    .collect();
                loft(&mut m, &T::ONE, &g, false, 1.0, &|_, _| Some(K::KAPTON))
            }
        }
    }
    let zf = clear + rad * 0.45;
    m.block(&tt(v(0., 0., zf)), v(half * 1.55, len * 1.12, rad * 0.28), 0.02, K::ALU);
    let mut rr = R::new(r.seed, 1);
    if shut {
        let rc = (r.height * 0.72).max(half * 0.95);
        let l = (crew * 1.6 + 1.8).max(rc * 2.0);
        let t = T::new(M::look(v(0., 1., 0.), v(0., 0., 1.)), v(0., -l * 0.5, zf + rc * 1.02));
        m.turned(
            &t,
            &[
                (rc * 0.30, 0.0),
                (rc * 0.72, rc * 0.14),
                (rc * 0.96, rc * 0.44),
                (rc, rc * 0.7),
                (rc, l - rc * 0.5),
                (rc * 0.8, l - 0.1),
                (rc * 0.3, l),
            ],
            80,
            0.0,
            TAU,
            0.7,
            if native(&st) { K::WHITE } else { st.nose },
        );
        if st.eyes {
            let o = 0.012;
            for k in 0..3 {
                let a0 = PI * 0.5 + (k as f64 - 1.5) * 0.62 + 0.03;
                m.turned(
                    &t,
                    &[(rc * 0.76 + o, rc * 0.17), (rc * 0.93 + o, rc * 0.40), (rc * 0.985 + o, rc * 0.58)],
                    14,
                    PI + a0,
                    PI + a0 + 0.56,
                    0.8,
                    K::DARK,
                )
            }
        }
        for s in [-1.0, 1.0] {
            parts::rail(&mut m, &T::ONE, v(s * rc, -l * 0.2, zf + rc), v(s * rc, l * 0.2, zf + rc), v(s, 0., 0.), &hd)
        }
        parts::port(&mut m, &T::new(M::look(v(0., 1., 0.), v(0., 0., 1.)), v(0., l * 0.5 + 0.1, zf + rc)), rc * 0.6, &hd, false);
        m.block(&tt(v(0., l * 0.1, zf + rc * 2.02)), v(rc * 1.3, l * 0.5, 0.06), 0.01, K::CELL)
    } else if crew > 0.0 {
        for i in 0..crew as usize {
            let x = (i as f64 - (crew - 1.0) * 0.5) * r.height * 0.42;
            let sw = r.height * 0.30;
            if r.plan != "two" {
                m.turned(
                    &tt(v(x, 0.12, zf + 0.10)),
                    &[(sw * 0.35, 0.0), (sw * 0.28, 0.18), (sw * 0.72, 0.30), (sw * 0.78, 0.36), (sw * 0.5, 0.40), (0.0, 0.33)],
                    40,
                    0.0,
                    TAU,
                    0.8,
                    if native(&st) { K::KAPTON } else { K::SHELL },
                );
                continue;
            }
            m.block(&tt(v(x, 0.08, zf + 0.30)), v(sw, sw * 1.0, 0.05), 0.02, K::KAPTON);
            m.block(
                &T::new(M::rot(v(1., 0., 0.), -0.25), v(x, 0.08 + sw * 0.6, zf + 0.30 + sw * 0.7)),
                v(sw, 0.04, sw * 1.3),
                0.02,
                K::KAPTON,
            );
            for (dx, dy) in [(-1., -1.), (1., -1.), (-1., 1.), (1., 1.)] {
                m.rod(
                    v(x + dx * sw * 0.42, 0.08 + dy * sw * 0.42, zf),
                    v(x + dx * sw * 0.42, 0.08 + dy * sw * 0.42, zf + 0.29),
                    0.014,
                    8,
                    K::ALU,
                )
            }
        }
        m.block(&T::new(M::rot(v(1., 0., 0.), -0.5), v(0., -len * 0.24, zf + 0.52)), v(0.42, 0.30, 0.24), 0.02, K::DARK);
        m.rod(v(0., 0.0, zf), v(0., -0.06, zf + 0.52), 0.02, 8, K::ALU);
        for i in 0..4 {
            parts::bx(
                &mut m,
                &tt(v((i % 2) as f64 * half * 0.7 - half * 0.35, len * 0.44 - 0.02, zf + 0.22 + (i / 2) as f64 * 0.30)),
                v(half * 0.62, 0.36, 0.26),
                &mut rr,
                &hd,
            )
        }
    } else {
        parts::bx(&mut m, &tt(v(0., 0., zf + rad * 0.55)), v(half * 1.25, len * 0.72, rad * 0.9), &mut rr, &hd);
        m.block(&tt(v(0., len * 0.10, zf + rad * 1.05)), v(half * 2.0, len * 0.8, 0.02), 0.004, K::CELL);
        let b = v(half * 0.4, -len * 0.34, zf + rad * 1.0);
        let hh = r.height.max(1.0) * 0.62;
        m.rod(b, b + v(0., 0., hh), 0.024 + rad * 0.05, 14, K::WHITE);
        m.block(&tt(b + v(0., -0.04, hh + rad * 0.18)), v(rad * 1.4, rad * 0.45, rad * 0.42), 0.02, K::WHITE);
        if st.eyes {
            for s in [-1.0, 1.0] {
                m.turned(
                    &face(b + v(s * rad * 0.45, -0.04 - rad * 0.23, hh + rad * 0.18), v(0., -1., 0.), v(0., 0., 1.)),
                    &[(0.0, 0.03), (rad * 0.11, 0.03), (rad * 0.13, 0.0)],
                    20,
                    0.0,
                    TAU,
                    0.4,
                    K::DARK,
                )
            }
        }
        parts::arm(
            &mut m,
            &[
                v(-half * 0.5, -len * 0.40, zf + rad * 0.5),
                v(-half * 0.9, -len * 0.75, zf + rad * 1.3),
                v(-half * 0.3, -len * 1.0, zf + rad * 0.3),
            ],
            rad * 0.10,
        )
    }
    parts::dish(
        &mut m,
        &face(v(half * 1.0, -len * 0.56, zf + r.height.min(1.8) * 0.85), v(0.35, 0.25, 0.9), v(1., 0., 0.)),
        0.42 * (r.height / 1.7).max(0.5),
    );
    m.rod(v(half * 1.0, -len * 0.56, zf), v(half * 1.0, -len * 0.56, zf + r.height.min(1.8) * 0.72), 0.014, 8, K::ALU);
    c.wide = half + wide;
    c.tall = zf + r.height;
    c.piece("rover", m, Wear { age: j.n("state.age", 0.0), ..CLEAN });
    c
}
pub fn native(st: &Style) -> bool {
    st.join == "bolt" || st.join == "weld"
}
pub fn tug(j: &J, r: &Rec) -> Craft {
    let mut c = Craft { id: r.id.clone(), ..Default::default() };
    let level = j.n("craft.level", j.n("when", 2035.0));
    let st = style(j, r, level);
    let hd = Hand::of(r);
    let t = tech(level);
    let b = burn(&j.s("craft.fuel.0", "storable"));
    let f = fuel(b);
    let load = j.n("need.load", 2e4);
    let dv = j.n("need.speed", 600.0);
    let ve = f.vac * G0 * t.isp;
    let k = super::det::exp(dv / ve);
    let own = 1800.0 * t.hull + if j.get("need.crew").is_some() { r.crew * 1400.0 } else { 0.0 };
    let prop = (load + own) * (k - 1.0) / (1.0 - 0.10 * (k - 1.0));
    let push = (load + own + prop) * 0.02 * G0;
    c.fact("mass", own + prop * 1.10);
    c.fact("fuel", prop);
    c.fact("thrust", push);
    let n = st.sym.max(3);
    let (vf, vo) = (prop * f.part / f.rf, prop * (1.0 - f.part) / f.ro);
    let rt = pow3(3.0 * (vf.max(vo)) / (4.0 * PI * (n as f64 / 2.0)));
    let mut m = Mesh::new();
    let core = rt * 1.05 + 0.25;
    let l = rt * 2.3;
    let (re, rb) = bell(push / 2.0, t.pc.min(1e7), 120.0);
    for s in [-1.0, 1.0] {
        let e = tt(v(s * re * 1.3, 0., -re * 2.4));
        engine(&mut m, &e, re, rb, b, level, &st, 1);
        c.fires.push(Fire {
            p: e.p,
            dir: v(0., 0., -1.),
            re,
            burn: b,
            thrust: push / 2.0,
            piece: 0,
            stage: 0,
            eps: 120.0,
            pc: 7e6,
            small: false,
        })
    }
    m.turned(
        &T::ONE,
        &[(0.0, 0.0), (core * 0.62, 0.0), (core * 0.62, l), (0.0, l)],
        48,
        0.0,
        TAU,
        0.3,
        if native(&st) { K::FOIL } else { st.skirt },
    );
    for i in 0..n {
        let a = TAU * i as f64 / n as f64;
        let p = round(a) * (core * 0.62 + rt) + v(0., 0., l * 0.5);
        if native(&st) {
            m.ball(&tt(p), rt, 48, if i % 2 == 0 { K::FOIL } else { K::TITAN })
        } else {
            m.ball(&tt(p), rt, 48, st.tank)
        }
        for z in [0.05, 0.95] {
            m.torus(&tt(v(0., 0., l * z)), core * 0.62 + rt * 1.2, 0.05, 72, 8, st.frame);
            m.rod(
                round(a + PI / n as f64) * core * 0.6 + v(0., 0., l * z),
                round(a + PI / n as f64) * (core * 0.62 + rt * 1.2) + v(0., 0., l * z),
                0.04,
                8,
                st.frame,
            )
        }
        let q = round(a + PI / n as f64) * (core * 0.62 + rt * 1.2);
        m.rod(q + v(0., 0., l * 0.05), q + v(0., 0., l * 0.95), 0.045, 10, st.frame);
        quad(
            &mut m,
            &face(q + round(a + PI / n as f64) * 0.05 + v(0., 0., l * 0.5), round(a + PI / n as f64), v(0., 0., 1.)),
            0.5,
            st.nose,
        )
    }
    let rr = core * 0.62 + rt * 1.2;
    let mut top = l;
    if j.get("need.crew").is_some() && r.crew > 0.0 {
        let rc = (r.height * 0.75).max(rr * 0.6);
        m.turned(
            &tt(v(0., 0., l)),
            &[(rc * 0.9, 0.0), (rc, rc * 0.2), (rc, rc * 1.3), (rc * 0.75, rc * 1.75), (rc * 0.4, rc * 1.85)],
            72,
            0.0,
            TAU,
            0.6,
            if native(&st) { K::WHITE } else { st.nose },
        );
        if st.eyes {
            for i in 0..5 {
                let a = -PI * 0.5 + (i as f64 - 2.0) * 0.5;
                let n = (round(a) + v(0., 0., 0.15)).norm();
                let f = face(round(a) * (rc * 1.005) + v(0., 0., l + rc * 1.0), n, v(0., 0., 1.));
                m.block(&f, v(rc * 0.45, rc * 0.40, 0.06), 0.02, K::DARK)
            }
        }
        top = l + rc * 1.85
    }
    parts::port(&mut m, &tt(v(0., 0., top + 0.15)), (0.4 * rr).clamp(0.4, 0.9), &hd, false);
    for s in [-1.0, 1.0] {
        parts::arm(
            &mut m,
            &[v(s * rr * 0.9, 0., l), v(s * rr * 1.7, -rr * 0.4, l + rr * 0.8), v(s * rr * 0.9, -rr * 0.5, l + rr * 1.9)],
            0.09,
        );
        let e = v(s * (rr + 0.1), 0., l * 0.3);
        m.rod(e, e + v(s * 0.6, 0., 0.), 0.05, 10, K::ALU);
        for i in 0..3 {
            m.block(&tt(e + v(s * (0.6 + 0.95 + i as f64 * 1.95), 0., 0.)), v(1.9, 0.03, 1.7), 0.004, K::CELL)
        }
    }
    for i in 0..6 {
        m.beam(
            round(TAU * i as f64 / 6.0) * rr + v(0., 0., l * 1.02),
            round(TAU * (i as f64 + 0.5) / 6.0) * rr + v(0., 0., l * 1.02),
            0.2,
            0.08,
            v(0., 0., 1.),
            K::YELLOW,
        )
    }
    c.lamps.push((v(rr * 0.8, -rr * 0.4, l + 0.2), 0.08, 3.0, 5000.0));
    c.tall = top + rr * 1.4;
    c.wide = rr + 6.0;
    c.piece("tug", m, Wear { age: j.n("state.age", 0.0), ..CLEAN });
    c
}
