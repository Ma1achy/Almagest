fn ship_top(c: &mut Craft, j: &J, r: &Rec, d: &Design, z: f64, st: &Style) -> f64 {
    let n = d.stages.len();
    let s = &d.stages[n - 1];
    let vol = d.need.load / 100.0;
    let body = (vol / (PI * s.r * s.r)).max(1.2 * s.r);
    let l = s.r * 2.6;
    let zt = z + body + l;
    let base = c.joints.last().copied().unwrap_or(0.0) + 0.25 * s.r;
    let mut m = Mesh::new();
    let prof = |z0: f64| -> f64 {
        if z0 < z + body {
            s.r
        } else {
            let u = ((z0 - z - body) / l).min(1.0);
            s.r * (1.0 - u.powf(2.1)).max(0.0).powf(0.72)
        }
    };
    let nz = 60;
    let pr: Vec<(f64, f64)> = (0..=nz)
        .map(|i| {
            let q = mix(z, zt, 1.0 - (1.0 - i as f64 / nz as f64).powf(1.35));
            (prof(q), q)
        })
        .collect();
    m.turned(&T::ONE, &pr, st.seg, 0.0, TAU, 0.6, st.tank);
    let full: Vec<(f64, f64)> = (0..=nz * 2)
        .map(|i| {
            let q = mix(base, zt - 0.02, 1.0 - (1.0 - i as f64 / (nz * 2) as f64).powf(1.2));
            (prof(q) + 0.05, q)
        })
        .collect();
    let g: Vec<Vec<V>> = full
        .iter()
        .map(|&(rr, zz)| {
            let sp = PI * 0.5 + 0.12 + 0.75 * step(z + body, zt - 0.4, zz);
            (0..=60).map(|k| round(-PI * 0.5 - sp + 2.0 * sp * k as f64 / 60.0) * rr + v(0., 0., zz)).collect()
        })
        .collect();
    loft(&mut m, &T::ONE, &g, false, 1.0, &|_, _| Some(K::HEXT));
    for s2 in [-1.0, 1.0] {
        for (z0, h0, h1, w0, at) in [
            (base + 0.3 * s.r, s.r * 3.0, s.r * 1.9, s.r * 1.05, 0.05),
            (z + body - 0.4 * s.r + 0.35 * l, s.r * 1.75, s.r * 0.8, s.r * 0.8, 0.30),
        ] {
            let fold = j.n("state.fold", 0.15);
            let zm = z0 + h0 * 0.5;
            let rr = prof(zm) * 0.97;
            let a: f64 = if s2 > 0.0 { at } else { PI - at };
            let p = |u: f64, h: f64| {
                let out = w0 * u;
                let d = round(a) * fold.cos() + round(a + s2 * PI * 0.5) * fold.sin();
                let _ = h;
                round(a) * rr.min(prof(z0 + h0 * h) + 0.0).max(prof(z0 + h0 * h) * 0.95) + d * out
            };
            let hh = |u: f64, e: f64| z0 + mix(e * h0, mix(0.0, h0 - h1, 0.18) + e * h1, u);
            let tk = 0.12 * s.r * 0.5;
            let nrm = round(a + s2 * PI * 0.5);
            let g: Vec<Vec<V>> = (0..=6)
                .map(|i| {
                    let u = i as f64 / 6.0;
                    let t = tk * (1.0 - 0.5 * u);
                    let (lo, hi) = (hh(u, 0.0), hh(u, 1.0));
                    vec![
                        p(u, 0.0) + v(0., 0., lo) - nrm * t,
                        p(u, 1.0) + v(0., 0., hi) - nrm * t,
                        p(u, 1.0) + v(0., 0., hi) + nrm * t,
                        p(u, 0.0) + v(0., 0., lo) + nrm * t,
                    ]
                })
                .collect();
            loft(&mut m, &T::ONE, &g, true, 0.3, &|_, k| {
                Some(if k == 0 || k == 2 {
                    if (k == 0) == (nrm.1 > 0.0) {
                        K::HEXT
                    } else {
                        st.tank
                    }
                } else {
                    K::HEXT
                })
            });
            let e = &g[6];
            m.quad(e[0], e[1], e[2], e[3], K::HEXT);
            let hb = round(a) * (rr * 1.0);
            m.rod(hb + v(0., 0., z0), hb + v(0., 0., z0 + h0), 0.10 * s.r * 0.8, 20, K::HEXT)
        }
    }
    let f = face(round(PI * 0.5) * s.r * 1.003 + v(0., 0., z + body * 0.6), round(PI * 0.5), v(0., 0., 1.));
    let _ = r;
    m.block(&f, v(body * 0.5, s.r * 1.0, 0.03), 0.01, st.tank);
    if d.need.crew > 0.0 {
        for k in 0..8 {
            let a = PI * 0.5 + (k as f64 - 3.5) * 0.19;
            for q in 0..2 {
                let zz = z + body + (0.3 + 0.32 * q as f64) * s.r;
                let rr = prof(zz);
                let f = face(round(a) * (rr + 0.0) + v(0., 0., zz), round(a) + v(0., 0., 0.25 + 0.1 * q as f64), v(0., 0., 1.));
                m.turned(&f, &[(0.0, 0.03), (0.055 * s.r, 0.03), (0.075 * s.r, 0.0)], 20, 0.0, TAU, 0.4, K::DARK)
            }
        }
    }
    c.piece("ship", m, CLEAN);
    zt
}
