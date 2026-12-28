pub fn pole(o: &O) -> (Scene, Cam) {
    let r = Rec::load("pole-base");
    let b = budget(&r);
    let h = Hand { skin: K::CLOTH, hull: K::WHITE, frame: K::ALU, ..Hand::of(&r) };
    let mut s = Scene::new();
    s.dirt = 0.7;
    warm(&mut s, r.trad, 1.0);
    let mut q = R::new(r.seed, 1);
    let up = g(o, "sunup", 1.6).to_radians();
    let az = g(o, "sunaz", 160.0).to_radians();
    s.suns.push(sun(v(az.cos() * up.cos(), az.sin() * up.cos(), up.sin()), 1.0));
    let homes = [(0.0, 0.0, 0.5), (24.0, 9.0, 1.1), (-19.0, 17.0, 0.2), (8.0, 33.0, 0.9)];
    let pads = [(230.0, 300.0)];
    let road = |x: f64, y: f64| -> f64 {
        let t = clamp((y + 60.0) / 340.0, 0.0, 1.0);
        let cx = -14.0 + 20.0 * (t * 5.0).sin() + 230.0 * t * t;
        x - cx
    };
    let base = |x: f64, y: f64| -> f64 {
        let d = (x * x + y * y).sqrt();
        let mut z =
            9.0 * fbm(v(x / 420.0, y / 420.0, 0.3), 5, 0.36, 0.0, 5) + 0.9 * fbm(v(x / 28.0, y / 28.0, 0.7), 4, 0.5, 0.0, 6);
        let rim = x * 0.9 - y * 0.35 - 420.0 + 60.0 * noise(v(x / 300.0, y / 300.0, 2.0), 8);
        z -= 0.55 * (rim.max(0.0)).min(5200.0) * step(0.0, 250.0, rim) * (1.0 + 0.12 * noise(v(x / 900.0, y / 900.0, 9.0), 4));
        let far = d / 1000.0;
        let toward = (x * az.cos() + y * az.sin()) / d.max(1.0);
        let open = 1.0 - step(0.55, 0.9, toward);
        z += step(3.0, 24.0, far) * 2900.0 * open * (0.35 + fbm(v(x / 17000.0, y / 17000.0, 4.0), 6, 0.5, 0.0, 12)).max(0.0);
        z -= 0.05 * d.min(3000.0) * (1.0 - open) + 0.012 * d.min(2500.0);
        z - d * d / (2.0 * 1.7374e6)
    };
    let hf = move |x: f64, y: f64| -> f64 {
        let near = (x * x + y * y).sqrt();
        let mut z = base(x, y);
        let big = if near > 5000.0 { 4000.0 } else { 260.0 };
        let mut lev = 0.0;
        let mut keep = 0.0f64;
        for (cx, cy, _) in homes {
            let k = flat(x, y, cx, cy, 13.0);
            if k > keep {
                keep = k;
                lev = base(cx, cy)
            }
        }
        for (cx, cy) in pads {
            let k = flat(x, y, cx, cy, 34.0);
            if k > keep {
                keep = k;
                lev = base(cx, cy)
            }
        }
        let rd = road(x, y);
        let on = if y > -60.0 && y < 280.0 { 1.0 - step(2.6, 4.2, rd.abs()) } else { 0.0 };
        z = mix(z, lev, keep);
        let c = craters(x, y, big, if near < 60.0 { 0.45 } else { near * 0.01 }, 31, 0.62);
        z += c * (1.0 - keep * 0.97) * (1.0 - 0.95 * on);
        if on > 0.0 {
            for w in [-1.0, 1.0] {
                let e = (rd + 1.05 * w).abs();
                z -= 0.05 * (1.0 - step(0.16, 0.28, e)) * on * (1.0 + 0.5 * (y * 22.0).sin().signum());
            }
            z += 0.10 * step(2.5, 3.0, rd.abs()) * (1.0 - step(3.0, 3.8, rd.abs()))
        }
        z + 0.05 * fbm(v(x * 1.1, y * 1.1, 0.0), 4, 0.6, 0.0, 77) * (1.0 - 0.6 * keep)
    };
    let ez = g(o, "ex", -34.0);
    let ey = g(o, "ey", -38.0);
    let walk: [(f64, f64, f64, f64); 4] =
        [(-22.4, -21.4, -14.0, -9.0), (-20.5, -22.5, -8.0, -5.5), (-30.0, -33.0, -20.5, -22.5), (-14.0, -30.0, -6.0, -12.5)];
    let hg = hf;
    let hf = move |x: f64, y: f64| {
        let mut z = hg(x, y);
        for (i, w) in walk.iter().enumerate() {
            let (dx, dy) = (w.2 - w.0, w.3 - w.1);
            let l = (dx * dx + dy * dy).sqrt();
            let (ux, uy) = (dx / l, dy / l);
            let (px, py) = (x - w.0, y - w.1);
            let a = px * ux + py * uy;
            let b = -px * uy + py * ux + 0.25 * (a * 0.7 + i as f64).sin();
            if a > 0.0 && a < l && b.abs() < 0.35 {
                let st = (a / 0.42).floor();
                let sd = if st as i64 & 1 == 0 { 0.13 } else { -0.13 };
                let (e, c) = ((a / 0.42 - st - 0.5) * 0.42 / 0.17, (b - sd) / 0.075);
                let q = e * e + c * c;
                if q < 1.0 {
                    z -= 0.05 * (1.0 - q * q)
                } else if q < 2.4 {
                    z += 0.012 * (2.4 - q)
                }
            }
        }
        z
    };
    let (vx, vy) = (g(o, "lx", 4.0) - ez, g(o, "ly", 12.0) - ey);
    let va = vy.atan2(vx);
    let kn = move |x: f64, y: f64| {
        if pads.iter().any(|p| ((x - p.0).powi(2) + (y - p.1).powi(2)).sqrt() < 26.0) {
            K::SINTER
        } else {
            K::REGO
        }
    };
    s.place(net(ez, ey, 1.2, 9e4, 700, va + 0.62, va + TAU - 0.62, 700, &hf, &kn), T::ONE);
    let gnd = net(ez, ey, 1.2, 9e4, 1500, va - 0.62, va + 0.62, 1200, &hf, &move |x, y| {
        if pads.iter().any(|p| ((x - p.0).powi(2) + (y - p.1).powi(2)).sqrt() < 26.0) {
            K::SINTER
        } else {
            K::REGO
        }
    });
    s.place(gnd, T::ONE);
    let st: Vec<usize> = (0..5).map(|i| s.mesh(stone(i + 1, K::REGO))).collect();
    for i in 0..9000u64 {
        let a = va + q.r(-0.7, 0.7);
        let d = 1.6 + 26.0 * q.u() * q.u();
        let (x, y) = (ez + d * a.cos(), ey + d * a.sin());
        let sz = 0.012 * (1.0 / q.u().max(0.004)).powf(0.55);
        s.put(st[q.i(5)], T::new(M::rot(q.ball(), q.r(0., 6.)).scale(sz), v(x, y, hf(x, y) - sz * 0.05)), i)
    }
    for i in 0..4200u64 {
        let a = q.r(0.0, TAU);
        let d = 4.0 * (600.0f64 / 4.0).powf(q.u());
        let (x, y) = (ez + d * a.cos(), ey + d * a.sin());
        if homes.iter().any(|c| flat(x, y, c.0, c.1, 11.0) > 0.0) || (road(x, y).abs() < 3.5 && y > -60.0) {
            continue;
        }
        let sz = 0.10 * (1.0 / q.u().max(0.002)).powf(0.42).min(14.0) * (1.0 + d / 200.0);
        s.put(st[q.i(5)], T::new(M::rot(q.ball(), q.r(0., 6.)).scale(sz), v(x, y, hf(x, y) - sz * 0.10)), i)
    }
    for (n, &(x, y, a)) in homes.iter().enumerate() {
        let z = base(x, y);
        let t = T::new(M::rot(v(0., 0., 1.), a), v(x, y, z));
        let mut m = Mesh::new();
        let (rr, l) = (r.piece * 0.5, 17.0 - 2.0 * n as f64 % 5.0);
        let cover = 2.6;
        let ns = 46;
        let nl = 40;
        let at = |i: usize, j: usize| {
            let a = PI * i as f64 / ns as f64;
            let y = -l * 0.5 + l * j as f64 / nl as f64;
            let e = 1.0 - 0.10 * step(0.75, 1.0, (2.0 * j as f64 / nl as f64 - 1.0).abs());
            let rad =
                (rr + cover * (1.0 + 0.75 * a.cos().abs().powi(2))) * e * (1.0 + 0.012 * noise(v(a * 4.0, y * 0.7, n as f64), 3));
            v(rad * a.cos(), y, rad * a.sin() * 0.93 - 0.3)
        };
        for i in 0..ns {
            for j in 0..nl {
                let p = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)];
                let nn = [(i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)].map(|(i, _)| {
                    let a = PI * i as f64 / ns as f64;
                    v(a.cos(), 0., a.sin())
                });
                let u = |i: usize, j: usize| (l * j as f64 / nl as f64, i as f64 / ns as f64 * PI * (rr + cover));
                m.quadn(p, nn, [u(i, j), u(i, j + 1), u(i + 1, j + 1), u(i + 1, j)], K::SINTER)
            }
        }
        for e in [-1.0, 1.0] {
            let y0 = e * (l * 0.5 - 0.9);
            let ring: Vec<V> = (0..=ns)
                .map(|i| {
                    let p = at(i, if e < 0.0 { 0 } else { nl });
                    v(p.0, y0, p.2)
                })
                .collect();
            for i in 0..ns {
                m.tri(v(0., y0, 0.5), ring[i], ring[i + 1], None, K::SINTER)
            }
            let bt = T::new(M::look(v(0., e, 0.), v(0., 0., 1.)), v(0., y0 + e * 0.1, 1.95));
            if e < 0.0 {
                m.turned(&bt, &[(1.75, -0.4), (1.75, 1.2), (1.62, 1.25)], 40, 0.0, TAU, 0.3, h.hull);
                port(&mut m, &T::new(bt.m, bt.ap(v(0., 0., 1.25))), 1.15, &h, false);
                for sg in [-1.0, 1.0] {
                    rail(&mut m, &T::ONE, v(sg * 1.45, y0 - 1.6, 1.0), v(sg * 1.45, y0 - 1.6, 2.6), v(0., -1., 0.), &h)
                }
                for i in 0..5 {
                    m.block(&T::at(v(0., y0 - 1.7 - 0.32 * i as f64, 0.55 - 0.13 * i as f64)), v(2.2, 0.34, 0.05), 0.01, K::ALU)
                }
                for sg in [-1.0, 1.0] {
                    m.rod(v(sg * 1.15, y0 - 1.4, 0.4), v(sg * 1.15, y0 - 1.4, 1.75), 0.03, 6, h.rail);
                    m.rod(v(sg * 1.15, y0 - 3.2, 0.0), v(sg * 1.15, y0 - 3.2, 1.05), 0.03, 6, h.rail);
                    m.rod(v(sg * 1.15, y0 - 1.4, 1.75), v(sg * 1.15, y0 - 3.2, 1.05), 0.03, 6, h.rail)
                }
                m.block(&T::at(v(0., y0 - 1.3, 4.05)), v(0.5, 0.25, 0.14), 0.03, K::DARK);
                m.slab(&T::at(v(0., y0 - 1.32, 3.965)), v(0.42, 0.2, 0.02), K::LAMP);
                let lp = t.ap(v(0., y0 - 1.32, 3.9));
                s.spot(lp, t.m.ap(v(0., -0.5, -1.0)), 1.05, 0.12, 9.0, 4300.0)
            } else {
                for x in [-1.3, 1.3] {
                    window(&mut m, &T::new(bt.m, bt.ap(v(0., x, 0.3))), 0.55, 2.3)
                }
            }
        }
        for i in 0..3 {
            let x = -2.0 + 2.0 * i as f64;
            m.rod(v(x, 1.0, rr + cover - 0.8), v(x, 1.0, rr + cover + 0.9), 0.10, 10, K::WHITE);
            m.turned(&T::at(v(x, 1.0, rr + cover + 0.9)), &[(0.20, -0.08), (0.2, 0.05), (0.0, 0.12)], 14, 0.0, TAU, 0.4, K::ALU)
        }
        s.place(m, t)
    }
    let sa = v(az.cos(), az.sin(), 0.0);
    let each: f64 = 8.0 * 26.0;
    let nm = (b.collect / each).round() as usize;
    let mut mast = Mesh::new();
    mast.truss(v(0., 0., 0.), v(0., 0., 9.0), 1.0, 9, 0.035, v(0., 1., 0.), K::ALU);
    mast.rod(v(0., 0., 8.8), v(0., 0., 9.6), 0.5, 18, K::WHITE);
    for i in 0..3 {
        let a = TAU * i as f64 / 3.0 + 0.4;
        let c = v(a.cos(), a.sin(), 0.);
        mast.rod(v(0., 0., 3.0), c * 4.2 + v(0., 0., 0.1), 0.06, 8, K::ALU);
        mast.turned(&T::at(c * 4.2), &[(0.55, -0.1), (0.5, 0.08), (0.0, 0.12)], 16, 0.0, TAU, 0.4, K::ALU);
        mast.tube(v(0., 0., 8.8), c * 9.0 + v(0., 0., -0.2), 0.012, 5, K::STEEL)
    }
    let mast = s.mesh(mast);
    let mut wm = Mesh::new();
    wing(&mut wm, &T::ONE, each, 8.7, &mut q);
    let wm = s.mesh(wm);
    let face = M(v(-sa.1, sa.0, 0.0) * -1.0, sa * -1.0, v(0., 0., 1.));
    let face = M(face.0, face.2.cross(face.0), face.2);
    for i in 0..nm {
        let row = i / 7;
        let along = v(-sa.1, sa.0, 0.0);
        let p = along * ((i % 7) as f64 * 21.0 - 40.0 + 6.0 * (row % 2) as f64)
            + sa * (-62.0 - 90.0 * row as f64)
            + v(g(o, "mx", 10.0), g(o, "my", 40.0), 0.);
        let z = hf(p.0, p.1);
        s.put(mast, T::at(v(p.0, p.1, z)), i as u64);
        s.put(wm, T::new(face.mul(&M::rot(v(0., 0., 1.), q.r(-0.04, 0.04))), v(p.0, p.1, z + 9.8)), i as u64 + 50)
    }
    let mut plant = Mesh::new();
    let each = b.radiate / 8.0;
    for i in 0..8 {
        let t = T::new(M::look(v(0., 0., 1.), v(0., 1., 0.)), v(6.0 * i as f64, 0.0, 1.5));
        let t = T::new(t.m.mul(&M::rot(v(0., 0., 1.), 0.0)), t.p);
        radiator(&mut plant, &t, each / 4.0, 8.8, false);
        for y in [-3.5, 3.5] {
            plant.rod(v(6.0 * i as f64, y, -0.5), v(6.0 * i as f64, y, 1.5), 0.09, 8, K::ALU)
        }
    }
    for y in [-4.0, 4.0] {
        plant.rod(v(-3.0, y, 0.7), v(45.0, y, 0.7), 0.11, 10, K::FOIL)
    }
    for i in 0..5 {
        tank(
            &mut plant,
            &T::at(v(-9.0 - 5.2 * (i / 2) as f64, -3.0 + 6.0 * (i % 2) as f64, 0.8)),
            2.1,
            7.0,
            if i % 3 == 0 { K::FOIL } else { K::WHITE },
        );
        for a in 0..3 {
            let c = v((TAU * a as f64 / 3.0).cos(), (TAU * a as f64 / 3.0).sin(), 0.);
            let b = v(-9.0 - 5.2 * (i / 2) as f64, -3.0 + 6.0 * (i % 2) as f64, 0.);
            plant.rod(b + c * 1.7 + v(0., 0., -0.4), b + c * 1.7 + v(0., 0., 1.6), 0.08, 8, K::ALU)
        }
    }
    let pp = v(62.0, 40.0, 0.0);
    let pr = M::rot(v(0., 0., 1.), az - PI * 0.5 + PI * 0.5);
    let pz = hf(pp.0, pp.1);
    s.place(plant, T::new(pr, v(pp.0, pp.1, pz)));
    let rv = v(-14.0, -14.0, 0.0);
    let mut m = Mesh::new();
    m.turned(
        &T::new(M::look(v(0., 1., 0.), v(1., 0., 0.)), v(0., -2.2, 1.75)),
        &[(0.0, -0.4), (0.7, -0.35), (1.15, 0.0), (1.15, 3.6), (0.9, 4.1), (0.0, 4.3)],
        40,
        0.0,
        TAU,
        0.6,
        K::WHITE,
    );
    m.turned(
        &T::new(M::look(v(0., 1., 0.25), v(1., 0., 0.)), v(0., 1.35, 2.2)),
        &[(0.72, 0.42), (0.0, 0.62)],
        28,
        0.0,
        TAU,
        0.6,
        K::GLASS,
    );
    m.block(&T::at(v(0., 0., 0.75)), v(1.9, 4.4, 0.25), 0.05, K::ALU);
    for x in [-1.15, 1.15] {
        for y in [-1.8, 0.0, 1.8] {
            let c = v(x, y, 0.48);
            m.turned(
                &T::new(M::look(v(1., 0., 0.), v(0., 1., 0.)), c - v(0.17, 0., 0.)),
                &[(0.18, 0.05), (0.40, 0.0), (0.48, 0.03), (0.48, 0.31), (0.40, 0.34), (0.18, 0.29)],
                40,
                0.0,
                TAU,
                0.4,
                K::STEEL,
            );
            for i in 0..20 {
                let a = TAU * i as f64 / 20.0;
                let d = v(0., a.cos(), a.sin());
                m.beam(c + d * 0.485 - v(0.16, 0., 0.), c + d * 0.485 + v(0.16, 0., 0.), 0.03, 0.02, d, K::ALU)
            }
            m.beam(c, v(x * 0.6, y * 0.9, 0.8), 0.09, 0.07, v(0., 0., 1.), K::ALU)
        }
    }
    for x in [-0.7, 0.7] {
        m.rod(v(x, 2.35, 1.0), v(x, 2.5, 1.0), 0.10, 14, K::LAMP)
    }
    m.rod(v(0.8, -1.8, 2.8), v(0.8, -1.8, 4.2), 0.02, 6, K::STEEL);
    for sg in [-1.0, 1.0] {
        for (y, z) in [(-0.2, 1.15), (1.1, 1.15), (-1.5, 1.15)] {
            rail(&mut m, &T::ONE, v(sg * 1.05, y, z + 0.25), v(sg * 1.05, y + 0.7, z + 0.25), v(sg, 0., 0.), &h)
        }
        let wt = T::new(M::look(v(sg, 0., 0.25), v(0., 0., 1.)), v(sg * 1.10, 0.75, 2.05));
        window(&mut m, &wt, 0.24, 2.6);
        let dt = T::new(M::look(v(sg, 0., 0.02), v(0., 0., 1.)), v(sg * 1.16, -0.75, 1.75));
        m.block(&dt, v(1.25, 0.85, 0.06), 0.03, K::ALU);
        m.block(&T::new(dt.m, dt.ap(v(0., 0., 0.04))), v(1.05, 0.68, 0.05), 0.03, K::WHITE);
        rail(&mut m, &dt, v(-0.35, 0.36, 0.06), v(0.25, 0.36, 0.06), v(0., 0., 1.), &h);
        for y in [-1.9, 1.6] {
            m.block(&T::at(v(sg * 1.12, y, 1.02)), v(0.35, 0.7, 0.45), 0.04, K::ALU)
        }
        m.beam(v(sg * 1.2, -2.2, 0.98), v(sg * 1.2, 2.2, 0.98), 0.09, 0.22, v(0., 0., 1.), K::ALU);
        for y in [-1.8, 0.0, 1.8] {
            m.turned(
                &T::new(M::look(v(1., 0., 0.), v(0., 0., 1.)), v(sg * 1.15 - 0.22, y, 0.48)),
                &[(0.56, 0.0), (0.56, 0.44)],
                14,
                0.45,
                PI - 0.45 - 0.0,
                0.3,
                K::ALU,
            )
        }
    }
    for i in 0..3 {
        let y = -1.5 + 1.1 * i as f64;
        m.block(&T::at(v(0., y, 2.98)), v(1.3, 0.9, 0.05), 0.01, K::RAD)
    }
    m.block(&T::at(v(-0.6, -2.0, 2.95)), v(0.6, 0.5, 0.3), 0.04, K::CLOTH);
    m.block(&T::at(v(0.0, -2.75, 1.7)), v(1.2, 0.3, 1.2), 0.06, K::CLOTH);
    dish(&mut m, &T::new(M::look(v(0.3, 1.0, 0.15), v(0., 0., 1.)), v(-0.7, -1.4, 3.5)), 0.3);
    m.rod(v(-0.7, -1.4, 2.8), v(-0.7, -1.4, 3.4), 0.03, 7, K::ALU);
    for x in [-0.95, 0.95] {
        m.rod(v(x, 2.0, 2.6), v(x, 2.15, 2.6), 0.09, 12, K::LAMP)
    }
    let ra = g(o, "rover", 0.35);
    let t = T::new(M::rot(v(0., 0., 1.), ra), v(rv.0, rv.1, hf(rv.0, rv.1)));
    for x in [-0.7, 0.7] {
        s.spot(t.ap(v(x, 2.55, 1.0)), t.m.ap(v(0.0, 1.0, -0.12)), 0.45, 0.08, 6.0, 5200.0)
    }
    s.place(m, t);
    for (i, (x, y, a)) in [(-20.5, -22.5, 2.2), (-25.6, -20.2, 4.4), (-6.0, -12.5, 0.6)].into_iter().enumerate() {
        let mut m = Mesh::new();
        suited(&mut m, &T::ONE, i as u64 + 3);
        s.place(m, T::new(M::rot(v(0., 0., 1.), a), v(x, y, hf(x, y))))
    }
    let mut m = Mesh::new();
    for i in 0..14 {
        let (x, y) = (-9.0 + q.r(-4.0, 4.0), -4.0 + q.r(-7.0, 1.0));
        let sz = v(q.r(0.6, 1.6), q.r(0.6, 1.2), q.r(0.5, 1.1));
        bx(&mut m, &T::new(M::rot(v(0., 0., 1.), q.r(0., 3.)), v(x, y, hf(x, y) + sz.2 * 0.5)), sz, &mut q, &h);
        let _ = i;
    }
    let mut p = vec![];
    for i in 0..120 {
        let t = i as f64 / 119.0;
        let (x, y) = (mix(-4.0, 60.0, t) + 1.5 * (t * 23.0).sin(), mix(7.0, 38.0, t) + 1.1 * (t * 31.0).cos());
        p.push(v(x, y, hf(x, y) + 0.04))
    }
    m.sweep(&p, 0.045, 6, K::CLOTH);
    s.place(m, T::ONE);
    let mut m = Mesh::new();
    let (px, py) = pads[0];
    m.turned(
        &T::at(v(0., 0., 3.0)),
        &[(3.4, 0.0), (3.6, 0.5), (3.6, 15.0), (2.6, 21.0), (1.2, 24.0), (0.0, 24.8)],
        48,
        0.0,
        TAU,
        0.6,
        K::STEEL,
    );
    for i in 0..4 {
        let a = PI * 0.5 * i as f64 + 0.5;
        let c = v(a.cos(), a.sin(), 0.);
        m.rod(c * 3.5 + v(0., 0., 5.5), c * 7.0 + v(0., 0., 0.5), 0.22, 10, K::ALU);
        m.rod(c * 3.5 + v(0., 0., 3.2), c * 7.0 + v(0., 0., 0.5), 0.13, 8, K::ALU);
        m.turned(&T::at(c * 7.0), &[(1.1, 0.0), (1.0, 0.25), (0.2, 0.5)], 20, 0.0, TAU, 0.4, K::ALU);
        m.cone(c * 1.5 + v(0., 0., 3.0), c * 1.5 + v(0., 0., 1.5), 0.35, 0.85, 24, false, K::DARK)
    }
    s.place(m, T::at(v(px, py, hf(px, py))));
    let mut e = Globe::new(v(0.30, 1.0, 0.115).norm() * 3.84e8, 6.371e6, Kind::Living, 4);
    e.turn = M::rot(v(1., 0.2, 0.), 1.2);
    s.far.push(Box::new(e));
    let eye = v(ez, ey, hf(ez, ey) + g(o, "eh", 1.9));
    (s, cam(eye, v(g(o, "lx", 4.0), g(o, "ly", 12.0), hf(0., 0.) + g(o, "lz", 4.5)), v(0., 0., 1.), 32.0))
}
