pub fn shell(s: &mut Scene, w: &Ring, base: &T, h: &Hand, seed: u64) {
    let mut m = Mesh::new();
    let tr = w.tube;
    let glass = 0.62;
    let b0 = PI - glass;
    let ns = 288;
    let nb = 30;
    for i in 0..ns {
        let (a0, a1) = (TAU * i as f64 / ns as f64, TAU * (i + 1) as f64 / ns as f64);
        for j in 0..nb {
            let (c0, c1) = (-b0 + 2.0 * b0 * j as f64 / nb as f64, -b0 + 2.0 * b0 * (j + 1) as f64 / nb as f64);
            let mid = (c0 + c1) * 0.5;
            let port = i % 6 < 1 && (mid.abs() - 1.55).abs() < 0.13;
            if port || !w.at(a0, 0.0, hash2(i as u64 / 4, j as u64 / 5)) {
                continue;
            }
            let e = [(a0, c0), (a1, c0), (a1, c1), (a0, c1)];
            let uv = e.map(|x| (x.0 * w.big, x.1 * tr));
            let p = e.map(|x| w.skin(x.0, x.1, tr));
            m.quadn(p.map(|t| t.p), p.map(|t| t.m.2), uv, K::HULL);
            let p = e.map(|x| w.skin(x.0, x.1, tr - 0.25));
            m.quadn(
                [p[0].p, p[3].p, p[2].p, p[1].p],
                p.map(|t| -t.m.2),
                [uv[0], uv[3], uv[2], uv[1]],
                if (i / 12) % 4 == 1 { K::TIMBER } else { K::LIME },
            )
        }
    }
    let np = PANES * 2;
    for i in 0..np {
        let (a0, a1) = (TAU * i as f64 / np as f64, TAU * (i + 1) as f64 / np as f64);
        for j in 0..4 {
            let k = |j: usize| b0 + 2.0 * glass * j as f64 / 4.0;
            let q = [w.skin(a0, k(j), tr).p, w.skin(a1, k(j), tr).p, w.skin(a1, k(j + 1), tr).p, w.skin(a0, k(j + 1), tr).p];
            let up = w.skin(a0, k(j), tr).m.2;
            m.beam(q[0], q[1], 0.14, 0.32, up, K::WHITE);
            m.beam(q[0], q[3], if i % 4 == 0 { 0.34 } else { 0.12 }, if i % 4 == 0 { 0.5 } else { 0.30 }, up, K::WHITE);
            if j == 3 {
                m.beam(q[3], q[2], 0.14, 0.32, up, K::WHITE)
            }
            let dice = unit(hash2(seed + i as u64, j as u64));
            if dice < w.whole(260.0) && w.at(a0, 1.0, hash2(i as u64, j as u64 + 7)) {
                m.quad(q[0], q[1], q[2], q[3], K::GLASS)
            }
        }
    }
    for i in 0..48 {
        for sg in [-1.0, 1.0] {
            let a = TAU * (i as f64 * 6.0 + 0.5) / ns as f64;
            if !w.at(a, 0.0, 9) {
                continue;
            }
            let t = w.skin(a, sg * 1.55, tr - 0.12);
            let t = T::new(M(t.m.1, t.m.0 * -1.0, t.m.2), t.p);
            m.turned(
                &t,
                &[(1.5, -0.2), (1.25, 0.0), (1.02, 0.0), (1.02, 0.25), (1.35, 0.3), (1.7, 0.18)],
                32,
                0.0,
                TAU,
                0.4,
                K::ALU,
            );
            let hw = 1.7;
            for (x, y, sx, sy) in
                [(-1.28, 0., 0.56, 3.12), (1.28, 0., 0.56, 3.12), (0., -1.28, 3.12, 0.56), (0., 1.28, 3.12, 0.56)]
            {
                m.slab(&T::new(t.m, t.ap(v(x, y, 0.0))), v(sx, sy, 0.16), K::TIMBER)
            }
            if unit(hash2(seed + 7, i as u64 * 2 + (sg > 0.0) as u64)) < w.whole(500.0) {
                m.turned(&T::new(t.m, t.ap(v(0., 0., 0.12))), &[(1.02, 0.0), (0.0, 0.0)], 24, 0.0, TAU, 0.4, K::GLASS)
            }
        }
    }
    let nt = 150;
    let nj = 9;
    for i in 0..nt {
        for j in 0..nj {
            let b = -1.38 + 2.76 * (j as f64 + 0.5) / nj as f64;
            if (b.abs() - 1.38).abs() < 0.12 {
                continue;
            }
            let a = TAU * (i as f64 + 0.5) / nt as f64;
            let id = hash2(seed + i as u64, 50 + j as u64);
            let t = w.skin(a, b, tr + 0.18);
            if !w.at(a, 2.0, id) {
                continue;
            }
            let lost = unit(id) > w.whole(120.0);
            if lost && (id % 3 != 0 || unit(hash(id ^ 77)) > w.whole(260.0)) {
                continue;
            }
            let tilt = if lost { M::rot(v(1., 0.4, 0.), 0.35 + 0.5 * unit(hash(id))) } else { M::ONE };
            m.block(
                &T::new(t.m.mul(&tilt), t.p + if lost { t.m.2 * 0.8 } else { V::default() }),
                v(TAU * (w.big + tr) / nt as f64 - 0.10, 2.76 * tr / nj as f64 - 0.10, 0.22),
                0.05,
                [K::CLOTH, K::CLOTH, K::WHITE, K::CLOTH, K::COPPER, K::CLOTH, K::WHITE][((id >> 8) % 7) as usize],
            );
            if id % 5 == 0 {
                rail(&mut m, &T::new(t.m, t.ap(v(-0.5, 0., 0.14))), V::default(), v(0.9, 0., 0.), v(0., 0., 1.), h)
            }
        }
    }
    if w.done < 1.0 {
        for i in 0..96 {
            let a = TAU * i as f64 / 96.0;
            for j in 0..24 {
                let (c0, c1) = (TAU * j as f64 / 24.0, TAU * (j + 1) as f64 / 24.0);
                let (p, e) = (w.skin(a, c0, tr - 0.35), w.skin(a, c1, tr - 0.35));
                m.beam(p.p, e.p, 0.22, 0.45, p.m.2, if i % 8 == 0 { K::COPPER } else { K::STEEL })
            }
        }
        for j in 0..12 {
            let b = TAU * j as f64 / 12.0;
            for i in 0..192 {
                let (a0, a1) = (TAU * i as f64 / 192.0, TAU * (i + 1) as f64 / 192.0);
                m.tube(w.skin(a0, b, tr - 0.5).p, w.skin(a1, b, tr - 0.5).p, 0.10, 5, K::STEEL)
            }
        }
    }
    for (b, k) in [(0.9, K::FOIL), (-0.9, K::WHITE), (0.95, K::COPPER)] {
        for i in 0..ns {
            let (a0, a1) = (TAU * i as f64 / ns as f64, TAU * (i + 1) as f64 / ns as f64);
            m.tube(w.skin(a0, b, tr + 0.5).p, w.skin(a1, b, tr + 0.5).p, 0.13, 6, k);
            if !w.at(a1 + 0.3, 2.0, 3) {
                break;
            }
        }
    }
    let hub = 9.0;
    for k in 0..w.spokes {
        let a = TAU * (k as f64 + 0.5) / w.spokes as f64;
        let d = v(a.sin(), 0., -a.cos());
        let al = v(a.cos(), 0., a.sin());
        m.tube(d * (hub - 1.0), d * (w.big - tr * 0.97), 1.7, 24, K::WHITE);
        for i in 0..17 {
            let c = d * (hub + 2.0 + 4.5 * i as f64);
            m.turned(
                &T::new(M::look(d, al), c),
                &[(1.7, -0.2), (1.9, -0.15), (1.9, 0.15), (1.7, 0.2)],
                24,
                0.0,
                TAU,
                0.3,
                if i % 4 == 0 { K::COPPER } else { K::ALU },
            )
        }
        for sg in [-1.0, 1.0] {
            m.tube(d * hub + v(0., 7.0 * sg, 0.), d * (w.big - tr) + v(0., 3.0 * sg, 0.), 0.07, 5, K::STEEL);
            let a2 = a + sg * TAU / w.spokes as f64 * 0.5;
            m.tube(d * hub, v(a2.sin(), 0., -a2.cos()) * (w.big - tr), 0.07, 5, K::STEEL)
        }
    }
    let ct = T::new(M(v(1., 0., 0.), v(0., 0., -1.), v(0., 1., 0.)), V::default());
    m.turned(&ct, &[(4.0, -9.0), (8.0, -7.0), (9.5, -4.0), (9.5, 4.0), (8.0, 7.0), (4.0, 9.0)], 56, 0.0, TAU, 0.4, K::WHITE);
    m.torus(&T::new(ct.m, V::default()), 9.6, 0.4, 56, 8, K::COPPER);
    s.place(m, *base)
}
