pub fn yard(o: &O) -> (Scene, Cam) {
    let r = Rec::load("long-way");
    let mut w = Ring::of(&r, 0.0);
    w.done = g(o, "done", 0.58);
    let mut s = Scene::new();
    let to = v(g(o, "sx", 0.8), g(o, "sy", 0.55), g(o, "sz", 0.5)).norm();
    s.suns.push(sun(to, 1.0));
    let h = Hand::of(&r);
    let turn = T::new(M::rot(v(0., 1., 0.), g(o, "t", 2.4)), V::default());
    shell(&mut s, &w, &turn, &h, r.seed);
    let mut m = Mesh::new();
    let mut q = R::new(58, 1);
    let rr = w.big + w.tube + 16.0;
    let nc = 10;
    for i in 0..nc {
        let (a, b) = (TAU * i as f64 / nc as f64, TAU * (i + 1) as f64 / nc as f64);
        for y in [-24.0, 24.0] {
            let (p, e) = (v(a.cos() * rr, y, a.sin() * rr), v(b.cos() * rr, y, b.sin() * rr));
            m.truss(p, e, 3.4, 20, 0.10, v(0., 1., 0.), K::ALU);
            let c = p * 0.55 + v(0., y * 0.45, 0.);
            if i % 2 == 0 {
                m.truss(p, c, 2.6, 18, 0.08, v(0., 1., 0.), K::ALU)
            }
        }
        m.truss(
            v(a.cos() * rr, -24.0, a.sin() * rr),
            v(a.cos() * rr, 24.0, a.sin() * rr),
            3.4,
            14,
            0.10,
            v(a.sin(), 0., -a.cos()),
            K::YELLOW,
        );
        let d = v(-a.cos(), if i % 2 == 0 { 0.4 } else { -0.4 }, -a.sin()).norm();
        for y in [-22.0, 22.0] {
            let p = v(a.cos() * (rr - 2.6), y, a.sin() * (rr - 2.6));
            m.block(&T::new(M::look(d, v(0., 1., 0.)), p), v(1.6, 1.6, 0.7), 0.1, K::DARK);
            m.slab(&T::new(M::look(d, v(0., 1., 0.)), p + d * 0.4), v(1.4, 1.4, 0.06), K::LAMP);
            s.spot(p + d * 0.7, d, 0.8, 0.7, 420.0, 4300.0)
        }
    }
    let at = |a: f64, b: f64, o2: f64| {
        let t = turn.then(&w.skin(a, b, w.tube + o2));
        t
    };
    for i in 0..7 {
        let a = TAU * (w.done * (0.55 + 0.075 * i as f64));
        let b = 0.5 * q.n();
        let foot = at(a, b, 15.0);
        let hand = at(a + 0.05, b + 0.2, 1.4);
        let elbow = at(a + 0.12, b - 0.1, 11.0);
        arm(&mut m, &[foot.p, elbow.p, hand.p], 0.42);
        m.block(&T::new(hand.m, hand.ap(v(0., 0., -0.6))), v(4.0, 2.7, 0.2), 0.04, if i % 2 == 0 { K::CLOTH } else { K::HULL })
    }
    for i in 0..22u64 {
        let a = TAU * (w.done * q.r(0.5, 1.0));
        let t = at(a, q.r(-1.3, 1.3), 0.4);
        suited(&mut m, &T::new(t.m.mul(&M::rot(v(0., 0., 1.), q.r(0., 6.))).mul(&M::rot(v(1., 0., 0.), 0.3 * q.n())), t.p), i)
    }
    for i in 0..9u64 {
        let a = 0.6 + 0.42 * i as f64;
        let d = q.r(30.0, 95.0);
        let p = v(a.cos() * (rr + d), q.r(-35.0, 50.0), a.sin() * (rr + d));
        let f = v(-a.cos(), 0.1 * q.n(), -a.sin()).norm();
        let t = T::new(M::look(f, v(0., 1., 0.)), p);
        tug(&mut m, &t, &h, i);
        match i % 3 {
            0 => {
                for k in 0..7 {
                    m.block(
                        &T::new(t.m, t.ap(v(0., 0.45 * k as f64 - 1.3, 5.6))),
                        v(5.4, 0.2, 4.2),
                        0.03,
                        if k % 3 == 2 { K::COPPER } else { K::HULL },
                    )
                }
            }
            1 => tank(&mut m, &T::new(t.m, t.ap(v(0., 0., 3.0))), 2.0, 9.0, K::FOIL),
            _ => {
                for k in 0..12 {
                    m.rod(
                        t.ap(v(0.5 * (k % 4) as f64 - 0.75, 0.5 * (k / 4) as f64 - 0.5, 2.6)),
                        t.ap(v(0.5 * (k % 4) as f64 - 0.75, 0.5 * (k / 4) as f64 - 0.5, 14.0)),
                        0.16,
                        8,
                        K::STEEL,
                    )
                }
            }
        }
    }
    module(
        &mut m,
        &T::new(M::look(v(1., 0., 0.), v(0., 1., 0.)), v(-24.0, -44.0, 0.)),
        &Mod { r: 4.2, len: 48.0, windows: 6, boxes: 12, ends: [true, true], sides: vec![(16.0, 1.2), (32.0, 1.2)] },
        &h,
        9,
    );
    m.turned(
        &T::new(M::look(v(1., 0., 0.), v(0., 1., 0.)), v(-24.0, -44.0, 0.)),
        &[(4.3, 12.0), (4.3, 20.0)],
        60,
        0.0,
        TAU,
        0.3,
        K::CITY,
    );
    for sg in [-1.0, 1.0] {
        wing(
            &mut m,
            &T::new(
                M(v(0., 1., 0.), v(sg * 0.0, 0., -sg).cross(v(0., 1., 0.)) * 0.0 + v(-sg, 0., 0.), v(0., 0., sg)),
                v(0., -52.0, sg * 5.0),
            ),
            420.0,
            9.0,
            &mut q,
        );
        m.truss(v(sg * 20.0, -24.0, 0.), v(sg * 20.0, -40.0, 0.), 2.4, 6, 0.08, v(1., 0., 0.), K::ALU);
        m.truss(v(sg * 20.0, -24.0, 0.), v(sg * rr, -24.0, 0.), 2.4, 40, 0.08, v(0., 1., 0.), K::ALU)
    }
    s.place(m, T::ONE);
    sky(o, &mut s);
    (
        s,
        cam(
            v(g(o, "ex", 130.0), g(o, "ey", 95.0), g(o, "ez", 190.0)),
            v(g(o, "lx", 0.0), g(o, "ly", -5.0), g(o, "lz", 0.0)),
            v(0.15, 1., 0.),
            g(o, "lens", 26.0),
        ),
    )
}
