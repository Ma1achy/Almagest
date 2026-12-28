pub fn pot(q: Pot, glaze: K, s: &mut Scene, t: T) {
    let (b, h) = (q.belly, q.tall);
    let mut p = Mesh::new();
    let turn = |m: &mut Mesh, c: &[V], n: usize| {
        let pr: Vec<(f64, f64)> = bend(c, n).iter().map(|q| (q.0.max(0.0), q.1)).collect();
        m.turned(&T::ONE, &pr, 160, 0., TAU, 0.7, glaze)
    };
    let top = 0.50 * h;
    turn(
        &mut p,
        &[
            v(0.0, -0.52 * h, 0.),
            v(0.36 * b, -0.52 * h, 0.),
            v(0.42 * b, -0.48 * h, 0.),
            v(0.74 * b, -0.18 * h, 0.),
            v(0.80 * b, 0.10 * h, 0.),
            v(0.62 * b, 0.38 * h, 0.),
            v(0.36, top, 0.),
            v(0.34, top + 0.06, 0.),
            v(0.30, top + 0.06, 0.),
        ],
        72,
    );
    turn(
        &mut p,
        &[
            v(0.33, top + 0.045, 0.),
            v(0.34, top + 0.075, 0.),
            v(0.24, top + 0.15, 0.),
            v(0.07, top + 0.19, 0.),
            v(0.05, top + 0.23, 0.),
            v(0.10, top + 0.30, 0.),
            v(0.07, top + 0.36, 0.),
            v(0.0, top + 0.375, 0.),
        ],
        48,
    );
    let k = q.spout;
    let line = bend(
        &[
            v(0.62 * b, 0., -0.20 * h),
            v(0.62 * b + 0.30 * k, 0., -0.10 * h),
            v(0.62 * b + 0.44 * k, 0., 0.22 * h),
            v(0.62 * b + 0.62 * k, 0., top),
        ],
        50,
    );
    horn(&mut p, &line, &|t| 0.20 * (1.0 - t).powf(1.3) + 0.085, 48, glaze);
    horn(&mut p, &line[4..], &|t| (0.20 * (1.0 - t).powf(1.3) + 0.085) * 0.78, 48, glaze);
    p.torus(&T::new(M::look((line[50] - line[48]).norm(), v(0., 1., 0.)), line[50]), 0.076, 0.012, 48, 10, glaze);
    let e = 0.47 * b.max(0.85);
    for sg in [-1.0, 1.0] {
        p.torus(&T::new(M::look(v(0., 1., 0.), Z), v(sg * e, 0., 0.46 * h + 0.03)), 0.060, 0.022, 30, 12, glaze)
    }
    let l: Vec<V> = (0..=60)
        .map(|i| {
            let a = PI * i as f64 / 60.0;
            v((e + 0.02) * a.cos() * (1.0 + 0.35 * a.sin()), 0., 0.46 * h + 0.05 + 0.80 * q.hoop * a.sin().powf(0.8))
        })
        .collect();
    horn(
        &mut p,
        &l,
        &|t| 0.026 + 0.016 * (t * PI).sin().powf(0.5) + 0.003 * (t * 260.0).sin() * step(0.15, 0.3, (t * PI).sin()),
        20,
        K::ROAD,
    );
    s.place(p, t)
}
fn pots(_o: &O) -> Made {
    let mut s = Scene::new();
    s.suns.push(star(way(222.0, 32.0), 0.3, 5772.0, 0.8));
    sky(&mut s, 1.0, SAND, 9.0);
    s.stars = 0.0;
    stuff(&mut s, K::WHITE, m("glazed clay", [0.16, 0.44, 0.50, 0.52, 0.55, 0.5, 0.4, 0.1], 0.05, false, 0.10, Pat::Plain, 1.0));
    stuff(&mut s, K::HULL, m("iron glaze", [0.03, 0.045, 0.06, 0.13, 0.2, 0.3, 0.3, 0.1], 0.05, false, 0.14, Pat::Plain, 1.0));
    stuff(&mut s, K::TANK, m("green glaze", [0.05, 0.11, 0.20, 0.13, 0.25, 0.3, 0.3, 0.1], 0.05, false, 0.12, Pat::Plain, 1.0));
    stuff(&mut s, K::ROAD, m("cane", [0.08, 0.14, 0.24, 0.36, 0.5, 0.5, 0.4, 0.1], 0.03, false, 0.6, Pat::Plain, 1.0));
    stuff(&mut s, K::ROCK, m("shelf", GREY, 0.03, false, 0.8, Pat::Rock, 2.0));
    let one = |i: u64| {
        let mut r = R::new(i, 40);
        Pot { belly: r.r(0.7, 1.15), tall: r.r(0.7, 1.35), spout: r.r(0.7, 1.25), hoop: r.r(0.45, 1.1) }
    };
    for i in 0..10u64 {
        let (q, k) = if i == 0 {
            (Pot::FIRST, K::WHITE)
        } else if i == 9 {
            (Pot::FIRST.mix(one(5), 0.5), K::WHITE)
        } else {
            (one(i), [K::WHITE, K::HULL, K::TANK][(hash2(i, 3) % 3) as usize])
        };
        let (x, z) = ((i % 5) as f64 * 2.55 - 5.1, if i < 5 { 2.55 } else { 0.0 });
        pot(q, k, &mut s, T::new(M::rot(Z, 0.35), v(x, 0., z + 0.53 * q.tall)))
    }
    let mut b = Mesh::new();
    for z in [0.0, 2.55] {
        b.block(&T::at(v(0., 0.3, z - 0.09)), v(13.6, 2.4, 0.16), 0.02, K::ROCK)
    }
    b.block(&T::at(v(0., 1.55, 2.0)), v(13.6, 0.16, 6.0), 0.02, K::ROCK);
    s.place(b, T::ONE);
    (s, cam(v(-1.2, -16.0, 3.4), v(0., 0., 2.0), 42.0))
}
fn teapot(o: &O) -> Made {
    let mut s = Scene::new();
    let sd = way(g(o, "az", 212.0), g(o, "up", 26.0));
    s.suns.push(star(sd, 0.2, 5772.0, 0.55));
    s.stars = g(o, "stars", 7e4);
    stuff(&mut s, K::WHITE, m("glazed clay", [0.16, 0.44, 0.50, 0.52, 0.55, 0.5, 0.4, 0.1], 0.05, false, 0.10, Pat::Plain, 1.0));
    stuff(&mut s, K::ROAD, m("cane", [0.08, 0.14, 0.24, 0.36, 0.5, 0.5, 0.4, 0.1], 0.03, false, 0.6, Pat::Plain, 1.0));
    let t = T::new(M::rot(v(0.25, 1.0, 0.15), g(o, "roll", 0.32)).mul(&M::rot(Z, g(o, "yaw", 2.75))), V::default());
    pot(Pot::FIRST, K::WHITE, &mut s, t);
    let e = way(g(o, "paz", 17.0), g(o, "pup", -9.0));
    let r = 6.36e6;
    let mut w = Globe::new(e * (r / deg(g(o, "size", 9.0)).sin()), r, Kind::Living, 9);
    w.turn = M::rot(v(0.9, 0.2, 0.3), 1.2);
    w.cloud = 0.55;
    s.far.push(Box::new(w));
    let e = way(-21.5, 9.5);
    let mut w = Globe::new(e * (r * 0.5 / deg(0.55).sin()), r * 0.5, Kind::Bare, 12);
    w.tint = [0.05, 0.09, 0.16, 0.28, 0.35, 0.3, 0.3, 0.05];
    s.far.push(Box::new(w));
    (s, cam(v(0.0, -4.7, 0.6), v(g(o, "lx", 0.35), 0., g(o, "lz", 0.27)), g(o, "lens", 37.0)))
}
pub struct Whirl {
    pub c: V,
    pub r: f64,
    pub m: M,
    pub power: f64,
}
impl Far for Whirl {
    fn look(&self, b: &Band, _s: &[Sun], o: V, d: V, far: f64, _a: f64, rough: bool, dice: f64) -> Option<Seen> {
        let (a, e) = ball(o, d, self.c, self.r * 0.985)?;
        if e <= 0.0 || a > far {
            return None;
        }
        let a = a.max(0.0);
        let n = if rough { 10 } else { 110 };
        let dt = (e - a) / n as f64;
        let mut l = V::default();
        let mut t = V::all(1.0);
        let (old, young, gas) = (b.lamp(1.0, 3900.0), b.lamp(1.0, 11000.0), v(1.0, 0.16, 0.34));
        for i in 0..n {
            let q = self.m.tr(o + d * (a + dt * (i as f64 + dice)) - self.c) / self.r;
            let rr = (q.0 * q.0 + q.1 * q.1).sqrt();
            if q.2.abs() > 0.42 || rr > 0.95 {
                continue;
            }
            let ph = q.1.atan2(q.0);
            let wob = 0.5 * fbm(q * 3.2, 4, 0.55, 0.0, 41);
            let arm = (2.0 * (ph - 3.3 * (rr + 0.05).ln() + wob)).cos();
            let arm2 = ((arm + 1.0) * 0.5).powf(3.0);
            let f = fbm(v(q.0, q.1, q.2 * 2.0) * 9.0, 6, 0.66, 0.0, 43);
            let disc = (-(q.2 / 0.035).abs()).exp() * (-rr / 0.26).exp();
            let bulge = (-(v(q.0, q.1, q.2 * 1.5).len() / 0.062)).exp() * 22.0;
            let on = step(0.93, 0.6, rr);
            let warm = disc * (0.7 + 0.5 * arm2) + bulge;
            let cool = disc * arm2 * 3.4 * (1.0 + 1.5 * f).max(0.05) * step(0.06, 0.2, rr);
            let knot = (f - 0.52).max(0.0) * 26.0 * disc * arm2;
            let lane = ((2.0 * (ph - 3.3 * (rr + 0.05).ln() + wob) + 0.75).cos() * 0.5 + 0.5).powf(5.0);
            let dust = (-(q.2 / 0.014).powi(2)).exp()
                * lane
                * (0.5 + 1.3 * f).max(0.0)
                * step(0.07, 0.16, rr)
                * step(0.75, 0.4, rr)
                * 38.0;
            let h = dt / self.r;
            l += t * (old * warm + young * cool + gas * knot) * (h * self.power * 5.0 * on);
            t = t * v(0.75, 1.0, 1.32).map(|k| (-k * dust * h).exp())
        }
        let dark = 0.10;
        let n = (o + d * a - self.c).norm();
        let c = (-d.dot(n)).max(0.0);
        let fr = 0.04 + 0.96 * (1.0 - c).powi(5);
        let q = d + n * (2.0 * c);
        let open = step(0.15, -0.25, q.1) * step(-0.02, 0.10, q.2);
        let warm = v(1.05, 1.0, 0.9);
        let mut env = b.lamp(1.0, 9000.0) * (5.5 * open * (1.2 - 0.6 * q.2.max(0.0)))
            + warm * (1.6 * step(0.05, -0.3, q.2) * step(0.6, -0.4, q.1) + 0.5);
        for s in _s {
            let (sd, _, e) = s.see(self.c, b);
            let off = (sd - q).len();
            env += e * ((-(off / 0.035).powi(2)).exp() * 60.0)
        }
        l = l + env * fr;
        let dark = dark * (1.0 - fr);
        Some(Seen { light: l, through: t * dark, near: a })
    }
    fn shade(&self, _b: &Band, p: V, d: V) -> V {
        match ball(p, d, self.c, self.r * 0.97) {
            Some((_, e)) if e > 1e-3 => V::all(0.3),
            _ => V::all(1.0),
        }
    }
}
