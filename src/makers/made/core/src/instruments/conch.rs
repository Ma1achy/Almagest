fn conch(o: &O, band: BandKind) -> (Scene, Cam) {
    let mut s = Scene::new();
    let r = Rec::load("stone-conch");
    let p = plan(&r);
    let sa = g(o, "sunaz", 150.0).to_radians();
    let up = g(o, "sunup", 5.0).to_radians();
    let sd = v(sa.cos() * up.cos(), sa.sin() * up.cos(), up.sin());
    under(
        &mut s,
        band,
        &[Sun { temp: 4600.0, ..sun(sd, 1.0) }],
        200.0,
        g(o, "haze", 6.0),
        &[0.05, 0.08, 0.10, 0.13, 0.2, 0.25, 0.25, 0.08],
        None,
    );
    let mc = v(5200.0, 2600.0, 0.);
    let hf = move |x: f64, y: f64| {
        let r0 = (x * x + y * y).sqrt();
        let d = ((x - mc.0).powi(2) + (y - mc.1).powi(2)).sqrt();
        let cone = 1500.0 * (-(d / 1150.0)).exp() * (1.0 + 0.20 * ridges(x, y, 700.0, 31, 6, r0 * 0.001))
            - 260.0 * (1.0 - step(60.0, 190.0, d));
        cone + step(20.0, 300.0, r0) * 26.0 * (ridges(x, y, 420.0, 6, 7, r0 * 0.001) - 0.4)
            + 0.25 * fbm(v(x / 7.0, y / 7.0, 0.), 4, 0.5, r0 * 0.001 / 7.0, 7)
            - r0 * r0 / 1.27e7
    };
    let to = v(mc.0, mc.1, 0.).norm();
    let q = Pose { az: to.0.atan2(to.1), alt: g(o, "alt", 13.0).to_radians(), open: 1.0, lat: 0.5 };
    s.place(grow(&r, &p, &q, &Site { see: 0.02, sun: Z, t: 0.0, ground: &flat }), T::at(Z * (hf(0., 0.) - 0.1)));
    {
        let mut m = Mesh::new();
        for (i, (x, y)) in [(-10.0, 6.0), (-13.0, 9.5), (-6.5, 8.5), (-17.0, 3.5), (-3.0, 11.0)].into_iter().enumerate() {
            others::folk(
                &mut m,
                &T::new(M::rot(Z, i as f64 * 1.7), v(x, y, hf(x, y))),
                r.body.height,
                5,
                i as u64 + 9,
                K::SPUNROCK,
            )
        }
        s.place(m, T::ONE)
    }
    let e = v(g(o, "ex", -24.0), g(o, "ey", 1.0), 0.);
    let eye = v(e.0, e.1, hf(e.0, e.1) + g(o, "eh", 2.2));
    s.place(net(eye.0, eye.1, 0.4, 3e4, 460, 0.0, TAU, 900, &hf, &|_, _| K::ROCK), T::ONE);
    let st: Vec<usize> = (0..5).map(|i| s.mesh(stone(i + 60, K::ROCK))).collect();
    let mut w = R::new(8, 4);
    for i in 0..5000u64 {
        let a = w.r(0., TAU);
        let d = 2.0 * (300.0f64 / 2.0).powf(w.u());
        let (x, y) = (eye.0 + d * a.cos(), eye.1 + d * a.sin());
        if (x * x + y * y).sqrt() < 13.0 {
            continue;
        }
        let z = 0.10 * (1.0 / w.u().max(0.002)).powf(0.45).min(14.0) * (1.0 + d / 90.0);
        s.put(st[w.i(5)], T::new(M::rot(w.ball(), w.r(0., 6.)).scale(z), v(x, y, hf(x, y) - 0.1 * z)), i)
    }
    s.stars = 0.0;
    let gl = v(mc.0, mc.1, hf(mc.0, mc.1) + 60.0);
    s.lamps.push(Lamp { p: gl, r: 60.0, flow: g(o, "lava", 9000.0), kelvin: 1500.0, dir: Z, cone: -1.0 });
    s.far.push(Box::new(Plume {
        foot: gl,
        wide: 90.0,
        lean: v(-0.34, 0.5, 0.),
        high: 3600.0,
        seed: 3,
        glow: g(o, "lava", 9000.0),
    }));
    (s, cam(eye, v(g(o, "lx", 20.0), g(o, "ly", 17.0), hf(0., 0.) + g(o, "lz", 9.0)), 24.0))
}
pub struct Plume {
    pub foot: V,
    pub wide: f64,
    pub lean: V,
    pub high: f64,
    pub seed: u32,
    pub glow: f64,
}
impl Far for Plume {
    fn look(&self, b: &Band, suns: &[Sun], o: V, d: V, far: f64, angle: f64, rough: bool, dice: f64) -> Option<Seen> {
        if rough || b.kind == BandKind::Thermal {
            return None;
        }
        let c = self.foot + self.lean * (self.high * 0.35) + Z * (self.high * 0.5);
        let (a, e) = ball(o, d, c, self.high * 0.75)?;
        let (a, e) = (a.max(0.0), e.min(far));
        if e <= a {
            return None;
        }
        let n = 110;
        let dt = (e - a) / n as f64;
        let mut th = 1.0;
        let mut l = V::default();
        let (sd, _, se) = suns[0].see(self.foot, b);
        for i in 0..n {
            let t = a + dt * (i as f64 + dice);
            let p = o + d * t - self.foot;
            let u = p.2 / self.high;
            if !(0.0..1.0).contains(&u) {
                continue;
            }
            let mid = self.lean * (self.high * (u * 0.35 + 0.65 * u * u));
            let w = self.wide * (1.0 + 11.0 * u.powf(0.8));
            let x = v(p.0 - mid.0, p.1 - mid.1, 0.).len() / w;
            if x > 1.5 {
                continue;
            }
            let k = 1.0 / (w * 0.9);
            let f = fbm(v(p.0 * k, p.1 * k, p.2 * k - 3.0), 6, 0.62, t * angle * k, self.seed);
            let den = clamp((1.0 - x) * 1.3 + 0.9 * f, 0.0, 1.0) * (1.0 - step(0.7, 1.0, u)) * 0.016 * (90.0 / w).powf(0.7);
            if den <= 0.0 {
                continue;
            }
            let al = 1.0 - (-den * dt).exp();
            let side = clamp(0.5 + 0.5 * v(p.0 - mid.0, p.1 - mid.1, 0.).norm().dot(sd) * x.min(1.0) + 0.35 * f, 0.05, 1.0);
            let tr = v(0.55, 0.36, 0.18);
            let mut c = se * tr * (side * side * 0.18 / PI) + se * v(0.05, 0.055, 0.06) * (0.35 / PI);
            c += b.lamp(self.glow / (4.0 * PI), 1500.0) * (0.10 / (p.dot(p) + 8000.0)) * 0.8;
            l += c * b.rho(&[0.2, 0.3, 0.33, 0.36, 0.4, 0.4, 0.4, 0.1]) * (al * th * 1.6);
            th *= 1.0 - al;
            if th < 0.01 {
                break;
            }
        }
        if th >= 0.9999 {
            return None;
        }
        let dist = (self.foot - o).len();
        let k = (-dist / 5.5e4).exp();
        Some(Seen { light: l * k, through: V::all(th), near: a + 1.0 })
    }
    fn shade(&self, _b: &Band, _p: V, _d: V) -> V {
        V::all(1.0)
    }
}
