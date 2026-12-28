pub fn frame_mirror(m: &mut Mesh, g: &G, p: &Plan, q: &Pose) {
    let t = T::new(spin(q.az), V::default());
    let (d, l) = (p.d * 1.15, p.f);
    let half = d * 0.5 + 0.9;
    let foot = v(-l * 0.30, 0., d * 0.5 + 1.0);
    let u = v(q.alt.cos(), 0., q.alt.sin());
    let top = foot + u * l;
    let apex = l * 0.98 + d * 0.5;
    let w = 0.16 + l * 0.004;
    let fs = l * 0.42;
    let tk = fs * 1.25 + half * 0.3;
    m.turned(
        &T::at(Z * 0.0),
        &[(tk + 0.5, 0.0), (tk + 0.5, 0.22), (tk - 0.4, 0.22), (tk - 0.4, 0.0)],
        96,
        0.0,
        TAU,
        0.2,
        K::SARSEN,
    );
    m.torus(&T::at(Z * 0.25), tk, 0.05, 96, 8, K::IRON);
    for i in 0..20 {
        let a = TAU * i as f64 / 20.0;
        let c = polar(tk, a, 0.42);
        m.turned(
            &turn(polar(1., a, 0.), Z, c - polar(0.1, a, 0.)),
            &[(0.05, 0.0), (0.2, 0.0), (0.2, 0.18), (0.05, 0.18)],
            20,
            0.0,
            TAU,
            0.3,
            K::IRON,
        )
    }
    for i in 0..5 {
        let y = (i as f64 / 4.0 * 2.0 - 1.0) * half * 1.05;
        let x = (tk * tk - y * y).max(0.0).sqrt();
        m.beam(t.ap(v(-x, y, 0.72)), t.ap(v(x, y, 0.72)), w * 1.6, w * 1.6, Z, K::OAK)
    }
    for i in 0..7 {
        let x = (i as f64 / 6.0 * 2.0 - 1.0) * fs * 1.1;
        m.beam(t.ap(v(x, -half * 1.2, 0.95)), t.ap(v(x, half * 1.2, 0.95)), w * 1.2, w * 1.2, Z, K::OAK)
    }
    for s in [-1.0, 1.0] {
        let y = s * half;
        for e in [-1.0, 1.0] {
            for o in [0.0, 0.16] {
                let a = v(e * (fs + o * fs), y, 0.9);
                let b = v(e * 0.25, y * 0.92, apex - o * apex * 0.25);
                m.beam(t.ap(a), t.ap(b), w, w, t.m.1, K::OAK)
            }
            let n = (apex / 0.55) as usize;
            for i in 1..n {
                let z = i as f64 / n as f64;
                let (a, b) = (
                    v(e * fs, y, 0.9).mix(v(e * 0.25, y * 0.92, apex), z),
                    v(e * fs * 1.16, y, 0.9).mix(v(e * 0.25, y * 0.92, apex * 0.96), z),
                );
                m.rod(t.ap(a), t.ap(b), 0.028, 6, K::OAK)
            }
        }
        for i in 1..5 {
            let z = i as f64 / 5.0;
            let x = fs * (1.0 - z);
            let h = mix(0.9, apex, z);
            m.beam(t.ap(v(-x, y * (1.0 - 0.08 * z), h)), t.ap(v(x, y * (1.0 - 0.08 * z), h)), w * 0.8, w * 0.8, t.m.1, K::OAK);
            let h2 = mix(0.9, apex, (i as f64 - 1.0) / 5.0);
            let x2 = fs * (1.0 - (i as f64 - 1.0) / 5.0);
            m.beam(t.ap(v(-x2, y, h2)), t.ap(v(x, y, h)), w * 0.45, w * 0.45, t.m.1, K::OAK);
            m.beam(t.ap(v(x2, y, h2)), t.ap(v(-x, y, h)), w * 0.45, w * 0.45, t.m.1, K::OAK)
        }
    }
    for i in 0..6 {
        let z = i as f64 / 5.0;
        for e in [-1.0, 1.0] {
            let x = e * mix(fs, 0.25, z);
            let h = mix(0.9, apex, z);
            let inside = ((v(x, 0., h) - foot).dot(v(-u.2, 0., u.0))).abs() < d * 0.62
                && (v(x, 0., h) - foot).dot(u) > 0.0
                && (v(x, 0., h) - foot).dot(u) < l;
            if !inside {
                m.beam(t.ap(v(x, -half, h)), t.ap(v(x, half, h)), w * 0.8, w * 0.8, Z, K::OAK)
            }
        }
    }
    let tt = T::new(t.m.mul(&M::look(u, Y)), t.ap(foot));
    let sg = g.seg(d * 0.5).max(28);
    m.turned(
        &tt,
        &[
            (d * 0.40, -0.35),
            (d * 0.52, -0.3),
            (d * 0.52, 0.0),
            (d * 0.5, 0.05),
            (d * 0.5, l),
            (d * 0.52, l),
            (d * 0.52, l + 0.08),
            (d * 0.485, l + 0.08),
            (d * 0.485, 0.1),
        ],
        sg,
        0.0,
        TAU,
        0.3,
        K::IRON,
    );
    for i in 0..((l / 1.2) as usize) {
        m.turned(
            &T::new(tt.m, tt.ap(Z * (0.6 + 1.2 * i as f64))),
            &[(d * 0.5, -0.05), (d * 0.512, -0.04), (d * 0.512, 0.04), (d * 0.5, 0.05)],
            sg,
            0.0,
            TAU,
            0.4,
            K::IRON,
        )
    }
    let mp: Vec<(f64, f64)> = (0..=10)
        .map(|i| {
            let r = p.d * 0.5 * (1.0 - i as f64 / 10.0);
            (r, 0.18 + r * r / (4.0 * l))
        })
        .collect();
    let mut back = mp.clone();
    back.reverse();
    m.turned(&tt, &back.iter().rev().cloned().collect::<Vec<_>>(), sg, 0.0, TAU, 1.0, K::SPECULUM);
    let apx = v(0., 0., apex);
    for s in [-1.0, 1.0] {
        for o in [-0.06, 0.06] {
            m.tube(t.ap(apx + Y * (s * d * 0.3 + o)), t.ap(top + Y * (s * d * 0.3 + o) - u * l * 0.10), 0.016, 5, K::DEAL)
        }
        m.tube(t.ap(apx + Y * (s * d * 0.3)), t.ap(v(-fs * 1.1, s * d * 0.3, 1.8)), 0.016, 5, K::DEAL)
    }
    let gal = top - u * 0.5 - v(-u.2, 0., u.0) * (d * 0.5 + 0.3);
    let gz = gal.2 - g.tall * 0.75;
    let gx = gal.0 + 0.4;
    m.slab(&T::new(t.m, t.ap(v(gx, 0., gz))), v(1.5, d * 1.3, 0.08), K::DEAL);
    let fp = [v(gx - 0.75, -d * 0.65, gz), v(gx + 0.75, -d * 0.65, gz), v(gx + 0.75, d * 0.65, gz), v(gx - 0.75, d * 0.65, gz)]
        .map(|z| t.ap(z));
    fence(m, g, &[fp[0], fp[1], fp[2], fp[3]], K::OAK);
    for s in [-1.0, 1.0] {
        m.beam(t.ap(v(gx, s * d * 0.6, gz)), t.ap(v(fs * 0.4, s * half, gz * 0.6)), 0.12, 0.12, Z, K::OAK)
    }
    m.rod(t.ap(v(-fs * 1.1, -half * 0.7, 1.5)), t.ap(v(-fs * 1.1, half * 0.7, 1.5)), 0.16, 14, K::OAK);
    flight(m, g, t.ap(v(fs * 1.75, d * 0.2, 0.2)), t.ap(v(fs * 1.2, d * 0.2, 1.05)), 1.0, K::DEAL, true)
}
