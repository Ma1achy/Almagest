pub fn part(s: &mut Scene, m: &mut Mesh, p: &J, h: &Hand, seed: u64) {
    let mut q = R::new(seed, 21);
    let n = |k: &str, d: f64| p.n(k, d);
    let k = stuff(&p.s("k", "HULL"));
    let (r, l, w, y) = (n("r", 10.), n("l", 10.), n("w", 1.), n("y", 0.));
    let c = v(n("x", 0.), y, 0.);
    let cnt = n("n", 1.) as usize;
    let up = |a: f64| v(a.cos(), 0., a.sin());
    let skin = |m: &mut Mesh, t: &T, pr: &[(f64, f64)], around: usize, dirt: u64| {
        for (i, e) in pr.windows(2).enumerate() {
            for u in 0..around {
                let id = hash2(dirt + i as u64 * 977, u as u64);
                let kk = match id % 23 {
                    0 => K::COPPER,
                    1 | 2 => K::SPUNROCK,
                    3..=5 if k == K::HULL => K::CITY,
                    6 | 7 => K::WHITE,
                    _ => k,
                };
                let pad = 1.0 + 0.004 * unit(hash(id));
                let d = TAU / around as f64;
                m.turned(
                    t,
                    &[(e[0].0 * pad, e[0].1), (e[1].0 * pad, e[1].1)],
                    (120 / around).max(1),
                    d * u as f64,
                    d * (u as f64 + 0.97),
                    0.9,
                    kk,
                )
            }
        }
        m.turned(t, &pr.iter().map(|a| (a.0 * 0.992, a.1)).collect::<Vec<_>>(), 96, 0.0, TAU, 0.9, K::DARK)
    };
    (|| {
        Some(match p.s("p", "").as_str() {
            "line" => m.tube(vec3(p, "a", c), vec3(p, "b", c), r, 8, k),
            "truss" => {
                let (a, b) = (vec3(p, "a", c), vec3(p, "b", c));
                let bays = ((b - a).len() / w).round().max(2.0) as usize;
                m.truss(a, b, w, bays.min(160), w * 0.028, if (b - a).norm().0.abs() > 0.9 { Y } else { v(1., 0., 0.) }, K::ALU)
            }
            "cabin" => {
                let t = turny(vec3(p, "at", c), vec3(p, "way", Y));
                if r < 6.0 {
                    module(m, &t, &Mod { r, len: l, windows: 3, boxes: 8, ends: [true, true], sides: vec![] }, h, seed)
                } else {
                    skin(
                        m,
                        &t,
                        &[
                            (r * 0.6, 0.0),
                            (r, l * 0.1),
                            (r, l * 0.35),
                            (r, l * 0.6),
                            (r, l * 0.85),
                            (r * 0.6, l),
                            (0.0, l * 1.02),
                        ],
                        24,
                        seed,
                    );
                    m.turned(&t, &[(r * 1.02, l * 0.40), (r * 1.02, l * 0.55)], 48, 0.0, TAU, 0.3, K::CITY)
                }
            }
            "tank" => tank(m, &turny(vec3(p, "at", c), vec3(p, "way", Y)), r, l, k),
            "tanks" => {
                for i in 0..cnt {
                    let d = if i == 0 { V::default() } else { up(TAU * i as f64 / (cnt - 1) as f64) * n("ring", 20.) };
                    tank(m, &turny(d + v(0., y - l * 0.5, 0.), Y), r, l, [k, K::FOIL, k][i % 3])
                }
            }
            "torus" => {
                let t = turny(c, vec3(p, "face", Y));
                let b = n("bands", 0.) as usize;
                let tt = n("t", 1.);
                if b > 0 {
                    let mut o = Mesh::new();
                    let sr = 14;
                    let pr: Vec<(f64, f64)> = (0..=sr)
                        .map(|i| {
                            let a = TAU * i as f64 / sr as f64;
                            (r + tt * a.cos(), tt * a.sin())
                        })
                        .collect();
                    skin(&mut o, &t, &pr, (b * 2).max(12), seed);
                    m.add(&o, &T::ONE);
                    for i in 0..b {
                        let a = TAU * i as f64 / b as f64;
                        m.torus(
                            &T::new(M::look(t.m.0 * -a.sin() + t.m.1 * a.cos(), t.m.2), t.ap(v(r * a.cos(), r * a.sin(), 0.))),
                            tt * 1.01,
                            tt * 0.05,
                            28,
                            6,
                            K::ALU,
                        )
                    }
                } else {
                    m.torus(&t, r, tt, 160, 12, k)
                }
            }
            "poly" => {
                let t = n("t", 1.);
                for i in 0..cnt {
                    let (a, b) = (up(TAU * i as f64 / cnt as f64) * r, up(TAU * (i + 1) as f64 / cnt as f64) * r);
                    let d = (b - a).norm();
                    m.ball(&T::at(a), t * 0.92, 24, K::CLOTH);
                    module(
                        m,
                        &turny(a + d * (t * 0.7), d),
                        &Mod { r: t, len: (b - a).len() - t * 1.4, windows: 3, boxes: 5, ends: [false, false], sides: vec![] },
                        h,
                        seed + i as u64,
                    )
                }
            }
            "spokes" => {
                for i in 0..cnt {
                    let d = up(TAU * i as f64 / cnt as f64);
                    m.tube(d * n("r0", 1.) + c, d * n("r1", 10.) + c, w, 14, k);
                    if w > 0.5 {
                        m.tube(d * -n("r0", 1.) + c, d * -n("r1", 10.) + c, w, 14, k)
                    }
                }
            }
            "ball" => {
                let t = turny(c, Y);
                let sr = 16;
                let pr: Vec<(f64, f64)> = (0..=sr)
                    .map(|i| {
                        let a = PI * i as f64 / sr as f64;
                        (r * a.sin(), -r * a.cos())
                    })
                    .collect();
                if n("bands", 0.) > 0. {
                    skin(m, &t, &pr, 32, seed)
                } else {
                    m.ball(&t, r, 36, k)
                }
            }
            "drum" => {
                let t = turny(c, Y);
                let e = n("end", 0.2);
                let b = n("bands", 6.) as usize;
                let mut pr =
                    vec![(r * 0.10, -l * 0.5 - r * e), (r * 0.55, -l * 0.5 - r * e * 0.8), (r * 0.9, -l * 0.5 - r * e * 0.3)];
                for i in 0..=b {
                    pr.push((r, l * (i as f64 / b as f64 - 0.5)))
                }
                pr.extend([(r * 0.9, l * 0.5 + r * e * 0.3), (r * 0.55, l * 0.5 + r * e * 0.8), (r * 0.10, l * 0.5 + r * e)]);
                skin(m, &t, &pr, 36, seed);
                for i in 0..=b {
                    m.torus(&T::new(t.m, c + Y * (l * (i as f64 / b as f64 - 0.5))), r, r * 0.012, 120, 6, K::WHITE)
                }
            }
            "cone" => {
                let ns = 48;
                let (r0, r1) = (n("r0", 1.), n("r1", 2.));
                for i in 0..ns {
                    let (a, b) = (up(TAU * i as f64 / ns as f64), up(TAU * (i as f64 + 0.93) / ns as f64));
                    m.quad(a * r0 + c, b * r0 + c, b * r1 + c + Y * l, a * r1 + c + Y * l, k);
                    m.beam(a * r0 + c, a * r1 + c + Y * l, r1 * 0.012, r1 * 0.02, Y, K::ALU)
                }
            }
            "stack" => {
                for i in 0..cnt {
                    let t = turny(c + Y * (n("step", 10.) * i as f64), Y);
                    let tt = n("t", 1.);
                    m.torus(&t, r, tt, 120, 12, k);
                    if k == K::GLASS {
                        m.turned(
                            &t,
                            &[(r - tt * 0.8, -tt * 0.3), (r + tt * 0.8, -tt * 0.3)],
                            120,
                            0.0,
                            TAU,
                            0.3,
                            if i % 3 == 1 { K::WHEAT } else { K::LEAFY },
                        );
                        for u in 0..40 {
                            let a = up(TAU * u as f64 / 40.0);
                            m.torus(&T::new(M::look(a.cross(Y), Y), t.p + a * r), tt * 1.01, tt * 0.04, 20, 5, K::ALU)
                        }
                    }
                }
            }
            "lobes" => {
                let st = n("step", 10.);
                for i in 0..cnt {
                    let a = up(2.1 * i as f64);
                    let t = turny(
                        a * n("ring", 10.) * 0.35 + Y * (y + st * ((i / 3) as f64 - (cnt / 3) as f64 * 0.5 + 0.5) + q.n()),
                        a,
                    );
                    let pr: Vec<(f64, f64)> = (0..=20)
                        .map(|j| {
                            let u = j as f64 / 20.0;
                            let s = (PI * u).sin().powf(0.45);
                            (r * (0.25 + 0.75 * s) * if j == 0 { 0.8 } else { 1.0 }, l * u + 2.0)
                        })
                        .collect();
                    let gore = 20;
                    for u in 0..gore {
                        let d = TAU / gore as f64;
                        for e in 0..4 {
                            let f = |x: f64| 1.0 + 0.045 * (PI * x).sin();
                            let (x0, x1) = (e as f64 / 4.0, (e + 1) as f64 / 4.0);
                            for w in pr.windows(2) {
                                let p = |b: f64, rr: (f64, f64), g: f64| t.ap(v(rr.0 * g * b.cos(), rr.0 * g * b.sin(), rr.1));
                                let (b0, b1) = (d * (u as f64 + x0), d * (u as f64 + x1));
                                m.quad(
                                    p(b0, w[0], f(x0)),
                                    p(b1, w[0], f(x1)),
                                    p(b1, w[1], f(x1)),
                                    p(b0, w[1], f(x0)),
                                    if (i * 7 + u / 5) % 11 == 0 { K::WHITE } else { k },
                                )
                            }
                        }
                    }
                    port(m, &T::new(t.m, t.ap(v(0., 0., l + 2.0))), 2.0, h, false)
                }
            }
            "cells" => {
                let t = turny(vec3(p, "at", c), vec3(p, "way", v(1., 0., 0.)));
                for i in 0..cnt {
                    let sg = if i % 2 == 0 { 1.0 } else { -1.0 };
                    let np = (l / w * 3.0).ceil().max(3.0) as usize;
                    for j in 0..np {
                        m.block(
                            &T::new(t.m, t.ap(v(0., 0., sg * (w * 0.4 + l * (j as f64 + 0.5) / np as f64)))),
                            v(w, w * 0.012, l / np as f64 * 0.95),
                            0.0,
                            K::CELL,
                        )
                    }
                    m.truss(t.p, t.ap(v(0., -w * 0.04, sg * (l + w * 0.4))), w * 0.10, (np * 2).max(4), w * 0.004, t.m.1, K::ALU)
                }
            }
            "field" => {
                let at = vec3(p, "at", c);
                for i in 0..cnt {
                    let x = at + v((i % 8) as f64 * w * 1.6, 60.0, (i / 8) as f64 * l * 1.3);
                    m.block(&T::new(M::rot(v(1., 0., 0.), 0.5), x), v(w, 4.0, l * 0.8), 0.5, K::CELL)
                }
            }
            "fins" => {
                for i in 0..cnt {
                    let a = TAU * i as f64 / cnt as f64 + 0.4;
                    let d = up(a);
                    let np = 6;
                    for j in 0..np {
                        let t = T::new(M(Y, d.cross(Y) * -1.0, d.cross(Y).cross(Y) * 1.0), V::default());
                        let _ = t;
                        let e = d * (n("r0", 1.) + l * (j as f64 + 0.5) / np as f64) + c;
                        m.block(&T::new(M(Y, d, Y.cross(d)), e), v(w, l / np as f64 * 0.95, w * 0.02), 0.0, K::RAD)
                    }
                    m.tube(c, d * (n("r0", 1.) + l) + c, w * 0.03, 6, K::FOIL)
                }
            }
            "docks" => {
                let z = n("size", 3.);
                for i in 0..cnt {
                    let d = up(TAU * i as f64 / cnt as f64 + 0.2);
                    let e = d * (r + z * 1.6) + c;
                    m.tube(c, e, z * 0.55, 16, K::WHITE);
                    port(m, &turny(e, d), z * 0.55, h, false);
                    if q.u() < 0.8 {
                        craft(m, &turny(e + d * (z * 2.12 + 0.3), -d), z, h, i % 2 == 0, i as u64)
                    }
                }
            }
            "sheet" => {
                let nr = 14;
                let na = 96;
                let bow = n("bow", 0.0);
                let li = n("lines", 0.) as usize;
                let f = |i: usize, j: usize| {
                    let rr = r * i as f64 / nr as f64;
                    let a = TAU * j as f64 / na as f64;
                    let wr = if k == K::MIRROR { 0.0 } else { r * 0.0025 * noise(v(a.cos() * 9.0, a.sin() * 9.0, i as f64), 5) };
                    up(a) * rr + c + Y * (bow * r * (i as f64 / nr as f64).powi(2) + wr)
                };
                for i in 0..nr {
                    for j in 0..na {
                        m.quad(
                            f(i, j),
                            f(i, j + 1),
                            f(i + 1, j + 1),
                            f(i + 1, j),
                            if (i * 5 + j / 4) % 37 == 0 { K::KAPTON } else { k },
                        )
                    }
                }
                for j in 0..li {
                    for i in 0..nr {
                        m.tube(f(i, j * na / li), f(i + 1, j * na / li), r * 0.0018, 5, K::ALU)
                    }
                }
            }
            "stays" => {
                for i in 0..cnt {
                    let d = up(TAU * i as f64 / cnt as f64);
                    m.tube(d * r + Y * n("y0", 0.), Y * n("y1", 0.), w, 5, K::SILK)
                }
            }
            "dish" => {
                let t = turny(vec3(p, "at", c), vec3(p, "way", Y));
                let nr = 8;
                for i in 1..nr {
                    for j in 0..8 * i {
                        let (rr, a) = (r * (i as f64 + 0.3) / nr as f64, TAU * j as f64 / (8 * i) as f64);
                        let z = rr * rr / (3.4 * r);
                        let n = (v(0., 0., 0.85 * r) - v(rr * a.cos(), rr * a.sin(), z)).norm() + v(0., 0., 1.);
                        let q = t.then(&T::new(M::look(n, v(-a.sin(), a.cos(), 0.)), v(rr * a.cos(), rr * a.sin(), z)));
                        m.slab(&q, v(TAU * rr / (8 * i) as f64 * 0.95, r / nr as f64 * 0.95, r * 0.004), K::MIRROR)
                    }
                }
                for j in 0..3 {
                    let a = TAU * j as f64 / 3.0;
                    m.tube(
                        t.ap(v(r * 0.95 * a.cos(), r * 0.95 * a.sin(), r * 0.27)),
                        t.ap(v(0., 0., 0.85 * r)),
                        r * 0.008,
                        5,
                        K::ALU,
                    )
                }
                m.ball(&T::at(t.ap(v(0., 0., 0.85 * r))), r * 0.06, 20, K::WHITE)
            }
            "rock" => {
                s.place(m.take(), T::ONE);
                let mut a = Mesh::new();
                let n0 = 260;
                let cut: Vec<(V, f64)> = (0..26).map(|_| (q.ball(), q.r(0.72, 1.0))).collect();
                let f = |i: usize, j: usize| {
                    let (u, w) = (PI * i as f64 / n0 as f64, TAU * (j % (2 * n0)) as f64 / (2 * n0) as f64);
                    let d = v(u.sin() * w.cos(), u.cos(), u.sin() * w.sin());
                    let mut e = 1.05f64;
                    for (c, h) in &cut {
                        let x = d.dot(*c);
                        if x > 0.05 {
                            e = e.min(h / x)
                        }
                    }
                    let cr = craters(w * 3.0 * u.sin(), u * 3.0, 0.9, 0.03, 7, 0.45);
                    d * v(1., p.n("long", 1.2), 1.) * (r * (e + 0.10 * fbm(d * 2.5, 9, 0.52, 0.0, 9) + 0.55 * cr)) + c
                };
                for i in 0..n0 {
                    for j in 0..2 * n0 {
                        let e = [f(i, j), f(i, j + 1), f(i + 1, j + 1), f(i + 1, j)];
                        a.quad(e[0], e[1], e[2], e[3], K::REDROCK)
                    }
                }
                s.place(a, T::ONE)
            }
            "track" => {
                let rise = n("rise", 0.);
                let f = |u: f64| v(l * (u - 0.5), 30.0 + rise * step(0.75, 1.0, u), 0.);
                let nn = 90;
                let gr = net(
                    0.,
                    0.,
                    60.0,
                    7000.0,
                    160,
                    0.0,
                    TAU,
                    260,
                    &|x, z| {
                        -10.0
                            + 40.0 * fbm(v(x / 2500.0, z / 2500.0, 0.), 6, 0.5, 0.0, 4)
                            + craters(x, z, 1500.0, 60.0, 4, 0.4) * step(100.0, 700.0, z.abs())
                    },
                    &|_, _| K::REGO,
                );
                let t = T::new(M(v(1., 0., 0.), v(0., 0., -1.), Y), V::default());
                m.add(&gr, &t);
                for i in 0..nn {
                    let (a, b) = (f(i as f64 / nn as f64), f((i + 1) as f64 / nn as f64));
                    m.truss(a, b, w * 0.55, 2, w * 0.04, Y, K::ALU);
                    m.torus(&turny(a, b - a), w * 0.6, w * 0.10, 32, 8, if i % 4 == 0 { K::COPPER } else { K::WHITE });
                    m.beam(v(a.0, -40.0, 0.), a, w * 0.14, w * 0.14, v(1., 0., 0.), K::CONC)
                }
            }
            "halls" => {
                let at = vec3(p, "at", c);
                for i in 0..cnt {
                    let x = at + v(r * 2.6 * (i % 5) as f64, 0., -l * 1.4 * (i / 5) as f64);
                    m.turned(
                        &T::new(M(v(1., 0., 0.), Y, v(0., 0., 1.)), x),
                        &[(0.0, -r * 0.3), (r, 0.0), (r, l), (0.0, l + r * 0.3)],
                        32,
                        0.0,
                        TAU,
                        0.6,
                        K::REGO,
                    );
                    m.turned(
                        &T::new(M(v(1., 0., 0.), Y, v(0., 0., 1.)), x),
                        &[(r * 0.7, l + r * 0.1), (r * 0.7, l + r * 0.5), (0.0, l + r * 0.5)],
                        32,
                        0.0,
                        TAU,
                        0.3,
                        K::WHITE,
                    )
                }
            }
            _ => return None,
        })
    })()
    .expect("the bundled base records use declared parts")
}
