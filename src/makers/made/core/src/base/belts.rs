pub fn belts(o: &O) -> (Scene, Cam) {
    let mut s = Scene::new();
    let mut q = R::new(51, 1);
    let rp = 6.36e6;
    let b = Band::new(BandKind::Visible);
    let e = g(o, "phase", 128.0).to_radians();
    let sd = v(-e.sin(), e.cos(), 0.18).norm();
    s.suns.push(sun(sd, 1.0));
    let mut w = Globe::new(V::default(), rp, Kind::Living, g(o, "world", 4.0) as u32);
    w.turn = M::rot(v(0.4, 0.7, 0.5), g(o, "turn", 2.0));
    w.cloud = 0.45;
    w.towns = g(o, "towns", 0.35);
    let shade = |p: V| -> f64 {
        let m = p.dot(sd);
        if m >= 0.0 {
            1.0
        } else {
            let half = -m * 0.00465 + 60e3;
            step(rp - half, rp + half, (p - sd * m).len())
        }
    };
    let tilt = v(0.16, -0.10, 1.0).norm();
    for (h, inc, n, big, wide) in [
        (550e3, 0.9, 1500, 0.3, 0.004),
        (560e3, -0.7, 1100, 0.3, 0.004),
        (1150e3, 0.0, 5200, 1.2, 0.0022),
        (2300e3, 0.03, 3600, 2.0, 0.003),
        (8050e3, 0.0, 2600, 5.0, 0.002),
        (3.579e7, 0.0, 9000, 12.0, 0.0012),
    ] {
        let ax = M::rot(v(1., 0.3, 0.).norm(), inc).ap(tilt);
        let (x, y) = frame(ax);
        let rr = rp + h;
        for _ in 0..n * 6 {
            let a = q.r(0., TAU);
            let bunch = 0.5 + 0.5 * (a * 7.0 + 3.0 * (a * 2.0).sin()).sin();
            if q.u() > 0.35 + 0.65 * bunch {
                continue;
            }
            let p =
                (x * a.cos() + y * a.sin()) * (rr * (1.0 + wide * 1.2 * q.n())) + ax * (rr * wide * 5.0 * q.n() * (0.3 + bunch));
            let size = big * 1e6 * 7.0 * (-(q.u().max(1e-6)).ln()).powf(2.6) * 0.5;
            let mut i = v(1.0, 0.86, 0.66) * (size * 0.5 * 0.4 / PI * 1e-3);
            i += V::all(133.0 * size * 0.35 / PI * 0.4 * 1e-3 * 0.6 * shade(p)) * (0.3 + 1.4 * q.u());
            s.points.push((p, i))
        }
    }
    for _ in 0..240 {
        let a = q.r(0., TAU);
        let (x, y) = frame(tilt);
        let (r0, r1) = (rp + 5.6e5, rp + [1150e3, 2300e3, 8050e3][q.i(3)]);
        let da = q.r(0.4, 2.4);
        let u0 = q.u();
        for k in 0..7 {
            let u = (u0 + k as f64 * 0.013).min(1.0);
            let rr = mix(r0, r1, u * u * (3.0 - 2.0 * u));
            let an = a + da * u;
            let p = (x * an.cos() + y * an.sin()) * rr;
            s.points.push((p, v(0.75, 0.88, 1.0) * (9e4 * (0.7f64).powi(k))))
        }
    }
    let _ = b;
    if g(o, "dock", 1.0) > 0.0 {
        let h = Hand::of(&Rec::load("drum-city"));
        let d = g(o, "far", 2.6e7);
        let e = v(0.12, -1.0, 0.26).norm() * d;
        let f = (v(g(o, "lx", 0.0), 0., 0.) - e).norm();
        let x = f.cross(v(0., 0., 1.)).norm();
        let y = x.cross(f);
        let mut m = Mesh::new();
        m.truss(v(-190.0, 0., 0.), v(190.0, 0., 0.), 9.0, 44, 0.28, v(0., 0., 1.), K::ALU);
        for i in 0..7 {
            let xx = -150.0 + 50.0 * i as f64;
            for sg in [-1.0, 1.0] {
                if (i * 3 + (sg > 0.0) as usize) % 5 == 4 {
                    continue;
                }
                module(
                    &mut m,
                    &T::new(M::look(v(0., sg, 0.), v(1., 0., 0.)), v(xx, sg * 7.0, 0.0)),
                    &Mod { r: 7.0, len: 46.0, windows: 2, boxes: 8, ends: [false, true], sides: vec![(24.0, 0.0)] },
                    &h,
                    60 + i as u64,
                );
                m.turned(
                    &T::new(M::look(v(0., sg, 0.), v(1., 0., 0.)), v(xx, sg * 7.0, 0.0)),
                    &[(7.12, 12.0), (7.12, 21.0)],
                    64,
                    0.0,
                    TAU,
                    0.3,
                    K::CITY,
                );
                m.turned(
                    &T::new(M::look(v(0., sg, 0.), v(1., 0., 0.)), v(xx, sg * 7.0, 0.0)),
                    &[(7.12, 27.0), (7.12, 36.0)],
                    64,
                    0.0,
                    TAU,
                    0.3,
                    K::CITY,
                )
            }
            radiator(&mut m, &T::new(M::look(v(0., 0., 1.), v(1., 0., 0.)), v(xx + 25.0, 0., 5.0)), 700.0, 13.0, false);
        }
        for i in 0..5 {
            craft(
                &mut m,
                &T::new(M::look(v(0., -1., 0.), v(1., 0., 0.)), v(-150.0 + 100.0 * i as f64 % 300.0, 53.5 + 2.12 * 5.0, 0.)),
                5.0,
                &h,
                i % 2 == 0,
                i as u64,
            )
        }
        s.place(
            m,
            T::new(
                M(x, y, f * -1.0).mul(&M::rot(v(0.3, 1., 0.15), g(o, "da", 0.75))),
                e + f * g(o, "dz", 520.0) + x * g(o, "dx", -175.0) + y * g(o, "dy", -95.0),
            ),
        );
        ferry(&mut s, &T::new(M::look((x * 0.8 - y * 0.1 + f * 0.6).norm(), y), e + f * 70.0 + x * -13.0 + y * -16.0), &h)
    }
    s.far.push(Box::new(w));
    let mut m = Globe::new(v(-1.0, 0.55, 0.10).norm() * -2.4e8, 1.4e6, Kind::Bare, 8);
    m.turn = M::rot(v(0., 1., 0.), 0.6);
    s.far.push(Box::new(m));
    let d = g(o, "far", 2.6e7);
    (s, cam(v(0.12, -1.0, 0.26).norm() * d, v(g(o, "lx", 0.0), 0., 0.), v(0., 0., 1.), 30.0))
}
