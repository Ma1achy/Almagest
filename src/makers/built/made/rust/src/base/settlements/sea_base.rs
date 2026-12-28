pub fn sea(o: &O) -> (Scene, Cam) {
    let r = Rec::load("sea-base");
    let b = budget(&r);
    let h = Hand { hull: K::FOULED, skin: K::FOULED, ..Hand::of(&r) };
    let mut s = Scene::new();
    let mut q = R::new(r.seed, 1);
    let top = (r.pressure - 1.013e5) / (1025.0 * 9.81);
    s.stars = 0.0;
    let day = g(o, "day", 1.2);
    let bn = Band::new(BandKind::Visible);
    let c = bn.body(4300.0);
    let k = g(o, "clear", 1.0);
    s.murk = Some(Murk {
        scat: v(0.022, 0.030, 0.038) * k,
        take: v(0.27, 0.062, 0.042) * k,
        g: 0.82,
        day: v(0.75, 1.0, 1.05) * c * (day / c.lum()),
        fade: v(0.30, 0.075, 0.055) * k,
        up: v(0., 0., 1.),
        top,
        reach: 160.0,
        sea: true,
    });
    let hf = |x: f64, y: f64| {
        let d = (x * x + y * y).sqrt();
        2.2 * fbm(v(x / 30.0, y / 30.0, 0.0), 5, 0.5, 0.0, 3) * step(8.0, 40.0, d)
            + 0.10 * fbm(v(x / 1.7, y / 1.7, 0.0), 4, 0.6, 0.0, 9)
            + 0.035 * ((x * 0.8 + y * 2.6 + 1.6 * noise(v(x / 3.0, y / 3.0, 1.0), 5)) * 2.0).sin()
            - 9.0 * step(35.0, 110.0, x + 0.4 * y)
            + 0.03 * d.min(60.0) * step(10.0, 60.0, -x)
    };
    let (ex, ey) = (g(o, "ex", -17.0), g(o, "ey", -25.0));
    s.place(net(ex, ey, 0.8, 240.0, 520, 0.0, TAU, 700, &hf, &|_, _| K::SAND), T::ONE);
    let rr = r.piece * 0.5;
    let zc = 6.6;
    let mut m = Mesh::new();
    let hulls = [(v(-8.5, 0., zc), v(1., 0., 0.), 17.0), (v(3.0, 5.0, zc), v(0., 1., 0.), 12.0)];
    for (n, (p, d, l)) in hulls.into_iter().enumerate() {
        let t = T::new(M::look(d, v(0., 0., 1.)), p);
        m.turned(
            &t,
            &[
                (0.0, -0.9),
                (rr * 0.5, -0.75),
                (rr * 0.86, -0.2),
                (rr, 0.7),
                (rr, l - 0.7),
                (rr * 0.86, l + 0.2),
                (rr * 0.5, l + 0.75),
                (0.0, l + 0.9),
            ],
            72,
            0.0,
            TAU,
            0.7,
            K::FOULED,
        );
        let nr = (l / 2.1) as usize;
        for i in 0..=nr {
            let z = 0.7 + (l - 1.4) * i as f64 / nr as f64;
            m.turned(
                &t,
                &[(rr, z - 0.09), (rr + 0.17, z - 0.07), (rr + 0.17, z + 0.07), (rr, z + 0.09)],
                72,
                0.0,
                TAU,
                0.3,
                K::FOULED,
            )
        }
        for i in 0..4 {
            let z = 2.2 + (l - 4.4) * i as f64 / 3.0;
            for a in [PI * 0.5 + 0.12, -PI * 0.5 - 0.12] {
                let c = v(f64::cos(a), f64::sin(a), 0.);
                let w = T::new(M::look(c, v(0., 0., 1.)), c * (rr + 0.05) + v(0., 0., z));
                let w = t.then(&w);
                window(&mut m, &w, 0.48, 2.5);
                s.spot(w.ap(v(0., 0., -0.05)), w.m.2, 1.15, 0.45, 14.0, 3000.0)
            }
        }
        for z in [2.0, l - 2.0] {
            for sx in [-1.0, 1.0] {
                let ft = t.ap(v(0., 0., z)) + t.m.1 * (sx * rr * 0.95);
                let g0 = v(ft.0, ft.1, hf(ft.0, ft.1));
                let fo = g0 + t.m.1 * (sx * 1.0);
                let top = t.ap(v(-rr * 0.55, sx * rr * 0.80, z));
                m.rod(top, fo, 0.23, 14, K::FOULED);
                m.rod(t.ap(v(-rr * 0.9, sx * rr * 0.35, z)), top.mix(fo, 0.65), 0.10, 8, K::FOULED);
                m.turned(
                    &T::at(v(fo.0, fo.1, fo.2 - 0.1)),
                    &[(1.0, 0.0), (0.95, 0.22), (0.3, 0.42)],
                    22,
                    0.0,
                    TAU,
                    0.4,
                    K::FOULED,
                )
            }
        }
        for a in [0.45, -0.45] {
            let c = v(f64::cos(a), f64::sin(a), 0.);
            let mut z = 0.6;
            while z < l - 1.0 {
                let p = t.ap(c * rr + v(0., 0., z));
                m.rod(p, p + t.m.ap(c) * 0.9, 0.022, 6, K::YELLOW);
                z += 1.5
            }
            for e in [0.45, 0.9] {
                m.rod(t.ap(c * (rr + e) + v(0., 0., 0.6)), t.ap(c * (rr + e) + v(0., 0., l - 1.2)), 0.02, 6, K::YELLOW)
            }
        }
        for i in 0..5 {
            let mut p = vec![];
            let a = 1.0 + 0.09 * i as f64 + 1.1 * n as f64;
            for j in 0..=20 {
                p.push(t.ap(v((rr + 0.12) * a.cos(), (rr + 0.12) * a.sin(), 0.8 + (l - 1.6) * j as f64 / 20.0)
                    + v(q.n() * 0.02, q.n() * 0.02, 0.)))
            }
            m.sweep(&p, 0.03 + 0.012 * (i % 3) as f64, 7, K::FOULED)
        }
    }
    let tw = T::at(v(3.0, 0., 0.));
    m.turned(&tw, &[(1.9, 2.9), (1.9, 11.2), (2.3, 11.6), (2.3, 11.9)], 48, 0.0, TAU, 0.4, K::FOULED);
    m.turned(&tw, &[(2.25, 11.9), (2.05, 13.3)], 14, 0.0, TAU, 0.1, K::GLASS);
    m.turned(&tw, &[(1.9, 11.92), (0.0, 11.95)], 24, 0.0, TAU, 0.1, K::DARK);
    m.turned(&tw, &[(1.2, 13.25), (0.0, 13.25)], 24, 0.0, TAU, 0.1, K::ROOM);
    for i in 0..14 {
        let a = TAU * i as f64 / 14.0;
        m.rod(v(3.0 + 2.27 * a.cos(), 2.27 * a.sin(), 11.9), v(3.0 + 2.07 * a.cos(), 2.07 * a.sin(), 13.3), 0.05, 7, K::STEEL)
    }
    m.turned(&tw, &[(2.35, 13.3), (2.45, 13.45), (2.0, 13.95), (0.8, 14.3), (0.0, 14.35)], 48, 0.0, TAU, 0.5, K::FOULED);
    m.rod(v(3.0, 0.0, 12.0), v(3.0, 0.0, 13.0), 0.25, 12, K::DARK);
    s.lamp(v(3.0, 0.9, 12.9), 0.15, 2.4, 3600.0);
    m.rod(v(3.0, 0., 14.3), v(3.0, 0., 16.6), 0.05, 8, K::STEEL);
    m.ball(&T::at(v(3.0, 0., 16.7)), 0.13, 14, K::RED);
    s.lamp(v(3.0, 0., 16.7), 0.13, 0.35, 1000.0);
    let py = T::at(v(3.0, 0., 0.));
    m.turned(&py, &[(2.5, 1.95), (2.5, 3.2), (1.9, 3.4)], 40, 0.0, TAU, 0.4, K::FOULED);
    m.turned(&py, &[(2.45, 2.1), (1.2, 2.12)], 40, 0.0, TAU, 0.4, K::STEEL);
    m.turned(&py, &[(1.2, 2.3), (0.0, 2.3)], 24, 0.0, TAU, 0.4, K::ROOM);
    s.spot(v(3.0, 0., 2.25), v(0., 0., -1.), 1.0, 0.9, 7.0, 4200.0);
    for x in [-0.28, 0.28] {
        m.rod(v(3.0 + x, -1.1, 0.0), v(3.0 + x, -1.1, 3.0), 0.03, 7, K::YELLOW)
    }
    for i in 0..9 {
        m.rod(v(2.72, -1.1, 0.25 + 0.28 * i as f64), v(3.28, -1.1, 0.25 + 0.28 * i as f64), 0.02, 6, K::STEEL)
    }
    for i in 0..4 {
        let a = PI * 0.5 * i as f64 + 0.8;
        m.rod(v(3.0 + 2.2 * a.cos(), 2.2 * a.sin(), 2.2), v(3.0 + 3.4 * a.cos(), 3.4 * a.sin(), 0.0), 0.14, 10, K::FOULED)
    }
    for i in 0..9 {
        let p = v(-13.0 + (i % 3) as f64 * 0.75, -6.0 + (i / 3) as f64 * 0.75, 0.25 + hf(-13.0, -6.0));
        tank(&mut m, &T::at(p), 0.32, 2.7, if i % 4 == 1 { K::YELLOW } else { K::FOULED })
    }
    m.truss(v(-13.6, -5.2, 1.0), v(-10.9, -5.2, 1.0), 2.4, 2, 0.045, v(0., 0., 1.), K::FOULED);
    let np = 26;
    let each = b.radiate * 2.0 / np as f64 / (TAU * 0.07);
    for i in 0..np {
        let y = 14.0 + 0.32 * i as f64;
        let z = 0.6 + 0.3 * (i % 2) as f64;
        m.rod(v(-9.0, y, z), v(-9.0 + each.min(18.0), y, z), 0.07, 8, K::FOULED)
    }
    for (p, d, f) in [
        (v(-15.0, -11.0, 0.9), v(0.5, 0.85, 0.42), 90.0),
        (v(11.0, -3.0, 0.9), v(-0.55, 0.65, 0.6), 70.0),
        (v(-9.2, 0., zc + 2.0), v(-1.0, -0.3, -0.75), 22.0),
        (v(0.5, -2.3, 10.8), v(-0.45, -1.0, -0.9), 26.0),
        (v(4.6, -1.6, 10.8), v(0.9, -0.8, -0.9), 20.0),
        (v(3.0, 17.9, zc + 1.8), v(0.1, 1.0, -0.6), 20.0),
    ] {
        let d = v(d.0, d.1, d.2).norm();
        m.rod(p - d * 0.28, p, 0.16, 16, K::STEEL);
        m.turned(&T::new(M::look(d, v(1., 0., 0.)), p), &[(0.15, 0.005), (0.0, 0.01)], 18, 0.0, TAU, 0.3, K::LAMP);
        s.spot(p + d * 0.03, d, 0.55, 0.13, f, 4600.0)
    }
    m.cable(v(3.0, 0.3, 14.3), v(8.0, 9.0, top + 1.0), v(-1.5, 0., 0.), 0.05, K::FOULED);
    m.cable(v(-8.5, -2.0, 3.0), v(-13.0, -5.0, 2.0), v(0., 0., -0.8), 0.045, K::DARK);
    s.place(m, T::ONE);
    let mut m = Mesh::new();
    let bk = T::new(M::look(v(0., 1., 0.), v(1., 0., 0.)), V::default());
    let arc = |a: f64, b: f64, r: f64| -> Vec<(f64, f64)> {
        (0..=16)
            .map(|i| {
                let x = mix(a, b, i as f64 / 16.0);
                (r * x.sin(), -r * x.cos())
            })
            .collect()
    };
    m.turned(&bk, &arc(0.0, 1.75, 1.05), 48, 0.0, TAU, 1.0, K::GLASS);
    m.turned(&bk, &arc(1.75, PI, 1.06), 48, 0.0, TAU, 1.0, K::YELLOW);
    m.turned(&bk, &arc(1.8, PI, 0.98), 40, 0.0, TAU, 1.0, K::LIME);
    {
        let mut c = Mesh::new();
        suited(&mut c, &T::ONE, 5);
        m.add(&c, &T::new(M::ONE.scale(0.62), v(0.0, 0.15, -0.95)))
    }
    m.torus(&T::new(M::look(v(0., 1., 0.), v(1., 0., 0.)), v(0., 0.25, 0.)), 1.08, 0.09, 40, 10, K::YELLOW);
    for x in [-1.15, 1.15] {
        m.turned(
            &T::new(M::look(v(0., 1., 0.), v(1., 0., 0.)), v(x, -1.3, -0.75)),
            &[(0.0, 0.0), (0.26, 0.15), (0.3, 0.6), (0.3, 2.3), (0.18, 2.8), (0.0, 2.9)],
            24,
            0.0,
            TAU,
            0.6,
            K::YELLOW,
        )
    }
    m.block(&T::at(v(0., 1.1, 0.35)), v(1.5, 1.6, 1.1), 0.2, K::YELLOW);
    for x in [-0.8, 0.8] {
        m.turned(
            &T::new(M::look(v(0., 1., 0.), v(1., 0., 0.)), v(x, 1.9, 0.3)),
            &[(0.32, 0.0), (0.34, 0.35), (0.28, 0.5)],
            24,
            0.0,
            TAU,
            0.6,
            K::DARK,
        )
    }
    for x in [-0.6, 0.6] {
        m.rod(v(x, -0.75, 1.05), v(x, -0.95, 1.03), 0.10, 12, K::LAMP)
    }
    let bt = T::new(
        M::rot(v(0., 0., 1.), g(o, "boata", -2.05)).mul(&M::rot(v(1., 0., 0.), 0.06)),
        v(g(o, "bx", 3.5), g(o, "by", -12.5), g(o, "bz", 4.6)),
    );
    for x in [-0.6, 0.6] {
        s.spot(bt.ap(v(x, -1.0, 1.03)), bt.m.ap(v(0., -1., -0.22)), 0.30, 0.09, 16.0, 5200.0)
    }
    s.lamp(bt.ap(v(0., -0.1, 0.80)), 0.06, 1.6, 3300.0);
    s.place(m, bt);
    let mut tuft = Mesh::new();
    for _ in 0..90 {
        let a = q.r(0., TAU);
        let l = q.r(0.25, 1.6);
        let lean = q.r(0.1, 0.95);
        let mut p = vec![];
        for i in 0..=5 {
            let t = i as f64 / 5.0;
            p.push(v(a.cos() * (0.08 + lean * t * t) * l + 0.12 * t * t, a.sin() * (0.08 + lean * t * t) * l, l * t))
        }
        for i in 0..5 {
            let w = 0.026 * (1.0 - i as f64 / 5.6);
            let e = v(-a.sin(), a.cos(), 0.) * w;
            m_leaf(&mut tuft, p[i] - e, p[i] + e, p[i + 1] + e * 0.8, p[i + 1] - e * 0.8)
        }
    }
    let tuft = s.mesh(tuft);
    let pill: Vec<usize> = (0..3)
        .map(|n| {
            let mut m = Mesh::new();
            let mut q = R::new(77, n);
            let hh = 5.0 + 3.0 * n as f64;
            let p: Vec<(f64, f64)> = (0..=40)
                .map(|i| {
                    let t = i as f64 / 40.0;
                    (
                        (0.9 * (1.0 - t).powf(0.5) + 0.35)
                            * (1.0 + 0.10 * (t * 40.0).sin() + 0.10 * q.n())
                            * if i == 40 { 0.5 } else { 1.0 },
                        hh * t,
                    )
                })
                .collect();
            m.turned(&T::ONE, &p, 40, 0.0, TAU, 1.0, K::FOULED);
            m.turned(
                &T::ONE,
                &[(0.35, hh - 0.6), (0.7, hh + 0.2), (1.3, hh + 0.55), (1.15, hh + 0.5), (0.5, hh - 0.1), (0.0, hh - 0.5)],
                40,
                0.0,
                TAU,
                1.0,
                K::SHELL,
            );
            s.mesh(m)
        })
        .collect();
    for i in 0..2600u64 {
        let a = q.r(0., TAU);
        let d = q.r(6.0f64.powf(0.7), 90f64.powf(0.7)).powf(1.0 / 0.7);
        let (x, y) = (d * a.cos(), d * a.sin());
        let k = fbm(v(x / 14.0, y / 14.0, 3.0), 3, 0.5, 0.0, 8);
        if k < 0.05 || (x.abs() < 13.0 && y > -4.0 && y < 22.0) {
            continue;
        }
        let z = hf(x, y);
        if q.u() < 0.03 && d > 17.0 {
            s.put(
                pill[q.i(3)],
                T::new(
                    M::rot(v(q.n(), q.n(), 0.1), 0.10).mul(&M::rot(v(0., 0., 1.), q.r(0., 6.))).scale(q.r(0.6, 1.3)),
                    v(x, y, z - 0.2),
                ),
                i,
            )
        } else {
            s.put(tuft, T::new(M::rot(v(0., 0., 1.), q.r(-0.4, 0.4)).scale(q.r(0.5, 1.5)), v(x, y, z - 0.02)), i)
        }
    }
    let st: Vec<usize> = (0..4).map(|i| s.mesh(stone(i + 20, K::FOULED))).collect();
    for i in 0..500u64 {
        let a = q.r(0., TAU);
        let d = q.r(9.0, 90.0);
        let (x, y) = (d * a.cos(), d * a.sin());
        if x.abs() < 12.0 && y > -4.0 && y < 22.0 {
            continue;
        }
        let z = q.r(0.2, 1.0).powi(3) * 2.8 + 0.12;
        s.put(st[q.i(4)], T::new(M::rot(q.ball(), q.r(0., 6.)).scale(z), v(x, y, hf(x, y) + z * 0.1)), i)
    }
    let mut f = Mesh::new();
    f.turned(
        &T::new(M(v(0., 0., 1.), v(0.42, 0., 0.), v(0., 1., 0.)), V::default()),
        &[(0.0, -0.13), (0.035, -0.09), (0.05, -0.02), (0.035, 0.06), (0.008, 0.12), (0.005, 0.13)],
        14,
        0.0,
        TAU,
        1.2,
        K::STEEL,
    );
    f.plate(
        &T::new(M(v(0., 0., 1.), v(0., 1., 0.), v(-1., 0., 0.)), V::default()),
        &[(0.0, 0.11), (0.05, 0.18), (0.0, 0.155), (-0.05, 0.18)],
        0.003,
        K::STEEL,
    );
    let f = s.mesh(f);
    let fc = v(g(o, "fx", -9.0), g(o, "fy", -6.0), 11.5);
    for i in 0..210u64 {
        let a = q.r(0., TAU);
        let e = q.n();
        let rad = 5.0 + 1.3 * q.n();
        let p = fc + v(rad * a.cos() * 1.5, rad * a.sin(), 1.5 * e + 1.5 * a.sin());
        let d = v(-a.sin() * 1.5, a.cos(), 0.12 * q.n()).norm();
        s.put(
            f,
            T::new(
                M::look(v(0., 0., 1.), v(1., 0., 0.)).mul(&M::rot(v(0., 0., 1.), d.1.atan2(d.0) - PI * 0.5)).scale(q.r(1.0, 1.9)),
                p,
            ),
            i,
        )
    }
    for (i, (x, y, a)) in [(-1.5, -4.2, 0.3), (0.4, -4.9, 2.4)].into_iter().enumerate() {
        let mut m = Mesh::new();
        suited(&mut m, &T::ONE, i as u64 + 30);
        s.place(m, T::new(M::rot(v(0., 0., 1.), a), v(x, y, hf(x, y))))
    }
    (s, cam(v(ex, ey, hf(ex, ey) + g(o, "eh", 2.6)), v(g(o, "lx", -1.5), 0.0, g(o, "lz", 6.4)), v(0., 0., 1.), 24.0))
}
