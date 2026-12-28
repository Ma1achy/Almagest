fn site(s: &mut Scene, eye: V, look: V, o: &O) {
    let b = Band::new(BandKind::Visible);
    let _ = b;
    let mut m = rings(&shore, &paint_shore, eye, look, 0.25, 16000.0, 800);
    s.place(std::mem::take(&mut m), T::ONE);
    let mut w = Mesh::new();
    let r = 6.24e6;
    let n = 128;
    let wz = |d: f64| -d * d / (2.0 * r);
    let ringsn = 40;
    for i in 0..ringsn {
        let (a, b) = (if i == 0 { 0.0 } else { 30.0 * (1.24f64).powi(i) }, 30.0 * (1.24f64).powi(i + 1));
        if a > 3.4e4 {
            break;
        }
        for j in 0..n {
            let (p, q) = (TAU * j as f64 / n as f64, TAU * (j + 1) as f64 / n as f64);
            let f = |d: f64, a: f64| v(300.0 + d * a.cos(), d * a.sin(), wz(d));
            if b > 9e4 {
                continue;
            }
            w.quad(f(a, p), f(b, p), f(b, q), f(a, q), K::WATER)
        }
    }
    s.place(w, T::ONE);
    let mut h = Mesh::new();
    let ht = T::new(M::rot(v(0., 0., 1.), 0.35), v(-165.0, 175.0, shore(-165.0, 175.0) - 1.0));
    let (hw, hd, hh) = (74.0, 58.0, 118.0);
    with(&mut h, P::CREAM, |m| m.slab(&ht.then(&T::at(v(0., 0., hh * 0.5))), v(hw, hd, hh), W));
    with(&mut h, P::TIN, |m| {
        let n = 14;
        for i in 0..n {
            let (a, b) = (PI * i as f64 / n as f64, PI * (i + 1) as f64 / n as f64);
            let f = |a: f64, y: f64| ht.ap(v(hw * 0.52 * a.cos(), y * hd * 0.52, hh + 17.0 * a.sin()));
            m.quad(f(a, -1.), f(a, 1.), f(b, 1.), f(b, -1.), W);
            for s in [-1.0, 1.0] {
                m.tri(f(a, s), f(b, s), ht.ap(v(0., s * hd * 0.52, hh)), None, W)
            }
        }
    });
    for (dx, dy, wx, wy) in
        [(0.0, -hd * 0.505, 34.0, 0.4), (0.0, hd * 0.505, 34.0, 0.4), (-hw * 0.505, 0.0, 0.4, 30.0), (hw * 0.505, 0.0, 0.4, 30.0)]
    {
        with(&mut h, P::BRICK, |m| m.slab(&ht.then(&T::at(v(dx, dy, 48.0))), v(wx, wy, 96.0), W));
        with(&mut h, P::WOOD, |m| {
            for k in 0..5 {
                m.slab(&ht.then(&T::at(v(dx * 1.004, dy * 1.004, 9.0 + 19.0 * k as f64))), v(wx * 1.03, wy * 1.03, 1.2), W)
            }
        })
    }
    with(&mut h, P::TIN, |m| {
        let mut q = R::new(9, 9);
        for _ in 0..46 {
            let a = q.r(0.0, 100.0);
            let sx = if q.u() < 0.5 { -1.0 } else { 1.0 };
            let y = q.r(-0.5, 0.5) * hd;
            m.rod(
                ht.ap(v(sx * hw * 0.51, y, a * 0.3)),
                ht.ap(v(sx * hw * 0.51, y + q.r(-14., 14.), a.max(20.0) + 12.0)),
                0.35,
                8,
                W,
            )
        }
    });
    for i in 0..22 {
        let mut q = R::new(31, i);
        let y = q.r(-0.42, 0.42) * hd;
        let z = q.r(10.0, 110.0);
        h.slab(&ht.then(&T::at(v(-hw * 0.503, y, z))), v(0.3, 2.4, 3.0), K::ROOM);
        h.slab(&ht.then(&T::at(v(q.r(-0.42, 0.42) * hw, -hd * 0.503, z))), v(2.4, 0.3, 3.0), K::ROOM)
    }
    let f = flag(16.0, 0.0, 5);
    h.add(&f, &ht.then(&T::at(v(0., 0., hh + 16.0))));
    s.place(h, T::ONE);
    let mut v0 = Mesh::new();
    let bake = v(-250.0, -165.0, 0.0);
    house(&mut v0, &T::new(M::rot(v(0., 0., 1.), 0.4), v(bake.0, bake.1, shore(bake.0, bake.1))), 8.0, 11.0, 4.0, true);
    let mut q = R::new(12, 2);
    for i in 0..34 {
        let (x, y) = (q.r(-420.0, -90.0), -330.0 - q.r(0.0, 520.0) - i as f64 * 3.0);
        let z = shore(x, y);
        if z < 3.0 || (x + 690.0).hypot(y + 470.0) < 250.0 {
            continue;
        }
        house(
            &mut v0,
            &T::new(M::rot(v(0., 0., 1.), q.r(-0.5, 0.5)), v(x, y, z - 0.2)),
            q.r(4.5, 6.5),
            q.r(6.0, 10.0),
            q.r(2.4, 4.4),
            false,
        )
    }
    for i in 0..9 {
        let (x, y) = (-330.0 + 13.0 * i as f64, 60.0 + 4.0 * i as f64);
        let z = shore(x, y);
        house(&mut v0, &T::new(M::rot(v(0., 0., 1.), 0.3 + 0.1 * q.n()), v(x, y, z - 0.2)), 5.0, 7.0, 3.0, i % 4 == 0)
    }
    s.place(v0, T::ONE);
    let ts: Vec<usize> = (0..5).map(|i| s.mesh(tree(i))).collect();
    for i in 0..520 {
        let (x, y) = (q.r(-900.0, -120.0), q.r(-700.0, 520.0));
        if noise(v(x / 90.0, y / 90.0, 2.0), 33) < 0.12 {
            continue;
        }
        let z = shore(x, y);
        if paint_shore(x, y, z, 1.0) != K::GRASS as u16 || (x - eye.0).hypot(y - eye.1) < 30.0 {
            continue;
        }
        let c = v(x, y, 0.) - v(eye.0, eye.1, 0.);
        let line = v(-eye.0, -eye.1, 0.).norm();
        if c.norm().dot(line) > 0.985 && c.len() < 260.0 {
            continue;
        }
        s.put(ts[i % 5], T::new(M::rot(v(0., 0., 1.), q.r(0., TAU)).scale(q.r(0.8, 1.5)), v(x, y, z)), i as u64)
    }
    let _ = o;
}
fn tower(s: &mut Scene, k: &Rocket, base: f64, arms: bool) {
    let mut m = Mesh::new();
    let r = k.stages[0].r + k.booster.map_or(0.0, |b| b.1 * 2.2);
    let h = k.height * 1.12 + 4.0;
    let c = v(-0.35, 1.0, 0.).norm() * (r + 4.6);
    let lean = v(0.035, 0.004, 1.0).norm();
    let p0 = v(c.0, c.1, base);
    with(&mut m, P::BRICK, |m| m.truss(p0, p0 + lean * h, 3.0, (h / 3.2) as usize, 0.10, v(1., 0., 0.), W));
    let mut q = R::new(k.seed, 4);
    let mut z = 5.0;
    while z < h - 2.0 {
        let p = p0 + lean * z;
        with(&mut m, P::WOOD, |m| m.slab(&T::at(p), v(3.4, 3.4, 0.12), W));
        with(&mut m, P::TIN, |m| m.rod(p + v(1.6, -1.6, 0.1), p + v(-1.6, 1.6, 3.0), 0.05, 6, W));
        if arms && q.u() < 0.6 {
            let to = v(-0.35, 1.0, 0.).norm() * (k.stages[0].r * 1.05) + v(0., 0., p.2);
            with(&mut m, P::TEAL, |m| m.truss(p, to, 0.9, 5, 0.035, v(0., 0., 1.), W))
        }
        if q.u() < 0.8 {
            let l = p + v(1.7, -1.7, 2.2);
            m.ball(&T::at(l), 0.12, 10, K::LAMP);
            s.lamp(l, 0.12, 5.0, 3300.0)
        }
        z += 6.4
    }
    let f = flag(5.0, 0.0, 3);
    m.add(&f, &T::at(p0 + lean * h));
    with(&mut m, P::ROPE, |m| m.cable(p0 + lean * (h * 0.8), v(k.stages[0].r, 0., base + h * 0.55), v(0., 0., -3.0), 0.05, W));
    for i in 0..4 {
        let a = TAU * i as f64 / 4.0 + 0.8;
        m.block(
            &T::new(M::rot(v(0., 0., 1.), a), v(a.cos() * (r + 1.0), a.sin() * (r + 1.0), base + 0.6)),
            v(1.6, 1.0, 2.6),
            0.1,
            K::STEEL,
        )
    }
    s.place(m, T::ONE)
}
