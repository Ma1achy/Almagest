fn low_wall(o: &O) -> Made {
    let mut s = Scene::new();
    s.suns.push(sun(g(o, "az", 300.0), g(o, "up", 8.0)));
    sky(&mut s, 0.9, SAND, 4.0);
    earth(&mut s, [0.07, 0.12, 0.17, 0.23, 0.3, 0.33, 0.28, 0.06]);
    let rr = 42.0;
    let c = v(16.0, 40.0, 0.);
    let hf = |x: f64, y: f64| {
        let d = (x * x + y * y).sqrt();
        0.25 * fbm(v(x / 9.0, y / 9.0, 0.), 5, 0.5, 0.0, 4) * 0.6
            + 0.02 * fbm(v(x * 2.0, y * 2.0, 0.), 4, 0.6, 0.0, 5)
            + step(200.0, 3000.0, d) * 330.0 * (0.15 + fbm(v(x / 1900.0, y / 1900.0, 3.), 6, 0.5, 0.0, 8)).max(0.0)
    };
    let eye = v(g(o, "ex", -1.0), -10.5, 4.6);
    let look = v(6.0, 8.0, 0.0);
    ground(&mut s, eye, look, 1.0, 2e4, 44.0, (1200, 1200), &hf, &|x, y| {
        if (x - 11.0).hypot(y - 21.0) < 6.5 * (1.0 + 0.5 * noise(v(x / 1.7, y / 1.7, 0.), 5)) {
            K::DARK
        } else {
            K::SAND
        }
    });
    stuff(
        &mut s,
        K::DARK,
        m("scorched ground", [0.02, 0.03, 0.035, 0.04, 0.06, 0.08, 0.08, 0.06], 0.03, false, 0.8, Pat::Road, 1.0),
    );
    let st: Vec<usize> = (0..6).map(|i| s.mesh(stone(i + 90, K::ROCK))).collect();
    stuff(&mut s, K::ROCK, m("field stone", [0.09, 0.14, 0.17, 0.2, 0.25, 0.3, 0.3, 0.1], 0.03, false, 0.85, Pat::Rock, 0.5));
    let mut r = R::new(5, 5);
    let n = (TAU * rr / 0.30) as usize;
    let gate = deg(-108.0);
    for i in 0..n {
        let a = TAU * i as f64 / n as f64;
        let da = ((a - gate + PI).rem_euclid(TAU) - PI).abs() * rr;
        if da < 1.1 {
            continue;
        }
        for k in 0..3 {
            for side in [-0.13, 0.13] {
                let q = rr + side * (1.0 - 0.3 * k as f64) + r.r(-0.03, 0.03);
                let a = a + r.r(-0.1, 0.1) / rr;
                let (x, y) = (c.0 + q * a.cos(), c.1 + q * a.sin());
                let z = r.r(0.30, 0.40);
                s.put(
                    st[r.i(6)],
                    T::new(
                        M::rot(v(r.r(-0.2, 0.2), r.r(-0.2, 0.2), 1.), r.r(0., 6.))
                            .mul(&M(v(1.1, 0., 0.), v(0., 1., 0.), v(0., 0., 0.62)))
                            .scale(z),
                        v(x, y, hf(x, y) + 0.05 + 0.185 * k as f64),
                    ),
                    i as u64,
                )
            }
        }
    }
    for sg in [-1.0, 1.0] {
        let a = gate + sg * 1.25 / rr;
        let (x, y) = (c.0 + rr * a.cos(), c.1 + rr * a.sin());
        s.place(upright(0.34, 0.34, 1.15, 0.5, 7, K::ROCK), T::at(v(x, y, hf(x, y) - 0.1)))
    }
    strew(&mut s, 3, 900, eye, 3.0, 120.0, 0.5, K::ROCK, &hf, &|x, y| ((x - c.0).hypot(y - c.1) - rr).abs() > 1.0);
    turf(&mut s, 7, 26000, eye + v(4., 8., 0.), 80.0, 0.17, K::LEAF, &hf, &|x, y| {
        let d = (x - c.0).hypot(y - c.1);
        if (d - rr).abs() < 0.4 {
            return 0.0;
        }
        (noise(v(x / 5.0, y / 5.0, 0.), 3) * 1.6 + 0.4).max(0.0)
    });
    stuff(&mut s, K::LEAF, m("dry grass", [0.04, 0.07, 0.14, 0.17, 0.4, 0.35, 0.25, 0.03], 0.03, false, 0.5, Pat::Leaf, 0.3));
    (s, cam(eye, look, 26.0))
}
fn fallen_wood(o: &O) -> Made {
    let mut s = Scene::new();
    s.suns.push(sun(g(o, "az", 285.0), g(o, "up", 10.0)));
    sky(&mut s, 1.0, LAWN, 9.0);
    let hf = |x: f64, y: f64| {
        let d = (x * x + y * y).sqrt();
        5.0 * fbm(v(x / 130.0, y / 130.0, 0.), 5, 0.45, 0.0, 4)
            + 0.25 * fbm(v(x / 4.0, y / 4.0, 0.), 4, 0.5, 0.0, 5)
            + step(300.0, 3000.0, d) * 220.0 * (0.25 + fbm(v(x / 1900.0, y / 1900.0, 3.), 6, 0.5, 0.0, 8)).max(0.0)
    };
    let eye = v(-60.0, -175.0, 78.0);
    let look = v(4.0, 6.0, 0.0);
    ground(&mut s, eye, look, 30.0, 2e4, 44.0, (1100, 1100), &hf, &|_, _| K::GRASS);
    stuff(
        &mut s,
        K::GRASS,
        m("moss and heath", [0.03, 0.045, 0.075, 0.075, 0.35, 0.25, 0.15, 0.03], 0.02, false, 0.9, Pat::Grass, 1.0),
    );
    stuff(&mut s, K::BARK, m("bare trunk", [0.12, 0.22, 0.27, 0.31, 0.42, 0.42, 0.35, 0.07], 0.03, false, 0.8, Pat::Plain, 1.0));
    let ms: Vec<usize> = (0..6)
        .map(|i| {
            let mut m = Mesh::new();
            let mut r = R::new(i, 7);
            horn(
                &mut m,
                &bend(&[V::default(), v(0.1, 0., 8.0), v(r.r(-0.3, 0.3), 0.1, 17.0)], 10),
                &|t| 0.30 * (1.0 - 0.85 * t),
                8,
                K::BARK,
            );
            for _ in 0..16 {
                let z = r.r(5.0, 16.0);
                let a = r.r(0., TAU);
                let l = r.r(0.4, 2.0) * (1.0 - z / 22.0);
                let p = v(0.05, 0., z);
                m.cone(p, p + v(l * a.cos(), l * a.sin(), 0.3 * l), 0.05, 0.015, 5, false, K::BARK)
            }
            s.mesh(m)
        })
        .collect();
    let mut r = R::new(9, 9);
    for i in 0..13000u64 {
        let a = r.r(0., TAU);
        let d = 330.0 * r.u().sqrt();
        let (x, y) = (d * a.cos(), d * a.sin());
        let z = hf(x, y);
        let up = d < 26.0;
        let z1 = r.r(0.65, 1.15);
        let t = if up {
            M::rot(v(r.r(-1., 1.), r.r(-1., 1.), 0.), r.r(0.0, 0.06))
        } else {
            let b = a + r.n() * 0.09;
            let (nx, ny) = (x + 14.0 * b.cos(), y + 14.0 * b.sin());
            M::look(v(b.cos(), b.sin(), (hf(nx, ny) - z) / 14.0), Z).mul(&M::rot(Z, r.r(0., 6.)))
        };
        if up && r.u() < 0.0 {
            continue;
        }
        s.put(ms[r.i(6)], T::new(t.scale(z1), v(x, y, z + if up { -0.2 } else { 0.25 })), i)
    }
    let _ = sea;
    let _: Option<Breath> = None;
    (s, cam(eye, look, 36.0))
}
