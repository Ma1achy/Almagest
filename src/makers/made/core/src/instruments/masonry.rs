pub fn masonry(m: &mut Mesh, g: &G, p: &Plan, q: &Pose) {
    let rad = p.f;
    let lat = q.lat.abs().max(0.12);
    let wide = (rad * 0.16).max(1.6);
    let k = K::LIME;
    let s = if q.lat < 0.0 { -1.0 } else { 1.0 };
    let north = |y: f64| y * s;
    let axis = v(0., north(lat.cos()), lat.sin());
    let run = rad * 1.02 / lat.sin().max(0.35);
    let base = run * lat.cos();
    let low = (rad * lat.cos() - base * 0.5 * lat.tan() + 0.4).max(rad * 0.12);
    let hi = low + base * lat.tan();
    let t = T::ONE;
    let hz = move |_: f64, y: f64| low + (y * s + base * 0.5) * lat.tan();
    let (a, b) = (north(-base * 0.5), north(base * 0.5));
    for e in [-1.0, 1.0] {
        let (x0, x1) = (e * wide * 0.5, e * wide * 0.27);
        let mut ring = [(x1, a), (x0, a), (x0, b), (x1, b)];
        if e * s < 0.0 {
            ring.reverse()
        }
        prism(m, &t, &ring, -0.5, &hz, k);
        let mut ring = [(x0 + e * 0.02, a), (x0 * 0.80, a), (x0 * 0.80, b), (x0 + e * 0.02, b)];
        if e * s > 0.0 {
            ring.reverse()
        }
        prism(m, &t, &ring, 0.0, &move |x, y| hz(x, y) + 0.02, K::MARBLE)
    }
    let n = (hi / g.step.max(0.15)) as usize;
    for i in 0..n {
        let u = (i as f64 + 0.5) / n as f64;
        let y = mix(a, b, u);
        m.slab(
            &T::at(v(0., y, (low + (hi - low) * u) * 0.5 - 0.45)),
            v(wide * 0.56, base / n as f64 * 1.02, low + (hi - low) * u),
            k,
        )
    }
    for i in 0..((base / (wide * 1.5)) as usize) {
        let y = mix(a, b, (i as f64 + 1.0) / (base / (wide * 1.5)) * 0.98 + 0.05);
        let h = hz(0., y) * 0.42;
        if h < 1.6 {
            continue;
        }
        for e in [-1.0, 1.0] {
            let w = wide * 0.24;
            let mut o = vec![(-w, 0.0), (w, 0.0)];
            for j in 0..=10 {
                let a = PI * j as f64 / 10.0;
                o.push((w * a.cos(), h - w + w * a.sin()))
            }
            m.plate(&T::new(M(Y, Z, X), v(e * (wide * 0.5 + 0.004), y, 0.0)), &o, 0.01, K::VELVET)
        }
    }
    let c = v(0., 0., hz(0., 0.));
    let u0 = axis.cross(X).norm();
    let down = if u0.2 < 0.0 { u0 } else { -u0 };
    let deep = wide * 0.75;
    let ns = 64;
    for e in [-1.0, 1.0] {
        let o = v(e * wide * 0.5, 0., 0.);
        let f = |j: usize, rr: f64, w: f64| {
            let a = PI * 0.5 * j as f64 / ns as f64;
            c + o + X * (e * rr * a.sin()) + down * (rr * a.cos()) + axis * w
        };
        for j in 0..ns {
            let (h, th) = (deep * 0.5, rad * 0.05 + 0.5);
            let quad = |m: &mut Mesh, mut p: [V; 4], k: K| {
                if e > 0.0 {
                    p.reverse()
                }
                m.quad(p[0], p[1], p[2], p[3], k)
            };
            for (w0, w1, k) in [(-h, -h * 0.55, K::MARBLE), (-h * 0.55, h * 0.55, k), (h * 0.55, h, K::MARBLE)] {
                quad(m, [f(j, rad, w0), f(j + 1, rad, w0), f(j + 1, rad, w1), f(j, rad, w1)], k)
            }
            quad(m, [f(j, rad + th, h), f(j + 1, rad + th, h), f(j + 1, rad + th, -h), f(j, rad + th, -h)], k);
            quad(m, [f(j, rad, h), f(j + 1, rad, h), f(j + 1, rad + th, h), f(j, rad + th, h)], k);
            quad(m, [f(j, rad + th, -h), f(j + 1, rad + th, -h), f(j + 1, rad, -h), f(j, rad, -h)], k);
            if g.sees(0.02) {
                let q = f(j, rad - 0.004, -h * 0.98);
                let q2 = f(j, rad - 0.004, -h * if j % 4 == 0 { 0.62 } else { 0.80 });
                m.beam(q, q2, 0.02, 0.006, c + o - q, K::DARK)
            }
        }
        let end = f(ns, rad, 0.0);
        let ty = end + X * (e * (rad * 0.05 + 1.4));
        let zt = end.2;
        m.block(&T::at(v(ty.0, ty.1, zt * 0.5 - 0.3)), v(2.4, deep * 1.7, zt + 0.6), 0.05, k);
        flight(m, g, v(ty.0, ty.1 - deep * 0.85 - zt * 1.1, 0.0), v(ty.0, ty.1 - deep * 0.85, zt), 1.2, k, false);
        fence(m, g, &[v(ty.0 + e * 1.1, ty.1 - deep * 0.8, zt), v(ty.0 + e * 1.1, ty.1 + deep * 0.8, zt)], K::IRON);
        for j in 0..5 {
            let j2 = (j as f64 + 0.5) / 5.0;
            let q = f((ns as f64 * j2) as usize, rad + rad * 0.05 + 0.4, 0.0);
            if q.2 > 0.6 {
                m.block(&T::at(v(q.0, q.1, q.2 * 0.5 - 0.3)), v(1.1, deep * 0.8, q.2 + 0.5), 0.0, k)
            }
        }
    }
    let top = v(0., b, hi);
    m.turned(&T::at(top - Z * 0.4), &[(wide * 0.62, 0.0), (wide * 0.62, 0.35), (wide * 0.42, 0.4)], 24, 0.0, TAU, 0.3, k);
    for i in 0..6 {
        let a = TAU * i as f64 / 6.0;
        m.rod(top + polar(wide * 0.42, a, 0.), top + polar(wide * 0.42, a, g.tall * 1.2), 0.09, 10, K::MARBLE)
    }
    m.turned(
        &T::at(top + Z * (g.tall * 1.2)),
        &[(wide * 0.58, 0.0), (wide * 0.58, 0.12), (wide * 0.44, 0.2), (wide * 0.34, 0.6), (0.0, wide * 0.42 + 0.35)],
        28,
        0.0,
        TAU,
        0.8,
        k,
    )
}
pub fn rings(m: &mut Mesh, g: &G, p: &Plan, q: &Pose) {
    let rad = p.f * 0.5;
    let stand = (g.tall * 0.85 - rad * 0.4).max(0.5) + rad;
    let c = Z * stand;
    let axis = v(0., q.lat.cos(), q.lat.sin());
    let hoop = |m: &mut Mesh, n: V, r: f64, w: f64, h: f64, k: K| {
        let t = turn(n, frame(n).0, c);
        arc(m, g, &t, r, 0.0, TAU, h, w, k);
        if g.sees(0.004) {
            for i in 0..180 {
                let a = TAU * i as f64 / 180.0;
                let u = t.ap(polar(r + h * 0.52, a, 0.));
                let b = t.m.2
                    * (w * if i % 15 == 0 {
                        0.5
                    } else if i % 5 == 0 {
                        0.36
                    } else {
                        0.22
                    });
                m.beam(u - b * 0.2, u + b, 0.002, 0.002, u - c, K::DARK)
            }
        }
    };
    let s = rad;
    hoop(m, X, s, s * 0.050, s * 0.022, K::BRASS);
    hoop(m, Z, s * 1.035, s * 0.030, s * 0.075, K::BRASS);
    hoop(m, axis, s * 0.955, s * 0.045, s * 0.018, K::BRASS);
    let side = X * q.az.cos() + axis.cross(X) * q.az.sin();
    hoop(m, side, s * 0.90, s * 0.045, s * 0.018, K::BRASS);
    let ecl = (axis * 0.917 + axis.cross(side).norm() * 0.40).norm();
    hoop(m, ecl, s * 0.955, s * 0.10, s * 0.010, K::BRASS);
    for e in [-0.99, 0.99] {
        let n = axis * e;
        m.rod(c + n * s * 0.86, c + n * s * 1.06, s * 0.014, 14, K::BRASS)
    }
    m.rod(c - axis * s * 0.9, c + axis * s * 0.9, s * 0.007, 10, K::IRON);
    m.ball(&T::at(c), s * 0.055, 28, K::BRASS);
    let look = (axis * 0.45 + axis.cross(side).norm() * 0.89).norm();
    for e in [-1.0, 1.0] {
        let a = c + look * (s * 0.86 * e);
        m.block(&T::new(M::look(look, side), a), v(s * 0.07, s * 0.07, s * 0.012), 0.0, K::BRASS);
        m.turned(
            &turn(look, side, a),
            &[(s * 0.010, -s * 0.03), (s * 0.018, 0.0), (s * 0.010, s * 0.03)],
            12,
            0.0,
            TAU,
            0.5,
            K::BRASS,
        )
    }
    m.beam(c - look * s * 0.88, c + look * s * 0.88, s * 0.03, s * 0.012, side, K::BRASS);
    for i in 0..4 {
        let a = PI * 0.25 + PI * 0.5 * i as f64;
        let foot = polar(s * 0.80, a, 0.32);
        let hi = c + polar(s * 1.03, a, -s * 0.04);
        let h = hi.2 - foot.2;
        let d = hi - foot;
        let t = turn(d, X, foot);
        let w = s * 0.045;
        m.turned(
            &t,
            &[
                (w * 1.5, 0.0),
                (w * 1.5, 0.05),
                (w * 0.8, 0.09),
                (w * 1.25, h * 0.18),
                (w * 0.7, h * 0.36),
                (w * 0.62, h * 0.5),
                (w * 0.9, h * 0.66),
                (w * 0.55, h * 0.8),
                (w * 0.8, h * 0.93),
                (w * 0.5, d.len()),
            ],
            20,
            0.0,
            TAU,
            1.1,
            K::BRONZE,
        );
        m.beam(foot + Z * 0.03, v(0., 0., 0.35), w * 1.5, w * 1.5, Z, K::BRONZE)
    }
    m.turned(
        &T::at(Z * 0.3),
        &[(s * 0.10, 0.0), (s * 0.12, 0.1), (s * 0.05, 0.25), (s * 0.035, stand - s - 0.3)],
        24,
        0.0,
        TAU,
        0.8,
        K::BRONZE,
    );
    for (i, r) in [1.32, 1.18, 1.05].into_iter().enumerate() {
        let z = i as f64 * 0.11;
        m.turned(&T::at(Z * z), &[(s * r, 0.0), (s * r, 0.11), (0.0, 0.11)], 8, PI / 8.0, TAU + PI / 8.0, 0.1, K::MARBLE)
    }
}
