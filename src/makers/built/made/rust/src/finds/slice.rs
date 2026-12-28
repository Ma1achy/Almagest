fn slice(o: &O) -> Made {
    let mut s = Scene::new();
    s.suns.push(sun(g(o, "az", 240.0), g(o, "up", 17.0)));
    let hf = |x: f64, y: f64| {
        let d = (x * x + y * y).sqrt();
        0.22 * fbm(v(x / 6.0, y / 6.0, 0.), 5, 0.45, 0.0, 4)
            + 0.7 * craters(x + 40.0, y, 40.0, 0.35, 5, 0.55) * step(2.5, 5.0, d)
            + 0.01 * fbm(v(x * 5.0, y * 5.0, 0.), 3, 0.6, 0.0, 6)
            - d * d / 9e4
    };
    let eye = v(-1.0, -8.2, 2.7);
    let look = v(0.3, 0., 1.15);
    ground(&mut s, eye, look, 0.8, 900.0, 42.0, (1100, 1100), &hf, &|_, _| K::SAND);
    let cheese = [0.12, 0.20, 0.46, 0.60, 0.64, 0.5, 0.4, 0.06];
    stuff(&mut s, K::SAND, m("yellow dust", cheese.map(|x| x * 0.62), 0.02, false, 0.95, Pat::Road, 1.0));
    stuff(&mut s, K::ROCK, m("yellow rock", cheese, 0.04, false, 0.5, Pat::Wall, 3.0));
    let holes: Vec<(V, f64)> = {
        let mut r = R::new(6, 6);
        (0..150)
            .map(|_| {
                let a = r.r(0., TAU);
                let d = 1.75 * r.u().sqrt();
                (v(d * a.cos(), d * a.sin(), r.r(0.0, 1.35)), r.r(0.07, 0.27))
            })
            .collect()
    };
    let dent = |p: V, n: V| {
        let mut k = 0.0f64;
        for (c, r) in &holes {
            let q = p - *c;
            let e = q.dot(n);
            let l2 = r * r - (q - n * e).dot(q - n * e);
            if l2 > 0.0 {
                let dd = l2.sqrt() - e.abs() * 0.0 - e;
                if dd > 0.0 && e.abs() < *r {
                    k = k.max(dd)
                }
            }
        }
        p - n * k.min(0.4)
    };
    let mut c = Mesh::new();
    let (a0, a1) = (deg(-72.0), deg(248.0));
    let rr = 1.7;
    let hh = 1.25;
    let wav = |a: f64| rr * (1.0 + 0.02 * noise(v(a.cos() * 2.0, a.sin() * 2.0, 0.), 3));
    sheet(
        &mut c,
        900,
        130,
        &|u, w| {
            let a = mix(a0, a1, u);
            let n = v(a.cos(), a.sin(), 0.);
            let b = w * hh;
            let bul = 0.05 * (w * PI).sin();
            dent(n * (wav(a) + bul) + Z * b, n)
        },
        K::ROCK,
    );
    sheet(
        &mut c,
        900,
        170,
        &|u, w| {
            let a = mix(a0, a1, u);
            let d = wav(a) * (1.0 - w);
            dent(v(d * a.cos(), d * a.sin(), hh), Z)
        },
        K::ROCK,
    );
    for (a, sg) in [(a0, -1.0), (a1, 1.0)] {
        let n = v(-a.sin(), a.cos(), 0.) * sg;
        sheet(
            &mut c,
            260,
            190,
            &|u, w| {
                let d = wav(a) * if sg > 0.0 { 1.0 - u } else { u };
                dent(v(d * a.cos(), d * a.sin(), w * hh), n)
            },
            K::ROCK,
        )
    }
    s.place(c, T::new(M::rot(v(1., 0.4, 0.), 0.05), v(0.3, 0.6, hf(0.3, 0.6) - 0.10)));
    let mut cl = Mesh::new();
    sheet(
        &mut cl,
        90,
        90,
        &|u, w| {
            let (x, y) = (-2.5 + 1.25 * (u - 0.5) + 0.3 * (w - 0.5), -1.4 + 1.25 * (w - 0.5) - 0.3 * (u - 0.5));
            v(x, y, hf(x, y) + 0.018 + 0.022 * noise(v(u * 6.0, w * 6.0, 0.), 7))
        },
        K::CLOTH,
    );
    stuff(&mut s, K::CLOTH, m("cloth", [0.05, 0.08, 0.09, 0.36, 0.4, 0.4, 0.3, 0.1], 0.02, false, 0.9, Pat::Plain, 1.0));
    s.place(cl, T::ONE);
    let mut k = Mesh::new();
    let z = hf(-2.4, -1.4) + 0.055;
    k.turned(
        &T::at(v(-2.5, -1.35, z)),
        &[(0.0, 0.0), (0.12, 0.0), (0.19, 0.03), (0.19, 0.036), (0.12, 0.012), (0.0, 0.012)],
        50,
        0.,
        TAU,
        0.5,
        K::LIME,
    );
    s.place(k, T::ONE);
    let e = way(16.0, 4.5);
    let mut w = Globe::new(e * 1.4e8, 6.36e6, Kind::Living, 4);
    w.turn = M::rot(v(0.4, 0.7, 0.5), 2.2);
    s.far.push(Box::new(w));
    (s, cam(eye, look, 32.0))
}
fn far_garden(o: &O) -> Made {
    let mut s = Scene::new();
    s.stars = g(o, "stars", 40.0);
    let mut b = Mesh::new();
    b.ball(&T::ONE, 6.0, 200, K::GLASS);
    let hf = |x: f64, y: f64| {
        let d = (x * x + y * y).sqrt();
        -2.2 + 0.7 * fbm(v(x / 3.0, y / 3.0, 0.), 4, 0.5, 0.0, 3) + 0.8 * (-(d / 1.7).powi(2)).exp()
    };
    let mut e = Mesh::new();
    let edge = |a: f64, z: f64| {
        let r = (5.85f64.powi(2) - z * z).max(0.0).sqrt();
        v(r * a.cos(), r * a.sin(), z)
    };
    sheet(
        &mut e,
        260,
        140,
        &|u, w| {
            let a = if u >= 1.0 { 0.0 } else { u * TAU };
            let r = 5.38 * w;
            let (x, y) = (r * a.cos(), r * a.sin());
            v(x, y, hf(x, y))
        },
        K::GRASS,
    );
    sheet(
        &mut e,
        200,
        60,
        &|u, w| {
            let a = if u >= 1.0 { 0.0 } else { -u * TAU };
            let z = mix(hf(5.38 * a.cos(), 5.38 * a.sin()), -5.849, w);
            edge(a, z)
        },
        K::SAND,
    );
    earth(&mut s, [0.04, 0.05, 0.075, 0.11, 0.18, 0.2, 0.15, 0.04]);
    s.place(e, T::ONE);
    for i in 0..3 {
        let a = PI * i as f64 / 3.0 + 0.2;
        b.torus(&T::new(M::look(v(a.cos(), a.sin(), 0.), Z), V::default()), 6.04, 0.035, 200, 8, K::BARE)
    }
    b.torus(&T::at(v(0., 0., -1.3)), 5.89, 0.05, 200, 8, K::BARE);
    s.place(b, T::ONE);
    s.spot(v(-2.6, -3.4, -1.7), v(0.55, 0.75, 1.0), 0.7, 0.08, g(o, "lamp2", 5.0), 3400.0);
    let t = tree(0.24, 5.3, 0.12, g(o, "tree", 5.0) as u64, K::BARK, Some(K::LEAF));
    s.place(t, T::at(v(-0.3, 0.2, hf(-0.3, 0.2) - 0.1)));
    stuff(&mut s, K::LEAF, m("leaves", [0.02, 0.03, 0.10, 0.055, 0.45, 0.25, 0.09, 0.03], 0.035, false, 0.45, Pat::Leaf, 0.3));
    let l = v(2.4, -1.6, 0.0);
    let z = hf(l.0, l.1);
    let mut p = Mesh::new();
    let post =
        bend(&[v(l.0, l.1, z), v(l.0, l.1, z + 2.2), v(l.0 - 0.35, l.1 + 0.1, z + 2.75), v(l.0 - 0.7, l.1 + 0.2, z + 2.55)], 26);
    horn(&mut p, &post, &|_| 0.035, 10, K::DARK);
    let c = post[26] - v(0., 0., 0.16);
    p.turned(&T::at(c + v(0., 0., 0.02)), &[(0.26, 0.0), (0.05, 0.17), (0.0, 0.18)], 40, 0., TAU, 0.5, K::DARK);
    p.ball(&T::at(c), 0.10, 24, K::LAMP);
    s.place(p, T::ONE);
    s.lamp(c, 0.10, g(o, "lamp", 9.0), 3000.0);
    stuff(
        &mut s,
        K::LAMP,
        Mat { glow: 70.0, kelvin: 3000.0, listed: true, ..m("lamp", [0.8; 8], 0.04, false, 0.5, Pat::Lamp, 1.0) },
    );
    let mut w = Mesh::new();
    let q = v(1.5, -2.6, hf(1.5, -2.6));
    w.turned(
        &T::at(q),
        &[(0.0, 0.0), (0.17, 0.0), (0.15, 0.34), (0.13, 0.34), (0.13, 0.1), (0.0, 0.1)],
        40,
        0.,
        TAU,
        0.5,
        K::BARE,
    );
    horn(
        &mut w,
        &bend(&[q + v(-0.15, 0., 0.08), q + v(-0.32, 0., 0.22), q + v(-0.42, 0., 0.42)], 14),
        &|t| 0.035 - 0.015 * t,
        12,
        K::BARE,
    );
    w.torus(&T::new(M::look(v(0., 1., 0.), Z), q + v(0.17, 0., 0.22)), 0.10, 0.012, 30, 8, K::BARE);
    s.place(w, T::ONE);
    turf(&mut s, 4, 9000, v(0., 0., 0.), 5.2, 0.24, K::LEAF, &hf, &|x, y| if x * x + y * y < 26.0 { 0.8 } else { 0.0 });
    s.suns.push(star(way(200.0, 25.0), 0.01, 5772.0, g(o, "sun", 0.00006)));
    let e = way(24.0, -7.0);
    let mut w = Globe::new(e * (5e7 / deg(3.2).sin()), 5e7, Kind::Ice, 5);
    w.tint = [0.3; 8];
    s.far.push(Box::new(w));
    (s, cam(v(-3.0, -27.0, 1.2), v(1.6, 0., -0.1), 38.0))
}
