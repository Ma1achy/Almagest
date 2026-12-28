fn crossing(o: &O) -> Made {
    let mut s = Scene::new();
    s.suns.push(sun(g(o, "az", 62.0), g(o, "up", 17.0)));
    sky(&mut s, 1.0, [0.05, 0.05, 0.08, 0.08, 0.3, 0.2, 0.1, 0.03], 900.0);
    let hf = |x: f64, y: f64| {
        let mut z = 0.55 * fbm(v(x / 7.0, y / 7.0, 0.), 6, 0.58, 0.0, 4) - 0.0006 * (x * x + y * y);
        for (cx, cy, r) in [(-15.0, 5.0, 10.5), (17.0, 9.0, 11.0)] {
            let d = ((x - cx) as f64).hypot(y - cy) / r;
            z -= 1.7 * (1.0 - step(0.7, 1.1, d))
        }
        let w = 0.42 * (x / 7.0f64).sin() - 3.4 + 0.0 * x;
        let on = step(-9.0, -7.5, x) * (1.0 - step(0.0, 0.8, x));
        for sg in [-1.0, 1.0] {
            let e = (y - w - sg * 0.95).abs();
            z -= 0.10 * on * (1.0 - step(0.10, 0.22, e)) * (0.7 + 0.3 * (x * 14.0).sin())
        }
        z
    };
    let eye = v(-3.0, -26.0, 7.5);
    let look = v(0.8, 0., 0.6);
    ground(&mut s, eye, look, 5.0, 500.0, 44.0, (1500, 1500), &hf, &|_, _| K::SAND);
    earth(&mut s, [0.05, 0.08, 0.11, 0.15, 0.22, 0.25, 0.2, 0.05]);
    strew(&mut s, 6, 1300, V::default(), 4.0, 90.0, 5.0, K::SPUNROCK, &hf, &|x, y| {
        (x - 0.5).abs() > 5.5 && y > -15.0 && ((x + 15.0f64).hypot(y - 5.0) > 11.0) && ((x - 17.0f64).hypot(y - 9.0) > 11.5)
            || y > 12.0
    });
    stuff(&mut s, K::SPUNROCK, m("sand grain", [0.12, 0.22, 0.28, 0.34, 0.4, 0.4, 0.3, 0.08], 0.05, false, 0.3, Pat::Rock, 3.0));
    let mut w = Mesh::new();
    for (cx, cy, r) in [(-15.0, 5.0, 10.4), (17.0, 9.0, 10.9)] {
        let n = w.t.len();
        lump(
            &mut w,
            120,
            &|d| {
                let q = v(d.0 / r, d.1 / r, d.2 / 2.1);
                1.0 / q.len() * (1.0 + 0.03 * noise(d * 2.0, 5))
            },
            K::WATER,
        );
        for t in &mut w.t[n..] {
            for p in &mut t.p {
                p[0] += cx as f32;
                p[1] += cy as f32;
                p[2] -= 1.0
            }
        }
    }
    s.place(w, T::ONE);
    stuff(&mut s, K::WATER, m("drop", [0.03, 0.04, 0.045, 0.045, 0.01, 0.001, 0.001, 0.01], 0.022, false, 0.02, Pat::Plain, 1.0));
    stuff(&mut s, K::BARK, m("splinter wood", WOOD, 0.03, false, 0.6, Pat::Bark, 0.5));
    let mut b = Mesh::new();
    let (l, r) = (4.4, 0.95);
    for i in 0..14 {
        let (a0, a1) = (TAU * i as f64 / 14.0 + 0.03, TAU * (i + 1) as f64 / 14.0 - 0.03);
        sheet(
            &mut b,
            4,
            40,
            &|u, t| {
                let x = (t - 0.5) * l;
                let q = r * (1.0 - (2.0 * t - 1.0).abs().powf(3.2)).max(0.02).powf(0.5);
                let a = mix(a0, a1, u);
                v(x, q * a.cos(), q * a.sin())
            },
            K::BARK,
        )
    }
    let mut hull = Mesh::new();
    lump(
        &mut hull,
        40,
        &|d| {
            let q = v(d.0 / (l * 0.485), d.1 / (r * 0.96), d.2 / (r * 0.96));
            1.0 / (q.0.abs().powf(3.0) + (q.1 * q.1 + q.2 * q.2).powf(1.5)).powf(1.0 / 3.0)
        },
        K::DARK,
    );
    b.add(&hull, &T::ONE);
    for x in [-1.3, 0.0, 1.3] {
        b.torus(&T::new(M::look(v(1., 0., 0.), Z), v(x, 0., 0.)), r * 1.0, 0.05, 50, 8, K::BARE)
    }
    for x in [-1.35, 1.35] {
        for sg in [-1.0, 1.0] {
            let c = v(x, sg * 1.0, -0.72);
            let t = T::new(M::look(v(0., 1., 0.), Z), c);
            b.torus(&t, 0.50, 0.075, 40, 10, K::BARK);
            b.rod(c - v(0., 0.1, 0.), c + v(0., 0.1, 0.), 0.11, 14, K::BARE);
            for k in 0..6 {
                let a = PI * k as f64 / 6.0;
                let e = v(a.cos(), 0., a.sin()) * 0.5;
                b.rod(c - e, c + e, 0.028, 6, K::BARK)
            }
        }
        b.rod(v(x, -1.0, -0.72), v(x, 1.0, -0.72), 0.06, 10, K::BARE)
    }
    for x in [-0.65, 0.65, 1.55] {
        let t = T::new(M::look(v(0., -1., 0.25), Z), v(x, -r * 0.93 * if x > 1.0 { 0.86 } else { 1.0 }, 0.24));
        b.torus(&t, 0.20, 0.045, 30, 8, K::BARE);
        let mut q = Mesh::new();
        q.turned(&t, &[(0.0, 0.03), (0.19, 0.03)], 24, 0., TAU, 0.5, K::ROOM);
        b.add(&q, &T::ONE)
    }
    b.rod(v(-0.2, 0., r * 0.9), v(-0.2, 0., r + 0.75), 0.05, 8, K::BARE);
    b.ball(&T::at(v(-0.2, 0., r + 0.8)), 0.10, 14, K::BARE);
    let x0 = 2.6;
    let y0 = 0.42 * (x0 / 7.0f64).sin() - 3.4;
    stuff(&mut s, K::ROOM, Mat { glow: 90.0, kelvin: 2700.0, ..m("lit port", [0.5; 8], 0.04, false, 0.5, Pat::Plain, 1.0) });
    stuff(&mut s, K::BARE, m("brass", [0.2, 0.3, 0.55, 0.68, 0.8, 0.9, 0.9, 0.9], 0.6, true, 0.3, Pat::Plain, 1.0));
    s.place(b, T::new(M::rot(Z, 0.05).mul(&M::rot(v(0., 1., 0.), -0.04)), v(x0, y0, hf(x0, y0) + 1.26)));
    (s, soft(cam(eye, look, 50.0), 500.0, v(2.6, -4.0, 1.0)))
}
fn all_the_way(o: &O) -> Made {
    let mut s = Scene::new();
    s.suns.push(sun(g(o, "az", 238.0), g(o, "up", 30.0)));
    sky(&mut s, 1.0, SAND, 9.0);
    let layer = |z: f64, x: f64| fbm(v(x * 0.25, 0.0, z * 3.0), 5, 0.6, 0.0, 6);
    let n = 11;
    let mut z = 2.55;
    let mut size = 0.98;
    let mut at = vec![];
    for _ in 0..n {
        let h = 0.36 * size;
        z -= h;
        at.push((z, size));
        size *= 0.80
    }
    let list = at.clone();
    let face = move |x: f64, z: f64| {
        let mut d = 0.10 * fbm(v(x * 1.4, z * 2.6, 0.), 6, 0.55, 0.0, 4) + 0.05 * layer(z, x);
        for (c, q) in &list {
            let e = ((x / (0.62 * q)).powi(2) + ((z - c - 0.12 * q) / (0.34 * q)).powi(2)).sqrt();
            d += 0.26 * q * (1.0 - step(0.85, 1.25, e))
        }
        d
    };
    let mut w = Mesh::new();
    sheet(
        &mut w,
        1100,
        700,
        &|u, t| {
            let x = (u - 0.5) * 9.0;
            let z = t * 3.15 - 0.45;
            v(x, 0.0 + face(x, z), z)
        },
        K::ROCK,
    );
    let top = |x: f64, y: f64| 2.70 + 0.05 * fbm(v(x, y, 0.), 4, 0.6, 0.0, 3) + 0.02 * y;
    sheet(
        &mut w,
        300,
        80,
        &|u, t| {
            let x = (u - 0.5) * 9.0;
            let y = 0.0 + t * 9.0;
            v(x, if t == 0.0 { face(x, 2.70) } else { y + 0.1 }, top(x, y))
        },
        K::GRASS,
    );
    s.place(w, T::ONE);
    stuff(&mut s, K::ROCK, m("layered clay", [0.08, 0.13, 0.19, 0.26, 0.32, 0.35, 0.3, 0.06], 0.02, false, 0.9, Pat::Rock, 1.6));
    turf(&mut s, 5, 6000, v(0., 1.2, 0.), 8.0, 0.22, K::LEAF, &top, &|_, y| if y > 0.12 { 1.0 } else { 0.0 });
    stuff(&mut s, K::LEAF, m("grass", LAWN, 0.03, false, 0.5, Pat::Leaf, 0.3));
    let hf = |x: f64, y: f64| -0.42 + 0.06 * fbm(v(x * 1.5, y * 1.5, 0.), 5, 0.6, 0.0, 9) + 0.25 * (y + 0.7).max(0.0);
    let eye = v(-0.9, -4.6, 2.25);
    let look = v(0.0, 0., 1.42);
    ground(&mut s, eye, look, 0.5, 60.0, 50.0, (500, 500), &hf, &|_, _| K::SAND);
    earth(&mut s, [0.07, 0.12, 0.17, 0.23, 0.3, 0.33, 0.28, 0.06]);
    stuff(&mut s, K::SHELL, m("fossil shell", [0.07, 0.10, 0.13, 0.17, 0.2, 0.25, 0.2, 0.08], 0.035, false, 0.6, Pat::Rock, 0.5));
    for (i, (z, q)) in at.iter().enumerate() {
        let mut r = R::new(i as u64, 9);
        s.place(
            dome(0.36, i as u32 + 3, K::SHELL),
            T::new(
                M::rot(v(1., r.r(-0.6, 0.6), 0.), r.r(0.10, 0.18)).mul(&M::rot(Z, r.r(-0.5, 0.5))).scale(*q * 1.12),
                v(r.r(-0.03, 0.03) * q, 0.02 * q, *z),
            ),
        )
    }
    let mut t = Mesh::new();
    t.rod(v(0.62, -0.62, -0.42), v(0.86, 0.05, 0.62), 0.018, 10, K::BARK);
    t.block(&T::new(M::rot(v(1., 0., 0.), -0.5), v(0.61, -0.66, -0.42)), v(0.16, 0.02, 0.2), 0.004, K::STEEL);
    s.place(t, T::ONE);
    (s, cam(eye, look, 34.0))
}
fn five_worlds(o: &O) -> Made {
    let mut s = Scene::new();
    s.stars = g(o, "stars", 9e4);
    s.suns.push(star(way(g(o, "az", 262.0), g(o, "up", 12.0)), 0.25, 5500.0, 1.0));
    let r = 6.0e6;
    let big = 6.2e7;
    let n = v(0.10, -0.42, 0.90).norm();
    let (x, y) = frame(n);
    let tn = g(o, "turn", 4.35);
    let near = (x * tn.cos() + y * tn.sin()) * big;
    for i in 0..5 {
        let a = TAU * i as f64 / 5.0 + tn;
        let c = (x * a.cos() + y * a.sin()) * big;
        let kind = [Kind::Living, Kind::Bare, Kind::Ice, Kind::Living, Kind::Bare][i];
        let mut w = Globe::new(c, r, kind, 20 + i as u32);
        w.turn = M::rot(v(0.3, 0.8, 0.4), 1.7 * i as f64);
        w.tint = [
            [0.2; 8],
            [0.06, 0.09, 0.15, 0.27, 0.35, 0.35, 0.3, 0.06],
            [0.4; 8],
            [0.2; 8],
            [0.12, 0.17, 0.18, 0.19, 0.24, 0.3, 0.3, 0.07],
        ][i];
        w.cloud = 0.5;
        s.far.push(Box::new(w))
    }
    (
        s,
        cam(
            near + v(g(o, "ex", 1.5e7), g(o, "ey", -4.2e7), g(o, "ez", 1.7e7)),
            near.mix(v(0., 2.2e7, 0.), g(o, "k", 0.62)),
            g(o, "lens", 23.0),
        ),
    )
}
