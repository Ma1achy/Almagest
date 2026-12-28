pub fn stand(o: &O) -> Result<(Scene, Cam), crate::request::Fault> {
    let id = o.get("id").cloned().unwrap_or("comes-back".into());
    let c = try_make(&id, &changes(o))?;
    let ruin = g(o, "ruin", 0.0);
    let mut s = Scene::new();
    let (se, sa) = (g(o, "sunup", 9.0).to_radians(), g(o, "sunaz", -110.0).to_radians());
    let sd = v(se.cos() * sa.sin(), se.cos() * sa.cos(), se.sin());
    s.suns.push(sun(sd, 1.0));
    sky(&mut s, 0.0, g(o, "cloud", 0.4), 4, g(o, "turn", 1.3));
    let seed = g(o, "land", 23.0) as u32;
    let dunes = g(o, "dunes", 0.0);
    let scale = c.tall;
    let h = move |x: f64, y: f64| {
        let r = (x * x + y * y).sqrt();
        let far = step(20.0, 200.0, r);
        if dunes > 0.0 {
            let a = x * 0.8 + y * 0.45 + 26.0 * fbm(v(x / 170.0, y / 170.0, 1.0), 4, 0.5, 0.0, seed);
            let u = (a / 62.0).rem_euclid(1.0);
            let d = if u < 0.72 { u / 0.72 } else { (1.0 - u) / 0.28 };
            dunes * (d * d * (3.0 - 2.0 * d) * (0.35 + 0.65 * far) + 0.25 * noise(v(x / 40.0, y / 40.0, 3.0), seed))
                + 0.012 * (a * 4.2 + 2.0 * noise(v(x * 0.5, y * 0.5, 0.0), 9)).sin()
        } else {
            0.25 * noise(v(x / 30.0, y / 30.0, 1.0), seed)
                + 26.0 * step(400.0, 4000.0, r) * (0.5 + noise(v(x / 1900.0, y / 1900.0, 2.0), seed))
        }
    };
    let pad_ = ruin <= 0.0 && dunes <= 0.0;
    let k = move |x: f64, y: f64| {
        let r = (x * x + y * y).sqrt();
        if dunes > 0.0 {
            K::DUNE
        } else if pad_ && r < 43.0 {
            K::CONC
        } else if pad_ && r < 47.0 {
            K::ROAD
        } else if fbm(v(x / 25.0, y / 25.0, 7.0), 4, 0.6, 0.0, seed + 9) > 0.22 {
            K::LEAF
        } else {
            K::GRASS
        }
    };
    let h1 = move |x: f64, y: f64| if pad_ { h(x, y) * step(44.0, 70.0, (x * x + y * y).sqrt()) } else { h(x, y) };
    s.place(land::net(0.0, 0.0, 0.5, 5.0e4, 620, 0.0, TAU, 1300, &h1, &k), T::ONE);
    if ruin <= 0.0 {
        let foot = c
            .pieces
            .iter()
            .filter(|p| p.name == "stage0")
            .flat_map(|p| p.m.t.iter())
            .flat_map(|t| t.p.iter())
            .map(|p| p[2] as f64)
            .fold(1e9, f64::min);
        let only = o.get("only").cloned();
        c.put(&mut s, &T::at(v(0., 0., -foot + 0.02)), &|n| only.as_ref().map_or(true, |q| q.split('+').any(|a| a == n)));
        let mut m = Mesh::new();
        m.turned(&tt(v(0., 0., 0.012)), &[(25.0, 0.0), (25.8, 0.0)], 90, 0.0, TAU, 0.3, K::PAINT);
        s.place(m, T::ONE)
    } else {
        let mut q = R::new(g(o, "seed", 4.0) as u64, 8);
        let mut x = -scale * 0.35;
        for p in &c.pieces {
            if ["escape", "adapter"].contains(&p.name.as_str()) {
                continue;
            }
            let (mut lo, mut hi) = (V::all(1e9), V::all(-1e9));
            for t in &p.m.t {
                for a in t.p {
                    lo = v(lo.0.min(a[0] as f64), lo.1.min(a[1] as f64), lo.2.min(a[2] as f64));
                    hi = v(hi.0.max(a[0] as f64), hi.1.max(a[1] as f64), hi.2.max(a[2] as f64))
                }
            }
            let l = hi.2 - lo.2;
            let r = hi.0.max(hi.1);
            let mut m = Mesh::new();
            let hole = q.r(0.0, TAU);
            let cut = lo.2 + l * q.r(0.4, 0.8);
            let n = p.m.t.len();
            for t in p.m.t.iter() {
                let c0 = v(
                    (t.p[0][0] + t.p[1][0] + t.p[2][0]) as f64 / 3.0,
                    (t.p[0][1] + t.p[1][1] + t.p[2][1]) as f64 / 3.0,
                    (t.p[0][2] + t.p[1][2] + t.p[2][2]) as f64 / 3.0,
                );
                let e = fbm(v(c0.0, c0.1, c0.2) * (1.3 / r.max(0.5)), 5, 0.6, 0.0, 33);
                let a = c0.1.atan2(c0.0);
                let open = (a - hole).cos() > 0.86 - 0.5 * ruin * (e + 0.1);
                if open && (c0.2 - cut).abs() < l * 0.35 * ruin {
                    continue;
                }
                if e > 0.75 - 0.45 * ruin {
                    continue;
                }
                let bend = |p: [f32; 3]| {
                    let q = v(p[0] as f64, p[1] as f64, p[2] as f64);
                    let d = 1.0 - 0.10 * ruin * (1.0 + noise(q * (0.9 / r.max(0.5)), 12));
                    [(q.0 * d) as f32, (q.1 * (d - 0.06 * ruin)) as f32, p[2]]
                };
                let mut t2 = *t;
                t2.p = t.p.map(bend);
                m.t.push(t2)
            }
            let _ = n;
            let shell = p.name.starts_with("stage") || p.name.starts_with("inter");
            if shell {
                let rs = r * 0.955;
                let nf = (l / (0.9 + r * 0.25)).max(2.0) as usize;
                for f in 0..=nf {
                    let z = lo.2 + l * 0.12 + (l * 0.86) * f as f64 / nf as f64;
                    let gone = q.r(0.0, TAU);
                    let span = TAU * q.r(0.55, 0.98);
                    m.turned(
                        &T::ONE,
                        &[(rs, z - 0.05), (rs * 0.95, z - 0.05), (rs * 0.95, z + 0.05), (rs, z + 0.05)],
                        40,
                        gone,
                        gone + span,
                        0.3,
                        K::RIBG,
                    )
                }
                for f in 0..26 {
                    let a = TAU * f as f64 / 26.0;
                    let z0 = lo.2 + l * q.r(0.1, 0.4);
                    let z1 = z0 + l * q.r(0.2, 0.55);
                    m.beam(
                        round(a) * rs + v(0., 0., z0),
                        round(a + q.r(-0.03, 0.03)) * (rs * q.r(0.92, 1.0)) + v(0., 0., z1.min(hi.2)),
                        0.07,
                        0.05,
                        round(a),
                        K::RIBG,
                    )
                }
                for _ in 0..34 {
                    let (dx, dy) = (x + q.r(-0.3, 1.3) * l, q.n() * r * 3.0);
                    let z = q.r(0.2, 1.5);
                    let mut b = Mesh::new();
                    let g: Vec<Vec<V>> = (0..=5)
                        .map(|i| {
                            (0..=5)
                                .map(|e| {
                                    let (u, w) = (i as f64 / 5.0 - 0.5, e as f64 / 5.0 - 0.5);
                                    v(u * z * 1.6, w * z, 0.35 * z * u * u + 0.12 * z * noise(v(u * 3.0, w * 3.0, dx), 3))
                                })
                                .collect()
                        })
                        .collect();
                    let sd = q.0 as u32;
                    loft(&mut b, &T::ONE, &g, false, 0.8, &|i, e| {
                        if noise(v(i as f64 * 0.8, e as f64 * 0.8, 0.5), sd) > 0.18 {
                            None
                        } else {
                            Some(if sd & 1 == 0 { K::PAINT } else { K::ALU })
                        }
                    });
                    let mut cc = Craft::default();
                    cc.piece("scrap", b, Wear { age: 0.7, ..CLEAN });
                    cc.put(&mut s, &T::new(M::rot(q.ball(), q.r(0.0, 1.0)), v(dx, dy, h(dx, dy) + z * 0.08)), &|_| true)
                }
            }
            let mut cc = Craft::default();
            cc.piece(&p.name, m, Wear { age: g(o, "age", 0.8), soot: 0.3, sz: (lo.2, hi.2), ..CLEAN });
            let yaw = q.r(-0.5, 0.5);
            let d = v(yaw.cos(), yaw.sin(), 0.0);
            let y = q.r(-1.0, 1.0) * r * 2.4;
            let at = v(x, y, h(x + l * 0.5 * d.0, y + l * 0.5 * d.1) + r * (0.95 - 0.55 * ruin));
            let m = M::look((d + v(0., 0., q.r(-0.05, 0.08))).norm(), v(0., 0., 1.)).mul(&M::rot(v(0., 0., 1.), q.r(0.0, TAU)));
            cc.put(&mut s, &T::new(m, at - m.ap(v(0., 0., lo.2))), &|_| true);
            x += l * 0.86 + r * q.r(0.2, 1.3)
        }
    }
    if g(o, "people", 1.0) > 0.0 {
        let mut m = Mesh::new();
        parts::suited(&mut m, &T::ONE, 3);
        let (x, y) = (g(o, "px", 6.0), g(o, "py", -12.0));
        s.place(m, T::new(M::rot(v(0., 0., 1.), 0.5), v(x, y, h1(x, y))))
    }
    let (ex, ey) = (g(o, "ex", 22.0), g(o, "ey", -48.0));
    Ok((
        s,
        cam(
            v(ex, ey, h1(ex, ey) + g(o, "eye", 1.7)),
            v(g(o, "lx", 0.0), g(o, "ly", 0.0), g(o, "lz", scale * 0.4)),
            v(0., 0., 1.),
            g(o, "lens", 30.0),
        ),
    ))
}
