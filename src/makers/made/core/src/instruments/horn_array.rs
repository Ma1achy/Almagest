pub fn great_horn(m: &mut Mesh, g: &G, r: &Rec, p: &Plan, q: &Pose) {
    let s = stuff(r);
    let mouth = p.d;
    let len = p.f.max(p.d * 4.6);
    let turns = 0.86;
    let d = q.d();
    let side = d.cross(Z).norm();
    let c = Z * (mouth * 0.55 + len * 0.03);
    let t = T::new(M(d.cross(side).norm() * -1.0, side * 1.0, d), c);
    let up = t.m.0;
    let t = if up.2 > 0.0 { T::new(M(-t.m.0, -t.m.1, t.m.2), c) } else { t };
    let (thr, out) = horn(m, g, &t, r.body.height * 0.26, mouth, len, turns, s.main);
    let foot = |m: &mut Mesh, x: V, w: f64| {
        let k = v(x.0, x.1, 0.);
        if x.2 > 0.3 {
            m.turned(
                &T::at(k),
                &[(w * 1.6, -0.3), (w * 1.35, 0.15), (w * 0.8, x.2 * 0.4), (w * 0.9, x.2 * 0.8), (w * 1.1, x.2)],
                28,
                0.0,
                TAU,
                0.8,
                s.main,
            )
        }
    };
    foot(m, c - d * (mouth * 0.25) - Z * (mouth * 0.40), mouth * 0.10);
    for (u, e) in [(0.80, -1.0), (0.80, 1.0)] {
        let (cc, _, rr) = bend(r.body.height * 0.26, mouth, len, turns, u);
        let q = t.ap(cc) + side * (e * rr * 0.55);
        let z = q.2 - rr * 0.80;
        let k = v(q.0, q.1, 0.) - d * (0.4) + side * (e * mouth * 0.16);
        let hi = v(q.0, q.1, z);
        let w = mouth * 0.075;
        if z > 0.5 {
            m.cone(k - Z * 0.4, k.mix(hi, 0.5), w * 1.5, w, 20, false, s.main);
            m.cone(k.mix(hi, 0.5), hi + Z * (rr * 0.12), w, w * 1.25, 20, false, s.main);
            m.turned(&T::at(k), &[(w * 2.6, -0.3), (w * 2.2, 0.3), (w * 1.4, 0.8)], 24, 0.0, TAU, 0.7, s.main)
        }
    }
    let seat = c - d * (mouth * 1.05 + r.body.height * 2.0);
    for i in 0..6 {
        let u = 0.42 + 0.10 * i as f64;
        let (cc, ax, rr) = bend(r.body.height * 0.26, mouth, len, turns, u);
        let tt = turn(t.m.ap(ax), t.m.1, t.ap(cc));
        let w = 0.05 * rr + 0.10;
        m.turned(
            &tt,
            &[(rr * 1.03, -w * 1.6), (rr * 1.10 + w * 0.3, -w), (rr * 1.10 + w * 0.3, w), (rr * 1.03, w * 1.6)],
            g.seg(rr).max(32),
            0.0,
            TAU,
            0.6,
            s.main,
        )
    }
    let np = 56;
    for i in 0..np {
        let u = 0.30 + 0.68 * i as f64 / np as f64;
        let (cc, ax, rr) = bend(r.body.height * 0.26, mouth, len, turns, u);
        let c = t.ap(cc);
        let ax = t.m.ap(ax);
        let o = (side * -0.92 + ax.cross(side) * 0.38 * if ax.cross(side).dot(Z) > 0.0 { 1.0 } else { -1.0 }).norm();
        bar(m, g, c + o * (rr * 1.0), c + o * (rr * 1.06 + 0.55), 0.07, s.line)
    }
    let _ = seat;
    let c0 = v(thr.0, thr.1, 0.) + side * (mouth * 0.12);
    rest(m, g, r, c0, &s);
    let ear = c0 + Z * (r.body.height * 1.0);
    let k = 16;
    let w = r.body.height * 0.13;
    let b = thr + out * (mouth * 0.45);
    let pt = |i: usize| {
        let u = i as f64 / k as f64;
        let q = 1.0 - u;
        thr * (q * q * q) + b * (3.0 * u * q * q) + (ear + Z * (mouth * 0.5)) * (3.0 * u * u * q) + ear * (u * u * u)
    };
    for i in 0..k {
        m.cone(pt(i), pt(i + 1), w, w, 14, false, s.main)
    }
    m.cone(ear + Z * (w * 1.5), ear - Z * (w * 1.0), w * 1.05, w * 3.2, 20, false, s.trim);
    for i in 0..3 {
        let a = TAU * i as f64 / 3.0 + 0.4;
        let f = c0 + polar(r.body.height * 1.35, a, 0.);
        m.cone(f - Z * 0.2, pt(k * 5 / 8), w * 1.5, w * 0.7, 14, false, s.main)
    }
}
pub fn rosette(m: &mut Mesh, g: &G, r: &Rec, p: &Plan) {
    let s = stuff(r);
    let big = p.d.max(9.0);
    let pr = r.body.height * 0.09;
    m.turned(
        &T::ONE,
        &[
            (r.body.height * 1.3, -0.2),
            (r.body.height * 1.3, 0.5),
            (r.body.height * 0.7, r.body.height * 1.1),
            (0.0, r.body.height * 1.3),
        ],
        36,
        0.0,
        TAU,
        0.7,
        s.main,
    );
    for i in 0..6 {
        let a = TAU * i as f64 / 6.0;
        let c = polar(big * 0.52, a, 0.);
        m.rod(Z * (pr * 1.6), c + Z * (pr * 1.6), pr * 1.4, 14, s.line);
        m.turned(&T::at(c), &[(pr * 6.0, 0.0), (pr * 5.0, pr * 4.0), (0.0, pr * 6.0)], 24, 0.0, TAU, 0.6, s.main);
        for j in 0..16 {
            let b = TAU * j as f64 / 16.0;
            let e = c + polar(big * 0.235, b, 0.);
            m.rod(c + Z * pr, e + Z * pr, pr * 0.62, 8, s.line);
            m.cone(e + Z * pr, e + Z * (pr * 4.5), pr * 0.7, pr * 2.6, 14, false, s.trim)
        }
    }
    let _ = g;
}
/// source: cantilever beam f = 0.1615 (h/L^2) sqrt(E/rho)
pub fn reeds(m: &mut Mesh, g: &G, r: &Rec, p: &Plan) {
    let s = stuff(r);
    let mut q = R::new(r.seed, 1);
    let n = p.n;
    let rings = 3;
    for k in 0..rings {
        let rr = p.span * (0.30 + 0.32 * k as f64) * 0.5;
        let cnt = n * (k + 1) / 2;
        for i in 0..cnt {
            let u = i as f64 / cnt as f64;
            if (u - 0.02).abs() < 0.035 {
                continue;
            }
            let a = TAU * u;
            let l = p.f * (0.30 + 1.0 * u) * (0.72 + 0.16 * k as f64) * (1.0 + 0.03 * q.n());
            let w = 0.035 + 0.045 * l;
            let th = 0.012 * l + 0.01;
            let c = polar(rr, a, 0.);
            let d = polar(1.0, a, 0.);
            let sd = v(-d.1, d.0, 0.);
            let nn = 14;
            let bend = 0.07 * l * (1.0 + 0.4 * q.n());
            let e = |j: usize, y: f64, x: f64| {
                let t = j as f64 / nn as f64;
                let ww = w * (1.0 - 0.45 * t) * (1.0 + 0.35 * step(0.86, 1.0, t));
                c + sd * (y * ww * 0.5) + d * (x * th * (1.0 - 0.6 * t) * 0.5 + bend * t * t) + Z * (l * t - 0.1)
            };
            for j in 0..nn {
                for (y0, x0, y1, x1) in [(-1., -1., 1., -1.), (1., -1., 1., 1.), (1., 1., -1., 1.), (-1., 1., -1., -1.)] {
                    m.quad(e(j, y0, x0), e(j, y1, x1), e(j + 1, y1, x1), e(j + 1, y0, x0), if k == 1 { s.shine } else { s.main })
                }
            }
            m.ball(&T::at(e(nn, 0., 0.)), w * 0.42, 12, s.shine);
            m.block(&T::new(M(d, sd, Z), c), v(th * 6.0, w * 1.9, 0.4), 0.03, s.main)
        }
        let b = TAU * 0.02;
        let _ = b;
    }
    for k in 0..rings {
        let rr = p.span * (0.30 + 0.32 * k as f64) * 0.5 - r.body.reach * 0.35;
        m.turned(
            &T::ONE,
            &[
                (rr + 0.12, -0.1),
                (rr + 0.12, r.body.height * 0.30),
                (rr, r.body.height * 0.36),
                (rr - 0.12, r.body.height * 0.30),
                (rr - 0.12, -0.1),
            ],
            90,
            0.15,
            TAU - 0.05,
            0.6,
            s.main,
        )
    }
    rest(m, g, r, V::default(), &s);
    let _ = g;
}
pub fn drums(m: &mut Mesh, g: &G, r: &Rec, p: &Plan) {
    let s = stuff(r);
    let mut q = R::new(r.seed, 1);
    let n = p.n;
    let big = p.f;
    let mut at = vec![];
    for i in 0..n {
        let u = i as f64 / n as f64;
        let rr = big * mix(0.5, 0.16, u);
        let mut a = i as f64 * 2.39996;
        let mut d = 0.0;
        let mut c;
        let mut k = 0;
        loop {
            c = polar(d, a, 0.);
            if at.iter().all(|(o, w): &(V, f64)| (*o - c).len() > w + rr + 0.35 * r.body.reach) || k > 4000 {
                break;
            }
            d += 0.08;
            a += 0.11;
            k += 1
        }
        at.push((c, rr))
    }
    for (i, (c, rr)) in at.iter().enumerate() {
        let h = r.body.height * (0.35 + 0.5 * q.u());
        let sg = g.seg(*rr).max(28);
        m.turned(
            &T::at(*c),
            &[(rr * 1.16, -0.2), (rr * 1.10, h * 0.6), (rr * 1.14, h * 0.86), (rr * 1.05, h), (rr * 0.97, h * 0.97)],
            sg,
            0.0,
            TAU,
            0.8,
            s.main,
        );
        m.turned(
            &T::at(*c + Z * (h * 0.97)),
            &[(rr * 1.0, 0.0), (rr * 0.7, -0.012 * rr), (rr * 0.4, -0.025 * rr), (0.0, -0.03 * rr)],
            sg,
            0.0,
            TAU,
            1.0,
            s.trim,
        );
        let np = 14 + (rr * 10.0) as usize;
        for j in 0..np {
            let a = TAU * j as f64 / np as f64;
            let e = *c + polar(rr * 1.10, a, h * 0.93);
            m.rod(e, *c + polar(rr * 1.12, a, h * 0.28), 0.012, 5, s.line);
            if g.sees(0.03) {
                m.rod(*c + polar(rr * 1.04, a, h * 0.99), *c + polar(rr * 1.17, a, h * 0.80), 0.02, 7, s.shine)
            }
        }
        let _ = i;
    }
}
