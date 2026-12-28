fn coated(o: &Opt) -> View {
    let rock = o.s("on", "wood") == "rock";
    let mut sc = Scene::default();
    let p = Pal::new(&mut sc, 0.6);
    let mut g = Rng::new(o.f("seed", 3.0) as u64, 24);
    let f = Floor { seed: 41, leaf: Leaf::Beech, moss: 0.6, leaves: 240.0, trees: 60, near: 380.0, ..Floor::default() };
    let mut bed = Bed::new(12.0, 800.0, 2.0, 1.0, f.hill, Box::new(|_, _| 0.0));
    let sky = {
        let mut s = Sky::new(o.f("sunel", 32.0), o.f("sunaz", if rock { -128.0 } else { -75.0 }), 0.14, 0.0, 1.0);
        s.mist = 0.9e-5;
        s
    };
    let z0 = bed.soil(0.0, 0.0);
    let r = 150.0;
    let sd = 7.0;
    let slime = sc.mat(Mat::flesh([0.9, 0.85, 0.8, 0.75, 0.6], [0.1, 0.07, 0.004, 0.002, 0.003], 0.28).pig(0, YOLK).pig(1, DIRT));
    if rock {
        let shape = move |q: V| -> f32 {
            230.0 * (1.0 + 0.20 * fbm(q * 1.1 + V::all(sd), 4) - 0.10 * ridge(q * 1.3 + V::all(sd), 3))
                + 3.5 * fbm(q * 9.0, 6)
                + 0.35 * noise(q * 160.0)
                + 0.25 * noise(q * 330.0)
        };
        let c = V(0.0, 60.0, z0 + 30.0);
        let mut m = Mesh::default();
        let (nu, nv) = (1500usize, 1800usize);
        let map = move |i: usize, j: usize| {
            let a = PI * i as f32 / (nu - 1) as f32;
            let t = j as f32 / nv as f32;
            let b = -PI * 0.5 + TAU * t - 0.75 * (TAU * t).sin();
            V(a.sin() * b.cos(), a.sin() * b.sin(), a.cos())
        };
        let flat = |q: V| (q.0 * 230.0 + 40.0 * q.1, (q.2 - 0.5 * q.1) * 215.0);
        let cv = o.f("cover", 0.85);
        m.wide(nu, nv, false, true, p.stone, |i, j| {
            let q = map(i, j);
            let (x, y) = flat(q);
            let l = crust(x * 1.8, y * 1.8, sd, cv);
            let h = l.map_or(0.0, |c| c.0);
            let a = if let Some(c) = l {
                lichen_skin(&c)
            } else {
                [0.0, 0.25 * sat(noise(q * 7.0) + 0.3) + 0.5 * sat(noise(q * 120.0) - 0.15), 0.0, 0.0]
            };
            (c + q * (shape(q) + h), a)
        });
        m.outward(0);
        for k in 0..m.t.len() {
            let v = m.t[k][0] as usize;
            let (x, y) = flat(map(v / nv, v % nv));
            if crust(x * 1.8, y * 1.8, sd, cv).is_some() {
                m.m[k] = p.lichen
            }
        }
        sc.once(m, M::ID);
        let sh: Vec<u32> = (0..8)
            .map(|_| {
                let l = moss(&mut g, false, p.moss);
                sc.add(l)
            })
            .collect();
        for _ in 0..120_000 {
            let q = V(g.g(), g.g(), g.g()).unit();
            let w = smooth(0.20, 0.26, fbm(q * 2.3 + V::all(4.0), 4) + 0.18 * q.2 - 0.02);
            if q.2 < -0.1 || g.u() > w {
                continue;
            }
            sc.put(
                sh[(g.n() % 8) as usize],
                M::stand(c + q * (shape(q) - 1.5), q + UP * 0.4, g.r(0.0, TAU), g.r(0.35, 0.65)),
                g.r(0.6, 1.5),
            )
        }
        let to = V(0.0, -140.0, z0 + 130.0);
        let d = o.f("dist", 400.0);
        let eye = to + V(40.0, -d * 0.93, d * 0.36);
        floor(&mut sc, &p, &mut bed, &f, &[(0.0, 60.0, 235.0)], eye, V(0.0, -100.0, 0.0));
        wood(&mut sc, &p, &bed, &f, &sky, eye, to, 420.0);
        return View { sc, sky, cam: Cam { eye, to, lens_mm: 60.0, stop: 11.0, sharp: to, roll: 0.0 }, cloud: None };
    }
    let len = 1500.0;
    let (t, surf) = trunk(&p, &mut g, r, len, 0.75, -0.95, 4.0, 0.62, true);
    let z = V(-1.0, 0.06, 0.0).unit();
    let x = UP;
    let y = z.cross(x);
    let c = V(len * 0.5, r * 0.55 - len * 0.03, z0 + r * 0.72);
    let mm = M { x, y, z, o: c };
    sc.once(t, mm);
    let side = if y.1 < 0.0 { 1.0 } else { -1.0 };
    for (dx, dz, rr, s) in [(0.0f32, 0.0f32, 62.0f32, 3.0f32), (95.0, 30.0, 34.0, 8.0), (-105.0, -22.0, 40.0, 14.0)] {
        let mut m = Mesh::default();
        let s2 = &surf;
        coat(
            &mut m,
            rr,
            0.16,
            slime,
            move |a, b| {
                let (q, n) = s2(side * 0.95 + (b + dz) / r, len * 0.5 + a + dx);
                (mm.p(q), mm.d(n))
            },
            move |a, b| veins(a, b, rr, s),
            move |a, b, h| [0.42 + 0.25 * smooth(0.2, 0.9, h) + 0.2 * noise(V(a, b, 0.0) * 0.2), 0.0, 0.0, 0.35],
        );
        sc.once(m, M::ID);
    }
    let sh: Vec<u32> = (0..8)
        .map(|_| {
            let l = moss(&mut g, true, p.moss);
            sc.add(l)
        })
        .collect();
    for _ in 0..30_000 {
        let (phi, h) = (g.r(-1.7, 1.7), g.r(200.0, 1300.0));
        let w = smooth(0.06, 0.24, fbm(V(phi * r, h, 5.0) * 0.012, 4) + 0.14 * phi.cos() - 0.05);
        let u = ((h - len * 0.5).powi(2) + ((phi - side * 0.95) * r).powi(2)).sqrt();
        if g.u() > w || u < 66.0 {
            continue;
        }
        let (a, n) = surf(phi, h);
        let (a, n) = (mm.p(a), mm.d(n));
        sc.put(
            sh[(g.n() % 8) as usize],
            M::stand(a - n * 1.5, n + UP * 0.4 + V(g.g(), g.g(), g.g()) * 0.2, g.r(0.0, TAU), g.r(0.35, 0.7)),
            g.r(0.6, 1.4),
        )
    }
    let (q, _) = surf(side * 0.95, len * 0.5);
    let to = mm.p(q);
    let d = o.f("dist", 290.0);
    let eye = to + V(20.0, -d * 0.74, d * 0.66);
    let st: Vec<Stand> = (0..12)
        .map(|i| {
            let a = c + z * (len * i as f32 / 11.0);
            (a.0, a.1, r)
        })
        .collect();
    floor(&mut sc, &p, &mut bed, &f, &st, eye, V(0.0, -120.0, 0.0));
    wood(&mut sc, &p, &bed, &f, &sky, eye, to, 420.0);
    View { sc, sky, cam: Cam { eye, to, lens_mm: 60.0, stop: 13.0, sharp: to, roll: 0.0 }, cloud: None }
}

