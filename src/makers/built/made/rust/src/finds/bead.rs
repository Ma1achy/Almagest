fn bead(o: &O) -> Made {
    let mut s = Scene::new();
    s.suns.push(sun(g(o, "az", 285.0), g(o, "up", 14.0)));
    sky(&mut s, 1.0, [0.05, 0.05, 0.08, 0.06, 0.4, 0.2, 0.1, 0.03], 50.0);
    let eye = v(g(o, "ex", 1.0), -12.0, g(o, "ez", 4.3));
    let c = v(0.0, 0.0, 1.15);
    let soil = |x: f64, y: f64| {
        let d = (x * x + y * y).sqrt();
        0.5 * fbm(v(x / 6.0, y / 6.0, 0.0), 5, 0.5, 0.0, 3) * step(0.8, 3.0, d)
            + 0.10 * fbm(v(x * 1.3, y * 1.3, 0.0), 5, 0.65, 0.0, 4)
            - 0.45 * (-(d / 1.3).powi(2)).exp()
            - 0.0009 * d * d
    };
    ground(&mut s, eye, c, 0.6, 160.0, 46.0, (900, 900), &soil, &|_, _| K::SAND);
    stuff(&mut s, K::SAND, m("damp earth", [0.025, 0.035, 0.05, 0.07, 0.12, 0.15, 0.1, 0.04], 0.03, false, 0.55, Pat::Road, 1.0));
    let mut st = Mesh::new();
    lump(
        &mut st,
        160,
        &|d| {
            let q = v(d.0 / 11.0, d.1 / 7.5, d.2 / 2.6);
            1.0 / (q.0.abs().powf(2.6) + q.1.abs().powf(2.6) + q.2.abs().powf(2.6)).powf(1.0 / 2.6)
                * (1.0 + 0.10 * fbm(d * 1.6, 6, 0.55, 0.0, 6))
        },
        K::ROCK,
    );
    stuff(&mut s, K::ROCK, m("field stone", [0.05, 0.075, 0.09, 0.105, 0.15, 0.2, 0.2, 0.1], 0.03, false, 0.7, Pat::Rock, 2.4));
    s.place(st, T::new(M::rot(v(1., 0.12, 0.), g(o, "tip", 1.05)), v(1.0, 8.8, 6.2)));
    stuff(&mut s, K::LEAF, m("moss", [0.02, 0.028, 0.085, 0.045, 0.45, 0.25, 0.09, 0.03], 0.03, false, 0.6, Pat::Leaf, 1.0));
    let mut q = R::new(4, 4);
    let mut tuft = vec![];
    for k in 0..4 {
        let mut t = Mesh::new();
        let mut r = R::new(9, k);
        let b = bend(&[V::default(), v(0.1, 0., 0.5), v(r.r(0.1, 0.35), r.r(-0.2, 0.2), 1.0)], 8);
        for i in 0..34 {
            let f = i as f64 / 34.0;
            let p = b[(f * 8.0) as usize];
            let a = i as f64 * 2.4;
            let n = v(a.cos(), a.sin(), 0.75).norm();
            let l = 0.22 * (1.1 - 0.6 * f);
            let w = n.cross(Z).norm() * 0.028;
            let e = p + n * l;
            t.quad(p - w, p + w, e + w * 0.1, e - w * 0.1, K::LEAF)
        }
        tuft.push(s.mesh(t))
    }
    for i in 0..26000u64 {
        let (x, y) = (q.r(-22.0, 22.0), q.r(-9.0, 26.0));
        let k = fbm(v(x / 4.5, y / 4.5, 0.0), 4, 0.55, 0.0, 12);
        let d = (x * x + y * y).sqrt();
        if k < 0.02 + 0.5 * (-(d / 2.0).powi(2)).exp()
            || (y > 1.7 && y < 13.0 && x.abs() < 10.0)
            || (y < -4.0 && (x - 0.7).abs() < 1.6)
        {
            continue;
        }
        let z = q.r(0.45, 1.1) * (0.6 + k);
        s.put(tuft[q.i(4)], T::new(M::rot(Z, q.r(0., TAU)).scale(z), v(x, y, soil(x, y) - 0.05)), i)
    }
    strew(&mut s, 5, 260, V::default(), 2.2, 20.0, 1.6, K::ROCK, &soil, &|x, y| {
        (y < 1.5 || y > 12.0) && !(y < -4.0 && (x - 0.7).abs() < 1.8)
    });
    let r = 1.0;
    let n = v(-0.32, -0.62, 0.72).norm();
    s.far.push(Box::new(Whirl { c, r, m: M::look(n, v(1., 0., 0.)), power: g(o, "power", 3.0) }));
    s.lamp(c + v(0., 0., -0.98), 0.05, g(o, "spill", 6.0), 4600.0);
    (s, soft(cam(eye, v(0.35, 0., g(o, "lz", 1.6)), g(o, "lens", 62.0)), g(o, "open", 110.0), c - v(0., 0.6, 0.)))
}
fn three_hearths(o: &O) -> Made {
    let mut s = Scene::new();
    s.suns.push(star(way(g(o, "az", 248.0), g(o, "up", 14.0)), 0.12, 5600.0, 0.6));
    let r = 5.2;
    let hill = [(v(-0.44, -0.36, 0.88), true, 0.46), (v(0.40, -0.22, 0.92), true, 0.50), (v(-0.06, 0.02, 1.0), false, 0.44)]
        .map(|h| (h.0.norm(), h.1, h.2));
    let body = move |d: V| {
        let mut h =
            r * (1.0 + 0.07 * fbm(d * 1.2, 5, 0.45, 0.0, 3) + 0.35 * pits(d, 5.0, 5, 60) + 0.004 * fbm(d * 26.0, 4, 0.6, 0.0, 9));
        for (c, _, k) in hill {
            let e = (d - c).len() * r;
            let hgt = k;
            let rim = 0.12;
            let cone =
                if e < rim { hgt - 0.22 * (1.0 - (e / rim).powi(2)) } else { hgt * (1.0 - (e - rim) / 0.62).max(0.0).powf(1.45) };
            h += cone * (1.0 + 0.12 * noise(d * 24.0, 5))
        }
        h
    };
    let mut m0 = Mesh::new();
    lump(&mut m0, 1000, &body, K::REGO);
    s.place(m0, T::ONE);
    stuff(
        &mut s,
        K::REGO,
        m("grey clinker", [0.05, 0.08, 0.095, 0.11, 0.14, 0.2, 0.2, 0.06], 0.0, false, 1.0, Pat::Regolith, 1.0),
    );
    for (c, hot, _) in hill {
        if hot {
            let p = c * (body(c) + 0.10);
            s.lamp(p, 0.06, g(o, "fire", 0.9), 1250.0);
            let mut f = Mesh::new();
            f.ball(&T::at(c * (body(c) + 0.0)), 0.075, 20, K::RED);
            s.place(f, T::ONE)
        }
    }
    stuff(
        &mut s,
        K::RED,
        Mat {
            glow: g(o, "ember", 9.0),
            kelvin: 1200.0,
            temp: 1200.0,
            listed: true,
            ..m("ember", [0.1; 8], 0.04, false, 0.9, Pat::Lamp, 1.0)
        },
    );
    for (i, (c, hot, _)) in hill.iter().enumerate() {
        if *hot {
            s.far.push(Box::new(Breath {
                p: *c * (body(*c) + 0.02),
                up: *c,
                long: 1.7,
                seed: i as u32,
                much: g(o, "smoke", 1.0),
            }))
        }
    }
    let fd = v(0.02, -0.47, 0.90).norm();
    let foot = fd * (body(fd) - 0.01);
    stuff(&mut s, K::WHITE, m("frost", [0.45, 0.52, 0.50, 0.47, 0.42, 0.12, 0.05, 0.03], 0.02, false, 0.25, Pat::Leaf, 0.05));
    let mut f = Mesh::new();
    let (fx, fy) = frame(fd);
    let top = foot + fd * 0.40 + fx * 0.03;
    horn(&mut f, &bend(&[foot, foot + fd * 0.2 - fy * 0.02, top], 14), &|t| 0.012 * (1.0 - 0.4 * t), 10, K::WHITE);
    let n = (fd * 0.55 + v(-0.35, -0.75, 0.2)).norm();
    bloom(&mut f, &T::new(M::look(n, fx), top), 11, 0.21, 0.09, 0.42, K::WHITE, K::WHITE, 5);
    for a in [0.4, 2.6] {
        let t = T::new(M::look((fd + (fx * f64::cos(a) + fy * f64::sin(a)) * 1.1).norm(), fd), foot + fd * 0.1);
        sheet(&mut f, 8, 12, &|u, w| t.ap(v((u - 0.5) * 0.06 * (w * PI).sin(), 0.05 * w * w, 0.22 * w)), K::WHITE)
    }
    s.place(f, T::ONE);
    for (i, a) in [-0.5f64, 0.0, 0.5].into_iter().enumerate() {
        let dir = (fd * 1.0 + (v(-0.9, 0.25, 0.0) + v(0.25, 0.9, 0.0) * (a * 0.6)).norm() * 0.075).norm();
        let w = upright(0.20, 0.05, 0.36, 0.4, 20 + i as u32, K::ROCK);
        let n = v(0.9, -0.25, 0.0) - v(0.25, 0.9, 0.) * (a * 0.8);
        let z = dir;
        let y = (n - z * n.dot(z)).norm();
        s.place(w, T::new(M(y.cross(z), y, z), dir * (body(dir) - 0.06)))
    }
    let e = way(g(o, "paz", -13.0), g(o, "pup", -6.0));
    let mut w = Globe::new(e * (6e7 / deg(3.4).sin()), 6e7, Kind::Bare, 6);
    w.tint = [0.06, 0.10, 0.15, 0.22, 0.3, 0.3, 0.2, 0.1];
    s.far.push(Box::new(w));
    (
        s,
        cam(
            v(g(o, "ex", 0.3), g(o, "ey", -6.4), g(o, "ez", 7.4)),
            v(g(o, "lx", 0.05), -1.4, g(o, "lz", 5.65)),
            g(o, "lens", 31.0),
        ),
    )
}
pub struct Breath {
    pub p: V,
    pub up: V,
    pub long: f64,
    pub seed: u32,
    pub much: f64,
}
impl Far for Breath {
    fn look(&self, b: &Band, suns: &[Sun], o: V, d: V, far: f64, _a: f64, rough: bool, dice: f64) -> Option<Seen> {
        if rough {
            return None;
        }
        let mid = self.p + self.up * (self.long * 0.5);
        let (a, e) = ball(o, d, mid, self.long * 0.62)?;
        let a = a.max(0.0);
        let e = e.min(far);
        if e <= a {
            return None;
        }
        let n = 26;
        let dt = (e - a) / n as f64;
        let mut l = V::default();
        let mut t = 1.0;
        let (x, y) = frame(self.up);
        for i in 0..n {
            let q = o + d * (a + dt * (i as f64 + dice)) - self.p;
            let h = q.dot(self.up) / self.long;
            if h < 0.0 || h > 1.0 {
                continue;
            }
            let s = self.seed as f64 * 9.0;
            let c = v(noise(v(h * 3.0, s, 0.), 1), noise(v(h * 3.0, s, 5.), 1), 0.) * (0.22 * h * self.long);
            let r = (0.035 + 0.13 * h) * self.long;
            let u = v(q.dot(x) - c.0, q.dot(y) - c.1, 0.0);
            let k = (-(u.dot(u)) / (r * r) * 2.0).exp()
                * (1.0 - h).powf(1.2)
                * step(0.0, 0.04, h)
                * (1.0 + 1.6 * fbm(v(u.0 / r, u.1 / r, h * 7.0) * 1.3, 4, 0.6, 0.0, self.seed + 3)).max(0.0);
            let sg = self.much * 1.6 / self.long * k / (0.3 + 3.0 * h);
            for s in suns {
                let (sd, _, e) = s.see(o, b);
                let c = d.dot(sd);
                let g: f64 = 0.5;
                l += e * (t * sg * dt * (1.0 - g * g) / (4.0 * PI * (1.0 + g * g - 2.0 * g * c).powf(1.5)))
            }
            t *= (-sg * dt).exp()
        }
        Some(Seen { light: l, through: V::all(t), near: a })
    }
    fn shade(&self, _b: &Band, _p: V, _d: V) -> V {
        V::all(1.0)
    }
}
