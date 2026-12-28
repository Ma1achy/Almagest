pub fn window(o: &O) -> (Scene, Cam) {
    let mut s = Scene::new();
    paint::ready(&mut s);
    s.stars = 0.0;
    s.suns.push(sun(v(1.0, -0.42, 0.30), 0.8));
    s.far.push(Box::new(Plain { zen: v(2.0, 4.0, 9.0), low: v(10., 13., 17.), down: v(12., 12., 12.) }));
    let r = 1.25f32;
    let holes = [(0.0f32, 0.0f32, 0.205f32), (-0.62, 0.10, 0.165)];
    let ang = move |y: f32| y / r;
    let wall = move |p: V32| {
        let q = V32(p.0 + r, p.1, 0.0);
        let rad = q.len();
        let mut d = (rad - r + 0.03).abs() - 0.03;
        let u = p.1.atan2(p.0 + r) * r;
        for h in &holes {
            d = d.max(h.2 - ((u - h.0).powi(2) + (p.2 - h.1).powi(2)).sqrt());
        }
        d
    };
    let id = |p: V32| v(p.0 as f64, p.1 as f64, p.2 as f64);
    let mut m = Mesh::new();
    Skin::grow(&wall, V32(-1.25, -1.35, -0.9), V32(0.05, 1.35, 0.9), 0.007, P::ENAMEL).into(&mut m, &id, false);
    let on = |u: f64, z: f64, out: f64| {
        let a = u / r as f64;
        T::new(
            M::look(v(a.cos(), a.sin(), 0.), v(0., 0., 1.)),
            v((r as f64 + out) * a.cos() - r as f64, (r as f64 + out) * a.sin(), z),
        )
    };
    let _ = ang;
    let mut q = R::new(4, 4);
    for h in &holes {
        let (u, z, rr) = (h.0 as f64, h.1 as f64, h.2 as f64);
        let t = on(u, z, 0.004);
        with(&mut m, P::TIN, |m| {
            m.torus(&t, rr + 0.018, 0.021, 80, 14, W);
            m.torus(&t, rr + 0.052, 0.008, 80, 10, W);
            let n = 14;
            for i in 0..n {
                let a = TAU * i as f64 / n as f64 + 0.1;
                m.rod(
                    t.ap(v((rr + 0.037) * a.cos(), (rr + 0.037) * a.sin(), 0.0)),
                    t.ap(v((rr + 0.037) * a.cos(), (rr + 0.037) * a.sin(), 0.020)),
                    0.0085,
                    6,
                    W,
                )
            }
        });
        with(&mut m, P::JAR, |m| m.turned(&on(u, z, -0.008), &[(rr + 0.01, 0.0), (0.0, 0.0)], 64, 0., TAU, 0.3, W))
    }
    with(&mut m, P::TIN, |m| {
        for z in [-0.36, 0.40] {
            for i in 0..56 {
                let u = -1.1 + 0.04 * i as f64;
                let t = on(u, z, 0.0);
                m.ball(&t, 0.0062, 8, W)
            }
        }
    });
    with(&mut m, P::SOOT, |m| {
        for z in [-0.375, 0.385] {
            let n = 60;
            for i in 0..n {
                let (a, b) = (-1.15 + 2.3 * i as f64 / n as f64, -1.15 + 2.3 * (i + 1) as f64 / n as f64);
                m.beam(on(a, z, 0.0).p, on(b, z, 0.0).p, 0.004, 0.003, v(1., 0., 0.), W)
            }
        }
    });
    let strip = |m: &mut Mesh, p: P, u: f64, z: f64, w: f64, h: f64, a: f64| {
        with(m, p, |m| {
            let n = 8;
            for i in 0..n {
                let f = |i: usize, y: f64| {
                    let x = (i as f64 / n as f64 - 0.5) * w;
                    on(u + x * a.cos() - y * a.sin(), z + x * a.sin() + y * a.cos(), 0.0025).p
                };
                m.quad(f(i, -h * 0.5), f(i + 1, -h * 0.5), f(i + 1, h * 0.5), f(i, h * 0.5), W)
            }
        })
    };
    strip(&mut m, P::TAPE, 0.24, 0.23, 0.22, 0.05, -0.7);
    strip(&mut m, P::TAPE, 0.30, 0.20, 0.20, 0.05, 0.5);
    strip(&mut m, P::BRICKC, 0.55, -0.12, 0.42, 0.11, 0.0);
    strip(&mut m, P::CHALK, 0.55, -0.12, 0.34, 0.012, 0.0);
    strip(&mut m, P::OCHRE, -0.30, -0.62, 1.7, 0.16, 0.0);
    with(&mut m, P::BRASS, |m| {
        let p: Vec<V> = (0..=30)
            .map(|i| {
                let k = i as f64 / 30.0;
                on(0.42 + 0.05 * (k * 5.0).sin(), -0.8 + 1.6 * k, 0.025 + 0.05 * (PI * k).sin().powi(2)).p
            })
            .collect();
        m.sweep(&p, 0.012, 12, W)
    });
    for _ in 0..70 {
        let t = v(q.r(0.05, 1.3), q.r(-1.1, 1.1), q.r(-0.75, 0.75));
        let e = q.r(0.004, 0.013);
        with(&mut m, P::CHALK, |m| {
            m.block(&T::new(M::rot(v(q.u(), q.u(), q.u()), q.r(0., 6.)), t), v(e, e * 1.7, e * 0.4), 0.0, W)
        })
    }
    s.place(m, T::ONE);
    let mut m = Mesh::new();
    with(&mut m, P::PAD, |m| m.quad(v(-0.95, -0.95, -0.9), v(-0.95, 1.1, -0.9), v(-0.95, 1.1, 0.9), v(-0.95, -0.95, 0.9), W));
    with(&mut m, P::STRAP, |m| {
        for i in 0..9 {
            let y = -1.2 + 0.3 * i as f64;
            m.block(&T::at(v(-0.93, y, 0.)), v(0.03, 0.02, 1.8), 0.004, W)
        }
    });
    s.place(m, T::ONE);
    for (seed, face, y, z, yaw, d) in
        [(g(o, "a", 37.0) as u64, GRIN, 0.0, -0.215, -14.0, 0.232), (g(o, "b", 13.0) as u64, SCREAM, -0.600, -0.120, 4.0, 0.225)]
    {
        let who = person(seed);
        let l = Look {
            face,
            pose: if face.teeth > 0.9 {
                "head -4 0 0; upper.l 70 0; lower.l 90; upper.r 60 0; lower.r 90".into()
            } else {
                "head -8 0 0".into()
            },
            dress: Dress::Suit,
            fine: fine(o) * 0.8,
            ..Look::default()
        };
        let f = figure(&who, &l);
        let h = f.head.p;
        let t = on(y, z, -d);
        let m2 = turn(y / r as f64 * 57.3 + yaw);
        put(&mut s, f, T::new(m2, t.p - m2.ap(v(h.0, h.1, h.2))));
        let lp = on(y + 0.13, z + 0.42, -0.10);
        s.lamp(lp.p, 0.02, g(o, "lamp", 0.35), 3300.0);
        let lp = on(y - 0.13, z - 0.02, -0.07);
        s.lamp(lp.p, 0.02, g(o, "lamp", 0.35) * 0.6, 3300.0)
    }
    s.lamp(v(3.0, 1.0, -6.0), 0.8, g(o, "fire", 1500.0), 2300.0);
    let mut c = cam(o, v(1.75, -0.34, 0.04), v(-0.03, -0.29, 0.02), 47.0);
    c.up = v(0., 0.10, 1.0).norm();
    (s, c)
}
