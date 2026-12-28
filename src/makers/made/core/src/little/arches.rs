pub fn arches(o: &O, kind: BandKind) -> (Scene, Cam) {
    let b = Band::new(kind);
    let mut s = Scene::new();
    ready_paint(&mut s);
    let bk = book();
    let el = g(o, "sunup", 14.0).to_radians();
    let az = g(o, "sunaz", 105.0).to_radians();
    s.suns.push(sun(v(az.cos() * el.cos(), az.sin() * el.cos(), el.sin()), 1.0));
    let h = |x: f64, y: f64| {
        let d2 = x * x + y * y;
        let mut z = -d2 / (2.0 * 2.08e6) + 9.0 * fbm(v(x / 260.0, y / 260.0, 0.), 7, 0.5, 0.0, 3);
        let rim = 330.0 * noise(v(x / 2600.0, 0.3, 0.), 5) + 60.0 * noise(v(x / 300.0, 0.8, 0.), 6);
        let c = y + 720.0 + rim;
        if c < 0.0 {
            let k = -c;
            z -= 900.0 * step(0.0, 700.0, k)
                + 700.0 * step(500.0, 1900.0, k)
                + 60.0 * (k / 95.0 + noise(v(x / 170.0, y / 170.0, 0.), 7)).sin().abs().min(k / 60.0)
        }
        z += 700.0 * step(6000.0, 21000.0, d2.sqrt()) * (0.35 + fbm(v(x / 5200.0, y / 5200.0, 0.), 7, 0.52, 0.0, 9)).max(0.0);
        for i in 0..5 {
            let k = [900.0, 420.0, 190.0, 80.0, 30.0][i];
            let (d, _, cid) = cells(v(x / k, y / k, 0.5), 20 + i as u32);
            let r = 0.12 + 0.2 * ((cid & 255) as f64 / 255.0).powi(2);
            if cid & 3 != 0 {
                let e = d / r;
                if e < 1.6 && c > 100.0 {
                    z += k * r * 0.9 * if e < 1.0 { e * e * 0.35 - 0.24 } else { 0.11 * (1.0 - (e - 1.0) / 0.6).powi(2) }
                }
            }
        }
        z
    };
    let paint = |_: f64, _: f64, _: f64, _: f64| id(P::MOONLIGHT);
    let eye = v(g(o, "ex", -2500.0), g(o, "ey", -330.0), 0.0);
    let eye = v(eye.0, eye.1, h(eye.0, eye.1) + g(o, "eh", 3.2));
    s.place(rings(&h, &paint, eye, eye + v(1., 0., 0.), 0.4, 60000.0, 1150), T::ONE);
    for (x0, y0, span, rise, w, sd) in [
        (620.0, -90.0, 1150.0, 470.0, 95.0, 1u32),
        (1720.0, 260.0, 700.0, 300.0, 70.0, 2),
        (2500.0, 640.0, 520.0, 190.0, 62.0, 3),
    ] {
        let dir = v(0.10, 1.0, 0.).norm();
        let mut m = Mesh::new();
        let (nu, nv) = (1100, 330);
        let p = |i: usize, j: usize| {
            let k = i as f64 / nu as f64 * 2.0 - 1.0;
            let c = v(x0, y0, 0.) + dir * (k * span * 0.5);
            let z = rise * (1.0 - k * k) - 40.0 + h(c.0, c.1) * 0.0;
            let tan = (dir * (span * 0.5) + v(0., 0., -2.0 * k * rise)).norm();
            let sidev = v(dir.1, -dir.0, 0.);
            let nn = sidev.cross(tan);
            let a = TAU * j as f64 / nv as f64;
            let thick = w * (0.55 + 0.55 * k.abs().powf(2.2));
            let d = sidev * a.cos() * 1.25 + nn * a.sin();
            let q = c + v(0., 0., z);
            let lump = 1.0 + 0.30 * fbm((q + d * thick) / 130.0, 9, 0.52, 0.006, 30 + sd);
            q + d * (thick * lump)
        };
        with(&mut m, P::LAVA, |m| {
            for i in 0..nu {
                for j in 0..nv {
                    m.quad(p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1), W)
                }
            }
        });
        let mut q = R::new(sd as u64, 6);
        for sg in [-1.0, 1.0] {
            for _ in 0..60 {
                let c = v(x0, y0, 0.) + dir * (sg * span * 0.5 * q.r(0.86, 1.3)) + v(q.n() * w * 1.1, 0., 0.);
                let r = q.r(3.0, 26.0) * q.u().max(0.2);
                with(&mut m, P::LAVA, |m| m.ball(&T::new(M::rot(q.ball(), 2.0), v(c.0, c.1, h(c.0, c.1) + r * 0.2)), r, 7, W))
            }
        }
        s.place(m, T::ONE)
    }
    let mut e = Orb::new(V::default(), bk.faces["here"].clone(), &b, &bk.iodine);
    let ga = g(o, "gaz", 4.3).to_radians();
    let ge = g(o, "gel", 4.7).to_radians();
    let d = v(ga.cos() * ge.cos(), ga.sin() * ge.cos(), ge.sin());
    e.c = d * 2.7e8;
    let pole = v(0.1, 0.5, 1.0).norm();
    e.turn = M::look(pole, -d);
    let c = e.c;
    let k = 1.0 - e.f.flat;
    s.far.push(Box::new(Pressed { inner: e, c, axis: pole, k }));
    for (n, dx, dy, a) in [("up", 34.0, -4.6, 0.1), ("wave", 36.0, -6.6, 2.9), ("both", 41.0, -3.0, 0.2)] {
        let (px, py) = (eye.0 + dx, eye.1 + dy);
        s.place(person(n, Dress::Suit, 1.6), T::new(M::rot(v(0., 0., 1.), a), v(px, py, h(px, py) - 0.02)))
    }
    let mut m = Mesh::new();
    let (fx, fy) = (eye.0 + 36.0, eye.1 - 7.3);
    m.add(&flag(1.9, 1.0, 2), &T::new(M::rot(v(0., 0., 1.), -1.4).mul(&M::rot(v(0., 1., 0.), 0.07)), v(fx, fy, h(fx, fy) - 0.1)));
    s.place(m, T::ONE);
    (
        s,
        Cam {
            eye,
            look: eye + v(100.0, g(o, "ly", 3.0), g(o, "lz", 5.5)),
            up: v(0., 0., 1.),
            lens: g(o, "lens", 62.0),
            open: 0.0,
            sharp: 10.0,
        },
    )
}
