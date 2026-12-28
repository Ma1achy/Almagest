pub fn cluster(g: &mut Rng, n: usize, foot: f32, rec: &Rec, away: V, o_pack: f32) -> Vec<(V, V, f32, f32)> {
    let mut a: Vec<(V, V, f32, f32)> = (0..n)
        .map(|_| {
            let q = foot * g.u().sqrt();
            let t = g.r(0.0, TAU);
            let b = V(q * t.cos(), q * t.sin(), 0.0);
            let size = g.r(0.55, 1.12);
            let age = (0.46 + 0.13 * g.g() - if size < 0.75 { 0.12 } else { 0.0 }).clamp(0.12, 0.68);
            (b, b * 1.3 + away * g.r(0.0, 22.0), age, size)
        })
        .collect();
    let rad = |x: &(V, V, f32, f32)| {
        let k = growth(rec, x.2);
        let w = (k.3.abs() * 0.6).to_radians();
        rec.r * k.0 * x.3 * (w.sin() / w.max(0.05)).clamp(0.3, 1.0)
    };
    let high = |x: &(V, V, f32, f32)| rec.h * growth(rec, x.2).1 * x.3;
    for _ in 0..160 {
        for i in 0..n {
            for j in 0..i {
                let d = a[i].1 - a[j].1;
                let l = V(d.0, d.1, 0.0).len().max(0.1);
                let hz = (high(&a[i]) - high(&a[j])).abs();
                let want = (rad(&a[i]) + rad(&a[j])) * smooth(34.0, 6.0, hz).max(0.35) * o_pack;
                if l < want {
                    let p = V(d.0, d.1, 0.0) * ((want - l) / l * 0.25);
                    a[i].1 += p;
                    a[j].1 = a[j].1 - p
                }
            }
        }
    }
    a.into_iter().map(|(b, c, x, s)| (b, c - b, x, s)).collect()
}
fn tuft(o: &Opt) -> View {
    let mut sc = Scene::default();
    let p = Pal::new(&mut sc, 0.7);
    let f = Floor {
        seed: 11,
        leaf: Leaf::Beech,
        moss: 0.60,
        leaves: 230.0,
        needles: 200.0,
        grass: 14.0,
        trees: 60,
        autumn: 0.6,
        white: false,
        near: 380.0,
        ..Floor::default()
    };
    let r = 170.0;
    let sky = {
        let mut s = Sky::new(o.f("sunel", 34.0), o.f("sunaz", 126.0), 0.14, 0.10, 1.0);
        s.mist = o.f("mist", 0.9e-5);
        s
    };
    let mut bed = Bed::new(4.4, 900.0, 2.0, 1.0, f.hill, Box::new(|_, _| 0.0));
    let mut g = Rng::new(o.f("seed", 2.0) as u64, 4);
    let sy = r + 26.0;
    let see = -PI * 0.5;
    let (t, at) = trunk(&p, &mut g, r, 190.0, 0.5, see, 7.0, 0.30, true);
    let base = M::at(V(-20.0, sy, bed.soil(0.0, sy) - 6.0));
    let sh: Vec<u32> = (0..30)
        .map(|i| {
            let l = moss(&mut g, i % 5 == 0, p.moss);
            sc.add(l)
        })
        .collect();
    for _ in 0..60_000 {
        let phi = see + g.r(-2.2, 2.2);
        let z = g.r(-10.0, 200.0);
        let w =
            smooth(0.05, 0.25, fbm(V(phi.cos() * r, phi.sin() * r, z) * 0.013 + V::all(1.0), 4) + 0.6 * (-z / 60.0).exp() - 0.05);
        if g.u() > w {
            continue;
        }
        let (q, n) = at(phi, z);
        let up = (n + UP * 0.6 + V(g.g(), g.g(), g.g()) * 0.25).unit();
        sc.put(sh[(g.n() % 30) as usize], M::stand(base.p(q - n * 1.5), up, g.r(0.0, TAU), g.r(0.28, 0.75)), g.r(0.5, 1.8))
    }
    sc.once(t, base);
    let rec = earth::kind("honey");
    let m = mats(&mut sc, &rec);
    let mut st = vec![(base.o.0, base.o.1, r + 12.0)];
    let mut gg = Rng::new(5, 5);
    let mut jobs = vec![];
    for (cx, cy, n, foot) in [(0.0, 0.0, o.f("n", 26.0) as usize, 24.0), (105.0, 25.0, 6, 12.0), (-120.0, 40.0, 4, 9.0)] {
        for (i, (b, push, age, size)) in cluster(&mut g, n, foot, &rec, V(0.0, -1.0, 0.0), 0.74).into_iter().enumerate() {
            let (x, y) = (cx + b.0, cy + b.1);
            let at = M::at(V(x, y, bed.soil(x, y) + 2.0));
            jobs.push((
                One { seed: 100 * (n as u64) + i as u64, age, size, fine: o.f("fine", 0.18), push, ..One::default() },
                at,
                x,
                y,
            ))
        }
    }
    for (i, (me, at, x, y)) in par(jobs, |(one, at, x, y)| (build(&rec, m, one).0, at, x, y)).into_iter().enumerate() {
        guests(&mut sc, &p, &me, &at, &mut gg, 60, 14, if i % 6 == 0 { 1 } else { 0 }, 0.32);
        st.push((x, y, 7.0));
        let k = sc.add(me);
        sc.put(k, at, gg.r(0.8, 1.25))
    }
    let z = bed.soil(0.0, 0.0);
    let to = V(o.f("tx", 4.0), 0.0, z + o.f("tz", 66.0));
    let d = o.f("dist", 430.0);
    let el = o.f("up", 14.0).to_radians();
    let eye = to + V(o.f("ex", 30.0), -d * el.cos(), d * el.sin());
    let sharp = V(0.0, -o.f("front", 38.0), z + 80.0);
    floor(&mut sc, &p, &mut bed, &f, &st, eye, to);
    wood(&mut sc, &p, &bed, &f, &sky, eye, to, o.f("gap", 420.0));
    View { sc, sky, cam: Cam { eye, to, lens_mm: o.f("lens", 60.0), stop: o.f("stop", 11.0), sharp, roll: 0.0 }, cloud: None }
}
