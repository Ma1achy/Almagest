fn asked(o: &Opt) -> Result<(), Fault> {
    let allowed = alien::allowed(alien::Setting { imagined_life: o.f("imaginedLife", 0.0) > 0.0 });
    if allowed.is_empty() {
        Err(Fault::InvalidRecord)
    } else {
        Ok(())
    }
}
fn vaults(o: &Opt) -> Result<View, Fault> {
    asked(o)?;
    let mut sc = Scene::default();
    let p = Pal::new(&mut sc, 0.7);
    let f = Floor {
        seed: 21,
        leaf: Leaf::Beech,
        moss: 0.68,
        leaves: 26.0,
        needles: 0.0,
        twigs: 3.0,
        crumbs: 200.0,
        grass: 16.0,
        trees: 0,
        hill: 900.0,
        near: 1500.0,
        shrubs: 1.3,
        feather: true,
        ..Floor::default()
    };
    let mut bed = Bed::new(f.seed as f32 * 2.3, 2400.0, 6.0, 1.0, f.hill, Box::new(|_, _| 0.0));
    let sky = {
        let mut s = Sky::new(o.f("sunel", 47.0), o.f("sunaz", 52.0), 0.09, 0.0, 1.0);
        s.mist = o.f("mist", 2.0e-6);
        s
    };
    let rec = alien::kind("vault");
    let m = mats(&mut sc, &rec);
    let mut g = Rng::new(o.f("seed", 4.0) as u64, 8);
    let eye = V(0.0, -7600.0, 0.0);
    let mut at: Vec<(f32, f32, f32, f32)> = vec![
        (-2600.0, -3400.0, 0.62, 1.0),
        (3300.0, 300.0, 0.55, 0.92),
        (-3900.0, 5200.0, 0.50, 1.12),
        (1500.0, 9000.0, 0.6, 1.2),
    ];
    let mut tries = 0;
    while at.len() < o.f("n", 30.0) as usize && tries < 5000 {
        tries += 1;
        let q = 9000.0 + 46_000.0 * g.u().powf(0.8);
        let a = g.r(0.12 * PI, 0.88 * PI);
        let (x, y) = (q * a.cos() * 1.1, -7600.0 + q * a.sin());
        let size = g.r(0.45, 1.25);
        let lane = (x - 0.10 * (y + 7600.0)).abs();
        if lane < 1700.0 || at.iter().any(|t| ((t.0 - x).powi(2) + (t.1 - y).powi(2)).sqrt() < 3300.0 * (size + t.3)) {
            continue;
        }
        at.push((x, y, if g.u() < 0.2 { g.r(0.2, 0.4) } else { g.r(0.45, 0.72) }, size))
    }
    let bz: Vec<f32> = at.iter().map(|t| bed.soil(t.0, t.1)).collect();
    let fine = o.f("fine", 9.0);
    let jobs: Vec<_> = at.iter().enumerate().collect();
    let mut st: Vec<Stand> = vec![];
    for (b, t, z) in par(jobs, |(i, t)| {
        let d = ((t.0 - eye.0).powi(2) + (t.1 - eye.1).powi(2)).sqrt();
        (
            build(
                &rec,
                m,
                One { seed: 60 + i as u64, age: t.2, size: t.3, fine: (d * 0.0011).clamp(fine, 40.0), ..One::default() },
            )
            .0,
            *t,
            bz[i],
        )
    }) {
        sc.once(b, M::at(V(t.0, t.1, z)));
        st.push((t.0, t.1, 560.0 * t.3))
    }
    let sh: Vec<u32> = (0..6)
        .map(|_| {
            let l = moss(&mut g, true, p.moss);
            sc.add(l)
        })
        .collect();
    for t in at.iter().take(6) {
        for _ in 0..6000 {
            let a = g.r(0.0, TAU);
            let h = 900.0 * g.u().powi(2);
            let r = 520.0 * t.3 * (1.0 + 0.9 * (-(h / 500.0)).exp());
            let c = V(t.0 + r * a.cos(), t.1 + r * a.sin(), bed.soil(t.0, t.1) + h - 40.0);
            sc.put(sh[(g.n() % 6) as usize], M::stand(c, V(a.cos(), a.sin(), 0.6), g.r(0.0, TAU), g.r(1.5, 3.0)), g.r(0.5, 1.4))
        }
    }
    let small = {
        let mut r = earth::kind("honey");
        r.name = "cousin";
        r
    };
    let sm = mats(&mut sc, &small);
    let mut jobs = vec![];
    for (cx, cy, k) in [(-900.0, -5200.0, 16usize), (1250.0, -4300.0, 12), (-300.0, -2300.0, 14), (1900.0, -1500.0, 14)] {
        for (i, (b, push, age, size)) in cluster(&mut g, k, 60.0, &small, V::default(), 0.8).into_iter().enumerate() {
            let (x, y) = (cx + b.0 * 2.0, cy + b.1 * 2.0);
            jobs.push((
                One {
                    seed: i as u64 + (cx + 9999.0) as u64,
                    age,
                    size: size * 1.7,
                    fine: 0.9,
                    push: push * 1.7,
                    ..One::default()
                },
                V(x, y, bed.soil(x, y)),
            ))
        }
    }
    for (b, a) in par(jobs, |(one, a)| (build(&small, sm, one).0, a)) {
        st.push((a.0, a.1, 10.0));
        sc.once(b, M::at(a));
    }
    let eye = V(eye.0, eye.1, bed.soil(eye.0, eye.1) + o.f("eye", 1550.0));
    let to = V(o.f("tx", 700.0), 0.0, eye.2 + o.f("tz", 2300.0));
    let mid = V(0.0, -4300.0, bed.soil(0.0, -4300.0));
    let sharp = V(0.0, -2500.0, eye.2);
    floor(&mut sc, &p, &mut bed, &f, &st, eye, mid);
    Ok(View { sc, sky, cam: Cam { eye, to, lens_mm: o.f("lens", 19.0), stop: 8.0, sharp, roll: 0.0 }, cloud: None })
}
