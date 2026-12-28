pub fn city(o: &O) -> (Scene, Cam) {
    let r = Rec::load("drum-city");
    let b = budget(&r);
    let h = Hand::of(&r);
    let mut s = Scene::new();
    let mut q = R::new(r.seed, 1);
    warm(&mut s, r.trad, 6.0);
    let (rr, l) = (r.radius + 14.0, r.length);
    let sun_a = g(o, "suna", 150.0).to_radians();
    let sd = v(g(o, "sunx", -0.30), sun_a.sin(), sun_a.cos()).norm();
    let turn = g(o, "t", 0.0) * b.spin;
    s.suns.push(sun(sd, 1.0));
    let ax = |x: f64, a: f64, rad: f64| -> T {
        let up = v(0., a.cos(), a.sin());
        T::new(M(v(1., 0., 0.), v(0., -a.sin(), a.cos()), up), v(x, 0., 0.) + up * rad)
    };
    let nc = 96;
    let c = TAU * rr / nc as f64;
    let na = 44;
    let a = l / na as f64;
    let mut gird = Mesh::new();
    gird.block(&T::at(v(0., 0., 2.0)), v(5.0, c * 1.01, 7.0), 0.5, K::STEEL);
    gird.block(&T::at(v(0., 0., 6.2)), v(8.0, c * 1.01, 1.0), 0.2, K::HULL);
    for i in 0..6 {
        let y = c * ((i as f64 + 0.5) / 6.0 - 0.5);
        for sg in [-1.0, 1.0] {
            gird.beam(v(sg * 2.0, y, 5.0), v(sg * 6.5, y, 0.0), 0.7, 0.7, v(0., 1., 0.), K::STEEL)
        }
    }
    let gird = s.mesh(gird);
    let mut big: Vec<usize> = vec![];
    {
        let mut m = Mesh::new();
        for i in 0..6 {
            tank(
                &mut m,
                &T::new(
                    M::look(v(1., 0., 0.), v(0., 0., 1.)),
                    v(-45.0 + 48.0 * (i / 3) as f64, -22.0 + 22.0 * (i % 3) as f64, 10.0),
                ),
                9.0,
                42.0,
                if i % 4 == 1 { K::FOIL } else { K::WHITE },
            )
        }
        big.push(s.mesh(m));
        let mut m = Mesh::new();
        dish(&mut m, &T::new(M::look(v(0.4, 0.3, 1.0), v(1., 0., 0.)), v(0., 0., 26.0)), 30.0);
        m.rod(v(0., 0., 0.), v(0., 0., 14.0), 5.0, 20, K::HULL);
        big.push(s.mesh(m));
        let mut m = Mesh::new();
        m.block(&T::at(v(0., 0., 11.0)), v(130.0, 70.0, 26.0), 4.0, K::HULL);
        for i in 0..5 {
            m.block(
                &T::at(v(-52.0 + 26.0 * i as f64, 0., 24.6)),
                v(22.0, 56.0, 1.2),
                0.3,
                if i == 1 { K::DARK } else { K::STEEL },
            )
        }
        for sg in [-1.0, 1.0] {
            m.slab(&T::at(v(0., sg * 35.2, 12.0)), v(120.0, 0.5, 14.0), K::CITY)
        }
        big.push(s.mesh(m));
        let mut m = Mesh::new();
        for i in 0..3 {
            m.turned(
                &T::at(v(-34.0 + 34.0 * i as f64, 0., 0.)),
                &[(16.0, 0.0), (16.0, 6.0), (14.0, 12.0), (8.0, 16.5), (0.0, 18.0)],
                40,
                0.0,
                TAU,
                0.6,
                if i == 2 { K::GLASS } else { K::HULL },
            )
        }
        m.block(&T::at(v(0., 18.0, 3.0)), v(110.0, 9.0, 7.0), 1.0, K::SPUNROCK);
        big.push(s.mesh(m))
    }
    let tl: Vec<usize> = (0..9).map(|n| s.mesh(tile(a, c, n, &h))).collect();
    let mut rib = Mesh::new();
    rib.beam(v(-a * 0.5, -c * 0.5, -3.0), v(a * 0.5, -c * 0.5, -3.0), 1.2, 3.0, v(0., 0., 1.), K::STEEL);
    rib.beam(v(-a * 0.5, -c * 0.5, -3.0), v(-a * 0.5, c * 0.5, -3.0), 1.6, 5.0, v(0., 0., 1.), K::STEEL);
    for i in 1..4 {
        rib.beam(
            v(-a * 0.5 + a * 0.25 * i as f64, -c * 0.5, -2.6),
            v(-a * 0.5 + a * 0.25 * i as f64, c * 0.5, -2.6),
            0.5,
            1.4,
            v(0., 0., 1.),
            K::STEEL,
        )
    }
    let rib = s.mesh(rib);
    let mut lampf = Mesh::new();
    lampf.rod(v(0., 0., 0.), v(0., 0., 9.0), 0.3, 8, K::ALU);
    lampf.block(&T::at(v(0., 0., 9.4)), v(3.0, 1.0, 0.8), 0.1, K::LAMP);
    let lampf = s.mesh(lampf);
    for i in 0..na {
        for j in 0..nc {
            let x = -l * 0.5 + (i as f64 + 0.5) * a;
            let an = TAU * j as f64 / nc as f64 + turn;
            let front = {
                let f = r.done * l - l * 0.5 + 330.0 * (((j / 12) as f64 * 2.4).sin());
                let ring = 4.0 * a;
                (f / ring).round() * ring
            };
            let t = ax(x, an, rr);
            s.put(rib, t, 0);
            if i % 4 == 0 {
                s.put(gird, T::new(t.m, t.ap(v(-a * 0.5, 0., 0.))), 0)
            }
            if -x < front {
                let zone = noise(v(i as f64 * 0.09, (an - turn).cos() * 1.7, (an - turn).sin() * 1.7), 21) + 0.035 * q.n();
                let part = hash2((i / 4) as u64 * 57 + ((j + 5 * (i / 4)) / 12) as u64, 3) % 9;
                let part = part as usize;
                let z = if zone > 0.42 {
                    0
                } else if part == 0 && unit(hash2(i as u64 / 4, j as u64 / 12)) > 0.4 {
                    1
                } else {
                    part
                };
                s.put(tl[z], t, q.0);
                if q.u() < 0.016 && i % 4 == 2 {
                    s.put(big[q.i(4)], t, q.0)
                }
            } else {
                if q.u() < 0.10 {
                    s.put(lampf, t, 0);
                    if s.lamps.len() < 90 {
                        s.lamp(t.ap(v(0., 0., 9.4)), 1.0, 900.0, 4300.0)
                    }
                }
            }
        }
    }
    let mut m = Mesh::new();
    let ct = T::new(M::look(v(1., 0., 0.), v(0., 1., 0.)), V::default());
    m.turned(&ct, &[(rr - 5.0, -l * 0.5), (rr - 5.0, l * 0.5)], 192, 0.0, TAU, 0.3, K::STEEL);
    for sg in [-1.0, 1.0] {
        let mut p = vec![(rr + 3.0, sg * l * 0.5), (rr + 3.0, sg * (l * 0.5 + 26.0))];
        for i in 0..14 {
            let u = 1.0 - i as f64 / 14.0;
            let rad = 60.0 + (rr - 40.0) * u;
            let x = sg * (l * 0.5 + 26.0 + 210.0 * (1.0 - u * u));
            p.push((rad, x));
            p.push((rad - (rr - 40.0) / 14.0 * 0.55, x + sg * 3.0))
        }
        p.push((58.0, sg * (l * 0.5 + 236.0)));
        let mut k = 0;
        for w in p.windows(2) {
            let seg = 96;
            for u in 0..seg {
                let (a0, a1) = (TAU * u as f64 / seg as f64, TAU * (u + 1) as f64 / seg as f64);
                let r1 = unit(hash2((k / 6) as u64 * 7 + (u / 8) as u64 * 131, 91));
                let kd = if k > 1 && k % 2 == 0 {
                    if r1 < 0.8 {
                        K::CITY
                    } else {
                        K::SPUNROCK
                    }
                } else if r1 < 0.30 {
                    K::SPUNROCK
                } else if r1 < 0.45 {
                    K::GLASS
                } else if r1 < 0.6 {
                    K::STEEL
                } else {
                    K::HULL
                };
                m.turned(&ct, w, 2, a0, a1, 0.1, kd);
                if kd == K::GLASS {
                    let q = [(w[0].0 - 1.0, w[0].1 - sg * 2.0), (w[1].0 - 1.0, w[1].1 - sg * 2.0)];
                    m.turned(&ct, &q, 2, a0, a1, 0.1, K::LEAF)
                }
                if k % 2 == 1
                    && w[0].0 > 120.0
                    && unit(hash2((u / 8) as u64, 41)) < 0.45
                    && unit(hash2(k as u64 * 97, u as u64)) < 0.5
                {
                    let a = a0;
                    let d = v(0., a.cos(), a.sin());
                    let up = v(sg, 0., 0.);
                    let h = 8.0 + 46.0 * unit(hash2(k as u64, u as u64)).powi(3);
                    let mid = v((w[0].1 + w[1].1) * 0.5, 0., 0.) + d * ((w[0].0 + w[1].0) * 0.5);
                    if u % 5 != 0 {
                        if u % 5 == 1 {
                            let top = mid + up * (h * 1.6 + 26.0);
                            let jib = up.cross(d);
                            m.truss(mid - up * 4.0, top, 3.4, 12, 0.34, d, K::YELLOW);
                            m.truss(top - jib * 16.0, top + jib * 46.0, 2.6, 16, 0.26, up, K::YELLOW);
                            m.tube(top + jib * 38.0, top + jib * 38.0 - up * (h + 12.0), 0.16, 5, K::STEEL);
                            m.block(&T::new(M(d, jib, up), top - jib * 14.0 - up * 2.6), v(4.0, 6.0, 3.4), 0.3, K::SPUNROCK);
                            m.block(&T::new(M(d, jib, up), top + jib * 38.0 - up * (h + 13.0)), v(9.0, 12.0, 0.8), 0.1, K::HULL)
                        }
                        continue;
                    }
                    m.block(
                        &T::new(
                            M(d, up.cross(d), up),
                            v((w[0].1 + w[1].1) * 0.5 + sg * h * 0.5, 0., 0.) + d * ((w[0].0 + w[1].0) * 0.5),
                        ),
                        v(16.0, 22.0, h),
                        0.6,
                        if u % 12 == 0 { K::CITY } else { K::HULL },
                    )
                }
            }
            k += 1
        }
    }
    for sg in [-1.0, 1.0] {
        for i in 0..24 {
            let an = TAU * (i as f64 + 0.25) / 24.0;
            let d = v(0., an.cos(), an.sin());
            let at =
                |u: f64, up: f64| v(sg * (l * 0.5 + 26.0 + 210.0 * (1.0 - u * u) + up), 0., 0.) + d * (60.0 + (rr - 40.0) * u);
            for j in 0..9 {
                let (a, b) = (0.02 + 0.98 * j as f64 / 9.0, 0.02 + 0.98 * (j + 1) as f64 / 9.0);
                m.beam(at(a, 9.0), at(b, 9.0), 7.0, 22.0, v(sg, 0., 0.), K::HULL);
                if i % 2 == 0 {
                    m.truss(at(a, 24.0), at(b, 24.0), 5.0, 10, 0.35, v(sg, 0., 0.), K::ALU)
                }
            }
        }
        for u in [0.35, 0.62, 0.86] {
            let rad = 60.0 + (rr - 40.0) * u;
            let x = sg * (l * 0.5 + 44.0 + 210.0 * (1.0 - u * u));
            m.torus(&T::new(ct.m, v(x, 0., 0.)), rad, 5.5, 240, 10, K::STEEL)
        }
    }
    for i in 0..34 {
        let an = turn + TAU * (i as f64 + 0.5 * q.u()) / 34.0;
        let x = -l * 0.5 + 40.0 + q.r(0.0, 300.0);
        let t = ax(x, an, rr);
        let (w, hh) = (q.r(40.0, 110.0), q.r(18.0, 46.0));
        for (a, b) in [(-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5)] {
            m.truss(t.ap(v(a * w, b * 50.0, -4.0)), t.ap(v(a * w, b * 50.0, hh)), 4.0, 6, 0.4, t.m.0, K::ALU)
        }
        for b in [-0.5, 0.5] {
            m.truss(t.ap(v(-0.5 * w, b * 50.0, hh)), t.ap(v(0.5 * w + 30.0, b * 50.0, hh)), 4.0, 16, 0.4, t.m.2, K::YELLOW)
        }
        m.truss(t.ap(v(q.r(-0.4, 0.4) * w, -30.0, hh)), t.ap(v(0.1 * w, 30.0, hh)), 5.0, 12, 0.4, t.m.2, K::YELLOW)
    }
    let e0 = -l * 0.5 - 236.0;
    m.turned(
        &ct,
        &[(56.0, e0 + 10.0), (56.0, e0 - 120.0), (70.0, e0 - 130.0), (70.0, e0 - 210.0), (40.0, e0 - 225.0), (0.0, e0 - 225.0)],
        64,
        0.0,
        TAU,
        0.3,
        K::HULL,
    );
    for i in 0..8 {
        let an = TAU * i as f64 / 8.0;
        let d = v(0., an.cos(), an.sin());
        let p = v(e0 - 170.0, 0., 0.) + d * 70.0;
        m.truss(p, p + d * 90.0, 14.0, 6, 0.6, v(1., 0., 0.), K::ALU);
        port(&mut m, &T::new(M::look(d, v(1., 0., 0.)), p + d * 92.0), 5.0, &h, false);
        if i % 3 != 1 {
            let mut cm = Mesh::new();
            craft(&mut cm, &T::ONE, 4.6, &h, i % 2 == 0, i as u64);
            s.place(cm, T::new(M::look(-d, v(1., 0., 0.)).scale(2.2), p + d * (92.0 + 4.6 * 2.12 * 2.2 + 1.0)))
        }
    }
    let e1 = l * 0.5 + 236.0;
    let mirror = 1165.0;
    let x1 = e1 + 1250.0;
    m.turned(&ct, &[(40.0, e1 - 10.0), (40.0, e1 + 70.0), (22.0, e1 + 90.0), (22.0, x1 - 40.0)], 48, 0.0, TAU, 0.3, K::HULL);
    let mn = (sd + v(-1., 0., 0.)).norm();
    let mt = T::new(M::look(mn, sd.cross(v(1., 0., 0.))), v(x1, 0., 0.));
    let st = mirror * 1.42;
    let nn = 56i64;
    let nh = 80i64;
    let pw = 2.0 * mirror / nn as f64;
    let ph = 2.0 * st / nh as f64;
    {
        let p: Vec<V> = (0..=160)
            .map(|i| {
                let a = TAU * i as f64 / 160.0;
                mt.ap(v(mirror * 1.0 * a.cos(), st * 1.0 * a.sin(), -6.0))
            })
            .collect();
        m.sweep(&p, 8.0, 10, K::HULL);
        let p: Vec<V> = (0..=160)
            .map(|i| {
                let a = TAU * i as f64 / 160.0;
                mt.ap(v(mirror * 0.79 * a.cos(), st * 0.79 * a.sin(), -14.0))
            })
            .collect();
        m.sweep(&p, 5.0, 8, K::ALU)
    }
    let mut pane = Mesh::new();
    pane.slab(&T::ONE, v(pw - 1.6, ph - 1.6, 0.4), K::MIRROR);
    pane.slab(&T::at(v(0., 0., -1.2)), v(pw - 3.0, ph - 3.0, 0.4), K::HULL);
    let pane = s.mesh(pane);
    let mut cellp = Mesh::new();
    cellp.slab(&T::ONE, v(pw - 1.6, ph - 1.6, 0.4), K::SAILCELL);
    cellp.slab(&T::at(v(0., 0., -1.2)), v(pw - 3.0, ph - 3.0, 0.4), K::HULL);
    let cellp = s.mesh(cellp);
    for i in 0..nn {
        for j in 0..nh {
            let (x, y) = ((i as f64 + 0.5 - nn as f64 * 0.5) * pw, (j as f64 + 0.5 - nh as f64 * 0.5) * ph);
            if (x / mirror).powi(2) + (y / st).powi(2) > 0.985 || (x.abs() < 60.0 && y.abs() < 80.0) || q.u() < 0.012 {
                continue;
            }
            let w = M::rot(v(q.n(), q.n(), 0.), 0.002);
            s.put(
                if (x / mirror).powi(2) + (y / st).powi(2) > 0.63 { cellp } else { pane },
                T::new(mt.m.mul(&w), mt.ap(v(x, y, 0.))),
                0,
            )
        }
    }
    for i in 0..=12 {
        let u = i as f64 / 6.0 - 1.0;
        let hx = (1.0 - u * u).max(0.0).sqrt();
        m.truss(mt.ap(v(u * mirror, -hx * st, -14.0)), mt.ap(v(u * mirror, hx * st, -14.0)), 13.0, 60, 0.55, mt.m.2, K::ALU);
        m.truss(mt.ap(v(-hx * mirror, u * st, -14.0)), mt.ap(v(hx * mirror, u * st, -14.0)), 13.0, 44, 0.55, mt.m.2, K::ALU)
    }
    for i in 0..6 {
        let an = TAU * i as f64 / 6.0;
        m.tube(v(x1 - 1150.0, 0., 0.), mt.ap(v(mirror * 0.8 * an.cos(), st * 0.8 * an.sin(), -20.0)), 1.6, 6, K::STEEL)
    }
    m.turned(&ct, &[(400.0, e1 + 75.0), (390.0, e1 + 90.0), (60.0, e1 + 150.0), (30.0, e1 + 155.0)], 90, 0.0, TAU, 0.6, K::GLASS);
    m.torus(&T::new(ct.m, v(e1 + 75.0, 0., 0.)), 402.0, 6.0, 120, 10, K::ALU);
    let nf = 8;
    let fl = 2900.0;
    let fw = b.radiate * 1.25 / nf as f64 / fl;
    let side = v(1., 0., 0.).cross(sd).norm();
    let (side, into) = {
        let i = side.cross(v(1., 0., 0.));
        let (sn, cn) = (0.055f64).sin_cos();
        (side * cn + i * sn, i * cn - side * sn)
    };
    let np = 29;
    let (pl, pw) = (fl / np as f64, fw / 4.0);
    let mut pn = Mesh::new();
    for w in 0..4 {
        pn.block(&T::at(v(0., (w as f64 + 0.5) * pw - fw * 0.5, 0.)), v(pl - 3.0, pw - 2.0, 1.4), 0.3, K::RAD)
    }
    for sg in [-1.0, 1.0] {
        pn.rod(v(-pl * 0.5, 0., sg * 1.8), v(pl * 0.5, 0., sg * 1.8), 1.3, 8, K::FOIL);
        pn.beam(v(pl * 0.5, -fw * 0.5, 0.), v(pl * 0.5, fw * 0.5, 0.), 2.4, 2.4, v(0., 0., 1.), K::ALU)
    }
    let fm = s.mesh(pn);
    for sg in [-1.0, 1.0] {
        for i in 0..nf / 2 {
            let at = side * (sg * (rr + 110.0 + 210.0 * i as f64));
            for k in 0..np {
                s.put(
                    fm,
                    T::new(M(v(1., 0., 0.), into, side), at + v(-fl * 0.5 + (k as f64 + 0.5) * pl, 0., 0.)),
                    (i * 100 + k) as u64,
                )
            }
        }
        let far = rr + 110.0 + 210.0 * 3.0;
        for x in [-fl * 0.5, fl * 0.5 + 40.0] {
            m.truss(
                side * (sg * 50.0) + v(if x < 0.0 { e0 - 60.0 } else { e1 + 50.0 }, 0., 0.),
                side * (sg * (rr + 60.0)) + v(x, 0., 0.),
                16.0,
                50,
                0.8,
                v(1., 0., 0.),
                K::ALU,
            );
            m.truss(
                side * (sg * (rr + 60.0)) + v(x, 0., 0.),
                side * (sg * far) + v(x, 0., 0.),
                16.0,
                36,
                0.8,
                v(1., 0., 0.),
                K::ALU,
            )
        }
        m.truss(
            side * (sg * (rr + 60.0)) + v(-fl * 0.5, 0., 0.),
            side * (sg * (rr + 60.0)) + v(fl * 0.5, 0., 0.),
            14.0,
            160,
            0.7,
            side,
            K::ALU,
        )
    }
    s.place(m, T::ONE);
    let yp = v(g(o, "yx", -2350.0), g(o, "yy", 620.0), g(o, "yz", 330.0));
    let mut m = Mesh::new();
    let ln = 460.0;
    m.truss(v(-ln * 0.5, 0., 0.), v(ln * 0.5, 0., 0.), 11.0, 42, 0.45, v(0., 0., 1.), K::ALU);
    for i in 0..6 {
        let x = -120.0 + 46.0 * i as f64;
        for sg in [-1.0, 1.0] {
            tank(
                &mut m,
                &T::new(M::look(v(1., 0., 0.), v(0., 0., 1.)), v(x, 17.0 * sg, 0.0)),
                11.0,
                42.0,
                if (i + (sg > 0.0) as usize) % 4 == 3 { K::FOIL } else { K::WHITE },
            )
        }
    }
    m.turned(
        &T::new(M::look(v(1., 0., 0.), v(0., 0., 1.)), v(150.0, 0., 0.)),
        &[(0.0, -6.0), (24.0, 0.0), (26.0, 8.0), (26.0, 46.0), (18.0, 66.0), (8.0, 74.0), (0.0, 76.0)],
        64,
        0.0,
        TAU,
        0.6,
        K::HULL,
    );
    m.torus(&T::new(M::look(v(1., 0., 0.), v(0., 0., 1.)), v(120.0, 0., 0.)), 52.0, 7.0, 72, 16, K::HULL);
    for i in 0..5 {
        let an = TAU * i as f64 / 5.0;
        m.rod(v(120.0, 0., 0.), v(120.0, 46.0 * an.cos(), 46.0 * an.sin()), 2.2, 12, K::WHITE)
    }
    for sg in [-1.0, 1.0] {
        let t = T::new(M(v(1., 0., 0.), v(0., 0., -sg), v(0., sg, 0.)), v(-150.0, 9.0 * sg, 0.));
        for k in 0..5 {
            m.block(&T::new(t.m, t.ap(v(0., 0., 14.0 + 21.0 * k as f64))), v(74.0 - 9.0 * k as f64, 0.7, 20.0), 0.2, K::HOTRAD)
        }
    }
    for i in 0..3 {
        let an = TAU * i as f64 / 3.0;
        let c = v(-ln * 0.5, 9.0 * an.cos(), 9.0 * an.sin());
        m.turned(
            &T::new(M::look(v(-1., 0., 0.), v(0., 0., 1.)), c),
            &[(2.0, -4.0), (3.4, 0.0), (2.2, 5.0), (4.5, 14.0), (8.6, 27.0), (8.4, 27.0), (4.3, 14.0)],
            36,
            0.0,
            TAU,
            0.6,
            K::DARK,
        )
    }
    let cw = 95.0;
    for x in [-260.0, -130.0, 0.0, 130.0, 260.0] {
        let k = [v(x, -cw, -cw), v(x, cw, -cw), v(x, cw, cw), v(x, -cw, cw)];
        for i in 0..4 {
            m.truss(k[i], k[(i + 1) % 4], 9.0, 20, 0.4, v(1., 0., 0.), K::ALU)
        }
    }
    for (y, z) in [(-cw, -cw), (cw, -cw), (cw, cw), (-cw, cw)] {
        m.truss(v(-260.0, y, z), v(260.0, y, z), 9.0, 56, 0.4, v(0., 0.3, 1.), K::ALU)
    }
    for i in 0..14 {
        let x = -240.0 + 37.0 * i as f64;
        let sg = if i % 2 == 0 { 1.0 } else { -1.0 };
        let p = v(x, cw * sg * 0.94, cw * 0.94);
        let d = v(0.1, -sg, -1.0).norm();
        m.block(&T::new(M::look(d, v(1., 0., 0.)), p), v(4.0, 2.0, 1.5), 0.2, K::DARK);
        m.slab(&T::new(M::look(d, v(1., 0., 0.)), p + d * 0.85), v(3.6, 1.7, 0.1), K::LAMP);
        s.spot(yp + p + d * 1.2, d, 0.75, 1.0, 5200.0, 4600.0)
    }
    arm(&mut m, &[v(60., cw - 5.0, 40.0), v(70., 60.0, 60.0), v(85., 34.0, 30.0)], 1.6);
    for i in 0..9 {
        let p = v(q.r(-250.0, 250.0), q.r(-85.0, 85.0), q.r(40.0, 90.0));
        m.block(&T::new(M::rot(q.ball(), 1.0), p), v(18.0, 12.0, 0.4), 0.05, K::HULL)
    }
    s.place(m, T::at(yp));
    for i in 0..16u64 {
        let mut cm = Mesh::new();
        if i < 4 {
            craft(&mut cm, &T::ONE, 3.6, &h, i % 2 == 0, i);
            s.place(cm, T::ONE)
        }
        let id = s.meshes.len() - 1;
        if i < 4 {
            s.inst.pop();
        }
        let id = id - (i as usize % 4).min(id);
        let _ = id;
        let p = yp + v(q.r(-700.0, 900.0), q.r(-500.0, 200.0), q.r(-300.0, 260.0));
        s.put(
            s.meshes.len() - 1 - (i as usize) % 4.min(i as usize + 1),
            T::new(M::look(q.ball(), v(1., 0., 0.)).scale(q.r(1.0, 2.5)), p),
            i,
        )
    }
    if g(o, "ferry", 1.0) > 0.0 {
        let e = v(g(o, "ex", -3500.0), g(o, "ey", 1900.0), g(o, "ez", 780.0));
        let f = (v(g(o, "lx", -650.0), g(o, "ly", 0.0), g(o, "lz", 0.0)) - e).norm();
        let x = f.cross(v(0., 0., 1.)).norm();
        let y = x.cross(f);
        let p = e + f * g(o, "fd", 120.0) + x * g(o, "fx", -46.0) + y * g(o, "fy", -24.0);
        ferry(&mut s, &T::new(M::look((f * 0.45 + x * 0.9 + y * 0.12).norm(), y), p), &h)
    }
    let mut w = Globe::new(v(-0.25, 0.95, -0.42).norm() * -3.4e7, 6.36e6, Kind::Living, 4);
    w.turn = M::rot(v(0.4, 0.7, 0.5), 2.2);
    w.towns = 0.02;
    s.far.push(Box::new(w));
    let e = v(g(o, "ex", -3500.0), g(o, "ey", 1900.0), g(o, "ez", 780.0));
    (s, cam(e, v(g(o, "lx", -650.0), g(o, "ly", 0.0), g(o, "lz", 0.0)), v(0., 0., 1.), 30.0))
}
