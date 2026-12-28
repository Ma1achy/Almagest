pub fn trough(m: &mut Mesh, g: &G, r: &Rec, p: &Plan, q: &Pose) {
    let s = stuff(r);
    let l = p.f;
    let w = r.body.reach * 1.1;
    let h = r.body.height * 0.55;
    let t = T::new(M::rot(Z, PI * 0.5 - q.az), V::default());
    let n = (l / (w * 2.2)).ceil() as usize;
    for e in [-1.0, 1.0] {
        m.block(&T::new(t.m, t.ap(v(0., e * w * 0.72, h * 0.5 - 0.2))), v(l, w * 0.34, h + 0.4), 0.05, s.main);
        m.block(&T::new(t.m, t.ap(v(0., e * w * 0.72, h + 0.05))), v(l * 1.002, w * 0.44, 0.10), 0.03, s.trim)
    }
    m.quad(
        t.ap(v(-l * 0.5, -w * 0.56, h * 0.82)),
        t.ap(v(l * 0.5, -w * 0.56, h * 0.82)),
        t.ap(v(l * 0.5, w * 0.56, h * 0.82)),
        t.ap(v(-l * 0.5, w * 0.56, h * 0.82)),
        K::WATER,
    );
    for i in 0..=n {
        let x = l * (i as f64 / n as f64 - 0.5);
        for e in [-1.0, 1.0] {
            let a = t.ap(v(x, e * w * 1.0, 0.));
            m.cone(a - Z * 0.2, a + Z * (h * 2.6), w * 0.10, w * 0.055, 14, true, s.main);
            let b = t.ap(v(x, e * w * 0.4, h * 3.1));
            m.sweep(&[a + Z * (h * 2.6), a.mix(b, 0.45) + Z * (h * 0.35), b, t.ap(v(x, 0., h * 3.2))], w * 0.045, 10, s.main)
        }
    }
    for i in 0..n {
        let (x0, x1) = (l * (i as f64 / n as f64 - 0.5), l * ((i + 1) as f64 / n as f64 - 0.5));
        for e in [-1.0, 1.0] {
            let z = h * 3.24;
            m.quad(
                t.ap(v(x0, 0., z + w * 0.05)),
                t.ap(v(x1, 0., z + w * 0.05)),
                t.ap(v(x1, e * w * 1.15, h * 2.7)),
                t.ap(v(x0, e * w * 1.15, h * 2.7)),
                s.trim,
            )
        }
    }
    for e in [-1.0, 1.0] {
        let x = e * l * 0.5;
        let c = t.ap(v(x + e * w * 1.7, 0., 0.));
        let ar = 0.75;
        m.turned(
            &T::at(c),
            &[(w * 1.7, -0.2), (w * 1.6, h), (w * 1.75, h * 1.08), (w * 1.35, h * 1.1), (w * 1.35, h * 0.5), (0.0, h * 0.5)],
            40,
            0.0,
            TAU,
            0.5,
            s.main,
        );
        m.turned(&T::at(c + Z * (h * 0.80)), &[(w * 1.34, 0.0), (0.0, 0.0)], 40, 0.0, TAU, 0.5, K::WATER);
        m.turned(
            &T::at(c + Z * (h * 0.76)),
            &[(0.0, 0.0), (w * 0.4, 0.04 * w), (w * 0.44, 0.2 * w), (w * 0.2, 0.32 * w), (0.0, 0.34 * w)],
            28,
            0.0,
            TAU,
            0.8,
            s.shine,
        );
        let top = c + Z * (h * 0.76 + w * 0.34);
        let arm = t.m.1;
        m.rod(top, top + Z * (h * 1.6), 0.03 * w, 10, s.shine);
        let pv = c + arm * (w * ar) + Z * (h * 2.4);
        m.cone(c + arm * (w * ar), pv, w * 0.12, w * 0.05, 14, true, s.main);
        let short = top + Z * (h * 1.6);
        let tip = pv + (pv - short) * 9.0;
        let tip = v(tip.0, tip.1, pv.2 + (pv.2 - short.2).clamp(-0.2, 0.2));
        m.rod(short, pv, 0.022 * w, 8, s.line);
        m.cone(pv, tip, 0.022 * w, 0.006 * w, 8, true, s.line);
        let sc = v(tip.0, tip.1, 0.);
        m.block(&T::new(M(t.m.0, t.m.1, Z), sc + arm * 0.12 + Z * (pv.2 * 0.62)), v(w * 0.9, 0.12, pv.2 * 1.35), 0.03, s.main);
        for i in 0..14 {
            m.slab(
                &T::new(M(t.m.0, t.m.1, Z), sc + arm * 0.055 + Z * (pv.2 * (0.35 + 0.05 * i as f64))),
                v(w * if i % 7 == 0 { 0.7 } else { 0.4 }, 0.02, 0.02),
                s.shine,
            )
        }
    }
    let _ = g;
}
pub fn pendulum(m: &mut Mesh, g: &G, r: &Rec, p: &Plan, t0: f64) {
    let s = stuff(r);
    let l = p.f;
    let mut w = R::new(r.seed, 21);
    let rr = l * w.r(0.15, 0.27) + r.body.reach;
    let n = 4 + w.i(6);
    let lean = w.r(-1.1, 1.1);
    let swell = w.r(1.5, 3.4);
    let apex = l + r.body.height * 0.8 + l * 0.05;
    for i in 0..n {
        let a = TAU * i as f64 / n as f64;
        let k = 26;
        let pt = |j: usize| {
            let u = j as f64 / k as f64;
            let x = rr * 1.5 * (1.0 - u.powf(swell)) + 0.02 * l;
            polar(x, a + lean * u, apex * u)
        };
        for j in 0..k {
            let w = mix(0.028, 0.012, j as f64 / k as f64) * l + 0.06;
            m.cone(pt(j), pt(j + 1), w, w * 0.985, 18, false, s.main)
        }
        for j in [8usize, 15, 20] {
            let b = TAU * (i + 1) as f64 / n as f64;
            let u = j as f64 / k as f64;
            let x = rr * 1.5 * (1.0 - u.powf(swell)) + 0.02 * l;
            for e in 0..6 {
                m.rod(
                    polar(x, mix(a, b, e as f64 / 6.0) + lean * u, apex * u),
                    polar(x, mix(a, b, (e + 1) as f64 / 6.0) + lean * u, apex * u),
                    0.005 * l + 0.02,
                    8,
                    s.trim,
                )
            }
        }
    }
    m.turned(
        &T::at(Z * (apex - l * 0.03)),
        &[(l * 0.035, -l * 0.02), (l * 0.06, 0.0), (l * 0.045, l * 0.03), (0.0, l * 0.05)],
        28,
        0.0,
        TAU,
        0.8,
        s.trim,
    );
    let swing = 0.09 * (t0 * (9.81f64 / l).sqrt()).cos();
    let hang = Z * (apex - l * 0.05);
    let d = v(swing.sin() * 0.8, swing.sin() * 0.6, -swing.cos());
    let bob = hang + d * l;
    m.rod(hang, bob, 0.012 + l * 0.0006, 8, s.line);
    let br = l * 0.016 + 0.14;
    m.turned(
        &turn(-d, X, bob),
        &[
            (0.0, -br * 2.1),
            (br * 0.25, -br * 1.2),
            (br, -br * 0.1),
            (br * 0.9, br * 0.5),
            (br * 0.25, br * 1.0),
            (0.05, br * 1.3),
        ],
        32,
        0.0,
        TAU,
        1.0,
        s.shine,
    );
    let np = 72;
    for i in 0..np {
        let a = TAU * i as f64 / np as f64;
        let c = polar(l * 0.105 + 0.3, a, 0.);
        m.rod(
            c,
            c + Z * (r.body.height * if i % 6 == 0 { 0.42 } else { 0.30 }),
            0.035,
            10,
            if i % 6 == 0 { s.shine } else { s.main },
        )
    }
    m.turned(
        &T::ONE,
        &[(l * 0.105 + 0.9, -0.2), (l * 0.105 + 0.9, 0.08), (l * 0.105 - 0.2, 0.08), (l * 0.105 - 0.6, -0.1), (0.0, -0.1)],
        80,
        0.0,
        TAU,
        0.3,
        s.trim,
    );
    m.turned(&T::ONE, &[(rr * 1.75, -0.3), (rr * 1.75, 0.02), (0.0, 0.02)], 80, 0.0, TAU, 0.3, s.main);
    let _ = g;
}
