pub fn craft(m: &mut Mesh, t: &T, r: f64, h: &Hand, wings: bool, seed: u64) {
    let mut q = R::new(seed, 7);
    m.turned(
        t,
        &[
            (r * 0.36, 2.1 * r),
            (r * 0.42, 2.05 * r),
            (r * 0.52, 1.85 * r),
            (r * 0.98, 0.42 * r),
            (r, 0.35 * r),
            (r * 0.96, 0.24 * r),
        ],
        48,
        0.0,
        TAU,
        0.45,
        K::WHITE,
    );
    m.turned(t, &[(r * 0.96, 0.24 * r), (r * 0.95, 0.0)], 48, 0.0, TAU, 0.4, K::DARK);
    m.turned(t, &[(r * 0.93, 0.0), (r * 0.93, -1.7 * r)], 48, 0.0, TAU, 0.4, if wings { K::CLOTH } else { K::CELL });
    m.turned(
        t,
        &[(r * 0.94, -1.7 * r), (r * 0.94, -1.78 * r), (r * 0.4, -1.8 * r), (r * 0.2, -1.6 * r)],
        40,
        0.0,
        TAU,
        0.4,
        K::ALU,
    );
    m.turned(t, &[(r * 0.12, -1.7 * r), (r * 0.18, -1.9 * r), (r * 0.30, -2.3 * r)], 28, 0.0, TAU, 0.7, K::DARK);
    for i in 0..4 {
        let a = PI * 0.5 * i as f64 + 0.785;
        let c = v(a.cos(), a.sin(), 0.);
        let b = T::new(M::look(c, v(0., 0., 1.)), c * (r * 0.90) + v(0., 0., 0.72 * r));
        let b = t.then(&b);
        m.block(&b, v(0.5 * r, 0.32 * r, 0.12 * r), 0.03, K::WHITE);
        for s in [-1.0, 1.0] {
            let e = b.ap(v(0.12 * r * s, 0., 0.06 * r));
            m.cone(e, e + b.m.ap(v(0.4 * s, 0., 1.0)).norm() * 0.10 * r, 0.03 * r, 0.05 * r, 10, false, K::DARK)
        }
    }
    if h.looks {
        for a in [-0.35, 0.35] {
            let c = v(f64::cos(a), f64::sin(a), 0.33).norm();
            m.turned(
                &t.then(&T::new(M::look(c, v(0., 0., 1.)), v(f64::cos(a), f64::sin(a), 0.) * (r * 0.785) + v(0., 0., 1.05 * r))),
                &[(0.0, 0.02), (0.13 * r, 0.02), (0.16 * r, 0.0)],
                24,
                0.0,
                TAU,
                0.5,
                K::DARK,
            )
        }
    }
    if wings {
        for s in [-1.0, 1.0] {
            let b = t.then(&T::new(M::look(v(s, 0., 0.), v(0., 0., 1.)), v(s * r * 0.93, 0., -0.9 * r)));
            m.rod(b.p, b.ap(v(0., 0., 0.5)), 0.05, 8, K::ALU);
            for i in 0..3 {
                let z = 0.55 + i as f64 * 1.95 + 0.93;
                m.block(&T::new(b.m, b.ap(v(0., 0., z))), v(1.7, 0.03, 1.85), 0.004, K::CELL);
                m.slab(&T::new(b.m, b.ap(v(0., -0.03, z))), v(1.6, 0.02, 0.05), K::ALU)
            }
        }
    }
    port(m, &T::new(t.m, t.ap(v(0., 0., 2.12 * r))), r * 0.34, h, false);
    for _ in 0..3 {
        let a = q.r(0., TAU);
        let c = v(a.cos(), a.sin(), 0.);
        rail(m, t, c * (r * 0.95) + v(0., 0., -1.2 * r), c * (r * 0.95) + v(0., 0., -0.7 * r), c, h)
    }
}
pub fn suited(m: &mut Mesh, t: &T, seed: u64) {
    let mut q = R::new(seed, 3);
    let k = K::CLOTH;
    let p = |x: f64, y: f64, z: f64| t.ap(v(x, y, z));
    let limb = |m: &mut Mesh, a: V, b: V, ra: f64, rb: f64| {
        let l = (b - a).len();
        let n = 14;
        let pr: Vec<(f64, f64)> = (0..=n)
            .map(|i| {
                let u = i as f64 / n as f64;
                (mix(ra, rb, u) * (1.0 + 0.055 * (u * TAU * 3.5).cos()) * (1.0 - 0.10 * (2.0 * u - 1.0).powi(6)), l * u)
            })
            .collect();
        m.turned(&T::new(M::look(b - a, t.m.1), a), &pr, 18, 0.0, TAU, 1.2, k)
    };
    m.turned(
        &T::new(t.m, p(0., 0.02, 0.86)),
        &[
            (0.0, -0.05),
            (0.19, -0.03),
            (0.235, 0.06),
            (0.225, 0.20),
            (0.25, 0.26),
            (0.275, 0.46),
            (0.24, 0.60),
            (0.17, 0.66),
            (0.17, 0.69),
        ],
        26,
        0.0,
        TAU,
        0.9,
        k,
    );
    m.torus(&T::new(t.m, p(0., 0.02, 1.08)), 0.235, 0.022, 26, 8, K::ALU);
    m.torus(&T::new(t.m, p(0., 0.0, 1.55)), 0.17, 0.02, 24, 8, K::ALU);
    m.block(&T::new(t.m, p(0., 0.31, 1.26)), v(0.60, 0.30, 0.86), 0.07, k);
    m.block(&T::new(t.m, p(0., 0.30, 1.72)), v(0.46, 0.22, 0.10), 0.03, K::WHITE);
    m.block(&T::new(t.m, p(0., 0.47, 1.10)), v(0.34, 0.04, 0.30), 0.02, K::ALU);
    m.block(&T::new(t.m, p(0., -0.29, 1.28)), v(0.30, 0.16, 0.20), 0.03, K::WHITE);
    for s in [-1.0, 1.0] {
        m.cable(p(0.10 * s, -0.36, 1.24), p(0.29 * s, 0.22, 1.12), t.m.ap(v(0.10 * s, -0.10, -0.12)), 0.018, K::DARK)
    }
    m.ball(&T::at(p(0., -0.01, 1.71)), 0.185, 24, K::WHITE);
    m.turned(
        &t.then(&T::new(M::look(v(0., -1., 0.06), v(1., 0., 0.)), v(0., -0.06, 1.71))),
        &[(0.0, 0.150), (0.07, 0.132), (0.125, 0.085), (0.155, 0.01), (0.165, -0.02)],
        24,
        0.0,
        TAU,
        1.2,
        K::GOLD,
    );
    for s in [-1.0, 1.0] {
        m.block(&T::new(t.m, p(0.17 * s, -0.08, 1.83)), v(0.06, 0.11, 0.05), 0.012, K::DARK)
    }
    for s in [-1.0, 1.0] {
        let fwd = q.r(-0.30, 0.02);
        let e = p(0.42 * s, -0.05 + fwd * 0.4, 1.13 + 0.05 * q.n());
        let ha = p(0.36 * s, -0.30 + fwd * 0.3, 1.02 + 0.16 * q.u());
        let sh = p(0.28 * s, 0.02, 1.42);
        m.ball(&T::at(sh), 0.125, 14, k);
        limb(m, sh, e, 0.115, 0.095);
        m.ball(&T::at(e), 0.095, 12, k);
        limb(m, e, ha, 0.092, 0.072);
        m.torus(&T::new(M::look(ha - e, t.m.0), ha), 0.066, 0.014, 16, 6, K::ALU);
        let d = (ha - e).norm();
        m.rod(ha, ha + d * 0.10, 0.052, 10, K::WHITE);
        for i in 0..3 {
            let o = t.m.0 * (0.026 * (i as f64 - 1.0));
            m.rod(ha + d * 0.09 + o, ha + d * 0.17 + o - t.m.2 * 0.03, 0.017, 7, K::RUBBER)
        }
        let st = 0.16 * s * if seed % 2 == 0 { 1.0 } else { -1.0 };
        let hip = p(0.125 * s, 0.02, 0.90);
        let kn = p(0.165 * s, -0.10 + st, 0.50);
        let ft = p(0.17 * s, 0.02 + st * 1.6, 0.12);
        limb(m, hip, kn, 0.150, 0.118);
        m.ball(&T::at(kn), 0.118, 12, k);
        limb(m, kn, ft, 0.118, 0.098);
        m.block(&T::new(t.m, p(0.17 * s, -0.05 + st * 1.6, 0.075)), v(0.16, 0.34, 0.13), 0.05, K::WHITE);
        m.block(&T::new(t.m, p(0.17 * s, -0.05 + st * 1.6, 0.015)), v(0.17, 0.36, 0.04), 0.01, K::RUBBER)
    }
}
