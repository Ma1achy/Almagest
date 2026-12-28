fn valley(o: &O, band: BandKind) -> (Scene, Cam) {
    let mut s = Scene::new();
    let r = Rec::load("three-arm-array");
    let mut p = plan(&r);
    p.span = g(o, "span", 1100.0);
    let up = g(o, "sunup", 4.0).to_radians();
    let az = g(o, "sunaz", 24.0).to_radians();
    let sd = v(az.cos() * up.cos(), az.sin() * up.cos(), up.sin());
    under(&mut s, band, &[sun(sd, 1.0)], 2100.0, g(o, "haze", 1.6), &SOIL, None);
    let hf = |x: f64, y: f64| {
        let d = (x * x + y * y).sqrt();
        1.6 * fbm(v(x / 300.0, y / 300.0, 0.1), 4, 0.5, d * 0.0008 / 300.0, 5)
            + 0.12 * fbm(v(x / 9.0, y / 9.0, 0.1), 3, 0.5, d * 0.0008 / 9.0, 6)
            + step(5000.0, 16000.0, d) * ridges(x, y, 9000.0, 12, 8, d * 0.0008).powf(1.5) * 2300.0
            - d * d / 1.27e7
    };
    let q = tracked(r.seed, g(o, "t", 700.0), 0.594);
    let q = if o.contains_key("azd") {
        Pose { az: g(o, "azd", 200.0).to_radians(), alt: g(o, "altd", 42.0).to_radians(), ..q }
    } else {
        q
    };
    let pl: Vec<V> = three_arms(p.n, p.span, g(o, "arm", 0.32));
    let see = [0.02, 0.05, 0.2, 0.8];
    let eye = v(g(o, "ex", -300.0), g(o, "ey", -118.0), 0.);
    let eye = v(eye.0, eye.1, hf(eye.0, eye.1) + g(o, "eh", 2.0));
    let ms: Vec<usize> = see
        .iter()
        .map(|e| {
            let m = grow(&r, &p, &q, &Site { see: *e, sun: Z, t: 0.0, ground: &flat });
            s.mesh(m)
        })
        .collect();
    for (i, c) in pl.iter().enumerate() {
        let d = (*c - eye).len();
        let k = if d < 60.0 {
            0
        } else if d < 160.0 {
            1
        } else if d < 600.0 {
            2
        } else {
            3
        };
        s.put(ms[k], T::at(v(c.0, c.1, hf(c.0, c.1) + 0.9)), i as u64);
        let mut m = Mesh::new();
        m.turned(&T::at(v(c.0, c.1, hf(c.0, c.1) - 1.0)), &[(9.0, 0.0), (7.5, 1.55), (0.0, 1.6)], 40, 0.0, TAU, 0.2, K::ROAD);
        s.place(m, T::ONE)
    }
    let mut m = Mesh::new();
    for a in 0..3 {
        let t = g(o, "arm", 0.32) + TAU * a as f64 / 3.0;
        let d = polar(1.0, t, 0.);
        let sd = polar(1.0, t + PI * 0.5, 0.);
        for e in [11.0, 12.5, 17.0, 18.5] {
            let n = 90;
            for i in 0..n {
                let f = |i: usize| {
                    let c = d * (8.0 + (p.span * 0.62 - 8.0) * i as f64 / n as f64) + sd * e;
                    v(c.0, c.1, hf(c.0, c.1) + 0.26)
                };
                m.beam(f(i), f(i + 1), 0.09, 0.14, Z, K::STEEL)
            }
        }
        let n = (p.span * 0.6 / 0.75) as usize;
        for i in 0..n {
            let c = d * (8.0 + 0.75 * i as f64) + sd * 14.75;
            m.slab(&T::new(M(d, sd, Z), v(c.0, c.1, hf(c.0, c.1) + 0.12)), v(0.26, 9.2, 0.16), K::DEAL)
        }
    }
    s.place(m, T::ONE);
    s.place(
        net(eye.0, eye.1, 0.5, 4.5e4, 420, 0.0, TAU, 900, &hf, &|x, y| {
            if ((x * x + y * y).sqrt()) > 9000.0 {
                K::ROCK
            } else {
                K::GRASS
            }
        }),
        T::ONE,
    );
    let arm = g(o, "arm", 0.32);
    let bare = move |x: f64, y: f64| {
        (0..3).any(|a| {
            let t = arm + TAU * a as f64 / 3.0;
            let (u, w) = (x * t.cos() + y * t.sin(), -x * t.sin() + y * t.cos());
            u > 0.0 && w > 8.5 && w < 20.5
        })
    };
    let look = v(g(o, "lx", 60.0), g(o, "ly", 0.0), g(o, "lz", 16.0));
    let dir = (look - eye).1.atan2((look - eye).0);
    meadow(&mut s, eye, dir, 1.7, 110.0, 30000, 0.34, &hf, &bare);
    let mut m = Mesh::new();
    for (i, (a, b, t)) in [(g(o, "mx", -236.0), g(o, "my", -88.0), 0.4), (g(o, "mx", -236.0) + 1.1, g(o, "my", -88.0) + 0.5, 2.6)]
        .into_iter()
        .enumerate()
    {
        person(&mut m, &T::new(M::rot(Z, t), v(a, b, hf(a, b))), 1.75, i as u64 + 5)
    }
    s.place(m, T::ONE);
    let mist = g(o, "mist", 0.0);
    if mist > 0.0 && band != BandKind::Thermal {
        let sk = Sky::new(&Band::new(band), &[sun(sd, 1.0)], 2100.0, 1.0, &SOIL).shine_down();
        s.murk = Some(Murk {
            scat: V::all(mist),
            take: V::all(mist * 0.02),
            g: 0.72,
            day: sk,
            fade: V::all(0.0),
            up: Z,
            top: eye.2 + g(o, "deep", 3.0),
            reach: 1500.0,
            sea: false,
        })
    }
    s.stars = 0.0;
    (s, cam(eye, look, 40.0))
}
