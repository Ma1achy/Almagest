pub fn inside(o: &O) -> (Scene, Cam) {
    let r = Rec::load("drum-city");
    let mut s = Scene::new();
    warm(&mut s, r.trad, SIGMA * 289f64.powi(4));
    let mut q = R::new(r.seed, 5);
    s.stars = 0.0;
    let (big, l) = (r.radius, r.length);
    let river = |x: f64| 0.16 + 0.10 * (x / 330.0).sin() + 0.05 * (x / 120.0 + 1.0).sin();
    let wrap = |a: f64| a - TAU * (a / TAU).round();
    let hf = move |x: f64, a: f64| -> f64 {
        let p = v(x / 260.0, a.cos() * big / 260.0, a.sin() * big / 260.0);
        let mut h = 26.0 * (fbm(p, 6, 0.48, 0.0, 41) + 0.15);
        for k in 0..3 {
            let d = (wrap(a - river(x + 500.0 * k as f64) - TAU / 3.0 * k as f64)).abs() * big;
            h = mix(-5.0, h.max(1.2), step(9.0, 130.0, d))
        }
        let e = l * 0.5 - x.abs();
        h + 60.0 * step(150.0, 0.0, e)
    };
    let pt = move |x: f64, a: f64, h: f64| v(x, (big - h) * a.sin(), -(big - h) * a.cos());
    let upm = move |a: f64, yaw: f64| {
        let up = v(0., -a.sin(), a.cos());
        M::look(up, v(yaw.cos(), yaw.sin() * a.cos(), yaw.sin() * a.sin()))
    };
    let (nx, na) = (900usize, 1900usize);
    let mut m = Mesh::new();
    let hs: Vec<f64> = {
        let mut h = vec![0.0; (nx + 1) * (na + 1)];
        for (c, ch) in h.chunks_mut((na + 1) * (nx + 1).div_ceil(4)).enumerate() {
            let n0 = c * (nx + 1).div_ceil(4);
            for (k, z) in ch.iter_mut().enumerate() {
                *z = hf(-l * 0.5 + l * (n0 + k / (na + 1)) as f64 / nx as f64, TAU * (k % (na + 1)) as f64 / na as f64)
            }
        }
        h
    };
    let gp = |i: usize, j: usize| pt(-l * 0.5 + l * i as f64 / nx as f64, TAU * j as f64 / na as f64, hs[i * (na + 1) + j]);
    let gn = |i: usize, j: usize| {
        let a = gp((i + 1).min(nx), j) - gp(i.max(1) - 1, j);
        let b = gp(i, (j + 1) % na) - gp(i, (j + na - 1) % na);
        let n = a.cross(b).norm();
        let p = gp(i, j);
        if n.dot(v(0., p.1, p.2)) > 0.0 {
            -n
        } else {
            n
        }
    };
    let field = |x: f64, a: f64| -> K {
        let (u, w) =
            (x / 74.0 + 0.6 * noise(v(x / 300.0, a * 3.0, 0.), 8), a * big / 52.0 + 0.6 * noise(v(x / 280.0, a * 3.0, 5.), 8));
        let id = unit(hash2(u.floor() as i64 as u64, w.floor() as i64 as u64));
        let e = (u - u.floor()).min(w - w.floor());
        if e < 0.05 {
            K::LEAF
        } else if id < 0.07 {
            K::SAND
        } else if id < 0.16 {
            K::LEAF
        } else {
            K::GRASS
        }
    };
    for i in 0..nx {
        for j in 0..na {
            let (x, a) = (-l * 0.5 + l * (i as f64 + 0.5) / nx as f64, TAU * (j as f64 + 0.5) / na as f64);
            let h = hs[i * (na + 1) + j];
            let flat = fbm(v(x / 400.0, a * 2.5, 3.0), 3, 0.5, 0.0, 4) > 0.0;
            let k = if h < 0.4 {
                K::ROAD
            } else if flat && h < 22.0 {
                field(x, a)
            } else {
                K::GRASS
            };
            let q4 = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)];
            m.quadn(
                q4.map(|c| gp(c.0, c.1)),
                q4.map(|c| gn(c.0, c.1 % na)),
                q4.map(|c| (c.0 as f64 * l / nx as f64, c.1 as f64 * TAU * big / na as f64)),
                k,
            )
        }
    }
    let ct = T::new(M::look(v(1., 0., 0.), v(0., 1., 0.)), V::default());
    m.turned(&ct, &[(big + 1.4, -l * 0.5), (big + 1.4, l * 0.5)], 720, 0.0, TAU, 1.0, K::WATER);
    for sg in [-1.0, 1.0] {
        let mut p = vec![(big, sg * l * 0.5)];
        let ns = 15;
        for i in 0..ns {
            let u = big - 34.0 - (big - 90.0) * i as f64 / ns as f64;
            let x = sg * (l * 0.5 + 26.0 * i as f64);
            p.push((u, x));
            p.push((u, x + sg * 26.0))
        }
        for (i, w) in p.windows(2).enumerate() {
            let seg = 144;
            for u in 0..seg {
                let (a0, a1) = (TAU * u as f64 / seg as f64, TAU * (u + 1) as f64 / seg as f64);
                let id = unit(hash2((i / 4) as u64 * 31 + (u / 6) as u64 * 977, 14));
                let kd = if i == 0 {
                    K::GRASS
                } else if i % 2 == 0 {
                    K::CITY
                } else {
                    K::GRASS
                };
                m.turned(&ct, w, 3, a0, a1, 0.1, kd);
                if i % 2 == 1 && i > 0 && w[0].0 > 130.0 && unit(hash2(i as u64, u as u64 + 500)) < 0.34 {
                    let d = v(0., (a0 + 0.01).sin(), -(a0 + 0.01).cos());
                    let up = -d;
                    let h = 12.0 + 30.0 * unit(hash2(i as u64, u as u64 + 900)).powi(2);
                    let ax = v(1., 0., 0.);
                    m.block(
                        &T::new(M(ax, up.cross(ax), up), v((w[0].1 + w[1].1) * 0.5, 0., 0.) + d * (w[0].0 - h * 0.5)),
                        v(14.0, 17.0, h),
                        0.4,
                        K::CITY,
                    )
                }
            }
        }
        m.turned(&ct, &[(90.0, sg * (l * 0.5 + 390.0)), (0.0, sg * (l * 0.5 + 390.0))], 48, 0.0, TAU, 0.1, K::HULL)
    }
    let lit0 = g(o, "lit", 760.0);
    let lit = g(o, "len", 360.0);
    m.turned(&ct, &[(9.0, -l * 0.5 - 390.0), (9.0, lit0)], 40, 0.0, TAU, 0.3, K::PIPEOFF);
    m.turned(&ct, &[(9.0, lit0), (9.0, lit0 + lit)], 40, 0.0, TAU, 0.3, K::LAMPPIPE);
    m.turned(&ct, &[(9.0, lit0 + lit), (9.0, l * 0.5 + 390.0)], 40, 0.0, TAU, 0.3, K::PIPEOFF);
    let full = 26.0 * TAU * big * l;
    let share = g(o, "share", 0.30);
    let nl = (lit / 45.0).round().clamp(8.0, 60.0) as usize;
    for i in 0..nl {
        s.lamp(
            v(lit0 + lit * (i as f64 + 0.5) / nl as f64, 0., 0.),
            9.5,
            full * share / nl as f64,
            5600.0 - 1900.0 * g(o, "eve", 1.0),
        )
    }
    for i in 0..7 {
        let x = -l * 0.5 + l * (i as f64 + 0.5) / 7.0;
        m.torus(&T::new(ct.m, v(x, 0., 0.)), 13.0, 1.2, 40, 10, K::STEEL);
        for k in 0..3 {
            let a = TAU * k as f64 / 3.0 + 1.05;
            m.tube(v(x, 0., 0.), pt(x, a, 0.0), 0.35, 6, K::STEEL);
            m.tube(v(x, 13.0 * a.sin(), -13.0 * a.cos()), pt(x + 90.0, a, 0.0), 0.12, 5, K::STEEL)
        }
    }
    s.place(m, T::ONE);
    let tr: Vec<usize> = (0..7).map(|i| s.mesh(tree(i + 1))).collect();
    let hs2: Vec<usize> = (0..12).map(|i| s.mesh(house(i + 1, &r))).collect();
    let towns: Vec<(f64, f64, f64)> = (0..16)
        .map(|i| (q.r(-l * 0.44, l * 0.44), if i < 4 { q.r(-0.5, 0.6) } else { q.r(0.0, TAU) }, q.r(50.0, 150.0)))
        .chain([(g(o, "vx", 60.0), g(o, "va", 0.30), 120.0)])
        .collect();
    let near_town = |x: f64, a: f64| towns.iter().any(|t| ((x - t.0).powi(2) + (wrap(a - t.1) * big).powi(2)).sqrt() < t.2 * 0.9);
    for (n, t) in towns.iter().enumerate() {
        for i in 0..(t.2 * 0.75) as u64 {
            let k = (i as f64).sqrt() * 11.0;
            let an = i as f64 * 2.4 + q.r(-0.15, 0.15);
            let (x, a) = (t.0 + k * an.cos() * 1.15, t.1 + k * an.sin() / big);
            let h = hf(x, a);
            if h < 1.5 || x.abs() > l * 0.47 {
                continue;
            }
            s.put(hs2[q.i(12)], T::new(upm(a, an + PI * 0.5 * q.i(2) as f64 + 0.1 * q.n()), pt(x, a, h)), i + 100 * n as u64)
        }
    }
    let ec = (g(o, "ex", -620.0), g(o, "ea", 0.02));
    for i in 0..90000u64 {
        let close = i < 9000;
        let (x, a) = if close { (ec.0 + q.n() * 220.0, ec.1 + q.n() * 0.30) } else { (q.r(-l * 0.48, l * 0.48), q.r(0., TAU)) };
        if x.abs() > l * 0.48 {
            continue;
        }
        let wood = fbm(v(x / 170.0, a.cos() * 5.0, a.sin() * 5.0), 4, 0.55, 0.0, 61);
        let u = q.u();
        let h = hf(x, a);
        let bank = h > 1.0 && h < 3.0;
        let edge = {
            let (fu, w) = (
                x / 74.0 + 0.6 * noise(v(x / 300.0, a * 3.0, 0.), 8),
                a * big / 52.0 + 0.6 * noise(v(x / 280.0, a * 3.0, 5.), 8),
            );
            (fu - fu.floor()).min(w - w.floor()) < 0.05
        };
        if h < 1.0 || !(wood > 0.18 || bank && u < 0.3 || edge && u < 0.5 || u < 0.01) || near_town(x, a) && u > 0.05 {
            continue;
        }
        let d = ((x - ec.0).powi(2) + (wrap(a - ec.1) * big).powi(2)).sqrt();
        if d < 16.0 {
            continue;
        }
        s.put(tr[q.i(7)], T::new(upm(a, q.r(0., TAU)).scale(q.r(0.6, 1.25)), pt(x, a, h)), i)
    }
    for i in 0..6000u64 {
        let k = q.i(14);
        let a = q.r(0., TAU);
        let u = big - 34.0 - (big - 90.0) * k as f64 / 15.0;
        if unit(hash2((a * 30.0) as u64, k as u64)) < 0.35 {
            continue;
        }
        s.put(
            tr[q.i(7)],
            T::new(upm(a, q.r(0., TAU)).scale(q.r(0.5, 1.0)), pt(l * 0.5 + 26.0 * k as f64 + q.r(3.0, 22.0), a, big - u)),
            i,
        )
    }
    let mut m = Mesh::new();
    let (ex, ea) = ec;
    let eh = hf(ex, ea);
    let base = T::new(upm(ea, 0.0), pt(ex, ea, eh));
    for i in 0..44 {
        let y = -14.0 + 0.64 * i as f64;
        m.block(
            &T::new(base.m, base.ap(v(5.2 + 0.05 * q.n(), y, 0.35 + 0.03 * q.n()))),
            v(0.5, 0.62, 1.3 + 0.06 * q.n()),
            0.05,
            K::ROCK,
        )
    }
    for i in 0..12 {
        let y = -14.0 + 2.5 * i as f64;
        m.rod(base.ap(v(5.2, y, 0.9)), base.ap(v(5.2, y, 1.75)), 0.03, 7, K::STEEL)
    }
    for z in [1.4, 1.75] {
        m.rod(base.ap(v(5.2, -14.0, z)), base.ap(v(5.2, 13.6, z)), 0.022, 7, K::STEEL)
    }
    s.place(m, T::ONE);
    let mut m = Mesh::new();
    for _ in 0..9000 {
        let (x, y) = (q.r(-1.0, 34.0), q.r(-22.0, 22.0));
        if (x - 5.2).abs() < 0.5 {
            continue;
        }
        let a = ea + y / big;
        let hh = hf(ex + x, a);
        if hh < 1.2 {
            continue;
        }
        let p = pt(ex + x, a, hh);
        let up = v(0., -a.sin(), a.cos());
        let l = q.r(0.15, 0.6);
        let d = q.ball();
        let d = (d - up * d.dot(up)).norm();
        let w = up.cross(d) * 0.012;
        let c = p + up * (l * 0.7) + d * (l * 0.15);
        m.quad(p - w, p + w, c + w * 0.8, c - w * 0.8, K::GRASS);
        m.tri(c - w * 0.8, c + w * 0.8, p + up * l + d * (l * 0.45), None, K::GRASS)
    }
    s.place(m, T::ONE);
    let hz = g(o, "haze", 1.0);
    s.murk = Some(Murk {
        scat: v(1.3e-4, 1.5e-4, 1.9e-4) * hz,
        take: V::all(4e-6),
        g: 0.35,
        day: V::default(),
        fade: V::default(),
        up: v(0., 0., 1.),
        top: 1e9,
        reach: 5000.0,
        sea: false,
    });
    let eye = pt(ex, ea, eh + g(o, "eh", 2.2));
    (s, cam(eye, eye + v(1.0, g(o, "ly", 0.10), g(o, "lz", 0.22)), v(0., 0., 1.), 22.0))
}
