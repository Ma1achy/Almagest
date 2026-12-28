fn agaric(o: &Opt) -> View {
    let mut sc = Scene::default();
    let damp = 0.6;
    let p = Pal::new(&mut sc, damp);
    let f = Floor {
        seed: o.f("ground", 3.0) as u64,
        moss: 0.52,
        leaves: 330.0,
        autumn: 0.6,
        grass: 30.0,
        needles: 1500.0,
        ..Floor::default()
    };
    let mut bed = Bed::new(f.seed as f32 * 7.7, 900.0, 2.0, 1.0, f.hill, Box::new(|_, _| 0.0));
    let sky = {
        let mut s = Sky::new(o.f("sunel", 17.0), o.f("sunaz", -52.0), 0.14, 0.0, 1.0);
        s.mist = o.f("mist", 0.9e-5);
        s
    };
    let rec = earth::kind("fly-agaric");
    let m = mats(&mut sc, &rec);
    let mut g = Rng::new(8, 1);
    let mut st = vec![];
    for (i, (x, y, age, size)) in
        [(0.0f32, 0.0f32, 0.50f32, 1.0f32), (88.0, 34.0, 0.33, 0.78), (-70.0, 55.0, 0.10, 0.85)].iter().enumerate()
    {
        let days = o.f("day", -1.0);
        let age = &if days >= 0.0 { (0.07 + days * 0.062 - [0.0, 0.17, 0.27][i]).max(0.04) } else { *age };
        let at = M::stand(V(*x, *y, bed.soil(*x, *y)), UP, g.r(0.0, TAU), 1.0);
        let (b, _) = build(
            &rec,
            m,
            One {
                seed: o.f("seed", 4.0) as u64 + 10 * i as u64,
                age: *age,
                size: *size,
                fine: o.f("fine", 0.22),
                ..One::default()
            },
        );
        if days < 0.0 {
            guests(&mut sc, &p, &b, &at, &mut g, o.f("dew", 260.0) as usize, 90, 2, 0.42);
        }
        st.push((*x, *y, rec.sr * size * 1.5));
        let k = sc.add(b);
        sc.put(k, at, 1.0)
    }
    if o.f("back", 0.0) > 0.0 {
        let (t, _) = trunk(&p, &mut g, 560.0, 5000.0, 4.0, -PI * 0.5, 14.0, 0.0, false);
        let (x, y) = (620.0, 2300.0);
        sc.once(t, M::at(V(x, y, bed.soil(x, y))));
        st.push((x, y, 640.0))
    }
    let z = bed.soil(0.0, 0.0);
    let to = V(o.f("tx", 14.0), 0.0, z + o.f("tz", 72.0));
    let d = o.f("dist", 455.0);
    let el = o.f("up", 6.0).to_radians();
    let eye = to + V(o.f("ex", 0.0), -d * el.cos(), d * el.sin());
    let sharp = V(0.0, -o.f("front", 40.0), z + 118.0);
    floor(&mut sc, &p, &mut bed, &f, &st, eye, to);
    wood(&mut sc, &p, &bed, &f, &sky, eye, to, o.f("gap", 420.0));
    View { sc, sky, cam: Cam { eye, to, lens_mm: o.f("lens", 60.0), stop: o.f("stop", 11.0), sharp, roll: 0.0 }, cloud: None }
}
