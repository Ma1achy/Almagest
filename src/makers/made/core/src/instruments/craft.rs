pub fn craft(m: &mut Mesh, g: &G, r: &Rec, p: &Plan, sun: V) {
    let mut q = R::new(r.seed, 1);
    let vol = (p.mass / 130.0).max(0.02);
    let aimed = r.aim.as_str();
    let tele = matches!(r.sig, Sig::Light | Sig::Heat) && aimed == "sky";
    let far = p.cells <= 0.0;
    let ny = {
        let s = v(sun.0, 0., sun.2);
        if s.len() > 0.05 {
            s.norm()
        } else {
            X
        }
    };
    let wingt = |s: f64, at: V| {
        let z = Y * s;
        T::new(M(ny.cross(z), ny, z), at)
    };
    let look = M::ONE;
    if tele && p.shades > 0 {
        return cold_eye(m, g, r, p, sun);
    }
    if tele && p.shades == 0 {
        let (d, l) = (p.d, p.f.min(p.d * 4.6));
        let rr = d * 0.5 * 1.14;
        let s = g.seg(rr).max(40);
        let t = T::ONE;
        m.turned(
            &t,
            &[
                (rr * 1.28, -l * 0.42),
                (rr * 1.34, -l * 0.40),
                (rr * 1.34, -l * 0.04),
                (rr * 1.05, 0.0),
                (rr, 0.02 * l),
                (rr, l * 0.60),
            ],
            s,
            0.0,
            TAU,
            0.2,
            K::FOIL,
        );
        m.turned(&t, &[(0.0, -l * 0.42), (rr * 1.28, -l * 0.42)], s, 0.0, TAU, 0.2, K::FOIL);
        for z in [0.02, 0.16, 0.30, 0.44, 0.60] {
            m.turned(
                &T::at(Z * (l * z)),
                &[(rr, -0.05), (rr * 1.025, -0.04), (rr * 1.025, 0.04), (rr, 0.05)],
                s,
                0.0,
                TAU,
                0.2,
                K::ALU,
            )
        }
        m.turned(&t, &[(rr * 0.965, l * 0.60), (rr * 0.90, l * 0.2), (rr * 0.90, -0.02 * l)], s, 0.0, TAU, 0.6, K::VELVET);
        m.turned(&t, &[(rr, l * 0.60), (rr * 0.965, l * 0.60)], s, 0.0, TAU, 0.2, K::ALU);
        let mp: Vec<(f64, f64)> = (0..=12)
            .map(|i| {
                let x = mix(d * 0.5, d * 0.13, i as f64 / 12.0);
                (x, x * x / (4.0 * p.f))
            })
            .collect();
        m.turned(&t, &mp, s, 0.0, TAU, 1.0, K::SILVERED);
        m.turned(&t, &[(d * 0.13, 0.0), (d * 0.10, l * 0.26)], 28, 0.0, TAU, 0.3, K::VELVET);
        m.turned(
            &T::at(Z * (l * 0.5)),
            &[(0.0, 0.0), (d * p.hole * 0.5, 0.0), (d * p.hole * 0.5, l * 0.06), (0.0, l * 0.06)],
            28,
            0.0,
            TAU,
            0.3,
            K::DARK,
        );
        for i in 0..4 {
            let a = PI * 0.5 * i as f64 + 0.6;
            m.beam(polar(rr * 0.94, a, l * 0.52), polar(d * 0.1, a, l * 0.52), 0.012, 0.10, Z, K::DARK)
        }
        let lid = T::new(M::rot(Y, -(1.9)), v(-rr, 0., l * 0.605));
        m.turned(
            &T::new(lid.m, lid.ap(v(rr * 1.0, 0., 0.))),
            &[(0.0, -0.03), (rr * 1.02, -0.03), (rr * 1.02, 0.03), (0.0, 0.04)],
            s,
            0.0,
            TAU,
            0.2,
            K::FOIL,
        );
        for y in [-0.3, 0.3] {
            m.block(&T::at(v(-rr * 1.02, y, l * 0.60)), v(0.18, 0.16, 0.2), 0.02, K::ALU)
        }
        for s2 in [-1.0, 1.0] {
            panels(m, g, &wingt(s2, v(0., s2 * rr * 1.02, l * 0.10)), p.cells * 0.5, (p.cells * 0.5 / 2.6).sqrt().max(0.4));
            let c = v(s2 * rr * 1.05, 0., l * 0.02);
            m.rod(c, c + X * (s2 * 1.6), 0.03, 8, K::ALU);
            dish(
                m,
                g,
                &turn(v(s2 * 0.4, -0.3, -0.85), X, c + X * (s2 * 1.7)),
                p.send.clamp(0.4, 2.0),
                p.send.clamp(0.4, 2.0) * 0.4,
                0.05,
                K::WHITE,
                K::ALU,
                0.0,
            )
        }
        for i in 0..12 {
            let a = TAU * i as f64 / 12.0;
            if i % 3 == 1 {
                continue;
            }
            let h = l * q.r(0.12, 0.2);
            m.block(
                &T::new(M::rot(Z, a), polar(rr * 1.345, a, -l * 0.22 + 0.05 * q.n())),
                v(0.06, rr * 0.5, h),
                0.02,
                [K::WHITE, K::FOIL, K::RAD][q.i(3)],
            )
        }
        for i in 0..10 {
            let a = TAU * i as f64 / 10.0 + 0.2;
            let z = l * (0.05 + 0.1 * (i % 5) as f64);
            if g.sees(0.02) {
                let c = polar(rr * 1.03, a, z);
                m.rod(c, c + Z * 0.5, 0.018, 8, K::YELLOW)
            }
        }
        for i in 0..3 {
            let a = 2.4 + 0.5 * i as f64;
            eye(m, &turn(polar(0.5, a, 0.85), X, polar(rr * 1.4, a, -l * 0.02)), 0.12, 0.5, K::WHITE)
        }
        return;
    }
    let flat = aimed == "swarm";
    let b = if flat {
        let s = (vol / 0.16f64).sqrt();
        v(s * 1.6, s, 0.16)
    } else if far {
        let s = vol.cbrt();
        v(s * 1.5, s * 1.5, s * 0.55)
    } else {
        let s = (vol / 1.5).cbrt();
        v(s, s, s * 1.5)
    };
    let h = b * 0.5;
    let skin = if far {
        K::DARK
    } else if flat {
        K::ALU
    } else {
        [K::GOLD, K::KAPTON, K::FOIL][q.i(3)]
    };
    if far {
        let ra = h.0 * 1.05;
        m.turned(&T::ONE, &[(0.0, -h.2), (ra, -h.2), (ra, h.2), (0.0, h.2)], 10, 0.0, TAU, 0.1, K::GOLD);
        for i in 0..10 {
            let a = TAU * (i as f64 + 0.5) / 10.0;
            if i % 3 != 1 {
                m.block(
                    &T::new(M::rot(Z, a), polar(ra * 0.955, a, 0.)),
                    v(0.04, ra * 0.46, h.2 * 1.6),
                    0.01,
                    [K::RAD, K::KAPTON, K::ALU][i % 3],
                )
            }
        }
    } else {
        wrapped(m, g, &T::new(look, V::default()), b, skin, r.seed)
    }
    if !far {
        let a = p.radiator * 0.5;
        let w = b.0 * 0.92;
        let l = (a / w).min(b.2 * 0.96);
        for s in [-1.0, 1.0] {
            m.slab(&T::at(Y * (s * (h.1 + 0.03))), v(w, 0.035, l), K::RAD)
        }
    }
    if !far && aimed != "swarm" {
        jet(m, v(0., 0., -h.2), -Z, 0.10 + b.0 * 0.07);
        m.turned(
            &T::at(Z * (-h.2 - 0.05)),
            &[(h.0 * 0.62, -0.08), (h.0 * 0.66, -0.08), (h.0 * 0.66, 0.06), (h.0 * 0.62, 0.06)],
            40,
            0.0,
            TAU,
            0.2,
            K::ALU,
        )
    }
    if g.sees(0.02) {
        for i in 0..8 {
            let c =
                v(if i & 1 == 0 { h.0 } else { -h.0 }, if i & 2 == 0 { h.1 } else { -h.1 }, if i & 4 == 0 { h.2 } else { -h.2 });
            let o = v(c.0.signum(), 0., 0.);
            if !flat {
                jet(m, c * 0.96 + o * 0.04, (o + v(0., c.1.signum(), 0.) * 0.4).norm(), 0.022)
            }
        }
        for i in 0..2 {
            eye(
                m,
                &turn(v(-0.6 + 1.2 * i as f64, 0.4, -0.7), X, v((i as f64 - 0.5) * h.0, h.1 * 0.6, -h.2)),
                0.055,
                0.22,
                K::DARK,
            )
        }
    }
    match (aimed, r.sig) {
        ("world", Sig::Heat) | ("world", Sig::Light) => {
            let big = p.d.clamp(0.3, 1.6);
            let w = 1;
            let _ = w;
            for (i, (x, y)) in [(-0.22, -0.2), (0.24, 0.22)].into_iter().enumerate() {
                let s = v(b.0 * 0.44, b.1 * 0.48, 0.35 + big * 0.5);
                let c = v(x * b.0, y * b.1, h.2 + s.2 * 0.5);
                wrapped(m, g, &T::at(c), s, if i == 0 { K::FOIL } else { K::DARK }, r.seed + 5 + i as u64);
                eye(m, &T::at(c + Z * (s.2 * 0.5)), big * (0.40 - 0.1 * i as f64), big * 0.55, K::KAPTON);
                let ct = turn(Y * if i == 0 { -1.0 } else { 1.0 }, X, c + Y * (if i == 0 { -1.0 } else { 1.0 } * s.1 * 0.5));
                m.turned(
                    &ct,
                    &[(0.14, 0.0), (0.36, 0.42), (0.345, 0.42), (0.10, 0.03), (0.0, 0.03)],
                    4,
                    PI / 4.0,
                    TAU + PI / 4.0,
                    0.1,
                    K::FOIL,
                )
            }
            for (x, y) in [(0.3, -0.36), (-0.36, 0.34)] {
                let c = v(x * b.0, y * b.1, h.2);
                m.turned(&T::at(c), &[(0.05, 0.0), (0.05, 0.25), (0.13, 0.5)], 20, 0.0, TAU, 0.3, K::ALU)
            }
        }
        ("world", Sig::Radio) => {
            let l = p.d.clamp(3.0, 16.0);
            let w = l * 0.13;
            let t = T::new(M(X, Y, Z), v(0., 0., h.2 + 0.25));
            let n = 5;
            for i in 0..n {
                let x = (i as f64 - (n - 1) as f64 * 0.5) * l / n as f64;
                m.block(&T::new(t.m, t.ap(v(x, 0., 0.))), v(l / n as f64 * 0.985, w, 0.10), 0.01, K::WHITE);
                if g.sees(0.02) {
                    for j in 0..6 {
                        m.slab(
                            &T::new(t.m, t.ap(v(x, w * (j as f64 / 5.0 - 0.5) * 0.9, 0.055))),
                            v(l / n as f64 * 0.95, w * 0.14, 0.012),
                            K::KAPTON,
                        )
                    }
                }
            }
            for s in [-1.0, 1.0] {
                bar(m, g, v(s * h.0, 0., -h.2 * 0.5), v(s * l * 0.42, 0., h.2 + 0.2), 0.03, K::ALU)
            }
        }
        ("time", _) => {
            let ring = |n: usize, rr: f64, m: &mut Mesh| {
                for i in 0..n {
                    let a = TAU * i as f64 / n as f64 + n as f64;
                    let c = polar(rr, a, h.2 + 0.04);
                    let hh = b.0 * 0.34;
                    m.rod(c, c + Z * hh, b.0 * 0.012, 8, K::WHITE);
                    if g.sees(0.01) {
                        let k = 40;
                        for j in 0..k {
                            let e = |j: usize| c + polar(b.0 * 0.036, TAU * 5.0 * j as f64 / k as f64, hh * j as f64 / k as f64);
                            m.tube(e(j), e(j + 1), 0.006, 5, K::ALU)
                        }
                    }
                    m.turned(&T::at(c), &[(b.0 * 0.05, 0.0), (b.0 * 0.05, 0.03), (0.0, 0.03)], 14, 0.0, TAU, 0.2, K::ALU)
                }
            };
            m.turned(&T::at(Z * h.2), &[(h.0 * 0.92, 0.0), (h.0 * 0.92, 0.04), (0.0, 0.04)], 40, 0.0, TAU, 0.2, K::WHITE);
            ring(4, h.0 * 0.25, m);
            ring(8, h.0 * 0.70, m);
            m.turned(&T::at(v(h.0 * 0.8, h.1 * 0.8, h.2)), &[(0.08, 0.0), (0.08, 0.02), (0.0, 0.09)], 18, 0.0, TAU, 0.9, K::GLASS)
        }
        ("speak", _) | (_, Sig::Send) => {
            let d = p.d;
            for (i, s) in [-1.0, 1.0].into_iter().enumerate() {
                let c = v(s * (h.0 + d * 0.62), 0., h.2 * 0.75);
                let focus = v(s * h.0 * 0.55, 0., h.2 + 0.12);
                let tl = (Z + (focus - c).norm()).norm();
                let t = turn(tl, Y, c - tl * (d * 0.1));
                dish(m, g, &t, d, d * 0.75, 0.0, if i == 0 { K::KAPTON } else { K::WHITE }, K::DARK, 0.02);
                m.beam(v(s * h.0, 0., h.2 * 0.5), t.ap(-Z * 0.12), 0.09, 0.07, Y, K::ALU);
                for j in 0..6 {
                    let e = v(s * h.0 * 0.45, (j as f64 - 2.5) * 0.13, h.2);
                    m.cone(e, e + (c - e).norm() * 0.30, 0.02, 0.055, 14, false, K::ALU)
                }
            }
            m.truss(v(0., 0., h.2), v(0., 0., h.2 + 1.2), 0.4, 3, 0.015, X, K::ALU);
            dish(m, g, &T::at(v(0., -0.1, h.2 + 1.2)), 0.8, 0.4, 0.0, K::WHITE, K::ALU, 0.0)
        }
        ("swarm", _) => {
            for i in 0..3 {
                let w = b.0 / 3.3;
                m.slab(&T::at(v((i as f64 - 1.0) * w * 1.08, 0., h.2 + 0.01)), v(w, b.1 * 0.62, 0.02), K::WHITE)
            }
            for s in [-1.0, 1.0] {
                m.turned(
                    &T::at(v(s * b.0 * 0.36, b.1 * 0.40, h.2)),
                    &[(0.12, 0.0), (0.12, 0.05), (0.0, 0.06)],
                    20,
                    0.0,
                    TAU,
                    0.3,
                    K::DARK,
                )
            }
        }
        ("near", _) if !far => eye(m, &T::at(Z * h.2), b.0 * 0.3, b.0 * 0.6, K::FOIL),
        ("lasers", _) | (_, Sig::Strain) => {
            for e in [-1.0, 1.0] {
                let a = e * PI / 6.0;
                let d = v(a.sin(), 0., a.cos());
                let t = turn(d, Y, d * (h.2 * 0.7));
                eye(m, &t, p.d * 0.62, h.2 * 1.3, K::GOLD)
            }
        }
        _ => {}
    }
    if far {
        let d = p.send;
        let t = T::at(Z * (h.2 + 0.25));
        dish(m, g, &t, d, d * 0.36, 0.12, K::WHITE, K::ALU, 0.012);
        m.turned(&T::at(Z * h.2), &[(h.0 * 0.9, 0.0), (d * 0.16, 0.24)], 24, 0.0, TAU, 0.2, K::KAPTON);
        legs(m, g, &t, d, d * 0.36, d * 0.34, 3, d * 0.12, K::WHITE);
        m.turned(
            &T::at(t.ap(Z * (d * 0.33))),
            &[(0.0, 0.0), (d * 0.06, 0.02), (d * 0.055, d * 0.05), (0.0, d * 0.07)],
            24,
            0.0,
            TAU,
            0.4,
            K::WHITE,
        );
        m.turned(&t, &[(d * 0.05, 0.0), (d * 0.035, d * 0.17), (0.0, d * 0.17)], 20, 0.0, TAU, 0.3, K::WHITE);
        decay(m, v(-h.0, 0., -h.2 * 0.4), v(-1.0, 0., -0.22), p.heaters.clamp(1, 6));
        let bt = v(h.0, 0., -h.2 * 0.2);
        let bd = v(1.0, 0., -0.12).norm();
        let bl = 2.4;
        lattice(m, g, bt, bt + bd * bl, 0.24, 0.16, 0.24, 0.010, Z, K::ALU);
        let e = bt + bd * bl;
        m.rod(e - Z * 0.1, e + Z * 0.45, 0.06, 14, K::ALU);
        let pt = e + Z * 0.55;
        m.block(&T::at(pt), v(0.35, 0.8, 0.12), 0.02, K::DARK);
        for (i, y) in [(0, -0.28), (1, 0.05), (2, 0.32)] {
            let r0 = p.d.clamp(0.1, 0.5) * [0.55, 0.3, 0.42][i];
            let dl = v(0.55, 0.25, -0.8).norm();
            eye(m, &turn(dl, Y, pt + v(0.1, y, 0.1)), r0, r0 * [4.2, 3.0, 2.0][i], [K::WHITE, K::DARK, K::KAPTON][i])
        }
        for (u, k) in [(0.35, K::KAPTON), (0.62, K::WHITE)] {
            m.block(&T::new(M::look(bd, Y), bt + bd * (bl * u) + Z * 0.2), v(0.3, 0.3, 0.35), 0.02, k)
        }
        if p.boom > 0.0 {
            mast(m, g, v(0., -h.1, 0.), v(0.12, -1.0, -0.12), p.boom, true)
        }
        for s in [-1.0, 1.0] {
            m.rod(v(0., h.1 * 0.9, -h.2), v(s * 7.0, 5.0, -5.0), 0.006, 6, K::STEEL)
        }
        jet(m, Z * -h.2, -Z, 0.14);
        m.ball(&T::at(Z * (-h.2 * 0.9)), h.0 * 0.45, 24, K::KAPTON);
        return;
    }
    let one = p.cool > 0.0 && aimed == "world" || flat;
    let wide = if flat { b.0 * 0.9 } else { b.0.max(b.2 * 0.7) * 0.95 };
    if one {
        panels(m, g, &wingt(1.0, Y * h.1), p.cells, wide);
        if !flat {
            mast(m, g, v(0., -h.1, 0.), v(0., -1., 0.2), p.boom.max(3.0), p.boom > 0.0)
        }
    } else {
        for s in [-1.0, 1.0] {
            panels(m, g, &wingt(s, Y * (s * h.1)), p.cells * 0.5, wide);
        }
        if p.boom > 0.0 {
            mast(m, g, v(-h.0, 0., 0.), -X, p.boom, true)
        }
    }
    if p.send > 0.0 && !matches!(aimed, "speak" | "swarm") {
        let d = p.send.clamp(0.25, 4.0);
        let c = v(-h.0 - 0.3, h.1 * 0.4, if aimed == "world" { h.2 } else { -h.2 });
        m.rod(v(-h.0, h.1 * 0.4, c.2 * 0.5), c, 0.03, 10, K::ALU);
        let dir = if aimed == "world" { Z } else { v(-0.5, 0., -0.85).norm() };
        let t = turn(dir, Y, c + dir * 0.12);
        dish(m, g, &t, d, d * 0.4, 0.05, K::WHITE, K::ALU, 0.0);
        legs(m, g, &t, d, d * 0.4, d * 0.38, 3, 0.05, K::ALU);
        m.rod(t.ap(Z * (d * 0.36)), t.ap(Z * (d * 0.40)), 0.035, 12, K::ALU)
    }
}
