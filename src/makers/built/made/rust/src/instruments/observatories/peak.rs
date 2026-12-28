fn peak(o: &O, band: BandKind) -> (Scene, Cam) {
    let mut s = Scene::new();
    let down = g(o, "down", 6.0).to_radians();
    let az = g(o, "sunaz", 62.0).to_radians();
    let sd = v(az.cos() * down.cos(), az.sin() * down.cos(), -down.sin());
    let see = g(o, "see", 0.03);
    let suns = [sun(sd, 1.0)];
    under(
        &mut s,
        band,
        &suns,
        4100.0,
        0.35,
        &[0.25, 0.3, 0.32, 0.33, 0.35, 0.3, 0.2, 0.05],
        Some(Sea { top: -1250.0, heave: 210.0, deep: 500.0, seed: 8, way: (g(o, "drift", 0.0), 0.0) }),
    );
    let pads = [
        (0.0, 0.0, 24.0, 0.0),
        (96.0, 62.0, 22.0, 9.0),
        (150.0, -38.0, 18.0, -14.0),
        (-10.0, -150.0, 14.0, -26.0),
        (-64.0, 84.0, 9.0, 3.0),
    ];
    let road = |x: f64, y: f64| {
        let cx = -14.0 - 46.0 * step(-150.0, 0.0, y) + 10.0 * (y * 0.03).sin();
        (x - cx).abs()
    };
    let hf = move |x: f64, y: f64| {
        let d = ((x * 0.8).powi(2) + (y * 0.55).powi(2)).sqrt();
        let far = (x * x + y * y).sqrt();
        let mut z = -0.62 * (d - 60.0).max(0.0) * (1.0 - 0.10 * step(400.0, 2500.0, d))
            + step(30.0, 500.0, far) * (ridges(x + 900.0, y - 300.0, 900.0, 3, 8, far * 0.0009) - 0.45) * 420.0
            + 6.0 * fbm(v(x / 60.0, y / 60.0, 0.0), 7, 0.56, far * 0.0009 / 60.0, 5) * step(15.0, 70.0, far)
            + 1.5 * ridges(x, y, 17.0, 33, 5, far * 0.0009) * step(24.0, 60.0, far);
        if far > 5000.0 {
            z = z.max(-9000.0)
                + step(9000.0, 20000.0, far) * (ridges(x, y, 14000.0, 21, 6, far * 0.001) - 0.35) * 2800.0
                + step(9000.0, 20000.0, far) * 6200.0 * step(0.45, 0.95, ridges(x, y, 14000.0, 21, 2, 0.0));
            z -= far * far / 1.27e7
        }
        let mut lev = z;
        let mut keep = 0.0f64;
        for (px, py, pr, pz) in pads {
            let k = 1.0 - step(pr + 1.0, pr + 48.0, ((x - px).powi(2) + (y - py).powi(2)).sqrt());
            if k > keep {
                keep = k;
                lev = pz
            }
        }
        mix(z, lev, keep)
    };
    let snow = move |x: f64, y: f64| {
        let e = 6.0;
        let n = v(hf(x - e, y) - hf(x + e, y), hf(x, y - e) - hf(x, y + e), 2.0 * e).norm();
        let p = fbm(v(x / 40.0, y / 40.0, 3.0), 4, 0.55, 0.0, 61);
        let on = pads.iter().any(|q| (x - q.0).powi(2) + (y - q.1).powi(2) < (q.2 + 5.0).powi(2));
        let _ = (n, p, on);
        K::ALP
    };
    let eye = v(g(o, "ex", -76.0), g(o, "ey", -92.0), 0.0);
    let eye = v(
        eye.0,
        eye.1,
        if let Some(z) = o.get("ez") {
            z.parse().expect("request parsing checks numeric options before growth")
        } else {
            hf(eye.0, eye.1) + g(o, "eh", 3.2)
        },
    );
    s.place(net(eye.0, eye.1, 0.8, 6.0e4, 520, 0.0, TAU, 900, &hf, &snow), T::ONE);
    {
        let mut m = Mesh::new();
        let up = |x: f64, y: f64| v(x, y, hf(x, y).max(hf(x + 1.5, y)).max(hf(x - 1.5, y)) + 0.22);
        let cx = |y: f64| -14.0 - 46.0 * step(-150.0, 0.0, y) + 10.0 * (y * 0.03).sin();
        let n = 260;
        for i in 0..n {
            let (y0, y1) = (mix(-165.0, 40.0, i as f64 / n as f64), mix(-165.0, 40.0, (i + 1) as f64 / n as f64));
            let j = |y: f64, e: f64| {
                let ed = 0.35 * noise(v(y * 0.6, e, 0.), 3);
                up(cx(y) + e * (2.6 + ed), y)
            };
            m.quad(j(y0, -1.0), j(y0, 0.0), j(y1, 0.0), j(y1, -1.0), K::ROAD);
            m.quad(j(y0, 0.0), j(y0, 1.0), j(y1, 1.0), j(y1, 0.0), K::ROAD)
        }
        for (px, py, pr, pz) in pads {
            m.turned(&T::at(v(px, py, pz - 1.0)), &[(pr + 3.0, 0.0), (pr + 1.5, 1.12), (0.0, 1.14)], 90, 0.0, TAU, 0.2, K::ROAD)
        }
        s.place(m, T::ONE);
    }
    let q = |az: f64, alt: f64| Pose { az: az.to_radians(), alt: alt.to_radians(), open: g(o, "roof", 1.0), lat: 0.5 };
    for (i, (id, a, h)) in
        [("hex-ten", 262.0, 47.0), ("horseshoe-mirror", 236.0, 52.0), ("great-lens", 255.0, 38.0), ("great-lens", 210.0, 60.0)]
            .into_iter()
            .enumerate()
    {
        let r = Rec::load(id);
        let (x, y, _, z) = pads[i];
        housed(&mut s, &r, v(x, y, z), &q(a, h), see, K::WHITE)
    }
    let r = Rec::load("sun-tower");
    let p = plan(&r);
    s.place(
        grow(&r, &p, &Pose { open: 0.0, ..q(100.0, 30.0) }, &Site { see, sun: Z, t: 0.0, ground: &flat }),
        T::at(v(pads[4].0, pads[4].1, pads[4].3)),
    );
    let mut st: Vec<usize> = vec![];
    for i in 0..5 {
        let k = s.mesh(stone(i + 40, K::ROCK));
        st.push(k)
    }
    let mut q2 = R::new(4, 4);
    for i in 0..5200u64 {
        let a = q2.r(0., TAU);
        let d = 2.5 * (260.0f64 / 2.5).powf(q2.u());
        let (x, y) = (eye.0 + d * a.cos(), eye.1 + d * a.sin());
        if road(x, y) < 3.6 && y.abs() < 160.0 || pads.iter().any(|q| (x - q.0).powi(2) + (y - q.1).powi(2) < (q.2 + 5.0).powi(2))
        {
            continue;
        }
        let z = 0.13 * (1.0 / q2.u().max(0.002)).powf(0.45).min(13.0) * (1.0 + d / 90.0);
        s.put(st[q2.i(5)], T::new(M::rot(q2.ball(), q2.r(0., 6.)).scale(z), v(x, y, hf(x, y) - 0.12 * z)), i)
    }
    let mut m = Mesh::new();
    let mut lamp = |s: &mut Scene, x: f64, y: f64| {
        let c = v(x, y, hf(x, y));
        bollard(&mut m, c);
        s.lamps.push(Lamp { p: c + Z * 0.52, r: 0.04, flow: 0.030, kelvin: 2300.0, dir: -Z, cone: 0.35 })
    };
    for i in 0..9 {
        let y = -140.0 + 19.0 * i as f64;
        let cx = -14.0 - 46.0 * step(-150.0, 0.0, y) + 10.0 * (y * 0.03).sin();
        lamp(&mut s, cx - 3.2, y)
    }
    let men = [(-51.0, -58.0, 0.6), (-49.8, -57.2, 2.2), (-30.0, -20.0, 1.0)];
    for (i, (x, y, a)) in men.into_iter().enumerate() {
        person(&mut m, &T::new(M::rot(Z, a), v(x, y, hf(x, y))), 1.75, i as u64 + 2)
    }
    s.lamps.push(Lamp {
        p: v(-50.7, -57.9, hf(-50.7, -57.9) + 1.0),
        r: 0.03,
        flow: 0.02,
        kelvin: 2100.0,
        dir: v(0.3, 0.4, -0.8).norm(),
        cone: 0.5,
    });
    s.place(m, T::ONE);
    s.stars = 1.0;
    (s, cam(eye, v(g(o, "lx", 40.0), g(o, "ly", 20.0), g(o, "lz", 6.0)), 26.0))
}
