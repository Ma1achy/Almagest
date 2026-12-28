pub fn still(s: &mut Scene, r: &Rec, w: &Wheel, to_sun: V) {
    let h = Hand::of(r);
    let mut q = R::new(r.seed, 43);
    let (big, tr) = (w.big, w.tube);
    let thick = r.raw.n("shape.shield", 4500.0) / 2650.0;
    let open = 1.80;
    let gap = 1.6;
    let nt = 440usize;
    let nj = 26usize;
    let len = TAU * (big + tr) / nt as f64;
    let wide = 2.0 * open * (tr + gap) / nj as f64;
    let bricks: Vec<usize> = (0..6)
        .map(|n| {
            let mut q = R::new(n, 91);
            let mut m = Mesh::new();
            let (a, b) = (4, 3);
            for i in 0..a {
                for j in 0..b {
                    let z = q.r(-0.18, 0.12);
                    m.block(
                        &T::at(v(
                            (i as f64 + 0.5) / a as f64 * len - len * 0.5,
                            (j as f64 + 0.5) / b as f64 * wide - wide * 0.5,
                            thick * 0.5 + z,
                        )),
                        v(len / a as f64 - 0.14, wide / b as f64 - 0.14, thick),
                        0.10,
                        [K::SLAG, K::SLAG, K::SINTER, K::SPUNROCK, K::SLAG][q.i(5)],
                    )
                }
            }
            if n == 4 {
                for _ in 0..3 {
                    let sz = v(q.r(1.2, 3.0), q.r(1.0, 2.2), q.r(0.8, 1.6));
                    bx(&mut m, &T::at(v(q.r(-3., 3.), q.r(-2., 2.), thick + sz.2 * 0.5)), sz, &mut q, &h)
                }
            }
            m.beam(
                v(-len * 0.5, wide * 0.5, thick + 0.15),
                v(len * 0.5, wide * 0.5, thick + 0.15),
                0.30,
                0.35,
                v(0., 0., 1.),
                K::STEEL,
            );
            s.mesh(m)
        })
        .collect();
    for i in 0..nt {
        for j in 0..nj {
            let a = TAU * (i as f64 + 0.5) / nt as f64;
            let b = -open + 2.0 * open * (j as f64 + 0.5) / nj as f64;
            if noise(v(a.cos() * 9.0, a.sin() * 9.0, b * 1.5), 61) > 0.62
                || (a > 0.88 + 0.07 * unit(hash2(i as u64 / 2 + 900, j as u64)) + 0.04 * (b * 4.0).cos()
                    && a < 1.30 + 0.05 * (b * 5.0).sin() + 0.07 * unit(hash2(i as u64 / 2, j as u64)))
            {
                continue;
            }
            s.put(bricks[if q.u() < 0.93 { q.i(4) } else { 4 + q.i(2) }], w.skin(a, b, tr + gap), q.0)
        }
    }
    let mut m = Mesh::new();
    for i in 0..110 {
        let a = TAU * i as f64 / 110.0;
        for j in 0..30 {
            let (b0, b1) = (-open + 2.0 * open * j as f64 / 30.0, -open + 2.0 * open * (j + 1) as f64 / 30.0);
            let (p, e) = (w.skin(a, b0, tr + gap + thick + 0.7), w.skin(a, b1, tr + gap + thick + 0.7));
            m.beam(p.p, e.p, 0.9, 1.3, p.m.2, if i % 10 == 0 { K::COPPER } else { K::STEEL })
        }
    }
    for sg in [-1.0, 1.0] {
        for i in 0..220 {
            let (a0, a1) = (TAU * i as f64 / 220.0, TAU * (i + 1) as f64 / 220.0);
            let (p, e) = (w.skin(a0, sg * open, tr + gap + 1.0), w.skin(a1, sg * open, tr + gap + 1.0));
            m.beam(p.p, e.p, 1.6, 2.4, p.m.2, K::WHITE);
            if i % 11 == 0 {
                m.block(&T::new(p.m, p.ap(v(0., 0., 2.2))), v(1.0, 1.0, 1.4), 0.1, K::RED)
            }
        }
    }
    for i in 0..46 {
        let a = TAU * i as f64 / 46.0 + 0.03 * q.n();
        let sg = if i % 2 == 0 { 1.0 } else { -1.0 };
        let t = w.skin(a, sg * q.r(0.9, 1.7), tr + gap + thick + 0.4);
        match i % 6 {
            0 => {
                m.truss(t.p, t.ap(v(0., 0., 34.0)), 3.6, 12, 0.14, t.m.0, K::YELLOW);
                m.truss(t.ap(v(-10., 0., 34.0)), t.ap(v(30., 0., 34.0)), 3.0, 14, 0.12, t.m.2, K::YELLOW)
            }
            1 | 4 => {
                for k in 0..5 {
                    tank(
                        &mut m,
                        &T::new(M::look(t.m.0, t.m.2), t.ap(v(-20.0 + 9.0 * k as f64, 0., 4.0))),
                        3.4,
                        8.0,
                        [K::WHITE, K::COPPER, K::FOIL][k % 3],
                    )
                }
            }
            2 => {
                m.block(&T::new(t.m, t.ap(v(0., 0., 3.0))), v(44.0, 13.0, 7.0), 0.4, K::WHITE);
                m.slab(&T::new(t.m, t.ap(v(0., 0., 6.7))), v(38.0, 9.0, 0.3), K::CELL)
            }
            _ => {
                for k in 0..7 {
                    m.block(
                        &T::new(t.m, t.ap(v(-24.0 + 8.0 * k as f64, 0., 2.2))),
                        v(7.2, 3.4, 3.4),
                        0.2,
                        [K::COPPER, K::BLUEW, K::WHITE, K::AWNR, K::WHITE][k % 5],
                    )
                }
            }
        }
    }
    let nm = 72;
    for i in 0..nm {
        let a = TAU * i as f64 / nm as f64;
        let d = v(a.sin(), 0., -a.cos());
        let n = (d + v(0., 1., 0.)).norm();
        let c = d * 258.0;
        let t = T::new(M::look(n, v(a.cos(), 0., a.sin())), c);
        let wd = TAU * 258.0 / nm as f64;
        let mut pn = Mesh::new();
        pn.quad(v(-wd * 0.36, -82., 0.), v(wd * 0.36, -82., 0.), v(wd * 0.60, 82., 0.), v(-wd * 0.60, 82., 0.), K::MIRROR);
        pn.quad(v(-wd * 0.60, 82., -0.6), v(wd * 0.60, 82., -0.6), v(wd * 0.36, -82., -0.6), v(-wd * 0.36, -82., -0.6), K::WHITE);
        for y in [-60.0, 0.0, 60.0] {
            pn.beam(v(-wd * 0.45, y, -1.4), v(wd * 0.45, y, -1.4), 0.7, 1.0, v(0., 0., 1.), K::ALU)
        }
        let flip = if t.m.1.dot(d) > 0.0 { M::rot(v(0., 0., 1.), PI) } else { M::ONE };
        let flip = if t.m.mul(&flip).1.dot(d) > 0.0 { t.m } else { t.m.mul(&flip) };
        let _ = flip;
        let ty = T::new(M(v(a.cos(), 0., a.sin()), n.cross(v(a.cos(), 0., a.sin())), n), c);
        let s2 = if ty.m.1.dot(d) > 0.0 { ty } else { T::new(M(-ty.m.0, -ty.m.1, ty.m.2), c) };
        m.add(&pn, &s2)
    }
    for y in [(200.0, 61.0), (318.0, -61.0)] {
        m.torus(&T::new(M(v(1., 0., 0.), v(0., 0., -1.), v(0., 1., 0.)), v(0., y.1, 0.)), y.0, 1.1, 144, 8, K::ALU)
    }
    let flat = (to_sun - v(0., to_sun.1, 0.)).norm();
    let mn = (to_sun - v(0., 1., 0.)).norm();
    let c = v(0., 820.0, 0.);
    let mt = T::new(M::look(mn, flat.cross(v(0., 1., 0.))), c);
    let mr = r.raw.n("shape.mirror", 420.0);
    let nn = 26i64;
    let (pw, ph) = (2.0 * mr / nn as f64, 2.0 * mr * 1.414 / nn as f64);
    let mut pane = Mesh::new();
    pane.slab(&T::ONE, v(pw - 1.6, ph - 1.6, 0.2), K::MIRROR);
    pane.slab(&T::at(v(0., 0., -0.9)), v(pw - 2.0, ph - 2.0, 0.3), K::COPPER);
    let pane = s.mesh(pane);
    for i in 0..nn {
        for j in 0..nn {
            let (x, y) = ((i as f64 + 0.5 - nn as f64 * 0.5) * pw, (j as f64 + 0.5 - nn as f64 * 0.5) * ph);
            if (x / mr).powi(2) + (y / mr / 1.414).powi(2) > 0.98 || q.u() < 0.008 {
                continue;
            }
            s.put(pane, T::new(mt.m.mul(&M::rot(v(q.n(), q.n(), 0.), 0.0025)), mt.ap(v(x, y, 0.))), 0)
        }
    }
    let el = |k: f64, a: f64| mt.ap(v(mr * k * a.cos(), mr * 1.414 * k * a.sin(), -9.0));
    for i in 0..72 {
        let (a, b) = (TAU * i as f64 / 72.0, TAU * (i + 1) as f64 / 72.0);
        m.truss(el(1.0, a), el(1.0, b), 8.0, 5, 0.35, mt.m.2, K::ALU);
        if i % 2 == 0 {
            m.truss(el(0.55, a), el(0.55, TAU * (i + 2) as f64 / 72.0), 6.0, 5, 0.3, mt.m.2, K::ALU)
        }
        if i % 6 == 0 {
            m.truss(el(0.0, 0.0), el(1.0, a), 7.0, 40, 0.3, mt.m.2, K::ALU)
        }
    }
    let ct = |y: f64| T::new(M(v(1., 0., 0.), v(0., 0., -1.), v(0., 1., 0.)), v(0., y, 0.));
    for k in 0..3 {
        let a = TAU * k as f64 / 3.0 + 0.4;
        let d = v(a.cos(), 0., a.sin());
        m.truss(d * 30.0 + v(0., 80.0, 0.), el(0.55, a * 1.0 + 1.0), 7.0, 60, 0.35, d, K::ALU)
    }
    m.turned(
        &ct(0.0),
        &[
            (18.0, -78.0),
            (18.0, -100.0),
            (34.0, -104.0),
            (34.0, -168.0),
            (24.0, -176.0),
            (24.0, -250.0),
            (40.0, -256.0),
            (40.0, -330.0),
            (30.0, -342.0),
            (0.0, -342.0),
        ],
        64,
        0.0,
        TAU,
        0.4,
        K::WHITE,
    );
    for y in [-112.0, -136.0, -160.0, -262.0, -324.0] {
        m.torus(&ct(y), if y > -200.0 { 34.0 } else { 40.0 }, 0.9, 72, 8, K::COPPER)
    }
    m.turned(&ct(0.0), &[(34.2, -132.0), (34.2, -116.0)], 72, 0.0, TAU, 0.4, K::CITY);
    m.turned(&ct(0.0), &[(40.2, -286.0), (40.2, -270.0)], 72, 0.0, TAU, 0.4, K::CITY);
    let b = budget(r);
    let side = flat.cross(v(0., 1., 0.)).norm();
    let aw = 26.0;
    let al = b.radiate / 4.0 / aw;
    for sg in [-1.0, 1.0] {
        for y in [-196.0, -232.0] {
            let n = (al / 16.0).ceil() as usize;
            for i in 0..n {
                let t = T::new(
                    M(v(0., 1., 0.), side.cross(v(0., 1., 0.)) * 1.0, side),
                    side * (sg * (40.0 + 16.5 * (i as f64 + 0.5))) + v(0., y, 0.),
                );
                m.block(&t, v(aw, 0.25, 16.0), 0.05, K::RAD);
            }
            m.tube(side * (sg * 24.0) + v(0., y, 0.), side * (sg * (40.0 + 16.5 * n as f64)) + v(0., y, 0.), 0.7, 8, K::FOIL)
        }
    }
    let ca = b.collect / 6.0;
    let cw = 34.0;
    for i in 0..6 {
        let sg = if i % 2 == 0 { 1.0 } else { -1.0 };
        let y = -380.0 - 44.0 * (i / 2) as f64;
        let l = ca / cw;
        let up = v(0., 1., 0.);
        let t = T::new(M(up, flat.cross(up) * -1.0, flat), v(0., y, 0.) + side * (sg * (l * 0.5 + 14.0)));
        let n = (l / 12.0) as usize;
        for k in 0..n {
            let x = (k as f64 + 0.5) / n as f64 * l - l * 0.5;
            m.block(&T::new(M(side, up, side.cross(up)), t.p + side * x), v(l / n as f64 - 0.5, cw, 0.18), 0.03, K::CELL)
        }
        m.truss(v(0., y, 0.), side * (sg * (l + 16.0)) + v(0., y, 0.) - flat * 2.5, 2.6, (l / 3.0) as usize, 0.09, up, K::ALU)
    }
    m.truss(v(0., -340.0, 0.), v(0., -500.0, 0.), 12.0, 14, 0.5, v(1., 0., 0.), K::ALU);
    s.place(m, T::ONE);
    let fl: Vec<usize> = (0..4)
        .map(|i| {
            let mut c = Mesh::new();
            craft(&mut c, &T::ONE, 4.2, &h, i % 2 == 0, i);
            s.mesh(c)
        })
        .collect();
    let mut m = Mesh::new();
    for i in 0..10 {
        let a = TAU * i as f64 / 10.0 + 0.2;
        let d = v(a.cos(), 0., a.sin());
        let y = if i % 2 == 0 { -302.0 } else { -150.0 };
        let r0 = if i % 2 == 0 { 40.0 } else { 34.0 };
        let p = d * (r0 + 11.0) + v(0., y, 0.);
        m.tube(d * (r0 - 1.0) + v(0., y, 0.), p, 3.0, 24, K::WHITE);
        m.torus(&T::new(M::look(d, v(0., 1., 0.)), d * (r0 + 6.0) + v(0., y, 0.)), 3.1, 0.3, 32, 8, K::COPPER);
        port(&mut m, &T::new(M::look(d, v(0., 1., 0.)), p), 3.0, &h, false);
        if i % 5 != 3 {
            s.put(fl[i % 4], T::new(M::look(-d, v(0., 1., 0.)), p + d * (4.2 * 2.12 + 0.4)), i as u64)
        }
        for sg in [-1.0, 1.0] {
            let e = p + v(-d.2, 0., d.0) * (4.6 * sg) - d * 1.0;
            m.block(&T::new(M::look(d, v(0., 1., 0.)), e), v(0.9, 0.9, 0.5), 0.08, K::DARK);
            m.slab(&T::new(M::look(d, v(0., 1., 0.)), e + d * 0.3), v(0.7, 0.7, 0.06), K::LAMP);
            s.spot(e + d * 0.6, d, 0.9, 0.4, 60.0, 4300.0)
        }
    }
    s.place(m, T::ONE);
}
