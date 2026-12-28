pub fn yard(o: &O) -> Result<(Scene, Cam), crate::request::Fault> {
    let mut ch = changes(o);
    ch.push(("state.cold".into(), "1".into()));
    ch.push(("state.done".into(), g(o, "done", 0.62).to_string()));
    let c = try_make(&o.get("id").cloned().unwrap_or("torch".into()), &ch)?;
    let mut s = Scene::new();
    let (se, sa) = (g(o, "sunup", 16.0).to_radians(), g(o, "sunaz", 65.0).to_radians());
    s.suns.push(sun(v(se.cos() * sa.sin(), se.cos() * sa.cos(), se.sin()), 1.0));
    let high = g(o, "high", 900.0) * 1e3;
    let mut w = Globe::new(v(0., 0., -6.371e6 - high), 6.371e6, Kind::Living, 4);
    w.cloud = 0.5;
    w.towns = 0.01;
    w.turn = M::rot(v(0.4, 0.7, 0.5), g(o, "turn", 2.4));
    s.far.push(Box::new(w));
    let (lo, hi) = c.bounds();
    let l = hi.2 - lo.2;
    let rr = hi.0.max(hi.1).max(-lo.0).max(8.0);
    let t = T::new(M::look(v(1., 0., 0.), v(0., 0., 1.)), v(-lo.2 - l * 0.5, 0., 0.));
    c.put(&mut s, &t, &|_| true);
    let mut m = Mesh::new();
    let half = l * 0.58;
    let w0 = rr * 1.35;
    let b = rr * 0.16;
    let th = b * 0.02;
    for (y, z) in [(-w0, -w0), (w0, -w0), (w0, w0)] {
        m.truss(v(-half, y, z), v(half, y, z), b, (2.0 * half / b / 1.1) as usize, th, v(0., 0., 1.), K::ALU)
    }
    let n = (2.0 * half / (rr * 1.1)).round() as usize;
    for i in 0..=n {
        let x = mix(-half, half, i as f64 / n as f64);
        m.truss(v(x, -w0, -w0), v(x, w0, -w0), b * 0.7, 26, th * 0.8, v(1., 0., 0.), K::ALU);
        m.truss(v(x, w0, -w0), v(x, w0, w0), b * 0.7, 26, th * 0.8, v(1., 0., 0.), K::ALU);
        for (y, z) in [(0.0, -w0 + b * 0.4), (w0 - b * 0.4, 0.0)] {
            if i % 2 == 0 {
                let d = v(0., -y, -z).norm();
                let p = v(x, y, z);
                s.spot(p + d * 0.6, d, 0.75, 0.5, 260.0 * (rr / 20.0).powi(2), 5200.0);
                m.turned(&face(p + d * 0.3, d, v(1., 0., 0.)), &[(0.0, 0.05), (0.5, 0.0)], 20, 0.0, TAU, 0.4, K::LAMP)
            }
        }
    }
    let mut q = R::new(5, 5);
    for i in 0..5 {
        let x = mix(-half, half, (i as f64 + 0.5) / 5.0);
        let base = v(x, w0 - b, w0 - b * 0.4);
        let e = v(x + q.r(-1.0, 1.0) * rr * 0.5, q.r(-0.1, 0.4) * rr, rr * q.r(0.6, 0.95));
        let k = base.mix(e, 0.5) + v(0., 0., rr * 0.55);
        parts::arm(&mut m, &[base, k, e], rr * 0.018 + 0.1)
    }
    for i in 0..4 {
        let p = v(mix(-half, half, 0.12 + 0.25 * i as f64), -w0, -w0 + b * 0.5);
        m.block(&T::at(p + v(0., 0., 2.2)), v(12.0, 5.0, 3.6), 0.2, K::WHITE);
        for k in 0..6 {
            m.block(&T::at(p + v(-4.8 + 1.9 * k as f64, -2.52, 2.6)), v(1.1, 0.05, 0.8), 0.02, K::ROOM)
        }
    }
    s.place(m, T::ONE);
    let tug = try_make("yard-tug", &[])?;
    for i in 0..6 {
        let p = v(mix(-half, half, q.u()), -rr * q.r(1.2, 1.8), rr * q.r(-0.4, 0.9));
        let a = M::rot(q.ball(), q.r(0.0, 3.0));
        let t = T::new(a, p);
        tug.put(&mut s, &t, &|_| true);
        let _ = i;
        let d = (v(p.0 * 0.95, 0., 0.) - p).norm();
        s.spot(p + d * 3.0, d, 0.35, 0.3, 30.0, 5000.0)
    }
    for i in 0..14 {
        let mut m = Mesh::new();
        parts::suited(&mut m, &T::ONE, i);
        let p = v(mix(-half * 0.8, half * 0.8, q.u()), -rr * q.r(0.35, 1.1), rr * q.r(-0.6, 0.9));
        s.place(m, T::new(M::rot(q.ball(), q.r(0.0, 3.0)), p))
    }
    let (az, el) = (g(o, "az", 25.0).to_radians(), g(o, "el", 12.0).to_radians());
    let e = v(el.cos() * az.sin(), -el.cos() * az.cos(), el.sin()) * (l * g(o, "far", 0.9));
    Ok((s, cam(e, v(g(o, "lx", 0.0) * l, 0., g(o, "lz", 0.0) * l), v(0., 0., 1.), g(o, "lens", 32.0))))
}
