pub fn radio(m: &mut Mesh, g: &G, p: &Plan, q: &Pose, white: K) {
    let d = p.d;
    let t = T::new(spin(q.az), V::default());
    let fine = if p.fine > 0.004 { K::NET } else { white };
    let track = d > 45.0;
    let hub = if track { d * 0.56 } else { (d * 0.52).max(d * 0.5 * 1.02 + 0.4) };
    let u = v(q.alt.cos(), 0., q.alt.sin());
    let back = d * 0.085;
    let bt = T::new(t.m.mul(&M::look(u, Y)), t.ap(v(0., 0., hub) + u * back));
    dish(m, g, &bt, d, p.f, p.hole, fine, white, 0.09);
    let sub = d * p.hole * 0.5;
    let at = p.f * 0.90;
    legs(m, g, &bt, d, p.f, at, 4, sub * 1.6, white);
    m.turned(
        &T::new(bt.m, bt.ap(Z * (at - sub * 0.25))),
        &[
            (0.0, -sub * 0.10),
            (sub * 0.55, sub * 0.02),
            (sub, sub * 0.20),
            (sub, sub * 0.28),
            (sub * 0.4, sub * 0.7),
            (0.0, sub * 0.8),
        ],
        36,
        0.0,
        TAU,
        0.5,
        white,
    );
    m.turned(
        &bt,
        &[(d * 0.055, 0.0), (d * 0.050, p.f * 0.34), (d * 0.028, p.f * 0.42), (d * 0.026, p.f * 0.42)],
        30,
        0.0,
        TAU,
        0.3,
        white,
    );
    m.turned(&bt, &[(0.0, p.f * 0.415), (d * 0.026, p.f * 0.415)], 20, 0.0, TAU, 0.3, K::HIDE);
    let yb = if track { d * 0.40 } else { d * 0.17 };
    let tb = d * 0.011 + 0.03;
    let sg = g.seg(tb).min(16);
    let e0 = v(0., 0., hub);
    m.rod(t.ap(e0 - Y * yb), t.ap(e0 + Y * yb), d * 0.022 + 0.05, 20, K::STEEL);
    m.turned(
        &T::new(bt.m, bt.ap(-Z * (back * 1.15))),
        &[(d * 0.05, -d * 0.02), (d * 0.09, 0.0), (d * 0.10, d * 0.045)],
        28,
        0.0,
        TAU,
        0.4,
        white,
    );
    let gt = T::new(t.m.mul(&M::look(Y, u)), t.ap(e0));
    let gr = d * 0.27;
    arc(m, g, &gt, gr, PI - 1.0, PI + 0.95, d * 0.02, d * 0.025, K::STEEL);
    for i in 0..4 {
        let a = mix(PI - 0.95, PI + 0.9, i as f64 / 3.0);
        m.rod(gt.ap(polar(d * 0.03, a, 0.)), gt.ap(polar(gr, a, 0.)), tb * 0.8, sg, white)
    }
    for s in [-1.0, 1.0] {
        m.block(&T::new(gt.m, gt.ap(polar(gr * 0.92, PI, s * d * 0.05))), v(d * 0.07, d * 0.13, d * 0.05), 0.04, white);
        m.rod(gt.ap(polar(gr * 0.9, PI, s * d * 0.05)), bt.ap(v(s * d * 0.18, 0., -d * 0.05)), tb * 0.7, sg, white)
    }
    if track {
        for s in [-1.0, 1.0] {
            let top = e0 + Y * (s * yb);
            let hw = hub * 0.72;
            for e in [-1.0, 1.0] {
                m.rod(t.ap(top), t.ap(v(e * hw, s * yb, d * 0.035)), tb * 1.5, sg, white);
                m.rod(t.ap(top.mix(v(e * hw, s * yb, 0.), 0.5)), t.ap(v(0., s * yb, d * 0.035)), tb, sg, white);
                for w in [-0.5, 0.5] {
                    let c = v(e * hw + w * d * 0.05, s * yb, d * 0.014);
                    m.turned(
                        &T::new(t.m.mul(&M::look(v(0., 1., 0.), Z)), t.ap(c - Y * 0.15)),
                        &[(d * 0.003, 0.0), (d * 0.014, 0.0), (d * 0.014, 0.3), (d * 0.003, 0.3)],
                        24,
                        0.0,
                        TAU,
                        0.3,
                        K::STEEL,
                    )
                }
                m.block(&T::new(t.m, t.ap(v(e * hw, s * yb, d * 0.034))), v(d * 0.10, d * 0.03, d * 0.025), 0.05, white)
            }
            m.rod(t.ap(v(-hw, s * yb, d * 0.035)), t.ap(v(hw, s * yb, d * 0.035)), tb * 1.2, sg, white);
            m.rod(t.ap(top.mix(v(-hw, s * yb, 0.), 0.5)), t.ap(top.mix(v(hw, s * yb, 0.), 0.5)), tb, sg, white)
        }
        for e in [-1.0, 1.0] {
            let hw = hub * 0.72;
            m.rod(t.ap(v(e * hw, -yb, d * 0.035)), t.ap(v(e * hw, yb, d * 0.035)), tb * 1.2, sg, white);
            m.rod(t.ap(v(e * hw, -yb, d * 0.035)), t.ap(e0.mix(v(e * hw, 0., 0.), 0.5) + Y * yb), tb * 0.8, sg, white);
            m.rod(t.ap(v(e * hw, yb, d * 0.035)), t.ap(e0.mix(v(e * hw, 0., 0.), 0.5) - Y * yb), tb * 0.8, sg, white)
        }
        let hw = hub * 0.72;
        let tr = (hw * hw + yb * yb).sqrt();
        m.turned(
            &T::ONE,
            &[(tr + d * 0.02, -0.3), (tr + d * 0.02, 0.06), (tr - d * 0.02, 0.06), (tr - d * 0.02, -0.3)],
            g.seg(tr),
            0.0,
            TAU,
            0.2,
            K::CONC,
        );
        m.torus(&T::at(Z * 0.05), tr, 0.05, g.seg(tr), 6, K::STEEL);
        m.block(&T::new(t.m, t.ap(v(0., 0., d * 0.05))), v(d * 0.16, d * 0.12, d * 0.06), 0.05, white);
        let n = 8;
        for i in 0..n {
            let a = |i: usize| t.ap(v(hw * (1.0 - i as f64 / n as f64), yb + 0.6, mix(d * 0.05, hub, i as f64 / n as f64)));
            flight(m, g, a(i), a(i + 1), 0.8, K::ALU, true)
        }
    } else {
        let s = d * 0.13 + 0.25;
        let foot = v(-d * 0.03, 0., 0.);
        for e in [-1.0, 1.0] {
            m.beam(
                t.ap(e0 + Y * (e * yb * 0.92)),
                t.ap(foot + v(0., e * s * 0.85, hub * 0.42)),
                d * 0.055,
                d * 0.022,
                t.m.1,
                white,
            );
            m.beam(
                t.ap(e0 + Y * (e * yb * 0.92)),
                t.ap(foot + v(d * 0.10, e * s * 0.85, hub * 0.42)),
                d * 0.03,
                d * 0.02,
                t.m.1,
                white,
            )
        }
        m.block(&T::new(t.m, t.ap(foot + Z * (hub * 0.40))), v(d * 0.24, s * 2.1, d * 0.045), 0.05, white);
        m.turned(
            &T::at(V::default()),
            &[
                (s * 1.25, -0.2),
                (s * 1.25, 0.35),
                (s * 0.95, 0.4),
                (s * 0.78, hub * 0.30),
                (s * 0.95, hub * 0.35),
                (s * 0.95, hub * 0.38),
            ],
            30,
            0.0,
            TAU,
            0.4,
            white,
        );
        m.slab(
            &T::new(M::rot(Z, 0.8), polar(s * 0.9, 0.8, g.tall * 0.55 + 0.35)),
            v(0.06, g.tall * 0.42, g.tall * 1.05),
            K::DARK,
        );
        let ld = polar(s * 1.02, 2.4, 0.4);
        m.beam(ld, ld + Z * (hub * 0.4), 0.35, 0.03, polar(1.0, 2.4, 0.), K::ALU);
        let pl = s * 1.5;
        let ps: Vec<V> = (0..=16).map(|i| polar(pl, TAU * i as f64 / 16.0, hub * 0.385)).collect();
        m.turned(&T::at(Z * (hub * 0.375)), &[(s * 0.9, 0.0), (pl, 0.0), (pl, 0.05), (s * 0.9, 0.05)], 32, 0.0, TAU, 0.2, K::ALU);
        fence(m, g, &ps, K::ALU);
        m.turned(&T::at(Z * -0.3), &[(s * 1.9, 0.0), (s * 1.9, 0.36), (0.0, 0.36)], 8, 0.0, TAU, 0.2, K::CONC)
    }
}
pub fn bowl(m: &mut Mesh, g: &G, p: &Plan, q: &Pose, ground: &dyn Fn(f64, f64) -> f64, low_g: bool) {
    let r1 = p.d * 0.5;
    let rs = p.d * 0.6;
    let sag = |r: f64| rs - (rs * rs - r * r).max(0.0).sqrt();
    let rim = sag(r1);
    let sg = g.seg(r1).max(48);
    let nr = 30;
    let k = if p.fine > 0.01 { K::NET } else { K::ALU };
    let zen = -v(q.d().0, q.d().1, 0.);
    let mut rr = R::new(g.seed, 3);
    for i in 0..nr {
        let (a, b) = (r1 * i as f64 / nr as f64, r1 * (i + 1) as f64 / nr as f64);
        let na = if i < 2 { 12 } else { sg };
        let e = 0.004 * p.d / 100.0;
        for j in 0..na {
            let (u, w) = (TAU * j as f64 / na as f64, TAU * (j + 1) as f64 / na as f64);
            let c = [(a + e, u), (b - e, u), (b - e, w), (a + e, w)];
            let til = v(rr.n() * 0.002, rr.n() * 0.002, 0.);
            m.quadn(
                c.map(|c| polar(c.0, c.1, sag(c.0))),
                c.map(|c| (v(-c.0 * c.1.cos(), -c.0 * c.1.sin(), rs - sag(c.0)).norm() + til).norm()),
                c.map(|c| (c.0, c.0 * c.1)),
                k,
            )
        }
    }
    let np = ((TAU * r1 / 32.0) as usize).max(12);
    m.turned(
        &T::at(Z * rim),
        &[(r1, -0.5), (r1 + p.d * 0.022, -0.5), (r1 + p.d * 0.022, 0.4), (r1, 0.4), (r1, -0.5)],
        sg,
        0.0,
        TAU,
        0.2,
        K::HULL,
    );
    for i in 0..np {
        let a = TAU * i as f64 / np as f64;
        let o = polar(r1 + p.d * 0.011, a, 0.);
        let z = ground(o.0, o.1);
        if z < rim - 0.5 {
            lattice(
                m,
                g,
                v(o.0, o.1, z),
                v(o.0, o.1, rim - 0.5),
                p.d * 0.012,
                p.d * 0.008,
                p.d * 0.012,
                0.0006 * p.d + 0.02,
                X,
                K::HULL,
            )
        }
    }
    let ps: Vec<V> = (0..=np * 2).map(|i| polar(r1 + p.d * 0.020, TAU * i as f64 / (np * 2) as f64, rim + 0.4)).collect();
    fence(m, g, &ps, K::ALU);
    let cab = zen * (p.d * 0.16) + Z * (rs - (p.f.powi(2) - (p.d * 0.16).powi(2)).max(0.0).sqrt() * 1.0 + p.d * 0.0);
    let cab = v(cab.0, cab.1, (rs * 0.47 + 0.0 * cab.2).max(rim + p.d * 0.05));
    let nt = if low_g { 3 } else { 6 };
    let th = if low_g { p.d * 0.10 } else { p.d * 0.30 };
    for i in 0..nt {
        let a = TAU * (i as f64 + 0.5) / nt as f64;
        let o = polar(r1 * 1.18, a, 0.);
        let z = ground(o.0, o.1);
        let top = v(o.0, o.1, rim + th);
        lattice(m, g, v(o.0, o.1, z), top, p.d * 0.045, p.d * 0.014, p.d * 0.03, 0.0011 * p.d + 0.03, polar(1.0, a, 0.), K::HULL);
        m.cable(top, cab + polar(p.d * 0.013, a, p.d * 0.004), -Z * (p.d * 0.016), 0.0005 * p.d.min(200.0) + 0.02, K::STEEL);
        m.cable(
            top,
            polar(r1 * 1.75, a, ground(polar(r1 * 1.75, a, 0.).0, polar(r1 * 1.75, a, 0.).1)),
            -Z * (p.d * 0.004),
            0.0004 * p.d.min(200.0) + 0.02,
            K::STEEL,
        )
    }
    m.turned(
        &T::at(cab),
        &[
            (0.0, -p.d * 0.010),
            (p.d * 0.009, -p.d * 0.010),
            (p.d * 0.013, 0.0),
            (p.d * 0.013, p.d * 0.006),
            (p.d * 0.007, p.d * 0.012),
            (0.0, p.d * 0.013),
        ],
        24,
        0.0,
        TAU,
        0.4,
        K::WHITE,
    );
    m.turned(&T::at(cab - Z * (p.d * 0.016)), &[(p.d * 0.004, 0.0), (p.d * 0.0055, p.d * 0.007)], 16, 0.0, TAU, 0.3, K::DARK)
}
pub fn aerial(m: &mut Mesh, g: &G, wave: f64, k: K) {
    let h = wave * 0.25;
    let r = (0.012f64).max(h * 0.012);
    m.rod(V::default(), Z * h, r * 1.2, 10, k);
    m.block(&T::at(Z * h), V::all(r * 6.0), r, K::DARK);
    for i in 0..4 {
        let a = PI * 0.5 * i as f64 + PI * 0.25;
        let e = polar(h * 0.95, a, h * 0.18);
        m.rod(Z * h, e, r * 0.55, 7, K::STEEL);
        m.tube(e, polar(h * 1.12, a, 0.), r * 0.25, 5, K::DARK)
    }
    m.slab(&T::at(Z * 0.02), v(h * 2.6, h * 2.6, 0.02), K::NET);
    let _ = g;
}
