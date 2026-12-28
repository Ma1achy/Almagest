pub fn basin(m: &mut Mesh, g: &G, r: &Rec, p: &Plan, q: &Pose) {
    let s = stuff(r);
    let rr = p.d * 0.5;
    let d = q.d();
    let t = turn(d, X, Z * (rr * 0.9));
    let prof: Vec<(f64, f64)> = (0..=16)
        .map(|i| {
            let a = PI * 0.62 * i as f64 / 16.0;
            (rr * a.sin(), -rr * a.cos())
        })
        .collect();
    let mut inn: Vec<(f64, f64)> = prof.iter().map(|p| (p.0 * 0.94, p.1 * 0.94)).collect();
    inn.reverse();
    m.turned(&t, &prof, g.seg(rr).max(48), 0.0, TAU, 1.0, s.main);
    m.turned(&t, &inn, g.seg(rr).max(48), 0.0, TAU, 1.0, s.trim);
    let e = prof[16];
    m.torus(&T::new(t.m, t.ap(Z * (e.1 * 0.97))), e.0 * 0.97, rr * 0.045, 72, 12, s.main);
    let n = p.n * 3;
    for i in 0..n {
        let z = mix(-0.98, 0.30, (i as f64 + 0.5) / n as f64);
        let a = i as f64 * 2.39996;
        let o = v((1.0 - z * z).sqrt() * a.cos(), (1.0 - z * z).sqrt() * a.sin(), z);
        let c = t.ap(o * rr);
        let w = rr * 0.040;
        m.turned(
            &turn(t.m.ap(o), X, c),
            &[(w * 1.7, -w * 0.6), (w * 1.5, w * 0.5), (w, w * 0.9), (w * 0.8, w * 0.7), (w * 0.6, -w), (0.0, -w)],
            18,
            0.0,
            TAU,
            0.9,
            if i % 5 == 0 { s.shine } else { s.main },
        )
    }
    for i in 0..3 {
        let a = TAU * i as f64 / 3.0 + 0.5;
        let top = t.p + polar(rr * 0.62, a, -rr * 0.55);
        m.sweep(&[polar(rr * 1.15, a, -0.2), polar(rr * 1.0, a, rr * 0.22), top], rr * 0.075, 16, s.main)
    }
    m.rod(t.ap(Z * (-rr * 0.9)), t.ap(Z * (rr * 0.35)), rr * 0.03, 14, s.line);
    m.ball(&T::at(t.ap(Z * (rr * 0.38))), rr * 0.10, 28, s.shine);
    rest(m, g, r, polar(rr * 1.5 + r.body.height, q.az, 0.), &s)
}
pub fn web(m: &mut Mesh, g: &G, r: &Rec, p: &Plan) {
    let s = stuff(r);
    let rr = p.span * 0.5;
    let n = 24;
    let hi = p.f;
    let post = 8;
    let mut q = R::new(r.seed, 2);
    let ax = v(0.0, -0.55, 0.83).norm();
    let t = turn(ax, X, Z * (hi * 0.55 + rr * 0.45));
    let edge = |a: f64| {
        let k = post as f64;
        let x = (a * k / TAU).fract() - 0.5;
        let c = (PI / k).cos() / (x * TAU / k).cos();
        polar(rr * c * (1.0 - 0.10 * (1.0 - (2.0 * x).powi(2))), a, 0.)
    };
    for i in 0..post {
        let a = TAU * i as f64 / post as f64;
        let e = t.ap(polar(rr, a, 0.));
        let f = v(e.0 * 1.12, e.1 * 1.12, 0.);
        m.cone(f - Z * 0.3, e, 0.010 * rr + 0.05, 0.006 * rr + 0.03, 14, true, s.main);
        m.ball(&T::at(e), 0.016 * rr + 0.05, 14, s.shine);
        m.rod(e, f + polar(rr * 0.22, a, 0.), 0.012, 5, s.line)
    }
    for i in 0..n {
        let a = TAU * i as f64 / n as f64;
        m.rod(t.p, t.ap(edge(a)), 0.006 + rr * 0.0006, 6, s.line)
    }
    for k in 0..(rr / (0.045 * rr + 0.12)) as usize {
        let u = 0.12 + 0.86 * k as f64 / (rr / (0.045 * rr + 0.12));
        for i in 0..n {
            let (a, b) = (TAU * i as f64 / n as f64, TAU * (i + 1) as f64 / n as f64);
            if q.u() < 0.015 {
                continue;
            }
            let (x, y) = (t.ap(edge(a) * u), t.ap(edge(b) * u));
            let mid = (x + y) * 0.5 + (t.p - (x + y) * 0.5) * 0.05;
            let w = 0.004 + rr * 0.0004;
            m.rod(x, mid, w, 5, s.line);
            m.rod(mid, y, w, 5, s.line)
        }
    }
    m.turned(
        &t,
        &[(0.0, -0.05), (r.body.height * 0.55, -0.02), (r.body.height * 0.6, 0.05), (r.body.height * 0.45, 0.08), (0.0, 0.03)],
        32,
        0.0,
        TAU,
        0.8,
        s.trim,
    );
    let _ = g;
}

pub fn folk(m: &mut Mesh, t: &T, h: f64, n: usize, seed: u64, k: K) {
    let mut r = R::new(seed, 80);
    let w = h * r.r(0.62, 0.75);
    m.turned(
        &T::new(t.m, t.ap(Z * (h * 0.42))),
        &[
            (0.0, -0.10 * h),
            (w * 0.55, -0.08 * h),
            (w * 0.95, 0.06 * h),
            (w, 0.16 * h),
            (w * 0.86, 0.32 * h),
            (w * 0.52, 0.48 * h),
            (w * 0.22, 0.56 * h),
            (0.0, 0.58 * h),
        ],
        36,
        0.0,
        TAU,
        1.2,
        k,
    );
    for i in 0..n {
        let a = TAU * i as f64 / n as f64 + 0.12 * r.n();
        let (hip, kn, ft) = (
            polar(w * 0.72, a, h * 0.44),
            polar(w * r.r(1.35, 1.6), a, h * r.r(0.46, 0.66)),
            polar(w * r.r(1.5, 1.85), a + 0.1 * r.n(), 0.0),
        );
        let (r0, r1, r2) = (w * 0.24, w * 0.15, w * 0.10);
        let k2 = 10;
        let e = |i: usize| {
            let u = i as f64 / k2 as f64;
            (
                hip * ((1.0 - u) * (1.0 - u)) + kn * (2.0 * u * (1.0 - u)) + ft * (u * u),
                if u < 0.5 { mix(r0, r1, u * 2.0) } else { mix(r1, r2, u * 2.0 - 1.0) },
            )
        };
        for j in 0..k2 {
            let ((p, a), (q, b)) = (e(j), e(j + 1));
            m.cone(t.ap(p), t.ap(q), a, b, 14, false, k);
            m.ball(&T::at(t.ap(q)), b, 12, k)
        }
        m.turned(&T::new(t.m, t.ap(ft)), &[(r2 * 1.7, 0.0), (r2 * 1.5, r2 * 0.5), (r2 * 0.9, r2 * 1.0)], 14, 0.0, TAU, 0.8, k)
    }
}
