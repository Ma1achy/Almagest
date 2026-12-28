fn people(s: &mut Scene, heads: &[(usize, V)], eye: V, look: V, d: f32, t: f32, r: &mut Rng, k: &Args) {
    let names = ["daisy", "knapweed", "buttercup", "clover"];
    let reach = if d > 20.0 {
        40.0
    } else if d > 3.0 {
        14.0
    } else {
        6.0
    };
    let spot = life::Spot {
        t: 21.0,
        sun: 0.7,
        wind: 0.8,
        hour: 19.2,
        high: 11.0,
        flowers: &[("daisy", 5.0), ("knapweed", 6.0), ("buttercup", 9.0), ("clover", 6.0)],
        water: 14.0,
        damp: 0.5,
        ..life::Spot::mild()
    };
    let grain = |dist: f32| (dist / 1000.0 * 0.05).max(0.03);
    let near = grain(d * 1000.0);
    let up = |a: f32, b: f32| -> Vec<WingPose> {
        (0..6).map(|i| WingPose { up: lerp(a, b, i as f32 / 5.0), sweep: 8.0, twist: 6.0 }).collect()
    };
    let mut fly: std::collections::HashMap<&str, Vec<Doll>> = Default::default();
    let mut sit: std::collections::HashMap<&str, Vec<Doll>> = Default::default();
    let mut n = [0usize; 16];
    let mut cells: Vec<(i32, i32)> = vec![];
    let q = reach as i32;
    for i in -q..q {
        for j in -q..q {
            cells.push((i, j));
        }
    }
    let (oy, view) = (
        if d > 20.0 {
            -30.0
        } else if d > 3.0 {
            -2.0
        } else {
            1.0
        },
        (look - eye).unit(),
    );
    for (i, j) in cells {
        let mid = V((i as f32 + 0.5) * 1000.0, ((j as f32 + 0.5) + oy) * 1000.0, 400.0);
        let q = mid - eye;
        if q.unit().dot(view) < 0.80 {
            continue;
        }
        let far = q.len();
        for o in life::cell(k.n("world", 5.0) as u64, i, j, &spot) {
            let kd = &life::KINDS[o.kind];
            let len = build::read(kd.record).n("length", 10.0);
            if len / far * 1600.0 / (2.0 * 0.32) < 0.35 {
                continue;
            }
            if matches!(kd.name, "ant" | "millipede" | "snail" | "garden spider") && far > 2500.0 {
                continue;
            }
            let e = grain(far).max(len / 260.0).max(near);
            let mut u = Rng::new(o.seed, 5);
            let ground = V(o.x * 1000.0, (o.y + oy) * 1000.0, 0.0);
            let air = match kd.name {
                "midge" | "mayfly" => true,
                "bumblebee" => u.u() < 0.5,
                "darter" => u.u() < 0.6,
                "peacock" | "brimstone" => u.u() < 0.45,
                _ => false,
            };
            n[o.kind] += 1;
            if air {
                let v = fly.entry(kd.record).or_insert_with(|| {
                    let hz = match kd.record {
                        "bumblebee" => (110.0, true),
                        "midge" => (90.0, true),
                        "dragonfly" => (70.0, true),
                        "mayfly" => (60.0, false),
                        _ => (110.0, false),
                    };
                    (0..4)
                        .map(|q| {
                            let a = q as f32 * 1.6;
                            let c = |a: f32| 14.0 + 0.5 * hz.0 * a.cos();
                            let w = if hz.1 {
                                (0..10)
                                    .map(|i| WingPose {
                                        up: c(i as f32 / 10.0 * 6.2832),
                                        sweep: 6.0,
                                        twist: 14.0 * (i as f32 / 10.0 * 6.2832).sin(),
                                    })
                                    .collect()
                            } else {
                                up(c(a), c(a + 0.35))
                            };
                            doll(s, kd.record, 60 + q, e, &[("fore", w.clone()), ("hind", w)], &[])
                        })
                        .collect()
                });
                let dl = v[(u.u() * 4.0) as usize % 4].clone();
                let p = if kd.name == "midge" {
                    let c = V((o.x / 7.0).round() * 7000.0 + 1200.0, ((o.y + oy) / 9.0).round() * 9000.0 + 700.0, 1500.0);
                    c + motion::midge(3, (o.seed % 4000) as usize, 260, t) * 1.5
                } else {
                    let hi = match kd.name {
                        "darter" => 900.0,
                        "mayfly" => 1500.0,
                        _ => 520.0,
                    };
                    ground + V(0.0, 0.0, hi * u.r(0.7, 1.5)) + motion::drift(o.seed as f32 % 997.0, t * 0.5) * 350.0
                };
                let yaw = u.u() * 6.28;
                seat(s, &dl, &M::at(p).by(&M::turn(Z, yaw)).by(&M::turn(Y, -0.2)).by(&M::turn(X, 0.3 * u.g())), 1.0);
            } else {
                let v = sit.entry(kd.record).or_insert_with(|| {
                    (0..3)
                        .map(|q| {
                            let w: Vec<(&str, Vec<WingPose>)> = match kd.record {
                                "peacock" | "brimstone" => {
                                    let a = [12.0, 76.0, 40.0][q as usize];
                                    vec![
                                        ("fore", vec![WingPose { up: a, sweep: 18.0, twist: 2.0 }]),
                                        ("hind", vec![WingPose { up: a * 0.95, sweep: 0.0, twist: 0.0 }]),
                                    ]
                                }
                                _ => vec![],
                            };
                            doll(s, kd.record, 80 + q, e, &w, &[])
                        })
                        .collect()
                });
                let dl = v[(u.u() * 3.0) as usize % 3].clone();
                let stand = build::read(kd.record).n("stand", len * 0.2);
                let on = kd.host(&spot, u.u()).and_then(|h| {
                    let i = names.iter().position(|n| *n == h)?;
                    heads
                        .iter()
                        .filter(|(t, _)| *t == i)
                        .min_by(|a, b| {
                            (V(a.1 .0, a.1 .1, 0.0) - ground).len().total_cmp(&(V(b.1 .0, b.1 .1, 0.0) - ground).len())
                        })
                        .map(|h| (h.1, i))
                });
                let p = match on {
                    Some((p, i)) => p + Z * (stand + [2.0, 24.0, 6.0, 12.0][i]),
                    None => {
                        ground
                            + Z * (stand
                                + if kd.name == "grasshopper" {
                                    u.r(60.0, 230.0)
                                } else if kd.name == "garden spider" {
                                    260.0
                                } else {
                                    6.0
                                })
                    }
                };
                seat(
                    s,
                    &dl,
                    &M::at(p).by(&M::turn(Z, u.u() * 6.28)).by(&M::turn(Y, 0.3 * u.g())).by(&M::turn(X, 0.25 * u.g())),
                    1.0,
                );
            }
        }
    }
    let _ = r;
    let l: Vec<String> = life::KINDS.iter().zip(n).filter(|(_, n)| *n > 0).map(|(k, n)| format!("{} {}", n, k.name)).collect();
}
