pub fn dome_lens(m: &mut Mesh, g: &G, p: &Plan, q: &Pose) {
    let d = q.d();
    let pier = p.house * 0.62;
    let big = p.f * 0.15;
    m.block(&T::at(Z * (pier * 0.42)), v(big * 1.1, big * 1.5, pier * 0.84), 0.06, K::IRON);
    m.turned(&T::at(V::default()), &[(big * 1.2, 0.0), (big * 1.2, 0.5), (big * 0.9, 0.7)], 24, 0.0, TAU, 0.3, K::IRON);
    let head = Z * (pier + big * 0.4);
    m.block(&T::at(Z * (pier * 0.84 + big * 0.12)), v(big * 0.8, big * 1.3, big * 0.5), 0.08, K::IRON);
    let c = axis_mount(m, g, q, d, big, p.d * 1.1, head, K::IRON);
    let t = turn(d, d.cross(Z), c);
    let eye = lens_tube(m, g, &t, p.d, p.f, p.f * 0.40, K::HULL);
    let away = v(-d.0, -d.1, 0.).norm();
    let st = eye + away * 0.7;
    let z = (st.2 - g.tall * 0.8).max(0.4);
    let s = v(-away.1, away.0, 0.);
    m.slab(&T::new(M(away, s, Z), v(st.0, st.1, z)), v(1.4, 1.6, 0.06), K::OAK);
    let pl = |a: f64, b: f64| v(st.0, st.1, z) + away * a + s * b;
    fence(m, g, &[pl(-0.7, -0.8), pl(0.7, -0.8)], K::OAK);
    fence(m, g, &[pl(-0.7, 0.8), pl(0.7, 0.8)], K::OAK);
    flight(m, g, v(st.0, st.1, 0.) + away * (0.7 + z * 0.9), pl(0.7, 0.), 1.4, K::OAK, true);
    for (a, b) in [(-0.65, -0.7), (-0.65, 0.7), (0.6, -0.7), (0.6, 0.7)] {
        m.beam(v(st.0, st.1, 0.) + away * a + s * b, pl(a, b), 0.12, 0.12, s, K::OAK)
    }
}
pub fn dome_mirror(m: &mut Mesh, g: &G, p: &Plan, q: &Pose) {
    let d = q.d();
    let ax = v(0., q.lat.cos(), q.lat.sin());
    let dec = {
        let c = d.cross(ax);
        if c.len() < 1e-6 {
            X
        } else {
            c.norm()
        }
    };
    let w = p.d * 0.72;
    let c = Z * (p.house * 0.56);
    let t = turn(d, dec, c);
    let (lo, hi) = (-p.f * 0.30, p.f * 0.72);
    let r = p.d * 0.60;
    let tb = p.d * 0.028;
    m.block(&T::new(t.m, c), v(w * 2.0 * 0.94, w * 2.0 * 0.94, p.d * 0.02), 0.0, K::VELVET);
    m.t.truncate(m.t.len().saturating_sub(12));
    let box_ = p.d * 0.30;
    for s in 0..4 {
        let a = PI * 0.5 * s as f64;
        let e = |a: f64, z: f64| t.ap(polar(r * 1.18, a + PI * 0.25, z));
        m.beam(e(a, 0.0), e(a + PI * 0.5, 0.0), box_ * 0.7, box_, d, K::HULL);
        for (z, rr) in [(hi, r), (lo, r)] {
            let n = |b: f64| t.ap(polar(rr, b, z));
            let mid = a + PI * 0.5;
            m.rod(e(a, 0.0), n(mid), tb, 14, K::HULL);
            m.rod(e(a + PI * 0.5, 0.0), n(mid), tb, 14, K::HULL)
        }
    }
    let sg = g.seg(r);
    m.turned(
        &T::new(t.m, t.ap(Z * hi)),
        &[
            (r * 0.94, -p.d * 0.09),
            (r * 1.06, -p.d * 0.09),
            (r * 1.06, p.d * 0.09),
            (r * 0.94, p.d * 0.09),
            (r * 0.94, -p.d * 0.09),
        ],
        sg,
        0.0,
        TAU,
        0.2,
        K::HULL,
    );
    for i in 0..4 {
        let a = PI * 0.5 * i as f64 + PI * 0.25;
        m.beam(t.ap(polar(r, a, hi)), t.ap(polar(p.d * p.hole * 0.5, a, hi - p.d * 0.1)), 0.03, p.d * 0.05, d, K::HULL)
    }
    m.turned(
        &T::new(t.m, t.ap(Z * (hi - p.d * 0.25))),
        &[(p.d * p.hole * 0.42, 0.0), (p.d * p.hole * 0.5, 0.05), (p.d * p.hole * 0.5, p.d * 0.45), (0.0, p.d * 0.45)],
        32,
        0.0,
        TAU,
        0.3,
        K::HULL,
    );
    m.turned(
        &T::new(t.m, t.ap(Z * (hi - p.d * 0.26))),
        &[(0.0, 0.0), (p.d * p.hole * 0.40, 0.012 * p.d)],
        32,
        0.0,
        TAU,
        1.0,
        K::SILVERED,
    );
    m.turned(
        &T::new(t.m, t.ap(Z * lo)),
        &[(0.0, -p.d * 0.16), (r * 0.9, -p.d * 0.16), (r * 1.03, -p.d * 0.08), (r * 1.03, p.d * 0.09), (p.d * 0.5, p.d * 0.09)],
        sg,
        0.0,
        TAU,
        0.3,
        K::HULL,
    );
    let mp: Vec<(f64, f64)> = (0..=14)
        .map(|i| {
            let x = mix(p.d * 0.5, p.d * 0.08, i as f64 / 14.0);
            (x, p.d * 0.04 + x * x / (4.0 * p.f))
        })
        .collect();
    m.turned(&T::new(t.m, t.ap(Z * lo)), &mp, sg, 0.0, TAU, 1.0, K::SILVERED);
    m.turned(
        &T::new(t.m, t.ap(Z * (lo + p.d * 0.04))),
        &[(p.d * 0.08, 0.0), (p.d * 0.07, p.d * 0.5), (0.0, p.d * 0.5)],
        24,
        0.0,
        TAU,
        0.3,
        K::DARK,
    );
    let yl = p.d * 1.55;
    let up = dec.cross(ax).norm();
    for s in [-1.0, 1.0] {
        let y = c + dec * (s * p.d * 1.02);
        m.rod(c + dec * (s * r * 1.05), y, p.d * 0.10, 20, K::STEEL);
        m.rod(y - ax * yl, y + ax * yl, p.d * 0.21, 28, K::HULL)
    }
    let hs = turn(ax, dec, c + ax * yl);
    let big = p.d * 1.42;
    let gap = 0.62;
    let ho = if up.dot(Z) > 0.0 { PI * 0.5 } else { -PI * 0.5 };
    let n = 64;
    for i in 0..n {
        let a = |i: usize| ho + gap + (TAU - 2.0 * gap) * i as f64 / n as f64;
        let (a0, a1) = (a(i), a(i + 1));
        let inn = p.d * 0.80;
        let th = p.d * 0.16;
        let pt = |r: f64, a: f64, z: f64| hs.ap(polar(r, a, z));
        for (ra, rb, z0, z1) in [(inn, big, th, th), (big, big, -th, th), (big, inn, -th, -th), (inn, inn, th, -th)] {
            m.quad(pt(ra, a0, z0), pt(rb, a0, z1), pt(rb, a1, z1), pt(ra, a1, z0), K::HULL);
            m.quad(pt(ra, a1, z0), pt(rb, a1, z1), pt(rb, a0, z1), pt(ra, a0, z0), K::HULL)
        }
    }
    let lowc = c - ax * yl;
    m.beam(lowc - dec * p.d * 1.1, lowc + dec * p.d * 1.1, p.d * 0.42, p.d * 0.42, up, K::HULL);
    m.cone(lowc, lowc - ax * p.d * 0.7, p.d * 0.3, p.d * 0.12, 24, true, K::STEEL);
    let nb = hs.p;
    for s in [-1.0, 1.0] {
        let side = v(ax.1, -ax.0, 0.).norm();
        let q = nb + side * (s * big * 0.62) - Z * (big * 0.80);
        m.block(&T::at(v(q.0, q.1, q.2 * 0.5)), v(p.d * 0.5, p.d * 0.5, q.2.max(0.3)), 0.05, K::HULL);
        m.block(&T::at(q), v(p.d * 0.32, p.d * 0.45, p.d * 0.22), 0.04, K::STEEL)
    }
    let s = lowc - ax * p.d * 0.65;
    m.block(&T::at(v(s.0, s.1, s.2 * 0.5)), v(p.d * 0.7, p.d * 0.6, s.2.max(0.3)), 0.05, K::HULL)
}
