fn near(o: &Opt) -> Result<View, Fault> {
    let name = o.s("kind", "cep").to_string();
    let rec = earth::named(&name).ok_or(Fault::UnknownDesign)?;
    let mut sc = Scene::default();
    let p = Pal::new(&mut sc, 0.65);
    let mut g = Rng::new(o.f("seed", 3.0) as u64, 4);
    struct Set {
        n: usize,
        gap: f32,
        ages: &'static [f32],
        leaf: Leaf,
        moss: f32,
        leaves: f32,
        needles: f32,
        log: f32,
        white: bool,
        dist: f32,
        high: f32,
        up: f32,
        el: f32,
        az: f32,
    }
    let b = Set {
        n: 3,
        gap: 80.0,
        ages: &[0.5, 0.3],
        leaf: Leaf::Beech,
        moss: 0.5,
        leaves: 260.0,
        needles: 200.0,
        log: 0.0,
        white: false,
        dist: 380.0,
        high: 60.0,
        up: 9.0,
        el: 24.0,
        az: -62.0,
    };
    let q = match name.as_str() {
        "cep" => Set { n: 2, gap: 120.0, ages: &[0.5, 0.20], leaves: 330.0, moss: 0.48, dist: 430.0, high: 62.0, ..b },
        "chanterelle" => Set {
            n: 9,
            gap: 48.0,
            ages: &[0.55, 0.4, 0.7, 0.3],
            moss: 0.75,
            leaves: 120.0,
            dist: 270.0,
            high: 32.0,
            up: 14.0,
            ..b
        },
        "inkcap" => {
            Set { n: 5, gap: 62.0, ages: &[0.45, 0.78, 0.25, 0.92, 0.6], moss: 0.2, leaves: 60.0, dist: 560.0, high: 95.0, ..b }
        }
        "coral" => Set { n: 2, gap: 130.0, ages: &[0.7, 0.4], leaves: 380.0, moss: 0.35, dist: 400.0, high: 48.0, up: 16.0, ..b },
        "puffball" => Set {
            n: 8,
            gap: 42.0,
            ages: &[0.5, 0.35, 0.6, 0.2],
            needles: 1400.0,
            leaves: 120.0,
            dist: 250.0,
            high: 26.0,
            up: 14.0,
            ..b
        },
        "morel" => Set { n: 3, gap: 85.0, ages: &[0.6, 0.4, 0.5], leaves: 330.0, moss: 0.4, dist: 350.0, high: 62.0, ..b },
        "elf-cup" => Set {
            n: 9,
            gap: 27.0,
            ages: &[0.5, 0.3, 0.65, 0.4],
            moss: 0.82,
            leaves: 90.0,
            dist: 180.0,
            high: 14.0,
            up: 36.0,
            el: 34.0,
            ..b
        },
        "yellow-brain" => {
            Set { n: 5, gap: 34.0, ages: &[0.6, 0.4, 0.5], log: 34.0, moss: 0.6, dist: 210.0, high: 26.0, up: 14.0, ..b }
        }
        "comb-tooth" => Set { n: 1, gap: 200.0, ages: &[0.7], log: 210.0, moss: 0.7, dist: 400.0, high: 175.0, up: 2.0, ..b },
        "night-bonnet" => {
            Set { n: 26, gap: 13.0, ages: &[0.55, 0.4, 0.25, 0.65], log: 95.0, moss: 0.7, dist: 190.0, high: 118.0, up: 3.0, ..b }
        }
        "honey" => Set { n: 7, gap: 30.0, ..b },
        _ => b,
    };
    let f = Floor {
        seed: o.f("ground", 17.0) as u64,
        leaf: q.leaf,
        moss: q.moss,
        leaves: q.leaves,
        needles: q.needles,
        white: q.white,
        grass: 16.0,
        trees: 60,
        autumn: 0.5,
        near: 420.0,
        ..Floor::default()
    };
    let mut bed = Bed::new(f.seed as f32 * 5.1, 900.0, 2.0, 1.0, f.hill, Box::new(|_, _| 0.0));
    let sky = {
        let mut s = Sky::new(
            o.f("sunel", q.el),
            o.f("sunaz", if q.log > 0.0 { -128.0 } else { q.az }),
            0.14,
            o.f("cloud", 0.0),
            o.f("dim", 1.0),
        );
        s.mist = o.f("mist", 0.9e-5);
        s
    };
    let m = mats(&mut sc, &rec);
    if o.f("glow", 0.0) > 0.0 {
        let gl = o.f("glow", 0.0);
        let b = [0.0, 0.22, 1.0, 0.20, 0.0].map(|x: f32| x * gl);
        for k in [m.cap, m.gill] {
            sc.mats[k as usize].glow = b
        }
        sc.mats[m.stem as usize].glow = b.map(|x| x * 0.15)
    }
    let mut st: Vec<Stand> = vec![];
    let z0 = bed.soil(0.0, 0.0);
    let mut at: Vec<(V, V)> = vec![];
    if q.log > 0.0 {
        let r = q.log;
        let len = 1500.0;
        let (t, surf) =
            trunk(&p, &mut g, r, len, if r < 60.0 { 0.35 } else { 0.8 }, -1.0, if r < 60.0 { 1.2 } else { 5.0 }, 0.42, true);
        let z = V(-1.0, 0.10, 0.0).unit();
        let x = UP;
        let y = z.cross(x);
        let c = V(len * 0.5, r * 0.4 - len * 0.05, z0 + r * 0.72);
        let mm = M { x, y, z, o: c };
        sc.once(t, mm);
        let k = (len / r) as usize + 1;
        for i in 0..k {
            let a = c + z * (len * i as f32 / k as f32);
            st.push((a.0, a.1, r * 1.0))
        }
        let sh: Vec<u32> = (0..8)
            .map(|_| {
                let l = moss(&mut g, r > 60.0, p.moss);
                sc.add(l)
            })
            .collect();
        let side = if y.1 < 0.0 { 1.0 } else { -1.0 };
        for _ in 0..(r * 420.0) as usize {
            let (phi, h) = (g.r(-1.7, 1.7), g.r(300.0, 1200.0));
            let w = smooth(0.02, 0.22, fbm(V(phi * r, h, 5.0) * (0.9 / r.sqrt() * 0.12), 4) + 0.10 * phi.cos());
            if g.u() > w {
                continue;
            }
            let (a, n) = surf(phi, h);
            let (a, n) = (mm.p(a), mm.d(n));
            if (a.0).abs() < 5.0 && q.n == 1 {
                continue;
            }
            sc.put(
                sh[(g.n() % 8) as usize],
                M::stand(
                    a - n * 1.5,
                    n + UP * 0.4 + V(g.g(), g.g(), g.g()) * 0.2,
                    g.r(0.0, TAU),
                    g.r(0.35, 0.7) * if r < 60.0 { 0.7 } else { 1.0 },
                ),
                g.r(0.6, 1.4),
            )
        }
        let mut done: Vec<(f32, f32)> = vec![];
        let mut tries = 0;
        while done.len() < q.n && tries < 4000 {
            tries += 1;
            let (phi, h) = (
                side * if q.n == 1 { 1.0 } else { g.r(0.15, 1.05) },
                len * 0.5 + if q.n == 1 { 0.0 } else { g.g() * q.gap * (q.n as f32).sqrt() * 0.8 },
            );
            if done.iter().any(|d| (((d.0 - phi) * r).powi(2) + (d.1 - h).powi(2)).sqrt() < q.gap * 0.8) {
                continue;
            }
            done.push((phi, h));
            let (a, n) = surf(phi, h);
            at.push((mm.p(a), mm.d(n)))
        }
    } else {
        let mut tries = 0;
        while at.len() < q.n && tries < 3000 {
            tries += 1;
            let s = if at.is_empty() { 0.0 } else { q.gap * (q.n as f32).sqrt() * 0.75 };
            let (x, y) = (g.g() * s, g.g().abs() * s * 0.9 - 0.15 * s);
            if at.iter().any(|(a, _)| ((a.0 - x).powi(2) + (a.1 - y).powi(2)).sqrt() < q.gap * 0.85) {
                continue;
            }
            at.push((V(x, y, bed.soil(x, y)), UP));
            st.push((x, y, rec.sr.max(rec.r * 0.12) * 1.3))
        }
    }
    let mut gg = Rng::new(6, 6);
    let jobs: Vec<(One, M)> = at
        .iter()
        .enumerate()
        .map(|(i, (a, n))| {
            let age = q.ages[i % q.ages.len()] + gg.r(-0.04, 0.04);
            let one = One {
                seed: o.f("seed", 3.0) as u64 * 50 + i as u64,
                age,
                size: if i == 0 { 1.0 } else { gg.r(0.7, 1.05) },
                fine: o.f("fine", if rec.r < 30.0 && rec.branch.0 == 0 { 0.10 } else { 0.2 }),
                ..One::default()
            };
            (
                one,
                if q.log > 0.0 && name != "comb-tooth" {
                    M::stand(*a - *n * 1.0, (*n * 0.8 + UP * 0.7).unit(), 0.0, 1.0)
                } else {
                    M::at(*a)
                },
            )
        })
        .collect();
    for (b, a) in par(jobs, |(one, a)| (build(&rec, m, one).0, a)) {
        let small = rec.r < 30.0;
        guests(
            &mut sc,
            &p,
            &b,
            &a,
            &mut gg,
            if name == "night-bonnet" { 10 } else { 70 },
            if small { 4 } else { 30 },
            if small { 0 } else { 1 },
            if small { 0.22 } else { 0.38 },
        );
        sc.once(b, a);
    }
    let k = o.f("far", 1.0);
    let to = if q.log > 0.0 {
        let mut m = V::default();
        for a in &at {
            m += a.0 * (1.0 / at.len() as f32)
        }
        m + V(o.f("tx", 0.0), 0.0, o.f("tz", if name == "comb-tooth" { 25.0 } else { rec.h.max(rec.r) * 0.4 }))
    } else {
        V(o.f("tx", 6.0), 0.0, z0 + o.f("tz", q.high))
    };
    let d = o.f("dist", q.dist) * k;
    let el = o.f("up", q.up + if k > 1.5 { 8.0 } else { 0.0 }).to_radians();
    let eye = to + V(o.f("ex", 0.0), -d * el.cos(), d * el.sin());
    let sharp = V(0.0, if q.log > 0.0 { to.1 - rec.r.min(20.0) * 0.5 } else { -rec.r * 0.4 }, to.2);
    floor(&mut sc, &p, &mut bed, &f, &st, eye, to);
    wood(&mut sc, &p, &bed, &f, &sky, eye, to, o.f("gap", 420.0));
    Ok(View { sc, sky, cam: Cam { eye, to, lens_mm: o.f("lens", 60.0), stop: o.f("stop", 11.0), sharp, roll: 0.0 }, cloud: None })
}
