pub fn swarm(o: &O) -> (Scene, Cam) {
    let mut s = Scene::new();
    let mut q = R::new(61, 1);
    let f = g(o, "fill", 0.02);
    let star = v(AU, 0., 0.);
    let wide = g(o, "wide", 9.0e6);
    let own = 0.90;
    let mut n = (4.0 * PI * AU * AU * f / (TAU * AU * wide * own)).round().max(1.0) as usize;
    while n % 3 == 0 || n % 43 == 0 {
        n += 1
    }
    let thin = plate(LSUN, AU, 2.0, 0.0);
    for k in [K::SAILCELL, K::SAILBACK] {
        s.mats[k as usize].temp = thin
    }
    s.suns.push(Sun { share: 1.0, ..sun(v(1., 0., 0.), 1.0) });
    let mut all: Vec<Orbit> = (0..n)
        .map(|i| {
            let z = 1.0 - 2.0 * (i as f64 + 0.5) / n as f64;
            let a = i as f64 * 2.399963;
            let rr = (1.0 - z * z).max(0.0).sqrt();
            let ax = (v(rr * a.cos(), rr * a.sin(), z) + q.ball() * 0.05).norm();
            let k = ((i * 387) % n) as f64 / n as f64;
            Orbit {
                axis: ax,
                r: AU * (1.0 + 0.03 * (k - 0.5)),
                wide: wide * q.r(0.6, 1.4),
                fill: own * q.r(0.93, 1.07),
                long: wide * q.r(1.5, 6.0),
                phase: q.u(),
            }
        })
        .collect();
    all.sort_by(|a, b| a.r.total_cmp(&b.r));
    eprintln!("swarm: {n} orbits, each {:.0} km wide, take {:.3} of the light; plates at {:.0} K", wide / 1e3, f, thin);
    let ax = v(0.0, 0.25, 1.0).norm();
    let (lw, lh) = (g(o, "own", 42.0) * 1e3, g(o, "own", 42.0) * 0.62e3);
    let mut m = Mesh::new();
    let mut sg = R::new(5, 5);
    let (nu, nv) = (14, 9);
    for i in 0..nu {
        for j in 0..nv {
            if sg.u() < 0.035 {
                continue;
            }
            let (w, h) = (lw / nu as f64, lh / nv as f64);
            let t = T::at(v((i as f64 + 0.5) * w - lw * 0.5, (j as f64 + 0.5) * h - lh * 0.5, sg.r(-6.0, 6.0)));
            m.slab(&t, v(w - 90.0, h - 90.0, 4.0), K::SAILCELL);
            m.slab(&T::at(t.p - v(0., 0., 9.0)), v(w - 90.0, h - 90.0, 3.0), K::SAILBACK)
        }
    }
    for i in 0..=nu {
        let x = lw * (i as f64 / nu as f64 - 0.5);
        m.truss(v(x, -lh * 0.5, -60.0), v(x, lh * 0.5, -60.0), 70.0, 60, 4.0, v(0., 0., 1.), K::ALU)
    }
    for j in 0..=nv {
        let y = lh * (j as f64 / nv as f64 - 0.5);
        m.truss(v(-lw * 0.5, y, -60.0), v(lw * 0.5, y, -60.0), 70.0, 96, 4.0, v(0., 0., 1.), K::ALU)
    }
    m.rod(v(0., 0., -100.0), v(0., 0., -2600.0), 160.0, 24, K::HULL);
    m.turned(
        &T::at(v(0., 0., -2600.0)),
        &[(0.0, -900.0), (520.0, -800.0), (640.0, -300.0), (640.0, 300.0), (400.0, 500.0), (160.0, 520.0)],
        60,
        0.0,
        TAU,
        0.6,
        K::CITY,
    );
    for k in 0..4 {
        let a = TAU * k as f64 / 4.0;
        let d = v(a.cos(), a.sin(), 0.);
        m.block(
            &T::new(M(d, v(-d.1, d.0, 0.), v(0., 0., 1.)), d * 3300.0 + v(0., 0., -2700.0)),
            v(5000.0, 30.0, 1900.0),
            5.0,
            K::HOTRAD,
        );
        m.tube(d * 400.0 + v(0., 0., -2400.0), d * 6500.0 + v(0., 0., -100.0), 22.0, 8, K::STEEL)
    }
    let id = s.mesh(m);
    let mut m2 = Mesh::new();
    for i in 0..nu {
        for j in 0..nv {
            let (w, h) = (lw / nu as f64, lh / nv as f64);
            let done = (i as f64) < 6.0 + 3.0 * (j as f64 * 1.3).sin();
            if done {
                m2.slab(
                    &T::at(v((i as f64 + 0.5) * w - lw * 0.5, (j as f64 + 0.5) * h - lh * 0.5, 0.0)),
                    v(w - 90.0, h - 90.0, 4.0),
                    K::SAILCELL,
                )
            }
        }
    }
    for i in 0..=nu * 2 {
        let x = lw * (i as f64 / (nu * 2) as f64 - 0.5);
        m2.beam(v(x, -lh * 0.5, -60.0), v(x, lh * 0.5, -60.0), 110.0, 110.0, v(0., 0., 1.), K::HULL)
    }
    for j in 0..=nv * 2 {
        let y = lh * (j as f64 / (nv * 2) as f64 - 0.5);
        m2.beam(v(-lw * 0.5, y, -60.0), v(lw * 0.5, y, -60.0), 110.0, 110.0, v(0., 0., 1.), K::HULL)
    }
    let id2 = s.mesh(m2);
    let mut sp = Mesh::new();
    for y in [-0.3, 0.3] {
        sp.truss(v(-lw * 0.5, y * lh, -160.0), v(lw * 0.79, y * lh, -160.0), 420.0, 60, 40.0, v(0., 0., 1.), K::HULL)
    }
    let spar = s.mesh(sp);
    let nr = v(1., 0., 0.);
    let al = ax.cross(nr).norm();
    let up = nr.cross(al);
    let gap = lw * 1.28;
    for i in -9..60i64 {
        let row = 5;
        for k in 0..row {
            let mut e = R::new(i as u64, k as u64 + 70);
            if e.u() > g(o, "near", 0.97) {
                continue;
            }
            let p = al * (i as f64 * gap + 0.0)
                + up * ((k as f64 - 1.6) * lh * 1.4)
                + nr * ((k as f64) * 30e3 + 40e3 * noise(v(0.37, k as f64 * 1.3, 0.), 4));
            let a = (e.n() * 0.045, e.n() * 0.045);
            s.put(spar, T::new(M(al, up * -1.0, nr), p), 0);
            s.put(
                if e.u() < 0.28 { id2 } else { id },
                T::new(M(al, up * -1.0, nr).mul(&M::rot(v(1., 0., 0.), a.0)).mul(&M::rot(v(0., 1., 0.), a.1)), p),
                (i * 10 + k as i64) as u64,
            )
        }
    }
    for _ in 0..900 {
        let p = al * q.r(-2.0 * gap, 40.0 * gap) + up * (q.n() * 1.5 * lh) + nr * (q.n() * 6e4);
        s.points.push((p, V::all(133.0 * 3e4 * 0.3 / PI * 1e-3) * (-(q.u().max(1e-6)).ln())))
    }
    let e0 = al * (g(o, "ex", -1.1) * gap) + up * (g(o, "ey", 0.9) * lh) + nr * (g(o, "ez", -46.0) * 1e3);
    let f = (al * g(o, "la", 1.0) + nr * g(o, "ln", 0.75) + up * g(o, "lu", 0.05)).norm();
    if g(o, "walk", 1.0) > 0.0 {
        let h = Hand::of(&Rec::load("drum-city"));
        let x = f.cross(up).norm();
        let y = x.cross(f);
        let mut m = Mesh::new();
        let a = v(2.6, -2.1, -6.0);
        m.truss(a, a + v(-8.5, -0.3, 150.0), 1.5, 90, 0.045, v(0., 1., 0.), K::ALU);
        for sg in [-0.75, 0.75] {
            let (p, q2) = (a + v(sg, 1.85, 0.0), a + v(-8.5 + sg, 1.55, 150.0));
            m.tube(p, q2, 0.022, 7, h.rail);
            for i in 0..100 {
                let c = p.mix(q2, i as f64 / 100.0);
                m.rod(c - v(0., 1.1, 0.), c, 0.018, 6, K::HULL)
            }
        }
        for i in 0..170 {
            let c = a.mix(a + v(-8.5, -0.3, 150.0), i as f64 / 170.0) + v(0., 0.79, 0.);
            m.slab(&T::at(c), v(1.3, 0.03, 0.78), K::STEEL)
        }
        for i in 0..9 {
            let c = a.mix(a + v(-8.5, -0.3, 150.0), 0.08 + i as f64 * 0.1);
            let sz = v(0.7, 0.8, 0.6);
            bx(&mut m, &T::new(M::look(v(0., -1., 0.), v(0., 0., 1.)), c + v(0., -1.2, 0.)), sz, &mut sg2(i), &h)
        }
        let fr = T::new(M(x, y, f), e0);
        s.place(m, fr);
        for (i, (z, tn)) in [(13.0, 2.6), (21.0, 0.4)].into_iter().enumerate() {
            let mut m = Mesh::new();
            suited(&mut m, &T::ONE, i as u64 + 3);
            let c = a.mix(a + v(-8.5, -0.3, 150.0), (z + 6.0) / 150.0) + v(0.1, 0.80, 0.);
            s.place(m, fr.then(&T::new(M(v(1., 0., 0.), v(0., 0., -1.), v(0., 1., 0.)).mul(&M::rot(v(0., 0., 1.), tn)), c)))
        }
        ferry(&mut s, &fr.then(&T::new(M::look(v(-0.75, 0.05, 0.65), v(0., 1., 0.)), v(-7.5, 3.4, 34.0))), &h)
    }
    s.far.push(Box::new(Swarm::new(star, all, 6e8, thin, e0)));
    let e = al * (g(o, "ex", -1.1) * gap) + up * (g(o, "ey", 0.9) * lh) + nr * (g(o, "ez", -46.0) * 1e3);
    (s, cam(e, e + al * g(o, "la", 1.0) + nr * g(o, "ln", 0.75) + up * g(o, "lu", 0.05), up, 24.0))
}
pub fn worlds() -> Span {
    Span { m1: 9.0e21, r1: 1.05e6, m2: 3.5e21, r2: 7.8e5, a: 1.5e7 }
}
