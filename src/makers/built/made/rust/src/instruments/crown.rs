fn crown(o: &O, band: BandKind) -> (Scene, Cam) {
    let mut s = Scene::new();
    let r = Rec::load("pole-crown");
    let p = plan(&r);
    let sa = g(o, "sunaz", 210.0).to_radians();
    let up = g(o, "sunup", 6.0).to_radians();
    let sd = v(sa.cos() * up.cos(), sa.sin() * up.cos(), up.sin());
    under(&mut s, band, &[sun(sd, 1.0)], 5.0, g(o, "haze", 2.5), &[0.04, 0.05, 0.05, 0.04, 0.03, 0.02, 0.02, 0.02], None);
    let hf = |x: f64, y: f64| {
        let r0 = (x * x + y * y).sqrt();
        0.10 * fbm(v(x / 11.0, y / 5.0, 0.), 5, 0.55, r0 * 0.001 / 5.0, 5) + 0.45 * fbm(v(x / 60.0, y / 60.0, 0.), 3, 0.5, 0.0, 6)
            - 0.006 * x
            - 0.02
    };
    s.place(grow(&r, &p, &pose(&r), &Site { see: 0.02, sun: Z, t: 0.0, ground: &flat }), T::at(Z * -0.05));
    let e = v(g(o, "ex", -34.0), g(o, "ey", -13.0), 0.);
    let eye = v(e.0, e.1, hf(e.0, e.1) + g(o, "eh", 1.8));
    s.place(net(eye.0, eye.1, 0.4, 900.0, 420, 0.0, TAU, 900, &hf, &|_, _| K::SAND), T::ONE);
    s.place(
        net(
            eye.0,
            eye.1,
            0.6,
            3e4,
            260,
            0.0,
            TAU,
            360,
            &|x, y| {
                let r0 = (x * x + y * y).sqrt();
                0.045 + 0.010 * step(20.0, 90.0, x + 20.0) * fbm(v(x / 1.4, y / 1.1, 0.), 4, 0.55, r0 * 0.0015, 15)
                    - r0 * r0 / 1.27e7
            },
            &|_, _| K::WATER,
        ),
        T::ONE,
    );
    s.stars = 0.0;
    let c = v(g(o, "cx", 21000.0), g(o, "cy", 5200.0), 0.);
    s.far.push(Box::new(Storm { c, r: 5200.0, base: 1000.0, top: 9500.0, seed: 6, bolt: g(o, "bolt", 1.0) }));
    if g(o, "bolt", 1.0) > 0.0 {
        let mut m = Mesh::new();
        let mut w = R::new(21, 1);
        let bo = c * (1.0 - 7600.0 / c.len()) + v(-0.24, 0.97, 0.) * g(o, "by", 1900.0);
        let mut p0 = v(bo.0, bo.1, 2300.0);
        let mut trail = vec![p0];
        while p0.2 > 0.0 {
            p0 = p0 + v(w.n() * 34.0, w.n() * 34.0, -w.r(25., 70.));
            trail.push(p0);
            if w.u() < 0.10 {
                let mut q = p0;
                for _ in 0..7 {
                    let z = q + v(w.n() * 45.0 + 8.0, w.n() * 45.0, -w.r(15., 50.));
                    m.tube(q, z, 3.0, 4, K::LAMPPIPE);
                    q = z
                }
            }
        }
        for i in 0..trail.len() - 1 {
            m.tube(trail[i], trail[i + 1], 7.0, 5, K::LAMPPIPE)
        }
        s.place(m, T::ONE);
        s.lamps.push(Lamp { p: v(bo.0, bo.1, 500.0), r: 200.0, flow: 3.0e6, kelvin: 9000.0, dir: Z, cone: -1.0 })
    }
    (s, cam(eye, v(g(o, "lx", 0.0), g(o, "ly", 0.0), g(o, "lz", 4.0)), 24.0))
}
pub struct Storm {
    pub c: V,
    pub r: f64,
    pub base: f64,
    pub top: f64,
    pub seed: u32,
    pub bolt: f64,
}
