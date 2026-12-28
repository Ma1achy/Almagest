pub fn lander(j: &J, r: &Rec) -> Result<Craft, crate::request::Fault> {
    let level = j.n("craft.level", j.n("when", 1969.0));
    let w = World::of(j);
    let t = tech(level);
    let st = style(j, r, level);
    let hd = Hand::of(r);
    let mut c = Craft { id: r.id.clone(), ..Default::default() };
    let b = burn(&j.s("craft.fuel.0", "storable"));
    let f = [fuel(b)];
    let crew = j.n("need.crew", 2.0);
    let days = j.n("need.days", 3.0);
    let load = j.n("need.load", 300.0);
    let vo = w.round();
    let up = j.n("need.up", vo * 1.06 + 100.0);
    let down = j.n("need.down", vo * 1.10 + 330.0);
    let cabin = crew * t.cabin * 0.42 * (r.height / 1.7).powi(2).max(0.5) + crew * days * 14.0 * j.n("craft.cabin", 1.0);
    let one = |dv: f64, load: f64, lift: f64| {
        stack(&f, &[1.0], dv, load, &w, &t, Back::No, lift, st.sym, 1.0, 0.0).ok_or(crate::request::Fault::MissingFormation)
    };
    let (a, ma) = one(up, cabin + crew * 90.0, 2.0)?;
    let (de, md) = one(down, ma + load, 1.75)?;
    let (a, de) = (&a[0], &de[0]);
    let n = st.sym.max(3);
    let ball = |s: &Stage| {
        let (x, y) = s.vol();
        (
            (3.0 * x / (4.0 * PI * (n as f64 / 2.0).max(1.0))).powf(1.0 / 3.0),
            (3.0 * y / (4.0 * PI * (n as f64 / 2.0).max(1.0))).powf(1.0 / 3.0),
        )
    };
    let (d1, d2) = ball(de);
    let rt = d1.max(d2);
    let core = de.re.max(0.4) * 0.8;
    let half = core * 0.9 + 2.0 * rt;
    let hb = 2.0 * rt * 1.12 + 0.25;
    let clear = r.step.max(0.17) * 2.2 + 0.3;
    let bl = 2.75 * (de.re - de.rt);
    let zb = clear + bl * 0.62;
    let mut m = Mesh::new();
    let e = tt(v(0., 0., clear));
    engine(&mut m, &e, de.re, de.rt, b, level, &st, r.seed);
    c.fires.push(Fire {
        p: e.p,
        dir: v(0., 0., -1.),
        re: de.re,
        burn: b,
        thrust: de.thrust,
        piece: 0,
        stage: 0,
        eps: de.eps,
        pc: t.pc,
        small: false,
    });
    let zt = zb + hb;
    let sides = n * 2;
    let grown = st.join == "grown" || st.join == "spun";
    let mut q = R::new(r.seed, 4);
    let ring = |z: f64, k: f64| -> Vec<V> {
        (0..sides)
            .map(|i| round(TAU * (i as f64 + 0.5) / sides as f64) * (half * k / (PI / sides as f64).cos()) + v(0., 0., z))
            .collect()
    };
    if grown {
        for i in 0..n {
            let a = TAU * (i as f64 + 0.5) / n as f64 + PI / n as f64;
            let rr = if i % 2 == 0 { d1 } else { d2 };
            let p = round(a) * (core * 0.9 + rt) + v(0., 0., zb + rt * 1.1);
            m.ball(&tt(p), rr, 40, st.tank);
            m.torus(&tt(p), rr * 1.01, rr * 0.03, 40, 8, st.frame)
        }
        for i in 0..n * 2 {
            let p = |k: usize, z: f64, rr: f64| round(TAU * (k as f64 + 0.5) / (n * 2) as f64) * rr + v(0., 0., z);
            m.rod(p(i, zb, half * 0.75), p(i + 1, zt, half * 0.9), 0.035 * half * 0.6, 10, st.frame);
            m.rod(p(i + 1, zb, half * 0.75), p(i, zt, half * 0.9), 0.035 * half * 0.6, 10, st.frame);
            m.rod(p(i, zt, half * 0.9), p(i + 1, zt, half * 0.9), 0.05 * half * 0.6, 10, st.frame);
            m.rod(p(i, zb, half * 0.75), p(i + 1, zb, half * 0.75), 0.05 * half * 0.6, 10, st.frame)
        }
    } else {
        let films = [K::GOLD, K::GOLD, K::KAPTON, K::DARK, K::GOLD, K::FOIL];
        let pick: Vec<K> = (0..sides).map(|_| films[q.i(6)]).collect();
        let nz = 5;
        let g: Vec<Vec<V>> = (0..=nz)
            .map(|i| {
                let u = i as f64 / nz as f64;
                ring(mix(zb, zt, u), if i == 0 || i == nz { 0.985 } else { 1.0 + 0.004 * q.n() })
            })
            .collect();
        loft(&mut m, &T::ONE, &g, true, 0.3, &|_, k| Some(pick[k]));
        for (z, kk) in [(zb, K::GOLD), (zt, K::DARK)] {
            let g = ring(z, 0.985);
            for i in 0..sides {
                if z == zb {
                    m.tri(v(0., 0., z), g[(i + 1) % sides], g[i], None, kk)
                } else {
                    m.tri(v(0., 0., z), g[i], g[(i + 1) % sides], None, kk)
                }
            }
        }
        for i in 0..sides {
            let (a, b) = (ring(zb, 1.004)[i], ring(zt, 1.004)[i]);
            m.beam(a, b, 0.05, 0.03, round(TAU * (i as f64 + 0.5) / sides as f64), K::ALU);
            let (a, b) = (ring(zt, 1.0)[i], ring(zt, 1.0)[(i + 1) % sides]);
            m.beam(a, b, 0.05, 0.05, v(0., 0., 1.), K::ALU);
            if i % 2 == 1 {
                let c = round(TAU * (i as f64 + 1.0) / sides as f64);
                let f = face(c * (half * 1.01) + v(0., 0., mix(zb, zt, 0.5)), c, v(0., 0., 1.));
                m.block(&f, v(hb * 0.62, half * 0.5, 0.16), 0.03, films[q.i(6)])
            }
        }
    }
    let land = md - de.prop;
    let reach = (zt + 2.2) * 0.72 + half * 0.6;
    let pad = ((land * w.g * 1.5 / n as f64 / 7e3) / PI).sqrt().max(0.28);
    let thick = 0.05 * (land / 7000.0).powf(1.0 / 3.0) + 0.02;
    for i in 0..n {
        let a = TAU * i as f64 / n as f64 - PI * 0.5;
        strut_leg(
            &mut m,
            &T::ONE,
            a,
            round(a) * (half * 0.98) + v(0., 0., zt - 0.1),
            round(a) * reach + v(0., 0., pad * 0.16),
            0.55,
            thick,
            pad,
            if grown { st.frame } else { K::GOLD },
        );
        if r.sight > 0.2 && i > 0 {
            let p = round(a) * reach;
            m.rod(p, p + round(a) * 0.4 + v(0., 0., -0.0), 0.012, 6, K::ALU)
        }
    }
    if r.plan != "two" && !r.water {
        for i in 0..n {
            let a = TAU * i as f64 / n as f64 - PI * 0.5;
            let c0 = round(a);
            let y = v(-c0.1, c0.0, 0.0);
            let (p, q) = (c0 * (half * 1.0) + v(0., 0., zt), c0 * (reach * 0.95) + v(0., 0., 0.35));
            let k = ((q - p).len() / (r.step.max(0.12) * 1.7)) as usize;
            for sg in [-1.0, 1.0] {
                let o = y * (hd.hatch * 0.28 * sg) + v(0., 0., thick * 1.5);
                m.rod(p + o, q + o, hd.grip * 1.1, 8, st.frame)
            }
            for e in 1..k {
                let b = p.mix(q, e as f64 / k as f64) + v(0., 0., thick * 1.5);
                m.rod(b - y * (hd.hatch * 0.28), b + y * (hd.hatch * 0.28), hd.grip * 1.1, 8, st.frame)
            }
        }
    } else if r.limbs >= 2.0 && !r.water {
        let a = -PI * 0.5;
        let (p, q) = (round(a) * (half * 1.06 + 0.05) + v(0., 0., zt - 0.1), round(a) * (reach * 0.93) + v(0., 0., 0.75));
        ladder(&mut m, p + round(a) * 0.10 + v(0., 0., 0.1), q + v(0., 0., 0.12), v(1., 0., 0.), &hd, r.step.max(0.12) * 1.5);
        m.block(&tt(round(a) * (half + 0.42) + v(0., 0., zt + 0.03)), v(0.95, 0.85, 0.05), 0.01, K::ALU);
        for s in [-1.0, 1.0] {
            m.sweep(
                &[
                    round(a) * (half + 0.1) + v(0.46 * s, 0., zt + 0.05),
                    round(a) * (half + 0.1) + v(0.46 * s, 0., zt + 0.65),
                    round(a) * (half + 0.8) + v(0.46 * s, 0., zt + 0.6),
                    round(a) * (half + 0.8) + v(0.46 * s, 0., zt + 0.05),
                ],
                0.018,
                8,
                K::YELLOW,
            )
        }
    }
    c.piece("below", m, CLEAN);
    let mut m = Mesh::new();
    let vol = crew * 2.6 * (r.height / 1.7).powi(3).max(0.4) * j.n("craft.cabin", 1.0);
    let rc = pow3(vol / 5.0).max(r.height * 0.62);
    let zc = zt + 0.18;
    let hd2 = if st.join == "grown" {
        K::NACRE
    } else if st.join == "spun" {
        K::KEVLAR
    } else {
        K::HULL
    };
    let (t1, t2) = {
        let (x, y) = a.vol();
        (pow3(3.0 * x / (4.0 * PI)), pow3(3.0 * y / (4.0 * PI)))
    };
    engine(&mut m, &tt(v(0., 0.25 * rc, zt - 0.9 * a.re)), a.re.min(0.6), a.re.min(0.6) / 6.8, b, level, &st, 8);
    if grown {
        let zz = zc + rc * 1.15;
        if st.join == "spun" {
            m.ball(&tt(v(0., 0., zz)), rc * 1.2, 48, K::KEVLAR);
            for i in 0..n {
                let t = T::new(
                    M::rot(v(0., 0., 1.), PI * i as f64 / n as f64).mul(&M::look(v(1., 0., 0.), v(0., 0., 1.))),
                    v(0., 0., zz),
                );
                m.torus(&t, rc * 1.21, 0.03, 48, 8, K::SILK)
            }
        } else {
            let g: Vec<Vec<V>> = (0..=30)
                .map(|i| {
                    let u = i as f64 / 30.0;
                    let a = PI * u;
                    let rr = rc * 1.25 * a.sin().max(0.0).powf(0.8) * (1.0 + 0.03 * (u * 40.0).sin());
                    (0..64)
                        .map(|k| {
                            let b = TAU * k as f64 / 64.0;
                            round(b) * (rr * (1.0 + 0.06 * (n as f64 * b).cos())) + v(0., 0., zz - rc * 1.2 * a.cos())
                        })
                        .collect()
                })
                .collect();
            loft(&mut m, &T::ONE, &g, true, 1.0, &|_, _| Some(K::NACRE))
        }
        for i in 0..n {
            let a = TAU * (i as f64 + 0.5) / n as f64;
            m.rod(round(a) * (half * 0.6) + v(0., 0., zt), round(a) * (rc * 0.9) + v(0., 0., zz - rc * 0.5), 0.06, 12, st.frame)
        }
        let eg = |b: f64, h: f64| -> V {
            let rr = rc * 1.25 * h.sin().max(0.0).powf(0.8);
            round(b) * rr + v(0., 0., zz - rc * 1.2 * h.cos())
        };
        for i in 0..n * 2 {
            let b = TAU * (i as f64 + 0.5) / (n * 2) as f64;
            let q: Vec<V> = (2..=28).map(|k| eg(b, PI * k as f64 / 30.0) * 1.0).collect();
            for w in q.windows(2) {
                m.rod(w[0], w[1], rc * 0.028, 8, st.frame)
            }
        }
        for h in [0.30, 0.66] {
            let e = eg(0.0, PI * h);
            m.torus(&tt(v(0., 0., e.2)), e.0, rc * 0.030, 96, 8, st.frame)
        }
        if st.eyes {
            for i in 0..n * 2 {
                let b = TAU * i as f64 / (n * 2) as f64;
                let p = eg(b, PI * 0.56);
                let d = (round(b) + v(0., 0., 0.12)).norm();
                parts::window(&mut m, &face(p + d * (rc * 0.05), d, v(0., 0., 1.)), rc * 0.13, 1.9)
            }
        }
        parts::port(&mut m, &tt(v(0., 0., zz + rc * 1.24)), rc * 0.34, &hd, false);
        for i in 0..n {
            let b = TAU * (i as f64 + 0.25) / n as f64;
            let p = eg(b, PI * 0.82);
            quad(&mut m, &face(p, (round(b) + v(0., 0., 0.6)).norm(), v(0., 0., 1.)), rc * 0.24, st.frame);
            m.rod(
                eg(b + 0.5, PI * 0.9),
                eg(b + 0.5, PI * 0.9) + (round(b + 0.5) * 0.5 + v(0., 0., 1.)) * (rc * 0.55),
                0.010,
                6,
                K::STEEL,
            )
        }
        c.tall = zz + rc * 1.3
    } else {
        let ax = T::new(M::look(v(0., 1., 0.), v(0., 0., 1.)), v(0., -rc * 0.95, zc + rc * 1.02));
        let fr = |k: usize| TAU * (k as f64 + 0.5) / 12.0;
        let g: Vec<Vec<V>> = [(-0.55, 0.50), (-0.30, 0.80), (0.0, 1.0), (1.35, 1.0), (1.75, 0.82), (2.05, 0.80)]
            .iter()
            .map(|(z, s)| (0..12).map(|k| v(rc * s * fr(k).cos() * 1.03, rc * s * fr(k).sin() * 1.03, rc * z)).collect())
            .collect();
        let pk = [K::WHITE, K::DARK, K::FOIL, K::HULL, K::DARK, K::HULL];
        loft(&mut m, &ax, &g, true, 0.2, &|i, k| Some(pk[(hash2((i * 13 + k) as u64, r.seed + 3) % 6) as usize]));
        for (gg, flip) in [(&g[0], true), (&g[5], false)] {
            let c0 = gg.iter().fold(V::default(), |a, b| a + *b) / 12.0;
            for k in 0..12 {
                let (a, b) = (ax.ap(gg[k]), ax.ap(gg[(k + 1) % 12]));
                if flip {
                    m.tri(ax.ap(c0), b, a, None, K::HULL)
                } else {
                    m.tri(ax.ap(c0), a, b, None, K::DARK)
                }
            }
        }
        let _ = hd2;
        for s in [-1.0, 1.0] {
            let c0 = v(0.52 * rc * s, -rc * 1.44, zc + rc * 1.35);
            let n0 = v(0.42 * s, -1.0, -0.12).norm();
            let f = face(c0, n0, v(0., 0., 1.));
            let q = [(0.26, -0.30 * s), (0.26, 0.26 * s), (-0.34, 0.20 * s)].map(|(a, b)| (a * rc, b * rc));
            let q = if s > 0.0 { q } else { [q[0], q[2], q[1]] };
            m.plate(&f, &q, 0.05, K::DARK);
            for k in 0..3 {
                let (a, b) = (q[k], q[(k + 1) % 3]);
                m.beam(f.ap(v(a.0, a.1, 0.03)), f.ap(v(b.0, b.1, 0.03)), 0.06, 0.04, n0, K::ALU)
            }
        }
        let hh = hd.hatch.min(rc * 0.95);
        m.block(&face(v(0., -rc * 1.50, zc + rc * 0.52), v(0., -1., 0.), v(0., 0., 1.)), v(hh, hh, 0.07), 0.02, K::WHITE);
        m.torus(&face(v(0., -rc * 1.55, zc + rc * 0.52), v(0., -1., 0.), v(0., 0., 1.)), 0.1, 0.014, 16, 6, K::STEEL);
        for (s, rr) in [(-1.0, t1), (1.0, t2)] {
            let p = v(s * (rc * 0.95 + rr * 0.62), rc * 0.25, zc + rr * 1.05);
            m.ball(&tt(p), rr, 36, if s < 0.0 { K::GOLD } else { K::KAPTON });
            m.block(&tt(p + v(s * -0.2 * rr, 0., -rr * 0.3)), v(rr * 1.6, rr * 1.7, rr * 1.2), 0.08, K::HULL)
        }
        let bk = v(0., rc * 1.55, zc + rc * 0.95);
        m.block(&tt(bk), v(rc * 1.7, rc * 0.7, rc * 1.5), 0.05, K::GOLD);
        for i in 0..5 {
            m.beam(
                bk + v(-rc * 0.75 + 0.36 * rc * i as f64, rc * 0.36, -rc * 0.7),
                bk + v(-rc * 0.75 + 0.36 * rc * i as f64, rc * 0.36, rc * 0.7),
                0.05,
                0.05,
                v(0., 1., 0.),
                K::ALU,
            )
        }
        for (x, y) in [(-1., -1.), (1., -1.), (-1., 1.), (1., 1.)] {
            let p = v(x * rc * 1.42, y * rc * 0.9 + 0.2 * rc, zc + rc * 1.12);
            m.rod(p, v(x * rc * 0.85, y * rc * 0.6 + 0.2 * rc, zc + rc * 0.9), 0.035, 8, K::ALU);
            quad(&mut m, &face(p, v(x, y * 0.6, 0.0), v(0., 0., 1.)), 0.42, K::WHITE)
        }
        let ztop = zc + rc * 2.05;
        parts::port(&mut m, &tt(v(0., rc * 0.15, ztop + 0.18)), rc * 0.36, &hd, false);
        m.rod(v(0., rc * 0.15, ztop - 0.2), v(0., rc * 0.15, ztop + 0.0), rc * 0.42, 32, K::HULL);
        parts::dish(&mut m, &face(v(rc * 1.0, rc * 0.2, ztop + 0.45), v(0.5, -0.3, 0.8), v(0., 0., 1.)), rc * 0.28);
        m.rod(v(rc * 0.85, rc * 0.2, ztop - 0.25), v(rc * 1.0, rc * 0.2, ztop + 0.40), 0.025, 8, K::ALU);
        for s in [-1.0, 1.0] {
            m.rod(v(s * rc * 0.5, -rc * 0.6, ztop - 0.1), v(s * rc * 0.62, -rc * 0.6, ztop + 0.9), 0.009, 6, K::STEEL)
        }
        m.torus(&face(v(0., -rc * 1.05, ztop + 0.12), v(0., -1., 0.2), v(1., 0., 0.)), 0.15, 0.03, 20, 8, K::GOLD);
        c.tall = ztop + 0.9
    }
    c.piece("above", m, CLEAN);
    c.wide = reach + pad;
    c.fact("mass", md);
    c.fact("thrust", de.thrust);
    c.fact("up", up);
    c.fact("down", down);
    c.fact("fuel", a.prop + de.prop);
    c.fact("g", w.g);
    Ok(c)
}
