pub fn segments(m: &mut Mesh, g: &G, p: &Plan, q: &Pose, k: K) -> usize {
    let t = T::new(spin(q.az), V::default());
    let d = p.d;
    let side = 0.70f64.max(d / 60.0);
    let hub = d * 0.62 + 0.5;
    let c = Z * hub;
    let u = v(q.alt.cos(), 0., q.alt.sin());
    let tt = T::new(t.m.mul(&M::look(u, Y)), t.ap(c));
    let dn = -d * 0.22;
    let mt = T::new(tt.m, tt.ap(Z * dn));
    let n = hexes(m, g, &mt, d, p.f, p.hole, side, 0.004f64.max((g.see * 0.02).min(side * 0.02)), k, K::DARK);
    raft(m, g, &mt, d * 1.0, p.f, side * 0.6, d * 0.09, side * 2.2, K::HULL);
    let tb = d * 0.010 + 0.03;
    let hi = p.f * 0.92 + dn;
    let r1 = d * 0.52;
    let r2 = d * 0.20;
    let legs_ = 6;
    let sg = g.seg(tb).min(16);
    m.turned(
        &T::new(tt.m, tt.ap(Z * (dn + d * 0.03))),
        &[(r1, -d * 0.03), (r1 + d * 0.03, -d * 0.03), (r1 + d * 0.03, d * 0.03), (r1, d * 0.03), (r1, -d * 0.03)],
        g.seg(r1),
        0.0,
        TAU,
        0.2,
        K::HULL,
    );
    for i in 0..legs_ {
        let a = TAU * (i as f64 + 0.25) / legs_ as f64;
        for e in [-1.0, 1.0] {
            m.rod(tt.ap(polar(r1, a + e * PI / legs_ as f64 * 0.92, dn)), tt.ap(polar(r2, a, hi)), tb, sg, K::HULL)
        }
        let b = a + TAU / legs_ as f64;
        let half = PI / legs_ as f64 * 0.92;
        let at = |f: f64, t: f64, u: f64| tt.ap(polar(r1, f, dn).mix(polar(r2, t, hi), u));
        for u in [0.36, 0.66] {
            m.rod(at(a + half, a, u), at(b - half, b, u), tb * 0.55, sg, K::HULL);
            m.rod(at(a - half, a, u), at(a + half, a, u), tb * 0.45, sg, K::HULL)
        }
    }
    m.torus(&T::new(tt.m, tt.ap(Z * hi)), r2, tb * 1.3, g.seg(r2), 10, K::HULL);
    for i in 0..6 {
        let a = TAU * i as f64 / 6.0;
        m.beam(tt.ap(polar(r2, a, hi)), tt.ap(polar(d * p.hole * 0.18, a, hi - d * 0.02)), 0.04, d * 0.018, u, K::HULL)
    }
    m.turned(
        &T::new(tt.m, tt.ap(Z * (hi - d * 0.045))),
        &[
            (0.0, 0.0),
            (d * p.hole * 0.36, 0.010 * d),
            (d * p.hole * 0.36, d * 0.03),
            (d * p.hole * 0.2, d * 0.08),
            (0.0, d * 0.09),
        ],
        40,
        0.0,
        TAU,
        0.3,
        K::HULL,
    );
    m.turned(
        &T::new(tt.m, tt.ap(Z * (hi - d * 0.047))),
        &[(0.0, 0.0), (d * p.hole * 0.35, 0.008 * d)],
        40,
        0.0,
        TAU,
        1.0,
        K::SILVERED,
    );
    m.turned(&mt, &[(d * 0.050, 0.0), (d * 0.042, d * 0.26), (d * 0.034, d * 0.26)], 40, 0.0, TAU, 0.3, K::DARK);
    m.turned(
        &mt,
        &[(d * (p.hole * 0.5 + 0.03), -side * 0.25), (d * p.hole * 0.42, side * 0.02), (d * 0.05, side * 0.02)],
        g.seg(d * 0.1).max(40),
        0.0,
        TAU,
        0.3,
        K::ALU,
    );
    for s in [-1.0, 1.0] {
        let y = s * d * 0.36;
        let at = T::new(t.m.mul(&M::look(Y, u)), t.ap(c + Y * y));
        arc(m, g, &at, d * 0.56, PI * 0.5 + 0.25, PI * 1.5 - 0.25, d * 0.05, d * 0.06, K::HULL);
        for i in 0..5 {
            let a = mix(PI * 0.74, PI * 1.26, i as f64 / 4.0);
            m.rod(at.ap(polar(d * 0.55, a, 0.)), at.ap(polar(d * 0.33, mix(PI, a, 0.8), 0.)), tb * 0.9, sg, K::HULL)
        }
        for e in [-1.0, 1.0] {
            let f = t.ap(v(e * d * 0.30, y, d * 0.045));
            m.block(&T::new(t.m, f), v(d * 0.14, d * 0.12, d * 0.09), 0.05, K::STEEL)
        }
        let py = s * d * 0.70;
        let z = hub - d * 0.06;
        m.slab(&T::new(t.m, t.ap(v(0., py, z))), v(d * 0.72, d * 0.24, d * 0.018), K::HULL);
        for e in [-1.0, 1.0] {
            for w in [-1.0, 1.0] {
                m.rod(
                    t.ap(v(e * d * 0.32, py + w * d * 0.10, d * 0.02)),
                    t.ap(v(e * d * 0.32, py + w * d * 0.10, z)),
                    tb * 1.1,
                    sg,
                    K::HULL,
                )
            }
            m.rod(t.ap(v(e * d * 0.32, py - d * 0.1, d * 0.02)), t.ap(v(-e * d * 0.32, py - d * 0.1, z)), tb * 0.7, sg, K::HULL);
            let bx = d * 0.13;
            m.block(
                &T::new(t.m, t.ap(v(e * d * 0.17, py + s * d * 0.01, z + bx * 0.5 + d * 0.01))),
                v(bx * 1.3, bx * 1.2, bx),
                0.05,
                if e > 0.0 { K::WHITE } else { K::ALU },
            )
        }
        let q = [(-0.36, 0.12), (0.36, 0.12), (0.36, -0.12)].map(|e| t.ap(v(e.0 * d, py + s * e.1 * d, z + d * 0.01)));
        fence(m, g, &q, K::ALU);
        m.rod(t.ap(v(0., s * d * 0.5, hub)), t.ap(v(0., s * d * 0.62, hub)), d * 0.05, 28, K::STEEL)
    }
    m.turned(
        &T::ONE,
        &[(d * 0.52, 0.0), (d * 0.52, d * 0.025), (d * 0.40, d * 0.025), (d * 0.40, 0.0)],
        g.seg(d * 0.5),
        0.0,
        TAU,
        0.2,
        K::STEEL,
    );
    m.turned(&T::ONE, &[(d * 0.86, 0.0), (d * 0.86, 0.12), (0.0, 0.12)], g.seg(d), 0.0, TAU, 0.2, K::CONC);
    n
}
pub fn transit(m: &mut Mesh, g: &G, p: &Plan, q: &Pose) {
    let h = g.tall * 0.95 + p.f * 0.2;
    let d = v(0., q.alt.cos(), q.alt.sin());
    let c = Z * h;
    for s in [-1.0, 1.0] {
        let x = s * (p.d * 1.6 + 0.35);
        prism(
            m,
            &T::at(v(x, 0., 0.)),
            &[(-0.28, -0.40), (0.28, -0.40), (0.28, 0.40), (-0.28, 0.40)],
            0.0,
            &|_, _| h - 0.16,
            K::MARBLE,
        );
        m.block(&T::at(v(x, 0., h - 0.12)), v(0.3, 0.26, 0.16), 0.02, K::BRASS);
        m.cone(c + X * (s * p.d * 0.6), v(x - s * 0.18, 0., h), p.d * 0.72, 0.07, 28, true, K::BRASS);
        m.rod(v(x - s * 0.2, 0., h), v(x + s * 0.05, 0., h), 0.05, 20, K::STEEL);
        let t = turn(X * s, Z, v(x - s * 0.36, 0., h));
        m.torus(&t, p.f * 0.21, 0.02, 72, 8, K::BRASS);
        arc(m, g, &t, p.f * 0.21, 0.0, TAU, 0.012, 0.05, K::BRASS);
        for i in 0..10 {
            m.rod(t.p, t.ap(polar(p.f * 0.21, TAU * i as f64 / 10.0, 0.)), 0.012, 8, K::BRASS)
        }
        for i in 0..4 {
            let e = t.ap(polar(p.f * 0.21 + 0.03, TAU * (i as f64 + 0.5) / 4.0, 0.05));
            m.rod(e, e + X * (s * -0.10), 0.018, 10, K::BRASS)
        }
    }
    m.block(&T::new(M::look(d, X), c), v(p.d * 1.35, p.d * 1.35, p.d * 1.6), 0.03, K::BRASS);
    lens_tube(m, g, &turn(d, X, c), p.d, p.f, p.f * 0.46, K::BRASS);
    m.block(&T::at(Z * -0.02), v(3.0, 3.4, 0.10), 0.02, K::SARSEN);
    let cl = v(-1.7 - p.d, 0.9, 0.);
    m.block(&T::at(cl + Z * 1.05), v(0.42, 0.30, 2.1), 0.02, K::OAK);
    m.turned(
        &turn(-Y, X, cl + v(0., -0.16, 1.75)),
        &[(0.16, 0.0), (0.16, 0.02), (0.14, 0.03), (0.14, 0.012), (0.0, 0.012)],
        36,
        0.0,
        TAU,
        0.2,
        K::BRASS,
    )
}
pub fn sun_tower(m: &mut Mesh, g: &G, p: &Plan, q: &Pose) {
    let h = p.f * 0.62;
    let w = 1.4 + h * 0.05;
    lattice(m, g, V::default(), Z * h, w * 2.6, w * 1.3, h / 14.0, 0.05 + h * 0.0012, X, K::HULL);
    lattice(m, g, V::default(), Z * (h * 0.985), w * 1.15, w * 0.62, h / 14.0, 0.035 + h * 0.0008, X, K::ALU);
    let k = w * 1.25;
    m.slab(&T::at(Z * h), v(k * 2.0, k * 2.0, 0.12), K::HULL);
    let c = |a: f64, b: f64| v(a * k, b * k, h);
    fence(m, g, &[c(-1., -1.), c(1., -1.), c(1., 1.), c(-1., 1.), c(-1., -1.)], K::ALU);
    let sd = q.d();
    let m1 = v(p.d * 1.4, 0., h + 1.7);
    let m2 = v(0., 0., h + 3.2);
    for (c, a, b) in [(m1, sd, (m2 - m1).norm()), (m2, (m1 - m2).norm(), -Z)] {
        let n = (a + b).norm();
        let t = turn(n, Y, c);
        m.turned(&t, &[(p.d * 0.75, -0.16), (p.d * 0.8, -0.1), (p.d * 0.8, 0.0), (p.d * 0.72, 0.0)], 36, 0.0, TAU, 0.3, K::HULL);
        m.turned(&t, &[(p.d * 0.72, 0.0), (0.0, 0.0)], 36, 0.0, TAU, 1.0, K::SILVERED);
        for s in [-1.0, 1.0] {
            m.rod(c + Y * (s * p.d * 0.9), v(c.0, s * p.d * 0.9, h), 0.06, 10, K::HULL)
        }
        m.rod(c - Y * p.d * 0.95, c + Y * p.d * 0.95, 0.05, 10, K::STEEL)
    }
    let dr = p.d * 1.9 + 1.0;
    dome(m, g, &T::new(spin(q.az), v(0., 0., h + 1.3)), dr, dr * 0.55, q.open, K::WHITE, K::DARK, false);
    m.block(&T::at(Z * 2.0), v(w * 4.6, w * 3.6, 4.0), 0.08, K::LIME);
    m.block(&T::at(Z * 4.1), v(w * 4.9, w * 3.9, 0.25), 0.03, K::CONC);
    m.slab(&T::at(v(w * 2.31, 0., g.tall * 0.62)), v(0.05, 1.0, g.tall * 1.24), K::DARK);
    for y in [-1.1, 1.1] {
        m.slab(&T::at(v(w * 2.31, y * w, 2.2)), v(0.05, 1.1, 1.3), K::DARK)
    }
    let n = (h / 3.2) as usize;
    let e = w * 1.35;
    for i in 0..n {
        let z = 4.0 + (h - 4.0) * i as f64 / n as f64;
        let z2 = 4.0 + (h - 4.0) * (i + 1) as f64 / n as f64;
        let s = mix(1.0, 0.55, z / h);
        let ps = |i: usize, z: f64| {
            let a = PI * 0.5 * i as f64 + 0.3;
            v(a.cos() * e * s, a.sin() * e * s, z)
        };
        flight(m, g, ps(i, z), ps(i + 1, z2), 0.7, K::ALU, g.sees(0.03))
    }
}
