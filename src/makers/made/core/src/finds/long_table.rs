fn long_table(o: &O) -> Made {
    let mut s = Scene::new();
    s.suns.push(star(way(g(o, "az", 70.0), g(o, "up", 9.0)), 0.27, 5400.0, g(o, "sun", 1.0)));
    sky(&mut s, g(o, "air", 0.6), SAND, 3.0);
    earth(&mut s, [0.06, 0.11, 0.15, 0.2, 0.26, 0.3, 0.25, 0.06]);
    let hf = |x: f64, y: f64| {
        0.05 * fbm(v(x / 2.5, y / 2.5, 0.), 5, 0.5, 0.0, 4) + 0.007 * ((y + 0.3 * x) * 30.0 + 3.0 * noise(v(x, y, 0.), 4)).sin()
            - 0.0
            + step(120.0, 1800.0, y) * 260.0 * (0.05 + fbm(v(x / 900.0, y / 900.0, 0.), 6, 0.5, 0.0, 9)).max(0.0)
    };
    let eye = v(-1.55, -2.7, 1.62);
    let look = v(0.35, 5.0, 0.72);
    ground(&mut s, eye, look, 0.7, 2e4, 44.0, (1200, 1200), &hf, &|_, _| K::SAND);
    stuff(&mut s, K::ROCK, m("table stone", [0.10, 0.17, 0.21, 0.24, 0.28, 0.3, 0.3, 0.1], 0.03, false, 0.7, Pat::Rock, 1.0));
    let n = 13;
    let mut t = Mesh::new();
    let l = n as f64 * 1.0;
    t.block(&T::at(v(0., l * 0.5 - 0.6, 0.74)), v(1.25, l + 0.4, 0.09), 0.02, K::ROCK);
    let mut y = 0.0;
    while y < l {
        t.block(&T::at(v(0., y, 0.34)), v(0.75, 0.24, 0.72), 0.02, K::ROCK);
        y += 2.0
    }
    s.place(t, T::ONE);
    let mut p = Mesh::new();
    p.turned(
        &T::ONE,
        &[(0.0, 0.0), (0.075, 0.0), (0.135, 0.022), (0.136, 0.027), (0.08, 0.010), (0.0, 0.010)],
        60,
        0.,
        TAU,
        0.5,
        K::LIME,
    );
    p.turned(&T::at(v(0., 0., 0.002)), &[(0.078, 0.010), (0.0, 0.014)], 40, 0., TAU, 0.5, K::SAND);
    let plate = s.mesh(p);
    let mut c = Mesh::new();
    c.turned(
        &T::ONE,
        &[(0.0, 0.0), (0.03, 0.0), (0.038, 0.05), (0.036, 0.10), (0.033, 0.10), (0.034, 0.05), (0.0, 0.02)],
        40,
        0.,
        TAU,
        0.5,
        K::BARE,
    );
    let cup = s.mesh(c);
    let mut st = Mesh::new();
    st.turned(
        &T::ONE,
        &[(0.0, 0.47), (0.17, 0.47), (0.19, 0.44), (0.12, 0.38), (0.10, 0.1), (0.16, 0.0)],
        40,
        0.,
        TAU,
        0.6,
        K::ROCK,
    );
    let seat = s.mesh(st);
    stuff(&mut s, K::BARE, m("tarnished cup", [0.2, 0.25, 0.3, 0.34, 0.4, 0.5, 0.6, 0.7], 0.4, true, 0.35, Pat::Plain, 1.0));
    for i in 0..n {
        for sg in [-1.0, 1.0] {
            let mut r = R::new(i as u64, if sg > 0.0 { 1 } else { 2 });
            let y = i as f64 * 1.0;
            s.put(plate, T::at(v(sg * 0.42, y + r.r(-0.02, 0.02), 0.785)), 1);
            s.put(cup, T::at(v(sg * 0.32, y + 0.2 * sg, 0.785)), 1);
            let z = hf(sg * 0.95, y);
            s.put(seat, T::new(M::rot(v(1., r.u(), 0.), r.r(-0.03, 0.03)), v(sg * 0.98, y, z - 0.03)), 1)
        }
    }
    (s, cam(eye, look, 28.0))
}
fn two_fell(o: &O) -> Made {
    let mut s = Scene::new();
    s.suns.push(sun(g(o, "az", 295.0), g(o, "up", 15.0)));
    sky(&mut s, 1.0, SAND, 4.0);
    earth(&mut s, [0.08, 0.13, 0.18, 0.24, 0.32, 0.35, 0.3, 0.06]);
    let hf = |x: f64, y: f64| {
        let far = (x * x + y * y).sqrt();
        let (a, b) = ((x - 2.0) * 0.94 + (y - 12.0) * 0.34, -(x - 2.0) * 0.34 + (y - 12.0) * 0.94);
        let tail = if a > 5.0 { 1.0 } else { 0.0 };
        let _ = tail;
        let half = 3.7 * (1.0 - step(1.0, 9.0, a) * 0.78) * (1.0 - step(-6.0, -9.0, a) * 0.5)
            + 3.0 * (-((a - 11.0) / 1.1).powi(2)).exp();
        let e = ((b / half.max(0.3)).powi(2) + (((a - 1.0) / 11.0).abs()).powi(6)).sqrt();
        let big = if e < 1.0 { -1.7 * (1.0 - e * e).powi(2) + 0.75 * e.powi(4) } else { 0.75 * (-(e - 1.0) * 2.6).exp() };
        let q = ((x + 1.3).powi(2) + (y + 1.6).powi(2)).sqrt() / 1.0;
        let small = if q < 1.0 { -0.30 * (1.0 - q * q) } else { 0.12 * (-(q - 1.0) * 2.5).exp() };
        big + small
            + 0.10 * fbm(v(x / 2.6, y / 2.6, 0.), 6, 0.5, 0.0, 5)
            + step(60.0, 700.0, far) * 60.0 * (0.1 + fbm(v(x / 400.0, y / 400.0, 0.), 5, 0.5, 0.0, 8)).max(0.0)
    };
    let eye = v(-5.2, -8.6, 7.6);
    let look = v(0.4, 3.6, 0.0);
    ground(&mut s, eye, look, 0.8, 9e3, 44.0, (3600, 2800), &hf, &|_, _| K::SAND);
    turf(&mut s, 6, 30000, v(-1.3, -1.6, 0.), 60.0, 0.20, K::LEAF, &hf, &|x, y| {
        let (a, b) = ((x - 2.0) * 0.94 + (y - 12.0) * 0.34, -(x - 2.0) * 0.34 + (y - 12.0) * 0.94);
        if (a / 13.5).abs() < 1.0 && b.abs() < 5.5 {
            0.0
        } else if (x + 1.3).powi(2) + (y + 1.6).powi(2) < 2.6 {
            0.0
        } else {
            (0.5 + 1.6 * noise(v(x / 3.0, y / 3.0, 0.), 3)).max(0.0)
        }
    });
    stuff(&mut s, K::LEAF, m("dry grass", [0.03, 0.05, 0.12, 0.13, 0.4, 0.3, 0.2, 0.03], 0.03, false, 0.5, Pat::Leaf, 0.3));
    stuff(&mut s, K::ROOF, m("sherd", [0.05, 0.08, 0.14, 0.32, 0.4, 0.4, 0.35, 0.07], 0.03, false, 0.8, Pat::Plain, 1.0));
    stuff(&mut s, K::AMBER, m("petal", [0.15, 0.36, 0.10, 0.40, 0.55, 0.4, 0.2, 0.05], 0.03, false, 0.6, Pat::Leaf, 0.05));
    let mut p = Mesh::new();
    let mut r = R::new(2, 2);
    for _ in 0..26 {
        let a = r.r(0., TAU);
        let d = 0.35 + 1.2 * r.u();
        let (x, y) = (-1.3 + d * a.cos(), -1.6 + d * a.sin());
        let t = T::new(M::rot(r.ball(), r.r(0., 2.0)), v(x, y, hf(x, y) + 0.025));
        let (w, h) = (r.r(0.2, 0.5), r.r(0.15, 0.34));
        sheet(
            &mut p,
            8,
            4,
            &|u, q| {
                let b = (u - 0.5) * w / 0.4;
                t.ap(v(0.4 * b.sin(), 0.4 * (1.0 - b.cos()), (q - 0.5) * h * (1.0 - 0.6 * u)))
            },
            K::ROOF,
        );
    }
    for i in 0..34u64 {
        let a = r.r(0., TAU);
        let d = 0.95 * r.u().sqrt();
        let b = v(-1.3 + d * a.cos(), -1.6 + d * a.sin(), 0.);
        let b = v(b.0, b.1, hf(b.0, b.1));
        let e = b + v(0.25 * d * a.cos() + r.r(-0.04, 0.04), 0.25 * d * a.sin() - 0.03, r.r(0.30, 0.75));
        horn(&mut p, &bend(&[b, b.mix(e, 0.5) + v(0.01, 0., 0.), e], 8), &|_| 0.009, 6, K::LEAF);
        let n = v(r.r(-0.6, 0.3), -0.8, 0.9).norm();
        bloom(&mut p, &T::new(M::look(n, v(1., 0., 0.)), e), 5, 0.15, 0.15, 0.45, K::AMBER, K::LIME, i);
        for _ in 0..5 {
            let c = b.mix(e, r.u() * 0.8);
            let l = r.ball();
            let l = v(l.0, l.1, l.2.abs() * 0.5).norm() * 0.17;
            let w = l.cross(Z).norm() * 0.04;
            p.quad(c, c + l * 0.5 + w, c + l, c + l * 0.5 - w, K::LEAF)
        }
    }
    s.place(p, T::ONE);
    (s, cam(eye, look, 30.0))
}
fn eighty_one(o: &O) -> Made {
    let mut s = Scene::new();
    s.suns.push(sun(g(o, "az", 320.0), g(o, "up", 6.0)));
    sky(&mut s, 1.0, SNOW, 12.0);
    fine(&mut s, SNOW);
    let line = |y: f64| 2.0 * (y / 26.0).sin() + 1.2 * (y / 11.0 + 1.0).sin();
    let base = |x: f64, y: f64| {
        let d = (x * x + y * y).sqrt();
        0.6 * fbm(v(x / 30.0, y / 30.0, 0.), 4, 0.45, 0.0, 3)
            + 0.05 * fbm(v(x * 0.4 + 0.2 * y, y * 1.4, 2.0), 5, 0.55, 0.0, 9)
            + step(400.0, 6000.0, y) * 700.0 * (0.05 + fbm(v(x / 4000.0, y / 4000.0, 5.0), 6, 0.5, 0.0, 14)).max(0.0)
            - d * d / (2.0 * RE)
    };
    let hf = move |x: f64, y: f64| {
        let mut z = base(x, y);
        let u = x - line(y);
        if y < 300.0 && u.abs() < 1.6 {
            for sg in [-1.0, 1.0] {
                let e = (u - sg * 0.30).abs();
                z += -0.05 * (1.0 - step(0.035, 0.06, e)) + 0.012 * (-((e - 0.08) / 0.03).powi(2)).exp();
            }
            for (c, stride, ph) in [(-0.02, 0.62, 0.0), (0.95, 0.74, 0.35)] {
                let n = (y / stride + ph).floor();
                let sd = if n as i64 & 1 == 0 { 0.11 } else { -0.11 };
                let q = (((u - c - sd) / 0.055).powi(2) + ((y / stride + ph - n - 0.5) * stride / 0.15).powi(2)) as f64;
                if q < 1.0 {
                    z -= 0.085 * (1.0 - q * q)
                } else if q < 2.6 {
                    z += 0.012 * (2.6 - q)
                }
            }
        }
        let (tx, ty) = (x - line(9.5) + 3.6, y - 9.5);
        let (tx, ty) = (tx * 0.94 + ty * 0.34, -tx * 0.34 + ty * 0.94);
        let q0 = tx.hypot(ty);
        let q = tx.abs().max(ty.abs() * 0.72) * 1.35;
        if q < 2.6 {
            let z1 = base(line(9.5) - 3.6, 9.5);
            let w = 1.0 - step(1.3, 1.7, q);
            z = mix(z, z1 - 0.10, w) + 0.13 * (-((q - 1.75) / 0.22).powi(2)).exp() - 0.06 * (-(q0 / 0.16).powi(2)).exp()
        }
        z
    };
    let eye = v(-0.8, -5.0, 2.5);
    let look = v(-0.2, 8.0, 0.3);
    ground(&mut s, eye, look, 1.0, 3e4, 42.0, (2000, 1700), &hf, &|_, _| K::SAND);
    (s, cam(eye, look, 28.0))
}
fn square_paths(o: &O) -> Made {
    let mut s = Scene::new();
    s.suns.push(star(way(210.0, 40.0), 0.3, 4100.0, g(o, "moon", 0.0000035)));
    sky(&mut s, 1.0, GREY, 90.0);
    s.stars = 0.0;
    let hf = |x: f64, y: f64| 0.10 * fbm(v(x / 3.0, y / 3.0, 0.), 6, 0.55, 0.0, 6);
    let eye = v(-6.0, -24.0, 21.0);
    let look = v(0.5, 0.3, 0.);
    ground(&mut s, eye, look, 6.0, 200.0, 44.0, (1200, 1200), &hf, &|_, _| K::ROCK);
    stuff(&mut s, K::ROCK, m("wet slate", [0.03, 0.045, 0.05, 0.055, 0.08, 0.1, 0.1, 0.1], 0.04, false, 0.32, Pat::Rock, 4.0));
    let a: &[(f64, f64)] = &[(-15., -8.), (-15., 6.), (-5., 6.), (-5., -3.), (-10., -3.), (-10., 1.5), (-7.4, 1.5), (-7.4, -0.8)];
    let b: &[(f64, f64)] = &[(14., 9.), (14., -6.), (5., -6.), (5., 8.5), (-2., 8.5), (-2., -7.5), (1.6, -7.5), (1.6, 4.)];
    stuff(
        &mut s,
        K::LAMP,
        Mat {
            glow: g(o, "glow", 0.0008),
            kelvin: 6000.0,
            listed: false,
            ..m("white slime", [0.1; 8], 0.04, false, 0.4, Pat::Plain, 1.0)
        },
    );
    stuff(
        &mut s,
        K::RED,
        Mat {
            glow: g(o, "glow", 0.0005),
            kelvin: 1350.0,
            listed: false,
            ..m("orange slime", [0.1; 8], 0.04, false, 0.4, Pat::Plain, 1.0)
        },
    );
    stuff(&mut s, K::SHELL, m("shell", [0.08, 0.16, 0.24, 0.32, 0.4, 0.4, 0.3, 0.05], 0.05, false, 0.2, Pat::Shell, 0.10));
    stuff(&mut s, K::RUBBER, m("foot", [0.06, 0.12, 0.15, 0.17, 0.25, 0.2, 0.1, 0.04], 0.04, false, 0.35, Pat::Road, 1.0));
    for (p, k) in [(a, K::LAMP), (b, K::RED)] {
        let mut m = Mesh::new();
        for i in 0..p.len() - 1 {
            let (q, e) = (p[i], p[i + 1]);
            let l = ((e.0 - q.0).powi(2) + (e.1 - q.1).powi(2)).sqrt();
            let n = (l * 6.0) as usize;
            let c: Vec<V> = (0..=n)
                .map(|j| {
                    let t = j as f64 / n as f64;
                    let (x, y) = (mix(q.0, e.0, t), mix(q.1, e.1, t));
                    v(x, y, hf(x, y) + 0.01)
                })
                .collect();
            horn(&mut m, &c, &|t| 0.15 + 0.03 * noise(v(t * l * 1.5, i as f64, 0.), 3), 10, k);
            m.ball(&T::at(c[n]), 0.16, 12, k)
        }
        s.place(m, T::ONE);
        let (q, e) = (p[p.len() - 2], p[p.len() - 1]);
        let an = (e.1 - q.1).atan2(e.0 - q.0);
        s.place(snail(K::SHELL, K::RUBBER, 3.0), T::new(M::rot(Z, an).scale(2.9), v(e.0, e.1, hf(e.0, e.1) + 0.28)))
    }
    (s, cam(eye, look, 34.0))
}
