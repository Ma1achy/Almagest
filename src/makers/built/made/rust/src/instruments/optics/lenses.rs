pub fn lens_tube(m: &mut Mesh, g: &G, t: &T, d: f64, f: f64, back: f64, k: K) -> V {
    let s = g.seg(d).max(20);
    let (r0, r1) = (d * 0.5 * 0.62, d * 0.5 * 1.12);
    let l1 = f - back;
    m.turned(
        t,
        &[
            (r0, -back),
            (r0, -back * 0.6),
            (r0 * 1.12, -back * 0.59),
            (mix(r0, r1, 0.5), 0.0),
            (r1, l1 * 0.55),
            (r1 * 1.02, l1 - d * 0.9),
            (r1 * 1.14, l1 - d * 0.88),
            (r1 * 1.14, l1 - d * 0.1),
            (r1 * 1.2, l1),
            (r1 * 1.2, l1 + d * 0.9),
            (r1 * 1.14, l1 + d * 0.9),
            (r1 * 1.12, l1 + d * 0.1),
        ],
        s,
        0.0,
        TAU,
        0.35,
        k,
    );
    m.turned(
        &T::new(t.m, t.ap(Z * (l1 + d * 0.06))),
        &[(d * 0.52, 0.0), (d * 0.36, d * 0.045), (d * 0.18, d * 0.07), (0.0, d * 0.078)],
        s,
        0.0,
        TAU,
        1.0,
        K::GLASS,
    );
    m.turned(&T::new(t.m, t.ap(Z * (l1 - d * 0.2))), &[(r1, 0.0), (0.0, 0.0)], s, 0.0, TAU, 1.0, K::VELVET);
    for u in [0.0, 0.3, 0.62] {
        let z = mix(-back * 0.5, l1 - d, u);
        let r = mix(r0, r1, (z + back) / (l1 + back)) * 1.09;
        m.turned(
            &T::new(t.m, t.ap(Z * z)),
            &[(r * 0.9, -d * 0.05), (r, -d * 0.04), (r, d * 0.04), (r * 0.9, d * 0.05)],
            s,
            0.0,
            TAU,
            0.5,
            K::BRASS,
        )
    }
    let e = -back;
    m.turned(
        &T::new(t.m, t.ap(Z * e)),
        &[
            (d * 0.05, -d * 0.55),
            (d * 0.09, -d * 0.55),
            (d * 0.09, -d * 0.35),
            (d * 0.13, -d * 0.33),
            (d * 0.13, 0.0),
            (r0, 0.02 * d),
            (r0, d * 0.1),
        ],
        24,
        0.0,
        TAU,
        0.3,
        K::BRASS,
    );
    let side = t.m.0 * (r1 * 1.35);
    m.rod(t.ap(Z * (e + d * 0.2)) + side, t.ap(Z * (e + f * 0.22)) + side, d * 0.055, 14, K::BRASS);
    for z in [0.05, 0.18] {
        let c = t.ap(Z * (e + f * z));
        m.beam(c, c + side, d * 0.05, d * 0.05, t.m.2, K::BRASS)
    }
    let c = t.ap(Z * (e + d * 0.25));
    for i in 0..2 {
        let q = t.m.1 * (r0 * 1.2) * if i == 0 { 1.0 } else { -1.0 };
        m.rod(c, c + q, d * 0.02, 8, K::BRASS);
        m.turned(&turn(q, t.m.2, c + q), &[(d * 0.07, 0.0), (d * 0.07, d * 0.03), (0.0, d * 0.035)], 14, 0.0, TAU, 0.3, K::BRASS)
    }
    t.ap(Z * (e - d * 0.55))
}
fn axis_mount(m: &mut Mesh, g: &G, q: &Pose, d: V, big: f64, tube: f64, head: V, k: K) -> V {
    let ax = v(0., q.lat.cos(), q.lat.sin());
    let dec = {
        let c = d.cross(ax);
        if c.len() < 1e-6 {
            X
        } else {
            c.norm()
        }
    };
    let c = head;
    let l = big;
    m.rod(c - ax * l * 0.75, c + ax * l * 0.42, l * 0.14, 24, k);
    m.turned(
        &turn(ax, X, c - ax * l * 0.72),
        &[(l * 0.42, 0.0), (l * 0.42, l * 0.05), (l * 0.12, l * 0.07)],
        48,
        0.0,
        TAU,
        0.3,
        K::BRASS,
    );
    let j = c + ax * l * 0.42;
    let end = j + dec * (tube * 0.62 + l * 0.42);
    m.rod(j - dec * l * 0.5, end - dec * tube * 0.55, l * 0.11, 22, k);
    m.rod(j - dec * l * 1.05, j - dec * l * 0.5, l * 0.06, 14, K::STEEL);
    for i in 0..3 {
        m.rod(j - dec * l * (0.66 + 0.13 * i as f64), j - dec * l * (0.77 + 0.13 * i as f64), l * 0.26, 28, k)
    }
    m.turned(
        &turn(dec, ax, end - dec * (tube * 0.60 + l * 0.05)),
        &[(l * 0.30, 0.0), (l * 0.30, l * 0.04), (l * 0.1, l * 0.05)],
        40,
        0.0,
        TAU,
        0.3,
        K::BRASS,
    );
    let _ = g;
    end
}
pub fn small_lens(m: &mut Mesh, g: &G, p: &Plan, q: &Pose) {
    let d = q.d();
    let head = g.tall * 0.80;
    let t = turn(d, d.cross(Z), Z * (head + p.d * 0.9));
    lens_tube(m, g, &t, p.d, p.f, p.f * 0.45, K::BRASS);
    let s = d.cross(Z).norm();
    for e in [-1.0, 1.0] {
        m.beam(
            Z * (head - 0.02) + s * (e * p.d * 0.62),
            Z * (head + p.d * 0.95) + s * (e * p.d * 0.62),
            p.d * 0.35,
            0.012,
            s,
            K::BRASS,
        )
    }
    m.turned(
        &T::at(Z * (head - 0.10)),
        &[(0.0, 0.0), (0.05, 0.0), (0.065, 0.03), (0.065, 0.07), (p.d * 0.75, 0.09), (p.d * 0.75, 0.105), (0.0, 0.105)],
        24,
        0.0,
        TAU,
        0.4,
        K::BRASS,
    );
    for i in 0..3 {
        let a = TAU * i as f64 / 3.0 + 0.3;
        let hi = polar(0.05, a, head - 0.05);
        let lo = polar(head * 0.46, a, 0.0);
        let tx = polar(1.0, a + PI * 0.5, 0.);
        for e in [-1.0, 1.0] {
            m.beam(hi + tx * (0.032 * e), lo.mix(hi, 0.42) + tx * (0.026 * e), 0.030, 0.018, tx, K::OAK)
        }
        m.beam(hi.mix(lo, 0.40), lo.mix(hi, 0.02), 0.036, 0.020, tx, K::OAK);
        m.cone(lo.mix(hi, 0.03), lo, 0.014, 0.003, 8, true, K::IRON);
        m.block(&T::new(M::look(lo - hi, tx), hi.mix(lo, 0.56)), v(0.085, 0.034, 0.03), 0.004, K::BRASS);
        let mid = Z * (head * 0.42);
        m.rod(mid, hi.mix(lo, 0.56), 0.006, 6, K::BRASS)
    }
}
pub fn long_lens(m: &mut Mesh, g: &G, p: &Plan, q: &Pose) {
    let l = p.f;
    let d = q.d();
    let eye = v(0., 0., g.tall * 0.72);
    let far = eye + d * l;
    let mid = eye + d * (l * 0.54);
    let mast = v(mid.0, mid.1, 0.0) + v(-d.1, d.0, 0.).norm() * 1.6;
    let top = Z * (mid.2 + l * 0.14);
    let r0 = 0.20 + l * 0.003;
    m.cone(mast, mast + top, r0, r0 * 0.45, 20, true, K::DEAL);
    let n = 12;
    for i in 0..n {
        let a = i as f64 / n as f64;
        let z = top.2 * a;
        for e in [-1.0, 1.0] {
            m.rod(mast + v(0., 0., z + 0.5), mast + v(0.32 * e, 0., z + 0.5), 0.018, 6, K::IRON)
        }
    }
    let up = {
        let s = d.cross(Z).norm();
        s.cross(d).norm()
    };
    let s = d.cross(Z).norm();
    let np = (l / 5.5).ceil() as usize;
    let sag = |u: f64| up * (-(l * 0.0016) * (1.0 - (2.0 * u - 1.08).powi(2)));
    let at = |u: f64| eye + d * (l * u) + sag(u);
    for i in 0..np {
        let (a, b) = (at(i as f64 / np as f64), at((i + 1) as f64 / np as f64));
        m.beam(a - up * 0.14, b - up * 0.14, 0.26, 0.03, up, K::DEAL);
        m.beam(a + s * 0.13, b + s * 0.13, 0.03, 0.26, up, K::DEAL)
    }
    let ns = (l / 2.2) as usize;
    for i in 0..=ns {
        let u = i as f64 / ns as f64;
        let c = at(u) - s * 0.02 + up * 0.02;
        let w = mix(0.05, p.d, u);
        let o: Vec<(f64, f64)> = (0..14)
            .map(|j| {
                let a = TAU * j as f64 / 14.0;
                (0.17 * a.cos(), 0.17 * a.sin())
            })
            .collect();
        if w < 0.15 {
            for (j, x) in o.iter().enumerate() {
                let y = o[(j + 1) % 14];
                let t = turn(d, s, c);
                let k = w * 0.5 / 0.17;
                m.quad(
                    t.ap(v(x.0, x.1, 0.)),
                    t.ap(v(y.0, y.1, 0.)),
                    t.ap(v(y.0 * k, y.1 * k, 0.)),
                    t.ap(v(x.0 * k, x.1 * k, 0.)),
                    K::DEAL,
                );
                m.quad(
                    t.ap(v(x.0 * k, x.1 * k, 0.)),
                    t.ap(v(y.0 * k, y.1 * k, 0.)),
                    t.ap(v(y.0, y.1, 0.)),
                    t.ap(v(x.0, x.1, 0.)),
                    K::DEAL,
                )
            }
        } else {
            m.torus(&turn(d, s, c), 0.16, 0.012, 24, 6, K::OAK)
        }
    }
    m.turned(
        &turn(d, s, far),
        &[(p.d * 0.62, -0.05), (p.d * 0.62, 0.12), (p.d * 0.5, 0.12), (p.d * 0.5, 0.04)],
        32,
        0.0,
        TAU,
        0.3,
        K::BRASS,
    );
    m.turned(&turn(d, s, far + d * 0.06), &[(p.d * 0.5, 0.0), (0.0, 0.012)], 32, 0.0, TAU, 1.0, K::GLASS);
    let et = turn(d, s, eye - d * 0.15);
    m.turned(&et, &[(0.018, -0.2), (0.03, -0.2), (0.03, 0.0), (0.05, 0.02), (0.05, 0.35)], 18, 0.0, TAU, 0.3, K::BRASS);
    let hang = mast + top - Z * 0.4;
    let hold = at(0.54) + up * (l * 0.055);
    m.rod(hang, hold, 0.02, 6, K::DEAL);
    for u in [0.12, 0.30, 0.46, 0.62, 0.78, 0.96] {
        m.tube(hold, at(u) + up * 0.16, 0.011, 5, K::DEAL)
    }
    for i in 0..4 {
        let a = TAU * i as f64 / 4.0 + 0.7;
        m.tube(hang, mast + polar(top.2 * 0.5, a, 0.), 0.016, 5, K::DEAL);
        m.rod(mast + polar(top.2 * 0.5, a, -0.1), mast + polar(top.2 * 0.5 + 0.25, a, 0.6), 0.05, 8, K::OAK)
    }
    for (u, a) in [(0.9, 0.8), (0.9, -0.8), (0.3, 1.2)] {
        m.tube(at(u) - up * 0.16, v(at(u).0, at(u).1, 0.) + polar(l * 0.10, a, 0.9), 0.008, 5, K::DEAL)
    }
    let fe = v(eye.0, eye.1, 0.) - d * 0.15;
    for e in [-1.0, 1.0] {
        m.beam(fe + s * (0.35 * e) - v(d.0, d.1, 0.) * 0.2, eye - d * 0.1 - up * 0.1, 0.05, 0.05, s, K::OAK)
    }
    m.beam(fe + v(d.0, d.1, 0.) * 0.5, eye + d * 0.2 - up * 0.1, 0.05, 0.05, s, K::OAK)
}
