pub fn arms(m: &mut Mesh, g: &G, p: &Plan, q: &Pose, ground: &dyn Fn(f64, f64) -> f64) {
    let l = p.span;
    let bore = p.d;
    let hall = |m: &mut Mesh, c: V, s: V, yaw: M| {
        m.block(&T::new(yaw, c + Z * (s.2 * 0.5 - 0.5)), v(s.0, s.1, s.2 + 1.0), 0.1, K::WHITE);
        m.block(&T::new(yaw, c + Z * (s.2 + 0.2)), v(s.0 * 1.02, s.1 * 1.02, 0.5), 0.05, K::HULL);
        for i in 0..3 {
            m.slab(
                &T::new(yaw, c + yaw.ap(v(s.0 * (0.3 * i as f64 - 0.3), -s.1 * 0.5 - 0.02, g.tall * 0.65))),
                v(1.1, 0.06, g.tall * 1.3),
                K::DARK,
            )
        }
        m.block(&T::new(yaw, c + yaw.ap(v(s.0 * 0.2, 0., s.2 + 1.2))), v(2.6, 2.0, 1.6), 0.1, K::ALU)
    };
    let y0 = spin(q.az);
    hall(m, v(0., 0., ground(0., 0.)), v(46.0, 38.0, 10.0), y0);
    for a in [q.az, q.az + PI * 0.5] {
        let d = aim(a, 0.0);
        let s = v(-d.1, d.0, 0.);
        let n = (l / 40.0) as usize;
        let w = bore * 1.5 + 0.9;
        let prof: Vec<(f64, f64)> = (0..=10)
            .map(|i| {
                let e = PI * i as f64 / 10.0;
                (w * e.cos(), (w * 1.1) * e.sin())
            })
            .collect();
        for i in 0..n {
            let (x0, x1) = (22.0 + (l - 22.0) * i as f64 / n as f64, 22.0 + (l - 22.0) * (i + 1) as f64 / n as f64 - 0.12);
            let z = |x: f64| ground(d.0 * x, d.1 * x);
            for j in 0..10 {
                let e = |x: f64, k: usize| d * x + s * prof[k].0 + Z * (prof[k].1 + 0.4 * z(x));
                m.quad(e(x0, j), e(x1, j), e(x1, j + 1), e(x0, j + 1), K::CONC);
            }
        }
        let e = d * l;
        hall(m, v(e.0, e.1, ground(e.0, e.1)), v(22.0, 18.0, 8.0), spin(a));
        let h = d * (l * 0.5) + s * 12.0;
        hall(m, v(h.0, h.1, ground(h.0, h.1)), v(16.0, 10.0, 6.0), spin(a))
    }
}
pub fn tank(m: &mut Mesh, g: &G, p: &Plan) {
    let (r, h) = (p.d * 0.5, p.f);
    let cut = 1.62 * PI;
    let s = g.seg(r).max(48);
    m.turned(
        &T::ONE,
        &[(r + 1.8, -1.2), (r + 1.8, h + 2.0), (r + 0.1, h + 2.0), (r + 0.1, -0.1), (0.0, -0.1)],
        s,
        0.0,
        cut,
        0.2,
        K::ROCK,
    );
    m.turned(&T::ONE, &[(0.0, 0.0), (r, 0.0), (r, h), (0.0, h)], s, 0.0, cut, 0.2, K::VELVET);
    let gap = (PI * r * (2.0 * h + r) / p.n as f64).sqrt();
    let eye = |m: &mut Mesh, c: V, n: V| {
        let t = turn(n, frame(n).0, c);
        let e = 0.25;
        if g.see > 0.35 {
            m.turned(&t, &[(e * 1.1, 0.0), (0.0, 0.25)], 4, 0.0, TAU, 1.2, K::KAPTON);
            return;
        }
        let sg = if g.see < 0.1 { 16 } else { 6 };
        m.turned(
            &t,
            &[(e * 1.1, 0.0), (e * 1.1, 0.05), (e, 0.06), (e * 0.8, 0.17), (e * 0.4, 0.23), (0.0, 0.25)],
            sg,
            0.0,
            TAU,
            1.2,
            K::KAPTON,
        )
    };
    let nz = (h / gap) as usize;
    let na = (cut * r / gap) as usize;
    for i in 0..nz {
        for j in 0..na {
            let a = cut * (j as f64 + 0.5) / na as f64;
            eye(m, polar(r - 0.02, a, (i as f64 + 0.5) * h / nz as f64), -polar(1.0, a, 0.))
        }
    }
    let n = (r / gap) as i64;
    for i in -n..=n {
        for j in -n..=n {
            let (x, y) = (i as f64 * gap, j as f64 * gap);
            let a = y.atan2(x).rem_euclid(TAU);
            if x * x + y * y < (r - gap * 0.6).powi(2) && a < cut - 0.02 {
                eye(m, v(x, y, 0.02), Z);
                eye(m, v(x, y, h - 0.02), -Z)
            }
        }
    }
    m.turned(&T::at(Z * (h * 0.86)), &[(0.0, 0.0), (r * 0.995, 0.0)], s, 0.0, cut, 1.0, K::GLASS)
}
pub fn strings(m: &mut Mesh, _g: &G, p: &Plan) {
    let l = p.span;
    let n = ((p.n as f64).sqrt()).ceil() as i64 / 2 + 1;
    let mut c = 0;
    for j in -n..=n {
        for i in -n..=n {
            let (x, y) = ((i as f64 + 0.5 * (j.rem_euclid(2)) as f64) * p.d, j as f64 * p.d * 0.866);
            if (x * x + y * y).sqrt() > l * 0.56 || c >= p.n.min(400) {
                continue;
            }
            c += 1;
            m.tube(v(x, y, 0.), v(x, y, -1450.0 - l), 1.2, 5, K::DARK);
            m.rod(v(x, y, 0.), v(x, y, 2.5), 0.1, 6, K::RED);
            let k = ((l / p.f) as usize).min(80);
            for e in 0..k {
                m.ball(&T::at(v(x, y, -1450.0 - e as f64 * l / k as f64)), 4.5, 8, K::GOLD)
            }
        }
    }
    m.block(&T::at(v(0., 0., 7.0)), v(34., 14., 8.), 0.2, K::WHITE);
    for e in [-1.0, 1.0] {
        m.rod(v(24. * e, 0., 0.), v(24. * e, 0., 15.), 4.0, 24, K::WHITE)
    }
}
pub fn liquid(m: &mut Mesh, g: &G, p: &Plan) -> f64 {
    let r = p.d * 0.5;
    let s = g.seg(r).max(64);
    let rise = r * r / (4.0 * p.f);
    m.turned(
        &T::at(Z * 2.0),
        &(0..=16)
            .map(|i| {
                let x = r * (1.0 - i as f64 / 16.0);
                (x, x * x / (4.0 * p.f))
            })
            .collect::<Vec<_>>(),
        s,
        0.0,
        TAU,
        1.0,
        K::SILVERED,
    );
    m.turned(
        &T::at(Z * 2.0),
        &[
            (r * 0.1, -1.2),
            (r * 0.6, -0.9 + rise * 0.3),
            (r * 1.01, rise - 0.5),
            (r * 1.01, rise + 0.25),
            (r, rise + 0.25),
            (r, rise),
        ],
        s,
        0.0,
        TAU,
        0.6,
        K::HULL,
    );
    m.turned(&T::ONE, &[(r * 0.14, 0.0), (r * 0.14, 0.6), (r * 0.09, 0.9)], 40, 0.0, TAU, 0.3, K::STEEL);
    let n = 24;
    for i in 0..n {
        let a = TAU * i as f64 / n as f64;
        m.rod(polar(r * 0.1, a, 0.9), polar(r * 0.97, a, 1.4 + rise * 0.9), 0.06 + r * 0.002, 8, K::STEEL)
    }
    for i in 0..3 {
        let a = TAU * i as f64 / 3.0;
        let top = v(0., 0., p.f + 2.0);
        let e = polar(r * 1.15, a, 0.);
        lattice(
            m,
            g,
            e,
            top + polar(r * 0.09, a, 0.),
            r * 0.07,
            r * 0.03,
            r * 0.09,
            0.03 + r * 0.0012,
            polar(1.0, a, 0.),
            K::WHITE,
        );
        m.turned(&T::at(e), &[(r * 0.08, -0.4), (r * 0.08, 0.2), (0.0, 0.2)], 20, 0.0, TAU, 0.3, K::CONC)
    }
    m.turned(
        &T::at(Z * (p.f + 0.6)),
        &[(0.0, 0.0), (r * 0.05, 0.0), (r * 0.06, 0.6), (r * 0.06, r * 0.10 + 2.0), (0.0, r * 0.10 + 2.3)],
        30,
        0.0,
        TAU,
        0.3,
        K::FOIL,
    );
    let _ = rise;
    (9.81f64 / (2.0 * p.f)).sqrt()
}
/// source: VLA 3-arm power-law layout (9/arm, 21 km)
pub fn three_arms(n: usize, span: f64, turn0: f64) -> Vec<V> {
    let k = n.div_ceil(3);
    (0..n)
        .map(|i| {
            let (a, j) = (i % 3, i / 3);
            let r = span * 0.577 * ((j + 1) as f64 / k as f64).powf(1.716);
            polar(r, turn0 + TAU * a as f64 / 3.0, 0.)
        })
        .collect()
}
