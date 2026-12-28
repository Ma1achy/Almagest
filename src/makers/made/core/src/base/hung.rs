fn hung(s: &mut Scene, r: &Rec, sd: V) {
    let b = budget(r);
    let mut m = Mesh::new();
    let mut q = R::new(r.seed, 2);
    let t = T::new(M::look(sd, v(0., 0., 1.)), sd * 9.0);
    let n = 6;
    let big = 15.0;
    let sheet = |x: f64, y: f64| v(x, y, 1.6 * ((x * x + y * y) / (big * big)));
    for i in 0..n {
        let (a0, a1) = (TAU * i as f64 / 6.0, TAU * (i + 1) as f64 / 6.0);
        let k = 14;
        for u in 0..k {
            for w in 0..k - u {
                let f = |u: usize, w: usize| {
                    let (x, y) = (u as f64 / k as f64 * big, w as f64 / k as f64 * big);
                    let p = (x * a0.cos() + y * a1.cos(), x * a0.sin() + y * a1.sin());
                    let sag = 0.10 * ((u as f64 * 2.1).sin() * (w as f64 * 1.7).cos());
                    let e = sheet(p.0, p.1);
                    t.ap(e + v(0., 0., sag))
                };
                let kd = if u + w > 6 { K::CELL } else { K::FOIL };
                m.tri(f(u, w), f(u + 1, w), f(u, w + 1), None, kd);
                if u + w + 1 < k {
                    m.tri(f(u + 1, w), f(u + 1, w + 1), f(u, w + 1), None, kd)
                }
            }
        }
        let e = |r: f64, a: f64| t.ap(sheet(r * a.cos(), r * a.sin()));
        m.sweep(&[e(0.3, a0), e(big * 0.5, a0), e(big * 1.02, a0)], 0.07, 7, K::SILK);
        m.sweep(&[e(big * 1.02, a0), e(big * 0.9, (a0 + a1) * 0.5), e(big * 1.02, a1)], 0.05, 6, K::SILK)
    }
    let knot = t.ap(v(0., 0., -34.0));
    let mut lines = vec![];
    for i in 0..12 {
        let a = TAU * i as f64 / 12.0;
        let p: Vec<V> = (0..=16)
            .map(|j| {
                let u = j as f64 / 16.0;
                let rad = big * 0.98 * (1.0 - u).powf(0.55) * (1.0 + 0.25 * u) + 0.1;
                t.ap(v(rad * (a + 0.8 * u).cos(), rad * (a + 0.8 * u).sin(), 1.4 * (1.0 - u) - 35.0 * u))
            })
            .collect();
        m.sweep(&p, 0.055, 6, K::SILK);
        lines.push(p)
    }
    for i in 0..12 {
        for j in 1..16 {
            let a = lines[i][j];
            let c = lines[(i + 1) % 12][j];
            let d = lines[(i + 1) % 12][(j + 1).min(16)];
            m.cable(a, c, (t.p - a) * 0.004, 0.025, K::SILK);
            if (i + j) % 2 == 0 {
                m.cable(a, d, V::default(), 0.018, K::SILK)
            }
        }
    }
    for i in 0..(r.crew / 3.0) as usize {
        let u = q.r(0.12, 0.82);
        let a = q.r(0., TAU);
        let rad = big * 0.8 * (1.0 - u).powf(0.55) * q.r(0.2, 0.92);
        let c = v(rad * a.cos(), rad * a.sin(), 1.4 - 35.0 * u);
        let own = r.piece * 0.5 * q.r(0.7, 1.35);
        let d = M::look((c + v(0., 0., 20.0 * u)) * 1.0, v(0., 0., 1.));
        let cell = t.then(&T::new(d, c));
        let p: Vec<(f64, f64)> = (0..=22)
            .map(|k| {
                let x = k as f64 / 22.0;
                (
                    own * (PI * x).sin().powf(0.62) * (1.02 - 0.42 * x + 0.16 * (x * TAU * (1.0 + 0.5 * (i % 3) as f64)).cos())
                        + 0.02
                        + 0.035 * ((x * 22.0).fract() - 0.5).abs(),
                    own * (2.3 + 0.35 * (i % 4) as f64) * (x - 0.5),
                )
            })
            .collect();
        m.turned(&cell, &p, 64, 0.0, TAU, 1.0, if i % 4 == 0 { K::AMBER } else { K::SHELL });
        for k in 0..8 {
            let e = TAU * k as f64 / 8.0;
            let pts: Vec<V> = p.iter().map(|q| cell.ap(v((q.0 + 0.03) * e.cos(), (q.0 + 0.03) * e.sin(), q.1))).collect();
            m.sweep(&pts, 0.04, 6, K::SILK)
        }
        for lev in 0..2 {
            for k in 0..5 {
                let e = TAU * (k as f64 + 0.5 * lev as f64) / 5.0 + 0.2;
                let q = p[7 + 7 * lev];
                let c = v(e.cos(), e.sin(), 0.);
                m.turned(
                    &cell.then(&T::new(M::look(c, v(0., 0., 1.)), c * (q.0 + 0.05) + v(0., 0., q.1))),
                    &[(0.0, 0.0), (0.16, 0.0), (0.19, -0.05)],
                    16,
                    0.0,
                    TAU,
                    0.3,
                    K::AMBER,
                )
            }
        }
        for k in 0..7 {
            let e = TAU * k as f64 / 7.0;
            m.cable(
                cell.ap(v(own * 1.0 * e.cos(), own * 1.0 * e.sin(), 0.1)),
                cell.ap(v(r.door.0 * 0.5 * e.cos(), r.door.0 * 0.5 * e.sin(), own * 1.22)),
                cell.m.ap(v(e.cos(), e.sin(), 0.)) * (own * 0.30),
                0.035,
                K::SILK,
            )
        }
        m.torus(&T::new(cell.m, cell.ap(v(0., 0., own * 1.22))), r.door.0 * 0.5, 0.06, 18, 7, K::SHELL);
        for k in 0..6 {
            let e = TAU * k as f64 / 6.0;
            let g = cell.ap(v(own * 0.9 * e.cos(), own * 0.9 * e.sin(), 0.0));
            let out = t.ap(v(
                big * 0.8 * (a + 0.5 * e).cos() * (1.0 - u).powf(0.55),
                big * 0.8 * (a + 0.5 * e).sin() * (1.0 - u).powf(0.55),
                1.4 - 35.0 * clamp(u + 0.1 * e.cos(), 0.0, 1.0),
            ));
            m.cable(g, out, V::default(), 0.014, K::SILK)
        }
    }
    let each = b.radiate / 6.0;
    for i in 0..6 {
        let a = TAU * i as f64 / 6.0;
        let d = v(a.cos(), a.sin(), 0.);
        let w = 4.5;
        let tt = T::new(M(t.m.ap(d), t.m.ap(v(-d.1, d.0, 0.)), t.m.2 * -1.0), knot + t.m.ap(d * (w * 0.5 + 0.3)));
        let l = each / w;
        m.quad(
            tt.ap(v(-w * 0.5, 0., 0.)),
            tt.ap(v(w * 0.5, 0., 2.0)),
            tt.ap(v(w * 0.5, 0., l + 1.0)),
            tt.ap(v(-w * 0.5, 0., l - 1.0)),
            K::RAD,
        )
    }
    m.sweep(&[knot, t.ap(v(0., 0., -36.0 - each / 4.5))], 0.09, 8, K::SILK);
    s.place(m, T::ONE)
}
