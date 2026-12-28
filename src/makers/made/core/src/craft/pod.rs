fn pod(m: &mut Mesh, t: &T, r: f64, l: f64, st: &Style, hd: &Hand, cover: K, soft: bool, seed: u64) {
    if st.join == "grown" {
        let g: Vec<Vec<V>> = (0..=44)
            .map(|i| {
                let u = i as f64 / 44.0;
                let a = PI * u;
                let rr = r * a.sin().max(0.0).powf(0.55) * (1.0 + 0.025 * (u * 34.0).sin());
                (0..80)
                    .map(|k| {
                        let b = TAU * k as f64 / 80.0;
                        round(b) * (rr * (1.0 + 0.06 * (st.sym as f64 * (b + u * 0.6)).cos()))
                            + v(0., 0., l * 0.5 * (1.0 - a.cos()))
                    })
                    .collect()
            })
            .collect();
        loft(m, t, &g, true, 1.0, &|_, _| Some(cover));
    } else {
        let e = (r * 0.62).min(l * 0.4);
        let mut p = vec![(r * 0.34, 0.0)];
        for i in 0..=10 {
            let a = PI * 0.5 * i as f64 / 10.0;
            p.push((mix(r * 0.34, r, a.sin().powf(0.8)), e * (1.0 - a.cos())))
        }
        for i in 0..=10 {
            let a = PI * 0.5 * (1.0 - i as f64 / 10.0);
            p.push((mix(r * 0.34, r, a.sin().powf(0.8)), l - e * (1.0 - a.cos())))
        }
        p.push((r * 0.34, l));
        m.turned(t, &p, 96, 0.0, TAU, 0.8, cover);
        if soft {
            for q in 0..24 {
                let a = TAU * q as f64 / 24.0;
                for w in p.windows(2) {
                    m.beam(
                        t.ap(round(a) * (w[0].0 + 0.012) + v(0., 0., w[0].1)),
                        t.ap(round(a) * (w[1].0 + 0.012) + v(0., 0., w[1].1)),
                        0.09,
                        0.02,
                        t.m.ap(round(a)),
                        K::WHITE,
                    )
                }
            }
            for q in 1..6 {
                let z = mix(e, l - e, q as f64 / 6.0);
                m.turned(
                    t,
                    &[(r * 1.001, z - 0.05), (r * 1.006, z - 0.045), (r * 1.006, z + 0.045), (r * 1.001, z + 0.05)],
                    96,
                    0.0,
                    TAU,
                    0.3,
                    K::WHITE,
                )
            }
        } else if st.join == "spun" {
            for q in 0..st.sym * 3 {
                for s in [-1.0, 1.0] {
                    let k = 30;
                    let pp: Vec<V> = (0..=k)
                        .map(|i| {
                            let u = i as f64 / k as f64;
                            let idx = (u * (p.len() - 1) as f64) as usize;
                            let f = u * (p.len() - 1) as f64 - idx as f64;
                            let a = p[idx];
                            let b = p[(idx + 1).min(p.len() - 1)];
                            let ang = TAU * q as f64 / (st.sym * 3) as f64 + s * u * 1.6;
                            t.ap(round(ang) * (mix(a.0, b.0, f) * 1.012) + v(0., 0., mix(a.1, b.1, f)))
                        })
                        .collect();
                    for w in pp.windows(2) {
                        m.tube(w[0], w[1], r * 0.012, 5, K::SILK)
                    }
                }
            }
        }
    }
    if st.eyes {
        let n = st.sym.max(3) + 1;
        for i in 0..n {
            let a = TAU * i as f64 / n as f64 + 0.3;
            parts::window(
                m,
                &t.then(&face(round(a) * (r * 1.01) + v(0., 0., l * 0.55), round(a), v(0., 0., 1.))),
                (r * 0.10).clamp(0.16, 0.6),
                1.9,
            )
        }
    }
    parts::port(m, &t.then(&tt(v(0., 0., l + 0.12))), (r * 0.30).clamp(0.4, 1.6), hd, false);
    let _ = seed;
}
