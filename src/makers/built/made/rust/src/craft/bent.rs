pub fn bent(j: &J, r: &Rec, st: &Style, hd: &Hand) -> Craft {
    let mut c = Craft { id: r.id.clone(), ..Default::default() };
    let kind = j.s("craft.bend", "shell");
    let s = j.n("craft.size", 200.0);
    let mut m = Mesh::new();
    let mut lamps = vec![];
    let native = st.join == "bolt" || st.join == "weld";
    let hull = if native { K::HULL } else { st.tank };
    let mut q = R::new(r.seed, 31);
    match kind.as_str() {
        "shell" => {
            let n = 9 * st.sym;
            for i in 0..n {
                let a = TAU * i as f64 / n as f64;
                let open = 0.55;
                let g: Vec<Vec<V>> = (0..=40)
                    .map(|h| {
                        let b = -PI * 0.5 + open * 0.30 + (PI - open * 0.6) * h as f64 / 40.0;
                        let wd = TAU / n as f64 * 0.42 * b.cos().max(0.05).powf(0.0);
                        (0..=5)
                            .map(|e| {
                                let x = a + wd * (e as f64 / 5.0 * 2.0 - 1.0) * 0.8;
                                (round(x) * b.cos() + v(0., 0., b.sin() * 1.35)) * s
                            })
                            .collect()
                    })
                    .collect();
                loft(&mut m, &T::ONE, &g, false, 1.0, &|_, _| Some(hull));
                for k in 0..9 {
                    let h0 = 3 + k * 4;
                    for e in [1usize, 4] {
                        let (p, q) = (g[h0][e], g[h0 + 1][e]);
                        let c0 = p.mix(q, 0.5);
                        let n = v(c0.0, c0.1, c0.2 / 1.82).norm();
                        m.block(
                            &face(c0 + n * (s * 0.002), n, (q - p).norm()),
                            v(s * 0.030, s * 0.010, s * 0.006),
                            s * 0.001,
                            if native { K::ROOM } else { K::AMBER },
                        )
                    }
                }
                let g2: Vec<Vec<V>> = g.iter().map(|l| l.iter().rev().map(|p| *p * 0.93).collect()).collect();
                loft(&mut m, &T::ONE, &g2, false, 1.0, &|_, _| Some(K::DARK));
                for h in 0..40 {
                    for (e, f) in [(0usize, 5usize), (5, 0)] {
                        m.quad(g[h][e], g[h + 1][e], g2[h + 1][f], g2[h][f], st.frame)
                    }
                }
            }
            for k in 0..7 {
                let b: f64 = -1.12 + 2.24 * k as f64 / 6.0;
                m.torus(&tt(v(0., 0., s * 1.35 * b.sin())), s * b.cos() * 0.965, s * 0.028, 200, 12, st.frame)
            }
            let r0 = s * 0.34;
            m.turned(
                &T::ONE,
                &(0..=24)
                    .map(|i| {
                        let a = PI * i as f64 / 24.0;
                        (r0 * a.sin().max(0.0).powf(0.6), -r0 * 2.0 * a.cos())
                    })
                    .collect::<Vec<_>>(),
                96,
                0.0,
                TAU,
                0.8,
                if native { K::CITY } else { st.nose },
            );
            lamps.push((v(0., 0., s * 0.9), s * 0.02, 3e3 * (s / 100.0f64).powi(2), 5200.0));
            lamps.push((v(0., 0., -s * 0.9), s * 0.02, 3e3 * (s / 100.0f64).powi(2), 5200.0))
        }
        "hole" => {
            let rr = s;
            let g: Vec<(f64, f64)> = (0..=40)
                .map(|i| {
                    let u = i as f64 / 40.0;
                    (rr * (0.06 + 0.94 * u), rr * 0.5 * (1.0 - (0.06 + 0.94 * u).powi(2)))
                })
                .collect();
            m.turned(&T::ONE, &g, 200, 0.0, TAU, 1.0, K::MIRROR);
            let g: Vec<(f64, f64)> = g.iter().map(|p| (p.0, p.1 + rr * 0.03)).collect();
            m.turned(&T::ONE, &g, 200, 0.0, TAU, 1.0, K::GLOWRAD);
            for i in 0..6 {
                let u = 0.15 + 0.85 * i as f64 / 5.0;
                m.torus(&tt(v(0., 0., rr * 0.5 * (1.0 - u * u) + rr * 0.03)), rr * u, rr * 0.012, 160, 10, st.frame)
            }
            let nn = st.sym * 3;
            for i in 0..nn {
                let a = TAU * i as f64 / nn as f64;
                for k in 0..10 {
                    let (u, w) = (0.1 + 0.09 * k as f64, 0.1 + 0.09 * (k + 1) as f64);
                    let p = |u: f64| round(a) * (rr * u) + v(0., 0., rr * 0.5 * (1.0 - u * u) + rr * 0.05);
                    m.rod(p(u), p(w), rr * 0.007, 8, st.frame)
                }
                m.rod(
                    round(a) * rr * 0.99 + v(0., 0., rr * 0.02),
                    round(a) * (rr * 0.05) + v(0., 0., rr * 1.9),
                    rr * 0.006,
                    8,
                    st.frame,
                )
            }
            lamps.push((v(0., 0., rr * 0.02), rr * 0.006, 5e5 * (rr / 100.0f64).powi(2), 20000.0));
            m.ball(&tt(v(0., 0., rr * 0.02)), rr * 0.006, 24, K::SPARK);
            spine(&mut m, rr * 0.55, rr * 1.9, rr * 0.07, st);
            let sh = Ship { arm: rr * 0.32, ..Default::default() };
            let mut cc = Craft::default();
            let (a, _) = home(&mut cc, &mut m, rr * 1.75, j, r, &sh, st, hd, rr * 0.06);
            c.tall = a
        }
        "minus" => {
            let l = s * 2.2;
            let rb = s * 0.22;
            m.ball(&tt(v(0., 0., 0.)), rb, 120, K::VOID);
            for i in 0..9 {
                let t = T::new(M::rot(v(q.r(-1., 1.), q.r(-1., 1.), q.r(-1., 1.)), q.r(0., PI)), v(0., 0., 0.));
                m.torus(&t, rb * 1.35, rb * 0.03, 120, 10, K::BRASS)
            }
            let g: Vec<Vec<V>> = (0..=60)
                .map(|h| {
                    let u = h as f64 / 60.0;
                    let b = PI * u;
                    (0..96)
                        .map(|k| {
                            let a = TAU * k as f64 / 96.0;
                            round(a) * (rb * 1.25 * b.sin().max(0.0).powf(0.75)) + v(0., 0., l - rb * 1.7 * b.cos())
                        })
                        .collect()
                })
                .collect();
            loft(&mut m, &T::ONE, &g, true, 1.0, &|h, k| {
                Some(if native && h > 12 && h < 48 && (h / 4) % 2 == 0 && k % 12 < 8 { K::CITY } else { hull })
            });
            for i in 0..st.sym * 5 {
                let a = TAU * i as f64 / (st.sym * 5) as f64;
                let b = a + 0.9;
                m.tube(round(a) * (rb * 1.38), round(b) * (rb * 1.0) + v(0., 0., l - rb * 0.9), s * 0.0035, 6, st.frame);
                m.tube(round(b) * (rb * 1.38), round(a) * (rb * 1.0) + v(0., 0., l - rb * 0.9), s * 0.0035, 6, st.frame)
            }
            for k in 1..7 {
                let u = k as f64 / 7.0;
                m.torus(&tt(v(0., 0., l * u * 0.88)), rb * (1.30 - 0.28 * (PI * u).sin()), s * 0.006, 96, 8, st.frame)
            }
        }
        "loose" => {
            let n = j.n("craft.count", 120.0) as usize;
            let ga = PI * (3.0 - 5f64.sqrt());
            for i in 0..n {
                let u = (i as f64 + 0.5) / n as f64;
                let z = s * (u * 2.0 - 1.0) * 1.7;
                let env = (1.0 - (u * 2.0 - 1.0).abs().powf(2.6)).max(0.0).powf(0.6);
                let a = ga * i as f64;
                let rr = s * 0.42 * env * (0.25 + 0.75 * unit(hash2(r.seed, i as u64)).sqrt());
                let p = round(a) * rr + v(0., 0., z);
                let b = s * 0.045 * (0.35 + 1.3 * unit(hash2(r.seed + 1, i as u64)).powi(2));
                let t = T::new(M::look((round(a) * 0.3 + v(0., 0., 1.)).norm(), round(a)), p);
                let g: Vec<Vec<V>> = (0..=26)
                    .map(|h| {
                        let f = PI * h as f64 / 26.0;
                        (0..40)
                            .map(|k| {
                                let e = TAU * k as f64 / 40.0;
                                v(
                                    b * f.sin().max(0.0).powf(0.8) * e.cos(),
                                    b * 0.6 * f.sin().max(0.0).powf(0.8) * e.sin(),
                                    -b * 2.4 * f.cos(),
                                )
                            })
                            .collect()
                    })
                    .collect();
                let kk = match hash2(r.seed + 2, i as u64) % 5 {
                    0 => st.nose,
                    1 => st.skirt,
                    2 if st.eyes => K::CITY,
                    _ => hull,
                };
                loft(&mut m, &t, &g, true, 1.0, &|_, _| Some(kk))
            }
        }
        _ => {
            let rr = s;
            for k in 0..3 {
                m.torus(
                    &tt(v(0., 0., s * 0.09 * (k as f64 - 1.0))),
                    rr * (1.0 + 0.05 * (k as f64 - 1.0).abs()),
                    rr * 0.035,
                    200,
                    16,
                    if k == 1 { hull } else { st.frame },
                )
            }
            m.turned(&T::ONE, &[(0.0, 0.0), (rr * 0.965, 0.0)], 160, 0.0, TAU, 0.4, K::DOOR);
            let n = st.sym * 6;
            for i in 0..n {
                let a = TAU * i as f64 / n as f64;
                let c0 = round(a);
                let f = face(c0 * (rr * 1.13), c0, v(0., 0., 1.));
                m.block(&f, v(rr * 0.30, rr * 0.12, rr * 0.14), rr * 0.01, if i % 3 == 0 { K::BRASS } else { hull });
                m.cone(c0 * (rr * 1.2), c0 * (rr * (1.5 + 0.12 * (i % 2) as f64)), rr * 0.05, rr * 0.004, 16, true, st.nose)
            }
            let sh = Ship { arm: rr * 0.25, ..Default::default() };
            let mut cc = Craft::default();
            let zz = rr * 0.9;
            for i in 0..st.sym {
                let a = TAU * (i as f64 + 0.5) / st.sym as f64;
                m.rod(round(a) * rr * 1.05, round(a) * rr * 0.05 + v(0., 0., zz), rr * 0.012, 10, st.frame)
            }
            home(&mut cc, &mut m, zz, j, r, &sh, st, hd, rr * 0.05);
        }
    }
    c.lamps = lamps;
    c.piece("ship", m, CLEAN);
    let (lo, hi) = c.bounds();
    c.tall = hi.2;
    c.wide = hi.0.max(-lo.0);
    c.fact("size", s);
    c
}
