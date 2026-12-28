pub fn span(o: &O) -> (Scene, Cam) {
    let sp = worlds();
    let mut s = Scene::new();
    let mut q = R::new(71, 1);
    let h = Hand::of(&Rec::load("station-cold"));
    let bal = sp.balance();
    let at = if o.contains_key("alt") { sp.r1 + g(o, "alt", 6e5) } else { bal + g(o, "past", 160e3) };
    let e = g(o, "sunup", -87.0).to_radians();
    let a = g(o, "sunaz", 70.0).to_radians();
    let sd = v(a.cos() * e.cos(), a.sin() * e.cos(), e.sin());
    s.suns.push(sun(sd, 1.6));
    let mut w1 = Globe::new(v(0., 0., -at), sp.r1, Kind::Ice, 3);
    w1.turn = M::rot(v(1., 0.4, 0.), 0.9);
    let mut w2 = Globe::new(v(0., 0., sp.a - at), sp.r2, Kind::Bare, 9);
    w2.turn = M::rot(v(0.3, 1., 0.), 2.0);
    w2.tint = [0.04, 0.07, 0.10, 0.15, 0.2, 0.25, 0.25, 0.08];
    s.far.push(Box::new(w1));
    s.far.push(Box::new(w2));
    let seg = 240.0;
    let mut m = Mesh::new();
    for k in 0..7 {
        let ph = TAU * k as f64 / 6.0;
        let p: Vec<V> = (0..=48)
            .map(|i| {
                let z = seg * i as f64 / 48.0;
                let rad = if k == 6 { 0.0 } else { 7.0 - 3.5 * (TAU * z / seg).cos() };
                let an = ph + TAU / 6.0 * z / seg;
                v(rad * an.cos(), rad * an.sin(), z)
            })
            .collect();
        m.sweep(&p, if k == 6 { 0.9 } else { 0.55 }, 12, K::SILK)
    }
    for i in 0..12 {
        let z = seg * i as f64 / 12.0;
        let rad = 7.0 - 3.5 * (TAU * z / seg).cos();
        for k in 0..6 {
            let an = TAU / 6.0 * (k as f64 + z / seg);
            let p = v(rad * an.cos(), rad * an.sin(), z);
            let an2 = TAU / 6.0 * (k as f64 + 1.0 + z / seg);
            m.rod(p, v(rad * an2.cos(), rad * an2.sin(), z), 0.16, 6, K::SILK);
            m.rod(p, v(0., 0., z + 6.0), 0.12, 6, K::SILK);
            m.ball(&T::at(p), 0.75, 12, K::SHELL)
        }
    }
    let id = s.mesh(m);
    for i in -160..160i64 {
        s.put(id, T::new(M::ONE, v(0., 0., i as f64 * seg)), i as u64)
    }
    let mut m = Mesh::new();
    m.rod(v(0., 0., 160.0 * seg), v(0., 0., 2.4e6), 7.0, 10, K::SILK);
    m.rod(v(0., 0., -160.0 * seg), v(0., 0., -1.6e6), 7.0, 10, K::SILK);
    s.place(m, T::ONE);
    let bell = |n: u64| -> (Mesh, f64) {
        let mut q = R::new(n, 5);
        let mut m = Mesh::new();
        let r = q.r(7.0, 17.0);
        let hh = r * q.r(1.3, 2.3);
        let fl = q.r(0.1, 0.4);
        let nr = 26;
        let prof = |x: f64| r * ((x * PI * 0.5).sin().powf(0.75) * (1.0 - 0.18 * (x * PI).sin()) + fl * x.powi(5));
        let ribs = 9 + 2 * q.i(5);
        let sg = 108;
        let f = |i: usize, j: usize, k: f64| {
            let x = i as f64 / nr as f64;
            let a = TAU * j as f64 / sg as f64;
            let w = 1.0 + 0.05 * (a * ribs as f64).cos().abs() * x;
            v(prof(x) * w * k * a.cos(), prof(x) * w * k * a.sin(), -hh * x)
        };
        let lit: Vec<u64> = (0..ribs as u64 * 8).map(|i| hash2(n, i)).collect();
        for i in 0..nr {
            for j in 0..sg {
                let cell = j * ribs * 2 / sg + (i / 4) * ribs * 2;
                let win = i > 6 && i < 23 && i % 4 != 0 && unit(lit[cell % lit.len()]) < 0.30;
                m.quad(
                    f(i, j, 1.0),
                    f(i + 1, j, 1.0),
                    f(i + 1, j + 1, 1.0),
                    f(i, j + 1, 1.0),
                    if win { K::AMBER } else { K::SHELL },
                );
                if i > nr - 5 {
                    m.quad(f(i, j, 0.93), f(i + 1, j, 0.93), f(i + 1, j + 1, 0.93), f(i, j + 1, 0.93), K::AMBER)
                }
            }
        }
        m.torus(&T::at(v(0., 0., -hh)), prof(1.0) * 0.99, 0.35, 90, 10, K::SHELL);
        for k in 0..5 {
            let x = 0.90 - 0.15 * k as f64;
            let (a, b) = (prof(x) * 0.97, prof(x) * (0.72 - 0.05 * k as f64));
            m.turned(
                &T::at(v(0., 0., -hh * x)),
                &[(a, 0.0), (b, 0.0), (b, -0.5), (b + 0.2, -0.5)],
                60,
                0.0,
                TAU,
                0.3,
                if k % 2 == 0 { K::SHELL } else { K::SILK },
            );
            m.turned(&T::at(v(0., 0., -hh * x)), &[(a * 0.99, 0.2), (a * 0.985, 2.4)], 60, 0.0, TAU, 0.3, K::AMBER);
            for j in 0..12 {
                let an = TAU * (j as f64 + 0.3 * k as f64) / 12.0;
                m.rod(
                    v(b * an.cos(), b * an.sin(), -hh * x),
                    v(b * 0.94 * an.cos(), b * 0.94 * an.sin(), -hh * (x - 0.14)),
                    0.10,
                    5,
                    K::SILK,
                )
            }
        }
        for i in 0..ribs {
            let a = TAU * i as f64 / ribs as f64;
            let p = v(prof(1.0) * a.cos(), prof(1.0) * a.sin(), -hh);
            let l = r * q.r(0.5, 1.8);
            m.cable(p, p + v(q.n(), q.n(), -l), v(0.3, 0., 0.), 0.05, K::SILK);
            if q.u() < 0.6 {
                let b = p + v(0., 0., -l);
                m.ball(&T::at(b), q.r(0.4, 1.0), 14, if q.u() < 0.4 { K::AMBER } else { K::SHELL })
            }
            let x = 0.35;
            m.cable(f((x * nr as f64) as usize, i * sg / ribs, 1.02), v(0., 0., hh * 0.35), V::default(), 0.10, K::SILK)
        }
        {
            let hd = Hand { gap: 0.4, rail: K::SHELL, ..Hand::of(&Rec::load("station-cold")) };
            for lev in 0..4 {
                let x: f64 = 0.36 + 0.155 * lev as f64;
                let cnt = 7 + 3 * lev;
                for i in 0..cnt {
                    let a = TAU * (i as f64 + 0.5 * (lev % 2) as f64 + 0.18 * q.n()) / cnt as f64;
                    if q.u() < 0.25 {
                        continue;
                    }
                    let rr = prof(x) * (1.0 + 0.05 * (a * ribs as f64).cos().abs() * x);
                    let sl = (prof(x + 0.02) - prof(x - 0.02)) / (0.04 * hh);
                    let nn = v(a.cos(), a.sin(), sl).norm();
                    let t = T::new(M::look(nn, v(0., 0., 1.)), v(rr * a.cos(), rr * a.sin(), -hh * x) + nn * 0.06);
                    window(&mut m, &t, q.r(0.28, 0.5), 2.7)
                }
            }
            let (x, a) = (0.62f64, 5.2f64);
            let sl = (prof(x + 0.02) - prof(x - 0.02)) / (0.04 * hh);
            let nn = v(a.cos(), a.sin(), sl).norm();
            let c = v(prof(x) * 1.03 * a.cos(), prof(x) * 1.03 * a.sin(), -hh * x);
            port(&mut m, &T::new(M::look(nn, v(0., 0., 1.)), c + nn * 0.35), 0.8, &hd, false);
            for i in 0..26 {
                let x = 0.22 + 0.028 * i as f64;
                let c = v(prof(x) * 1.055 * a.cos(), prof(x) * 1.055 * a.sin(), -hh * x);
                let e = v(-a.sin(), a.cos(), 0.) * 0.3;
                m.rod(
                    c - e + nn * 0.12 + v(-a.sin(), a.cos(), 0.) * 1.2,
                    c + e + nn * 0.12 + v(-a.sin(), a.cos(), 0.) * 1.2,
                    0.025,
                    6,
                    K::STEEL,
                )
            }
        }
        for i in 0..5 {
            let a = 1.3 * i as f64;
            let x = 0.55 + 0.08 * i as f64;
            let c = v(prof(x) * 1.06 * a.cos(), prof(x) * 1.06 * a.sin(), -hh * x);
            m.torus(&T::new(M::look(v(a.cos(), a.sin(), 0.5), v(0., 0., 1.)), c), 0.55, 0.12, 18, 8, K::STEEL)
        }
        (m, hh)
    };
    let bs: Vec<(usize, f64)> = (0..10)
        .map(|n| {
            let (m, h) = bell(n + 1);
            (s.mesh(m), h)
        })
        .collect();
    let mut arms = Mesh::new();
    let mut z = -34.0 * seg;
    let mut i = 0u64;
    while z < 60.0 * seg {
        let dn = if at + z > bal { 1.0 } else { -1.0 };
        let (bi, hh) = bs[q.i(10)];
        let an = i as f64 * 2.4 + q.r(-0.4, 0.4);
        let out = q.r(26.0, 52.0);
        let d = v(an.cos(), an.sin(), 0.);
        let p = v(0., 0., z) + d * out;
        arms.cone(d * 6.0 + v(0., 0., z), p, 0.9, 0.35, 10, true, K::SHELL);
        arms.cable(v(0., 0., z - dn * 40.0) + d * 6.0, p, V::default(), 0.18, K::SILK);
        arms.cable(d * 6.0 + v(0., 0., z + dn * 8.0), p + v(0., 0., dn * 1.0), v(0., 0., dn * 3.0), 0.12, K::SILK);
        let m = if dn < 0.0 {
            M::rot(v(0., 0., 1.), q.r(0., 6.))
        } else {
            M::rot(v(1., 0., 0.), PI).mul(&M::rot(v(0., 0., 1.), q.r(0., 6.)))
        };
        s.put(bi, T::new(m, p + v(0., 0., dn * hh * 0.42)), i);
        if z.abs() < 2600.0 {
            s.lamp(p + v(0., 0., dn * (hh * 1.25)), 3.0, 260.0, 2300.0)
        }
        z += q.r(18.0, 74.0) * (1.0 + (z.abs() / 3000.0));
        i += 1
    }
    let shade = v(-sd.0, -sd.1, 0.).norm();
    for k in -14..26i64 {
        let z = k as f64 * 310.0 + 90.0;
        let (l, w) = (90.0, 34.0);
        let y = v(0., 0., 1.);
        let x = shade;
        for j in 0..10 {
            let f = |j: usize, t: f64| {
                let u = j as f64 / 10.0;
                x * (8.0 + l * u)
                    + y * (z + (t - 0.5) * w * (0.25 + 0.75 * (u * PI).sin()))
                    + x.cross(y) * (3.0 * (u * 6.0).sin())
            };
            arms.quad(f(j, 0.0), f(j + 1, 0.0), f(j + 1, 1.0), f(j, 1.0), K::RAD)
        }
        arms.cone(v(0., 0., z), x * (l + 8.0) + y * z, 0.7, 0.2, 8, false, K::SHELL);
        let gd = (shade * -1.0 + x.cross(y) * 0.7).norm();
        let c = gd * 20.0 + v(0., 0., z + 60.0);
        arms.turned(
            &T::new(M::ONE, c),
            &[(0.4, 0.0), (4.4, 6.0), (4.6, 40.0), (4.4, 96.0), (0.4, 102.0)],
            24,
            0.0,
            TAU,
            0.8,
            K::GLASS,
        );
        arms.turned(&T::new(M::ONE, c), &[(3.0, 6.0), (3.4, 40.0), (3.0, 96.0)], 40, 0.0, TAU, 0.8, K::LEAF);
        for zz in [0.0, 51.0, 102.0] {
            arms.rod(v(0., 0., z + 60.0 + zz), c + v(0., 0., zz), 0.35, 8, K::SHELL);
            arms.torus(&T::at(c + v(0., 0., zz.clamp(6.0, 96.0))), 4.6, 0.25, 32, 8, K::SHELL)
        }
    }
    let mut cl = Mesh::new();
    cl.turned(&T::ONE, &[(0.0, -0.32), (0.16, -0.25), (0.20, 0.0), (0.12, 0.26), (0.0, 0.33)], 18, 0.0, TAU, 1.0, K::SILK);
    for i in 0..6 {
        let a = TAU * i as f64 / 6.0;
        let d = v(a.cos(), a.sin(), 0.);
        let b = d * 0.45 + v(0., 0., 0.22);
        cl.rod(d * 0.15, b, 0.03, 6, K::SHELL);
        cl.rod(b, d * 0.55 + v(0., 0., -0.25), 0.022, 6, K::SHELL)
    }
    let cl = s.mesh(cl);
    for i in 0..60u64 {
        let z = q.r(-400.0, 400.0);
        let a = q.r(0., TAU);
        s.put(cl, T::new(M::look(v(a.cos(), a.sin(), q.n()), v(0., 0., 1.)), v(9.0 * a.cos(), 9.0 * a.sin(), z)), i)
    }
    {
        let h2 = Hand::of(&Rec::load("drum-city"));
        let p = v(g(o, "vx", 30.0), g(o, "vy", -40.0), g(o, "vz", 58.0));
        ferry(&mut s, &T::new(M::look(v(-0.75, 0.62, 0.12), v(0., 0., 1.)), p), &h2)
    }
    let _ = h;
    s.place(arms, T::ONE);
    let e = v(g(o, "ex", 150.0), g(o, "ey", -120.0), g(o, "ez", 60.0));
    (s, cam(e, v(g(o, "lx", 0.0), g(o, "ly", 0.0), g(o, "lz", -60.0)), v(g(o, "roll", 0.35), 0., 1.), 24.0))
}
