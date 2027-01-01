pub fn engine(m: &mut Mesh, t: &T, re: f64, rt: f64, b: Burn, level: f64, st: &Style, seed: u64) -> f64 {
    engine_of(m, t, re, rt, 2.75 * (re - rt), b, level, st, seed)
}
#[allow(clippy::too_many_arguments)]
pub fn engine_of(m: &mut Mesh, t: &T, re: f64, rt: f64, l: f64, b: Burn, level: f64, st: &Style, seed: u64) -> f64 {
    let mut q = R::new(seed, 11);
    let vac = re / rt > 6.2;
    let wild = st.join == "grown" || st.join == "cast";
    let seg = if re < 0.12 { 24 } else { 64 };
    let (a0, a1) = ((if vac { 36f64 } else { 32.0 }).to_radians(), 9f64.to_radians());
    let cx = ((re - rt) - l * a1.tan()) / (a0.tan() - a1.tan());
    let cy = rt + cx * a0.tan();
    let n = 26;
    let mut p: Vec<(f64, f64)> = (0..=n)
        .map(|i| {
            let u = 1.0 - i as f64 / n as f64;
            let x = 2.0 * u * (1.0 - u) * cx + u * u * l;
            let y = (1.0 - u) * (1.0 - u) * rt + 2.0 * u * (1.0 - u) * cy + u * u * re;
            (y, l - x)
        })
        .collect();
    let rc = rt * 1.62;
    let zc = l + rt * 1.5;
    for i in 1..=8 {
        let u = i as f64 / 8.0;
        p.push((mix(rt, rc, u * u * (3.0 - 2.0 * u)), l + rt * 1.5 * u))
    }
    p.push((rc, zc + rt * 2.0));
    let top = zc + rt * 2.0;
    let wall = if vac && level > 1965.0 {
        K::NIOB
    } else if wild {
        st.skirt
    } else if level > 2005.0 {
        K::BELLC
    } else {
        K::BELLM
    };
    let cut = if vac { 0.62 } else { 0.0 };
    let c = (n as f64 * cut) as usize;
    if c > 0 {
        m.turned(t, &p[..=c], seg, 0.0, TAU, 1.0, wall);
        m.turned(t, &p[c..], seg, 0.0, TAU, 1.0, if level > 2005.0 { K::BELLC } else { K::BELLM });
        m.torus(&T::new(t.m, t.ap(v(0., 0., p[c].1))), p[c].0 * 1.01, re * 0.02, seg, 8, K::PIPE)
    } else {
        m.turned(t, &p, seg, 0.0, TAU, 1.0, wall)
    }
    let inner: Vec<(f64, f64)> = p[..n].iter().rev().map(|q| (q.0 * 0.985 - 0.002, q.1)).collect();
    m.turned(t, &inner, seg, 0.0, TAU, 1.0, K::NIOB);
    m.torus(&T::new(t.m, t.p), re, re * 0.016, seg, 8, K::PIPE);
    if !vac && !wild {
        let k = if level < 2005.0 { 7 } else { 3 };
        for i in 1..=k {
            let j = (i * (n - 4)) / (k + 1);
            m.torus(&T::new(t.m, t.ap(v(0., 0., p[j].1))), p[j].0 * 1.008, re * 0.013, seg, 6, K::PIPE)
        }
    }
    if re < 0.05 {
        return top;
    }
    m.turned(
        &T::new(t.m, t.ap(v(0., 0., top))),
        &[(rc * 1.18, -rt * 0.25), (rc * 1.18, rt * 0.1), (rc * 1.05, rt * 0.35), (rc * 0.6, rt * 0.75), (rc * 0.25, rt * 0.9)],
        40,
        0.0,
        TAU,
        0.5,
        K::PIPE,
    );
    let nb = 28;
    for i in 0..nb {
        let a = TAU * i as f64 / nb as f64;
        let c = round(a) * (rc * 1.12) + v(0., 0., top + rt * 0.1);
        m.rod(t.ap(c), t.ap(c + v(0., 0., rt * 0.10)), rt * 0.045, 6, K::STEEL)
    }
    let h = top + rt * 1.7;
    m.block(&T::new(t.m, t.ap(v(0., 0., top + rt * 1.25))), v(rt * 0.9, rt * 0.9, rt * 0.8), rt * 0.1, K::PIPE);
    if b == Burn::Solid {
        return h;
    }
    if b == Burn::Nuclear {
        let z = top + rt * 1.0;
        let rr = (rc * 2.0).max(0.45);
        m.turned(
            t,
            &[
                (rc * 1.0, z - rr * 0.4),
                (rr, z),
                (rr, z + rr * 2.6),
                (rr * 0.72, z + rr * 2.75),
                (rr * 0.72, z + rr * 3.5),
                (rr * 0.3, z + rr * 3.7),
            ],
            48,
            0.0,
            TAU,
            0.4,
            K::STEEL,
        );
        for i in 0..12 {
            let a = TAU * i as f64 / 12.0;
            let c = round(a) * (rr * 1.02);
            m.rod(t.ap(c + v(0., 0., z + 0.1)), t.ap(c + v(0., 0., z + rr * 2.55)), rr * 0.12, 12, K::HULL);
            m.rod(t.ap(c + v(0., 0., z + rr * 2.55)), t.ap(c * 0.7 + v(0., 0., z + rr * 3.3)), rr * 0.035, 6, K::PIPE)
        }
        return z + rr * 3.8;
    }
    let a = q.r(0.0, TAU);
    let side = round(a);
    let pr = rt * 0.62;
    let off = side * (rc + pr * 2.1);
    let pz = l + rt * 0.9;
    let ax = v(0., 0., 1.);
    m.rod(t.ap(off + ax * (pz - pr * 1.6)), t.ap(off + ax * (pz + pr * 2.6)), pr * 0.62, 20, K::STEEL);
    for (z, s) in [(pz + pr * 1.7, 1.0), (pz + pr * 0.3, 0.85)] {
        m.torus(&T::new(t.m, t.ap(off + ax * z)), pr * 0.72 * s, pr * 0.34 * s, 28, 12, K::PIPE)
    }
    m.turned(
        &T::new(t.m, t.ap(off + ax * (pz - pr * 1.6))),
        &[(0.0, -0.1 * pr), (pr * 1.02, 0.0), (pr * 1.05, pr * 0.7), (pr * 0.7, pr * 0.95)],
        28,
        0.0,
        TAU,
        0.5,
        K::BELLM,
    );
    let bend = |a: V, c: V, b: V, r: f64, m: &mut Mesh| {
        let p: Vec<V> = (0..=10)
            .map(|i| {
                let u = i as f64 / 10.0;
                t.ap(a * ((1.0 - u) * (1.0 - u)) + c * (2.0 * u * (1.0 - u)) + b * (u * u))
            })
            .collect();
        m.sweep(&p, r, 12, K::PIPE)
    };
    let cross = v(-side.1, side.0, 0.0);
    bend(
        off + ax * (pz + pr * 1.7) - side * pr * 0.7 + cross * pr * 0.6,
        off + ax * (top + rt * 0.9) + cross * pr * 0.9,
        side * rc * 0.7 + ax * (top + rt * 0.45),
        rt * 0.20,
        m,
    );
    bend(
        off + ax * (pz + pr * 0.3) + cross * -pr * 0.8,
        side * rc * 1.6 + cross * (-rc * 1.2) + ax * (pz - rt * 0.2),
        cross * (-rt * 1.55) + ax * (l + rt * 0.7),
        rt * 0.16,
        m,
    );
    bend(off + ax * (pz + pr * 2.6), off + ax * (h + rt * 0.3), off * 0.75 + ax * (h + rt * 1.4), rt * 0.26, m);
    bend(
        off + ax * (pz + pr * 0.5) + side * pr * 0.8,
        off + side * pr * 1.4 + ax * (h),
        off * 1.25 + ax * (h + rt * 1.4),
        rt * 0.21,
        m,
    );
    if level < 2005.0 && b != Burn::Hydrogen {
        let j = n * 2 / 5;
        let (r, z) = p[j];
        let p2: Vec<(f64, f64)> = (0..=10)
            .map(|i| {
                let a = TAU * i as f64 / 10.0;
                (r * 1.06 + r * 0.075 * a.cos(), z + r * 0.09 * a.sin())
            })
            .collect();
        m.turned(t, &p2, seg, 0.0, TAU, 1.5, K::BELLM);
        bend(
            off + ax * (pz - pr * 1.7),
            off + side * pr * 0.2 + ax * (z + (pz - z) * 0.4),
            side * (r * 1.08) + ax * z,
            rt * 0.32,
            m,
        )
    } else {
        bend(off + ax * (pz - pr * 1.6), off * 0.9 + ax * (l * 0.99), side * (rt * 1.1) + ax * (top - rt * 0.4), rt * 0.28, m)
    }
    for k in 0..2 {
        let a = a + 2.2 + 1.6 * k as f64;
        let c = round(a);
        m.rod(t.ap(c * (rc * 1.3) + ax * (l * 0.97)), t.ap(c * (rc * 1.9) + ax * (h + rt * 0.4)), rt * 0.10, 10, K::STEEL);
        m.rod(
            t.ap(c * (rc * 1.6) + ax * (l * 0.97 + (h - l) * 0.5)),
            t.ap(c * (rc * 1.9) + ax * (h + rt * 0.4)),
            rt * 0.17,
            12,
            K::PIPE,
        )
    }
    h
}
