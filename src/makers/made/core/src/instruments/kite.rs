pub fn kite(m: &mut Mesh, g: &G, r: &Rec, p: &Plan, sun: V) {
    let s = stuff(r);
    let d = p.d;
    let mut w = R::new(r.seed, 21);
    let tall = w.r(0.95, 1.5);
    let load = 220.0 * d * d;
    let lift = 0.35;
    let bag = (3.0 * (load * 2.2 / lift) / (4.0 * PI)).cbrt();
    let hang = bag * 0.58 + bag * 1.12 * tall;
    let c = Z * hang;
    let n = 10 + 2 * w.i(12);
    let sg = n * 8;
    let pr = |u: f64| {
        let a = PI * u;
        (
            bag * a.sin().powf(0.85) * (1.0 + 0.10 * (1.0 - u)),
            -bag * tall.powf(if u < 0.5 { 1.0 } else { 0.4 }) * a.cos() * if u < 0.5 { 1.12 } else { 0.94 },
        )
    };
    let nn = 40;
    for j in 0..sg {
        for i in 0..nn {
            let e = |j: usize, i: usize| {
                let (rr, z) = pr(i as f64 / nn as f64);
                let a = TAU * j as f64 / sg as f64;
                let lobe = 1.0
                    + 0.085 * ((a * n as f64 * 0.5).sin().abs().sqrt() - 0.8)
                    + 0.004 * noise(v(a * n as f64 * 1.2, z / bag * 9.0, 1.0), 5);
                c + polar(rr * lobe, a, z)
            };
            let q = [e(j, i), e(j + 1, i), e(j + 1, i + 1), e(j, i + 1)];
            m.quad(q[0], q[1], q[2], q[3], K::HIDE)
        }
        if j % 8 == 0 {
            for i in 0..nn {
                let e = |i: usize| {
                    let (rr, z) = pr(i as f64 / nn as f64);
                    c + polar(rr * 0.935, TAU * j as f64 / sg as f64, z)
                };
                m.tube(e(i), e(i + 1), 0.0016 * bag, 5, s.line)
            }
        }
    }
    let ring = Z * (hang - bag * (0.30 + 1.12 * tall));
    for j in 0..12 {
        let a = TAU * j as f64 / 12.0;
        m.tube(c + polar(bag * 0.62, a, -bag * 0.88 * tall), ring + polar(d * 1.1, a, 0.), 0.0012 * bag + 0.004, 5, s.line)
    }
    m.torus(&T::at(ring), d * 1.1, d * 0.05, 48, 10, s.trim);
    let look = v(-0.62, 0.50, 0.34).norm();
    let _ = sun;
    let tc = ring - Z * (d * 1.3);
    let t = turn(look, Z, tc);
    m.turned(
        &t,
        &[
            (0.0, -d * 0.35),
            (d * 0.40, -d * 0.35),
            (d * 0.58, -d * 0.1),
            (d * 0.58, d * 1.9),
            (d * 0.53, d * 1.9),
            (d * 0.53, 0.05 * d),
        ],
        g.seg(d).max(40),
        0.0,
        TAU,
        0.3,
        s.trim,
    );
    m.turned(
        &t,
        &(0..=10)
            .map(|i| {
                let x = d * 0.5 * (1.0 - i as f64 / 10.0);
                (x, x * x / (6.0 * d) + 0.02 * d)
            })
            .collect::<Vec<_>>(),
        48,
        0.0,
        TAU,
        1.0,
        s.shine,
    );
    for e in [-1.0, 1.0] {
        let sd = look.cross(Z).norm();
        let hub = tc + sd * (e * d * 0.62);
        m.rod(tc + sd * (e * d * 0.50), tc + sd * (e * d * 0.76), d * 0.07, 20, s.shine);
        m.turned(
            &turn(sd * e, Z, tc + sd * (e * d * 0.66)),
            &[(0.0, d * 0.03), (d * 0.15, d * 0.02), (d * 0.16, 0.0), (d * 0.15, -d * 0.02), (0.0, -d * 0.03)],
            28,
            0.0,
            TAU,
            0.6,
            s.trim,
        );
        for f in [-0.45, 0.45] {
            m.rod(
                hub + sd * (e * d * 0.05),
                ring + sd * (e * d * 1.02) + look.cross(sd).cross(sd).norm() * (d * f) * 0.0 + (Z.cross(sd)).norm() * (d * f),
                d * 0.028,
                12,
                s.trim,
            )
        }
    }
    for z in [-0.06, 0.42, 1.80] {
        m.turned(
            &T::new(t.m, t.ap(Z * (d * z))),
            &[(d * 0.575, -d * 0.045), (d * 0.605, -d * 0.035), (d * 0.605, d * 0.035), (d * 0.575, d * 0.045)],
            56,
            0.0,
            TAU,
            0.4,
            s.shine,
        )
    }
    let end = ring - Z * (d * 3.2);
    m.turned(
        &T::at(end),
        &[(0.0, -d * 0.4), (d * 0.35, -d * 0.3), (d * 0.42, 0.0), (d * 0.3, d * 0.35), (0.0, d * 0.45)],
        28,
        0.0,
        TAU,
        0.9,
        s.trim,
    );
    for j in 0..4 {
        let a = TAU * j as f64 / 4.0 + 0.4;
        m.tube(ring + polar(d * 1.05, a, 0.), end + polar(d * 0.3, a, d * 0.2), d * 0.012, 5, s.line)
    }
    let np = 40;
    let rope = |i: usize| {
        let u = i as f64 / np as f64;
        end - Z * (d * 0.4 + u * if p.span < 0.0 { -p.span } else { p.span.max(900.0) }) + v(60.0 * u * u, 20.0 * u * u, 0.)
    };
    for i in 0..np {
        m.tube(rope(i), rope(i + 1), 0.03, 6, s.line)
    }
}
