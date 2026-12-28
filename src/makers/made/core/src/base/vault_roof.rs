pub fn above(s: &mut Scene, r: &Rec, w: &Vault, to: V, eye: V) {
    let mut q = R::new(r.seed, 12);
    let h = Hand::of(r);
    let c = v(w.px, 0., 0.);
    let hf = |x: f64, y: f64| ground(w, x, y);
    let mut gm = net(eye.0, eye.1, 1.2, 9000.0, 700, 0.0, TAU, 900, &hf, &|_, _| K::REGO);
    let pit2 = (w.pit * 1.02).powi(2);
    gm.t.retain(|t| {
        let x = (t.p[0][0] + t.p[1][0] + t.p[2][0]) as f64 / 3.0 - w.px;
        let y = (t.p[0][1] + t.p[1][1] + t.p[2][1]) as f64 / 3.0;
        x * x + y * y > pit2
    });
    s.place(gm, T::ONE);
    let st: Vec<usize> = (0..8).map(|i| s.mesh(stone(700 + i, K::REGO))).collect();
    for i in 0..9000 {
        let d = if i < 3000 { 3.0 + 90.0 * q.u() } else { 1500.0 * q.u() };
        let a = q.r(0., TAU);
        let (x, y) = (eye.0 + d * a.cos(), eye.1 + d * a.sin());
        if ((x - w.px).powi(2) + y * y).sqrt() < w.pit * 1.05 || ((x - w.px + 300.0).powi(2) + (y - 95.0).powi(2)).sqrt() < 60.0 {
            continue;
        }
        let z = 0.10 * (1.0 - q.u()).powf(-0.55);
        s.put(st[q.i(8)], T::new(M::rot(q.ball(), q.r(0., 6.)).scale(z.min(4.0)), v(x, y, hf(x, y) + 0.1 * z.min(4.0))), q.0)
    }
    let hang = v(w.px, 0., w.top() + 66.0);
    let pane = {
        let mut m = Mesh::new();
        m.slab(&T::ONE, v(8.6, 6.2, 0.10), K::MIRROR);
        m.slab(&T::at(v(0., 0., -0.25)), v(8.4, 6.0, 0.2), K::ALU);
        m.rod(v(0., 0., -0.3), v(0., 0., -1.2), 0.3, 10, K::WHITE);
        s.mesh(m)
    };
    let mut m = Mesh::new();
    for k in 0..4 {
        let rr = w.pit + 34.0 + 17.0 * k as f64;
        let n = (TAU * rr / 13.0) as usize;
        for i in 0..n {
            let a = TAU * (i as f64 + 0.5 * (k % 2) as f64) / n as f64;
            if v(a.cos(), a.sin(), 0.).dot(to) > 0.72 || q.u() < 0.03 {
                continue;
            }
            let x = c + v(a.cos(), a.sin(), 0.) * rr;
            let z = hf(x.0, x.1);
            let p = v(x.0, x.1, z + 5.4);
            let nn = (to.norm() + (hang - p).norm()).norm();
            s.put(pane, T::new(M::look(nn, v(0., 0., 1.).cross(nn)), p), 0);
            m.rod(v(x.0, x.1, z - 1.0), p, 0.22, 10, K::WHITE);
            m.block(&T::at(v(x.0 + 0.8, x.1, z + 0.4)), v(0.8, 0.6, 0.9), 0.05, K::CLOTH)
        }
    }
    for i in 0..3 {
        let a = TAU * i as f64 / 3.0 + 0.5;
        let e = c + v(a.cos(), a.sin(), 0.) * (w.pit + 14.0);
        let z = hf(e.0, e.1);
        m.truss(
            v(e.0, e.1, z - 1.0),
            hang + v(a.cos(), a.sin(), 0.) * 20.0 + v(0., 0., 4.0),
            3.0,
            26,
            0.10,
            v(a.cos(), a.sin(), 0.),
            K::WHITE,
        );
        s.lamps.truncate(s.lamps.len())
    }
    m.turned(&T::at(hang), &[(0.0, 2.2), (10.0, 1.6), (21.0, 0.0)], 48, 0.0, TAU, 0.8, K::MIRROR);
    m.turned(&T::at(hang + v(0., 0., 0.4)), &[(0.0, 2.4), (10.0, 1.8), (21.3, 0.0)], 48, 0.0, TAU, 0.8, K::COPPER);
    m.torus(&T::at(hang), 21.0, 0.5, 60, 8, K::WHITE);
    let n = 90;
    for i in 0..n {
        let (a, b) = (TAU * i as f64 / n as f64, TAU * (i + 1) as f64 / n as f64);
        let rr = w.pit + 6.0;
        let e = |a: f64| {
            let x = c + v(a.cos(), a.sin(), 0.) * rr;
            v(x.0, x.1, hf(x.0, x.1))
        };
        let (p, f) = (e(a), e(b));
        m.rod(p, p + v(0., 0., 1.4), 0.04, 6, K::STEEL);
        for z in [0.7, 1.4] {
            m.rod(p + v(0., 0., z), f + v(0., 0., z), 0.03, 5, h.rail)
        }
    }
    let cr = c + v(-w.pit - 16.0, -8.0, 0.);
    let z = hf(cr.0, cr.1);
    m.truss(v(cr.0, cr.1, z), v(cr.0, cr.1, z + 26.0), 4.0, 9, 0.14, v(1., 0., 0.), K::YELLOW);
    m.truss(v(cr.0 - 18.0, cr.1, z + 26.0), v(cr.0 + 62.0, cr.1, z + 26.0), 3.2, 28, 0.12, v(0., 0., 1.), K::YELLOW);
    m.block(&T::at(v(cr.0 - 16.0, cr.1, z + 24.0)), v(5.0, 4.0, 3.0), 0.2, K::DARK);
    m.tube(v(cr.0 + 50.0, cr.1, z + 24.6), v(cr.0 + 50.0, cr.1, z + 6.0), 0.05, 5, K::DARK);
    m.block(&T::at(v(cr.0 + 50.0, cr.1, z + 4.0)), v(6.0, 2.6, 2.6), 0.06, K::COPPER);
    let pd = c + v(-300.0, 95.0, 0.);
    let z = hf(pd.0, pd.1);
    m.turned(&T::at(v(pd.0, pd.1, z)), &[(34.0, -2.0), (33.0, 0.42), (0.0, 0.42)], 72, 0.0, TAU, 0.3, K::CONC);
    {
        let mut z2 = R::new(3, 3);
        for i in 0..13i32 {
            for j in 0..13i32 {
                let (x, y) = ((i - 6) as f64 * 5.2, (j - 6) as f64 * 5.2);
                if x * x + y * y > 940.0 {
                    continue;
                }
                m.block(
                    &T::new(M::rot(v(z2.n(), z2.n(), 0.), 0.004), v(pd.0 + x, pd.1 + y, z + 0.40 + 0.02 * z2.u())),
                    v(5.12, 5.12, 0.2),
                    0.03,
                    [K::CONC, K::CONC, K::PAVE, K::CONC][z2.i(4)],
                )
            }
        }
    }
    m.turned(&T::at(v(pd.0, pd.1, z)), &[(58.0, -1.0), (53.0, 4.2), (49.0, 4.2), (44.0, -1.0)], 90, 0.5, TAU - 0.5, 0.9, K::REGO);
    lander(&mut m, &T::at(v(pd.0, pd.1, z + 0.5)), &h);
    for i in 0..5 {
        let a = 0.7 + 0.35 * i as f64;
        let x = c + v(a.cos(), a.sin(), 0.) * (w.pit + 130.0);
        let z = hf(x.0, x.1);
        let t = T::new(M::rot(v(0., 0., 1.), a), v(x.0, x.1, z));
        m.turned(&T::new(M(t.m.0, t.m.2, -t.m.1), t.ap(v(0., 15.0, 0.))), &[(5.0, 0.0), (5.0, 30.0)], 30, 0.0, TAU, 0.6, K::REGO);
        m.turned(
            &T::new(M(t.m.0, t.m.2, -t.m.1), t.ap(v(0., 18.0, 0.))),
            &[(0.0, -0.5), (3.6, 0.0), (3.6, 4.0)],
            30,
            0.0,
            TAU,
            0.4,
            K::WHITE,
        )
    }
    for i in 0..12 {
        let x = c + v(-120.0 - 26.0 * (i % 6) as f64, -330.0 - 34.0 * (i / 6) as f64, 0.);
        let z = hf(x.0, x.1);
        m.rod(v(x.0, x.1, z - 1.0), v(x.0, x.1, z + 15.0), 0.35, 10, K::WHITE);
        let f = v(to.0, to.1, 0.15).norm();
        let t = T::new(M::look(f, v(0., 0., 1.).cross(f)), v(x.0, x.1, z + 10.0));
        m.block(&t, v(18.0, 12.0, 0.15), 0.03, K::CELL)
    }
    for i in 0..14u64 {
        let x = c + v(-w.pit - 9.0 - 200.0 * q.u() * q.u(), 60.0 * q.n(), 0.);
        let z = hf(x.0, x.1);
        suited(&mut m, &T::new(M::rot(v(0., 0., 1.), q.r(0., 6.)), v(x.0, x.1, z)), i)
    }
    for (i, (x, y)) in [(-306.0, 80.0), (-308.5, 82.0), (-291.0, 84.5), (-312.0, 92.0), (-288.0, 79.0)].into_iter().enumerate() {
        suited(&mut m, &T::new(M::rot(v(0., 0., 1.), 1.3 * i as f64), v(w.px + x, y, z + 0.5)), i as u64 + 40)
    }
    let mut qb = R::new(4, 4);
    for i in 0..9 {
        let s2 = v(2.4, 1.8, 1.5);
        m.block(
            &T::new(
                M::rot(v(0., 0., 1.), 0.1 * qb.n()),
                v(w.px - 284.0 + 2.6 * (i % 3) as f64, 81.0 + 2.1 * (i / 6) as f64, z + 0.5 + 0.75 + 1.52 * ((i / 3) % 2) as f64),
            ),
            s2,
            0.06,
            [K::COPPER, K::WHITE, K::BLUEW, K::CLOTH, K::AWNR][i % 5],
        )
    }
    rover(&mut m, &T::new(M::rot(v(0., 0., 1.), 0.9), v(w.px - 290.0, 87.5, z + 0.5)), &h);
    {
        let mut z2 = R::new(4, 9);
        let gz = z + 0.505;
        for _ in 0..150 {
            let (a, d) = (z2.r(0., TAU), 32.0 * z2.u().sqrt());
            let r = z2.r(0.4, 2.6);
            m.turned(
                &T::new(
                    M(v(1., 0., 0.), v(0., 0.6 + z2.u(), 0.), v(0., 0., 1.)),
                    v(pd.0 + d * a.cos(), pd.1 + d * a.sin(), gz - 0.02),
                ),
                &[(r, 0.0), (r * 0.6, 0.035), (0.0, 0.05)],
                18,
                0.0,
                TAU,
                1.2,
                K::REGO,
            )
        }
        for k in 0..3 {
            let (x0, y0, a) = (pd.0 - 24.0 + 9.0 * k as f64, pd.1 - 16.0, 0.35 + 0.5 * k as f64);
            for sg in [-1.5, 1.5] {
                for i in 0..60 {
                    let u = i as f64 * 0.55;
                    let c =
                        v(x0 + a.cos() * u - a.sin() * sg + 0.02 * u * u * a.sin(), y0 + a.sin() * u + a.cos() * sg, gz + 0.012);
                    if (c - v(pd.0, pd.1, c.2)).len() > 31.0 {
                        continue;
                    }
                    m.slab(&T::new(M::rot(v(0., 0., 1.), a), c), v(0.34, 0.55, 0.03), K::SINTER)
                }
            }
        }
    }
    rover(
        &mut m,
        &T::new(M::rot(v(0., 0., 1.), 2.6), {
            let x = c + v(-w.pit - 60.0, 30.0, 0.);
            v(x.0, x.1, hf(x.0, x.1))
        }),
        &h,
    );
    s.place(m, T::ONE)
}
