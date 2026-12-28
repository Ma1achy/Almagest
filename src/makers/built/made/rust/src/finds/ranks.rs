fn ranks(o: &O) -> Made {
    let mut s = Scene::new();
    s.suns.push(sun(g(o, "az", 60.0), g(o, "up", 12.0)));
    sky(&mut s, 1.0, SAND, 2.0);
    fine(&mut s, [0.10, 0.18, 0.23, 0.28, 0.33, 0.3, 0.2, 0.05]);
    let hf = |x: f64, y: f64| {
        -0.035 * (y - 1.55)
            + 0.012 * fbm(v(x * 1.2, y * 1.2, 0.), 5, 0.5, 0.0, 3)
            + 0.0014 * (y * 90.0 + 4.0 * noise(v(x * 2.0, y * 2.0, 0.), 4)).sin()
    };
    let eye = v(-0.30, -2.05, 1.05);
    let look = v(0.02, 0.42, 0.0);
    ground(&mut s, eye, look, 0.4, 40.0, 42.0, (1100, 1300), &hf, &|_, _| K::SAND);
    let e = 9e3;
    let mut w = Mesh::new();
    w.quad(v(-e, -9.0, 0.0), v(e, -9.0, 0.0), v(e, e, 0.0), v(-e, e, 0.0), K::WATER);
    s.place(w, T::ONE);
    stuff(
        &mut s,
        K::WATER,
        m("shallow sea", [0.03, 0.07, 0.08, 0.05, 0.01, 0.0, 0.0, 0.01], 0.022, false, 0.03, Pat::Water, 0.35),
    );
    stuff(&mut s, K::SHELL, m("crab", [0.05, 0.08, 0.14, 0.36, 0.45, 0.4, 0.3, 0.05], 0.05, false, 0.35, Pat::Plain, 1.0));
    stuff(&mut s, K::DARK, m("eye", [0.02; 8], 0.05, false, 0.1, Pat::Plain, 1.0));
    let c: Vec<usize> = (0..4).map(|i| s.mesh(crab(K::SHELL, K::DARK, i))).collect();
    for j in 0..5u64 {
        for i in 0..11u64 {
            let mut r = R::new(j * 11 + i, 2);
            let (x, y) = ((i as f64 - 5.0) * 0.165 + 0.05 + r.r(-0.006, 0.006), -0.45 + j as f64 * 0.185 + r.r(-0.006, 0.006));
            s.put(c[r.i(4)], T::new(M::rot(Z, r.r(-0.10, 0.10)).scale(0.098), v(x, y, hf(x, y) + 0.001)), j * 11 + i)
        }
    }
    (s, soft(cam(eye, look, 33.0), 4.0, v(0., -0.1, 0.)))
}
fn five_spots(o: &O) -> Made {
    let mut s = Scene::new();
    s.suns.push(sun(g(o, "az", 300.0), g(o, "up", 24.0)));
    sky(&mut s, 1.0, GREY, 90.0);
    let cell = 1.6;
    let eye = v(-2.5, -13.0, 12.5);
    let look = v(0.3, 0.2, 0.0);
    let on = [(0i64, 1i64), (1, 0), (-1, -1), (0, -1), (1, -1)];
    let old = [((-2i64, 2i64), 0.55), ((-1, 1), 0.7), ((-3, 1), 0.4), ((-2, 1), 0.45), ((-1, 3), 0.3)];
    let _ = old;
    let hf = move |x: f64, y: f64| {
        let w = 0.10 * noise(v(x * 0.8, y * 0.8, 0.), 5);
        let (a, b) = ((x + w) / cell, (y + w * 0.7) / cell);
        let e = (0.5 - (a - a.round()).abs()).min(0.5 - (b - b.round()).abs()) * cell;
        let (i, j) = (a.round() as i64, b.round() as i64);
        let id = unit(hash2(i as u64, j as u64));
        let mut z =
            0.12 * (id - 0.5) - 0.22 * (1.0 - step(0.02, 0.12, e)) + 0.05 * fbm(v(x * 1.1, y * 1.1, id * 9.0), 6, 0.6, 0.0, 6);
        if on.contains(&(i, j)) {
            let d = ((a - i as f64).powi(2) + (b - j as f64).powi(2)).sqrt() * (1.0 + 0.30 * noise(v(x * 2.0, y * 2.0, 0.), 8));
            let k = step(0.45, 0.36, d);
            z += k * (0.13 + 0.10 * fbm(v(x * 4.0, y * 4.0, 1.), 5, 0.7, 0.0, 9) + 0.05 * (d * 40.0).sin())
        }
        z
    };
    let kn = move |x: f64, y: f64| {
        let w = 0.10 * noise(v(x * 0.8, y * 0.8, 0.), 5);
        let (a, b) = ((x + w) / cell, (y + w * 0.7) / cell);
        let (i, j) = (a.round() as i64, b.round() as i64);
        let d = ((a - i as f64).powi(2) + (b - j as f64).powi(2)).sqrt() * (1.0 + 0.30 * noise(v(x * 2.0, y * 2.0, 0.), 8));
        if on.contains(&(i, j)) && d < 0.42 {
            K::LEAF
        } else if unit(hash2(i as u64, j as u64)) > 0.6 {
            K::ROCK
        } else {
            K::SAND
        }
    };
    ground(&mut s, eye, look, 4.0, 90.0, 46.0, (1700, 1900), &hf, &kn);
    stuff(&mut s, K::ROCK, m("slate", [0.05, 0.075, 0.085, 0.09, 0.12, 0.15, 0.15, 0.1], 0.03, false, 0.7, Pat::Rock, 3.0));
    earth(&mut s, [0.06, 0.09, 0.105, 0.12, 0.15, 0.2, 0.2, 0.1]);
    stuff(&mut s, K::LEAF, m("map lichen", [0.05, 0.10, 0.30, 0.32, 0.45, 0.45, 0.35, 0.05], 0.02, false, 0.9, Pat::Road, 1.0));
    (s, soft(cam(eye, look, 46.0), 300.0, look))
}
pub fn busy() -> (Vec<(i64, bool)>, i64, u32) {
    let rule = |st: u8, one: bool| -> (bool, i64, u8) {
        match (st, one) {
            (0, false) => (true, 1, 1),
            (0, true) => (true, -1, 1),
            (1, false) => (true, -1, 0),
            (1, true) => (false, -1, 2),
            (2, false) => (true, 1, 9),
            (2, true) => (true, -1, 3),
            (3, false) => (true, 1, 3),
            _ => (false, 1, 0),
        }
    };
    let mut t = std::collections::BTreeMap::new();
    let (mut st, mut at, mut n) = (0u8, 0i64, 0u32);
    while st != 9 {
        let one = *t.get(&at).unwrap_or(&false);
        let (w, d, q) = rule(st, one);
        t.insert(at, w);
        at += d;
        st = q;
        n += 1;
        assert!(n < 1000)
    }
    (t.into_iter().collect(), at, n)
}
fn sorting(o: &O) -> Made {
    let mut s = Scene::new();
    s.suns.push(sun(g(o, "az", 295.0), g(o, "up", 15.0)));
    sky(&mut s, 1.0, SAND, 90.0);
    fine(&mut s, [0.10, 0.18, 0.24, 0.30, 0.36, 0.35, 0.3, 0.06]);
    let hf = |x: f64, y: f64| {
        0.16 * fbm(v(x / 5.0, y / 5.0, 0.), 6, 0.55, 0.0, 3) + 0.012 * (y * 9.0 + noise(v(x, y, 0.), 4)).sin()
            - 0.09 * (-(y / 0.8).powi(2)).exp()
    };
    let eye = v(-9.0, -14.0, 7.5);
    let look = v(-1.1, 0.0, 0.3);
    ground(&mut s, eye, look, 3.0, 400.0, 44.0, (1200, 1200), &hf, &|_, _| K::SAND);
    let (t, at, _) = busy();
    let mid = (t[0].0 + t[t.len() - 1].0) / 2;
    stuff(&mut s, K::LIME, m("white pebble", [0.4, 0.6, 0.64, 0.66, 0.7, 0.6, 0.5, 0.08], 0.04, false, 0.35, Pat::Plain, 1.0));
    stuff(
        &mut s,
        K::DARK,
        m("black pebble", [0.03, 0.035, 0.036, 0.038, 0.05, 0.06, 0.06, 0.08], 0.045, false, 0.25, Pat::Plain, 1.0),
    );
    stuff(&mut s, K::SHELL, m("shell", [0.08, 0.14, 0.22, 0.34, 0.4, 0.4, 0.3, 0.05], 0.05, false, 0.25, Pat::Shell, 0.10));
    stuff(&mut s, K::RUBBER, m("foot", [0.06, 0.12, 0.15, 0.19, 0.25, 0.2, 0.1, 0.04], 0.04, false, 0.35, Pat::Road, 1.0));
    let pos = |i: i64| {
        let mut r = R::new((i + 100) as u64, 6);
        let x = (i - mid) as f64 * 1.12;
        v(x + r.r(-0.05, 0.05), 0.10 * (x * 0.4).sin() + r.r(-0.05, 0.05), 0.)
    };
    for i in t[0].0 - 9..=t[t.len() - 1].0 + 12 {
        let dark = t.iter().any(|q| q.0 == i && q.1);
        let mut q = Mesh::new();
        let sd = (i + 200) as u32;
        let mut r = R::new(sd as u64, 8);
        let (a, b) = (r.r(0.42, 0.50), r.r(0.34, 0.42));
        lump(
            &mut q,
            40,
            &|d| 1.0 / v(d.0 / a, d.1 / b, d.2 / 0.19).len() * (1.0 + 0.07 * fbm(d * 1.5, 3, 0.5, 0.0, sd)),
            if dark { K::DARK } else { K::LIME },
        );
        let p = pos(i);
        s.place(q, T::new(M::rot(Z, r.r(0., 6.)), v(p.0, p.1, hf(p.0, p.1) + 0.13)))
    }
    let p = pos(at);
    let mut q = snail(K::SHELL, K::RUBBER, 3.0);
    q.t.shrink_to_fit();
    s.place(q, T::new(M::rot(Z, -0.25).scale(1.7), v(p.0 - 0.1, p.1 - 0.05, hf(p.0, p.1) + 0.41)));
    (s, soft(cam(eye, look, 43.0), 120.0, v(-2.0, 0., 0.)))
}
