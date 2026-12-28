fn lines_not_there(o: &O) -> Made {
    let mut s = Scene::new();
    s.suns.push(sun(g(o, "az", 215.0), 12.0));
    struct Desert {
        c: V,
        r: f64,
        blur: f64,
    }
    impl Desert {
        fn dark(&self, n: V, foot: f64) -> f64 {
            let mut l = 0.0f64;
            let hub: Vec<V> = (0..9)
                .map(|i| {
                    let mut q = R::new(77, i);
                    (v(q.r(-0.9, 0.9), -0.62, q.r(-0.75, 0.7))).norm()
                })
                .collect();
            for i in 0..9usize {
                for k in [1usize, 2, 4] {
                    let j = (i + k) % 9;
                    let (a, b) = (hub[i], hub[j]);
                    let ax = a.cross(b).norm();
                    let off = n.dot(ax).asin();
                    if off.abs() > 0.03 + self.blur * 3.0 {
                        continue;
                    }
                    let t = n.cross(ax).dot(a.cross(ax)).clamp(-1.0, 1.0);
                    let ang = a.dot(b).acos();
                    let along = t.acos() * n.dot(ax.cross(a)).signum();
                    if along < -0.02 || along > ang + 0.02 {
                        continue;
                    }
                    if self.blur > 0.0 {
                        let w = 0.004 + self.blur;
                        l = l.max(0.42 * (-(off / w).powi(2)).exp())
                    } else {
                        let st = 0.047;
                        let m = (along / st).round();
                        let id = hash2((i * 9 + j) as u64, m as i64 as u64);
                        let (u, h) = (unit(id), unit(hash(id)));
                        let c = (m + 0.5 * (u - 0.5)) * st;
                        let oo = 0.014 * (h - 0.5);
                        let rad = 0.005 + 0.010 * u * h;
                        let d = ((along - c).powi(2) + (off - oo).powi(2)).sqrt() / rad;
                        l = l.max(0.62 * (1.0 - step(0.7, 1.0 + foot / rad, d + 0.3 * noise(n * 60.0, 3))))
                    }
                }
            }
            l
        }
    }
    impl Far for Desert {
        fn look(&self, b: &Band, suns: &[Sun], o: V, d: V, far: f64, a: f64, _r: bool, _q: f64) -> Option<Seen> {
            let edge = self.r * (1.0 + self.blur);
            let (t, _) = ball(o, d, self.c, edge)?;
            if t < 0.0 || t > far {
                return None;
            }
            let n = (o + d * t - self.c).norm();
            let foot = a * t / self.r;
            let (sd, _, e) = suns[0].see(self.c, b);
            let f = foot.max(self.blur * 0.8);
            let rust = b.rho(&[0.05, 0.075, 0.13, 0.28, 0.35, 0.38, 0.35, 0.06]);
            let sand = b.rho(&[0.06, 0.11, 0.21, 0.37, 0.43, 0.45, 0.4, 0.05]);
            let q = fbm(n * 1.9, 8, 0.58, f * 1.9, 5);
            let mut rho = rust.mix(sand, step(-0.25, 0.3, q)) * (1.0 + 0.25 * fbm(n * 14.0, 7, 0.62, f * 14.0, 7));
            let cap = step(0.93, 0.955, n.2 + 0.015 * fbm(n * 9.0, 4, 0.6, f * 9.0, 9));
            rho = rho.mix(b.rho(&SNOW), cap) * (1.0 - self.dark(n, foot) * (1.0 - cap));
            let mut nn = n;
            if self.blur == 0.0 {
                let h = |m: V| pits(m, 7.0, 6, 31) * 0.55 + 0.012 * fbm(m * 6.0, 7, 0.5, foot * 6.0, 13);
                let (x, y) = frame(n);
                let e = (foot * 1.2).max(4e-4);
                let z = h(n);
                nn = (n - (x * (h((n + x * e).norm()) - z) + y * (h((n + y * e).norm()) - z)) * (0.8 / e)).norm()
            }
            let limb = n.dot(-d).max(0.0);
            let c = if self.blur > 0.0 { step(0.0, 3.0 * self.blur.sqrt() * 0.7, limb) } else { 1.0 };
            Some(Seen {
                light: rho * e * (nn.dot(sd).max(0.0) * step(-0.02, 0.05, n.dot(sd)) * c / PI),
                through: V::all(1.0 - c),
                near: t,
            })
        }
        fn shade(&self, _: &Band, _: V, _: V) -> V {
            V::all(1.0)
        }
    }
    let r = 3.4e6;
    for (x, blur) in [(-3.75e6, 0.020), (3.75e6, 0.0)] {
        s.far.push(Box::new(Desert { c: v(x, 0., 0.), r, blur }))
    }
    (s, cam(v(0., -4.2e7, 0.), V::default(), 93.0))
}
fn slow_stones(o: &O) -> Made {
    let mut s = Scene::new();
    s.suns.push(sun(g(o, "az", 38.0), g(o, "up", 9.0)));
    sky(&mut s, 1.0, SAND, 3.0);
    earth(&mut s, [0.12, 0.22, 0.30, 0.36, 0.42, 0.42, 0.35, 0.05]);
    let mut r = R::new(21, 1);
    let st: Vec<(f64, f64, f64, f64, f64)> = (0..17)
        .map(|i| {
            let a = deg(-52.0 + 104.0 * (i as f64 + r.r(0.1, 0.9)) / 17.0);
            let d = r.r(3.0, 6.0) + 9.0 * r.u().powi(2);
            let near = 1.5 + (d - 1.5) * (-0.06 * g(o, "days", 0.0)).exp();
            (near * a.sin(), -6.0 + near * a.cos(), a, r.r(4.0, 15.0) + d - near, r.r(0.16, 0.42))
        })
        .collect();
    let sc = st.clone();
    let hf = move |x: f64, y: f64| {
        let q = v(x * 5.0 + 0.4 * noise(v(x * 4.0, y * 4.0, 0.), 3), y * 5.0 + 0.4 * noise(v(x * 4.0, y * 4.0, 5.), 3), 0.);
        let far = (x * x + y * y).sqrt();
        let mut z = if far < 60.0 {
            let (a, b, _) = cells(q, 9);
            -0.012 * (1.0 - step(0.0, 0.10, b - a))
        } else {
            0.0
        };
        z += 0.0015 * noise(v(x * 20.0, y * 20.0, 0.), 5);
        for (a, b, an, l, w) in &sc {
            let (dx, dy) = (x - a, y - b);
            let t = dx * an.sin() + dy * an.cos();
            let e = dx * an.cos() - dy * an.sin() + 0.22 * w * (t * 0.8).sin() * step(0.0, 2.0, t);
            if t > 0.0 && t < *l {
                let h = w * 0.42;
                z = mix(z, -0.022, 1.0 - step(h * 0.8, h, e.abs())) + 0.016 * (-((e.abs() - h * 1.12) / (h * 0.16)).powi(2)).exp()
            }
        }
        z + step(300.0, 2500.0, far) * 420.0 * (0.12 + fbm(v(x / 1500.0, y / 1500.0, 1.), 6, 0.52, 0.0, 8)).max(0.0)
    };
    let eye = v(0.0, -7.6, 1.15);
    let look = v(0., 0., 0.12);
    ground(&mut s, eye, look, 0.8, 2e4, 44.0, (1700, 1800), &hf, &|_, _| K::SAND);
    stuff(&mut s, K::ROCK, m("dolomite", [0.05, 0.075, 0.085, 0.095, 0.13, 0.17, 0.17, 0.1], 0.03, false, 0.8, Pat::Rock, 0.5));
    for (i, q) in st.iter().enumerate() {
        let k = stone(i as u64 + 60, K::ROCK);
        let mut rr = R::new(i as u64, 1);
        s.place(k, T::new(M::rot(Z, rr.r(0., 6.)).scale(q.4 * 1.15), v(q.0, q.1, q.4 * 0.42)))
    }
    (s, cam(eye, look, 28.0))
}
