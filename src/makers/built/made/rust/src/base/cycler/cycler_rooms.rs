pub fn rooms(s: &mut Scene, w: &Ring, base: &T, r: &Rec, night: bool, eye: (f64, f64), seed: u64) -> Vec<V> {
    let mut q = R::new(seed, 55);
    let mut m = Mesh::new();
    let f = &w.floor;
    let long = f.round();
    let hw = w.half;
    let mut lamps = vec![];
    let gone = w.left > 0.0;
    let near = |u: f64, x: f64, d: f64| ((u - eye.0).powi(2) + (x - eye.1).powi(2)).sqrt() < d;
    let nu = (long / 0.8) as usize;
    for i in 0..nu {
        let u = long * (i as f64 + 0.5) / nu as f64;
        for j in 0..26 {
            let x = -hw + 2.0 * hw * (j as f64 + 0.5) / 26.0;
            let t = f.at(u + if j % 2 == 0 { 0.4 } else { 0.0 }, x, -0.03);
            m.block(&t, v(long / nu as f64 - 0.006, 2.0 * hw / 26.0 - 0.006, 0.06), 0.006, K::TIMBER)
        }
    }
    let bush: Vec<Mesh> = (0..3)
        .map(|i| {
            tuft(
                i,
                80,
                0.34,
                0.7,
                if gone {
                    K::SOIL
                } else if i == 0 {
                    K::LEAFY
                } else {
                    K::LEAF
                },
            )
        })
        .collect();
    let bay = 9.0;
    let nb = (long / bay) as usize;
    let tr: Vec<usize> = (0..3)
        .map(|i| s.mesh(tree(&Grow { high: 3.6, leaves: if gone { 0 } else { 6000 }, leaf: 0.14, limbs: 9, ..ORCHARD }, 850 + i)))
        .collect();
    let bodies = if gone { 0.0 } else { 1.0 };
    for i in 0..nb {
        let u0 = i as f64 * bay;
        let use_ = [0, 1, 2, 0, 3, 4][(i + (i / 6) * 2) % 6];
        for sg in [-1.0, 1.0] {
            for k in 0..3 {
                let u = u0 + 1.6 + 3.0 * k as f64;
                if use_ != 0 && k != 1 || near(u, sg * (hw - 0.6), 1.5) {
                    continue;
                }
                let t = f.at(u, sg * (hw - 0.55), 0.0);
                m.block(
                    &T::new(t.m, t.ap(v(0., 0., 0.28))),
                    v(2.6, 0.8, 0.56),
                    0.04,
                    [K::TIMBER, K::ROOF, K::BLUEW][(i + k) % 3],
                );
                m.slab(&T::new(t.m, t.ap(v(0., 0., 0.57))), v(2.44, 0.64, 0.03), K::SOIL);
                for e in 0..9 {
                    let sc = q.r(0.8, 1.9) * if gone { 0.6 } else { 1.0 };
                    m.add(
                        &bush[q.i(3)],
                        &T::new(
                            t.m.mul(&M::rot(v(0., 0., 1.), q.r(0., 6.))).scale(sc),
                            t.ap(v(-1.1 + 0.27 * e as f64, q.r(-0.2, 0.2), 0.56)),
                        ),
                    )
                }
                if use_ == 0 && k == 1 {
                    s.put(
                        tr[q.i(3)],
                        base.then(&T::new(
                            t.m.mul(&M::rot(v(0., 0., 1.), q.r(0., 6.))).scale(q.r(0.8, 1.05)),
                            t.ap(v(0., 0., 0.5)),
                        )),
                        q.0,
                    )
                }
            }
        }
        match use_ {
            1 => {
                let t = f.at(u0 + 4.5, 0.6, 0.0);
                if !near(u0 + 4.5, 0.6, 2.2) {
                    for k in 0..5 {
                        m.beam(
                            t.ap(v(-2.4, -0.4 + 0.2 * k as f64, 0.76)),
                            t.ap(v(2.4, -0.4 + 0.2 * k as f64, 0.76)),
                            0.19,
                            0.04,
                            t.m.2,
                            K::TIMBER,
                        )
                    }
                    for x in [-2.0, 2.0] {
                        m.block(&T::new(t.m, t.ap(v(x, 0., 0.37))), v(0.08, 0.8, 0.74), 0.01, K::STEEL)
                    }
                    for k in 0..6 {
                        let x = -2.0 + 0.8 * k as f64;
                        for sy in [-1.0, 1.0] {
                            let knocked = gone && q.u() < 0.6;
                            let c = T::new(
                                t.m.mul(&M::rot(v(0., 0., 1.), -sy * PI * 0.5 + if knocked { q.n() } else { 0.15 * q.n() })),
                                t.ap(v(x, sy * 0.85 * if knocked { q.r(1.0, 2.4) } else { 1.0 }, 0.)),
                            );
                            let c = if knocked && q.u() < 0.6 {
                                T::new(c.m.mul(&M::rot(v(1., 0., 0.), PI * 0.5)), c.ap(v(0., 0., 0.22)))
                            } else {
                                c
                            };
                            chair(&mut m, &c);
                            if q.u() < 0.62 * bodies {
                                person(&mut m, &T::new(c.m, c.ap(v(-0.05, 0., -0.02))), r.height * q.r(0.92, 1.06), 2, q.0)
                            }
                        }
                        if q.u() < 0.8 {
                            let p = t.ap(v(x + 0.1, q.r(-0.3, 0.3), 0.78));
                            m.turned(
                                &T::new(t.m, p),
                                &[(0.05, 0.0), (0.11, 0.05), (0.10, 0.05), (0.0, 0.01)],
                                20,
                                0.0,
                                TAU,
                                0.6,
                                [K::LIME, K::BLUEW, K::ROSE][q.i(3)],
                            )
                        }
                        if q.u() < 0.6 {
                            let p = t.ap(v(x - 0.2, q.r(-0.3, 0.3), 0.78));
                            m.cone(p, p + t.m.2 * 0.10, 0.03, 0.036, 12, true, K::AWNB)
                        }
                    }
                    let p = t.ap(v(0.2, 0., 0.78));
                    m.turned(
                        &T::new(t.m, p),
                        &[(0.05, 0.0), (0.08, 0.10), (0.05, 0.22), (0.06, 0.24)],
                        16,
                        0.0,
                        TAU,
                        0.8,
                        K::COPPER,
                    );
                    if !gone {
                        m.add(&bush[0], &T::new(t.m.scale(0.6), p + t.m.2 * 0.2))
                    }
                }
            }
            2 => {
                for sg in [-1.0, 1.0] {
                    let t = f.at(u0 + 4.5, sg * (hw - 0.4), 0.0);
                    m.block(
                        &T::new(t.m, t.ap(v(0., 0., 0.45))),
                        v(7.6, 0.75, 0.88),
                        0.02,
                        if sg > 0.0 { K::BLUEW } else { K::OCHRE },
                    );
                    m.block(&T::new(t.m, t.ap(v(0., -sg * 0.03, 0.91))), v(7.8, 0.85, 0.05), 0.01, K::TIMBER);
                    for k in 0..14 {
                        m.slab(
                            &T::new(t.m, t.ap(v(-3.5 + 0.54 * k as f64, -sg * 0.385, 0.45))),
                            v(0.50, 0.02, 0.76),
                            if k % 4 == 1 { K::TIMBER } else { K::LIME },
                        );
                        let p = t.ap(v(-3.5 + 0.54 * k as f64, q.r(-0.15, 0.2), 0.94));
                        if q.u() < 0.6 {
                            m.cone(
                                p,
                                p + t.m.2 * q.r(0.12, 0.34),
                                0.06,
                                0.05,
                                14,
                                true,
                                [K::COPPER, K::ROOF, K::LIME, K::AWNR, K::LEAF][q.i(5)],
                            )
                        }
                    }
                    m.beam(t.ap(v(-3.6, sg * 0.1, 1.75)), t.ap(v(3.6, sg * 0.1, 1.75)), 0.28, 0.04, t.m.2, K::TIMBER);
                    for k in 0..22 {
                        let p = t.ap(v(-3.4 + 0.31 * k as f64, sg * 0.1, 1.77));
                        if q.u() < 0.8 {
                            m.cone(
                                p,
                                p + t.m.2 * q.r(0.10, 0.26),
                                0.055,
                                0.055,
                                12,
                                true,
                                [K::LIME, K::ROSE, K::COPPER, K::OCHRE, K::BLUEW][q.i(5)],
                            )
                        }
                    }
                }
                if !near(u0 + 5.0, -2.5, 1.5) && !gone {
                    person(
                        &mut m,
                        &f.at(u0 + 5.0, -hw + 1.6, 0.0).then(&T::new(M::rot(v(0., 0., 1.), -1.5), V::default())),
                        1.75,
                        1,
                        q.0,
                    )
                }
            }
            3 => {
                for sg in [-1.0, 1.0] {
                    for k in 0..3 {
                        let t = f.at(u0 + 1.6 + 2.8 * k as f64, sg * (hw - 1.1), 0.0);
                        m.block(&T::new(t.m, t.ap(v(-1.35, 0., 1.35))), v(0.08, 2.2, 2.7), 0.01, K::TIMBER);
                        m.block(&T::new(t.m, t.ap(v(0., 0., 2.72))), v(2.8, 2.3, 0.08), 0.01, K::TIMBER);
                        for z in [0.45, 1.55] {
                            m.block(
                                &T::new(t.m, t.ap(v(0., sg * 0.2, z))),
                                v(2.55, 1.0, 0.22),
                                0.05,
                                [K::LINEN, K::AWNB, K::AWNR, K::LIME][q.i(4)],
                            )
                        }
                        let n = 11;
                        let c = [K::AWNR, K::AWNY, K::AWNB, K::LINEN][q.i(4)];
                        let open = q.r(0.3, 1.0);
                        for e in 0..n {
                            let x = |e: usize| -1.25 + 2.5 * open * e as f64 / n as f64;
                            let y = |e: usize| -sg * (1.08 + 0.05 * if e % 2 == 0 { 1.0 } else { -1.0 });
                            if gone && q.u() < 0.4 {
                                continue;
                            }
                            m.quad(
                                t.ap(v(x(e), y(e), 0.1)),
                                t.ap(v(x(e + 1), y(e + 1), 0.1)),
                                t.ap(v(x(e + 1), y(e + 1), 2.6)),
                                t.ap(v(x(e), y(e), 2.6)),
                                c,
                            )
                        }
                    }
                }
            }
            4 => {
                let t = f.at(u0 + 4.0, -1.0, 0.0);
                if !near(u0 + 4.0, -1.0, 2.5) {
                    m.block(&T::new(t.m, t.ap(v(0., 0., 0.86))), v(3.2, 1.2, 0.08), 0.01, K::TIMBER);
                    for (x, y) in [(-1.4, -0.45), (1.4, -0.45), (1.4, 0.45), (-1.4, 0.45)] {
                        m.block(&T::new(t.m, t.ap(v(x, y, 0.42))), v(0.1, 0.1, 0.84), 0.01, K::STEEL)
                    }
                    let h = Hand::of(r);
                    for k in 0..4 {
                        let sz = v(0.4, 0.3, q.r(0.15, 0.35));
                        bx(
                            &mut m,
                            &T::new(t.m, t.ap(v(-1.1 + 0.72 * k as f64, q.r(-0.2, 0.2), 0.95 + sz.2 * 0.5))),
                            sz,
                            &mut q,
                            &h,
                        )
                    }
                    if !gone {
                        person(&mut m, &t.then(&T::new(M::rot(v(0., 0., 1.), PI * 0.5), v(0.3, -1.0, 0.))), 1.7, 1, q.0)
                    }
                }
            }
            _ => {
                if i % 4 == 0 && !near(u0 + 4.5, 0., 2.5) {
                    let t = f.at(u0 + 4.5, 0.0, 0.0);
                    super::homes::table(&mut m, &t, 3, &mut q);
                    if !gone {
                        person(&mut m, &t.then(&T::new(M::rot(v(0., 0., 1.), 0.3), v(-0.95, 0., 0.))), 1.65, 2, q.0)
                    }
                }
            }
        }
        for k in 0..2 {
            let u = u0 + 2.2 + 4.5 * k as f64;
            let y = if k == 0 { -1.4 } else { 1.4 };
            let t = f.at(u, y, 0.0);
            let hh = 3.0;
            let p = t.ap(v(0., 0., hh));
            let top = t.ap(v(0., 0., 9.5));
            m.rod(p, top, 0.008, 4, K::DARK);
            m.turned(
                &T::new(t.m, p),
                &[(0.24, 0.0), (0.18, 0.12), (0.03, 0.17)],
                20,
                0.0,
                TAU,
                0.6,
                [K::COPPER, K::LIME, K::AWNY][q.i(3)],
            );
            m.ball(&T::at(p + t.m.2 * 0.02), 0.07, 12, if night && !gone { K::NIGHTL } else { K::PANE });
            if !gone {
                lamps.push(base.ap(p - t.m.2 * 0.10))
            }
        }
        if i % 5 == 2 && !gone {
            let (a, b) = (f.at(u0, -hw + 0.6, 4.4).p, f.at(u0 + 6.0, hw - 0.6, 4.4).p);
            let dn = -f.at(u0, 0., 0.).m.2;
            m.cable(a, b, dn * 0.5, 0.006, K::LINEN);
            for k in 1..13 {
                let u = k as f64 / 13.0;
                let p = a.mix(b, u) + dn * (0.5 * 4.0 * u * (1.0 - u));
                let y = (b - a).norm() * 0.22;
                m.tri(p - y, p + y, p + dn * 0.5, None, [K::AWNR, K::AWNY, K::AWNB, K::LINEN][k % 4])
            }
        }
    }
    if !gone {
        for k in 0..34u64 {
            let u = q.r(0., long);
            let x = q.r(-1.5, 1.5);
            if near(u, x, 3.5) {
                continue;
            }
            let t = f.at(u, x, 0.0);
            person(
                &mut m,
                &t.then(&T::new(M::rot(v(0., 0., 1.), if k % 2 == 0 { 0.1 } else { PI }), V::default())),
                r.height * q.r(0.65, 1.08),
                0,
                k,
            )
        }
    } else {
        for _ in 0..26000 {
            let u = long * q.u();
            let x = hw * (1.0 - q.u().powi(2) * 1.3) * if q.u() < 0.5 { -1.0 } else { 1.0 };
            if x.abs() > hw - 0.05 {
                continue;
            }
            let t = f.at(u, x, 0.004 + 0.05 * q.u().powi(3));
            let (a, z) = (q.r(0., 6.), q.r(0.02, 0.07));
            let (e, g) = (
                (t.m.0 * a.cos() + t.m.1 * a.sin()) * z,
                (t.m.1 * a.cos() - t.m.0 * a.sin()) * (z * 0.6) + t.m.2 * (z * q.n() * 0.4),
            );
            m.quad(t.p - e, t.p - g, t.p + e, t.p + g, [K::BARK, K::SOIL, K::BARK, K::LINEN][q.i(4)])
        }
        for _ in 0..260 {
            let sg = if q.u() < 0.5 { 1.0 } else { -1.0 };
            let t = f.at(long * q.u(), sg * (hw - 1.2 * q.u().powi(2) - 0.2), 0.0);
            let r = q.r(0.25, 0.8);
            m.turned(
                &T::new(M(t.m.0 * q.r(1.2, 3.2), t.m.1, t.m.2), t.ap(v(0., 0., -0.03))),
                &[(r, 0.0), (r * 0.5, 0.07), (0.0, 0.11)],
                20,
                0.0,
                TAU,
                1.2,
                K::SOIL,
            )
        }
        let t = f.at(eye.0 + 5.0, eye.1 * 0.3, 0.11);
        m.ball(&t, 0.11, 24, K::AWNR)
    }
    s.place(m, *base);
    lamps
}
