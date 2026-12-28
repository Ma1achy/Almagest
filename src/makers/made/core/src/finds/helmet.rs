fn helmet(o: &O) -> Made {
    let mut s = Scene::new();
    s.suns.push(sun(g(o, "az", 235.0), g(o, "up", 15.0)));
    let hf = |x: f64, y: f64| {
        let d = (x * x + y * y).sqrt();
        0.12 * fbm(v(x / 3.0, y / 3.0, 0.), 5, 0.5, 0.0, 4) * step(0.3, 1.5, d)
            + 0.25 * craters(x + 21.0, y + 5.0, 20.0, 0.12, 9, 0.5) * step(0.35, 1.2, d)
            + 0.006 * fbm(v(x * 9.0, y * 9.0, 0.), 4, 0.6, 0.0, 6)
            - 0.03 * (-(d / 0.14).powi(2)).exp()
            + step(300.0, 2500.0, y) * 340.0 * (0.25 + fbm(v(x / 1500.0, y / 1500.0, 0.), 5, 0.5, 0.0, 9)).max(0.0)
    };
    let eye = v(-0.25, -1.25, 0.52);
    let look = v(0.05, 0., 0.14);
    ground(&mut s, eye, look, 0.2, 2e4, 44.0, (1500, 1500), &hf, &|_, _| K::REGO);
    strew(&mut s, 4, 600, V::default(), 0.45, 40.0, 0.25, K::REGO, &hf, &|x, y| (x + 0.25).abs() + (y + 1.25).abs() > 0.8);
    let mut h = Mesh::new();
    let r = 0.165;
    let cup: Vec<(f64, f64)> = (0..=30)
        .map(|i| {
            let a = -PI * 0.5 + (PI * 0.5 + 0.22) * i as f64 / 30.0;
            (r * a.cos().max(0.0), r * a.sin())
        })
        .collect();
    h.turned(&T::ONE, &cup, 90, 0., TAU, 1.0, K::HULL);
    let inn: Vec<(f64, f64)> = cup.iter().rev().map(|p| (p.0 * 0.955, p.1 * 0.955)).collect();
    h.turned(&T::ONE, &inn, 90, 0., TAU, 1.0, K::RUBBER);
    h.torus(&T::at(v(0., 0., r * 0.22)), r * 0.965, 0.0085, 90, 12, K::BARE);
    let gl: Vec<(f64, f64)> = (0..=26)
        .map(|i| {
            let a = 0.24 + (PI * 0.5 - 0.24) * i as f64 / 26.0;
            (r * 0.95 * a.cos().max(0.0), r * 0.95 * a.sin())
        })
        .collect();
    h.turned(&T::ONE, &gl, 90, 0., TAU, 1.0, K::GLASS);
    h.torus(&T::new(M::look(v(-0.35, -0.93, -0.28), Z), v(-0.35, -0.93, -0.28) * (r * 0.985)), 0.046, 0.009, 40, 10, K::BARE);
    h.rod(v(-0.35, -0.93, -0.28) * (r * 0.96), v(-0.35, -0.93, -0.28) * (r * 1.05), 0.030, 30, K::BARE);
    stuff(&mut s, K::HULL, m("scuffed white", [0.12, 0.60, 0.66, 0.68, 0.7, 0.6, 0.5, 0.1], 0.04, false, 0.4, Pat::Wall, 0.25));
    let mut so = Mesh::new();
    sheet(
        &mut so,
        60,
        40,
        &|u, w| {
            let a = if u >= 1.0 { 0.0 } else { u * TAU };
            let q = 0.148 * w;
            let (x, y) = (q * a.cos(), q * a.sin());
            v(x, y, -0.035 + 0.02 * fbm(v(x * 25.0, y * 25.0, 0.), 4, 0.6, 0.0, 5))
        },
        K::SAND,
    );
    earth(&mut s, [0.03, 0.04, 0.06, 0.09, 0.15, 0.2, 0.15, 0.04]);
    let mut rr = R::new(8, 8);
    for i in 0..9 {
        let a = i as f64 * 2.4;
        let q = 0.022 * (i as f64).sqrt();
        let b = v(q * a.cos(), q * a.sin(), -0.03);
        let top = b + v(0.35 * q * a.cos() + rr.r(-0.01, 0.01), 0.35 * q * a.sin(), rr.r(0.06, 0.125));
        horn(&mut so, &bend(&[b, b.mix(top, 0.5) + v(0.004, 0., 0.), top], 8), &|_| 0.0016, 6, K::LEAF);
        for k in 0..3 {
            let t = a + TAU * k as f64 / 3.0;
            let d = v(t.cos(), t.sin(), 0.25);
            let n = v(-t.sin(), t.cos(), 0.);
            sheet(
                &mut so,
                6,
                8,
                &|u, w| {
                    top + d * (0.034 * w) + n * ((u - 0.5) * 0.026 * (w * PI).sin().powf(0.7)) - Z * (0.012 * w * w)
                        + Z * (0.4 * (u - 0.5).powi(2) * 0.03)
                },
                K::LEAF,
            )
        }
    }
    let t = T::new(M::rot(v(1.0, 0.25, 0.), 0.30), v(0.05, 0., hf(0.05, 0.) + 0.150));
    s.place(h, t);
    s.place(so, t);
    stuff(&mut s, K::LEAF, m("leaves", [0.02, 0.035, 0.13, 0.065, 0.45, 0.25, 0.09, 0.03], 0.035, false, 0.45, Pat::Leaf, 0.03));
    (s, cam(eye, look, 42.0))
}
fn hexes(o: &O) -> Made {
    let mut s = Scene::new();
    s.stars = 0.0;
    let r = 3.0;
    let h = 2.9;
    let k6 = |i: usize, q: f64| {
        let a = PI / 3.0 * i as f64;
        v(q * a.cos(), q * a.sin(), 0.)
    };
    let mut c = Mesh::new();
    let inner = 1.55;
    for i in 0..6 {
        let (a, b) = (k6(i, r), k6(i + 1, r));
        let (p, q) = (k6(i, inner), k6(i + 1, inner));
        for (z, up) in [(0.0, true), (-0.22, false)] {
            let z = Z * z;
            if up {
                c.quad(p + z, a + z, b + z, q + z, K::ROCK)
            } else {
                c.quad(q + z, b + z, a + z, p + z, K::ROCK)
            }
        }
        c.quad(p, q, q - Z * 0.22, p - Z * 0.22, K::ROCK);
        c.rod(p + Z * 0.95, q + Z * 0.95, 0.035, 8, K::BARE);
        c.rod(p, p + Z * 0.95, 0.025, 8, K::BARE);
        c.rod(p.mix(q, 0.5), p.mix(q, 0.5) + Z * 0.95, 0.015, 6, K::BARE);
        let open = i == 1 || i == 4;
        let n = -(a + b).norm();
        let d = (b - a).norm();
        if open {
            for (e, sg) in [(a, 1.0), (b, -1.0)] {
                c.beam(e + d * (sg * 0.35), e + d * (sg * 0.35) + Z * (h - 0.22), 0.12, 0.7, n, K::ROCK)
            }
        } else {
            c.quad(a, b, b + Z * h, a + Z * h, K::ROCK);
            let mut u = R::new(i as u64, 4);
            for j in 0..5 {
                let z = 0.25 + 0.48 * j as f64;
                c.beam(a + n * 0.16 + Z * z, b + n * 0.16 + Z * z, 0.30, 0.04, Z, K::ROCK);
                let mut t = 0.22;
                while t < r - 0.3 {
                    let w = u.r(0.045, 0.085);
                    if u.u() < 0.95 {
                        let hh = u.r(0.28, 0.39);
                        let lean = if u.u() < 0.1 { 0.06 } else { 0.0 };
                        let p = a + d * (t + w * 0.5) + n * 0.17 + Z * (z + 0.02);
                        c.beam(p, p + Z * hh + d * lean, 0.22, w * 0.88, d, [K::SAND, K::SPUNROCK, K::LIME, K::ROOF][u.i(4)])
                    }
                    t += w
                }
            }
        }
    }
    let id = s.mesh(c);
    for j in -9..=9i64 {
        for (x, y, n) in [(0i64, 0i64, 0u64), (0, 1, 1), (0, -1, 2), (0, 2, 3)] {
            let _ = x;
            let (cx, cy) = (0.0, y as f64 * r * 3f64.sqrt());
            let k = ((j + 20) as u64) * 7 + n;
            s.put(id, T::at(v(cx, cy, j as f64 * h)), k);
            let mut b = Mesh::new();
            let lit = unit(hash2(k, 3)) < 0.86;
            if lit {
                let p = v(cx, cy, j as f64 * h + 2.35) + k6((k % 6) as usize, 2.2);
                b.ball(&T::at(p), 0.09, 16, K::LAMP);
                s.place(b, T::ONE);
                s.lamp(p, 0.09, 1.1, 3500.0)
            }
        }
    }
    stuff(
        &mut s,
        K::LAMP,
        Mat { glow: 12.0, kelvin: 3500.0, listed: true, ..m("lamp", [0.8; 8], 0.04, false, 0.5, Pat::Lamp, 1.0) },
    );
    stuff(&mut s, K::ROCK, m("basalt", [0.06, 0.10, 0.12, 0.14, 0.17, 0.2, 0.2, 0.1], 0.04, false, 0.5, Pat::Rock, 1.2));
    earth(&mut s, [0.10, 0.17, 0.24, 0.32, 0.36, 0.35, 0.3, 0.06]);
    stuff(&mut s, K::BARE, m("brass", [0.2, 0.3, 0.55, 0.68, 0.8, 0.9, 0.9, 0.9], 0.6, true, 0.3, Pat::Plain, 1.0));
    s.murk = Some(Murk {
        scat: V::all(g(o, "haze", 0.012)),
        take: V::default(),
        g: 0.4,
        day: V::default(),
        fade: V::default(),
        up: Z,
        top: 60.0,
        reach: 60.0,
        sea: false,
    });
    (s, cam(v(-1.35, -1.15, 1.75), v(0.55, 1.25, -1.6), 20.0))
}
