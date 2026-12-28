fn imagined(o: &Opt) -> Result<View, Fault> {
    asked(o)?;
    let name = o.s("kind", "caller").to_string();
    let rec = alien::named(&name).ok_or(Fault::UnknownDesign)?;
    let mut sc = Scene::default();
    let p = Pal::new(&mut sc, 0.8);
    let mut g = Rng::new(o.f("seed", 3.0) as u64, 14);
    let k = name.as_str();
    let night = k == "caller";
    let big = k == "inn";
    let sky = {
        let mut s = Sky::new(
            o.f("sunel", if night { 38.0 } else { 22.0 }),
            o.f(
                "sunaz",
                match k {
                    "drifter" => 14.0,
                    "comber" => -100.0,
                    "inn" => -80.0,
                    _ => -65.0,
                },
            ),
            0.2,
            0.0,
            if night { 2.5e-6 } else { 1.0 },
        );
        s.mist = o.f(
            "mist",
            match k {
                "drifter" => 1.6e-5,
                "caller" => 2.0e-5,
                _ => 1.0e-5,
            },
        );
        s
    };
    let f = Floor {
        seed: 31,
        leaf: Leaf::Beech,
        moss: 0.6,
        leaves: if k == "comber" { 420.0 } else { 90.0 },
        needles: 100.0,
        grass: 9.0,
        trees: if k == "drifter" { 16 } else { 45 },
        autumn: 0.15,
        near: if big { 1100.0 } else { 480.0 },
        from: if big || k == "drifter" { 6000.0 } else { 1400.0 },
        shrubs: if big { 1.5 } else { 0.0 },
        hill: if k == "drifter" { 700.0 } else { 260.0 },
        ..Floor::default()
    };
    let stream = k == "copper-weir";
    let mut bed = Bed::new(
        77.0,
        if big { 1800.0 } else { 900.0 },
        if big { 4.0 } else { 2.0 },
        1.0,
        f.hill,
        if stream {
            Box::new(|x, y| -150.0 * smooth(420.0, 120.0, (x + 0.2 * y).abs()) + 0.22 * y)
        } else {
            Box::new(|_, _| 0.0)
        },
    );
    let m = mats(&mut sc, &rec);
    let mut st: Vec<Stand> = vec![];
    let z0 = bed.soil(0.0, 0.0);
    let mut jobs: Vec<(One, M)> = vec![];
    let fine = o.f(
        "fine",
        if big {
            3.5
        } else if k == "drifter" {
            5.0
        } else if k == "copper-weir" {
            0.8
        } else {
            0.35
        },
    );
    let (to, eye, lens, stop) = match k {
        "comber" => {
            for (i, (x, y, s, a)) in
                [(0.0, 0.0, 1.0, 0.0f32), (-210.0, 260.0, 0.7, 0.3), (260.0, 420.0, 0.8, -0.2)].iter().enumerate()
            {
                let z = bed.soil(*x, *y) + 38.0 * s;
                jobs.push((
                    One { seed: 5 + i as u64, age: 0.5, size: *s, fine, out: V(a.sin() - 0.35, -a.cos(), 0.0), ..One::default() },
                    M::at(V(*x, *y, z)),
                ));
                st.push((*x, *y - 40.0, 78.0 * s))
            }
            (V(-10.0, -40.0, z0 + 28.0), V(70.0, -440.0, z0 + 84.0), 55.0, 11.0)
        }
        "drifter" => {
            for (i, (x, y, z, s)) in [
                (-250.0, 0.0, 2300.0, 1.0f32),
                (1900.0, 2900.0, 3300.0, 0.8),
                (-2700.0, 4200.0, 2700.0, 1.1),
                (900.0, 7200.0, 4200.0, 1.0),
                (-900.0, 9500.0, 3600.0, 0.9),
                (3900.0, 9000.0, 2500.0, 0.8),
                (-5200.0, 11_000.0, 4600.0, 1.1),
                (300.0, 15_000.0, 5200.0, 1.0),
            ]
            .iter()
            .enumerate()
            {
                jobs.push((
                    One { seed: 9 + i as u64, age: 0.5, size: *s, fine: fine * (1.0 + *y * 3e-4), ..One::default() },
                    M::stand(V(*x, *y, z0 + z), V(0.06, 0.02, 1.0), 0.0, 1.0),
                ))
            }
            (V(250.0, 0.0, z0 + 2050.0), V(300.0, -4300.0, z0 + 1500.0), 40.0, 8.0)
        }
        "caller" => {
            let mut at: Vec<(f32, f32)> = vec![];
            let mut tries = 0;
            while at.len() < 34 && tries < 4000 {
                tries += 1;
                let (x, y) = (g.g() * 330.0, g.g().abs() * 700.0 - 60.0);
                if at.iter().any(|a| ((a.0 - x).powi(2) + (a.1 - y).powi(2)).sqrt() < 78.0) || (x.abs() < 150.0 && y < -30.0) {
                    continue;
                }
                at.push((x, y));
                jobs.push((
                    One {
                        seed: 200 + at.len() as u64,
                        age: [0.5, 0.45, 0.55, 0.25, 0.8][at.len() % 5],
                        size: g.r(0.6, 1.2),
                        fine: 0.5,
                        ..One::default()
                    },
                    M::at(V(x, y, bed.soil(x, y))),
                ));
                st.push((x, y, 7.0))
            }
            (V(0.0, 120.0, z0 + 165.0), V(30.0, -620.0, z0 + 300.0), 40.0, 4.0)
        }
        "copper-weir" => {
            for i in 0..26 {
                let y = -260.0 + 62.0 * (i / 2) as f32 + g.r(-12.0, 12.0);
                let x = -0.2 * y + if i % 2 == 0 { -1.0 } else { 1.0 } * g.r(40.0, 170.0);
                let z = bed.soil(x, y) + g.r(20.0, 52.0);
                jobs.push((
                    One {
                        seed: 40 + i as u64,
                        age: g.r(0.45, 0.6),
                        size: g.r(0.55, 1.15),
                        fine: 0.55,
                        out: V(g.r(-0.5, 0.5), -1.0, 0.0),
                        ..One::default()
                    },
                    M::at(V(x, y, z)),
                ));
                st.push((x, y - 60.0, 140.0))
            }
            let w = sc.mat(Mat { kind: Kind::Water, ..Mat::solid([0.0; 5], 0.0) });
            for i in 0..13 {
                let y = -230.0 + 62.0 * i as f32;
                let z = bed.soil(-0.2 * y, y) + 26.0;
                let mut q = Mesh::default();
                q.grid(50, 90, false, false, w, |a, b| {
                    let (u, v) = (b as f32 / 89.0 - 0.5, a as f32 / 49.0);
                    let (x, yy) = (-0.2 * y + u * 640.0, y + v * 66.0);
                    (
                        V(
                            x,
                            yy,
                            z + 0.5 * noise(V(x * 0.05, yy * 0.05, i as f32)) + 0.25 * noise(V(x * 0.17, yy * 0.17, i as f32)),
                        ),
                        [0.0; 4],
                    )
                });
                sc.once(q, M::ID);
            }
            (V(0.0, 60.0, z0 - 40.0), V(120.0, -760.0, z0 + 260.0), 42.0, 11.0)
        }
        _ => {
            for (i, (x, y, s)) in [
                (0.0, 0.0, 1.0f32),
                (-1700.0, 1500.0, 0.8),
                (2300.0, 2600.0, 1.15),
                (-600.0, 4600.0, 0.95),
                (1300.0, 6500.0, 1.2),
            ]
            .iter()
            .enumerate()
            {
                jobs.push((
                    One { seed: 77 + i as u64, age: 0.55, size: *s, fine: fine * (1.0 + *y * 3e-4), ..One::default() },
                    M::at(V(*x, *y, bed.soil(*x, *y))),
                ));
                st.push((*x, *y, 260.0 * s))
            }
            (V(150.0, 0.0, z0 + 1080.0), V(700.0, -4100.0, z0 + 1300.0), 38.0, 8.0)
        }
    };
    if night {
        let l = o.f("light", 0.22);
        let b = [0.0, 0.55, 1.0, 0.05, 0.0].map(|x: f32| x * l);
        sc.mats[m.cap as usize].glow = b;
    }
    for (b, a, age) in par(jobs, |(one, a)| (build(&rec, m, one).0, a, one.age)) {
        sc.once(b, a);
        sc.inst.last_mut().expect("once just appended this instance").lamp =
            smooth(0.38, 0.46, age) * smooth(0.72, 0.6, age) + 0.02;
    }
    let mid = if k == "drifter" {
        V(200.0, -2300.0, 0.0)
    } else if big {
        V(200.0, -1700.0, 0.0)
    } else {
        V(to.0, to.1 - 60.0, to.2)
    };
    if stream {
        bed.rough = 1.6
    }
    floor(&mut sc, &p, &mut bed, &f, &st, eye, mid);
    wood(&mut sc, &p, &bed, &f, &sky, eye, to, 900.0);
    Ok(View {
        sc,
        sky,
        cam: Cam { eye, to: V(to.0, to.1, to.2 + o.f("tz", 0.0)), lens_mm: o.f("lens", lens), stop, sharp: to, roll: 0.0 },
        cloud: None,
    })
}
