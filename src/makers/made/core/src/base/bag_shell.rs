pub fn build(s: &mut Scene, r: &Rec, w: &Bag, base: &T, inner: bool, outer: bool, near: f64, night: bool) -> Vec<V> {
    let mut q = R::new(r.seed, 6);
    let mut lamps = vec![];
    let (big, half) = (w.big, w.half);
    let ct = T::new(M(v(1., 0., 0.), v(0., 0., -1.), v(0., 1., 0.)), V::default());
    if inner {
        w.land.furnish(s, base, r, near);
        let f = &w.land.floor;
        let ne = w.land.eye;
        let set: Vec<(usize, f64, Vec<V>)> = (0..14)
            .map(|i| {
                let (m, h, l) = roost(r, 3 + (i * 5 % 13) as usize, if night { 0.75 } else { 0.0 }, 60 + i);
                (s.mesh(m), h, l)
            })
            .collect();
        let mut tops: Vec<V> = vec![];
        let round = TAU * big;
        for i in 0..620 {
            let cl = i % 16;
            let mut z = R::new(r.seed + 900, cl);
            let (cu, cx) = if cl == 0 { (ne.0 + 230.0, ne.1 - 40.0) } else { (z.r(0., round), z.r(-half * 0.8, half * 0.8)) };
            let (u, x) = (cu + q.n() * 85.0, cx + q.n() * 65.0);
            if x.abs() > half * 0.95 || ((u - ne.0).powi(2) + (x - ne.1).powi(2)).sqrt() < 34.0 || (f.high)(u, x) < 1.0 {
                continue;
            }
            let (id, h, l) = &set[q.i(14)];
            let sc = q.r(0.8, 1.25);
            let t = f.at(u, x, 0.0);
            let t = T::new(t.m.mul(&M::rot(v(0., 0., 1.), q.r(0., 6.))).scale(sc), t.p);
            s.put(*id, base.then(&t), q.0);
            tops.push(t.ap(v(0., 0., *h)));
            for p in l {
                lamps.push(base.ap(t.ap(*p)))
            }
        }
        let mut m = Mesh::new();
        for i in 0..tops.len() {
            let mut near: Vec<(f64, usize)> =
                (0..tops.len()).filter(|j| *j != i).map(|j| ((tops[j] - tops[i]).len(), j)).collect();
            near.sort_by(|a, b| a.0.total_cmp(&b.0));
            for (d, j) in near.into_iter().take(2) {
                if d > 160.0 || (hash2(i as u64, j as u64) % 3 == 0) {
                    continue;
                }
                let (a, b) = (tops[i], tops[j]);
                let down = v(a.0, 0., a.2).norm();
                m.cable(a, b, down * (d * 0.07), 0.05, K::SILK);
                for k in 1..(d / 9.0) as usize {
                    if q.u() < 0.45 {
                        continue;
                    }
                    let u = k as f64 / (d / 9.0);
                    let p = a.mix(b, u) + down * (d * 0.07 * 4.0 * u * (1.0 - u));
                    let e = p + down * 0.9;
                    if q.u() < 0.5 {
                        let y = (b - a).norm() * 0.45;
                        m.quad(p - y, p + y, e + y * 0.3, e - y * 0.3, [K::AWNR, K::AWNY, K::AWNB, K::LINEN][q.i(4)])
                    } else {
                        m.rod(p, e, 0.012, 4, K::SILK);
                        m.ball(&T::at(e), 0.22, 10, if night { K::NIGHTL } else { K::PANE });
                        if night && q.u() < 0.3 {
                            lamps.push(base.ap(e))
                        }
                    }
                }
            }
        }
        for i in 0..9 {
            let y = (i as f64 / 8.0 - 0.5) * half * 1.6;
            let a = 1.3 * i as f64;
            let d = v(a.sin(), 0., -a.cos());
            let (p, e) = (d * big + v(0., y, 0.), d * -big + v(0., y + 60.0, 0.));
            m.tube(p, e, 0.5, 6, K::SILK);
            for sg in [-1.0, 1.0] {
                for k in 0..4 {
                    let rr = sg * (150.0 + 110.0 * k as f64);
                    let c = d * rr + v(0., y - 30.0 * (rr / big), 0.);
                    let dn = d * sg;
                    let t = T::new(M::look(-dn, v(0., 1., 0.)), c);
                    let z = 7.0 + 7.0 * unit(hash2(i as u64, (k * 2) as u64 + (sg > 0.0) as u64));
                    m.turned(
                        &t,
                        &[
                            (0.0, -z * 0.8),
                            (z * 0.7, -z * 0.45),
                            (z, 0.0),
                            (z * 1.04, 0.4),
                            (z * 0.95, 0.4),
                            (z * 0.9, 0.0),
                            (0.0, 0.0),
                        ],
                        30,
                        0.0,
                        TAU,
                        0.7,
                        if k % 2 == 0 { K::TIMBER } else { K::OCHRE },
                    );
                    m.turned(
                        &t,
                        &[(z * 1.1, z * 0.95), (z * 0.5, z * 1.3), (0.4, z * 1.4)],
                        24,
                        0.0,
                        TAU,
                        0.6,
                        [K::LINEN, K::AWNR, K::AWNY][k % 3],
                    );
                    for u in 0..8 {
                        let an = TAU * u as f64 / 8.0;
                        m.rod(
                            t.ap(v(z * an.cos(), z * an.sin(), 0.3)),
                            t.ap(v(z * 1.05 * an.cos(), z * 1.05 * an.sin(), z * 0.96)),
                            0.12,
                            6,
                            K::TIMBER,
                        )
                    }
                    let bush = tuft(k as u64, 200, 1.0, 1.6, K::LEAF);
                    for u in 0..22 {
                        let an = 2.4 * u as f64;
                        let rr = z * 0.85 * (u as f64 / 22.0).sqrt();
                        m.add(&bush, &t.then(&T::new(M::ONE.scale(q.r(0.8, 1.7)), v(rr * an.cos(), rr * an.sin(), 0.0))))
                    }
                    if night {
                        lamps.push(base.ap(t.ap(v(0., 0., z * 0.6))));
                        m.ball(&T::at(t.ap(v(0., 0., z * 0.6))), 0.4, 10, K::NIGHTL)
                    }
                }
            }
        }
        m.turned(&ct, &[(3.4, -half * 1.3), (3.4, half * 1.3)], 24, 0.0, TAU, 0.5, if night { K::PIPEOFF } else { K::LAMP });
        for i in 0..=40 {
            let y = half * 1.3 * (i as f64 / 20.0 - 1.0);
            m.torus(&T::new(ct.m, v(0., y, 0.)), 4.0, 0.35, 28, 6, K::STEEL)
        }
        for sg in [-1.0, 1.0] {
            let mut pr = vec![(big + 2.0, sg * (half - 2.0))];
            for i in 0..26 {
                let rr = big * (1.0 - 0.9 * i as f64 / 26.0);
                let y = sg * (half + half * 0.33 * (i as f64 / 26.0).powf(0.8));
                pr.push((rr - 22.0 * unit(hash2(i, 5)), y));
                pr.push((rr - 24.0 - 6.0 * unit(hash2(i, 6)), y + sg * 9.0))
            }
            pr.push((26.0, sg * half * 1.36));
            let sgm = 260;
            let jig = |rr: f64, y: f64, a: f64| {
                let n = fbm(v(a.cos() * 5.0, a.sin() * 5.0, rr / 160.0), 5, 0.55, 0.0, 44);
                (
                    rr + 26.0 * n * step(20.0, 200.0, rr) * step(big, big - 60.0, rr),
                    y - sg * 34.0 * (n + 0.2) * step(big, big - 90.0, rr),
                )
            };
            for (n, e) in pr.windows(2).enumerate() {
                for u in 0..sgm {
                    let (a0, a1) = (TAU * u as f64 / sgm as f64, TAU * (u + 1) as f64 / sgm as f64);
                    let p = |c: (f64, f64), a: f64| {
                        let (rr, y) = jig(c.0, c.1, a);
                        v(a.sin(), 0., -a.cos()) * rr + v(0., y, 0.)
                    };
                    let k = if n % 2 == 1 && hash2(n as u64, u as u64 / 9) % 5 != 0 {
                        [K::GRASS, K::LEAF, K::LAWN][(u / 13 + n) % 3]
                    } else {
                        K::REDROCK
                    };
                    let c = [p(e[0], a0), p(e[0], a1), p(e[1], a1), p(e[1], a0)];
                    m.quad(c[0], c[1], c[2], c[3], k)
                }
            }
        }
        s.place(m, *base);
        let fl: Vec<usize> = (0..10)
            .map(|i| {
                let mut m = Mesh::new();
                flier(&mut m, &T::ONE, r.height, i as f64 / 10.0, i);
                s.mesh(m)
            })
            .collect();
        for i in 0..900u64 {
            let close = i < 260;
            let (u, x) =
                if close { (ne.0 + 100.0 + q.n() * 110.0, ne.1 + q.n() * 70.0) } else { (q.r(0., round), q.r(-half, half)) };
            let h = if close { q.r(4.0, 90.0) } else { q.r(10.0, big * 0.9) };
            let t = f.at(u, x, h);
            if (t.p - f.at(ne.0, ne.1, 10.0).p).len() < 12.0 {
                continue;
            }
            let m = t.m.mul(&M::rot(v(0., 0., 1.), q.r(0., TAU))).mul(&M::rot(v(1., 0., 0.), q.n() * 0.35));
            s.put(fl[q.i(10)], base.then(&T::new(m, t.p)), i)
        }
    }
    if outer {
        let mut core = Mesh::new();
        let ny = 60;
        let l = half * 1.33;
        let pr: Vec<(f64, f64)> = (0..=ny)
            .map(|i| {
                let y = l * (2.0 * i as f64 / ny as f64 - 1.0);
                (w.out(y) - 26.0, y)
            })
            .collect();
        core.turned(&ct, &pr, 160, 0.0, TAU, 1.0, K::REDROCK);
        s.place(core, *base);
        let st: Vec<usize> = (0..12).map(|i| s.mesh(stone(300 + i, if i % 4 == 3 { K::ROCK } else { K::REDROCK }))).collect();
        for (n, lo, hi, sink) in [(5200, 34.0, 95.0, 30.0), (15000, 10.0, 30.0, 11.0)] {
            for _ in 0..n {
                let y = q.r(-l, l);
                let a = q.r(0., TAU);
                let rr = w.out(y);
                if rr < 90.0 {
                    continue;
                }
                let d = lo * (hi / lo as f64).powf(q.u().powi(2));
                let n = v(a.sin(), 0., -a.cos());
                let slope = (w.out(y + 4.0) - w.out(y - 4.0)) / 8.0;
                let nn = (n - v(0., slope, 0.)).norm();
                let p = n * rr + v(0., y, 0.) - nn * (sink * 0.5 + d * 0.30);
                s.put(st[q.i(12)], base.then(&T::new(M::rot(q.ball(), q.r(0., 6.)).scale(d), p)), q.0)
            }
        }
        let mut m = Mesh::new();
        let nc = 96;
        let seg = 90;
        let pn = |i: usize, a: f64| {
            let y = l * 1.02 * (2.0 * i as f64 / seg as f64 - 1.0);
            v(a.sin(), 0., -a.cos()) * (w.out(y) + 5.0) + v(0., y, 0.)
        };
        for c in 0..nc {
            let a0 = TAU * c as f64 / nc as f64;
            for i in 0..seg {
                for sg in [-1.0, 1.0] {
                    let tw = |i: usize| a0 + sg * 1.35 * (i as f64 / seg as f64 - 0.5) * 2.0;
                    m.tube(pn(i, tw(i)), pn(i + 1, tw(i + 1)), 0.95, 5, K::SILK)
                }
            }
        }
        for i in (3..seg - 2).step_by(6) {
            for u in 0..200 {
                let (a, b) = (TAU * u as f64 / 200.0, TAU * (u + 1) as f64 / 200.0);
                m.tube(pn(i, a), pn(i, b), 2.4, 6, if i % 12 == 3 { K::COPPER } else { K::SILK })
            }
        }
        for i in 0..150u64 {
            let mut z = R::new(88, i);
            let y = z.r(-0.9, 0.9) * l;
            let a = z.r(0., TAU);
            let n = v(a.sin(), 0., -a.cos());
            let slope = (w.out(y + 4.0) - w.out(y - 4.0)) / 8.0;
            let nn = (n - v(0., slope, 0.)).norm();
            let c = n * (w.out(y) + 7.0) + v(0., y, 0.);
            let t = T::new(M::look(nn, v(0., 1., 0.)), c);
            let r = z.r(5.0, 15.0);
            match i % 5 {
                0 | 1 | 2 => {
                    m.turned(
                        &t,
                        &[(r * 1.5, -3.0), (r * 1.3, 1.0), (r, r * 0.45), (r * 0.5, r * 0.8), (0.0, r * 0.88)],
                        32,
                        0.0,
                        TAU,
                        1.0,
                        K::SHELL,
                    );
                    for k in 0..6 {
                        let e = TAU * k as f64 / 6.0;
                        let d = v(e.cos(), e.sin(), 0.7).norm();
                        m.turned(
                            &t.then(&T::new(M::look(d, v(0., 0., 1.)), v(e.cos() * r * 0.98, e.sin() * r * 0.98, r * 0.5))),
                            &[(r * 0.20, -0.5), (r * 0.18, 0.5), (0.0, 0.7)],
                            16,
                            0.0,
                            TAU,
                            0.8,
                            if (i + k) % 3 == 0 { K::DARK } else { K::AMBER },
                        )
                    }
                    m.turned(&t, &[(r * 1.9, 0.6), (r * 2.4, 1.2), (r * 2.4, 1.7), (r * 1.5, 1.6)], 32, 0.4, 3.6, 0.4, K::TIMBER)
                }
                7 => {
                    let s2 = r * 3.2;
                    let q4 = |x: f64, y2: f64| {
                        let aa = a + x * s2 / w.big;
                        let yy = y + y2 * s2;
                        v(aa.sin(), 0., -aa.cos()) * (w.out(yy) + 7.0) + v(0., yy, 0.)
                    };
                    let k = [K::LINEN, K::OCHRE, K::SILK, K::KAPTON][z.i(4)];
                    for u in 0..6 {
                        for b in 0..6 {
                            if z.u() < 0.08 {
                                continue;
                            }
                            let f = |u: usize, b: usize| q4(u as f64 / 3.0 - 1.0, b as f64 / 3.0 - 1.0);
                            m.quad(f(u, b), f(u + 1, b), f(u + 1, b + 1), f(u, b + 1), k)
                        }
                    }
                }
                3 => {
                    let h = r * 3.0;
                    m.cone(t.p, t.ap(v(0., 0., h)), 1.6, 0.6, 10, true, K::SHELL);
                    for k in 0..5 {
                        let e = TAU * k as f64 / 5.0;
                        m.cable(
                            t.ap(v(0., 0., h)),
                            t.ap(v(e.cos() * r * 1.6, e.sin() * r * 1.6, 0.)),
                            V::default(),
                            0.25,
                            K::SILK,
                        )
                    }
                    m.turned(
                        &T::new(t.m, t.ap(v(0., 0., h * 0.92))),
                        &[(r * 0.7, 0.0), (r * 0.72, 0.6), (0.0, 0.8)],
                        24,
                        0.0,
                        TAU,
                        0.5,
                        K::TIMBER,
                    )
                }
                _ => {
                    m.tube(t.ap(v(-r * 4.0, 0., 1.5)), t.ap(v(r * 4.0, 0., 1.5)), 1.5, 8, K::COPPER);
                    for k in 0..4 {
                        m.turned(
                            &T::new(t.m, t.ap(v(-r * 3.0 + r * 2.0 * k as f64, 0., 0.))),
                            &[(3.4, 0.0), (3.2, 4.0), (1.6, 5.6), (0.0, 5.8)],
                            18,
                            0.0,
                            TAU,
                            0.8,
                            K::SHELL,
                        )
                    }
                }
            }
        }
        for sg in [-1.0, 1.0] {
            let y = sg * l * 1.02;
            m.torus(&T::new(ct.m, v(0., y, 0.)), w.out(y) + 6.0, 9.0, 90, 12, K::SHELL);
            m.turned(
                &ct,
                &[(w.out(y), y), (92.0, y + sg * 30.0), (88.0, y + sg * 90.0), (60.0, y + sg * 110.0), (40.0, y + sg * 112.0)],
                64,
                0.0,
                TAU,
                0.5,
                K::SHELL,
            );
            m.torus(&T::new(ct.m, v(0., y + sg * 60.0, 0.)), 92.0, 4.0, 90, 8, K::COPPER)
        }
        s.place(m, *base)
    }
    lamps
}
