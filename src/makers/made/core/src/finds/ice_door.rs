fn ice_door(o: &O) -> Made {
    let mut s = Scene::new();
    s.suns.push(sun(g(o, "az", 7.0), g(o, "up", 11.0)));
    sky(&mut s, g(o, "air", 1.0), SNOW, 4.0);
    let u = 0.62;
    let (w, h) = (4.0 * u, 9.0 * u);
    let eye = v(g(o, "ex", -2.6), g(o, "ey", -17.5), g(o, "ez", 1.6));
    let look = v(g(o, "lx", -1.6), 0., g(o, "lz", 3.6));
    let snow = |x: f64, y: f64| {
        let d = (x * x + y * y).sqrt();
        0.35 * fbm(v(x / 11.0, y / 11.0, 1.0), 4, 0.45, 0.0, 6) * step(1.5, 7.0, d)
            + 0.055 * fbm(v(x * 0.35 + 0.3 * y, y * 1.6, 2.0), 5, 0.55, 0.0, 9) * step(1.0, 4.0, d)
            + step(300.0, 3000.0, d) * 260.0 * (fbm(v(x / 2600.0, y / 2600.0, 5.0), 5, 0.5, 0.0, 14)).max(-0.1)
            - d * d / (2.0 * RE)
            + 0.8 * step(6.0, 14.0, x.abs()) * (-(y / 2.5).powi(2)).exp()
    };
    ground(&mut s, eye, look, 0.8, 5e4, 40.0, (1400, 1500), &snow, &|_, _| K::SAND);
    stuff(&mut s, K::SAND, m("wind-packed snow", SNOW, 0.02, false, 0.7, Pat::Road, 1.0));
    stuff(&mut s, K::ICE, m("old ice", [0.62, 0.68, 0.58, 0.40, 0.18, 0.03, 0.02, 0.03], 0.02, false, 0.22, Pat::Rock, 2.2));
    let top = |x: f64| 9.6 - 0.018 * x * x + 2.0 * fbm(v(x / 6.0, 0.4, 0.0), 5, 0.55, 0.0, 21) - 0.6 * (x * 0.11).max(0.0);
    let near = |x: f64, z: f64| {
        let dx = (x.abs() - w * 0.5).max(0.0);
        let dz = (z - h).max(0.0);
        1.0 - step(0.10, 1.5, (dx * dx + dz * dz).sqrt())
    };
    let face = |x: f64, z: f64, sg: f64| -> V {
        let k = near(x, z);
        let t = top(x);
        let e = clamp((t - z) / t, 0.0, 1.0);
        let thick = 0.5 * u * k
            + (1.0 - k)
                * (0.12
                    + 1.5 * e.powf(0.8)
                    + 0.65 * fbm(v(x / 2.6, z / 3.8, sg * 5.0), 6, 0.52, 0.0, 23)
                    + 0.16 * (z * 2.1 + 2.0 * noise(v(x / 4.0, z / 4.0, sg), 6)).sin())
                .max(0.05);
        v(x, sg * thick, z)
    };
    let mut f = Mesh::new();
    let long = 26.0;
    let foot = -0.8;
    for sg in [-1.0, 1.0] {
        let mut part = |x0: f64, x1: f64, z0: f64, z1: Option<f64>, nx: usize, nz: usize| {
            sheet(
                &mut f,
                nx,
                nz,
                &|a, b| {
                    let x = mix(x0, x1, if sg > 0.0 { 1.0 - a } else { a });
                    let t = z1.unwrap_or(top(x));
                    let z = mix(z0, t, b);
                    let mut p = face(x, z, sg);
                    if z1.is_none() && b >= 1.0 {
                        p.1 = 0.0
                    }
                    p
                },
                K::ICE,
            )
        };
        part(-long, -w * 0.5, foot, None, 620, 300);
        part(w * 0.5, long, foot, None, 620, 300);
        part(-w * 0.5, w * 0.5, h, None, 80, 150)
    }
    let y = u * 0.5;
    for sg in [-1.0, 1.0] {
        f.quad(
            v(sg * w * 0.5, -y * sg, foot),
            v(sg * w * 0.5, y * sg, foot),
            v(sg * w * 0.5, y * sg, h),
            v(sg * w * 0.5, -y * sg, h),
            K::ICE,
        )
    }
    f.quad(v(-w * 0.5, -y, h), v(w * 0.5, -y, h), v(w * 0.5, y, h), v(-w * 0.5, y, h), K::ICE);
    s.place(f, T::ONE);
    let hz = g(o, "haze", 0.006);
    s.murk = Some(Murk {
        scat: V::all(hz),
        take: V::default(),
        g: 0.6,
        day: V::default(),
        fade: V::default(),
        up: Z,
        top: 16.0,
        reach: 400.0,
        sea: false,
    });
    (s, cam(eye, look, g(o, "lens", 28.0)))
}
fn last_shore(o: &O) -> Made {
    let mut s = Scene::new();
    let up = g(o, "up", 6.5);
    s.suns.push(star(way(9.0, up), g(o, "half", 9.5), g(o, "temp", 2900.0), 0.34));
    sky(&mut s, g(o, "air", 1.6), [0.08; 8], 3.0);
    s.stars = 0.5;
    s.suns.push(star(way(212.0, 38.0), 0.02, 8500.0, g(o, "mate", 0.22)));
    let eye = v(0.10, -3.0, 1.0);
    let look = v(0.35, 0., g(o, "lz", 0.86));
    let hf = |x: f64, y: f64| {
        let shore = y - 5.0 - 2.2 * noise(v(x / 9.0, 0.2, 0.0), 3) - 0.5 * noise(v(x / 1.7, 0.7, 0.0), 4) - 0.18 * x;
        let d = (x * x + y * y).sqrt();
        -0.05 * shore.max(-7.0).min(40.0) * 1.0
            + 0.10 * fbm(v(x / 2.3, y / 2.3, 0.0), 6, 0.5, 0.0, 5) * step(-0.5, -5.0, shore)
            + 0.012 * fbm(v(x * 5.0, y * 5.0, 0.0), 4, 0.6, 0.0, 6)
            - d * d / (2.0 * RE)
            - step(30.0, 300.0, d) * 3.0
    };
    let kn = |x: f64, y: f64| {
        let f = fbm(v(x / 1.6, y / 0.8, 3.0), 5, 0.6, 0.0, 15);
        if f > 0.10 {
            K::LIME
        } else {
            K::SAND
        }
    };
    ground(&mut s, eye, look, 0.5, 900.0, 44.0, (1700, 1700), &hf, &kn);
    stuff(
        &mut s,
        K::SAND,
        m("dark shingle and salt", [0.10, 0.14, 0.15, 0.17, 0.2, 0.25, 0.2, 0.08], 0.03, false, 0.6, Pat::Road, 1.0),
    );
    stuff(&mut s, K::LIME, m("thin snow", SNOW, 0.02, false, 0.7, Pat::Road, 1.0));
    let e = 6e4;
    let mut w = Mesh::new();
    w.quad(v(-e, -e, 0.0), v(e, -e, 0.0), v(e, e, 0.0), v(-e, e, 0.0), K::WATER);
    s.place(w, T::ONE);
    stuff(
        &mut s,
        K::WATER,
        m("still heavy water", [0.02, 0.025, 0.02, 0.015, 0.004, 0.001, 0.001, 0.01], 0.022, false, 0.06, Pat::Water, 0.35),
    );
    strew(&mut s, 8, 900, v(0., 0., 0.), 0.8, 26.0, 0.45, K::SPUNROCK, &hf, &|x, y| {
        y < 4.5 + 0.18 * x && !(x > -0.6 && x < 1.0 && y < -0.6)
    });
    stuff(
        &mut s,
        K::SPUNROCK,
        m("beach stone", [0.05, 0.07, 0.08, 0.09, 0.12, 0.15, 0.15, 0.1], 0.04, false, 0.5, Pat::Rock, 0.4),
    );
    let at = v(0.42, -1.30, hf(0.42, -1.30));
    let mut st = Mesh::new();
    lump(
        &mut st,
        90,
        &|d| 1.0 / v(d.0 / 0.40, d.1 / 0.27, d.2 / 0.15).len() * (1.0 + 0.10 * fbm(d * 1.7, 5, 0.5, 0.0, 31)),
        K::SPUNROCK,
    );
    s.place(st, T::at(at + v(0., 0., 0.05)));
    stuff(&mut s, K::WHITE, m("petal", [0.35, 0.80, 0.82, 0.83, 0.8, 0.4, 0.2, 0.04], 0.03, false, 0.6, Pat::Leaf, 0.05));
    stuff(&mut s, K::YELLOW, m("pollen", [0.05, 0.1, 0.5, 0.65, 0.7, 0.5, 0.4, 0.05], 0.03, false, 0.8, Pat::Plain, 1.0));
    stuff(&mut s, K::LEAF, m("stalk", [0.03, 0.05, 0.10, 0.08, 0.4, 0.2, 0.1, 0.03], 0.03, false, 0.5, Pat::Plain, 1.0));
    let top = at.2 + 0.205;
    for (i, (x, y, a, tilt)) in [(0.33, -1.44, 0.2, 0.75), (0.55, -1.40, 1.5, 0.85)].into_iter().enumerate() {
        let mut f = Mesh::new();
        let n = v(-0.15 + 0.3 * i as f64, -(tilt as f64).sin(), (tilt as f64).cos()).norm();
        let c = v(x, y, top + 0.045);
        let t = T::new(M::look(n, v(1., 0.2, 0.)), c);
        bloom(&mut f, &t, 8, 0.098, 0.054, 0.32, K::WHITE, K::YELLOW, 7 + i as u64);
        let b = c - n * 0.02;
        let e = c + v(0.05 * (a as f64).cos() + 0.16, 0.10, -0.05);
        horn(&mut f, &bend(&[c, b + v(0.03, 0.03, -0.02), e], 14), &|_| 0.0045, 7, K::LEAF);
        s.place(f, T::ONE)
    }
    (s, soft(cam(eye, look, g(o, "lens", 32.0)), g(o, "open", 5.0), v(0.45, -1.4, 0.2)))
}
#[derive(Clone, Copy)]
pub struct Pot {
    pub belly: f64,
    pub tall: f64,
    pub spout: f64,
    pub hoop: f64,
}
impl Pot {
    pub const FIRST: Pot = Pot { belly: 1.0, tall: 1.0, spout: 1.0, hoop: 1.0 };
    pub fn mix(self, o: Pot, t: f64) -> Pot {
        Pot {
            belly: mix(self.belly, o.belly, t),
            tall: mix(self.tall, o.tall, t),
            spout: mix(self.spout, o.spout, t),
            hoop: mix(self.hoop, o.hoop, t),
        }
    }
}
