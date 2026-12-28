pub fn build(s: &mut Scene, r: &Rec, night: bool, eye: V) -> Vec<V> {
    let h = Hand::of(r);
    let mut q = R::new(r.seed, 3);
    let big = r.radius;
    let zd = r.raw.n("shape.deck", -205.0);
    let nr = r.raw.n("shape.rings", 9.0) as usize;
    let mut m = Mesh::new();
    let mut lamps = vec![];
    let rim = (big * big - zd * zd).sqrt();
    let zi = |i: usize| zd - 50.0 + 6.0 * i as f64;
    let ri = |i: usize| 112.0 + 22.5 * i as f64;
    let near = |p: V, d: f64| (p - eye).len() < d;
    let (na, nb) = (72, 36);
    let p = |i: usize, j: usize, k: f64| {
        let a = TAU * i as f64 / na as f64;
        let b = PI * j as f64 / nb as f64;
        v(b.sin() * a.cos(), b.sin() * a.sin(), b.cos()) * (big * k)
    };
    for j in 0..nb {
        for i in 0..na {
            let e = [p(i, j + 1, 1.0), p(i + 1, j + 1, 1.0), p(i + 1, j, 1.0), p(i, j, 1.0)];
            let z = (e[0].2 + e[2].2) * 0.5;
            let k = if j < 6 {
                K::CELL
            } else if z < zd - 20.0 {
                K::SKIN
            } else if hash2(i as u64, j as u64) % 99991 == 7 {
                K::PANE
            } else {
                K::GLASS
            };
            let nn = e.map(|x| x.norm());
            m.quadn(e, nn, e.map(|x| (x.0.atan2(x.1) * big, x.2)), k);
            if (i + j) % 2 == 0 {
                m.tube(e[0], e[2], 0.13, 5, K::STEEL)
            } else {
                m.tube(e[1], e[3], 0.13, 5, K::STEEL)
            }
            m.turned(
                &T::new(M::look(nn[0], v(0., 0., 1.)), e[0]),
                &[(0.9, -0.3), (0.8, 0.25), (0.0, 0.35)],
                8,
                0.0,
                TAU,
                0.8,
                K::ALU,
            );
            if i % 4 == 0 {
                m.beam(e[0], e[3], 0.5, 1.5, nn[0], K::ALU)
            }
            if j % 6 == 0 {
                m.beam(e[2], e[3], 0.5, 1.5, nn[0], K::ALU)
            }
        }
    }
    let lake = 58.0;
    m.turned(&T::ONE, &[(lake + 6.0, zd - 50.6), (0.0, zd - 50.6)], 90, 0.0, TAU, 0.3, K::WATER);
    m.turned(
        &T::ONE,
        &[(0.0, zd - 53.0), (lake - 6.0, zd - 52.5), (lake + 2.0, zd - 50.2), (lake + 12.0, zd - 49.6), (ri(0) - 9.0, zi(0))],
        160,
        0.0,
        TAU,
        0.6,
        K::LAWN,
    );
    for i in 0..nr {
        let (a, z) = (ri(i), zi(i));
        let k = if i % 3 == 2 { K::GRASS } else { K::LAWN };
        m.turned(&T::ONE, &[(a - 9.0, z), (a - 5.4, z)], 200, 0.0, TAU, 0.3, K::PAVE);
        m.turned(&T::ONE, &[(a - 5.4, z), (a + 13.0, z)], 200, 0.0, TAU, 0.3, k);
        if i + 1 < nr {
            m.turned(&T::ONE, &[(a + 13.0, z - 1.0), (a + 13.1, z + 6.0)], 260, 0.0, TAU, 0.3, K::ROCK);
            let n = (TAU * (a + 13.2) / 1.6) as usize;
            for j in 0..n {
                let an = TAU * j as f64 / n as f64;
                m.block(
                    &T::new(M::rot(v(0., 0., 1.), an), v((a + 13.2) * an.cos(), (a + 13.2) * an.sin(), z + 6.25)),
                    v(0.4, 1.55, 0.6),
                    0.04,
                    K::PAVE,
                )
            }
        }
    }
    let top = zi(nr - 1);
    let walk = ri(nr - 1) + 13.0;
    m.turned(&T::ONE, &[(walk, top), (rim - 1.0, top)], 260, 0.0, TAU, 0.3, K::PAVE);
    let n = (TAU * (rim - 3.0) / 2.2) as usize;
    let rr = rim - 2.6;
    for j in 0..n {
        let (a, b) = (TAU * j as f64 / n as f64, TAU * (j + 1) as f64 / n as f64);
        let (e, f) = (v(rr * a.cos(), rr * a.sin(), top), v(rr * b.cos(), rr * b.sin(), top));
        m.rod(e, e + v(0., 0., 1.1), 0.035, 6, K::STEEL);
        m.beam(e + v(0., 0., 1.12), f + v(0., 0., 1.12), 0.11, 0.05, v(0., 0., 1.), K::TIMBER);
        for z in [0.3, 0.55, 0.8] {
            m.rod(e + v(0., 0., z), f + v(0., 0., z), 0.010, 4, K::STEEL)
        }
        if j % 9 == 4 {
            let c = v((rr - 4.6) * a.cos(), (rr - 4.6) * a.sin(), top);
            let t = T::new(M::rot(v(0., 0., 1.), a), c);
            if !near(c, 4.0) {
                for i in 0..4 {
                    m.beam(
                        t.ap(v(-0.2 + 0.13 * i as f64, -0.9, 0.45)),
                        t.ap(v(-0.2 + 0.13 * i as f64, 0.9, 0.45)),
                        0.10,
                        0.03,
                        v(0., 0., 1.),
                        K::TIMBER,
                    )
                }
                for y in [-0.7, 0.7] {
                    m.block(&T::new(t.m, t.ap(v(0., y, 0.2))), v(0.4, 0.08, 0.44), 0.02, K::STEEL)
                }
                if q.u() < 0.5 {
                    person(&mut m, &T::new(t.m, t.ap(v(-0.1, 0.3, -0.03))), 1.7, 2, q.0)
                }
            }
        }
        if j % 7 == 0 && !near(e, 5.0) && q.u() < 0.7 {
            let t = T::new(M::rot(v(0., 0., 1.), a + q.r(-0.5, 0.5)), v((rr - 0.7) * a.cos(), (rr - 0.7) * a.sin(), top));
            person(&mut m, &t, q.r(1.55, 1.85), 1, q.0)
        }
        if j % 12 == 0 {
            let t = T::new(M::rot(v(0., 0., 1.), a + PI), v((rr - 6.5) * a.cos(), (rr - 6.5) * a.sin(), top));
            if !near(t.p, 3.0) {
                lamps.push(lamp_post(&mut m, &t, 3.3, night))
            }
        }
    }
    let kinds: Vec<Vec<usize>> = (0..3)
        .map(|a| {
            let age = a as f64 * 0.5;
            let st = Style { floors: (1, 3), plot: (6.0, 9.0), age, night: if night { 0.55 } else { 0.0 }, roof: 0.0, pull: 8.9 };
            (0..16).map(|i| s.mesh(dwelling(r, &st, r.seed * 100 + a as u64 * 20 + i))).collect()
        })
        .collect();
    let sp = [ORCHARD, ROUND, POPLAR, BIRCH, BUSH];
    let tr: Vec<Vec<usize>> =
        sp.iter().enumerate().map(|(i, g)| (0..3).map(|j| s.mesh(tree(g, 540 + i as u64 * 7 + j))).collect()).collect();
    let tf: Vec<usize> = (0..4).map(|i| s.mesh(tuft(i, 260, 0.75, 0.3, if i % 2 == 0 { K::LAWN } else { K::GRASS }))).collect();
    for i in 0..nr {
        let (a, z) = (ri(i), zi(i));
        let n = (TAU * a / 12.6) as usize;
        for j in 0..n {
            let an = TAU * j as f64 / n as f64;
            let gate = ((an * 8.0 / TAU) - (an * 8.0 / TAU).round()).abs() * TAU * a / 8.0;
            let c = v(an.cos(), an.sin(), 0.);
            if gate < 7.0 {
                continue;
            }
            let p = c * (a + 4.0 + q.r(-0.6, 0.6)) + v(0., 0., z);
            let garden = fbm(v(c.0 * 2.2, c.1 * 2.2, i as f64 * 0.4), 3, 0.5, 0.0, 8) > 0.12;
            if garden || near(p, 13.0) {
                for _ in 0..5 {
                    let k = [0, 0, 4, 3, 1][q.i(5)];
                    let e = c * (a + q.r(-3.0, 11.0)) + v(-c.1, c.0, 0.) * q.r(-6., 6.) + v(0., 0., z);
                    if near(e, if k == 1 { 9.0 } else { 5.0 }) {
                        continue;
                    }
                    s.put(tr[k][q.i(3)], T::new(M::rot(v(0., 0., 1.), q.r(0., 6.)).scale(q.r(0.6, 1.0)), e), q.0)
                }
                continue;
            }
            let old = (3.0 - i as f64 * 0.42 + q.r(-0.5, 0.5)).clamp(0.0, 2.0) as usize;
            s.put(kinds[old][q.i(16)], T::new(M::rot(v(0., 0., 1.), an + PI + 0.06 * q.n()), p), q.0);
            if q.u() < 0.5 {
                let e = c * (a - 6.5) + v(-c.1, c.0, 0.) * 6.0 + v(0., 0., z);
                if !near(e, 3.0) {
                    person(
                        &mut m,
                        &T::new(M::rot(v(0., 0., 1.), an + PI * 0.5 + if q.u() < 0.5 { PI } else { 0.0 }), e),
                        q.r(1.5, 1.85),
                        q.i(2),
                        q.0,
                    )
                }
            }
            if j % 3 == 0 {
                let t = T::new(M::rot(v(0., 0., 1.), an + PI), c * (a - 5.0) + v(-c.1, c.0, 0.) * 5.0 + v(0., 0., z));
                if !near(t.p, 3.0) {
                    lamps.push(lamp_post(&mut m, &t, 3.2, night))
                }
            }
        }
        for k in 0..8 {
            let an = TAU * k as f64 / 8.0;
            let c = v(an.cos(), an.sin(), 0.);
            let y = v(-c.1, c.0, 0.);
            if i + 1 < nr {
                for st in 0..32 {
                    m.block(
                        &T::new(
                            M::rot(v(0., 0., 1.), an),
                            c * (a + 8.0 + 0.16 * st as f64) + v(0., 0., z + 0.19 * st as f64 - 0.9),
                        ),
                        v(0.17, 5.0, 2.0),
                        0.02,
                        K::PAVE,
                    )
                }
            }
            for sg in [-1.0, 1.0] {
                for x in [-3.0, 6.0] {
                    let e = c * (a + x) + y * (4.6 * sg) + v(0., 0., z);
                    if !near(e, 6.0) {
                        s.put(tr[2][q.i(3)], T::new(M::rot(v(0., 0., 1.), q.r(0., 6.)).scale(q.r(0.6, 0.85)), e), q.0)
                    }
                }
            }
        }
    }
    for _ in 0..240 {
        let a = q.r(0., TAU);
        let d = q.r(lake + 5.0, 101.0);
        let k = [1, 3, 4, 1][q.i(4)];
        s.put(
            tr[k][q.i(3)],
            T::new(
                M::rot(v(0., 0., 1.), a * 3.0).scale(q.r(0.7, 1.2)),
                v(d * a.cos(), d * a.sin(), zd - 49.8 + 0.022 * (d - lake)),
            ),
            q.0,
        )
    }
    for i in 0..7 {
        let a = q.r(0., TAU);
        let d = 45.0 * q.u().sqrt();
        boat(&mut m, &T::new(M::rot(v(0., 0., 1.), 1.0 + 0.3 * q.n()), v(d * a.cos(), d * a.sin(), zd - 50.6)), q.r(4., 7.), i)
    }
    for _ in 0..7000 {
        let c = eye + v(q.n(), q.n(), 0.) * 16.0;
        let d = (c.0 * c.0 + c.1 * c.1).sqrt();
        for i in 0..nr {
            if d > ri(i) - 5.2 && d < ri(i) + 12.8 {
                s.put(tf[q.i(4)], T::new(M::rot(v(0., 0., 1.), q.r(0., 6.)).scale(q.r(0.6, 1.1)), v(c.0, c.1, zi(i))), q.0)
            }
        }
    }
    let pr = [
        (rim - 2.0, top - 2.0),
        (rim - 4.0, top - 9.0),
        (300.0, top - 44.0),
        (180.0, top - 120.0),
        (120.0, -big + 20.0),
        (118.0, -big - 20.0),
    ];
    for (i, w) in pr.windows(2).enumerate() {
        for u in 0..72 {
            let (a0, a1) = (TAU * u as f64 / 72.0, TAU * (u + 1) as f64 / 72.0);
            m.turned(
                &T::ONE,
                w,
                4,
                a0,
                a1,
                0.3,
                if i == 0 {
                    K::CITY
                } else if hash2(u as u64 / 3, i as u64) % 4 == 0 {
                    K::COPPER
                } else {
                    K::HULL
                },
            )
        }
    }
    m.turned(
        &T::ONE,
        &[
            (118.0, -big - 20.0),
            (150.0, -big - 24.0),
            (156.0, -big - 32.0),
            (150.0, -big - 40.0),
            (96.0, -big - 44.0),
            (90.0, -big - 78.0),
            (60.0, -big - 96.0),
            (0.0, -big - 100.0),
        ],
        120,
        0.0,
        TAU,
        0.4,
        K::WHITE,
    );
    m.turned(&T::ONE, &[(156.3, -big - 34.5), (156.3, -big - 29.5)], 120, 0.0, TAU, 0.4, K::CITY);
    m.turned(&T::ONE, &[(90.4, -big - 74.0), (94.6, -big - 50.0)], 120, 0.0, TAU, 0.4, K::CITY);
    for i in 0..12 {
        let a = TAU * i as f64 / 12.0;
        let c = v(a.cos(), a.sin(), 0.);
        m.truss(c * 74.0 + v(0., 0., -big - 61.4), c * 215.0 + v(0., 0., -big - 52.0), 5.0, 30, 0.26, v(0., 0., 1.), K::ALU);
        m.beam(c * 95.0 + v(0., 0., -big - 56.4), c * 215.0 + v(0., 0., -big - 48.6), 4.0, 0.15, v(0., 0., 1.), K::STEEL);
        for sg in [-2.0, 2.0] {
            let y = v(-c.1, c.0, 0.) * sg;
            m.rod(c * 95.0 + y + v(0., 0., -big - 55.2), c * 215.0 + y + v(0., 0., -big - 47.4), 0.05, 5, h.rail);
            for j in 0..40 {
                let e = c * (95.0 + 3.0 * j as f64) + y + v(0., 0., -big - 56.3 + 0.0650 * 3.0 * j as f64);
                m.rod(e, e + v(0., 0., 1.15), 0.03, 5, K::STEEL)
            }
        }
        if i % 3 != 2 {
            airship(&mut m, &T::new(M::rot(v(0., 0., 1.), a), c * 262.0 + v(0., 0., -big - 42.0)), 84.0, i)
        }
        for j in 0..5 {
            if q.u() < 0.7 {
                person(
                    &mut m,
                    &T::new(
                        M::rot(v(0., 0., 1.), a + PI * (q.i(2) as f64)),
                        c * (110.0 + 20.0 * j as f64 + q.r(0., 9.))
                            + v(0., 0., -big - 56.25 + 0.065 * (15.0 + 20.0 * j as f64 + 4.0)),
                    ),
                    1.75,
                    0,
                    q.0,
                )
            }
        }
        tank(
            &mut m,
            &T::new(M::look(v(0., 0., 1.), c), c * 74.0 + v(0., 0., -big - 118.0)),
            7.0,
            26.0,
            [K::COPPER, K::WHITE, K::STEEL][i as usize % 3],
        )
    }
    m.tube(v(0., 0., -big - 100.0), v(0., 0., -big - 2600.0), 1.6, 8, K::DARK);
    for i in 0..5 {
        let z = -big - 420.0 - 210.0 * i as f64;
        for sg in [-1.0, 1.0] {
            let c = v(sg * 34.0, 0., z);
            m.beam(v(0., 0., z), c, 1.2, 1.6, v(0., 0., 1.), K::ALU);
            m.torus(&T::new(M::look(v(0., 1., 0.), v(1., 0., 0.)), c), 30.0, 0.8, 60, 8, K::COPPER);
            for b in 0..5 {
                let a = TAU * b as f64 / 5.0 + i as f64;
                m.beam(c, c + v(a.cos(), 0., a.sin()) * 29.0, 2.0, 0.4, v(0.3, 1., 0.), K::WHITE)
            }
        }
    }
    s.place(m, T::ONE);
    lamps
}
