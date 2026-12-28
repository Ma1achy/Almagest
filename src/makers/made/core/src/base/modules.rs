pub fn module(m: &mut Mesh, t: &T, o: &Mod, h: &Hand, seed: u64) {
    let mut q = R::new(seed, 1);
    let (r, l) = (o.r, o.len);
    let cone = (r * 0.42).min(l * 0.2);
    let pr = r * 0.46;
    let pr = pr.max(h.hatch * 0.62).min(r * 0.8);
    let seg = 72;
    m.turned(
        t,
        &[
            (pr * 1.1, 0.0),
            (r * 0.80, cone * 0.35),
            (r * 0.97, cone * 0.9),
            (r * 0.97, l - cone * 0.9),
            (r * 0.80, l - cone * 0.35),
            (pr * 1.1, l),
        ],
        seg,
        0.0,
        TAU,
        0.7,
        h.hull,
    );
    let n = ((l - 2.0 * cone) / 1.45).round().max(1.0) as usize;
    let w = (l - 2.0 * cone) / n as f64;
    let round = ((TAU * r) / 1.5).round() as usize;
    for i in 0..n {
        let z = cone + i as f64 * w;
        for j in 0..round {
            let a = TAU * j as f64 / round as f64 + if o.windows > 0 { 0.0 } else { 0.1 * i as f64 };
            let da = TAU / round as f64;
            let e = 0.010 / r;
            let lift = 0.035 + 0.006 * q.u();
            if q.u() < 0.015 {
                continue;
            }
            let k = if q.u() < 0.10 {
                if h.skin == K::CLOTH {
                    K::WHITE
                } else {
                    h.hull
                }
            } else {
                h.skin
            };
            let rr = r + lift;
            m.turned(
                t,
                &[
                    (r * 0.975, z + 0.012),
                    (rr - 0.01, z + 0.012),
                    (rr, z + 0.03),
                    (rr + 0.004, z + w * 0.5),
                    (rr, z + w - 0.03),
                    (rr - 0.01, z + w - 0.012),
                    (r * 0.975, z + w - 0.012),
                ],
                6,
                a + e,
                a + da - e,
                0.5,
                k,
            );
            for (sa, zz) in [
                (a + e * 4.0, z + 0.05),
                (a + da - e * 4.0, z + 0.05),
                (a + e * 4.0, z + w - 0.05),
                (a + da - e * 4.0, z + w - 0.05),
            ] {
                let c = v(sa.cos(), sa.sin(), 0.0);
                m.rod(t.ap(c * (rr - 0.01) + v(0., 0., zz)), t.ap(c * (rr + 0.012) + v(0., 0., zz)), 0.014, 6, K::STEEL)
            }
        }
    }
    for z in [cone * 0.95, l - cone * 0.95] {
        m.turned(
            t,
            &[(r * 0.98, z - 0.06), (r * 1.045, z - 0.05), (r * 1.045, z + 0.05), (r * 0.98, z + 0.06)],
            seg,
            0.0,
            TAU,
            0.3,
            K::ALU,
        )
    }
    for s in 0..6 {
        let a = TAU * (s as f64 + 0.25) / 6.0 + 0.2;
        let c = v(a.cos(), a.sin(), 0.0);
        let mut z = cone + 0.15;
        while z < l - cone - 0.8 {
            let g = h.gap * q.r(0.9, 1.5);
            if q.u() < 0.8 {
                rail(m, t, c * (r + 0.04) + v(0., 0., z), c * (r + 0.04) + v(0., 0., z + g), c, h)
            }
            z += g + q.r(0.12, 0.5)
        }
        if s % 2 == 0 {
            for (e, zz) in [(1.0, cone), (-1.0, l - cone)] {
                let b = c * (pr * 1.35) + v(0., 0., zz - e * cone * 0.7);
                let d = c * (r * 0.90) + v(0., 0., zz - e * cone * 0.32);
                rail(m, t, b, d, c + v(0., 0., -e * 1.2), h)
            }
        }
    }
    for (a, k, w0) in [(4.35, K::ALU, 0.32), (1.05, K::CLOTH, 0.22)] {
        let c = v(f64::cos(a), f64::sin(a), 0.0);
        m.beam(t.ap(c * (r + 0.09) + v(0., 0., cone)), t.ap(c * (r + 0.09) + v(0., 0., l - cone)), w0, 0.09, t.m.ap(c), k);
        for j in 0..3 {
            let e = v(-c.1, c.0, 0.0) * (w0 * 0.7 + 0.05 * j as f64);
            let mut p = vec![];
            let nn = 14;
            for i in 0..=nn {
                let z = cone * 0.6 + (l - 1.2 * cone) * i as f64 / nn as f64;
                p.push(t.ap(c * (r + 0.07 + 0.012 * q.u()) + e + v(0., 0., z) + v(-c.1, c.0, 0.0) * (0.02 * q.n())))
            }
            m.sweep(&p, 0.014 + 0.005 * j as f64, 6, if j == 1 { K::CLOTH } else { K::DARK })
        }
    }
    for _ in 0..o.boxes {
        let a = q.r(0.0, TAU);
        let z = q.r(cone + 0.5, l - cone - 0.5);
        if o.sides.iter().any(|s| (s.0 - z).abs() < pr + 0.7 && (s.1 - a).cos() > 0.4) {
            continue;
        }
        let c = v(a.cos(), a.sin(), 0.0);
        let s = v(q.r(0.4, 1.1), q.r(0.35, 0.8), q.r(0.18, 0.45));
        let b = T::new(M::look(c, v(0., 0., 1.)), c * (r + 0.09 + s.2 * 0.5) + v(0., 0., z));
        bx(m, &t.then(&b), s, &mut q, h)
    }
    if h.looks {
        for i in 0..o.windows {
            let a = PI * (i % 2) as f64 + 0.0;
            let z = cone + (l - 2.0 * cone) * (i as f64 / 2.0 + 0.5).fract().max(0.2);
            let c = v(a.cos(), a.sin(), 0.0);
            let b = T::new(M::look(c, v(0., 0., 1.)), c * (r + 0.06) + v(0., 0., z));
            window(m, &t.then(&b), 0.26, 1.9)
        }
    }
    let ends = [T::new(M::look(v(0., 0., -1.), v(1., 0., 0.)), v(0., 0., -0.05)), T::new(M::ONE, v(0., 0., l + 0.05))];
    for i in 0..2 {
        if o.ends[i] {
            port(m, &t.then(&ends[i]), pr, h, false)
        } else {
            m.turned(
                t,
                &if i == 0 { [(pr * 1.1, -0.3), (pr * 1.1, 0.1)] } else { [(pr * 1.1, l - 0.1), (pr * 1.1, l + 0.3)] },
                40,
                0.0,
                TAU,
                0.4,
                K::ALU,
            )
        }
    }
    for &(z, a) in &o.sides {
        let c = v(a.cos(), a.sin(), 0.0);
        let b = T::new(M::look(c, v(0., 0., 1.)), c * (r + 0.30) + v(0., 0., z));
        let b = t.then(&b);
        m.turned(&b, &[(pr * 1.25, -0.5), (pr * 1.12, -0.05)], 40, 0.0, TAU, 0.4, h.hull);
        port(m, &b, pr, h, false)
    }
    for i in 0..3 {
        let a = q.r(0.0, TAU);
        let c = v(a.cos(), a.sin(), 0.0);
        let z = l - cone * 0.5;
        if i == 0 {
            let b = t.ap(c * r * 0.8 + v(0., 0., z));
            let e = b + t.m.ap(c * 0.9 + v(0., 0., 0.4));
            m.rod(b, e, 0.012, 5, K::STEEL);
            m.ball(&T::at(e), 0.03, 6, K::WHITE)
        } else {
            m.rod(t.ap(c * r + v(0., 0., z - cone)), t.ap(c * (r + 0.10) + v(0., 0., z - cone)), 0.05, 10, K::DARK)
        }
    }
}
