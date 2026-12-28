impl Storm {
    fn dens(&self, p: V, foot: f64) -> f64 {
        let q = p - self.c;
        let u = (q.2 - self.base) / (self.top - self.base);
        if q.2 < 0.0 || u > 1.05 {
            return 0.0;
        }
        let l = v(q.0, q.1, 0.).len() / self.r;
        if u < 0.0 {
            let k = 1.0 / 900.0;
            let f = fbm(v(q.0 * k, q.1 * k, q.2 * k * 0.10), 4, 0.55, foot * k, self.seed + 3);
            return clamp(0.72 - l + 0.5 * f, 0.0, 1.0) * 0.05;
        }
        let shape = if u < 0.72 { 1.35 - 0.55 * (u / 0.72).powf(0.7) } else { mix(0.80, 1.75, ((u - 0.72) / 0.28).powf(0.6)) };
        let k = 1.0 / 2400.0;
        let w = v(noise(q * k, self.seed), noise(q * k + V::all(5.), self.seed), 0.);
        let f = 1.0 - 2.2 * noise(q * k * 1.3 + w * 0.5, self.seed + 7).abs();
        let f = 0.55 * f + 0.6 * fbm(q * (k * 4.0) + w, 6, 0.58, foot * k * 4.0, self.seed + 11);
        let e = if u < 0.06 { u / 0.06 } else { 1.0 };
        clamp((shape - l + 0.36 * f) * 3.2, 0.0, 1.0) * e
    }
}
impl Far for Storm {
    fn look(&self, b: &Band, suns: &[Sun], o: V, d: V, far: f64, angle: f64, rough: bool, dice: f64) -> Option<Seen> {
        if b.kind == BandKind::Thermal {
            return None;
        }
        let (a, e) = ball(o, d, v(self.c.0, self.c.1, self.top * 0.35), self.r * 2.9)?;
        let (a, e) = (a.max(0.0), e.min(far));
        if e <= a {
            return None;
        }
        let n = if rough { 14 } else { 170 };
        let dt = (e - a) / n as f64;
        let (sd, _, se) = suns[0].see(o, b);
        let red = v(0.72, 0.52, 0.30);
        let mut th = 1.0;
        let mut l = V::default();
        let sky = v(0.045, 0.062, 0.085) * se.lum() * 0.55;
        for i in 0..n {
            let t = a + dt * (i as f64 + dice);
            let p = o + d * t;
            let den = self.dens(p, (t * angle).max(dt * 0.12));
            if den <= 0.0 {
                continue;
            }
            let al = 1.0 - (-den * 0.010 * dt).exp();
            let mut dp = 0.0;
            for k in 1..=4 {
                let s = 260.0 * (k * k) as f64;
                dp += self.dens(p + sd * s, 700.0) * 260.0 * (2 * k) as f64
            }
            let sun = 0.65 * (-dp * 0.0035).exp() + 0.35 * (-dp * 0.0009).exp();
            let u = clamp((p.2 - self.base) / (self.top - self.base), 0.0, 1.0);
            let mut c = se * red * (sun * 0.30 / PI) + sky * ((0.05 + 0.55 * u.powf(0.7)) / PI);
            if self.bolt > 0.0 {
                let q = p - (self.c * (1.0 - 5200.0 / self.c.len()) + v(-456.0, 1843.0, 1700.0));
                c += v(0.75, 0.85, 1.1) * (se.lum() * 0.10 * self.bolt * (-(q.len() / 1100.0)).exp())
            }
            l += c * (al * th);
            th *= 1.0 - al;
            if th < 0.01 {
                th = 0.0;
                break;
            }
        }
        if th > 0.9999 {
            return None;
        }
        let k = v(-1.0 / 9e4, -1.0 / 6e4, -1.0 / 3.6e4) * a.max((self.c - o).len() - self.r);
        let k = k.map(|x| x.exp());
        let hz = sky * 0.55 / PI;
        Some(Seen { light: l * k + hz * (V::all(1.0) - k) * (1.0 - th), through: V::all(th), near: a + 2.0 })
    }
    fn shade(&self, _b: &Band, _p: V, _d: V) -> V {
        V::all(1.0)
    }
}
fn above(o: &O, band: BandKind) -> (Scene, Cam) {
    let mut s = Scene::new();
    let r = Rec::load("cloud-kite");
    let mut p = plan(&r);
    p.span = 1500.0;
    let up = g(o, "sunup", -3.0).to_radians();
    let sa = g(o, "sunaz", 65.0).to_radians();
    let sd = v(sa.cos() * up.cos(), sa.sin() * up.cos(), up.sin());
    let md = v(0.75, 0.5, 0.33).norm();
    under(
        &mut s,
        band,
        &[sun(sd, 1.0)],
        9000.0,
        0.2,
        &[0.6; 8],
        Some(Sea { top: g(o, "cloud", -260.0), heave: 170.0, deep: 900.0, seed: 23, way: (0.0, 0.0) }),
    );
    let _ = md;
    s.place(grow(&r, &p, &pose(&r), &Site { see: 0.02, sun: Z, t: 0.0, ground: &flat }), T::ONE);
    if let Some(i) = Some(2.2) {
        let m2 = moon_body(v(g(o, "mx", 0.90), g(o, "my", 0.62), g(o, "mz", 0.30)).norm() * 3.0e8, i * 1e7, sd);
        s.far.push(m2)
    }
    s.stars = 1.0;
    let e = v(g(o, "ex", -62.0), g(o, "ey", -34.0), g(o, "ez", 22.0));
    (s, cam(e, v(g(o, "lx", 0.0), g(o, "ly", 6.0), g(o, "lz", 8.0)), 30.0))
}
fn moon_body(c: V, r: f64, _s: V) -> Box<dyn Far> {
    let mut w = Globe::new(c, r, Kind::Ice, 12);
    w.turn = M::rot(v(0.3, 1.0, 0.2), 0.7);
    Box::new(w)
}
