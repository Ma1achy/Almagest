fn probe(o: &O, band: BandKind) -> (Scene, Cam) {
    let mut s = Scene::new();
    let r = Rec::load("ringed-probe");
    let p = plan(&r);
    let sd = v(g(o, "sx", -0.80), g(o, "sy", 0.46), g(o, "sz", 0.30)).norm();
    s.suns.push(sun(sd, 9.5));
    let rg = 5.82e7;
    let dir = v(g(o, "gx", 0.12), 1.0, g(o, "gy", 0.02)).norm();
    let gc = dir * (rg * g(o, "dist", 5.2));
    let axis = v(g(o, "ax", 0.36), g(o, "ay", -0.22), 0.9).norm();
    s.far.push(Box::new(Giant { c: gc, r: rg, axis, seed: 5 }));
    let t = {
        let z = v(g(o, "px", -0.30), g(o, "py", -0.25), g(o, "pz", 0.90)).norm();
        T::new(M::look(z, X).mul(&M::rot(Z, g(o, "roll", 0.0))), V::default())
    };
    let inner = v(t.m.0.dot(sd), t.m.1.dot(sd), t.m.2.dot(sd));
    s.place(grow(&r, &p, &pose(&r), &Site { see: 0.004, sun: inner, t: 0.0, ground: &flat }), t);
    let to = -gc.norm();
    let _ = to;
    s.stars = 1.0;
    let e = v(g(o, "ex", 3.0), g(o, "ey", -13.5), g(o, "ez", 3.6));
    (s, cam(e, v(g(o, "lx", 1.0), 0.0, g(o, "lz", 0.6)), 32.0))
}
fn sight(o: &O, band: BandKind) -> (Scene, Cam) {
    let mut s = Scene::new();
    let r = Rec::load("sight-avenue");
    let p = plan(&r);
    let mut q = pose(&r);
    q.az = 50f64.to_radians();
    let d = aim(q.az, 0.0);
    let up = g(o, "sunup", 1.7).to_radians();
    let sa = q.az + g(o, "off", 0.0).to_radians();
    let sd = aim(sa, up);
    under(&mut s, band, &[sun(sd, 1.0)], 140.0, g(o, "haze", 2.6), &SOIL, None);
    let sdv = v(-d.1, d.0, 0.);
    let hf = move |x: f64, y: f64| {
        let a = x * d.0 + y * d.1;
        let b = x * sdv.0 + y * sdv.1;
        let r = (x * x + y * y).sqrt();
        -0.010 * a * step(-20.0, 60.0, a)
            + 0.35 * fbm(v(x / 40.0, y / 40.0, 0.2), 4, 0.5, r * 0.001 / 40.0, 4) * step(4.0, 40.0, r)
            + step(150.0, 1500.0, r) * (22.0 * fbm(v(x / 900.0, y / 900.0, 0.6), 5, 0.5, r * 0.001 / 900.0, 14) - 14.0)
            + 0.0 * b
            - r * r / 1.27e7
    };
    let mut m = Mesh::new();
    let all = grow(&r, &p, &q, &Site { see: 0.02, sun: Z, t: 0.0, ground: &flat });
    m.t = all.t;
    for t in m.t.iter_mut() {
        for k in 0..3 {
            t.p[k][2] += hf(t.p[k][0] as f64, t.p[k][1] as f64) as f32
        }
    }
    s.place(m, T::ONE);
    let e = d * g(o, "back", -13.0) + sdv * g(o, "side", 2.6);
    let eye = v(e.0, e.1, hf(e.0, e.1) + g(o, "eh", 1.45));
    s.place(net(eye.0, eye.1, 0.35, g(o, "rim", 2.4e4), 420, 0.0, TAU, 720, &hf, &|_, _| K::GRASS), T::ONE);
    let dir = d.1.atan2(d.0);
    meadow(&mut s, eye, dir, 1.9, 48.0, 20000, 0.28, &hf, &|x, y| {
        let a = x * d.0 + y * d.1;
        let b = x * sdv.0 + y * sdv.1;
        a > -30.0 && a < p.f && (b + 0.25 * (a * 0.31).sin()).abs() < 0.42
    });
    let mut m = Mesh::new();
    for (i, (a, b, t)) in
        [(-1.8, 3.1, -0.3), (-2.6, 3.9, 0.1), (-1.5, -3.3, 0.4), (-2.3, -4.0, 0.1), (-6.0, -6.2, 0.2)].into_iter().enumerate()
    {
        let c = d * a + sdv * b;
        cloaked(
            &mut m,
            &T::new(M::look(Z, sdv).mul(&M::rot(Z, PI + t)), v(c.0, c.1, hf(c.0, c.1))),
            [1.72, 1.60, 1.70, 1.22, 1.74][i],
            i as u64 + 11,
        )
    }
    s.place(m, T::ONE);
    let mist = g(o, "mist", 0.006);
    if mist > 0.0 && band != BandKind::Thermal {
        let sk = Sky::new(&Band::new(band), &[sun(sd, 1.0)], 140.0, 1.0, &SOIL).shine_down();
        s.murk = Some(Murk {
            scat: V::all(mist),
            take: V::all(mist * 0.02),
            g: 0.72,
            day: sk,
            fade: V::all(0.0),
            up: Z,
            top: eye.2 + g(o, "deep", 1.9),
            reach: 900.0,
            sea: false,
        })
    }
    s.stars = 0.0;
    let l = eye + d * 30.0 + sdv * g(o, "ls", -1.6);
    (s, cam(eye, v(l.0, l.1, eye.2 + g(o, "lz", 0.8)), 30.0))
}
