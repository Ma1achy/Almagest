pub fn cave(s: &mut Scene, w: &Vault, night: bool) {
    let seg = 150usize;
    let n = 420usize;
    let l = w.long;
    let p = |i: usize, j: usize| {
        let x = -60.0 + (l + 120.0) * i as f64 / n as f64;
        let a = PI * (j as f64 / seg as f64);
        let b = fbm(v(x / 130.0, a * 2.2, 1.0), 6, 0.55, 0.0, 61);
        let k = 1.0 + 0.075 * b;
        let shelf = 3.0 * ((a.sin() * 9.0 + b).sin());
        v(x + 4.0 * b, (w.wide + shelf) * a.cos() * k, w.high * a.sin().max(0.0).powf(0.72) * k - 3.0)
    };
    let mut m = Mesh::new();
    let nn = |i: usize, j: usize| {
        let a = p(i + 1, j) - p(i.max(1) - 1, j);
        let b = p(i, j + 1) - p(i, j.max(1) - 1);
        -(a.cross(b)).norm()
    };
    for i in 0..n {
        for j in 0..seg {
            let q = [(i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)];
            let c = (p(i, j) + p(i + 1, j + 1)) * 0.5;
            if ((c.0 - w.px).powi(2) + c.1 * c.1).sqrt() < w.pit && c.2 > w.high * 0.6 {
                continue;
            }
            m.quadn(
                q.map(|c| p(c.0, c.1)),
                q.map(|c| nn(c.0, c.1)),
                q.map(|c| (c.0 as f64 * 3.6, c.1 as f64 * 4.0)),
                if hash2(i as u64 / 40, 3) % 3 == 0 { K::ROCK } else { K::REDROCK },
            )
        }
    }
    for (x, sg) in [(-40.0, 1.0), (l + 40.0, -1.0)] {
        for i in 0..56 {
            for j in 0..24 {
                let (y, z) = (-280.0 + 10.0 * i as f64, -4.0 + 9.0 * j as f64);
                let id = hash2(i as u64 / 2 + 70, j as u64 + (sg > 0.0) as u64 * 99);
                let k = [
                    if night {
                        if id % 21 == 0 {
                            K::NIGHTWALL
                        } else {
                            K::SLAG
                        }
                    } else {
                        K::CITY
                    },
                    K::LIME,
                    K::SLAG,
                    K::SLAG,
                    K::LEAF,
                    if night { K::ROSE } else { K::CITY },
                    K::OCHRE,
                ][(id % 7) as usize];
                let d = 5.0 * ((id >> 9) % 4) as f64;
                m.block(&T::at(v(x + sg * d, y, z)), v(12.0, 9.9, 8.9), 0.1, k)
            }
        }
    }
    let ps = 420;
    for i in 0..ps {
        let e = |i: usize, z: f64| {
            let a = TAU * (i % ps) as f64 / ps as f64;
            let k = 1.0 + 0.10 * fbm(v(a.cos() * 3.0, a.sin() * 3.0, z / 40.0), 5, 0.6, 0.0, 8);
            v(
                w.px + (w.pit + 1.5) * k * a.cos(),
                (w.pit + 1.5) * k * a.sin() + 2.2 * noise(v(a.cos() * 14.0, a.sin() * 14.0, z / 7.0), 4),
                z,
            )
        };
        for j in 0..34 {
            let (z0, z1) = (
                w.high * 0.90 + (w.roof + w.high * 0.10 + 4.0) * j as f64 / 34.0,
                w.high * 0.90 + (w.roof + w.high * 0.10 + 4.0) * (j + 1) as f64 / 34.0,
            );
            m.quad(e(i + 1, z0), e(i, z0), e(i, z1), e(i + 1, z1), K::REDROCK)
        }
    }
    let gz = w.high + w.roof * 0.62;
    for i in -9..=9i32 {
        let x = i as f64 * w.pit / 9.0;
        let h = (w.pit * w.pit - x * x).max(0.0).sqrt();
        m.beam(v(w.px + x, -h, gz), v(w.px + x, h, gz), 0.7, 2.2, v(0., 0., 1.), K::WHITE);
        m.beam(v(w.px - h, x, gz), v(w.px + h, x, gz), 0.5, 1.8, v(0., 0., 1.), K::WHITE)
    }
    m.turned(&T::at(v(w.px, 0., gz + 1.2)), &[(w.pit * 1.12, 0.0), (0.0, 0.0)], 60, 0.0, TAU, 0.3, K::GLASS);
    s.place(m, T::ONE);
    {
        let st: Vec<usize> = (0..6).map(|i| s.mesh(stone(820 + i, K::REDROCK))).collect();
        let mut q = R::new(82, 2);
        for _ in 0..1500 {
            let a = q.r(0., TAU);
            let z = if q.u() < 0.5 { w.top() - 7.5 + 1.5 * q.u() } else { q.r(w.high * 0.92, w.top() - 8.0) };
            let r = (w.pit + 1.0) * (1.0 + 0.10 * fbm(v(a.cos() * 3.0, a.sin() * 3.0, z / 40.0), 5, 0.6, 0.0, 8))
                + if z > w.top() - 8.0 { q.r(0.0, 9.0) } else { 0.8 };
            s.put(
                st[q.i(6)],
                T::new(M::rot(q.ball(), q.r(0., 6.)).scale(1.0 + 7.0 * q.u().powi(4)), v(w.px + r * a.cos(), r * a.sin(), z)),
                q.0,
            )
        }
    }
    let mut m = Mesh::new();
    for i in 0..9 {
        let x = l * (i as f64 + 0.5) / 9.0;
        if (x - w.px).abs() < 190.0 {
            continue;
        }
        for k in -2..=2i32 {
            let y = k as f64 * 62.0;
            let z = w.high * (1.0 - (y / w.wide).powi(2)).sqrt().powf(0.72) * 0.86;
            m.rod(v(x, y, z), v(x, y, z + 40.0), 0.06, 5, K::STEEL);
            m.turned(&T::at(v(x, y, z)), &[(2.4, -0.6), (1.6, 0.7), (0.0, 0.9)], 20, 0.0, TAU, 0.6, K::ALU);
            if !night {
                m.turned(&T::at(v(x, y, z - 0.35)), &[(0.0, 0.0), (2.2, 0.0)], 20, 0.0, TAU, 0.6, K::LAMP);
                s.spot(v(x, y, z - 1.0), v(0., 0., -1.), 1.0, 2.0, 9.0e4, 4600.0)
            }
        }
    }
    for k in 0..12 {
        let an = TAU * k as f64 / 12.0;
        let p = v(w.px + 100.0 * an.cos(), 100.0 * an.sin(), w.high * 0.60);
        m.block(&T::at(p - v(0., 0., 0.6)), v(2.0, 2.0, 0.8), 0.2, K::STEEL);
        m.cable(p, p + v(an.cos() * 20.0, an.sin() * 20.0, w.high * 0.30), v(0., 0., -1.0), 0.06, K::STEEL);
        let o = v(0.35 * an.cos(), 0.35 * an.sin(), 1.0).norm();
        if night {
            s.spot(p, o, 0.9, 1.0, 9.0, 2700.0)
        } else {
            s.spot(p, o, 1.0, 1.0, 9.0e4, 4600.0)
        }
    }
    s.place(m, T::ONE)
}
