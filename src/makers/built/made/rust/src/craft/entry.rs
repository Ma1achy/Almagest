pub struct Torch {
    pub p: V,
    pub dir: V,
    pub r: f64,
    pub long: f64,
    pub jet: f64,
    pub hot: f64,
}
impl Far for Torch {
    fn fume(&self) -> Option<Vec<u32>> {
        Some(crate::fume::torch(self))
    }
    fn look(&self, b: &Band, _: &[Sun], o: V, d: V, far: f64, _: f64, rough: bool, dice: f64) -> Option<Seen> {
        let q = o - self.p;
        let mut l = V::default();
        let ax = self.dir;
        let dd = d.dot(ax);
        let n0 = (d - ax * dd).len();
        if n0 < 1e-9 {
            return None;
        }
        let t_ = (q.dot(ax) * dd - q.dot(d)) / (n0 * n0);
        let near = {
            let s = (q + d * t_).dot(ax);
            let r = self.r * (1.0 + 0.10 * s.max(0.0) / self.r);
            ((q + d * t_) - ax * s).len() / r
        };
        if near > 4.0 && !rough {
            return None;
        }
        let (s0, s1) = (-self.r, self.long);
        let span = self.r * 8.0 / n0;
        let (a, e) = ((t_ - span).max(0.0), (t_ + span).min(far));
        if a >= e {
            return None;
        }
        let n = if rough { 10 } else { 40 };
        let h = (e - a) / n as f64;
        let light = self.jet * 1e-4 * 0.093 / 1e3;
        let mut hit = false;
        for i in 0..n {
            let p = q + d * (a + h * (i as f64 + dice));
            let s = p.dot(ax);
            if s < s0 || s > s1 {
                continue;
            }
            let r = self.r * (1.0 + 0.10 * s.max(0.0) / self.r);
            let x = (p - ax * s).len() / r;
            let k = (-x * x * 2.6).exp()
                * (self.r / r).powi(2)
                * (-(s.max(0.0) / (self.long * 0.28))).exp()
                * step(-self.r, self.r * 0.5, s);
            if k > 1e-5 {
                hit = true
            }
            l += b.lamp(1.0, 14000.0) * k * h
        }
        if !hit {
            return None;
        }
        let vol = PI * self.r * self.r * self.long * 0.10;
        Some(Seen { light: l * (light / vol / (4.0 * PI)).min(4e3 / self.r), through: V::all(1.0), near: a })
    }
    fn shade(&self, _: &Band, _: V, _: V) -> V {
        V::all(1.0)
    }
}
pub fn enter(o: &O) -> (Scene, Cam) {
    let mut s = Scene::new();
    s.stars = 0.5;
    let r = g(o, "r", 2.0);
    let speed = g(o, "speed", 7200.0);
    let high = g(o, "high", 62.0) * 1e3;
    let rho = 1.22 * (-(high) / 7200.0f64).exp();
    let dir = v(-1.0, 0.0, -0.06).norm();
    let (_, rec) = load("three-to-the-moon", &[]);
    let hd = Hand::of(&rec);
    let (_, wall) = Entry::heat(1.9 * r, speed, rho);
    let mut m = Mesh::new();
    let st = style(&J::Nil, &rec, 1968.0);
    capsule(&mut m, &T::ONE, r, 0.57, 1.42 * r, &hd, &st, K::ABLAT, K::CARBON, 4);
    let mut c = Craft::default();
    c.piece("cabin", m, Wear { char_: 0.75, wind: V::default(), ..CLEAN });
    let base = s.mats.len();
    let up = M::look(-dir, v(0., 1., 0.));
    let tip = M::rot(v(0., 1., 0.), 0.35);
    let t = T::new(tip.mul(&up), V::default());
    c.put(&mut s, &t, &|_| true);
    for q in &mut s.mats[base..] {
        if q.name.contains("reinforced") {
            q.temp = wall.min(3000.0);
            q.wear.hot = r
        } else {
            q.temp = wall * 0.42
        }
    }
    s.suns.push(sun(v(0.7, 0.6, -0.16), 1.0));
    let mut w = Globe::new(v(0., 0., -6.371e6 - high), 6.371e6, Kind::Living, 4);
    w.cloud = 0.5;
    w.towns = 0.01;
    w.turn = M::rot(v(0.4, 0.7, 0.5), 2.0);
    s.far.push(Box::new(Dome(w)));
    let e = Entry { p: t.ap(v(0., 0., 0.0)), dir, r, speed, rho, time: g(o, "t", 0.0), long: r * 34.0 };
    for i in 0..6 {
        let p = e.p + dir * (r * (0.05 - i as f64 * 1.6));
        s.lamp(p, r * 0.9, 380.0 * (speed / 7600.0).powi(5) * (rho / 2e-4) * r * r / (1.0 + i as f64), 2600.0)
    }
    s.far.push(Box::new(e));
    let (az, el) = (g(o, "az", 25.0).to_radians(), g(o, "el", 6.0).to_radians());
    let l = g(o, "lens", 45.0);
    let dist = r * g(o, "far", 9.0);
    (
        s,
        cam(
            v(el.cos() * az.sin(), -el.cos() * az.cos(), el.sin()) * dist,
            v(g(o, "lx", 1.6) * r, 0., g(o, "lz", 0.1) * r),
            v(0., 0., 1.),
            l,
        ),
    )
}
