/// source: docking speed 0.3->0.03 m/s (search; t in s)
pub fn dock(o: &O) -> Result<(Scene, Cam), crate::request::Fault> {
    let t = g(o, "t", 0.0);
    let mut s = Scene::new();
    let (_, rec) = load("three-to-the-moon", &[]);
    let hd = Hand::of(&rec);
    let st = style(&J::Nil, &rec, 1968.0);
    let low = (g(o, "sunup", 3.0) + t * g(o, "sunrate", 0.066)).to_radians();
    let sa = g(o, "sunaz", 75.0).to_radians();
    s.suns.push(sun(v(low.cos() * sa.sin(), low.cos() * sa.cos(), low.sin()), 1.0));
    let mut w = Globe::new(v(0., 0., -6.371e6 - 4.1e5), 6.371e6, Kind::Living, 4);
    w.cloud = 0.5;
    w.towns = 0.004;
    w.turn = M::rot(v(1., 0., 0.), -0.00113 * t).mul(&M::rot(v(0.4, 0.7, 0.5), g(o, "turn", 1.9)));
    s.far.push(Box::new(w));
    let home = try_make(&o.get("id").cloned().unwrap_or("mars-atom".into()), &changes(o))?;
    let (_, hi) = home.bounds();
    let ax = M::look(v(-1., 0., 0.), v(0., 0., 1.));
    let ht = T::new(ax, v(0., 0., 0.));
    let port_ = v(-hi.2, 0., 0.);
    home.put(&mut s, &ht, &|_| true);
    let r = 1.95;
    let dist = |t: f64| -> f64 {
        let left = 60.0 - t;
        if left <= 0.0 {
            0.0
        } else if left < 30.0 {
            0.03 * left + 0.00015 * left * left * left / 30.0
        } else {
            let a = 0.9 + 0.135;
            a + (left - 30.0) * 0.0435 * 1.0 + (left - 30.0).powi(2) * 0.0043
        }
    };
    let d = dist(t);
    let mut m = Mesh::new();
    let hs = 2.0 * r;
    service(&mut m, &T::ONE, r, hs, &st, true, 4);
    let zt = hs - 0.1 * r + capsule(&mut m, &tt(v(0., 0., hs - 0.1 * r)), r, 0.57, 1.42 * r, &hd, &st, K::WHITE, K::CARBON, 4);
    parts::port(&mut m, &tt(v(0., 0., zt + 0.10)), 0.62, &hd, false);
    let wob = 0.010 * (-(t / 30.0)).exp();
    let rot = M::look(v(1., wob * (t * 0.21).sin(), wob * (t * 0.17).cos()).norm(), v(0., 0.3, 1.0));
    let end = v(-hi.2 - 0.02 - d, 0., 0.);
    let ct = T::new(rot, end - rot.ap(v(0., 0., zt + 0.16)));
    for sd in [-1.0, 1.0] {
        let b = T::new(M::look(v(sd, 0., 0.), v(0., 0., 1.)), v(sd * r * 1.0, 0., hs * 0.35));
        m.rod(b.p, b.ap(v(0., 0., 0.8)), 0.05, 10, K::ALU);
        for i in 0..3 {
            m.block(&T::new(b.m, b.ap(v(0., 0., 1.75 + 1.98 * i as f64))), v(1.8, 0.03, 1.9), 0.004, K::CELL)
        }
    }
    s.place(m, ct);
    for k in 0..4 {
        let a = TAU * (k as f64 + 0.5) / 4.0;
        let tick = ((t * 0.5 + k as f64 * 0.73).fract() < 0.08) && t < 58.0;
        if tick {
            let p = ct.ap(round(a) * (r * 1.12) + v(0., 0., hs * 0.72 + 0.2));
            let f = Fire {
                p,
                dir: ct.m.ap(v(0., 0., 1.)),
                re: 0.07,
                burn: Burn::Storable,
                thrust: 440.0,
                piece: 0,
                stage: 0,
                eps: 40.0,
                pc: 7e5,
                small: true,
            };
            let mut j = Jet::new(&[f], 0.0, t, 1968.0, 1.0);
            j.long = 4.5;
            s.far.push(Box::new(j))
        }
    }
    s.spot(ct.ap(v(0.9 * r, 0., hs + 0.4)), v(1., 0., -0.05), 0.20, 0.08, 22.0, 5000.0);
    let (az, el) = (g(o, "az", -38.0).to_radians(), g(o, "el", 12.0).to_radians());
    let f = port_ + v(g(o, "lx", -2.5), 0., 0.);
    let e = f + v(el.cos() * az.sin(), -el.cos() * az.cos(), el.sin()) * g(o, "far", 26.0);
    Ok((s, cam(e, f, v(0., 0., 1.), g(o, "lens", 32.0))))
}
