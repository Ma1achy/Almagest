pub fn try_stage(name: &str, k: &Args) -> Result<Staged, crate::RequestFault> {
    let mut far = Scene::default();
    let fk = host::skins(&mut far);
    let mut mead: Option<(host::Mead, V)> = None;
    let mut s = Scene::default();
    if k.n("bee", 0.0) > 0.0 {
        s.band = Some(Band::Bee);
    }
    if k.n("near", 0.0) > 0.0 {
        s.band = Some(Band::Near);
    }
    let sk = host::skins(&mut s);
    let mut v = View { spp: 32, ..View::default() };
    let mut light = Light { az: 60.0, el: 18.0, haze: 0.16, cloud: 0.2, ..HOME };
    let mut r = Rng::new(3, 9);
    let quick = k.n("quick", 0.0) > 0.0;
    match name {
        "bee" => {
            let top = V(0.0, 0.0, 560.0);
            let mut g = Geo::default();
            host::dandelion(&mut g, &sk, 4);
            let mut w = Geo::default();
            w.add(&g, &M::at(top).by(&M::turn(V(1.0, 0.3, 0.0), 0.16)));
            let st = [V(16.0, 10.0, 0.0), V(6.0, 3.0, 300.0), V(-1.0, 0.0, 500.0), top + Z * 0.5];
            host::stem(&mut w, &sk, &st, 1.15, V(1.0, 1.0, 0.9));
            host::down(&mut w, &sk, &st, 1.15, 2600, 0.7, &mut r);
            let m = M::look(V(-3.0, 0.0, 505.0), V(-0.8, -0.35, 0.75), Z);
            host::leaf(&mut w, &sk, &m, 46.0, 6.0, 3.0, 0.5);
            let mut on = Scene::default();
            let id = on.model(w.clone());
            on.put(id, M::ONE);
            on.seal();
            let id = s.model(w);
            s.put(id, M::ONE);
            let place = M::at(top + V(-1.5, -2.0, 15.2)).by(&M::turn(Z, -0.42)).by(&M::turn(Y, 0.16)).by(&M::turn(X, 0.14));
            let mut p = Pose::new(place, 5);
            p.error_mm = 0.016;
            p.worn = 0.35;
            p.dust = 0.35;
            let p = p
                .turn("head", [-12.0, 6.0, 0.0])
                .turn("abdomen", [4.0, 20.0, 0.0])
                .turn("tongue", [-14.0, 0.0, 0.0])
                .wing("fore", 24.0, -48.0, 10.0)
                .wing("hind", 19.0, -46.0, 8.0);
            animal(&mut s, "bumblebee", p, Some(&on), k);
            mead = Some((host::Mead { far: 4200.0, tall: 330.0, much: 0.42, flowers: [6.0, 4.0, 10.0, 5.0], seed: 3 }, top));
            v.look = top + V(1.0, -2.0, 12.5);
            v.eye = top + V(38.0, -132.0, 38.0);
            lens(&mut v, 36.0, 15.0, k);
            light = Light { az: -28.0, el: 27.0, haze: 0.15, cloud: 0.25, ..HOME };
        }
        "chafer" => {
            let top = V(0.0, 0.0, 900.0);
            let tilt = M::at(top).by(&M::turn(V(1.0, 0.2, 0.0), 0.42));
            let mut g = Geo::default();
            host::rose(&mut g, &sk, 6);
            let mut w = Geo::default();
            w.add(&g, &tilt);
            let q = |a: V| tilt.pt(a);
            host::stem(
                &mut w,
                &sk,
                &[q(V(30.0, 40.0, -90.0)), q(V(8.0, 10.0, -40.0)), q(V(0.0, 0.0, -7.0)), q(V(0.0, 0.0, 0.5))],
                0.9,
                V(1.2, 0.9, 0.7),
            );
            w.ball(q(V(0.0, 0.0, -2.5)), V(2.6, 2.6, 3.4), 16, V(1.0, 1.0, 0.8), sk.stem);
            host::rose_spray(&mut w, &sk, &M::look(q(V(4.0, 6.0, -26.0)), V(-0.9, 0.35, 0.05), Z), 3);
            host::rose_spray(&mut w, &sk, &M::look(q(V(8.0, 10.0, -40.0)), V(0.8, -0.1, 0.12), Z), 4);
            host::rose_spray(&mut w, &sk, &M::look(q(V(8.0, 16.0, -46.0)), V(0.1, 0.9, 0.30), Z), 5);
            let mut on = Scene::default();
            let id = on.model(w.clone());
            on.put(id, M::ONE);
            on.seal();
            let id = s.model(w);
            s.put(id, M::ONE);
            let place = tilt.by(&M::at(V(-2.5, -9.5, 7.6))).by(&M::turn(Z, -0.45)).by(&M::turn(Y, 0.07));
            let mut p = Pose::new(place, 5);
            p.error_mm = 0.018;
            p.dust = 0.30;
            let p = p.turn("head", [-14.0, 0.0, 0.0]).turn("feeler", [6.0, 10.0, 0.0]);
            animal(&mut s, "rose-chafer", p, Some(&on), k);
            {
                let mut fl = Geo::default();
                host::rose(&mut fl, &fk, 11);
                let f = far.model(fl);
                let mut sp = vec![];
                for i in 0..4 {
                    let mut g = Geo::default();
                    host::rose_spray(&mut g, &fk, &M::ONE, 30 + i);
                    sp.push(far.model(g));
                }
                for _ in 0..900 {
                    let o = top + V(r.r(-520.0, 520.0), r.r(110.0, 620.0), r.r(-620.0, 60.0));
                    if (o - top).len() < 120.0 {
                        continue;
                    }
                    let d = V(r.g(), r.g(), 0.3 * r.g()).unit();
                    let j = r.r(0.8, 1.2);
                    far.put_part(
                        sp[(r.u() * 4.0) as usize % 4],
                        M::look(o, d, Z).by(&M::size(r.r(0.8, 1.3))),
                        0.0,
                        1.0,
                        V(j, j, j),
                    );
                }
                for _ in 0..26 {
                    let o = top + V(r.r(-400.0, 400.0), r.r(130.0, 480.0), r.r(-420.0, 40.0));
                    far.put(f, M::at(o).by(&M::turn(V(1.0, 0.3 * r.g(), 0.0), r.r(0.2, 1.1))).by(&M::turn(Z, r.u() * 6.0)));
                }
                mead = Some((host::Mead { far: 3600.0, tall: 300.0, much: 0.4, flowers: [5.0, 3.0, 8.0, 4.0], seed: 4 }, top));
            }
            v.look = tilt.pt(V(-1.0, -7.0, 6.5));
            v.eye = v.look + V(58.0, -112.0, 62.0);
            lens(&mut v, 46.0, 13.0, k);
            light = Light { az: 236.0, el: 30.0, haze: 0.14, cloud: 0.25, ..HOME };
        }
        "peacock" => {
            let mut w = Geo::default();
            let f = |x: f32, y: f32| {
                9.0 * noise(V(x * 0.012, y * 0.012, 4.0))
                    + 2.6 * noise(V(x * 0.045, y * 0.045, 2.0))
                    + 0.8 * noise(V(x * 0.17, y * 0.17, 3.0))
                    + 0.30 * noise(V(x * 0.7, y * 0.7, 5.0))
                    + 0.12 * noise(V(x * 2.6, y * 2.6, 6.0))
                    - 0.0012 * (x * x + 0.6 * y * y)
            };
            let n = 640;
            w.sheet(n, n, false, sk.stone, &|u, v| {
                let q = |t: f32| {
                    let s = 2.0 * t - 1.0;
                    175.0 * s * (0.35 + 0.65 * s * s)
                };
                let (x, y) = (q(u), q(v));
                let c = V(1.12, 1.05, 0.95);
                Vert {
                    p: V(x, y, f(x, y) + 560.0),
                    n: O,
                    uv: [u, v, x, y],
                    c: c * (1.0 + 0.35 * noise(V(x * 0.03, y * 0.03, 9.0))),
                    k: 1.0,
                }
            });
            let at = |x: f32, y: f32| {
                let e = 0.3;
                let n = V(f(x - e, y) - f(x + e, y), f(x, y - e) - f(x, y + e), 2.0 * e).unit();
                (V(x, y, f(x, y) + 560.0), n)
            };
            host::lichen(&mut w, &sk, &at, 120.0, 95, &mut r);
            let on = stand(&w);
            let id = s.model(w);
            s.put(id, M::ONE);
            let place = M::at(at(0.0, 0.0).0 + Z * 5.0).by(&M::turn(Z, -2.35)).by(&M::turn(Y, 0.04)).by(&M::turn(X, 0.03));
            let mut p = Pose::new(place, 5);
            p.error_mm = 0.018;
            p.worn = 0.25;
            let p = p
                .turn("feeler", [-4.0, 12.0, 0.0])
                .wing("fore+", 9.0, 19.0, 3.0)
                .wing("fore-", 12.0, 17.0, 2.0)
                .wing("hind+", 5.0, -3.0, 0.0)
                .wing("hind-", 7.0, -4.0, 0.0);
            animal(&mut s, "peacock", p, Some(&on), k);
            mead = Some((
                host::Mead { far: 4200.0, tall: 380.0, much: 0.42, flowers: [6.0, 5.0, 8.0, 5.0], seed: 5 },
                V(0.0, 0.0, 580.0),
            ));
            let top = place.org();
            v.look = top + V(3.0, 4.0, 1.0);
            v.eye = top + V(-14.0, -118.0, 168.0);
            lens(&mut v, 76.0, 15.0, k);
            light = Light { az: 214.0, el: 36.0, haze: 0.15, cloud: 0.2, ..HOME };
        }
        "dragonfly" => {
            let tip = V(0.0, 0.0, 620.0);
            let mut w = Geo::default();
            let st = [V(-55.0, 20.0, 120.0), V(-24.0, 9.0, 380.0), V(-3.0, 1.0, 590.0), tip];
            w.tube(&curve(&st, 12), &|t| 1.9 - 0.9 * t, 20, V(2.6, 1.75, 1.6), sk.stem);
            host::down(&mut w, &sk, &st, 1.0, 60, 0.4, &mut r);
            for i in 0..3 {
                let q = V(-24.0 + 6.0 * i as f32, 9.0, 380.0 + 70.0 * i as f32);
                let m = M::look(q, V(0.9 - 0.8 * i as f32, 0.6 * (i as f32 - 1.0), 0.8), Z);
                Sheet_blade(&mut w, &sk, &m, 150.0, 4.5, i as f32);
            }
            let on = stand(&w);
            let id = s.model(w);
            s.put(id, M::ONE);
            let place = M::at(tip + V(3.0, -2.0, 7.4)).by(&M::turn(Z, 0.38)).by(&M::turn(Y, -0.12)).by(&M::turn(X, 0.05));
            let mut p = Pose::new(place, 5);
            p.error_mm = 0.03;
            p.worn = 0.25;
            p.dust = 0.1;
            let p = p
                .turn("head", [3.0, 12.0, 0.0])
                .turn("abdomen", [7.0, 0.0, 0.0])
                .wing("fore", 6.0, -9.0, 5.0)
                .wing("hind", -1.0, -9.0, 3.0);
            animal(&mut s, "dragonfly", p, Some(&on), k);
            mead = Some((host::Mead { far: 4200.0, tall: 420.0, much: 0.45, flowers: [2.0, 1.0, 4.0, 0.0], seed: 8 }, tip));
            v.look = tip + V(-6.0, 0.0, 6.0);
            v.eye = tip + V(64.0, -170.0, 74.0);
            lens(&mut v, 72.0, 14.0, k);
            light = Light { az: 35.0, el: 15.0, haze: 0.2, cloud: 0.2, ..HOME };
        }
        "grasshopper" => {
            let mid = V(0.0, 0.0, 260.0);
            let mut w = Geo::default();
            let st = [V(-120.0, -14.0, 175.0), V(-45.0, -3.0, 236.0), mid, V(52.0, 2.0, 268.0), V(110.0, 6.0, 246.0)];
            let line = curve(&st, 14);
            for (i, c) in line.windows(2).enumerate() {
                let _ = (i, c);
            }
            ribbon(&mut w, &sk, &line, 4.6, 5.0);
            for i in 0..5 {
                let a = r.r(-0.6, 0.9);
                let o = V(r.r(-60.0, 60.0), r.r(20.0, 60.0), 0.0);
                host::blade(
                    &mut w,
                    &sk,
                    o,
                    a,
                    r.r(0.05, 0.3),
                    r.r(300.0, 420.0),
                    r.r(1.6, 3.0),
                    r.r(0.3, 1.0),
                    i == 3,
                    &mut r,
                    60.0,
                );
            }
            let on = stand(&w);
            let id = s.model(w);
            s.put(id, M::ONE);
            let place = M::at(mid + V(2.0, 0.6, 3.9)).by(&M::turn(Z, 0.05)).by(&M::turn(Y, -0.14));
            let mut p = Pose::new(place, 5);
            p.error_mm = 0.018;
            p.dust = 0.25;
            let p = p.turn("feeler+", [6.0, 14.0, 0.0]).turn("feeler-", [-10.0, 4.0, 0.0]).turn("head", [2.0, -6.0, 0.0]);
            animal(&mut s, "grasshopper", p, Some(&on), k);
            mead = Some((host::Mead { far: 4000.0, tall: 330.0, much: 0.5, flowers: [5.0, 3.0, 9.0, 5.0], seed: 9 }, mid));
            v.look = mid + V(-0.5, 0.0, 4.0);
            v.eye = mid + V(46.0, -130.0, 40.0);
            lens(&mut v, 36.0, 15.0, k);
            light = Light { az: 205.0, el: 27.0, haze: 0.15, cloud: 0.2, ..HOME };
        }
        "snail" | "millipede" | "ants" | "crab" => {
            let mut w = Geo::default();
            ground(&mut w, &sk, name, &mut r);
            if name != "crab" {
                litter(&mut w, &sk, if name == "ants" { 5 } else { 34 }, &mut r, name == "ants");
            }
            if name == "snail" {
                for v in &mut w.v {
                    v.p.2 -= 21.0;
                }
                for v in &mut w.rod {
                    v.a.2 -= 21.0;
                    v.b.2 -= 21.0;
                }
                let seed = 12.0;
                let b = w.v.len();
                pebble(&mut w, V(0.0, 0.0, -25.0), 34.0, seed, V(0.62, 0.60, 0.54), sk.stone, 220);
                for v in &mut w.v[b..] {
                    let q = v.p;
                    let n = 0.9 * noise(q * 0.22) + 0.45 * noise(q * 0.8) + 0.16 * noise(q * 3.0);
                    v.p.2 += n * 0.8;
                    v.n = O;
                }
                moss(&mut w, &sk, b, &mut r);
            }
            let on = stand(&w);
            let feel_ = feel(&on);
            let floor = |x: f32, y: f32| feel_(V(x, y, 30.0), -Z).map(|h| h.0).unwrap_or(V(x, y, 0.0));
            let id;
            match name {
                "snail" => {
                    let mut q = Geo::default();
                    wet(&mut q, &w, &sk, 0.020, 0.55, &mut r, &|p| p.len() < 70.0);
                    let z = [floor(-14.0, 0.0), floor(0.0, 0.0), floor(14.0, 0.0)];
                    let place = M::at((z[0] + z[1] + z[2]) * (1.0 / 3.0) + Z * 0.9)
                        .by(&M::turn(Z, -0.35))
                        .by(&M::turn(Y, -(z[2].2 - z[0].2) / 28.0));
                    let mut p = Pose::new(place, 5);
                    p.error_mm = 0.028;
                    let p = p.turn("horn+", [4.0, 6.0, 0.0]).turn("horn-", [-14.0, 10.0, 0.0]).turn("neck", [5.0, -14.0, 0.0]);
                    animal(&mut s, "snail", p, None, k);
                    id = s.model(q);
                    v.look = place.org() + V(1.0, 0.0, 3.6);
                    v.eye = v.look + V(36.0, -122.0, 44.0);
                    lens(&mut v, 52.0, 15.0, k);
                    light = Light { az: 118.0, el: 19.0, haze: 0.2, cloud: 0.25, ..HOME };
                }
                "millipede" => {
                    let z = floor(0.0, 0.0);
                    let hi = (0..9).map(|i| floor(-16.0 + 4.0 * i as f32, 0.0).2).fold(-9.0, f32::max);
                    let place = M::at(V(z.0, z.1, hi + 1.5)).by(&M::turn(Z, -0.25));
                    let mut p = Pose::new(place, 5);
                    p.error_mm = 0.022;
                    animal(&mut s, "millipede", p, Some(&on), k);
                    id = s.model(Geo::default());
                    v.look = place.org() + V(6.0, -1.0, 0.0);
                    v.eye = v.look + V(50.0, -92.0, 74.0);
                    lens(&mut v, 34.0, 15.0, k);
                    light = Light { az: 160.0, el: 34.0, haze: 0.15, cloud: 0.2, ..HOME };
                }
                "ants" => {
                    for i in 0..15 {
                        let t = i as f32 - 3.0;
                        let back = i % 3 == 1;
                        let x = -9.0 + 7.3 * t + r.r(-1.5, 1.5);
                        let y = 5.0 * (x * 0.045).sin() + if back { 2.6 } else { -0.4 } + r.g() * 0.5;
                        let sl = 0.225 * (x * 0.045).cos();
                        let z = floor(x, y);
                        let yaw = sl.atan() + if back { 3.14159 } else { 0.0 } + r.g() * 0.15;
                        let place = M::at(V(x, y, z.2 + 1.0)).by(&M::turn(Z, yaw));
                        let mut p = Pose::new(place, 20 + i as u64);
                        p.error_mm = if (x - 2.0).abs() < 14.0 { 0.0055 } else { 0.02 };
                        let ph = r.u();
                        for (j, q) in ["fore+", "fore-", "mid+", "mid-", "hind+", "hind-"].iter().enumerate() {
                            let grp = [0, 1, 1, 0, 0, 1][j];
                            let s0 = ((ph + 0.5 * grp as f32) * 6.28).sin();
                            p.turn.insert(q.to_string(), [if s0 > 0.6 { 10.0 } else { 0.0 }, 17.0 * s0, 0.0]);
                        }
                        let p = p
                            .turn("feeler+", [r.r(-25.0, 12.0), r.r(-16.0, 10.0), 0.0])
                            .turn("feeler-", [r.r(-25.0, 12.0), r.r(-16.0, 10.0), 0.0])
                            .turn("head", [r.r(-8.0, 5.0), r.r(-14.0, 14.0), 0.0])
                            .turn("gaster", [r.r(-6.0, 8.0), 0.0, 0.0]);
                        animal(&mut s, "ant", p, Some(&on), k);
                    }
                    id = s.model(Geo::default());
                    let c = floor(1.0, 0.0);
                    v.look = c + V(0.0, 0.0, 0.7);
                    v.eye = c + V(24.0, -66.0, 27.0);
                    lens(&mut v, 19.0, 18.0, k);
                    light = Light { az: 150.0, el: 22.0, haze: 0.15, cloud: 0.15, ..HOME };
                }
                _ => {
                    let z = floor(0.0, 0.0);
                    let place = M::at(z + Z * 15.5).by(&M::turn(Z, -0.75)).by(&M::turn(Y, 0.08));
                    let mut p = Pose::new(place, 5);
                    p.error_mm = 0.07;
                    p.dust = 0.12;
                    let p = p.turn("arm+", [0.0, -8.0, 0.0]).turn("arm-", [6.0, 4.0, 0.0]);
                    animal(&mut s, "crab", p, Some(&on), k);
                    id = s.model(Geo::default());
                    v.look = place.org() + V(2.0, -4.0, -2.0);
                    v.eye = v.look + V(70.0, -290.0, 120.0);
                    lens(&mut v, 128.0, 16.0, k);
                    light = Light { az: 128.0, el: 16.0, haze: 0.2, cloud: 0.3, ..HOME };
                }
            }
            s.put(id, M::ONE);
            let id = s.model(w);
            s.put(id, M::ONE);
            mead = Some((
                host::Mead {
                    far: 4000.0,
                    tall: if name == "crab" { 14.0 } else { 260.0 },
                    much: if name == "crab" { 0.02 } else { 0.35 },
                    flowers: [0.0; 4],
                    seed: 6,
                },
                V(0.0, 0.0, 40.0),
            ));
        }
        "spider" => {
            let hub = V(0.0, 0.0, 900.0);
            let mut w = Geo::default();
            let hold = web(&mut w, &sk, hub, &mut s, &mut r);
            let on = stand(&hold);
            let id = s.model(w);
            s.put(id, M::ONE);
            let place = M::cols(-Z, X, -Y, hub + V(0.0, -4.2, 0.0)).by(&M::turn(Z, 0.10));
            let mut p = Pose::new(place, 5);
            p.error_mm = 0.022;
            animal(&mut s, "spider", p, Some(&on), k);
            mead = Some((host::Mead { far: 4400.0, tall: 640.0, much: 0.45, flowers: [2.0, 3.0, 2.0, 0.0], seed: 12 }, hub));
            let near = k.n("place", 0.0) == 0.0;
            v.look = hub + V(2.0, 0.0, if near { 1.0 } else { -14.0 });
            v.eye = hub + if near { V(-46.0, -140.0, 26.0) } else { V(-120.0, -470.0, 40.0) };
            lens(&mut v, if near { 52.0 } else { 300.0 }, 14.0, k);
            light = Light { az: 30.0, el: 16.0, haze: 0.25, cloud: 0.15, ..HOME };
        }
        "moth" => {
            let top = V(0.0, 0.0, 600.0);
            let mut w = Geo::default();
            let mut g = Geo::default();
            host::daisy(&mut g, &sk, &M::ONE, 21.0, 3, 0.0);
            w.add(&g, &M::at(top).by(&M::turn(V(1.0, -0.6, 0.0), 0.75)));
            let st = [V(12.0, 14.0, 0.0), V(6.0, 8.0, 330.0), top + V(2.0, 4.0, -40.0), top - V(0.0, 0.0, 1.0)];
            host::stem(&mut w, &sk, &st, 1.1, V(1.0, 1.0, 0.9));
            let o2 = top + V(-52.0, 60.0, -46.0);
            let mut g = Geo::default();
            host::daisy(&mut g, &sk, &M::ONE, 20.0, 5, 0.0);
            w.add(&g, &M::at(o2).by(&M::turn(V(1.0, 0.3, 0.0), 0.7)));
            host::stem(&mut w, &sk, &[V(-40.0, 60.0, 300.0), V(-46.0, 60.0, 440.0), o2], 1.0, V(1.0, 1.0, 0.9));
            let id = s.model(w);
            s.put(id, M::ONE);
            let place = M::at(top + V(-26.0, -20.0, 19.0)).by(&M::turn(Z, 0.55)).by(&M::turn(Y, -0.30)).by(&M::turn(X, 0.10));
            let mut p = Pose::new(place, 5);
            p.error_mm = 0.022;
            p.worn = 0.35;
            let beat = |a: f32, b: f32| -> Vec<build::WingPose> {
                (0..14)
                    .map(|i| {
                        let t = i as f32 / 13.0;
                        build::WingPose { up: lerp(a, b, t), sweep: 6.0, twist: 14.0 }
                    })
                    .collect()
            };
            p.wings.insert("fore".into(), beat(46.0, 24.0));
            p.wings.insert("hind".into(), beat(38.0, 19.0));
            let p = p
                .turn("feeler", [6.0, 4.0, 0.0])
                .turn("mid", [-20.0, 40.0, 0.0])
                .turn("hind", [-20.0, 20.0, 0.0])
                .turn("tongue", [0.0, 0.0, 0.0]);
            animal(&mut s, "moth", p, None, k);
            mead = Some((host::Mead { far: 4000.0, tall: 330.0, much: 0.45, flowers: [9.0, 1.0, 0.0, 0.0], seed: 14 }, top));
            v.look = top + V(-14.0, -10.0, 12.0);
            v.eye = top + V(-40.0, -215.0, 78.0);
            lens(&mut v, 96.0, 10.0, k);
            light = Light { az: 48.0, el: 31.0, haze: 0.12, cloud: 0.12, ..HOME };
        }
        "hearthback" => {
            let mut w = Geo::default();
            let f = |x: f32, y: f32| {
                26.0 * noise(V(x * 0.0021, y * 0.0021, 1.0))
                    + 9.0 * noise(V(x * 0.009, y * 0.009, 2.0))
                    + 3.0 * noise(V(x * 0.04, y * 0.04, 3.0))
            };
            w.sheet(420, 420, false, sk.soil, &|u, v| {
                let q = |t: f32| {
                    let s = 2.0 * t - 1.0;
                    9000.0 * s * (0.10 + 0.9 * s * s)
                };
                let (x, y) = (q(u), q(v));
                Vert {
                    p: V(x, y, f(x, y)),
                    n: O,
                    uv: [u, v, x, y],
                    c: V(2.3, 1.55, 1.05) * (1.0 + 0.2 * noise(V(x * 0.004, y * 0.004, 5.0))),
                    k: 1.0,
                }
            });
            for i in 0..90 {
                let a = r.u() * 6.28;
                let d = r.r(900.0, 5200.0);
                let (x, y) = (d * a.cos(), d * a.sin());
                let s = r.r(12.0, 120.0);
                if (x - 700.0).hypot(y + 1200.0) < 1900.0 && s > 30.0 {
                    continue;
                }
                pebble(&mut w, V(x, y, f(x, y) + s * 0.1), s, i as f32 * 3.1, V(1.1, 0.78, 0.55) * r.r(0.7, 1.1), sk.stone, 26);
            }
            let on = stand(&w);
            let id = s.model(w);
            s.put(id, M::ONE);
            let place = M::at(V(0.0, 0.0, 232.0)).by(&M::turn(Z, -0.75));
            let mut p = Pose::new(place, 5);
            p.error_mm = 1.1;
            p.dust = 0.5;
            let p = p
                .turn("neck", [6.0, -16.0, 0.0])
                .turn("head", [4.0, -10.0, 4.0])
                .turn("feeler+", [0.0, 6.0, 0.0])
                .turn("feeler-", [-14.0, -4.0, 0.0])
                .turn("fore+", [0.0, 12.0, 0.0])
                .turn("rear-", [0.0, -14.0, 0.0]);
            let b = animal(&mut s, "imagined/hearthback", p, Some(&on), k);
            garden(&mut s, b.models[0].0, &sk, &place, &mut r);
            let mut tuft = vec![];
            for t in 0..5 {
                let mut g = Geo::default();
                let mut q = Rng::new(80 + t, 3);
                for _ in 0..46 {
                    let a = q.u() * 6.28;
                    host::blade(
                        &mut g,
                        &sk,
                        V(a.cos(), a.sin(), 0.0) * (40.0 * q.u().sqrt()),
                        0.35 + 0.35 * q.g(),
                        q.r(0.5, 0.95),
                        q.r(110.0, 330.0),
                        q.r(1.6, 3.2),
                        q.r(0.5, 1.5),
                        q.u() < 0.3,
                        &mut q,
                        9.0,
                    );
                }
                tuft.push(s.model(g));
            }
            for _ in 0..5200 {
                let a = r.u() * 6.28;
                let d = 9000.0 * r.u().powf(0.75);
                let (x, y) = (d * a.cos(), d * a.sin());
                if x.hypot(y) < 720.0
                    || (x * 0.64 - y * 0.77) > 0.0 && (x * 0.64 - y * 0.77) < 1500.0 && (x * 0.77 + y * 0.64).abs() < 520.0
                    || noise(V(x * 0.0017, y * 0.0017, 7.0)) < -0.05
                {
                    continue;
                }
                let j = r.r(0.8, 1.2);
                s.put_part(
                    tuft[(r.u() * 5.0) as usize % 5],
                    M::at(V(x, y, f(x, y) - 3.0)).by(&M::turn(Z, 0.2 * r.g())).by(&M::size(r.r(0.8, 1.5))),
                    0.0,
                    1.0,
                    V(1.9 * j, 1.05 * j, 0.55 * j),
                );
            }
            v.look = V(150.0, -90.0, 270.0);
            v.eye = V(1750.0, -2100.0, 330.0);
            lens(&mut v, 1650.0, 3.2, k);
            v.mist = 1.2e-5;
            v.lean = 0.6;
            light = Light { az: 28.0, el: 16.0, haze: 0.40, cloud: 0.45, star: V(20.0, 18.6, 15.4), gas: 1.8 };
        }
        "shoalwing" => {
            let rec = build::read("imagined/shoalwing");
            let mut kinds = vec![];
            for t in 0..10 {
                let mut q = Scene::default();
                std::mem::swap(&mut q.skins, &mut s.skins);
                std::mem::swap(&mut q.wings, &mut s.wings);
                std::mem::swap(&mut q.models, &mut s.models);
                let a = 6.2831853 * t as f32 / 10.0;
                let p = Pose { error_mm: k.n("e", 0.14), ..Pose::new(M::ONE, 40 + t) }
                    .wing("fore", 14.0 + 40.0 * a.cos(), 12.0, 10.0 * a.sin())
                    .wing("rear", 12.0 + 38.0 * (a + 1.3).cos(), -14.0, 10.0 * (a + 1.3).sin());
                build::grow(&mut q, &rec, &p);
                kinds.push(q.inst.iter().map(|i| (i.model, i.to)).collect::<Vec<_>>());
                s.skins = std::mem::take(&mut q.skins);
                s.wings = std::mem::take(&mut q.wings);
                s.models = std::mem::take(&mut q.models);
            }
            light = Light { az: 236.0, el: 34.0, haze: 0.5, cloud: 0.5, star: V(20.0, 18.6, 15.4), gas: 1.8 };
            let sun = light.sun();
            v.eye = V(0.0, -5200.0, 1500.0);
            let mid = V(0.0, 0.0, 2350.0);
            v.look = mid;
            let to = (v.eye - mid).unit();
            let (ex, ey) = {
                let x = to.cross(Z).unit() * -1.0;
                (x, to.cross(x))
            };
            let n = k.n("n", 9000.0) as usize;
            for i in 0..n {
                let q = ((i as f32 + 0.5) / n as f32).sqrt();
                let a = i as f32 * 2.3999632 + 0.15 * r.g();
                let rad = q * 1500.0 * (1.0 + 0.05 * (3.0 * a).sin()) + 22.0 * r.g();
                let lid = 0.62 + 0.10 * (2.0 * a).cos();
                let p =
                    mid + ex * (rad * 1.18 * a.cos()) + ey * (rad * lid * a.sin()) + to * (260.0 * (1.0 - q * q) + 45.0 * r.g());
                let see = (v.eye - p).unit();
                let half = (sun + see).unit();
                let jit = V(r.g(), r.g(), r.g());
                let up = if q < 0.34 {
                    (see * 0.75 - Z * 0.75 + jit * 0.10).unit()
                } else if q < 0.70 {
                    (half + jit * 0.03).unit()
                } else {
                    (see * 0.35 + Z + (ex * a.cos()) * 0.3 + jit * 0.25).unit()
                };
                let fw = (ex * -a.sin() + ey * a.cos()).off(up).unit();
                let m = M::look(p, fw, up);
                for (id, t) in &kinds[(r.u() * 10.0) as usize % 10] {
                    s.put_part(*id, m.by(t), 0.0, 1.0, V::all(1.0));
                }
            }
            mead = Some((host::Mead { far: 30000.0, tall: 500.0, much: 0.006, flowers: [0.0; 4], seed: 6 }, V(0.0, 0.0, 1800.0)));
            lens(&mut v, 4700.0, 4.0, k);
        }
        "lenswright" => {
            let mut w = Geo::default();
            let glass = s.skin(Skin { glass: true, ..PLAIN });
            let ice = glass;
            let egg = s.skin(Skin { kd: C4(0.80, 0.52, 0.20, 0.1), r1: 0.14, f0: 0.045, mfp: 1.1, ..PLAIN });
            let gx = [
                (-128.0, 26.0, 0.10, 21.0),
                (112.0, 40.0, -0.12, 24.0),
                (176.0, 150.0, 0.2, 30.0),
                (-240.0, 190.0, -0.25, 34.0),
                (20.0, 330.0, 0.08, 40.0),
                (-70.0, 460.0, -0.12, 44.0),
                (300.0, 380.0, 0.1, 46.0),
            ];
            for (i, (x, y, t, q)) in gx.iter().enumerate() {
                spar(
                    &mut w,
                    V(*x, *y, -30.0),
                    (Z + X * *t + Y * (0.05 * i as f32 - 0.1)).unit(),
                    330.0 + 60.0 * i as f32,
                    *q,
                    ice,
                    7.0 + i as f32,
                );
            }
            let base = V(-6.0, 16.0, 6.0);
            w.sheet(160, 160, false, sk.stone, &|u, v| {
                let (x, y) = ((2.0 * u - 1.0) * 560.0, (2.0 * v - 1.0) * 560.0);
                Vert {
                    p: V(
                        x,
                        y,
                        6.0 * noise(V(x * 0.012, y * 0.012, 1.0))
                            + 1.6 * noise(V(x * 0.06, y * 0.06, 2.0))
                            + 0.5 * noise(V(x * 0.3, y * 0.3, 2.0)),
                    ),
                    n: O,
                    uv: [u, v, x, y],
                    c: V(1.5, 1.45, 1.4),
                    k: 1.0,
                }
            });
            let on = stand(&w);
            for i in 0..60 {
                let a = i as f32 * 2.4;
                let q = 24.0 * ((i as f32 + 0.5) / 60.0).sqrt();
                w.ball(
                    base + V(q * a.cos() + 26.0, q * a.sin() * 0.75, 4.2 + 1.5 * (1.0 - q / 24.0)),
                    V(3.4, 3.4, 3.9),
                    16,
                    V::all(1.0) * r.r(0.85, 1.1),
                    egg,
                );
            }
            let ring = V(34.0, 14.0, 112.0);
            let (ra, rb) = (46.0, 40.0);
            let tilt = 0.45f32;
            let at = |a: f32, q: f32| ring + V(ra * q * a.cos(), rb * q * a.sin() * tilt.cos(), rb * q * a.sin() * tilt.sin());
            let line = |w: &mut Geo, a: V, b: V| {
                let p: Vec<V> = (0..=8)
                    .map(|i| {
                        let t = i as f32 / 8.0;
                        a + (b - a) * t - Z * ((b - a).len() * 0.03 * 4.0 * t * (1.0 - t))
                    })
                    .collect();
                w.strand(&p, &|_| 0.10, &|_| V(0.92, 0.93, 0.95), sk.hair);
            };
            for i in 0..9 {
                let a = i as f32 * 0.6981317;
                let out =
                    if a.cos() < 0.0 { V(-112.0, 24.0, 150.0 + 30.0 * a.sin()) } else { V(98.0, 38.0, 150.0 + 36.0 * a.sin()) };
                line(&mut w, at(a, 1.0), out);
            }
            for i in 0..36 {
                let (a, b) = (i as f32 / 36.0 * 6.2831853, (i + 1) as f32 / 36.0 * 6.2831853);
                for q in [1.0f32, 0.62] {
                    w.rod.push(Rod {
                        a: at(a, q),
                        ra: 0.11,
                        b: at(b, q),
                        rb: 0.11,
                        ca: V::all(0.92),
                        cb: V::all(0.92),
                        m: sk.hair,
                    });
                }
            }
            for (q, n, big) in [(1.0f32, 11, 7.0f32), (0.62, 6, 6.2), (0.0, 1, 7.4)] {
                for i in 0..n {
                    let a = i as f32 / n as f32 * 6.2831853 + q;
                    if q == 1.0 && i == 9 {
                        continue;
                    }
                    let c = at(a, q) - Z * (big * 0.55);
                    w.ball(c, V(big, big, big * 0.86), 40, V::all(1.0), glass);
                    if q < 1.0 {
                        line(&mut w, at(a, q), at(a + 0.2, 1.0));
                    }
                }
            }
            let id = s.model(w);
            s.put(id, M::ONE);
            let place = M::at(V(-68.0, -16.0, 40.0)).by(&M::turn(Z, 0.28));
            let mut p = Pose::new(place, 5);
            p.error_mm = 0.16;
            p.dust = 0.0;
            let p = p
                .turn("hand+", [18.0, -6.0, 0.0])
                .turn("hand-", [2.0, -4.0, 0.0])
                .turn("head", [-4.0, -10.0, 0.0])
                .turn("feeler+", [-8.0, 0.0, 0.0]);
            animal(&mut s, "imagined/lenswright", p, Some(&on), k);
            v.look = V(-4.0, 0.0, 78.0);
            v.eye = V(70.0, -520.0, 150.0);
            lens(&mut v, 300.0, 9.0, k);
            light = Light { az: 40.0, el: 24.0, haze: 0.05, cloud: 0.05, star: V(20.0, 19.8, 19.6), gas: 0.55 };
        }
        "reedwalker" => {
            let pond = s.skin(Skin { kd: C4(0.010, 0.014, 0.013, 0.01), r1: 0.04, f0: 0.02, ..PLAIN });
            let mut w = Geo::default();
            w.sheet(700, 700, false, pond, &|u, v| {
                let q = |t: f32| {
                    let s = 2.0 * t - 1.0;
                    14000.0 * s * (0.06 + 0.94 * s * s)
                };
                let (x, y) = (q(u), q(v));
                Vert {
                    p: V(x, y, 0.22 * noise(V(x * 0.010, y * 0.022, 1.0)) + 0.10 * noise(V(x * 0.05, y * 0.09, 2.0))),
                    n: O,
                    uv: [u, v, x, y],
                    c: V::all(1.0),
                    k: 1.0,
                }
            });
            let id = s.model(w);
            s.put(id, M::ONE);
            let floor = |p: V, d: V| {
                if d.2 < -1e-3 {
                    let t = -p.2 / d.2;
                    if t > 0.0 {
                        Some((p + d * t, Z))
                    } else {
                        None
                    }
                } else {
                    None
                }
            };
            for (x, y, yaw, sd, sz) in
                [(0.0f32, 0.0f32, -0.55f32, 5u64, 1.0f32), (-560.0, 1150.0, -0.2, 6, 0.96), (900.0, 2300.0, -2.6, 7, 1.03)]
            {
                let place = M::at(V(x, y, 205.0 * sz)).by(&M::turn(Z, yaw)).by(&M::turn(Y, -0.10)).by(&M::size(sz));
                let mut p = Pose::new(place, sd);
                p.error_mm = 0.20;
                p.ground = Some(&floor);
                p.dust = 0.0;
                let p = p
                    .turn("head", [if sd == 5 { -8.0 } else { 20.0 }, 0.0, 0.0])
                    .turn("fore+", [0.0, -12.0, 0.0])
                    .turn("mid-", [0.0, 14.0, 0.0]);
                let mut p = p;
                p.ground = Some(&floor);
                let rec = build::read("imagined/reedwalker");
                let b = build::grow(&mut s, &rec, &p);
            }
            let mut tuft = vec![];
            for t in 0..6 {
                let mut g = Geo::default();
                let mut q = Rng::new(90 + t, 3);
                for _ in 0..12 {
                    let a = q.u() * 6.28;
                    host::blade(
                        &mut g,
                        &sk,
                        V(a.cos(), a.sin(), 0.0) * (60.0 * q.u().sqrt()),
                        a,
                        q.r(0.02, 0.16),
                        q.r(420.0, 900.0),
                        q.r(2.6, 4.6),
                        q.r(0.05, 0.4),
                        q.u() < 0.35,
                        &mut q,
                        14.0,
                    );
                }
                tuft.push(s.model(g));
            }
            for _ in 0..1500 {
                let y = r.r(-300.0, 8000.0);
                let x = r.r(-1.0, 1.0) * (900.0 + y.max(0.0) * 0.75);
                let open = (x - 160.0).abs() < 520.0 + 0.10 * y && y < 2600.0;
                if open || noise(V(x * 0.0016, y * 0.0011, 4.0)) < 0.02 || y < 200.0 && x.abs() < 900.0 {
                    continue;
                }
                let j = r.r(0.7, 1.2);
                s.put_part(
                    tuft[(r.u() * 6.0) as usize % 6],
                    M::at(V(x, y, -4.0)).by(&M::turn(Z, r.u() * 6.28)),
                    0.0,
                    1.0,
                    V(2.3 * j, 1.25 * j, 0.42 * j),
                );
            }
            v.look = V(40.0, 0.0, 215.0);
            v.eye = V(330.0, -1500.0, 190.0);
            lens(&mut v, 1050.0, 5.0, k);
            v.mist = 2.0e-5;
            light = Light { az: 104.0, el: 8.0, haze: 0.10, cloud: 0.12, star: V(20.0, 19.8, 19.6), gas: 0.55 };
        }
        "emberling" => {
            let petal = |s: &mut Scene, g: f32| {
                s.skin(Skin {
                    kd: C4(0.40, 0.26, 0.34, 0.2),
                    kt: C4(0.35, 0.18, 0.24, 0.1),
                    r1: 0.35,
                    f0: 0.04,
                    glow: C4(0.85 * g, 0.20 * g, 0.42 * g, 0.0),
                    pat: Pat::Petal { veins: 9.0 },
                    ..PLAIN
                })
            };
            let lit = petal(&mut s, 1.0);
            let dark = petal(&mut s, 0.0);
            let heart = s.skin(Skin { kd: C4(0.7, 0.5, 0.3, 0.1), r1: 0.3, f0: 0.04, glow: C4(5.0, 1.7, 0.7, 0.0), ..PLAIN });
            let bloom = |g: &mut Geo, m: &M, open: f32, sk1: u32, hk: u32, sd: u64| {
                let mut q = Rng::new(sd, 5);
                for ring in 0..2 {
                    for i in 0..7 {
                        let a = (i as f32 + 0.5 * ring as f32) * 0.8976 + 0.06 * q.g();
                        let mm = m
                            .by(&M::turn(Z, a))
                            .by(&M::at(V(2.0, 0.0, ring as f32 * 0.8)))
                            .by(&M::turn(Y, -(1.35 - open * (0.75 - 0.25 * ring as f32))));
                        let sd = q.u() * 40.0;
                        host::Sheet {
                            l: 23.0 - 5.0 * ring as f32,
                            w: &[0.35, 0.7, 1.0, 0.9, 0.5, 0.05],
                            wide: 5.6,
                            curl: 0.5,
                            curl2: -1.1 * open,
                            cup: 0.5,
                            ruff: 0.5,
                            notch: 0.0,
                            cell: 0.5,
                            seed: sd,
                            c: &|u, _| mix(V(1.0, 0.75, 0.9), V(1.1, 1.0, 1.0), u),
                        }
                        .put(g, &mm, sk1);
                    }
                }
                for i in 0..19 {
                    let a = i as f32 * 2.4;
                    let q0 = 3.2 * (i as f32 / 19.0).sqrt();
                    let e = m.pt(V(q0 * 1.5 * a.cos(), q0 * 1.5 * a.sin(), 11.0 + 2.0 * q.g()));
                    g.tube(
                        &[m.pt(V(q0 * a.cos(), q0 * a.sin(), 0.0)), m.pt(V(q0 * 1.2 * a.cos(), q0 * 1.2 * a.sin(), 6.0)), e],
                        &|_| 0.22,
                        6,
                        V(1.0, 0.8, 0.7),
                        sk1,
                    );
                    g.ball(e, V::all(0.75), 8, V::all(1.0), hk);
                }
            };
            let mut w = Geo::default();
            let top = V(26.0, 4.0, 300.0);
            let face = M::at(top).by(&M::turn(V(0.3, 1.0, 0.0), -0.75));
            bloom(&mut w, &face, 1.0, lit, heart, 1);
            let others =
                [(V(-64.0, 46.0, 262.0), 0.25, 0.5f32), (V(82.0, 60.0, 246.0), 0.15, -0.3), (V(60.0, -20.0, 236.0), 0.35, 0.9)];
            for (i, (o, op, t)) in others.iter().enumerate() {
                bloom(&mut w, &M::at(*o).by(&M::turn(V(0.3, 1.0, 0.0), *t * 0.5)), *op, dark, dark, 2 + i as u64);
                w.tube(
                    &curve(&[V(o.0 * 0.4, o.1 + 20.0, 60.0), *o * 0.9 + V(0.0, 8.0, -10.0), *o - Z * 6.0, *o], 8),
                    &|_| 1.1,
                    12,
                    V(0.5, 0.45, 0.5),
                    sk.stem,
                );
            }
            w.tube(
                &curve(&[V(20.0, 24.0, 40.0), V(14.0, 16.0, 200.0), face.pt(V(0.0, 0.0, -26.0)), face.pt(V(0.0, 0.0, 0.0))], 10),
                &|_| 1.3,
                14,
                V(0.5, 0.45, 0.5),
                sk.stem,
            );
            for i in 0..11 {
                let a = i as f32 * 2.4;
                let m = M::look(V(14.0 + 6.0 * a.cos(), 20.0, 70.0 + 15.0 * i as f32), V(a.cos(), a.sin(), 0.5), Z);
                let mut z = Geo::default();
                host::leaf(&mut z, &sk, &m, 66.0, 15.0, i as f32, 0.9);
                for v in &mut z.v {
                    v.c = V(0.55, 0.26, 0.55);
                }
                w.add(&z, &M::ONE);
            }
            let id = s.model(w);
            s.put(id, M::ONE);
            let place = M::at(top + V(-33.0, -13.0, 25.0)).by(&M::turn(Z, 0.30)).by(&M::turn(Y, 0.22)).by(&M::turn(X, 0.12));
            let mut p = Pose::new(place, 5);
            p.error_mm = 0.05;
            let bt = |a: f32, b: f32| -> Vec<build::WingPose> {
                (0..14)
                    .map(|i| {
                        let t = i as f32 / 13.0;
                        build::WingPose { up: lerp(a, b, t), sweep: 6.0, twist: 12.0 }
                    })
                    .collect()
            };
            p.wings.insert("fore".into(), bt(66.0, 30.0));
            p.wings.insert("rear".into(), bt(52.0, 22.0));
            let p = p.turn("lamp", [6.0, 0.0, 0.0]);
            animal(&mut s, "imagined/emberling", p, None, k);
            let lamp = far.skin(Skin { kd: C4::all(0.5), glow: C4(16.0, 7.0, 1.8, 0.0), ..PLAIN });
            let mut b = Geo::default();
            b.ball(O, V::all(9.0), 8, V::all(1.0), lamp);
            let b = far.model(b);
            for _ in 0..46 {
                let a = r.r(0.5, 2.7);
                let d = r.r(500.0, 2600.0);
                far.put(b, M::at(V(d * a.cos(), d * a.sin(), r.r(80.0, 700.0))));
            }
            mead = Some((host::Mead { far: 4200.0, tall: 300.0, much: 0.30, flowers: [0.0; 4], seed: 31 }, top));
            v.look = top + V(-12.0, -4.0, 9.0);
            v.eye = top + V(30.0, -245.0, 42.0);
            lens(&mut v, 118.0, 6.0, k);
            light = Light { az: 96.0, el: 4.5, haze: 0.30, cloud: 0.25, star: V(14.0, 5.2, 1.7), gas: 1.1 };
        }
        "stages" => {
            let mut w = Geo::default();
            let st = [V(-6.0, 10.0, 0.0), V(-3.0, 4.0, 180.0), V(0.0, 0.0, 330.0), V(6.0, -2.0, 430.0)];
            host::stem(&mut w, &sk, &st, 1.7, V(0.9, 1.0, 0.8));
            host::down(&mut w, &sk, &st, 1.7, 2600, 1.3, &mut r);
            let mut up = 0;
            for (z, a, l) in [
                (318.0f32, -0.25f32, 74.0f32),
                (314.0, 2.95, 66.0),
                (372.0, 1.2, 52.0),
                (370.0, -1.9, 50.0),
                (262.0, 0.7, 80.0),
                (258.0, -2.5, 78.0),
                (415.0, 0.1, 34.0),
                (413.0, 3.0, 32.0),
            ] {
                let o = {
                    let c = curve(&st, 40);
                    *c.iter()
                        .min_by(|p, q| (p.2 - z).abs().total_cmp(&(q.2 - z).abs()))
                        .expect("the stem curve samples four points at 40 intervals")
                };
                let d = V(a.cos(), a.sin(), 0.10);
                let m = M::look(o + d * 13.0, d + Z * 0.05, Z);
                w.tube(&[o, o + d * 7.0 + Z * 0.8, o + d * 13.0], &|_| 0.55, 10, V(0.9, 1.0, 0.8), sk.stem);
                let b = w.v.len();
                host::leaf(&mut w, &sk, &m, l, l * 0.30, up as f32 * 3.0, 0.5);
                let inv = m.inv();
                for v in &mut w.v[b..] {
                    let q = inv.pt(v.p);
                    let e = q.1.abs() / (l * 0.30).max(1.0);
                    let tooth = (q.0 / l * 15.0).fract();
                    v.p = m.pt(q * 1.0
                        + V(
                            0.0,
                            q.1.signum() * (1.3 * tooth - 0.6) * smooth(0.35, 0.9, e),
                            0.35 * (q.0 * 0.9 + q.1.abs() * 0.7).sin() * smooth(0.0, 0.3, e),
                        ));
                }
                up += 1;
                for _ in 0..260 {
                    let t = r.u();
                    let y = r.r(-1.0, 1.0);
                    let q = w.v[b + (r.u() * (w.v.len() - b) as f32) as usize % (w.v.len() - b)].p;
                    let _ = (t, y);
                    g_hair(&mut w, &sk, q, m.dir(Z + V(r.g(), r.g(), 0.0) * 0.5).unit(), 0.9);
                }
            }
            let on = stand(&w);
            let id = s.model(w);
            s.put(id, M::ONE);
            let f = feel(&on);
            let q = f(V(46.0, -11.0, 350.0), -Z).map(|h| h.0).unwrap_or(V(46.0, -11.0, 324.0));
            let place = M::at(q + V(-2.0, 0.0, 3.5)).by(&M::turn(Z, 2.95)).by(&M::turn(Y, 0.02));
            let mut p = Pose::new(place, 5);
            p.error_mm = 0.05;
            animal(&mut s, "peacock-larva", p, Some(&on), k);
            let hang = V(-44.0, 5.0, 317.0);
            let place = M::cols(
                V(0.05, 0.02, -1.0).unit(),
                V(0.75, -0.66, 0.0),
                V(-0.66, -0.75, -0.05).unit(),
                hang + V(0.0, 0.0, -11.5),
            );
            let mut p = Pose::new(place, 5);
            p.error_mm = 0.03;
            animal(&mut s, "peacock-pupa", p, None, k);
            mead = Some((
                host::Mead { far: 4000.0, tall: 360.0, much: 0.45, flowers: [2.0, 3.0, 4.0, 2.0], seed: 18 },
                V(0.0, 0.0, 330.0),
            ));
            v.look = V(2.0, 0.0, 322.0);
            v.eye = V(34.0, -250.0, 372.0);
            lens(&mut v, 142.0, 16.0, k);
            light = Light { az: 214.0, el: 32.0, ..HOME };
        }
        "uv" => {
            let mut w = Geo::default();
            let mut buds = vec![];
            for (i, (x, y, z, t)) in [
                (-34.0f32, 0.0f32, 300.0f32, 0),
                (30.0, 12.0, 282.0, 1),
                (4.0, 40.0, 322.0, 0),
                (62.0, 34.0, 306.0, 1),
                (-70.0, 34.0, 280.0, 1),
            ]
            .iter()
            .enumerate()
            {
                let top = V(*x, *y, *z);
                host::stem(
                    &mut w,
                    &sk,
                    &[V(x * 0.7, y + 10.0, 0.0), V(x * 0.85, y + 4.0, z * 0.6), top - Z * 1.0],
                    0.9,
                    V(1.0, 1.0, 0.9),
                );
                buds.push((top, *t, i as u64));
            }
            let guide = s.skin(Skin {
                kd: C4(0.80, 0.56, 0.03, 0.02),
                kt: C4(0.30, 0.20, 0.01, 0.0),
                r1: 0.35,
                f0: 0.045,
                pat: Pat::Petal { veins: 12.0 },
                ..PLAIN
            });
            let tip = s.skin(Skin {
                kd: C4(0.80, 0.57, 0.03, 0.46),
                kt: C4(0.30, 0.20, 0.01, 0.1),
                r1: 0.35,
                f0: 0.045,
                pat: Pat::Petal { veins: 12.0 },
                ..PLAIN
            });
            let white = s.skin(Skin {
                kd: C4(0.78, 0.78, 0.74, 0.07),
                kt: C4(0.3, 0.3, 0.28, 0.02),
                r1: 0.5,
                f0: 0.03,
                pat: Pat::Petal { veins: 12.0 },
                ..PLAIN
            });
            let sun_ = s.skin(Skin {
                kd: C4(0.72, 0.42, 0.03, 0.03),
                r1: 0.6,
                f0: 0.03,
                pat: Pat::Skin { cell: 0.5, deep: 0.8 },
                ..PLAIN
            });
            for (top, t, sd) in &buds {
                let mut q = Rng::new(*sd, 77);
                let m = M::at(*top).by(&M::turn(V(1.0, 0.25 * q.g(), 0.0), 0.55));
                w.ball(*top, V(5.2, 5.2, 3.2), 20, V::all(1.0), sun_);
                let n = if *t == 0 { 15 } else { 20 };
                for i in 0..n {
                    let a = i as f32 / n as f32 * 6.2831853 + 0.05 * q.g();
                    let mm =
                        m.by(&M::turn(Z, a)).by(&M::at(V(4.0, 0.0, 0.1 * (i % 3) as f32))).by(&M::turn(Y, -0.12 + 0.08 * q.g()));
                    let sd2 = q.u() * 40.0;
                    let b0 = w.f.len();
                    host::Sheet {
                        l: 17.0,
                        w: &[0.55, 0.85, 1.0, 1.0, 0.85, 0.45],
                        wide: if *t == 0 { 2.6 } else { 2.1 },
                        curl: 0.1,
                        curl2: -0.45,
                        cup: 0.2,
                        ruff: 0.2,
                        notch: 0.03,
                        cell: 0.45,
                        seed: sd2,
                        c: &|_, _| V::all(1.0),
                    }
                    .put(&mut w, &mm, if *t == 0 { tip } else { white });
                    if *t == 0 {
                        for f in b0..w.f.len() {
                            let u = w.v[w.f[f][0] as usize].uv[0];
                            if u < 0.50 + 0.05 * noise(V(sd2, u * 9.0, f as f32 * 0.01)) {
                                w.m[f] = guide;
                            }
                        }
                    }
                }
            }
            let on = stand(&w);
            let id = s.model(w);
            s.put(id, M::ONE);
            let place = M::at(buds[0].0 + V(0.0, -3.0, 7.0)).by(&M::turn(Z, -2.2)).by(&M::turn(Y, 0.15));
            let mut p = Pose::new(place, 5);
            p.error_mm = 0.03;
            p.worn = 0.1;
            let p = p.wing("fore", 16.0, 21.0, 2.0).wing("hind", 10.0, 0.0, 0.0);
            animal(&mut s, "brimstone", p, Some(&on), k);
            let place = M::at(buds[1].0 + V(2.0, -2.0, 8.0)).by(&M::turn(Z, -0.7)).by(&M::turn(Y, 0.1));
            let mut p = Pose::new(place, 6);
            p.error_mm = 0.03;
            p.worn = 0.2;
            let p = p.wing("fore", 14.0, 20.0, 2.0).wing("hind", 9.0, 0.0, 0.0);
            animal(&mut s, "peacock", p, Some(&on), k);
            mead = Some((
                host::Mead { far: 4000.0, tall: 260.0, much: 0.45, flowers: [6.0, 3.0, 8.0, 0.0], seed: 19 },
                V(0.0, 0.0, 300.0),
            ));
            v.look = V(4.0, 0.0, 300.0);
            v.eye = V(-20.0, -230.0, 470.0);
            lens(&mut v, 178.0, 16.0, k);
            light = Light { az: 222.0, el: 36.0, ..HOME };
        }
        "meadow1" | "meadow5" | "meadow50" => {
            let d = match name {
                "meadow1" => 1.0f32,
                "meadow5" => 5.0,
                _ => 50.0,
            };
            let w = host::Mead {
                far: if d > 20.0 {
                    62000.0
                } else if d > 3.0 {
                    26000.0
                } else {
                    14000.0
                },
                tall: 330.0,
                much: if d > 20.0 { 0.40 } else { 0.55 },
                flowers: [5.0, 6.0, 9.0, 6.0],
                seed: 21,
            };
            let eye = match name {
                "meadow1" => V(0.0, -900.0, 470.0),
                "meadow5" => V(0.0, -5000.0, 900.0),
                _ => V(0.0, -50000.0, 1700.0),
            };
            let look = match name {
                "meadow1" => V(60.0, 0.0, 335.0),
                "meadow5" => V(100.0, 0.0, 620.0),
                _ => V(0.0, 0.0, 1900.0),
            };
            let heads = host::meadow(&mut s, &sk, &w, &|o| {
                (o - V(eye.0, eye.1, 0.0)).len() < if d < 2.0 { 260.0 } else { 420.0 }
                    || (d < 2.0 && o.0.abs() < 60.0 + (o.1 + 900.0) * 0.22 && o.1 < -120.0)
            });
            if d > 3.0 {
                let mut b = Geo::default();
                let mut q = Rng::new(5, 5);
                for _ in 0..5200 {
                    let v0 = V(q.g(), q.g(), q.g()).unit() * q.r(0.55, 1.0);
                    let o = V(v0.0, v0.1, 0.72 + 0.78 * v0.2);
                    let a = V(q.g(), q.g(), q.g()).unit();
                    let c = a.cross(V(q.g(), q.g(), q.g())).unit();
                    let i = b.v.len() as u32;
                    let n = V(v0.0, v0.1, v0.2 + 0.4).unit();
                    for (e, f) in [(-1.0f32, 0.0f32), (0.0, -0.6), (1.0, 0.0), (0.0, 0.6)] {
                        b.v.push(Vert {
                            p: o + (a * e + c * f) * 0.055,
                            n,
                            uv: [0.5 + 0.5 * e, 0.5 + f * 0.6, 0.0, 0.0],
                            c: V::all(1.0),
                            k: 1.0,
                        });
                    }
                    b.tri(i, i + 1, i + 2, sk.leaf);
                    b.tri(i, i + 2, i + 3, sk.leaf);
                }
                let b = s.model(b);
                for i in 0..90 {
                    let x = -95000.0 + i as f32 * 2150.0 + 900.0 * r.g();
                    let y = if d > 20.0 { 42000.0 } else { 23000.0 } + 5000.0 * r.g() + 0.06 * x;
                    let z = r.r(2200.0, 6800.0) * if d > 20.0 { 1.0 } else { 0.8 };
                    let j = r.r(0.6, 1.0);
                    s.put_part(
                        b,
                        M::at(V(x, y, -300.0)).by(&M::turn(Z, r.u() * 6.0)).by(&M::cols(
                            X * (z * 0.85),
                            Y * (z * 0.85),
                            Z * z,
                            O,
                        )),
                        0.0,
                        1.0,
                        V(j, j, j),
                    );
                }
            }
            light = Light { az: 38.0, el: 13.0, haze: 0.22, cloud: 0.2, ..HOME };
            people(&mut s, &heads, eye, look, d, k.n("t", 0.0), &mut r, k);
            v.look = look;
            v.eye = eye;
            let wide = match name {
                "meadow1" => 640.0,
                "meadow5" => 4600.0,
                _ => 27000.0,
            };
            lens(
                &mut v,
                wide,
                match name {
                    "meadow1" => 5.6,
                    "meadow5" => 5.6,
                    _ => 8.0,
                },
                k,
            );
            if d > 20.0 {
                v.lens = v.lens.min(6.0);
            }
            if d > 20.0 {
                v.mist = 5.0e-6;
            }
        }
        "walk" | "hover" | "swarm" | "build" => {
            let t = k.n("t", 0.0);
            moving(&mut s, &sk, name, t, &mut v, &mut light, &mut r, k);
            if name != "swarm" {
                mead = Some((
                    host::Mead { far: 4000.0, tall: 320.0, much: 0.4, flowers: [5.0, 4.0, 8.0, 4.0], seed: 23 },
                    V(0.0, 0.0, if name == "walk" { 40.0 } else { 600.0 }),
                ));
            }
        }
        _ => return Err(crate::RequestFault::UnknownDesign),
    }
    if let Some(c) = k.v("sun") {
        light.az = c[0];
        light.el = c[1];
    }
    if let Some((w, _)) = mead {
        if !quick {
            host::meadow(&mut far, &fk, &w, &|o| o.len() < 330.0);
        }
    }
    Ok(Staged { near: s, far, view: v, light })
}
