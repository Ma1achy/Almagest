pub fn flag(o: &O) -> (Scene, Cam) {
    let mut s = Scene::new();
    paint::ready(&mut s);
    s.stars = g(o, "stars", 0.0);
    let az = g(o, "sunaz", -38.0).to_radians();
    let el = g(o, "sunup", 24.0).to_radians();
    s.suns.push(sun(v(az.cos() * el.cos(), az.sin() * el.cos(), el.sin()), 1.0));
    let hills = |x: f64, y: f64| {
        let d = (x * x + y * y).sqrt();
        0.035 * noise(v(x * 1.7, y * 1.7, 0.), 3)
            + 0.012 * noise(v(x * 7.0, y * 7.0, 1.), 4)
            + step(7.0, 90.0, d)
                * (6.0 * noise(v(x / 34.0, y / 34.0, 2.), 5) + 2.6 * noise(v(x / 13.0, y / 13.0, 3.), 6) + 5.0)
                * step(4.0, -40.0, x)
            - 0.10 * (-((x + 1.6).powi(2) + (y - 1.4).powi(2)) / 0.35).exp()
            - 0.07 * (-((x - 1.0).powi(2) + (y + 1.3).powi(2)) / 0.10).exp()
    };
    ground(&mut s, 160.0, 560, P::MOON, &hills);
    let mut q = R::new(8, 8);
    let mut m = Mesh::new();
    with(&mut m, P::MOON, |m| {
        for _ in 0..240 {
            let d = 0.6 + 14.0 * q.u().powi(2);
            let a = q.r(0., TAU);
            let (x, y) = (d * a.cos(), d * a.sin());
            let e = q.r(0.008, 0.05) * (0.6 + d * 0.12);
            m.block(
                &T::new(M::rot(v(q.u(), q.u(), q.u()), q.r(0., 6.)), v(x, y, hills(x, y) + e * 0.15)),
                v(e, e * 0.8, e * 0.7),
                e * 0.22,
                W,
            )
        }
    });
    for i in 0..15 {
        let k = i as f64;
        let (x, y) = (-0.35 - 0.17 * k, 0.55 + 0.05 * k + if i % 2 == 0 { 0.07 } else { -0.07 });
        with(&mut m, P::MOON, |m| {
            m.turned(
                &T::new(M::ONE.scale(1.0), v(x, y, hills(x, y) - 0.004)),
                &[(0.045, 0.0), (0.050, 0.012), (0.062, 0.010), (0.075, -0.004)],
                18,
                0.,
                TAU,
                0.8,
                W,
            )
        })
    }
    s.place(m, T::ONE);
    let who = person(g(o, "a", 16.0) as u64);
    let foot = v(0.22, 0.22, 0.0);
    let lean = v(-0.04, 0.17, 1.0).norm();
    let base = "thigh.l 22 8; shin.l -20; thigh.r -14 6; shin.r -10; chest 6 0 0; head -14 0 10; hand.l 0; upper.l 0";
    let p = reach(&who, base, true, foot + lean * 0.44);
    let p = format!("{p}; upper.r 24 122; lower.r 20");
    let t = T::new(turn(-6.0), v(0., 0.05, hills(0., 0.05)));
    put(
        &mut s,
        figure(
            &who,
            &Look { face: GRIN, pose: p, dress: Dress::Suit, hat: Hat::Bowl, pack: true, fine: fine(o), ..Look::default() },
        ),
        t,
    );
    let f = stuff::flag(1.72, 1.0, 5);
    s.place(f, t.then(&T::new(M::look(lean, v(-0.25, 1.0, 0.)), foot - lean * 0.12)));
    let who = person(g(o, "b", 24.0) as u64);
    let (x, y) = (0.15, -1.0);
    put(
        &mut s,
        figure(
            &who,
            &Look {
                face: Face { gaze: [(24.0, 10.0), (24.0, 10.0)], ..PROUD },
                pose: pose("proud").into(),
                dress: Dress::Suit,
                hat: Hat::Bowl,
                pack: true,
                fine: fine(o),
                ..Look::default()
            },
        ),
        T::new(turn(-12.0), v(x, y, hills(x, y))),
    );
    s.far.push(Box::new(Plain { zen: V::all(0.0), low: V::all(0.0), down: V::all(0.0) }));
    let _ = globe::Kind::Bare;
    let c = cam(o, v(3.9, 0.10, 0.60), v(0., 0.02, 0.80), 42.0);
    (s, c)
}
