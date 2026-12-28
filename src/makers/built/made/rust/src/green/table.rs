pub fn table(o: &O) -> (Scene, Cam) {
    let mut s = studio(o);
    floor(&mut s);
    let mut m = Mesh::new();
    let top = 0.50;
    with(&mut m, P::WOOD, |m| {
        for i in 0..7 {
            m.block(&T::at(v(-0.36 + 0.12 * i as f64, 0.0, top - 0.018)), v(0.117, 1.55, 0.036), 0.004, W)
        }
        for (x, y) in [(-0.34, -0.66), (-0.34, 0.66), (0.34, -0.66), (0.34, 0.66)] {
            m.beam(v(x, y, 0.), v(x * 0.94, y * 0.96, top - 0.03), 0.055, 0.055, v(1., 0., 0.), W)
        }
    });
    let paper = |x: f64, y: f64| {
        top + 0.0022 + 0.030 * step(0.43, 0.52, y.abs()).powi(2) + 0.004 * noise(v(x * 6.0, y * 6.0, 0.), 7).abs()
    };
    let (nx, ny) = (44, 72);
    with(&mut m, P::PAPER, |m| {
        for i in 0..nx {
            for j in 0..ny {
                let f = |i: usize, j: usize| {
                    let (x, y) = (-0.31 + 0.64 * i as f64 / nx as f64, -0.52 + 1.04 * j as f64 / ny as f64);
                    v(x, y, paper(x, y))
                };
                m.quad(f(i, j), f(i + 1, j), f(i + 1, j + 1), f(i, j + 1), W)
            }
        }
    });
    let mut pen = |l: &[(f64, f64)], w: f64| {
        with(&mut m, P::CHALK, |m| {
            for k in l.windows(2) {
                let n = ((k[1].0 - k[0].0).hypot(k[1].1 - k[0].1) / 0.02).ceil().max(1.0) as usize;
                for i in 0..n {
                    let f = |t: f64| {
                        let (a, b) = (mix(k[0].0, k[1].0, t), mix(k[0].1, k[1].1, t));
                        let (x, y) = (-b, a);
                        v(x, y, paper(x, y) + 0.0022)
                    };
                    let (p, q) = (f(i as f64 / n as f64), f((i + 1) as f64 / n as f64));
                    let d = (q - p).norm() * (w * 0.4);
                    let sd = v(0., 0., 1.).cross(d).norm() * w;
                    m.quad(p - sd - d, p + sd - d, q + sd + d, q - sd + d, W)
                }
            }
        })
    };
    let w = 0.0026;
    pen(
        &[
            (-0.075, -0.18),
            (-0.075, 0.13),
            (-0.04, 0.22),
            (0.0, 0.265),
            (0.04, 0.22),
            (0.075, 0.13),
            (0.075, -0.18),
            (-0.075, -0.18),
        ],
        w,
    );
    pen(&[(-0.075, 0.13), (0.075, 0.13)], w);
    pen(&[(-0.075, -0.02), (0.075, -0.02)], w);
    for s in [-1.0, 1.0] {
        pen(&[(s * 0.075, -0.08), (s * 0.15, -0.20), (s * 0.15, -0.235), (s * 0.075, -0.18)], w);
        pen(&[(s * 0.03, -0.18), (s * 0.05, -0.215), (s * 0.01, -0.215), (s * 0.03, -0.18)], w);
        for k in 0..3 {
            let x = s * (0.012 + 0.018 * k as f64);
            pen(&[(x, -0.225), (x + s * 0.008, -0.265 - 0.01 * (k % 2) as f64)], w * 0.8)
        }
    }
    let ring: Vec<(f64, f64)> = (0..=28)
        .map(|i| {
            let a = TAU * i as f64 / 28.0;
            (0.032 * a.cos(), 0.07 + 0.032 * a.sin())
        })
        .collect();
    pen(&ring, w);
    pen(&[(-0.33, -0.12), (-0.33, 0.16)], w * 1.3);
    pen(&[(-0.365, 0.11), (-0.33, 0.165), (-0.295, 0.11)], w * 1.3);
    for (i, l) in [0.16, 0.12, 0.17, 0.09, 0.14].iter().enumerate() {
        let b = 0.17 - 0.045 * i as f64;
        pen(&[(0.24, b), (0.24 + l, b)], w * 0.9)
    }
    let q: Vec<(f64, f64)> = (0..=20)
        .map(|i| {
            let a = PI * (1.0 - 1.45 * i as f64 / 20.0);
            (0.31 + 0.035 * a.cos(), -0.13 + 0.035 * a.sin())
        })
        .collect();
    pen(&q, w * 1.3);
    pen(&[(q[20].0, q[20].1), (0.31, -0.185), (0.31, -0.20)], w * 1.3);
    pen(&[(0.31, -0.222), (0.31, -0.230)], w * 1.5);
    for (x, y, p) in [(0.24, 0.62, P::ENAMEL), (-0.25, -0.63, P::LEMON)] {
        with(&mut m, p, |m| {
            m.turned(
                &T::at(v(x, y, top)),
                &[(0.0, 0.002), (0.036, 0.002), (0.040, 0.008), (0.040, 0.085), (0.037, 0.087), (0.035, 0.083), (0.035, 0.066)],
                36,
                0.,
                TAU,
                0.6,
                W,
            );
            m.torus(&T::new(M::look(v(1., 0., 0.), v(0., 0., 1.)), v(x, y + 0.048, top + 0.045)), 0.024, 0.0055, 28, 10, W)
        });
        with(&mut m, P::TEA, |m| m.turned(&T::at(v(x, y, top)), &[(0.0355, 0.070), (0.0, 0.070)], 30, 0., TAU, 0.3, W))
    }
    with(&mut m, P::LEMON, |m| m.rod(v(0.27, -0.30, top + 0.010), v(0.20, -0.14, top + 0.010), 0.005, 6, W));
    with(&mut m, P::TIN, |m| {
        let (a, b) = (v(0.26, -0.60, top + 0.007), v(0.14, -0.44, top + 0.012));
        m.beam(a, b, 0.018, 0.008, v(0., 0., 1.), W);
        for p in [a, b] {
            m.torus(&T::at(p), 0.018, 0.007, 20, 8, W)
        }
    });
    s.place(m, T::ONE);
    let a = person(g(o, "a", 20.0) as u64);
    let ta = T::new(turn(24.0), v(-0.52, -0.54, 0.));
    let b = person(g(o, "b", 43.0) as u64);
    let tb = T::new(turn(0.0), v(-0.62, 0.04, 0.));
    let c = person(g(o, "c", 47.0) as u64);
    let tc = T::new(turn(-30.0), v(-0.46, 0.62, 0.));
    let to = |t: &T, p: V| t.m.tr(p - t.p);
    let f = fine(o);
    let pa = reach(&a, "chest -6 0 0; head -16 24 0; upper.r 0; thigh.l 0 3", true, to(&ta, v(-0.34, -0.36, top + 0.045)));
    let pa = reach(&a, &pa, false, to(&ta, v(-0.32, -0.66, top + 0.045)));
    put(
        &mut s,
        figure(
            &a,
            &Look {
                face: Face { gaze: [(6.0, -26.0), (6.0, -26.0)], ..GRIN },
                pose: pa,
                hat: Hat::Colander,
                fine: f,
                ..Look::default()
            },
        ),
        ta,
    );
    let pb = reach(&b, "chest -4 0 0; head -20 -10 0; thigh.l 0 3", true, to(&tb, v(-0.40, 0.17, top + 0.045)));
    let pb = reach(&b, &pb, false, to(&tb, v(-0.40, -0.10, top + 0.045)));
    put(
        &mut s,
        figure(
            &b,
            &Look {
                face: Face { gaze: [(0.0, -24.0), (0.0, -24.0)], ..SQUINT },
                pose: pb,
                hat: Hat::Hard,
                dress: Dress::Overall,
                fine: f,
                ..Look::default()
            },
        ),
        tb,
    );
    let pc = reach(&c, "chest -4 0 0; head -14 -27 0; upper.l 0; thigh.l 0 3", false, to(&tc, v(-0.31, 0.44, top + 0.045)));
    let pc = format!("{pc}; upper.l 70 52; lower.l 132");
    put(
        &mut s,
        figure(&c, &Look { face: Face { gaze: [(-8.0, -22.0), (-8.0, -22.0)], ..WORRY }, pose: pc, fine: f, ..Look::default() }),
        tc,
    );
    let c = cam(o, v(2.60, 0.10, 1.60), v(-0.30, 0.02, 0.62), 50.0);
    (s, c)
}
