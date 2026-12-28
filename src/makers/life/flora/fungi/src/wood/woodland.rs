fn live_trunk(p: &Pal, g: &mut Rng, sort: &str, r: f32, k: f32) -> Mesh {
    let mut m = Mesh::default();
    let sd = g.r(0.0, 99.0);
    let white = sort == "birch";
    let deep = match sort {
        "beech" => 0.8,
        "spruce" => 4.0,
        "pine" => 11.0,
        _ => 8.0,
    };
    let b = V(g.g(), g.g(), 0.0) * 200.0;
    let top = 13_000.0;
    tube(
        &mut m,
        (1300.0 * k) as usize,
        (260.0 * k) as usize,
        if white { p.birch } else { p.bark },
        |t| V(0.0, 0.0, -150.0 + top * t * t) + b * (t * (1.0 - t) * 3.0),
        |t, a| {
            let z = top * t * t;
            let foot = (-z / (r * 1.4)).exp();
            r * (1.0 - 0.6 * t * t) * (1.0 + foot * (0.35 + 0.8 * noise(V(a.cos() * 1.9, a.sin() * 1.9, sd)).max(0.0)))
                + if white {
                    1.6 * noise(V(a.cos() * 5.0, a.sin() * 5.0, z * 0.02 + sd))
                        + bark(a * r, z, sd, 9.0).0 * smooth(700.0, 60.0, z)
                } else {
                    bark(a * r, z, sd, deep).0
                }
        },
        |t, a, _| {
            let z = top * t * t;
            if white {
                let k = noise(V(a.cos() * 1.6, a.sin() * 1.6, z * 0.021 + sd))
                    + 0.5 * noise(V(a.cos() * 4.0, a.sin() * 4.0, z * 0.07 + sd));
                let low = smooth(800.0, 60.0, z + 300.0 * noise(V(a.cos() * 2.0, a.sin() * 2.0, sd)));
                [0.25 + 0.4 * sat(noise(V(a.cos(), a.sin(), z * 0.004))), smooth(0.40, 0.55, k + 0.7 * low), 0.0, 0.0]
            } else {
                let (_, pl) = bark(a * r, z, sd, deep);
                [0.5 * (1.0 - pl) + 0.3 * sat(noise(V(a.cos() * 3.0, a.sin() * 3.0, z * 0.004))), 0.5 * (1.0 - pl), 0.0, 0.0]
            }
        },
    );
    m
}
fn found(o: &Opt) -> View {
    use crate::place;
    let mut sc = Scene::default();
    let p = Pal::new(&mut sc, 0.65);
    let seed = o.f("plot", 5.0) as u64;
    let mut f = Floor {
        seed,
        leaf: Leaf::Birch,
        moss: 0.60,
        leaves: o.f("leaves", 560.0),
        needles: 700.0,
        crumbs: 1500.0,
        twigs: 30.0,
        grass: 9.0,
        trees: 90,
        autumn: 0.5,
        white: false,
        near: o.f("near", 950.0),
        from: 13_500.0,
        shrubs: 2.2,
        ..Floor::default()
    };
    let hill = 420.0;
    f.hill = hill;
    let half = 13_000.0;
    let sd = seed as f32 * 3.3;
    let land = Bed::new(sd, 4.0, 2.0, 1.0, hill, Box::new(|_, _| 0.0));
    let mut plot = place::Plot {
        half,
        site: place::site(place::clim(7.5, 9.0, 820.0, 560.0, 0.80, 0.15, 9.0, 0.3), 55.0),
        rock: rules::rock::Rock::named("granite"),
        month: o.f("month", 9.3),
        rain: o.f("rain", 1.4),
        trees: place::grove(&[("birch", 1.2), ("spruce", 0.8), ("beech", 0.5)], half, 2900.0, seed),
        h: Box::new(move |x, y| land.soil(x, y)),
        seed,
    };
    let ns = place::all();
    let all = place::fruit(&plot, &ns);
    let mut g = Rng::new(seed, 2);
    let mut n: HashMap<&str, usize> = HashMap::new();
    for q in &all {
        *n.entry(&q.kind).or_default() += 1
    }
    println!("found in {:.0} m2: {n:?}", (2.0 * half * 1e-3).powi(2));
    let mut best = (0.0, V::default(), 0.0f32);
    for _ in 0..4000 {
        let (x, y, a) = (g.r(-half, half) * 0.7, g.r(-half, half) * 0.7, g.r(0.0, TAU));
        if plot.trees.iter().any(|t| {
            let d = V(t.x - x, t.y - y, 0.0);
            let l = d.len();
            l < 700.0 || (l < 3200.0 && t.high > 1000.0 && t.lie.is_none() && (d.0 * a.cos() + d.1 * a.sin()) / l > 0.95)
        }) {
            continue;
        }
        let mut s = 0.0;
        let mut sorts: HashMap<&str, f32> = HashMap::new();
        for q in &all {
            let d = V(q.x - x, q.y - y, 0.0);
            let l = d.len();
            if (900.0..3400.0).contains(&l) && (d.0 * a.cos() + d.1 * a.sin()) / l > 0.86 && q.z - (plot.h)(x, y) < 1500.0 {
                *sorts.entry(&q.kind).or_default() +=
                    if q.kind == "fly-agaric" || q.kind == "cep" { 1.0 } else { 0.25 } * 1500.0 / l
            }
        }
        for v in sorts.values() {
            s += v.min(3.0)
        }
        if s > best.0 {
            best = (s, V(x, y, 0.0), a)
        }
    }
    let (eye0, az) = (best.1, best.2);
    println!("view worth {:.1}", best.0);
    let eye = V(eye0.0, eye0.1, (plot.h)(eye0.0, eye0.1) + o.f("eye", 700.0));
    let dv = V(az.cos(), az.sin(), 0.0);
    let far = o.f("far", 1900.0);
    let to2 = eye0 + dv * far;
    let to = V(to2.0, to2.1, (plot.h)(to2.0, to2.1) + o.f("tz", 170.0));
    let sun_az = (dv.0.atan2(dv.1)).to_degrees() + o.f("sunside", 38.0);
    let sky = {
        let mut s = Sky::new(o.f("sunel", 24.0), sun_az, 0.16, 0.0, 1.0);
        s.mist = o.f("mist", 0.8e-5);
        s
    };
    let mut bed = Bed::new(sd, 1900.0, 4.0, 1.0, hill, Box::new(|_, _| 0.0));
    let _ = to2;
    let mut st: Vec<Stand> = vec![];
    let _ = &mut plot;
    let near: Vec<place::Found> = all
        .into_iter()
        .filter(|q| {
            let d = V(q.x - eye.0, q.y - eye.1, 0.0);
            d.len() < 9000.0 && d.dot(dv) > 0.0
        })
        .collect();
    for t in &plot.trees {
        let b = V(t.x, t.y, (plot.h)(t.x, t.y));
        if t.lie.is_none() {
            st.push((t.x, t.y, t.r * 1.3))
        }
        let see = (eye.1 - t.y).atan2(eye.0 - t.x);
        let d = V(t.x - eye.0, t.y - eye.1, 0.0).len();
        if t.rot < 0.0 {
            let m = live_trunk(&p, &mut g, t.sort, t.r, (3000.0 / d).clamp(0.22, 1.0));
            sc.once(m, M::at(b));
            let sp: Vec<u32> = (0..2)
                .map(|_| {
                    let u = g.u();
                    let l = spray(
                        &mut g,
                        if t.sort == "beech" { Leaf::Beech } else { Leaf::Birch },
                        260,
                        if t.sort == "spruce" {
                            p.fresh
                        } else if u < 0.5 {
                            p.leaf
                        } else {
                            p.fresh
                        },
                        p.bark,
                        0.5,
                    );
                    sc.add(l)
                })
                .collect();
            for _ in 0..(110.0 * o.f("crown", 0.9)) as usize {
                let z = g.r(3200.0, 12_500.0);
                let r = 2300.0 * g.u().sqrt() * (1.0 - z / 16_000.0);
                let a = g.r(0.0, TAU);
                let c = b + V(r * a.cos(), r * a.sin(), z);
                let q = c - to;
                let s = q.dot(sky.sun);
                if s > 0.0 && (q - sky.sun * s).len() < o.f("gap", 700.0) {
                    continue;
                }
                sc.put(
                    sp[(g.n() % 2) as usize],
                    M::stand(c, V(g.g() * 0.35, g.g() * 0.35, 1.0), g.r(0.0, TAU), g.r(0.9, 1.6)),
                    g.r(0.6, 1.4),
                )
            }
        } else if let Some(l) = t.lie {
            let (m, _) = trunk(&p, &mut g, t.r, t.high, if d < 6000.0 { 2.0 } else { 6.0 }, 0.0, 5.0, t.rot * 0.7, true);
            let z = V(l.cos(), l.sin(), 0.0);
            let x = UP;
            let y = z.cross(x);
            sc.once(m, M { x, y, z, o: b + UP * (t.r * 0.72) });
            let sh: Vec<u32> = (0..4)
                .map(|_| {
                    let l = moss(&mut g, true, p.moss);
                    sc.add(l)
                })
                .collect();
            for _ in 0..(t.high * 6.0 * t.rot) as usize {
                let q = g.u() * t.high;
                let u = g.g() * 0.6;
                let n = UP * u.cos() + y * u.sin();
                let c = b + z * q + UP * (t.r * 0.72) + n * (t.r + 1.0);
                if fbm(c * 0.004, 3) < 0.05 {
                    continue;
                }
                sc.put(sh[(g.n() % 4) as usize], M::stand(c, n, g.r(0.0, TAU), g.r(0.8, 1.3)), g.r(0.6, 1.4))
            }
            let k = (t.high / (t.r * 1.2)) as usize;
            for i in 0..k {
                let q = z * (t.high * i as f32 / k as f32);
                st.push((t.x + q.0, t.y + q.1, t.r * 1.0))
            }
        } else {
            let (m, _) = trunk(&p, &mut g, t.r, t.high, if d < 4000.0 { 1.6 } else { 7.0 }, see, 6.5, t.rot * 0.7, true);
            sc.once(m, M::at(b));
        }
    }
    let mut ms: HashMap<String, (Rec, Mats)> = HashMap::new();
    for q in &near {
        if !ms.contains_key(&q.kind) {
            let r = earth::kind(&q.kind);
            let m = mats(&mut sc, &r);
            ms.insert(q.kind.clone(), (r, m));
        }
        st.push((q.x, q.y, 9.0))
    }
    let ms = &ms;
    for (b, at) in par(near.iter().enumerate().collect(), |(i, q): (usize, &place::Found)| {
        let (r, m) = &ms[&q.kind];
        let d = (V(q.x, q.y, q.z) - eye).len();
        let mut out = q.out.unwrap_or(UP);
        if r.fan > 0.5 {
            out = V(out.0, out.1, 0.0).unit()
        }
        let sz = q.size;
        let b = build(
            r,
            *m,
            One { seed: seed * 977 + i as u64, age: q.age, size: sz, fine: (d * 0.00022).clamp(0.2, 1.6), push: q.push, out },
        )
        .0;
        let at = if let (Some(o), true) = (q.out, r.fan < 0.5) {
            M::stand(V(q.x, q.y, q.z) - o * 2.0, (o + UP * 1.4).unit(), 0.0, 1.0)
        } else {
            M::at(V(q.x, q.y, q.z) - q.out.unwrap_or(V::default()) * 3.0)
        };
        (b, at)
    }) {
        sc.once(b, at);
    }
    let shift = V(to.0, to.1, 0.0);
    let inner = Bed::new(sd, 4.0, 2.0, 1.0, hill, Box::new(|_, _| 0.0));
    let hz = move |x: f32, y: f32| inner.soil(x + shift.0, y + shift.1);
    let own = Bed::new(sd, 4.0, 2.0, 1.0, hill, Box::new(|_, _| 0.0));
    bed.more = std::sync::Arc::new(move |x, y| hz(x, y) - own.soil(x, y));
    for i in &mut sc.inst {
        i.m.o = i.m.o - shift;
        i.inv = i.m.inv()
    }
    let st: Vec<Stand> = st.iter().map(|s| (s.0 - shift.0, s.1 - shift.1, s.2)).collect();
    let (eye, to) = (eye - shift, to - shift);
    floor(&mut sc, &p, &mut bed, &f, &st, eye, to);
    wood(&mut sc, &p, &bed, &f, &sky, eye, to, 700.0);
    View { sc, sky, cam: Cam { eye, to, lens_mm: o.f("lens", 32.0), stop: o.f("stop", 5.6), sharp: to, roll: 0.0 }, cloud: None }
}
