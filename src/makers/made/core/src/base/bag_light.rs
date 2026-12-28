pub fn still(s: &mut Scene, r: &Rec, w: &Bag, to: V) {
    let b = budget(r);
    let mut m = Mesh::new();
    let y1 = w.half * 1.36 + 150.0;
    let ct = T::new(M(v(1., 0., 0.), v(0., 0., -1.), v(0., 1., 0.)), V::default());
    let dish_r = 700.0;
    let foc = 640.0;
    let nr = 9;
    let mut q = R::new(9, 9);
    let mut hull = std::mem::take(&mut m);
    for i in 1..nr {
        for j in 0..(10 * i) {
            let a = TAU * j as f64 / (10 * i) as f64;
            let rr = dish_r * (i as f64 + 0.3) / nr as f64;
            let y = rr * rr / (4.0 * foc);
            let c = v(rr * a.cos(), y1 + 60.0 + y, rr * a.sin());
            let n = (v(0., y1 + 60.0 + foc, 0.) - c).norm() + v(0., 1., 0.);
            let t = T::new(M::look(n.norm(), v(-a.sin(), 0., a.cos())), c);
            if q.u() < 0.03 {
                continue;
            }
            let wd = TAU * rr / (10 * i) as f64 * 0.94;
            m.slab(&t, v(wd, dish_r / nr as f64 * 0.94, 0.5), K::MIRROR);
            m.slab(&T::new(t.m, t.ap(v(0., 0., -1.0))), v(wd * 0.98, dish_r / nr as f64 * 0.92, 0.7), K::SHELL);
        }
    }
    for k in 0..10 {
        let a = TAU * k as f64 / 10.0;
        let d = v(a.cos(), 0., a.sin());
        let e = |u: f64| {
            let rr = dish_r * u;
            d * rr + v(0., y1 + 52.0 + rr * rr / (4.0 * foc), 0.)
        };
        for i in 0..10 {
            m.tube(e(i as f64 / 10.0), e((i + 1) as f64 / 10.0), 3.0 - 0.2 * i as f64, 7, K::SHELL)
        }
        m.tube(e(0.98), v(0., y1 + 60.0 + foc, 0.), 1.0, 6, K::SILK)
    }
    m.ball(&T::at(v(0., y1 + 60.0 + foc, 0.)), 34.0, 40, K::SHELL);
    let piv = v(0., y1 + 620.0, 0.);
    let yy = to.norm();
    let xx = yy.cross(v(0.3, 0.1, 1.0)).norm();
    s.place(std::mem::take(&mut m), T::new(M(xx, yy, xx.cross(yy)), piv - yy * (y1 + 60.0)));
    m = std::mem::take(&mut hull);
    m.ball(&T::at(piv), 30.0, 40, K::SHELL);
    m.tube(v(0., y1, 0.), piv, 13.0, 24, K::SHELL);
    for i in 0..9 {
        m.torus(&T::new(ct.m, v(0., y1 + 60.0 * i as f64, 0.)), 14.0, 1.6, 40, 8, K::COPPER)
    }
    m.turned(&ct, &[(20.0, y1 - 60.0), (20.0, y1 + 60.0)], 40, 0.0, TAU, 0.4, K::SHELL);
    let fa = b.radiate / 10.0;
    for k in 0..10 {
        let a = TAU * k as f64 / 10.0 + 0.3;
        let d = v(a.cos(), 0., a.sin());
        let y = -y1 - 60.0;
        let n = 26;
        let l = 420.0;
        let wd = fa / l * 1.4;
        for i in 0..n {
            let f = |i: usize, t: f64| {
                let u = i as f64 / n as f64;
                d * (60.0 + l * u)
                    + v(0., y - 160.0 + (t - 0.5) * wd * (PI * (0.08 + 0.92 * u)).sin().max(0.05), 0.)
                    + v(-d.2, 0., d.0) * (14.0 * (u * 9.0 + k as f64).sin() * u)
            };
            m.quad(f(i, 0.), f(i + 1, 0.), f(i + 1, 1.), f(i, 1.), K::RAD);
            m.tube(f(i, 0.5), f(i + 1, 0.5), 1.8 * (1.0 - 0.6 * i as f64 / n as f64), 6, K::SHELL);
            if i % 2 == 0 {
                for z in 0..12 {
                    let o = d.cross(v(0., 1., 0.)) * 0.35;
                    m.tube(
                        f(i, z as f64 / 12.0) + o,
                        f(i, (z + 1) as f64 / 12.0) + o,
                        0.42 - 0.02 * (z as f64 - 6.0).abs(),
                        5,
                        if i % 6 == 0 { K::COPPER } else { K::SHELL },
                    )
                }
            }
            for t in [0.0, 1.0] {
                m.tube(f(i, t), f(i + 1, t), 0.6, 5, K::SHELL)
            }
            for t in [0.2, 0.35, 0.65, 0.8] {
                m.tube(f(i, t) + d.cross(v(0., 1., 0.)) * 0.3, f(i + 1, t) + d.cross(v(0., 1., 0.)) * 0.3, 0.16, 4, K::FOIL)
            }
        }
    }
    m.turned(
        &ct,
        &[
            (30.0, -y1 + 60.0),
            (30.0, -y1 - 60.0),
            (52.0, -y1 - 90.0),
            (58.0, -y1 - 220.0),
            (46.0, -y1 - 330.0),
            (20.0, -y1 - 380.0),
            (0.0, -y1 - 390.0),
        ],
        64,
        0.0,
        TAU,
        0.8,
        K::SHELL,
    );
    for k in 0..24 {
        let a = TAU * k as f64 / 24.0;
        let d = v(a.cos(), 0., a.sin());
        for (i, (rr, y)) in [(56.0, 150.0), (58.0, 200.0), (55.0, 260.0)].into_iter().enumerate() {
            if (k + i) % 3 == 0 {
                continue;
            }
            let c = d * rr + v(0., -y1 - y, 0.);
            m.turned(
                &T::new(M::look(d, v(0., 1., 0.)), c),
                &[(6.0, -2.0), (6.2, 2.0), (5.0, 3.4), (4.2, 2.6)],
                24,
                0.0,
                TAU,
                0.6,
                K::SHELL,
            );
            m.turned(
                &T::new(M::look(d, v(0., 1., 0.)), c),
                &[(4.2, 2.5), (0.0, 2.5)],
                24,
                0.0,
                TAU,
                0.6,
                if (k * 3 + i) % 4 == 0 { K::DARK } else { K::AMBER },
            )
        }
    }
    for (ring, y) in [(0u64, 112.0), (1, 126.0), (2, 175.0), (3, 232.0), (4, 246.0), (5, 284.0)] {
        let rr = if y < 220.0 { 57.6 - (y - 90.0) * -0.0 } else { 57.0 - (y - 220.0) * 0.105 };
        for k in 0..64 {
            if hash2(ring, k / 3) % 4 == 0 {
                continue;
            }
            let a = TAU * (k as f64 + 0.5 * ring as f64) / 64.0;
            let d = v(a.cos(), 0., a.sin());
            m.block(
                &T::new(M::look(d, v(0., 1., 0.)), d * (rr + 0.25) + v(0., -y1 - y, 0.)),
                v(3.2, 1.7, 0.6),
                0.2,
                if hash2(k, ring) % 4 == 0 { K::DARK } else { K::AMBER },
            )
        }
        m.torus(&T::new(ct.m, v(0., -y1 - y - 3.5, 0.)), rr + 0.4, 0.5, 80, 6, K::COPPER)
    }
    for i in 0..22u64 {
        let mut z = R::new(61, i);
        let t = T::new(M::look(z.ball(), v(0., 1., 0.)), v(z.n() * 150.0, -y1 - 330.0 - 160.0 * z.u(), z.n() * 150.0));
        pod(&mut m, &t, 5.0 + 4.0 * z.u(), i)
    }
    for i in 0..5 {
        let a = TAU * i as f64 / 5.0 + 0.5;
        let d = v(a.cos(), 0., a.sin());
        let c = d * 128.0 + v(0., -y1 - 300.0, 0.);
        let t = T::new(M::look(d, v(0., 1., 0.)), c);
        pod(&mut m, &t, 26.0, i as u64);
        for k in 0..4 {
            let e = TAU * k as f64 / 4.0;
            m.cable(
                d * 48.0 + v(0., -y1 - 300.0, 0.) + (t.m.0 * e.cos() + t.m.1 * e.sin()) * 9.0,
                t.ap(v(6.0 * e.cos(), 6.0 * e.sin(), -34.0)),
                v(0., 1.0, 0.),
                0.35,
                K::SILK,
            )
        }
    }
    s.place(m, T::ONE)
}
