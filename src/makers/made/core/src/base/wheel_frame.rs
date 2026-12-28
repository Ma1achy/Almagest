pub fn build(s: &mut Scene, r: &Rec, w: &Wheel, base: &T, full: bool, night: bool) -> Vec<V> {
    let h = Hand::of(r);
    let mut q = R::new(r.seed, 41);
    let glass = r.raw.n("shape.glass", 0.33) * PI;
    let (big, tr) = (w.big, w.tube);
    let mut lamps = vec![];
    if full {
        lamps = w.valley.furnish(s, base, r, 1.0)
    }
    let seg = 360;
    let mut m = Mesh::new();
    let nb = 40;
    let b0 = PI - glass;
    for i in 0..seg {
        let (a0, a1) = (TAU * i as f64 / seg as f64, TAU * (i + 1) as f64 / seg as f64);
        for j in 0..nb {
            let (c0, c1) = (-b0 + 2.0 * b0 * j as f64 / nb as f64, -b0 + 2.0 * b0 * (j + 1) as f64 / nb as f64);
            let e = [(a0, c0), (a1, c0), (a1, c1), (a0, c1)];
            let uv = e.map(|x| (x.0 * big, x.1 * tr));
            let p = e.map(|x| w.skin(x.0, x.1, tr));
            m.quadn(p.map(|t| t.p), p.map(|t| t.m.2), uv, K::HULL);
            let p = e.map(|x| w.skin(x.0, x.1, tr - 0.6));
            m.quadn([p[0].p, p[3].p, p[2].p, p[1].p], p.map(|t| -t.m.2), [uv[0], uv[3], uv[2], uv[1]], K::LIME)
        }
    }
    let ribs = 120;
    let np = 10;
    let gl = |a: f64, k: f64, rad: f64| w.skin(a, b0 + 2.0 * glass * k, rad);
    for i in 0..ribs {
        let a = TAU * i as f64 / ribs as f64;
        for j in 0..np * 2 {
            m.beam(
                gl(a, j as f64 / (2 * np) as f64, tr - 0.8).p,
                gl(a, (j + 1) as f64 / (2 * np) as f64, tr - 0.8).p,
                0.55,
                1.5,
                gl(a, (j as f64 + 0.5) / (2 * np) as f64, tr).m.2,
                K::WHITE,
            )
        }
    }
    for j in 0..=np {
        for i in 0..seg {
            let (a0, a1) = (TAU * i as f64 / seg as f64, TAU * (i + 1) as f64 / seg as f64);
            let k = j as f64 / np as f64;
            m.beam(gl(a0, k, tr - 0.35).p, gl(a1, k, tr - 0.35).p, 0.30, 0.6, gl(a0, k, tr).m.2, K::WHITE)
        }
    }
    for i in 0..seg {
        let (a0, a1) = (TAU * i as f64 / seg as f64, TAU * (i + 1) as f64 / seg as f64);
        for j in 0..np {
            let (k0, k1) = (j as f64 / np as f64, (j + 1) as f64 / np as f64);
            let e = [(a0, k0), (a1, k0), (a1, k1), (a0, k1)];
            let clear = j % 3 != 1 || hash2(i as u64 / 3, j as u64 + 900) % 11 == 0;
            let p = e.map(|x| gl(x.0, x.1, tr));
            m.quadn(
                p.map(|t| t.p),
                p.map(|t| t.m.2),
                e.map(|x| (x.0 * big, x.1 * 2.0 * glass * tr)),
                if clear { K::GLASS } else { K::PANE },
            )
        }
    }
    if full {
        let b_low = PI * 0.5 - (w.deep / tr).asin() + 0.30;
        let hb = (b0 - b_low) / 5.0;
        for i in 0..seg * 2 {
            let (a0, a1) = (TAU * i as f64 / (seg * 2) as f64, TAU * (i + 1) as f64 / (seg * 2) as f64);
            let part = ((i as f64 / (seg * 2) as f64) * w.valley.uses.len() as f64) as usize;
            let farm = w.valley.uses[part] == Use::Farm;
            for sg in [-1.0, 1.0] {
                for l in 0..5 {
                    let id = hash2(i as u64 / 4 + 4000 * l, (sg + 2.0) as u64);
                    if id % 9 < if farm { 5 } else { 3 } {
                        continue;
                    }
                    let b = sg * (b_low + hb * (l as f64 + 0.15));
                    let b2 = sg * (b_low + hb * (l as f64 + 0.80));
                    let p = |a: f64, b: f64, d: f64| w.skin(a, b, tr - 0.65 - d).p;
                    let q = [p(a0, b, 0.1), p(a1, b, 0.1), p(a1, b2, 0.1), p(a0, b2, 0.1)];
                    let k = if farm {
                        K::LEAFY
                    } else if night {
                        match id % 5 {
                            0 => K::LEAF,
                            1 => K::OCHRE,
                            _ => K::NIGHTWALL,
                        }
                    } else {
                        match id % 5 {
                            0 | 4 => K::CITY,
                            1 | 2 => K::LIME,
                            _ => K::OCHRE,
                        }
                    };
                    if sg > 0.0 {
                        m.quad(q[1], q[0], q[3], q[2], k)
                    } else {
                        m.quad(q[0], q[1], q[2], q[3], k)
                    }
                    if !night && (id % 5 == 1 || id % 5 == 2 || farm) {
                        let mut z = R(id ^ (i as u64) << 9);
                        let n = q[0].mix(q[2], 0.5);
                        let inn = (p((a0 + a1) * 0.5, (b + b2) * 0.5, 1.0) - n).norm();
                        for _ in 0..120 {
                            let (u, w) = (z.u(), z.u());
                            let c = q[0].mix(q[1], u).mix(q[3].mix(q[2], u), w) + inn * z.r(0.05, 0.5);
                            let nn = (inn + z.ball() * 0.8).norm();
                            let (x, y) = frame(nn);
                            let r = z.r(0.45, 0.95);
                            m.quadn(
                                [c - x * r, c - y * r, c + x * r, c + y * r],
                                [nn; 4],
                                [(c.0, c.1), (c.0 + 0.1, c.1), (c.0, c.1 + 0.1), (c.0, c.1)],
                                [K::LAWN, K::LEAFY, K::LAWN, K::LEAFY, K::LEAFY, K::LEAFY, K::LAWN, K::BLOOM][z.i(8)],
                            )
                        }
                    }
                    let wide = 2.2 + (id >> 8 & 255) as f64 / 255.0 * 1.6;
                    let e = [p(a0, b, 0.0), p(a1, b, 0.0), p(a1, b, wide), p(a0, b, wide)];
                    let up = -w.skin(a0, 0.0, 1.0).m.2;
                    m.quad(e[0], e[1], e[2], e[3], K::LIME);
                    let d = up * -0.45;
                    m.quad(e[0] + d, e[1] + d, e[2] + d, e[3] + d, K::LIME);
                    m.quad(e[3], e[2], e[2] + d, e[3] + d, [K::LIME, K::OCHRE, K::TIMBER][((id >> 20) % 3) as usize]);
                    m.tube(e[3] + up * 1.05, e[2] + up * 1.05, 0.04, 5, K::STEEL);
                    let mut z = R(id ^ i as u64);
                    for _ in 0..170 {
                        let c = e[3].mix(e[2], z.u()) + (e[0] - e[3]).norm() * 0.35 + up * (0.8 - 3.6 * z.u().powi(2))
                            - (e[0] - e[3]).norm() * z.r(0.0, 0.7);
                        let (x, y) = frame((up + z.ball() * 0.8).norm());
                        let r = z.r(0.16, 0.36);
                        m.quad(c - x * r, c - y * r, c + x * r, c + y * r, if z.u() < 0.12 { K::BLOOM } else { K::LEAFY })
                    }
                }
            }
        }
    }
    s.place(m, *base);
    let tl: Vec<usize> = (0..7).map(|n| s.mesh(plates(n, 18.0, 12.0, &h))).collect();
    let nt = (TAU * big / 18.0) as usize;
    let nj = (2.0 * b0 * tr / 12.0) as usize;
    for i in 0..nt {
        for j in 0..nj {
            let a = TAU * (i as f64 + 0.5) / nt as f64;
            let b = -b0 + 2.0 * b0 * (j as f64 + 0.5) / nj as f64;
            let z = noise(v(a.cos() * 6.0, a.sin() * 6.0, b * 1.2), 5);
            let k = if z > 0.25 { 5 + q.i(2) } else { q.i(5) };
            let t = w.skin(a, b, tr + 0.05);
            s.put(tl[k], base.then(&t), q.0)
        }
    }
    let ns = r.raw.n("shape.spokes", 6.0) as usize;
    let mut m = Mesh::new();
    let hub = 62.0;
    for k in 0..ns {
        let a = TAU * (k as f64 + 0.5) / ns as f64;
        let d = v(a.sin(), 0., -a.cos());
        let (p0, p1) = (d * (hub - 6.0), d * (big - tr * 0.98));
        m.tube(p0, p1, 7.5, 28, K::WHITE);
        let along = v(a.cos(), 0., a.sin());
        for i in 0..34 {
            let c = p0.mix(p1, (i as f64 + 0.5) / 34.0);
            let t = T::new(M::look(d, along), c);
            m.turned(
                &t,
                &[(7.5, -0.7), (8.1, -0.6), (8.1, 0.6), (7.5, 0.7)],
                28,
                0.0,
                TAU,
                0.3,
                if i % 6 == 0 { K::COPPER } else { K::HULL },
            );
            if i % 2 == 0 {
                for x in 0..4 {
                    let e = TAU * (x as f64 + 0.5) / 4.0;
                    let n = along * e.cos() + v(0., 1., 0.) * e.sin();
                    m.slab(&T::new(M::look(n, d), c + d * 10.0 + n * 7.5), v(6.5, 1.6, 0.3), K::CITY)
                }
            }
        }
        for sg in [-1.0, 1.0] {
            m.tube(p0 + v(0., sg * 9.3, 0.), p1 + v(0., sg * 9.3, 0.), 0.8, 8, K::FOIL);
            m.tube(p0 + along * (sg * 9.6), p1 + along * (sg * 9.6), 0.5, 8, K::STEEL);
            let a2 = a + sg * TAU / ns as f64 * 0.5;
            let e = v(a2.sin(), 0., -a2.cos());
            for y in [-40.0, 40.0] {
                m.tube(d * hub + v(0., y, 0.), e * (big - tr) + v(0., y * 0.3, 0.), 0.35, 6, K::STEEL)
            }
        }
    }
    let ct = T::new(M(v(1., 0., 0.), v(0., 0., -1.), v(0., 1., 0.)), V::default());
    m.turned(
        &ct,
        &[(20.0, -78.0), (44.0, -70.0), (60.0, -44.0), (64.0, -20.0), (64.0, 20.0), (60.0, 44.0), (44.0, 70.0), (20.0, 78.0)],
        72,
        0.0,
        TAU,
        0.5,
        K::WHITE,
    );
    for y in [-32.0, 0.0, 32.0] {
        m.turned(&ct, &[(64.2, y - 5.0), (64.4, y + 5.0)], 72, 0.0, TAU, 0.5, K::CITY)
    }
    for y in [-20.0, 20.0, -48.0, 48.0] {
        let rr = if f64::abs(y) > 30.0 { 60.0 } else { 65.0 };
        m.torus(&T::new(ct.m, v(0., y, 0.)), rr, 1.3, 90, 10, K::ALU)
    }
    s.place(m, *base);
    lamps
}
