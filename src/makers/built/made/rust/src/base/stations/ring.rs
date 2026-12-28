pub fn ring(o: &O) -> (Scene, Cam) {
    let r = Rec::load("great-ring");
    let mut s = Scene::new();
    let mut q = R::new(r.seed, 1);
    let big = r.radius;
    let mut gl = Globe::new(V::default(), 6.36e6, Kind::Living, g(o, "world", 12.0) as u32);
    gl.cloud = g(o, "cloud", 0.40);
    gl.sea = 0.10;
    gl.towns = 0.02;
    let ew = g(o, "edge", 17e3);
    let c = v(0., 0., big);
    let axis = v(0., 1., 0.);
    let wz = r.length * 0.5 - ew;
    let ring = Ring { c: c - axis * wz, axis, r: big, w: r.length, wall: 1.15e5, land: gl, hole: Some((v(0., 0., 0.), 9000.0)) };
    let el = g(o, "sunup", 9.0).to_radians();
    let az = g(o, "sunaz", 35.0).to_radians();
    s.suns.push(sun(v(az.cos() * el.cos(), -az.sin() * el.cos(), el.sin()), 1.0));
    let shore = |x: f64, y: f64| 0.5 * x * 0.12 + y * 0.03 + 260.0 * noise(v(x / 1500.0, y / 1500.0, 1.0), 6);
    let hf = move |x: f64, y: f64| {
        let d = (x * x + y * y).sqrt();
        let k = 34.0 * (fbm(v(x / 900.0, y / 900.0, 0.2), 7, 0.47, 0.0, 9) + 0.12)
            + 1.4 * fbm(v(x / 25.0, y / 25.0, 0.), 5, 0.55, 0.0, 19);
        let bay = step(-60.0, 260.0, shore(x, y) - 300.0 + 0.0 * d);
        mix(k.max(1.0) + 3.0, -9.0, bay) + d * d / (2.0 * big)
    };
    let (ex, ey) = (0.0, 0.0);
    let gnd = net(ex, ey, 1.0, 9200.0, 900, 0.0, TAU, 1300, &hf, &move |x, y| {
        if fbm(v(x / 60.0, y / 60.0, 5.0), 4, 0.6, 0.0, 3) > 0.42 {
            K::ROCK
        } else {
            K::GRASS
        }
    });
    s.place(gnd, T::ONE);
    let mut pm = Mesh::new();
    let py = |x: f64| -6.0 + 5.0 * (x / 40.0).sin() + x * 0.10;
    for i in 0..1500 {
        let x = -20.0 + 0.6 * i as f64;
        let e = |x: f64, k: f64| {
            let w = 1.25 + 0.12 * noise(v(x * 0.8, k * 9.0, 0.), 3);
            let (y, d) = (py(x), (py(x + 0.1) - py(x - 0.1)) / 0.2);
            let l = (1.0 + d * d).sqrt();
            let (a, b) = (x - d / l * k * w, y + k * w / l);
            v(a, b, hf(a, b) + 0.05 * (1.0 - k.abs().powi(6)) - 0.02 + (x * x) * 1e-7)
        };
        for k in 0..6 {
            let (a, b) = (k as f64 / 3.0 - 1.0, (k + 1) as f64 / 3.0 - 1.0);
            pm.quad(e(x, a), e(x + 0.6, a), e(x + 0.6, b), e(x, b), K::ROAD)
        }
    }
    s.place(pm, T::ONE);
    let mut w = Mesh::new();
    let nn = 90;
    for i in 0..nn {
        for j in 0..nn {
            let f = |i: usize, j: usize| {
                let (x, y) = (-9000.0 + 200.0 * i as f64, -9000.0 + 200.0 * j as f64);
                v(x, y, (x * x + y * y) / (2.0 * big))
            };
            let p = f(i, j);
            if p.0 * p.0 + p.1 * p.1 < 7.2e7 {
                m_quad(&mut w, f(i, j), f(i + 1, j), f(i + 1, j + 1), f(i, j + 1))
            }
        }
    }
    s.place(w, T::ONE);
    let tr: Vec<usize> = (0..7).map(|i| s.mesh(tree(i + 31))).collect();
    for i in 0..26000u64 {
        let a = q.r(0., TAU);
        let d = 14.0 * (5000.0f64 / 14.0).powf(q.u().powf(0.6));
        let (x, y) = (d * a.cos(), d * a.sin());
        let z = hf(x, y);
        if z - d * d / (2.0 * big) < 1.5
            || fbm(v(x / 300.0, y / 300.0, 4.0), 4, 0.55, 0.0, 21) < 0.05
            || (y + 6.0 - 5.0 * (x / 40.0).sin() - x * 0.10).abs() < 4.0
            || (d < 75.0 && a.cos() > 0.2)
        {
            continue;
        }
        s.put(tr[q.i(7)], T::new(M::rot(v(0., 0., 1.), q.r(0., 6.)).scale(q.r(0.6, 1.2)), v(x, y, z)), i)
    }
    let hs: Vec<usize> = (0..9).map(|i| s.mesh(house(i + 40, &Rec { ..r.clone() }))).collect();
    for i in 0..70u64 {
        let (x, y) = (900.0 + q.n() * 260.0, 60.0 + q.n() * 160.0);
        let z = hf(x, y);
        if z < 4.0 {
            continue;
        }
        s.put(hs[q.i(9)], T::new(M::rot(v(0., 0., 1.), q.r(0., 6.)), v(x, y, z)), i)
    }
    let mut m = Mesh::new();
    for _ in 0..110000 {
        let d = 1.6 + 34.0 * q.u() * q.u();
        let a = q.r(-1.3, 1.3);
        let (x, y) = (d * a.cos(), d * a.sin());
        if (y + 6.0 - 5.0 * (x / 40.0).sin() - x * 0.10).abs() < 1.1 {
            continue;
        }
        let p = v(x, y, hf(x, y));
        let l = q.r(0.10, 0.42) * (1.0 + 0.8 * noise(v(x * 0.5, y * 0.5, 0.), 6));
        let e = q.r(0., TAU);
        let d = v(e.cos(), e.sin(), 0.);
        let w = v(-d.1, d.0, 0.) * 0.010;
        let c = p + v(0., 0., l * 0.7) + d * (l * 0.16);
        m.quad(p - w, p + w, c + w * 0.8, c - w * 0.8, K::GRASS);
        m.tri(c - w * 0.8, c + w * 0.8, p + v(0., 0., l) + d * (l * 0.5), None, K::GRASS)
    }
    for i in 0..26 {
        let x = 2.0 + 3.0 * i as f64;
        let y = -4.4 + 5.0 * (x / 40.0).sin() + x * 0.10;
        let z = hf(x, y);
        let y2 = -4.4 + 5.0 * ((x + 3.0) / 40.0).sin() + (x + 3.0) * 0.10;
        m.rod(v(x, y, z - 0.3), v(x, y, z + 1.1), 0.06, 7, K::BARK);
        for k in [0.5, 1.0] {
            m.rod(v(x, y, z + k), v(x + 3.0, y2, hf(x + 3.0, y2) + k), 0.035, 6, K::BARK)
        }
    }
    s.place(m, T::ONE);
    s.far.push(Box::new(ring));
    let e = v(ex, ey, hf(ex, ey) + g(o, "eh", 2.4));
    (s, cam(e, e + v(1.0, g(o, "ly", 0.30), g(o, "lz", 0.20)), v(0., 0., 1.), 20.0))
}
fn sg2(i: i32) -> R {
    R::new(i as u64, 404)
}
fn m_quad(m: &mut Mesh, a: V, b: V, c: V, d: V) {
    m.quad(a, b, c, d, K::WATER)
}
