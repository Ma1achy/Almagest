pub fn moon(o: &O) -> Result<(Scene, Cam), crate::request::Fault> {
    let id = o.get("id").cloned().unwrap_or("moon-lander".into());
    let c = try_make(&id, &changes(o))?;
    let (_, r) = load(&id, &[]);
    let mut s = Scene::new();
    s.stars = g(o, "stars", 0.0);
    let (se, sa) = (g(o, "sunup", 11.0).to_radians(), g(o, "sunaz", -60.0).to_radians());
    let sd = v(se.cos() * sa.sin(), se.cos() * sa.cos(), se.sin());
    s.suns.push(sun(sd, g(o, "au", 1.0)));
    let seed = g(o, "land", 5.0) as u32;
    let big = 60.0;
    let h0 = move |x: f64, y: f64| {
        let r = (x * x + y * y).sqrt();
        let near = step(6.0, 40.0, r);
        let far = step(2.5e3, 1.4e4, r);
        let share = |much: f64, of: &dyn Fn() -> f64| if much == 0.0 { 0.0 } else { much * of() };
        let hills = share(420.0 * far, &|| (0.45 + 0.75 * fbm(v(x / 9e3, y / 9e3, 4.0), 7, 0.48, 0.0, seed + 3)).max(0.0));
        share(near * 0.8, &|| land::craters(x + 900.0, y + 333.0, 900.0, big, seed, 0.30))
            + land::craters(x, y, big, 1.4, seed + 1, 0.45) * (0.25 + 0.75 * near)
            + if r < 60.0 { land::craters(x, y, 1.3, 0.12, seed + 2, 0.55) } else { 0.0 }
            + 0.10 * fbm(v(x * 0.35, y * 0.35, 2.0), 6, 0.55, 0.0, seed)
            + hills
            + share(3.0 * near, &|| noise(v(x / 90.0, y / 90.0, 1.0), seed))
    };
    let base = h0(0.0, 0.0);
    let (ex, ey) = (g(o, "ex", 10.0), g(o, "ey", -15.0));
    let track = move |x: f64, y: f64| -> f64 {
        let mut d = 0.0;
        let cx = 3.0 + 6.0 * ((y + 4.0) / 11.0).sin();
        for e in [-0.95, 0.95] {
            let q = (x - cx - e).abs();
            if q < 0.16 && y < 18.0 && y > -7.0 {
                d -= 0.03 * (1.0 - (q / 0.16).powi(4)) + 0.012 * (y * 18.0).sin() * (1.0 - (q / 0.16).powi(2))
            }
        }
        d
    };
    let steps: Vec<(f64, f64, f64)> = (0..90)
        .map(|i| {
            let u = i as f64 / 90.0;
            let side = if i % 2 == 0 { 0.13 } else { -0.13 };
            let a = 0.9 * (u * 5.0).sin();
            (1.6 * a + side * 1.0 - 1.4 * u * 4.0 + 0.6, -c.wide * 0.97 - 0.5 - u * 9.0, 0.3 * a)
        })
        .collect();
    let foot = move |x: f64, y: f64| -> f64 {
        let mut d = 0.0f64;
        for (a, b, _) in &steps {
            let (p, q) = ((x - a) / 0.065, (y - b) / 0.15);
            let k = p.powi(4) + q.powi(4);
            if k < 1.6 {
                d = d.min(if k < 1.0 { -0.025 + 0.006 * (y * 170.0).sin() } else { 0.012 * (1.6 - k) })
            }
        }
        d
    };
    let two = id == "moon-lander";
    let h = move |x: f64, y: f64| h0(x, y) - base + if two { track(x, y) + foot(x, y) } else { 0.0 };
    let k = |_: f64, _: f64| K::REGO;
    s.place(land::net(ex * 0.75, ey * 0.75, 0.25, 3.0e4, 760, 0.0, TAU, 1500, &h, &k), T::ONE);
    let rocks: Vec<usize> = (0..9).map(|i| s.mesh(land::stone(i + 60, K::REGO))).collect();
    let mut q = R::new(seed as u64, 17);
    for i in 0..2600 {
        let rr = 2.0 + 260.0 * q.u().powf(1.7);
        let a = q.r(0.0, TAU);
        let (x, y) = (ex * 0.6 + rr * a.cos(), ey * 0.6 + rr * a.sin());
        if (x * x + y * y).sqrt() < c.wide * 1.02 || ((x - ex).powi(2) + (y - ey).powi(2)).sqrt() < 3.5 {
            continue;
        }
        let z = (0.035 * q.u().max(1e-3).powf(-0.62)).min(1.9);
        let m = M::rot(q.ball(), q.r(0.0, TAU)).scale(z);
        s.put(rocks[i % 9], T::new(m, v(x, y, h(x, y) + z * 0.12)), i as u64)
    }
    let zf = [0.0, 0.5, 1.0, 1.5]
        .iter()
        .map(|a| {
            let p = round(a * PI) * (c.wide * 0.93);
            h(p.0, p.1)
        })
        .fold(-1e9, f64::max);
    c.put(&mut s, &T::new(M::rot(v(0., 0., 1.), g(o, "face", 0.0).to_radians()), v(0., 0., zf - 0.02)), &|_| true);
    if o.contains_key("rover") {
        let rv = try_make(&o["rover"], &[])?;
        let (x, y) = (g(o, "rx", 7.5), g(o, "ry", 4.0));
        rv.put(&mut s, &T::new(M::rot(v(0., 0., 1.), g(o, "rturn", 40.0).to_radians()), v(x, y, h(x, y) + 0.02)), &|_| true)
    }
    if g(o, "people", 1.0) > 0.0 && r.people.contains("harbour") {
        for (i, (x, y, a)) in [(g(o, "px", 3.6), g(o, "py", -7.6), 0.6), (-5.5, 3.0, 3.6)].into_iter().enumerate() {
            let mut m = Mesh::new();
            parts::suited(&mut m, &T::ONE, i as u64 + 1);
            s.place(m, T::new(M::rot(v(0., 0., 1.), a), v(x, y, h(x, y) - 0.02)))
        }
    }
    if g(o, "home", 1.0) > 0.0 {
        let d = v(g(o, "hx", -0.30), 1.0, g(o, "hz", 0.36)).norm();
        let mut w = Globe::new(d * 3.844e8, 6.371e6 * g(o, "hsize", 1.0), Kind::Living, 4);
        w.cloud = 0.55;
        w.turn = M::rot(v(0.4, 0.2, 1.0), 2.1);
        s.far.push(Box::new(w))
    }
    if g(o, "burn", 0.0) > 0.0 {
        let up = g(o, "burn", 0.0);
        for p in s.inst.iter_mut() {
            let _ = p;
        }
        for mut j in jets(&c, &T::at(v(0., 0., zf + up)), &|f| f.stage == 0, 0.0, 1.0, 1.0) {
            j.long = j.long.min(up + 2.0);
            j.lamps(&mut s);
            s.far.push(Box::new(j))
        }
    }
    let eye = v(ex, ey, h(ex, ey) + g(o, "eye", 1.55));
    let look = v(g(o, "lx", 0.0), g(o, "ly", 0.0), g(o, "lz", 2.6));
    Ok((s, cam(eye, look, v(0., 0., 1.), g(o, "lens", 32.0))))
}
