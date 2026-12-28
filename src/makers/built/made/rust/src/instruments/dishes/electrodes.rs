pub fn electrodes(m: &mut Mesh, g: &G, r: &Rec, p: &Plan) {
    let s = stuff(r);
    let mut q = R::new(r.seed, 1);
    let mut w = R::new(r.seed, 21);
    let rings = 2 + w.i(4);
    let bow = w.r(-0.22, 0.30);
    let rise = w.r(-0.10, 0.24);
    let first = if rise < 0.05 { 0.95 } else { 0.45 };
    let h0 = p.f.clamp(1.2, 60.0);
    let mut last: Vec<V> = vec![];
    for k in 0..rings {
        let rr = p.d * 0.5 * (0.30 + 0.70 * k as f64 / (rings - 1) as f64);
        let n = (p.n as f64 * (0.45 + 0.18 * k as f64)).round() as usize;
        let mut tips = vec![];
        for i in 0..n {
            let a = TAU * (i as f64 + 0.5 * (k % 2) as f64) / n as f64;
            let h = h0 * (first + rise * k as f64).max(0.3) * (1.0 + 0.03 * q.n());
            let c = polar(rr, a, 0.);
            let lean = bow * h;
            let w = 0.016 * h + 0.03;
            let seg = 10;
            let pt = |j: usize| {
                let u = j as f64 / seg as f64;
                c + polar(lean * u * u, a, h * u - 0.15)
            };
            for j in 0..seg {
                let u = j as f64 / seg as f64;
                m.cone(
                    pt(j),
                    pt(j + 1),
                    w * (1.0 - 0.55 * u),
                    w * (1.0 - 0.55 * (u + 0.1)),
                    14,
                    false,
                    if u < 0.72 { s.main } else { s.shine },
                )
            }
            for z in [0.62, 0.68, 0.74] {
                let e =
                    pt((z * seg as f64) as usize) + (pt(seg) - pt(0)).norm() * (0.02 * h * ((z * 100.0) as i64 % 7) as f64 * 0.2);
                m.turned(
                    &turn(pt(seg) - pt(0), X, e),
                    &[(w * 0.4, -w * 0.4), (w * 1.9, 0.0), (w * 0.4, w * 0.5)],
                    18,
                    0.0,
                    TAU,
                    0.8,
                    s.main,
                )
            }
            m.turned(
                &T::at(c),
                &[(w * 4.5, -0.25), (w * 3.6, w * 1.0), (w * 1.6, w * 2.4), (w * 0.9, w * 4.5)],
                20,
                0.0,
                TAU,
                0.9,
                s.main,
            );
            let tip = pt(seg);
            m.ball(&T::at(tip), w * 1.5, 18, s.shine);
            tips.push(tip)
        }
        for i in 0..n {
            m.cable(tips[i], tips[(i + 1) % n], -Z * (0.03 * h0), 0.010 + 0.0022 * h0, s.line)
        }
        if !last.is_empty() {
            for (i, t) in tips.iter().enumerate() {
                if i % 2 == 0 {
                    let o = last
                        .iter()
                        .min_by(|a, b| (**a - *t).len().total_cmp(&(**b - *t).len()))
                        .expect("after the first ring the previous ring has support points");
                    m.cable(*t, *o, -Z * (0.05 * h0), 0.005 + 0.001 * h0, s.line)
                }
            }
        }
        last = tips
    }
    m.turned(
        &T::ONE,
        &[(p.d * 0.105, -0.3), (p.d * 0.10, 0.25), (p.d * 0.075, 0.4), (p.d * 0.05, 0.2), (0.0, 0.15)],
        48,
        0.0,
        TAU,
        0.8,
        s.main,
    );
    let l = last.len();
    if l > 0 {
        m.turned(
            &T::at(Z * (h0 * 0.42)),
            &[(0.0, -0.10 * h0), (0.05 * h0, -0.04 * h0), (0.05 * h0, 0.03 * h0), (0.0, 0.07 * h0)],
            28,
            0.0,
            TAU,
            1.0,
            s.shine,
        );
        for i in 0..3 {
            let a = TAU * i as f64 / 3.0;
            m.tube(polar(p.d * 0.07, a, 0.3), Z * (h0 * 0.36), 0.02 + 0.004 * h0, 8, s.main)
        }
    }
    let _ = g;
}
