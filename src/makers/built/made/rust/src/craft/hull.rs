pub fn ship(j: &J, r: &Rec) -> Craft {
    let y = j.n("craft.level", j.n("when", 2050.0));
    let mut c = Craft { id: r.id.clone(), ..Default::default() };
    let st = style(j, r, y.min(2020.0));
    let hd = Hand::of(r);
    let d = j.s("craft.drive", "nuclear");
    if d == "sail" || d == "beam" {
        return sail(j, r, &st, &hd);
    }
    if d == "bent" {
        return bent(j, r, &st, &hd);
    }
    let s = work(j, r);
    let native = st.join == "bolt" || st.join == "weld";
    let (_, _, _, rho) = drive(&d, y);
    let mut m = Mesh::new();
    let w = j.n("craft.beam", 0.35 * pow3(s.start / 1.0e3) * 0.55 + 0.6);
    let mut z;
    let mut rs;
    let glow = if s.tcool > 750.0 {
        K::GLOWRAD
    } else if native {
        K::RAD
    } else {
        K::HOTRAD
    };
    let done = j.n("state.done", 1.0);
    let done_at = |x: f64| done >= x;
    match d.as_str() {
        "nuclear" => {
            let n = even((s.push / 1.1e5).max(1.0), st.sym).min(7);
            let (re, rt) = bell(s.push / n as f64, 7e6, 220.0);
            let e = spots(n, re * 1.15, re * packs(n) * 1.3);
            let mut h = 0.0f64;
            for p in &e {
                h = h.max(engine(&mut m, &tt(*p), re, rt, Burn::Nuclear, y, &st, r.seed));
                c.fires.push(Fire {
                    p: *p,
                    dir: v(0., 0., -1.),
                    re,
                    burn: Burn::Nuclear,
                    thrust: s.push / n as f64,
                    piece: 0,
                    stage: 0,
                    eps: 220.0,
                    pc: 7e6,
                    small: false,
                })
            }
            rs = re * packs(n) * 1.15;
            m.turned(
                &T::ONE,
                &[(0.0, h), (rs, h), (rs * 1.06, h + 0.2 * rs), (rs * 1.06, h + 0.42 * rs), (0.0, h + 0.45 * rs)],
                64,
                0.0,
                TAU,
                0.4,
                K::DARK,
            );
            z = h + 0.45 * rs
        }
        "pulse" => {
            let rp = (s.start / 9000.0).sqrt().max(5.0) * 0.55;
            m.turned(
                &T::ONE,
                &[
                    (0.0, 0.30 * rp),
                    (rp * 0.5, 0.27 * rp),
                    (rp * 0.96, 0.10 * rp),
                    (rp, 0.05 * rp),
                    (rp, 0.0),
                    (rp * 0.6, 0.03 * rp),
                    (0.0, 0.08 * rp),
                ],
                120,
                0.0,
                TAU,
                0.5,
                K::STEEL,
            );
            let mut zz = 0.36 * rp;
            for i in 0..4 {
                let rr = rp * (0.62 - 0.02 * i as f64);
                m.torus(&tt(v(0., 0., zz)), rr, rp * 0.13, 96, 20, K::RUBBER);
                m.turned(
                    &T::ONE,
                    &[(rr, zz + rp * 0.09), (rr * 0.8, zz + rp * 0.11), (rr, zz + rp * 0.13)],
                    96,
                    0.0,
                    TAU,
                    0.3,
                    K::STEEL,
                );
                zz += rp * 0.22
            }
            m.turned(
                &T::ONE,
                &[(0.0, zz), (rp * 0.75, zz), (rp * 0.75, zz + 0.10 * rp), (0.0, zz + 0.12 * rp)],
                96,
                0.0,
                TAU,
                0.4,
                K::HULL,
            );
            zz += 0.1 * rp;
            let np = st.sym.max(3) * 2;
            let lp = rp * 1.5;
            for i in 0..np {
                let a = TAU * i as f64 / np as f64;
                let q = round(a) * (rp * 0.56);
                m.rod(q + v(0., 0., zz), q + v(0., 0., zz + lp * 0.62), rp * 0.045, 20, K::PIPE);
                m.rod(q + v(0., 0., zz + lp * 0.45), q + v(0., 0., zz + lp), rp * 0.075, 24, K::WHITE)
            }
            m.rod(v(0., 0., zz - 0.4 * rp), v(0., 0., zz + lp), rp * 0.12, 32, K::HULL);
            rs = rp * 0.8;
            z = zz + lp;
            m.turned(&T::ONE, &[(0.0, z), (rs, z), (rs, z + 0.18 * rs), (0.0, z + 0.2 * rs)], 96, 0.0, TAU, 0.4, K::DARK);
            z += 0.2 * rs;
            c.fires.push(Fire {
                p: v(0., 0., -rp * 3.0),
                dir: v(0., 0., -1.),
                re: rp * 0.4,
                burn: Burn::Pulse,
                thrust: s.push,
                piece: 0,
                stage: 0,
                eps: 1.0,
                pc: 1.0,
                small: false,
            })
        }
        "fusion" => {
            let rr = (3.0 * pow3(s.jet / 1e9) * if y > 2180.0 { 0.16 } else { 0.55 }).max(4.0) * j.n("craft.mouth", 1.0);
            let l = rr * 2.0;
            magnets(&mut m, 0.0, rr, l, 7, &st);
            c.fires.push(Fire {
                p: v(0., 0., l * 0.15),
                dir: v(0., 0., -1.),
                re: rr * 0.62,
                burn: Burn::Fusion,
                thrust: s.push,
                piece: 0,
                stage: 0,
                eps: 1.0,
                pc: 1.0,
                small: false,
            });
            let zr = l + rr * 0.5;
            m.torus(&tt(v(0., 0., zr)), rr * 0.36, rr * 0.27, 72, 28, if native { K::STEEL } else { st.skirt });
            for i in 0..16 {
                let a = TAU * i as f64 / 16.0;
                let b = T::new(M::look(v(-a.sin(), a.cos(), 0.0), v(0., 0., 1.)), round(a) * (rr * 0.36) + v(0., 0., zr));
                m.torus(&b, rr * 0.32, rr * 0.035, 36, 8, K::BRASS)
            }
            for i in 0..st.sym * 2 {
                let a = TAU * (i as f64 + 0.5) / (st.sym * 2) as f64;
                let q = round(a) * (rr * 0.75);
                m.block(
                    &face(q + v(0., 0., zr + rr * 0.2), v(0., 0., 1.), round(a)),
                    v(rr * 0.22, rr * 0.16, rr * 0.7),
                    rr * 0.02,
                    K::WHITE,
                );
                m.sweep(
                    &[
                        q + v(0., 0., zr - rr * 0.1),
                        round(a) * (rr * 0.72) + v(0., 0., zr - rr * 0.35),
                        round(a) * (rr * 0.45) + v(0., 0., l + rr * 0.05),
                    ],
                    rr * 0.03,
                    10,
                    K::BRASS,
                )
            }
            rs = rr * 0.85;
            z = zr + rr * 0.75;
            m.turned(
                &T::ONE,
                &[(0.0, z), (rs, z), (rs * 1.05, z + 0.12 * rs), (rs * 1.05, z + 0.3 * rs), (0.0, z + 0.32 * rs)],
                72,
                0.0,
                TAU,
                0.4,
                K::DARK,
            );
            z += 0.32 * rs
        }
        "anti" => {
            let rr = 14.0 * pow3(s.jet / 1e15).clamp(0.5, 6.0);
            let tk = rr * 0.10;
            for (k, f) in [(0.0, 1.0), (0.5, 0.72)] {
                let t = tt(v(0., 0., rr * k));
                m.torus(&t, rr * f, tk * f, 120, 18, K::FOIL);
                for i in 0..18 {
                    let a = TAU * i as f64 / 18.0;
                    let c0 = round(a);
                    m.block(
                        &face(c0 * (rr * f) + v(0., 0., rr * k), c0, v(0., 0., 1.)),
                        v(tk * 2.4, tk * 1.1, tk * 2.4),
                        tk * 0.1,
                        K::BRASS,
                    )
                }
            }
            let zs = rr * 2.6;
            for i in 0..st.sym * 2 {
                let a = TAU * i as f64 / (st.sym * 2) as f64;
                m.rod(round(a) * rr * 1.0 + v(0., 0., tk), round(a) * (rr * 0.42) + v(0., 0., zs), tk * 0.35, 12, st.frame);
                m.rod(
                    round(a) * rr * 0.72 + v(0., 0., rr * 0.5),
                    round(a + PI / (st.sym * 2) as f64) * (rr * 0.42) + v(0., 0., zs),
                    tk * 0.18,
                    10,
                    st.frame,
                )
            }
            m.turned(
                &T::ONE,
                &[
                    (0.0, zs - rr * 0.1),
                    (rr * 0.30, zs),
                    (rr * 0.5, zs + rr * 0.35),
                    (rr * 0.5, zs + rr * 0.55),
                    (0.0, zs + rr * 0.6),
                ],
                72,
                0.0,
                TAU,
                0.4,
                K::GLOWRAD,
            );
            c.fires.push(Fire {
                p: v(0., 0., rr * 0.4),
                dir: v(0., 0., -1.),
                re: rr * 0.35,
                burn: Burn::Anti,
                thrust: s.push,
                piece: 0,
                stage: 0,
                eps: 1.0,
                pc: 1.0,
                small: false,
            });
            rs = rr * 0.5;
            z = zs + rr * 0.6
        }
        _ => {
            rs = w * 1.6;
            let nt = st.sym * 4;
            let sq = w * 2.8;
            m.block(&tt(v(0., 0., 0.5 * w)), v(sq, sq, w * 0.5), 0.1 * w, K::FOIL);
            let k = (nt as f64).sqrt().ceil() as usize;
            for i in 0..k {
                for q in 0..k {
                    let p = v((i as f64 + 0.5) / k as f64 - 0.5, (q as f64 + 0.5) / k as f64 - 0.5, 0.0) * sq * 0.9;
                    let rr = sq * 0.36 / k as f64;
                    m.turned(
                        &tt(p),
                        &[
                            (rr * 0.8, w * 0.3),
                            (rr, w * 0.1),
                            (rr, 0.0),
                            (rr * 0.86, 0.0),
                            (rr * 0.82, w * 0.2),
                            (rr * 0.3, w * 0.22),
                            (rr * 0.28, 0.02),
                            (0.0, 0.0),
                        ],
                        32,
                        0.0,
                        TAU,
                        0.4,
                        K::DARK,
                    );
                    c.fires.push(Fire {
                        p,
                        dir: v(0., 0., -1.),
                        re: rr,
                        burn: Burn::Light,
                        thrust: s.push / (k * k) as f64,
                        piece: 0,
                        stage: 0,
                        eps: 1.0,
                        pc: 1.0,
                        small: true,
                    })
                }
            }
            z = 0.8 * w
        }
    }
    let wide = if s.arm > 0.0 { s.arm * 0.5 } else { rs * 1.6 };
    let total = rs * 14.0;
    let slope = ((wide - rs) / total).clamp(0.02, 0.22);
    let z1 = z;
    let mut lr = 0.0;
    if s.cool > 1.0 && done_at(0.35) {
        let n = if native { 4.min(st.sym) } else { st.sym };
        let gap = rs * 0.4;
        lr = fins_in_shadow(&mut m, z + gap, rs * 0.85, slope, s.cool, n.max(2), &st, hot_mat(glow), 0.4, done) + gap * 1.6
    }
    let first_dry = lr.max(w * 2.0);
    z += first_dry;
    let vol = s.prop / rho / 0.96;
    let unit = j.n("craft.piece", if y > 2080.0 { 30.0 } else { 8.4 }) * 0.5;
    let k0 = st.sym.max(3);
    let ball = d == "fusion" || d == "anti" || st.join == "spun" || !native && st.join != "cast";
    let nt;
    if vol > 1.0 {
        if ball {
            let mut per = k0;
            let mut rt = pow3(vol / per as f64 / (4.0 / 3.0 * PI));
            let max = unit * 2.2;
            let mut rows = 1;
            while rt > max && rows < 12 {
                rows += 1;
                rt = pow3(vol / (per * rows) as f64 / (4.0 / 3.0 * PI))
            }
            if rows == 1 && rt < w * 1.0 {
                per = 1.max(k0 / 2)
            }
            let ro = (rt / (PI / per as f64).sin()).max(w * 0.6 + rt) * 1.03;
            nt = per * rows;
            for q in 0..rows {
                let zz = z + rt * 1.1 + q as f64 * rt * 2.12;
                for i in 0..per {
                    let a = TAU * (i as f64 + 0.5 * (q % 2) as f64) / per as f64;
                    let p = round(a) * ro + v(0., 0., zz);
                    if done >= 1.0 || i + 1 < per && done_at(0.45 + 0.35 * (q * per + i) as f64 / nt as f64) {
                        if st.join == "grown" {
                            let g: Vec<Vec<V>> = (0..=30)
                                .map(|h| {
                                    let b = PI * h as f64 / 30.0;
                                    (0..60)
                                        .map(|k| {
                                            let e = TAU * k as f64 / 60.0;
                                            round(e) * (rt * b.sin() * (1.0 + 0.05 * (5.0 * e).cos()))
                                                + v(0., 0., -rt * b.cos() * 1.08)
                                        })
                                        .collect()
                                })
                                .collect();
                            loft(&mut m, &tt(p), &g, true, 1.0, &|_, _| Some(st.tank))
                        } else {
                            m.ball(&tt(p), rt, 72, if native { K::CLOTH } else { st.tank });
                            if native {
                                let ax = round(a);
                                for q in 0..5 {
                                    let b = a + (q as f64 - 2.0) * 0.16;
                                    m.rod(
                                        p + v(b.cos(), b.sin(), 0.0) * (rt * -0.96) + v(0., 0., -rt * 0.25),
                                        p + v(b.cos(), b.sin(), 0.0) * (rt * -0.96) + v(0., 0., rt * 0.25),
                                        rt * 0.012,
                                        8,
                                        K::PIPE,
                                    )
                                }
                                let f = face(p + ax * (rt * 1.0), ax, v(0., 0., 1.));
                                parts::port(&mut m, &f, rt * 0.09, &hd, false);
                                parts::rail(&mut m, &f, v(rt * 0.14, 0., 0.), v(rt * 0.14 + hd.gap, 0., 0.), v(0., 0., 1.), &hd)
                            }
                        }
                        if done < 1.0 && i + 1 == per {
                            for g in 0..12 {
                                let a = PI * g as f64 / 12.0;
                                m.torus(&T::new(M::look(round(a), v(0., 0., 1.)), p), rt * 0.99, rt * 0.010, 60, 6, st.frame)
                            }
                            for g in 1..6 {
                                let b = PI * g as f64 / 6.0;
                                m.torus(&T::at(p + v(0., 0., rt * b.cos())), rt * b.sin() * 0.99, rt * 0.010, 60, 6, st.frame)
                            }
                        }
                        let hoop = if st.join == "grown" { 1.058 } else { 1.006 };
                        m.torus(&T::new(M::look(v(0., 0., 1.), v(1., 0., 0.)), p), rt * hoop, rt * 0.025, 72, 8, st.frame);
                        let n0 = v(0., 0., 1.).cross(round(a));
                        m.torus(&T::new(M::look(n0, v(0., 0., 1.)), p), rt * hoop, rt * 0.02, 72, 8, st.frame)
                    }
                    for sg in [-1.0, 1.0] {
                        m.rod(
                            round(a) * (w * 0.4) + v(0., 0., zz + sg * rt * 0.9),
                            p - round(a) * (rt * 0.92) + v(0., 0., sg * rt * 0.25),
                            rt * 0.035,
                            10,
                            st.frame,
                        )
                    }
                }
            }
            z += rows as f64 * rt * 2.12 + rt * 0.3;
            c.fact("tank", rt)
        } else {
            let rt = unit;
            let lt = (vol / (PI * rt * rt)).max(2.2 * rt);
            let max = rt * 6.5;
            let n1 = ((lt / max).ceil() as usize).max(1);
            let n1 = if n1 > 1 { even(n1 as f64, k0).max(3) } else { 1 };
            let lt = (lt / n1 as f64).max(1.6 * rt) + rt * 0.9;
            nt = n1;
            if n1 == 1 {
                if done_at(0.5) {
                    parts::tank(&mut m, &tt(v(0., 0., z)), rt, lt, K::CLOTH);
                }
                z += lt
            } else {
                let ring = if n1 % 2 == 1 && n1 > 3 { n1 - 1 } else { n1 };
                let ro = (rt / (PI / ring as f64).sin()).max(w * 0.75 + rt) * 1.03;
                for i in 0..n1 {
                    let mid = i == ring;
                    let a = TAU * i as f64 / ring as f64;
                    let p = if mid { v(0., 0., z + lt * 1.02) } else { round(a) * ro + v(0., 0., z) };
                    if done_at(0.45 + 0.35 * i as f64 / n1 as f64) {
                        if st.join == "cast" {
                            wall(&mut m, &tt(p), 0.0, lt, rt, rt, &st, st.tank);
                            m.turned(
                                &tt(p),
                                &[(rt, lt), (rt * 0.5, lt + rt * 0.35), (0.0, lt + rt * 0.4)],
                                48,
                                0.0,
                                TAU,
                                0.3,
                                st.tank,
                            )
                        } else {
                            parts::tank(&mut m, &tt(p), rt, lt, K::CLOTH)
                        }
                    }
                    if !mid {
                        for e in [0.2, 0.8] {
                            m.rod(
                                round(a) * (w * 0.4) + v(0., 0., z + lt * e),
                                p + v(0., 0., lt * e) - round(a) * rt * 0.95,
                                0.10 * w,
                                10,
                                st.frame,
                            );
                            for sg in [-1.0, 1.0] {
                                m.rod(
                                    round(a) * (w * 0.4) + v(0., 0., z + lt * (e + 0.06 * sg)),
                                    p + v(0., 0., lt * e) - round(a + 0.3 * sg) * rt * 0.9,
                                    0.05 * w,
                                    8,
                                    st.frame,
                                )
                            }
                        }
                    }
                }
                z += if n1 != ring { 2.05 * lt } else { lt }
            }
            c.fact("tank", rt)
        }
    } else {
        nt = 0
    }
    c.fact("tanks", nt as f64);
    let ze = z + w * 2.0;
    spine(&mut m, z1, ze, w, &st);
    z = ze;
    let len_back = z;
    if d == "electric" {
        let sun = r.sun;
        let area = (s.jet / 0.6) / (sun * r.cell);
        let ww = (area / 2.0 / 7.0).sqrt().max(3.0);
        let mut q = R::new(r.seed, 9);
        for i in 0..2 {
            let a = PI * i as f64;
            let t = T::new(M::look(round(a), v(0., 0., 1.)), round(a) * (w * 1.3) + v(0., 0., len_back - w));
            parts::wing(&mut m, &t, area * 0.5, ww, &mut q);
        }
        c.fact("cells", area)
    }
    let cargo = s.load;
    let zc = z;
    if cargo > 2e3 && j.n("need.show", 1.0) > 0.0 {
        let b = pow3(cargo / 250.0 / (st.sym as f64 * 2.0)).max(1.0);
        let rows = 2;
        for q in 0..rows {
            for i in 0..st.sym {
                let a = TAU * (i as f64 + 0.5) / st.sym as f64;
                let p = round(a) * (w * 0.55 + b * 0.62) + v(0., 0., z + b * 0.8 + q as f64 * b * 1.75);
                if done_at(0.85) {
                    if native {
                        let mut rr = R::new(r.seed + i as u64, q as u64);
                        parts::bx(&mut m, &face(p, round(a), v(0., 0., 1.)), v(b * 1.55, b * 1.15, b * 1.0), &mut rr, &hd)
                    } else {
                        m.ball(&tt(p), b * 0.62, 40, st.nose)
                    }
                }
            }
        }
        z += b * 3.6;
        spine(&mut m, zc, z, w, &st)
    }
    let apart = s.arm > 0.0 && j.n("state.apart", 0.0) > 0.0;
    let mut cabins = Mesh::new();
    let lit = c.lamps.len();
    let mut top = z;
    let mut rh = w;
    if r.crew > 0.0 && j.get("need.crew").is_some() {
        let z0 = z;
        let (a, b) = if done_at(0.8) {
            if apart {
                home(&mut c, &mut cabins, z + w * 0.4, j, r, &s, &st, &hd, w)
            } else {
                home(&mut c, &mut m, z + w * 0.4, j, r, &s, &st, &hd, w)
            }
        } else {
            (z + w * 6.0, w)
        };
        if s.arm > 0.0 {
            spine(&mut m, z0, a, w * 0.8, &st)
        } else {
            spine(&mut m, z0, z0 + w * 0.5, w, &st)
        }
        top = a;
        rh = b
    }
    let dish = (0.9 * pow3(s.start / 1e5)).clamp(0.8, 30.0);
    for i in 0..2 {
        let a = PI * (i as f64) + 0.9;
        let b = round(a) * (w * 0.5) + v(0., 0., zc - w * 0.4);
        let e = round(a) * (w * 0.8 + dish * 1.6) + v(0., 0., zc + dish * 0.5);
        if native {
            m.rod(b, e, 0.05 * dish, 10, st.frame);
            parts::dish(&mut m, &face(e + v(0., 0., dish * 0.4), v(0.3, -0.2, 1.0), round(a)), dish)
        }
    }
    let beta = s.speed / size::C;
    if beta > 0.003 {
        let rr = rh.max(c.get("tank") * 2.2).max(rs) * 1.08;
        let zz = top + rr * 0.25;
        let th = rr * 0.03 * (1.0 + beta * 20.0);
        m.turned(
            &T::ONE,
            &[(0.0, zz), (rr * 0.98, zz - rr * 0.10), (rr, zz - rr * 0.09), (rr * 0.98, zz - rr * 0.10 + th), (0.0, zz + th)],
            144,
            0.0,
            TAU,
            0.4,
            if native { K::CARBON } else { st.tank },
        );
        let nr = st.sym * 6;
        for i in 0..nr {
            let a = TAU * i as f64 / nr as f64;
            m.beam(
                round(a) * (rr * 0.08) + v(0., 0., zz - rr * 0.010),
                round(a) * (rr * 0.98) + v(0., 0., zz - rr * 0.112),
                rr * 0.010,
                rr * 0.030,
                v(0., 0., 1.),
                st.frame,
            )
        }
        for i in 1..7 {
            let u = i as f64 / 7.0;
            m.torus(&tt(v(0., 0., zz - rr * 0.10 * u - rr * 0.008)), rr * u, rr * 0.007, 144, 8, st.frame)
        }
        m.torus(&tt(v(0., 0., zz - rr * 0.095)), rr, rr * 0.016, 160, 12, st.frame);
        for i in 0..st.sym * 2 {
            let a = TAU * i as f64 / (st.sym * 2) as f64;
            m.rod(
                round(a) * (w * 0.5) + v(0., 0., top - w),
                round(a) * (rr * 0.7) + v(0., 0., zz - rr * 0.06),
                0.012 * rr,
                10,
                st.frame,
            );
            m.rod(
                round(a) * (w * 0.5) + v(0., 0., top - w),
                round(a + 0.3) * (rr * 0.35) + v(0., 0., zz - rr * 0.03),
                0.01 * rr,
                10,
                st.frame,
            )
        }
        top = zz + th
    }
    c.tall = top;
    c.wide = rh.max(rs);
    c.fact("mass", s.start);
    c.fact("empty", s.end);
    c.fact("thrust", s.push);
    c.fact("jet", s.jet);
    c.fact("cool", s.cool);
    c.fact("tcool", s.tcool);
    c.fact("ve", s.ve);
    c.fact("speed", s.speed);
    c.fact("ratio", s.ratio);
    c.fact("spin", s.spin);
    c.fact("arm", s.arm);
    c.fact("closes", s.closes as u8 as f64);
    c.fact("beam", w);
    let wear = Wear { age: j.n("state.age", 0.0), ..CLEAN };
    c.piece("ship", m, wear);
    if apart {
        c.lamps.truncate(lit);
        c.piece("cabins", cabins, wear);
    }
    c
}
