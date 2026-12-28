pub fn nose(m: &mut Mesh, t: &T, z: f64, r0: f64, r: f64, body: f64, l: f64, blunt: f64, st: &Style, k: K) {
    let mut p = vec![(r0, z), (r, z + (r - r0).abs() * 1.6)];
    let z1 = z + (r - r0).abs() * 1.6;
    if body > 0.0 {
        p.push((r, z1 + body))
    }
    let zb = z1 + body;
    let n = 26;
    for i in 1..=n {
        let u = i as f64 / n as f64;
        let x = 1.0 - u;
        let q = x.powf(blunt);
        p.push((r * q, zb + l * u))
    }
    if st.join == "grown" {
        let g: Vec<Vec<V>> = p
            .iter()
            .map(|&(rr, zz)| {
                (0..72)
                    .map(|j| {
                        let a = TAU * j as f64 / 72.0;
                        let c = (st.sym as f64 * 2.0 * (a + 0.18 * zz / r)).cos();
                        round(a) * (rr * (1.0 + 0.045 * c)) + v(0., 0., zz)
                    })
                    .collect()
            })
            .collect();
        loft(m, t, &g, true, 1.0, &|_, _| Some(k));
        return;
    }
    m.turned(t, &p, st.seg, 0.0, TAU, 0.5, k);
    if st.join != "cast" {
        for s in [0.0, PI] {
            let c = round(s + 0.4);
            for w in p.windows(2) {
                m.beam(
                    t.ap(c * (w[0].0 + 0.004) + v(0., 0., w[0].1)),
                    t.ap(c * (w[1].0 + 0.004) + v(0., 0., w[1].1)),
                    0.05 * r.min(1.5),
                    0.016 * r.min(1.5),
                    t.m.ap(c),
                    st.frame,
                )
            }
        }
        for i in 0..8 {
            let a = TAU * (i as f64 + 0.3) / 8.0;
            let f = face(round(a) * (r + 0.004) + v(0., 0., z1 + body.max(0.1) * 0.12), round(a), v(0., 0., 1.));
            m.turned(
                &t.then(&f),
                &[(0.0, 0.01), (0.10 * r.min(1.5), 0.008), (0.12 * r.min(1.5), 0.0)],
                14,
                0.0,
                TAU,
                0.5,
                K::DARK,
            )
        }
    }
}

#[allow(clippy::too_many_arguments)]
pub fn capsule(m: &mut Mesh, t: &T, r: f64, lean: f64, h: f64, hd: &Hand, st: &Style, k: K, shield: K, windows: usize) -> f64 {
    let rr = 1.9 * r;
    let bow = rr - (rr * rr - r * r).sqrt();
    let z0 = bow;
    let top = r - h * lean.tan();
    let tr = top.max(r * 0.30);
    let mut p: Vec<(f64, f64)> = (0..=8)
        .map(|i| {
            let x = r * 0.965 * i as f64 / 8.0;
            (x, z0 - ((rr * rr - x * x).sqrt() - (rr * rr - r * r).sqrt()))
        })
        .collect();
    p.push((r * 0.995, z0 + r * 0.015));
    p.push((r, z0 + r * 0.06));
    m.turned(t, &p, st.seg, 0.0, TAU, 0.6, shield);
    let zt = z0 + r * 0.06 + h;
    m.turned(
        t,
        &[
            (r, z0 + r * 0.06),
            (r * 0.992, z0 + r * 0.10),
            (mix(r, tr, 0.5), mix(z0 + r * 0.08, zt, 0.5)),
            (tr, zt),
            (tr * 0.92, zt + r * 0.03),
            (tr * 0.60, zt + r * 0.05),
        ],
        st.seg,
        0.0,
        TAU,
        0.4,
        k,
    );
    m.turned(
        t,
        &[(tr * 0.60, zt), (tr * 0.60, zt + r * 0.12), (tr * 0.52, zt + r * 0.14), (0.0, zt + r * 0.15)],
        40,
        0.0,
        TAU,
        0.4,
        K::ALU,
    );
    let slope = ((r - tr) / h).atan();
    let on = |a: f64, u: f64| -> T {
        let c = round(a);
        let n = c * slope.cos() + v(0., 0., slope.sin());
        face(c * (mix(r, tr, u) + 0.002) + v(0., 0., z0 + r * 0.06 + h * u), n, v(0., 0., 1.))
    };
    let f = on(-PI * 0.5, 0.42);
    let (dw, dh) = (hd.hatch * 0.95, (hd.hatch * 1.25).min(h * 0.66));
    let ring: Vec<(f64, f64)> = (0..28)
        .map(|i| {
            let a = TAU * i as f64 / 28.0;
            let s = |x: f64| x.signum() * x.abs().powf(0.45);
            (s(a.sin()) * dh * 0.5, s(a.cos()) * dw * 0.5)
        })
        .collect();
    m.plate(&t.then(&f), &ring, 0.05, k);
    for w in 0..28 {
        let (a, b) = (ring[w], ring[(w + 1) % 28]);
        m.tube(t.ap(f.ap(v(a.0 * 1.03, a.1 * 1.03, 0.026))), t.ap(f.ap(v(b.0 * 1.03, b.1 * 1.03, 0.026))), 0.012, 6, K::RUBBER)
    }
    m.turned(
        &t.then(&T::new(f.m, f.ap(v(dh * 0.22, 0., 0.028)))),
        &[(0.0, 0.004), (dw * 0.16, 0.004), (dw * 0.2, 0.0)],
        20,
        0.0,
        TAU,
        0.4,
        K::DARK,
    );
    m.rod(t.ap(f.ap(v(-dh * 0.2, -dw * 0.2, 0.05))), t.ap(f.ap(v(-dh * 0.2, dw * 0.2, 0.05))), 0.012, 8, K::YELLOW);
    if hd.looks {
        for i in 0..windows {
            let a = -PI * 0.5 + [0.62, -0.62, 1.15, -1.15, 1.9, -1.9][i % 6];
            let f = on(a, 0.52);
            let s = r * 0.12;
            let q = [(-s * 0.8, -s), (-s * 0.8, s), (s, s * 0.55), (s, -s * 0.55)];
            m.plate(&t.then(&f), &q, 0.03, K::DARK);
            for j in 0..4 {
                let (a, b) = (q[j], q[(j + 1) % 4]);
                m.beam(t.ap(f.ap(v(a.0, a.1, 0.02))), t.ap(f.ap(v(b.0, b.1, 0.02))), 0.03, 0.02, t.m.ap(f.m.2), K::ALU)
            }
        }
    }
    for i in 0..4 {
        let a = TAU * (i as f64 + 0.5) / 4.0;
        for (u, d) in [(0.13, 0.05), (0.13, -0.05), (0.86, 0.09)] {
            let f = on(a + d, u);
            m.turned(&t.then(&f), &[(r * 0.026, 0.006), (r * 0.030, 0.0)], 12, 0.0, TAU, 0.4, K::PIPE);
            m.turned(&t.then(&f), &[(0.0, 0.003), (r * 0.022, 0.004)], 12, 0.0, TAU, 0.4, K::NIOB)
        }
    }
    zt + r * 0.15
}
pub fn escape(m: &mut Mesh, t: &T, z: f64, r: f64, l: f64, st: &Style) -> f64 {
    let rm = l * 0.045;
    let base = r * 0.8;
    let h = l * 0.30;
    let n = 4;
    let c = |i: usize, u: f64| {
        let a = TAU * (i as f64 + 0.5) / n as f64;
        round(a) * mix(base, rm * 1.1, u) + v(0., 0., z + h * u)
    };
    for i in 0..n {
        m.rod(t.ap(c(i, 0.0)), t.ap(c(i, 1.0)), rm * 0.13, 10, st.frame);
        for k in 0..3 {
            let (a, b) = (k as f64 / 3.0, (k + 1) as f64 / 3.0);
            m.tube(t.ap(c(i, b)), t.ap(c(i + 1, b)), rm * 0.09, 8, st.frame);
            m.tube(t.ap(c(i + (k & 1), a)), t.ap(c(i + 1 - (k & 1), b)), rm * 0.08, 8, st.frame)
        }
    }
    m.turned(
        t,
        &[
            (rm * 1.5, z + h),
            (rm, z + h + l * 0.06),
            (rm, z + l * 0.82),
            (rm * 0.75, z + l * 0.9),
            (rm * 0.12, z + l),
            (0.0, z + l),
        ],
        28,
        0.0,
        TAU,
        0.5,
        st.tank,
    );
    for i in 0..4 {
        let a = TAU * i as f64 / 4.0;
        let d = (round(a) * 0.55 + v(0., 0., -1.0)).norm();
        let b = round(a) * rm * 1.1 + v(0., 0., z + h + l * 0.05);
        m.cone(t.ap(b), t.ap(b + d * rm * 2.4), rm * 0.25, rm * 0.7, 18, false, K::NIOB)
    }
    m.turned(t, &[(rm * 1.02, z + l * 0.60), (rm * 1.02, z + l * 0.66)], 28, 0.0, TAU, 0.5, st.band);
    z + l
}
pub fn quad(m: &mut Mesh, t: &T, s: f64, k: K) {
    m.block(&T::new(t.m, t.ap(v(0., 0., s * 0.18))), v(s * 0.9, s * 0.6, s * 0.36), s * 0.06, k);
    for d in [v(1., 0., 0.25), v(-1., 0., 0.25), v(0., 1., 0.25), v(0., -1., 0.25)] {
        let d = d.norm();
        let b = v(d.0 * s * 0.42, d.1 * s * 0.28, s * 0.24);
        m.cone(t.ap(b), t.ap(b + d * (s * 0.42)), s * 0.05, s * 0.15, 16, false, K::NIOB)
    }
}
pub fn ladder(m: &mut Mesh, a: V, b: V, side: V, h: &Hand, step: f64) {
    let s = side.norm() * (h.hatch * 0.24);
    m.rod(a - s, b - s, h.grip, 8, K::ALU);
    m.rod(a + s, b + s, h.grip, 8, K::ALU);
    let n = ((b - a).len() / step).floor() as usize;
    for i in 1..n {
        let c = a.mix(b, i as f64 / n as f64);
        m.rod(c - s, c + s, h.grip * 0.9, 8, K::ALU)
    }
}
