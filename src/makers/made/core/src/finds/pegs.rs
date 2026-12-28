fn pegs(o: &O) -> Made {
    let mut s = Scene::new();
    s.suns.push(sun(g(o, "az", 310.0), g(o, "up", 8.0)));
    sky(&mut s, 1.0, SAND, 2.0);
    fine(&mut s, [0.10, 0.20, 0.28, 0.34, 0.40, 0.4, 0.3, 0.05]);
    let caps = [
        ((0.0, 0.74), (0.0, 0.76), 0.105),
        ((0.0, 0.40), (0.0, -0.10), 0.19),
        ((-0.17, 0.40), (-0.62, -0.02), 0.055),
        ((0.17, 0.40), (0.66, 0.10), 0.055),
        ((-0.10, -0.15), (-0.30, -1.02), 0.080),
        ((0.10, -0.15), (0.28, -1.02), 0.080),
    ];
    let body = move |x: f64, y: f64| {
        caps.iter()
            .map(|c| {
                let (dx, dy) = (c.1 .0 - c.0 .0, c.1 .1 - c.0 .1);
                let l = dx * dx + dy * dy;
                let t = if l > 0.0 { clamp(((x - c.0 .0) * dx + (y - c.0 .1) * dy) / l, 0.0, 1.0) } else { 0.0 };
                ((x - c.0 .0 - dx * t).powi(2) + (y - c.0 .1 - dy * t).powi(2)).sqrt() - c.2
            })
            .fold(9.0, f64::min)
    };
    let turn = |x: f64, y: f64| {
        let (c, n) = (0.55f64.cos(), 0.55f64.sin());
        (x * n + y * c, -x * c + y * n)
    };
    let hf = move |x: f64, y: f64| {
        let (a, b) = turn(x, y);
        let d = body(a, b);
        0.04 * fbm(v(x / 1.4, y / 1.4, 0.), 5, 0.5, 0.0, 3)
            + 0.0025 * ((x * 0.4 + y) * 75.0 + 3.0 * noise(v(x * 3.0, y * 3.0, 0.), 4)).sin() * step(0.02, 0.2, d)
            - 0.055 * step(0.02, -0.10, d)
            + 0.020 * (-((d - 0.035) / 0.035).powi(2)).exp()
            - 0.015 * (y - 2.0).max(0.0)
    };
    let eye = v(-0.45, -1.75, 1.75);
    let look = v(0.08, 0.10, 0.0);
    ground(&mut s, eye, look, 0.4, 60.0, 44.0, (1500, 1600), &hf, &|_, _| K::SAND);
    let mut w = Mesh::new();
    let e = 9e3;
    w.quad(v(-e, 1.0, -0.12), v(e, 1.0, -0.12), v(e, e, -0.12), v(-e, e, -0.12), K::WATER);
    s.place(w, T::ONE);
    stuff(&mut s, K::BARK, m("peg", WOOD, 0.03, false, 0.7, Pat::Plain, 1.0));
    stuff(&mut s, K::ROAD, m("cord", [0.3, 0.5, 0.56, 0.6, 0.6, 0.5, 0.4, 0.1], 0.03, false, 0.7, Pat::Plain, 1.0));
    let back = |a: f64, b: f64| {
        let (c, n) = (0.55f64.cos(), 0.55f64.sin());
        (a * n - b * c, a * c + b * n)
    };
    let mut ps = Mesh::new();
    let mut r = R::new(3, 3);
    for i in 0..23 {
        let b = 0.82 - 1.87 * i as f64 / 22.0 + r.r(-0.012, 0.012);
        let find = |sg: f64| {
            let mut a = sg * 0.9;
            while a * sg > 0.0 && body(a, b) > 0.045 {
                a -= sg * 0.004
            }
            a
        };
        let (l, q) = (find(-1.0), find(1.0));
        let put = |a: f64, m: &mut Mesh, sg: f64| {
            let (x, y) = back(a, b);
            let z = hf(x, y);
            let lean = {
                let c = back(sg, 0.0);
                v(c.0, c.1, 0.) * 0.012
            };
            let p = v(x, y, z);
            m.rod(p - v(0., 0., 0.03), p + v(0., 0., 0.034) + lean, 0.0042, 7, K::BARK);
            p + v(0., 0., 0.026) + lean * 0.8
        };
        if l > -0.02 && q < 0.02 {
            continue;
        }
        let (p, e) = (put(l, &mut ps, -1.0), put(q, &mut ps, 1.0));
        let cut = r.r(0.3, 0.7);
        let n = 26;
        for (a, z, f) in [(p, e, cut), (e, p, 1.0 - cut)] {
            let c: Vec<V> = (0..=n)
                .map(|j| {
                    let t = j as f64 / n as f64 * f * 0.93;
                    let q = a.mix(z, t);
                    let side = 0.02 * noise(v(t * 9.0, i as f64, f), 5);
                    let x = q.0 + side * 0.6;
                    let y = q.1 + side;
                    v(x, y, mix(a.2, hf(x, y) + 0.002, step(0.0, 0.05 / (z - a).len(), t)))
                })
                .collect();
            horn(&mut ps, &c, &|_| 0.0015, 5, K::ROAD)
        }
    }
    s.place(ps, T::ONE);
    (s, cam(eye, look, 30.0))
}
fn low_stone(o: &O) -> Made {
    let mut s = Scene::new();
    s.suns.push(sun(g(o, "az", 216.0), g(o, "up", 21.0)));
    let rm = 2600.0;
    let z0 = 2.5;
    let hf = move |x: f64, y: f64| {
        let d2 = x * x + y * y;
        let ridge = 5.2 * (-((y - 5.0 - 0.10 * x) / 4.5).powi(2)).exp() * (1.0 + 0.35 * noise(v(x / 7.0, y / 7.0, 0.), 3))
            + 8.5 * (-((y - 46.0 + 0.2 * x) / 11.0).powi(2)).exp() * (1.0 + 0.3 * noise(v(x / 11.0, y / 11.0, 4.), 3));
        let base = 0.5 * fbm(v(x / 14.0, y / 14.0, 0.), 5, 0.5, 0.0, 4)
            + ridge
            + craters(x + 60.0, y + 30.0, 26.0, 0.3, 9, 0.5) * 0.6
            + 0.03 * fbm(v(x * 2.0, y * 2.0, 0.), 4, 0.6, 0.0, 6)
            - d2 / (2.0 * rm);
        let w = (x - 0.0).abs();
        let floor = z0 - 1.0 - y * y / (2.0 * rm);
        let cut = floor + 1.0 - (1.0 - (w / 1.0).min(1.0).powi(2)).sqrt() + 7.0 * step(0.98, 1.7, w);
        if y > -6.0 && y < 90.0 {
            base.min(cut)
        } else {
            base
        }
    };
    let eye = v(g(o, "ex", 1.9), -13.5, 2.7);
    let look = v(-0.1, 3., g(o, "lz", 3.5));
    ground(&mut s, eye, look, 1.0, 900.0, 42.0, (1500, 1500), &hf, &|_, _| K::REGO);
    strew(&mut s, 7, 900, eye, 2.5, 90.0, 0.8, K::REGO, &hf, &|x, _| x.abs() > 1.6);
    let mut q = Mesh::new();
    lump(&mut q, 120, &|d| 0.78 * (1.0 + 0.05 * fbm(d * 1.6, 5, 0.5, 0.0, 9) + 0.06 * pits(d, 4.0, 4, 8)), K::ROCK);
    stuff(
        &mut s,
        K::ROCK,
        m("worn iron stone", [0.06, 0.09, 0.12, 0.17, 0.2, 0.25, 0.25, 0.15], 0.05, false, 0.4, Pat::Rock, 0.6),
    );
    s.place(q, T::at(v(0.0, g(o, "at", -1.5), z0 + 0.05)));
    let e = way(12.0, 15.0);
    let mut w = Globe::new(e * (6e7 / deg(7.0).sin()), 6e7, Kind::Ice, 5);
    w.tint = [0.3; 8];
    s.far.push(Box::new(w));
    (s, cam(eye, look, 32.0))
}
fn fair_race(o: &O) -> Made {
    let mut s = Scene::new();
    s.suns.push(sun(g(o, "az", 240.0), g(o, "up", 20.0)));
    let hf = |x: f64, y: f64| {
        let d = (x * x + y * y).sqrt();
        0.10 * fbm(v(x / 3.0, y / 3.0, 0.), 5, 0.5, 0.0, 4) * step(0.2, 1.5, d)
            + 0.25 * craters(x + 20.0, y + 6.0, 20.0, 0.12, 9, 0.5) * step(0.5, 1.6, d)
            + 0.006 * fbm(v(x * 9.0, y * 9.0, 0.), 4, 0.6, 0.0, 6)
            - 0.02 * (-((x + 0.16).powi(2) + y * y) / 0.012).exp()
            - 0.006 * (-(((x - 0.12) / 0.05).powi(2) + ((y + 0.02) / 0.16).powi(2))).exp()
            - d * d / 3.4e6
    };
    let eye = v(0.22, -1.15, 0.62);
    let look = v(0.0, 0.30, 0.10);
    ground(&mut s, eye, look, 0.25, 4e3, 44.0, (1600, 1600), &hf, &|_, _| K::REGO);
    strew(&mut s, 4, 700, v(0., 1.5, 0.), 0.7, 40.0, 0.35, K::REGO, &hf, &|x, y| {
        (x * x + y * y) > 0.3 && (x - 0.22).abs() + (y + 1.15).abs() > 0.9
    });
    let mut t = Mesh::new();
    lump(
        &mut t,
        300,
        &|d| {
            let q = v(d.0 / 1.0, d.1 / 0.9, d.2 / 9.0);
            1.0 / (q.0.abs().powf(2.6) + q.1.abs().powf(2.6) + q.2.abs().powf(3.0)).powf(1.0 / 2.7)
                * (1.0 + 0.10 * fbm(v(d.0 * 3.0, d.1 * 3.0, d.2 * 9.0), 6, 0.55, 0.0, 14))
        },
        K::ROCK,
    );
    s.place(t, T::new(M::rot(v(0., 1., 0.), 0.0693), v(-0.9, 5.2, 3.0)));
    stuff(&mut s, K::ROCK, m("spire", [0.05, 0.085, 0.10, 0.115, 0.14, 0.2, 0.2, 0.08], 0.02, false, 0.9, Pat::Rock, 1.2));
    let mut b = Mesh::new();
    lump(&mut b, 90, &|d| 0.062 * (1.0 + 0.10 * fbm(d * 1.4, 4, 0.5, 0.0, 6)), K::SPUNROCK);
    s.place(b, T::at(v(-0.16, 0.0, hf(-0.16, 0.0) + 0.052)));
    let mut f = Mesh::new();
    let l = 0.30;
    let rib = |t: f64| v(0.035 * (t * 2.4).sin(), (t - 0.5) * l, 0.010 + 0.018 * (t * PI).sin());
    let c: Vec<V> = (0..=30).map(|i| rib(i as f64 / 30.0)).collect();
    horn(&mut f, &c, &|t| 0.0026 * (1.0 - 0.8 * t), 7, K::LIME);
    let mut r = R::new(5, 5);
    for sg in [-1.0, 1.0] {
        let n = 190;
        let mut split = 0.0;
        for i in 0..n {
            let t = 0.20 + 0.79 * i as f64 / n as f64;
            if r.u() < 0.025 {
                split = r.r(0.10, 0.35)
            }
            split *= 0.86;
            let w = 0.050 * ((t - 0.17) / 0.83 * PI).sin().max(0.0).powf(0.45) * if sg > 0.0 { 0.75 } else { 1.0 };
            let p = rib(t);
            let a = 0.62 + split;
            let e = p + v(sg * w * f64::cos(a - 0.62), w * 1.0 * a.sin(), 0.007 * noise(v(t * 9.0, sg, 0.), 3) + 0.006);
            let h = v(0., l * 0.79 / n as f64 * 0.62, 0.);
            f.quad(p - h, p + h, e + h * 0.9, e - h * 0.9, if t > 0.82 { K::DARK } else { K::WHITE })
        }
    }
    stuff(&mut s, K::WHITE, m("feather", [0.3, 0.55, 0.6, 0.62, 0.65, 0.5, 0.4, 0.05], 0.03, false, 0.5, Pat::Leaf, 0.1));
    s.place(f, T::new(M::rot(Z, 1.15), v(0.14, -0.02, hf(0.14, -0.02) + 0.008)));
    (s, cam(eye, look, 34.0))
}
