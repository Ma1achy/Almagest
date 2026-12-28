pub fn moon(o: &O, kind: BandKind) -> (Scene, Cam) {
    let b = Band::new(kind);
    let mut s = Scene::new();
    ready_paint(&mut s);
    let el = g(o, "sunup", 11.0).to_radians();
    let az = g(o, "sunaz", -104.0).to_radians();
    let sd = v(az.cos() * el.cos(), az.sin() * el.cos(), el.sin());
    s.suns.push(sun(sd, 5.057));
    let bk = book();
    let mut gd = Orb::new(V::default(), bk.faces["goodness"].clone(), &b, &bk.iodine);
    let far = 4.4878e8;
    let ga = g(o, "gaz", 9.0).to_radians();
    let ge = g(o, "gel", 13.0).to_radians();
    let dir = v(ga.cos() * ge.cos(), ga.sin() * ge.cos(), ge.sin());
    gd.c = dir * far;
    let pole = v(0.25, 0.35, 1.0).norm();
    gd.turn = M::look(pole, -dir);
    let gc = gd.c;
    let gf = gd.f.flat;
    s.far.push(Box::new(Pressed { inner: gd, c: gc, axis: pole, k: 1.0 - gf }));
    let h = |x: f64, y: f64| {
        let r = 3.12e6;
        let d2 = x * x + y * y;
        let mut z = -d2 / (2.0 * r);
        z += 0.10 * fbm(v(x / 3.0, y / 3.0, 0.), 4, 0.5, 0.0, 3) + 0.7 * noise(v(x / 40.0, y / 40.0, 0.), 4);
        let l = noise(v(x / 55.0, y / 55.0, 3.), 5).abs();
        z -= 1.1 * step(0.05, 0.0, l) * step(6.0, 20.0, d2.sqrt());
        let f = x * 0.94 + y * 0.34 + 260.0 * noise(v(x / 1400.0, y / 1400.0, 0.), 6);
        for (at, up) in [(1500.0, 150.0), (3600.0, 330.0), (7600.0, 620.0)] {
            let e = 60.0 * noise(v(y / 130.0, x / 130.0, 1.), 7) + 22.0 * noise(v(y / 33.0, x / 33.0, 1.), 8);
            z += up
                * step(at + e - 45.0, at + e + 60.0, f)
                * (0.7 + 0.5 * noise(v(y / 900.0, 0.2, 0.), 9))
                * step(-0.75, -0.2, noise(v(y / 1900.0, at, 0.), 12) + 0.1)
        }
        z
    };
    let paint = |x: f64, y: f64, _z: f64, nz: f64| {
        if nz < 0.86 {
            id(P::ICEB)
        } else if noise(v(x / 26.0, y / 26.0, 1.), 11) + 0.6 * noise(v(x / 7.0, y / 7.0, 1.), 11) > 0.28 {
            id(P::ICEB)
        } else {
            id(P::ICEW)
        }
    };
    let eye = v(0., 0., h(0., 0.) + g(o, "eh", 0.86));
    let look = v(10.0, g(o, "ly", 0.0), eye.2 + g(o, "lz", 0.95));
    s.place(rings(&h, &paint, eye, look, 0.2, 60000.0, 1150), T::ONE);
    let ids: Vec<usize> = (0..6u64)
        .map(|i| {
            let mut m = Mesh::new();
            let (nu, nv) = (28, 18);
            let p = |a: usize, c: usize| {
                let (t, f) = (PI * c as f64 / nv as f64, TAU * (a % nu) as f64 / nu as f64);
                let d = v(t.sin() * f.cos(), t.sin() * f.sin(), t.cos());
                d * (1.0 + 0.35 * noise(d * 1.6 + V::all(i as f64 * 7.0), 13) + 0.12 * noise(d * 5.0, 14))
            };
            with(&mut m, P::ICEB, |m| {
                for a in 0..nu {
                    for c in 0..nv {
                        m.quad(p(a, c), p(a, c + 1), p(a + 1, c + 1), p(a + 1, c), W)
                    }
                }
            });
            s.mesh(m)
        })
        .collect();
    let mut q = R::new(4, 4);
    for i in 0..420 {
        let d = 5.0 + 400.0 * q.u().powi(3);
        let a = q.r(-1.0, 1.0);
        let (x, y) = (d * a.cos(), d * a.sin());
        let k = (0.05 + 0.5 * q.u().powi(5)) * (1.0 + d / 60.0);
        if (y.abs() < 2.2 && x < 9.0) || (x - 13.0).hypot(y - 4.6) < 4.0 || (x < 18.0 && k > 0.25) {
            continue;
        }
        s.put(ids[i % 6], T::new(M::rot(q.ball(), q.r(0., 6.)).scale(k), v(x, y, h(x, y) + k * 0.25)), i as u64)
    }
    {
        let k = Rocket {
            goal: "slip".into(),
            stages: vec![Stage { r: 1.05, len: 3.6, engines: 1, ..Default::default() }],
            seed: 77,
            struts: 9,
            fins: 4,
            span: 0.0,
            crew: 1,
            ..Default::default()
        };
        let mut m = Mesh::new();
        let (c, _) = {
            let mut kk = k.clone();
            kk.fins = 4;
            rocket(&kk, 0, false, true)
        };
        m.add(&c, &T::ONE);
        for j in 0..4 {
            let a = TAU * j as f64 / 4.0 + 0.6;
            let d = v(a.cos(), a.sin(), 0.);
            let knee = d * 1.9 + v(0., 0., 0.7);
            let foot = d * 2.5 + v(0., 0., -0.35);
            with(&mut m, P::TIN, |m| {
                m.rod(d * 1.0 + v(0., 0., 2.0), knee, 0.05, 8, W);
                m.rod(d * 1.0 + v(0., 0., 0.8), knee, 0.04, 8, W);
                m.rod(knee, foot, 0.05, 8, W)
            });
            with(&mut m, P::BRASS, |m| {
                m.turned(&T::at(foot), &[(0.001, -0.05), (0.3, -0.05), (0.33, 0.03), (0.001, 0.05)], 20, 0.0, TAU, 0.5, W)
            })
        }
        let (x, y) = (g(o, "lxx", 13.0), g(o, "lyy", 4.6));
        s.place(m, T::new(M::rot(v(0., 0., 1.), 1.95).mul(&M::rot(v(0., 1., 0.), PI * 0.5 + 0.07)), v(x, y, h(x, y) + 1.05)));
        let lp = v(x - 1.7, y + 1.3, h(x, y) + 0.5);
        let mut m = Mesh::new();
        m.ball(&T::at(lp), 0.07, 16, K::LAMP);
        with(&mut m, P::BRASS, |m| m.torus(&T::at(lp - v(0., 0., 0.09)), 0.07, 0.02, 20, 8, W));
        s.place(m, T::ONE);
        s.lamp(lp, 0.07, 0.35, 2700.0)
    }
    let (x, y) = (g(o, "px", 3.9), g(o, "py", -0.62));
    let z = h(x, y) - 0.012;
    let face = PI + (y / x).atan() + 0.42;
    let t = T::new(M::rot(v(0., 0., 1.), face), v(x, y, z));
    s.place(person("hold", Dress::Suit, 1.6), t);
    let mut m = Mesh::new();
    let c = t.ap(v(0.34, 0., 0.47));
    let st = T::new(M::look(t.m.ap(v(1., 0., 0.12)), v(0., 0., 1.)), c);
    with(&mut m, P::WOOD, |m| {
        m.block(&st, v(0.42, 0.56, 0.022), 0.004, W);
        m.rod(st.ap(v(-0.42, 0., -0.02)), st.ap(v(0.2, 0., -0.02)), 0.014, 8, W)
    });
    with(&mut m, P::INK, |m| {
        let z0 = 0.0125;
        let mut stroke = |a: (f64, f64), b: (f64, f64), w: f64| {
            let d = ((b.0 - a.0).powi(2) + (b.1 - a.1).powi(2)).sqrt();
            let (nx, ny) = (-(b.1 - a.1) / d * w, (b.0 - a.0) / d * w);
            let f = |p: (f64, f64), s: f64| st.ap(v(p.0 + nx * s, p.1 + ny * s, z0));
            m.quad(f(a, -1.), f(b, -1.), f(b, 1.), f(a, 1.), W)
        };
        let mut ring = |x: f64, y: f64, r: f64, w: f64| {
            for i in 0..24 {
                let (a, b) = (TAU * i as f64 / 24.0, TAU * (i as f64 + 1.02) / 24.0);
                stroke((x + r * a.cos(), y + r * a.sin()), (x + r * b.cos(), y + r * b.sin()), w)
            }
        };
        ring(0.045, 0.165, 0.026, 0.007);
        ring(0.03, -0.155, 0.085, 0.009);
        stroke((0.02, 0.165), (-0.075, 0.165), 0.008);
        stroke((-0.075, 0.165), (-0.14, 0.20), 0.007);
        stroke((-0.075, 0.165), (-0.14, 0.13), 0.007);
        stroke((-0.01, 0.165), (0.045, 0.105), 0.007);
        stroke((-0.01, 0.165), (-0.06, 0.215), 0.007);
        stroke((0.0, 0.07), (0.0, -0.035), 0.008);
        stroke((0.0, -0.035), (0.035, 0.005), 0.008);
        stroke((0.0, -0.035), (-0.035, 0.005), 0.008);
        for q in [-0.02, 0.02] {
            stroke((-0.05, -0.155 + q), (0.10, -0.125 + q), 0.004)
        }
        for i in 0..4 {
            let k = -0.03 + 0.035 * i as f64;
            stroke((k, -0.155 + 0.02 + (k + 0.05) * 0.2), (k, -0.155 - 0.02 + (k + 0.05) * 0.2), 0.004)
        }
    });
    let (fx, fy) = (6.6, -2.7);
    m.add(
        &flag(1.7, 1.0, 4),
        &T::new(M::rot(v(0., 0., 1.), 1.25).mul(&M::rot(v(0., 1., 0.), 0.10)), v(fx, fy, h(fx, fy) - 0.05)),
    );
    let (bx, by) = (4.2, 0.35);
    let bz = h(bx, by);
    with(&mut m, P::BRICK, |m| m.block(&T::new(M::rot(v(0., 0., 1.), 0.4), v(bx, by, bz + 0.13)), v(0.42, 0.34, 0.27), 0.02, W));
    with(&mut m, P::COPPER, |m| {
        m.turned(
            &T::at(v(bx, by, bz + 0.27)),
            &[(0.001, 0.0), (0.07, 0.0), (0.085, 0.05), (0.06, 0.11), (0.02, 0.13), (0.001, 0.15)],
            28,
            0.0,
            TAU,
            1.0,
            W,
        );
        m.rod(v(bx - 0.07, by, bz + 0.32), v(bx - 0.13, by, bz + 0.38), 0.012, 8, W);
        m.torus(&T::new(M::rot(v(1., 0., 0.), PI * 0.5), v(bx, by, bz + 0.40)), 0.05, 0.006, 20, 6, W)
    });
    s.place(m, T::ONE);
    s.stars = g(o, "stars", 1.0);
    (s, Cam { eye, look, up: v(0., 0., 1.), lens: g(o, "lens", 30.0), open: g(o, "open", 0.0), sharp: 4.0 })
}
