fn mirror(o: &O, band: BandKind) -> (Scene, Cam) {
    let mut s = Scene::new();
    let mut r = Rec::load(o.get("id").map_or("hex-giant", |x| x));
    if let super::record::J::O(m) = &mut r.raw {
        if let Some(super::record::J::O(st)) = m.get_mut("state") {
            st.insert("loose".into(), super::record::J::N(g(o, "loose", 1.2e-3)));
        }
    }
    let p = plan(&r);
    let up = g(o, "sunup", 3.0).to_radians();
    let az = g(o, "sunaz", 200.0).to_radians();
    under(&mut s, band, &[sun(v(az.cos() * up.cos(), az.sin() * up.cos(), up.sin()), 1.0)], 3000.0, 0.5, &SOIL, None);
    let q = Pose { az: 90f64.to_radians(), alt: g(o, "alt", 38.0).to_radians(), open: 1.0, lat: 0.4 };
    if g(o, "bare", 0.0) > 0.0 {
        s.place(grow(&r, &p, &q, &Site { see: 0.05, sun: Z, t: 0.0, ground: &flat }), T::ONE)
    } else {
        housed(&mut s, &r, V::default(), &q, 0.02, K::WHITE)
    }
    for l in s.lamps.iter_mut() {
        l.flow = g(o, "lamp", 60.0);
        l.kelvin = 3200.0;
        l.r = 0.5
    }
    let d = p.d;
    let u = v(q.alt.cos(), 0., q.alt.sin());
    let c = Z * (d * 0.62 + 0.5) - u * (d * 0.22);
    let up_ = v(-u.2, 0., u.0);
    let rim = |a: f64, k: f64, z: f64| {
        let rr = d * 0.5 * k;
        c + up_ * (rr * a.sin()) + Y * (rr * a.cos()) + u * (rr * rr / (4.0 * p.f) + z)
    };
    let mut m = Mesh::new();
    let pc = rim(g(o, "pa", 0.35), 0.92, 3.0);
    let pc = v(pc.0, pc.1, pc.2 - 0.9);
    m.slab(&T::at(pc), v(1.6, 3.4, 0.08), K::ALU);
    let gg = G { see: 0.01, hip: 1.05, step: 0.17, tall: 1.75, seed: 1, loose: 0.0 };
    let f = |a: f64, b: f64| pc + v(a * 0.8, b * 1.7, 0.04);
    fence(&mut m, &gg, &[f(-1., -1.), f(1., -1.), f(1., 1.), f(-1., 1.), f(-1., -1.)], K::YELLOW);
    let sg = if g(o, "pa", 0.35).cos() < 0.0 { -1.0 } else { 1.0 };
    m.truss(pc + v(0., 1.7 * sg, -0.3), pc + v(-3.0, 16.0 * sg, -6.0), 0.5, 18, 0.025, Z, K::YELLOW);
    person(&mut m, &T::new(M::rot(Z, 1.7), pc + v(-0.1, -0.7, 0.04)), 1.75, 3);
    person(&mut m, &T::new(M::rot(Z, 0.6), pc + v(0.2, 0.7, 0.04)), 1.68, 8);
    for (c, h) in [(pc + v(-0.1, -0.7, 0.04), 1.75), (pc + v(0.2, 0.7, 0.04), 1.68)] {
        let s = h / 1.75;
        m.turned(
            &T::at(c + Z * (1.665 * s)),
            &[(0.155 * s, 0.0), (0.150 * s, 0.012), (0.122 * s, 0.018), (0.118 * s, 0.07), (0.085 * s, 0.118), (0.0, 0.135)],
            28,
            0.0,
            TAU,
            0.7,
            K::WHITE,
        )
    }
    s.place(m, T::ONE);
    if g(o, "lamp", 60.0) > 0.0 {
        s.lamps.push(Lamp {
            p: pc + v(0.7, 0.0, 1.1),
            r: 0.05,
            flow: 1.2,
            kelvin: 4000.0,
            dir: v(-0.6, 0., -0.8).norm(),
            cone: 0.3,
        });
        let mut b = Mesh::new();
        b.ball(&T::at(pc + v(0.7, 0.0, 1.15)), 0.05, 12, K::LAMP);
        s.place(b, T::ONE)
    }
    let e = v(g(o, "ex", 20.0), g(o, "ey", -30.0), g(o, "ez", 27.0));
    if o.contains_key("ea") {
        let e = rim(g(o, "ea", -2.2), g(o, "ek", 0.98), g(o, "eh", 3.0));
        let l = rim(g(o, "la", 0.6), g(o, "lk", 0.5), g(o, "lh", 0.0));
        s.place(net(0., 0., 60.0, 3e4, 60, 0.0, TAU, 90, &|x, y| -3.0 - 0.06 * (x * x + y * y).sqrt(), &|_, _| K::ROCK), T::ONE);
        return (s, cam(e, l, 24.0));
    }
    s.place(net(0., 0., 60.0, 3e4, 60, 0.0, TAU, 90, &|_, _| -3.0, &|_, _| K::ROCK), T::ONE);
    (s, cam(e, v(g(o, "lx", 0.0), g(o, "ly", 6.0), g(o, "lz", 24.0)), 30.0))
}
pub struct Giant {
    pub c: V,
    pub r: f64,
    pub axis: V,
    pub seed: u32,
}
