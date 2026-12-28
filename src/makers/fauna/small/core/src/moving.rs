fn moving(s: &mut Scene, sk: &host::Skins, name: &str, t: f32, v: &mut View, light: &mut Light, r: &mut Rng, k: &Args) {
    let shutter = 1.0 / 48.0;
    match name {
        "walk" => {
            let mut w = Geo::default();
            ground(&mut w, sk, "ants", r);
            for q in &mut w.v {
                let l = q.p.0.hypot(q.p.1);
                q.p.2 += 1.3 * noise(V(q.p.0 * 0.11, q.p.1 * 0.11, 9.0)) + 0.5 * noise(V(q.p.0 * 0.4, q.p.1 * 0.4, 9.0));
                q.n = O;
                let _ = l;
            }
            let mut z = Geo::default();
            z.v = w.v.clone();
            z.f = w.f.clone();
            z.m = w.m.clone();
            renorm(&mut w);
            let on = stand(&z);
            let id = s.model(w);
            s.put(id, M::ONE);
            let f = feel(&on);
            let rest = |n: &str| {
                let rec = build::read(n);
                let mut q = Scene::default();
                let mut p = Pose::new(M::ONE, 5);
                p.error_mm = 1.0;
                p.hair = 0.0;
                let st = rec.n("stand", 1.0);
                let flat = move |p: V, d: V| {
                    if d.2 < -1e-3 {
                        let t = (-st - p.2) / d.2;
                        Some((p + d * t, Z))
                    } else {
                        None
                    }
                };
                p.ground = Some(&flat);
                let b = build::grow(&mut q, &rec, &p);
                let l = motion::legs(&rec, &b.joints, &M::ONE);
                (rec, l, st)
            };
            let (rec, l, _) = rest("rose-chafer");
            let wk = motion::Walk::new(17.0, l);
            let path = |s: f32| {
                let x = -27.0 + s;
                (V(x, 2.0 * (x * 0.06).sin(), 0.0), (0.12 * (x * 0.06).cos()).atan())
            };
            let st = wk.at(t, &path, &f, 4.0);
            let mut p = Pose::new(st.place, 5);
            p.error_mm = k.n("e", 0.045);
            p.feet = st.feet;
            p.dust = 0.35;
            let sw = (t * 5.0).sin();
            let p = p
                .turn("head", [2.0 * (t * 2.3).sin(), 3.0 * (t * 1.7).sin(), 0.0])
                .turn("feeler+", [6.0 * sw, 8.0 * (t * 3.1).sin(), 0.0])
                .turn("feeler-", [6.0 * (t * 4.4).sin(), 8.0 * (t * 3.7).cos(), 0.0]);
            build::grow(s, &rec, &p);
            let (rec, l, _) = rest("ant");
            for i in 0..5 {
                let l2: Vec<motion::Leg> = l
                    .iter()
                    .map(|l| motion::Leg { key: l.key.clone(), side: l.side, pair: l.pair, rest: l.rest, reach: l.reach })
                    .collect();
                let back = i % 2 == 1;
                let v0 = 13.0 + 2.0 * (i as f32 * 1.7).sin();
                let wk = motion::Walk::new(v0, l2);
                let x0 = -24.0 + 12.0 * i as f32;
                let y0 = -13.0 - 2.2 * (i % 2) as f32;
                let path = |s: f32| {
                    let x = if back { x0 + 26.0 - s } else { x0 + s };
                    (V(x, y0 + 1.2 * (x * 0.21).sin(), 0.0), (0.25 * (x * 0.21).cos()).atan() + if back { 3.14159 } else { 0.0 })
                };
                let st = wk.at(t + i as f32 * 0.37, &path, &f, 1.05);
                let mut p = Pose::new(st.place, 9 + i);
                p.error_mm = 0.016;
                p.feet = st.feet;
                let a = t * 7.0 + i as f32;
                let p = p
                    .turn("feeler+", [10.0 * a.sin(), 9.0 * (a * 0.7).cos(), 0.0])
                    .turn("feeler-", [10.0 * (a * 1.1).cos(), 9.0 * (a * 0.8).sin(), 0.0])
                    .turn("head", [0.0, 8.0 * (a * 0.4).sin(), 0.0]);
                build::grow(s, &rec, &p);
            }
            let c = path(17.0 * t).0;
            v.look = V(c.0 * 0.9 + 1.0, -2.0, 2.5);
            v.eye = v.look + V(20.0, -118.0, 50.0);
            lens(v, 48.0, 14.0, k);
            *light = Light { az: 150.0, el: 24.0, ..HOME };
        }
        "hover" => {
            let top = V(0.0, 0.0, 560.0);
            let mut g = Geo::default();
            host::knapweed(&mut g, sk, 4, 0.0);
            let mut w = Geo::default();
            w.add(&g, &M::at(top));
            let st = [V(16.0, 10.0, 0.0), V(6.0, 3.0, 300.0), V(-1.0, 0.0, 500.0), top + Z * 0.5];
            host::stem(&mut w, sk, &st, 1.15, V(1.0, 1.0, 0.9));
            let on = stand(&w);
            let id = s.model(w);
            s.put(id, M::ONE);
            let go = 0.9;
            let u = (t - go).max(0.0);
            let lift = 30.0 * u * u / (0.35 + u) * 2.2;
            let sway = motion::drift(4.0, t * 0.9) * (5.0 * smooth(0.0, 0.8, u));
            let place = M::at(top + V(1.5 - 26.0 * u * u / (0.6 + u), -4.0 - 3.0 * u, 30.0 + lift) + sway)
                .by(&M::turn(Z, -0.42 + 0.35 * u))
                .by(&M::turn(Y, 0.16 - 0.45 * smooth(0.0, 0.5, u) + 0.12 * smooth(0.6, 1.4, u)))
                .by(&M::turn(X, 0.08 * sway.0 * 0.1));
            let mut p = Pose::new(place, 5);
            p.error_mm = k.n("e", 0.03);
            p.worn = 0.35;
            p.dust = 0.35;
            let on_ = smooth(0.45, 0.85, t);
            let hz = 150.0f32;
            if on_ < 0.02 {
                p.wings.insert("fore".into(), vec![WingPose { up: 24.0, sweep: -48.0, twist: 10.0 }]);
                p.wings.insert("hind".into(), vec![WingPose { up: 19.0, sweep: -46.0, twist: 8.0 }]);
            } else {
                let n = 20;
                let ph = t * hz;
                let turns = shutter * hz;
                let full = 125.0 * on_;
                let mk = |sw: f32| -> Vec<WingPose> {
                    (0..n)
                        .map(|i| {
                            let a = (ph + turns * i as f32 / n as f32) * 6.2831853;
                            WingPose {
                                up: lerp(22.0, 18.0, on_) + 0.5 * full * a.cos(),
                                sweep: lerp(-48.0, sw, on_),
                                twist: 35.0 * on_ * a.sin(),
                            }
                        })
                        .collect()
                };
                p.wings.insert("fore".into(), mk(4.0));
                p.wings.insert("hind".into(), mk(-6.0));
            }
            let hangs = smooth(0.0, 0.25, u);
            if u > 0.03 {
                for (l, a) in [("fore", [-34.0, -8.0, 0.0]), ("mid", [-46.0, 24.0, 0.0]), ("rear", [-52.0, 30.0, 0.0])] {
                    p.turn.insert(l.into(), [a[0] * hangs, a[1] * hangs, 0.0]);
                }
            }
            p.turn.insert("abdomen".into(), [6.0 + 3.0 * (t * 9.0).sin() * (1.0 - hangs) - 10.0 * hangs, 12.0, 0.0]);
            p.turn.insert("head".into(), [-10.0 + 8.0 * hangs, 6.0, 0.0]);
            let rec = build::read("bumblebee");
            if u <= 0.03 {
                let f = feel(&on);
                p.ground = Some(&f);
                build::grow(s, &rec, &p);
            } else {
                build::grow(s, &rec, &p);
            }
            v.look = top + V(-8.0, -2.0, 38.0);
            v.eye = top + V(30.0, -190.0, 62.0);
            lens(v, 66.0, 13.0, k);
            *light = Light { az: -28.0, el: 27.0, ..HOME };
        }
        "swarm" => {
            let pond = s.skin(Skin { kd: C4(0.012, 0.016, 0.012, 0.01), r1: 0.05, f0: 0.02, ..PLAIN });
            let mut w = Geo::default();
            w.sheet(300, 300, false, pond, &|u, v| {
                let q = |t: f32| {
                    let s = 2.0 * t - 1.0;
                    16000.0 * s * (0.08 + 0.92 * s * s)
                };
                let (x, y) = (q(u), q(v));
                Vert {
                    p: V(x, y, 0.5 * noise(V(x * 0.006, y * 0.012, t * 0.4)) + 0.2 * noise(V(x * 0.03, y * 0.05, t * 0.8))),
                    n: O,
                    uv: [u, v, x, y],
                    c: V::all(1.0),
                    k: 1.0,
                }
            });
            let id = s.model(w);
            s.put(id, M::ONE);
            let mut tuft = vec![];
            for t in 0..5 {
                let mut g = Geo::default();
                let mut q = Rng::new(90 + t, 3);
                for _ in 0..22 {
                    let a = q.u() * 6.28;
                    host::blade(
                        &mut g,
                        sk,
                        V(a.cos(), a.sin(), 0.0) * (170.0 * q.u().sqrt()),
                        a,
                        q.r(0.02, 0.16),
                        q.r(700.0, 1700.0),
                        q.r(5.0, 9.0),
                        q.r(0.05, 0.5),
                        q.u() < 0.2,
                        &mut q,
                        12.0,
                    );
                }
                tuft.push(s.model(g));
            }
            for _ in 0..1500 {
                let y = r.r(3800.0, 14000.0);
                let x = r.r(-9000.0, 9000.0);
                if y < 5200.0 + 1700.0 * noise(V(x * 0.0005, 1.0, 1.0)) {
                    continue;
                }
                s.put(tuft[(r.u() * 5.0) as usize % 5], M::at(V(x, y, -6.0)).by(&M::turn(Z, r.u() * 6.28)));
            }
            let blur = |a: f32| -> Vec<WingPose> {
                (0..8)
                    .map(|i| WingPose { up: 14.0 + 48.0 * (i as f32 / 8.0 * 6.2832 + a).cos(), sweep: 6.0, twist: 0.0 })
                    .collect()
            };
            let dl: Vec<Doll> = (0..3).map(|q| doll(s, "midge", 60 + q, 0.10, &[("fore", blur(q as f32))], &[])).collect();
            for (c, n, sd) in [
                (V(-150.0, 900.0, 1250.0), 620usize, 3u64),
                (V(1500.0, 3300.0, 1700.0), 420, 4),
                (V(-1900.0, 4200.0, 1500.0), 420, 5),
            ] {
                for i in 0..n {
                    let (a, b) = (motion::midge(sd, i, n, t), motion::midge(sd, i, n, t + shutter));
                    let yaw = (b.1 - a.1).atan2(b.0 - a.0);
                    let d = &dl[i % 3];
                    for h in 0..4 {
                        let p = c + mix(a, b, h as f32 / 4.0);
                        let m = M::at(p).by(&M::turn(Z, yaw));
                        for (id, tt, x, y) in d {
                            let (x, y) = (x.max(h as f32 / 4.0), y.min((h + 1) as f32 / 4.0));
                            if x < y {
                                s.put_part(*id, m.by(tt), x, y, V::all(1.0));
                            }
                        }
                    }
                }
            }
            v.look = V(0.0, 900.0, 1080.0);
            v.eye = V(150.0, -2100.0, 1000.0);
            lens(v, 2100.0, 5.6, k);
            v.mist = 1.6e-5;
            *light = Light { az: 92.0, el: 6.5, haze: 0.25, cloud: 0.15, ..HOME };
        }
        _ => {
            let hub = V(0.0, 0.0, 600.0);
            let n = 28usize;
            let turns = 24usize;
            let done = (t / k.n("whole", 6.0)).min(1.0);
            let at = |a: f32, q: f32| hub + V(q * a.cos(), 0.0, q * a.sin());
            let ang = |i: usize| i as f32 / n as f32 * 6.2831853 + 0.02 * noise(V(i as f32 * 3.3, 1.0, 1.0));
            let rad = |i: usize| 116.0 * (1.0 + 0.14 * (2.0 * ang(i) + 0.4).cos() - 0.12 * ang(i).sin());
            let mut w = Geo::default();
            let c = |_: f32| V(0.93, 0.93, 0.90);
            for i in 0..n {
                w.strand(&[at(ang(i), 1.5), at(ang(i), rad(i) + 24.0)], &|_| 0.018, &c, sk.hair);
                for j in 0..5 {
                    w.strand(
                        &[at(ang(i), 3.0 + 1.5 * j as f32), at(ang(i + 1), 3.0 + 1.5 * j as f32 + 0.05)],
                        &|_| 0.014,
                        &c,
                        sk.hair,
                    );
                }
            }
            for i in 0..n {
                w.strand(&[at(ang(i), rad(i) + 24.0), at(ang(i + 1), rad((i + 1) % n) + 24.0)], &|_| 0.026, &c, sk.hair);
            }
            for i in 0..5 {
                let a = 0.45 + 1.2566 * i as f32;
                w.strand(&[at(a, 122.0), at(a, 260.0)], &|_| 0.028, &c, sk.hair);
            }
            let all = turns * n;
            let put = done * all as f32;
            let place_of = |k: usize| {
                let i = k % n;
                let q = 1.0 - k as f32 / all as f32;
                at(ang(i), 24.0 + (rad(i) - 24.0) * q)
            };
            for k in 0..put as usize {
                let (a, b) = (place_of(k), place_of(k + 1));
                let m = (a + b) * 0.5 - Z * 0.25;
                w.strand(&[a, m, b], &|_| 0.017, &c, sk.hair);
            }
            for k in 0..(all / 5) {
                let q = 1.0 - k as f32 * 5.0 / all as f32;
                if (1.0 - q) * all as f32 > put {
                    let i = k % n;
                    let f = |i: usize, q: f32| at(ang(i), 24.0 + (rad(i % n) - 24.0) * q);
                    w.strand(&[f(i, q), f(i + 1, q - 5.0 / all as f32)], &|_| 0.010, &c, sk.hair);
                }
            }
            let id = s.model(w);
            s.put(id, M::ONE);
            let kk = put as usize;
            let fr = put.fract();
            let now = mix(place_of(kk), place_of(kk + 1), smooth(0.0, 0.7, fr));
            let out = (now - hub).unit();
            let go = V(-out.2, 0.0, out.0);
            let body = now - out * 5.0 + V(0.0, -4.0, 0.0) + go * 3.0;
            let place = M::cols(go, (-Y).cross(go), -Y, body);
            let mut h = Geo::default();
            h.sheet(2, 2, false, sk.hair, &|u, v| Vert {
                p: hub + V(400.0 * (u - 0.5), 0.0, 400.0 * (v - 0.5)),
                n: O,
                uv: [u, v, 0.0, 0.0],
                c: V::all(1.0),
                k: 1.0,
            });
            let on = stand(&h);
            let f = feel(&on);
            let rec = build::read("spider");
            let mut p = Pose::new(place, 5);
            p.error_mm = k.n("e", 0.05);
            p.ground = Some(&f);
            for (j, l) in ["one", "two", "three", "four"].iter().enumerate() {
                for (q, g) in ["+", "-"].iter().enumerate() {
                    let a = (put * 0.5 + 0.25 * j as f32 + 0.5 * q as f32) * 6.2832;
                    p.turn.insert(format!("{l}{g}"), [8.0 * a.sin().max(0.0), 9.0 * a.cos(), 0.0]);
                }
            }
            build::grow(s, &rec, &p);
            v.look = hub;
            v.eye = hub + V(-60.0, -560.0, 20.0);
            lens(v, 330.0, 9.0, k);
            *light = Light { az: 36.0, el: 16.0, haze: 0.25, ..HOME };
        }
    }
}
fn renorm(g: &mut Geo) {
    let mut n = vec![O; g.v.len()];
    for t in &g.f {
        let q = |i: u32| g.v[i as usize].p;
        let e = (q(t[1]) - q(t[0])).cross(q(t[2]) - q(t[0]));
        for i in t {
            n[*i as usize] += e;
        }
    }
    for (v, n) in g.v.iter_mut().zip(n) {
        v.n = n.unit();
    }
}
