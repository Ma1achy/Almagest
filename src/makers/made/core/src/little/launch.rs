pub fn launch_set(o: &O, kind: BandKind) -> (Scene, Cam) {
    let _ = kind;
    let mut s = Scene::new();
    ready_paint(&mut s);
    let path = o.get("flight").cloned().unwrap_or("out/flight.txt".into());
    let k = Rocket::read(&path);
    let base = 6.4;
    let el = g(o, "sunup", 6.0).to_radians();
    let az = g(o, "sunaz", 1.0).to_radians();
    let sd = v(az.cos() * el.cos(), az.sin() * el.cos(), el.sin());
    s.suns.push(sun(sd, 1.0));
    let (ex, ey) = (g(o, "ex", -668.0), g(o, "ey", -458.0));
    let eh = g(o, "eh", 1.55);
    let eye = v(ex, ey, shore(ex, ey) + eh);
    let look =
        if o.contains_key("lz") { v(g(o, "lx", 0.0), g(o, "ly", 0.0), g(o, "lz", 40.0)) } else { v(0., 0., g(o, "lookh", 24.0)) };
    site(&mut s, eye, look, o);
    if g(o, "grass", 1.0) > 0.0 {
        meadow(&mut s, eye, look, &shore, 60.0, 9000, 0.25)
    }
    if g(o, "tower", 1.0) > 0.0 {
        tower(&mut s, &k, base, false)
    }
    if g(o, "crowd", 9.0) > 0.0 {
        folk(&mut s)
    }
    s.stars = 0.0;
    (s, Cam { eye, look, up: v(0., 0., 1.), lens: g(o, "lens", 32.0), open: g(o, "open", 0.0), sharp: g(o, "sharp", 60.0) })
}
pub fn launch_act(s: &mut Scene, o: &O, kind: BandKind, eye: V, look: V, t: f64) {
    let b = Band::new(kind);
    let path = o.get("flight").cloned().unwrap_or("out/flight.txt".into());
    let k = Rocket::read(&path);
    let base = 6.4;
    let a = k.at(t);
    let body = v(a.east, 0., base + a.h);
    let end = k.path.last().map_or(0.0, |p| p.t);
    let over = k.events.iter().rev().find(|e| ["break", "fire", "ground", "part"].contains(&e.0.as_str())).cloned();
    let whole = t < end - 0.05 || k.path.is_empty();
    let headless = k.has("order-chute");
    let wind = v(g(o, "wx", 2.4), g(o, "wy", 3.4), 0.);
    let mut puffs = trail(&k, t.min(end), base, wind, end);
    let mut fires = vec![];
    let skyl = b.body(9000.0) * (g(o, "skylight", 5.0) / b.body(9000.0).lum() / PI * 0.5);
    if whole {
        let from = a.stage;
        let (m, _) = rocket(&k, from, a.boosters > 0, !headless);
        let tilt = M::rot(v(0., 1., 0.), a.lean);
        let t0 = T::new(tilt.mul(&M::rot(v(0., 0., 1.), g(o, "roll", 0.4) + 0.01 * t)), body);
        s.place(m, t0);
        let d = t0.m.ap(v(0., 0., -1.));
        if a.thrust > 0.0 {
            let st = &k.stages[from];
            let (fuel, r) = (st.fuel.clone(), st.r);
            let len = r * 14.0;
            let T0 = match fuel.as_str() {
                "hydrogen" => 1500.0,
                "solid" => 2450.0,
                _ => 2150.0,
            };
            puffs.extend(jet(body, d, r * 0.72, len, T0, k.seed));
            let flow = jet_light(a.thrust, &fuel);
            fires.push((body + d * (r * 3.0), flow, 2100.0));
            s.lamp(body + d * (r * 4.0), r * 1.5, flow, 2100.0);
            if a.boosters > 0 {
                if let Some((n, br, _, bt)) = k.booster {
                    for j in 0..n {
                        if k.has("booster-dead") && j == 0 {
                            continue;
                        }
                        let an = TAU * (j as f64 + 0.5) / n as f64 + 0.35;
                        let p = t0.ap(v(an.cos(), an.sin(), 0.) * (k.stages[0].r + br * 1.15));
                        puffs.extend(jet(p, d, br * 0.7, br * 24.0, 2500.0, k.seed + j as u64));
                        let f = jet_light(bt, "solid");
                        fires.push((p + d * (br * 5.0), f, 2400.0));
                        s.lamp(p + d * (br * 6.0), br, f, 2400.0)
                    }
                }
            }
        }
    }
    if !whole {
        if let Some((_, te, _)) = &over {
            let p = v(a.east, 0., base + a.h.max(0.0));
            let fuel = g(o, "fuel", k.stages.iter().skip(a.stage).take(2).map(|x| x.prop).sum::<f64>() * 0.35);
            let prev = k.at(end - 1.0);
            let vel = v(a.east - prev.east, 0., (a.h - prev.h) * if a.h < 5.0 { 0.0 } else { 1.0 });
            let (l, hot, r) = blast(p, fuel, t - te, vel, k.seed);
            puffs.extend(l);
            if hot > 0.0 {
                let flow = 4.0 * PI * r * r * PI * b.body(hot * 0.86).lum() * 0.55;
                fires.push((p, flow, hot));
                for i in 0..5 {
                    let mut q = R::new(k.seed, 60 + i);
                    s.lamp(p + q.ball() * (r * 0.4) + v(0., 0., r * 0.4), r * 0.35, flow / 5.0, hot * 0.9)
                }
            }
            let mut q = R::new(k.seed, 50);
            let age = t - te;
            for i in 0..46 {
                let sp = q.ball() * q.r(12.0, 58.0) + vel * 0.7;
                let fall = v(0., 0., -4.9 * age * age);
                let mut pp = p + sp * (age / (1.0 + age * 0.12)) + fall;
                let gnd = shore(pp.0, pp.1).max(0.0);
                let down = pp.2 < gnd;
                if down {
                    pp.2 = gnd
                }
                let mut m = Mesh::new();
                let z = q.r(0.4, 2.2);
                let paint = [P::CREAM, P::BRICK, P::TIN, P::COPPER, P::SOOT][q.i(5)];
                let sg = q.r(0.6, 2.2);
                with(&mut m, paint, |m| {
                    m.turned(&T::ONE, &[(k.stages[0].r, -z), (k.stages[0].r * 1.01, z)], 10, 0.0, sg, 0.6, W)
                });
                s.put_mesh(m, T::new(M::rot(q.ball(), q.r(0., 6.) + age * q.r(1., 5.) * if down { 0.0 } else { 1.0 }), pp), i);
                if !down && i % 2 == 0 {
                    for j in 0..16 {
                        let ta = age * (1.0 - j as f64 / 16.0 * 0.8);
                        let pj = p + sp * (ta / (1.0 + ta * 0.12)) + v(0., 0., -4.9 * ta * ta);
                        puffs.push(Puff {
                            p: pj + wind * (age - ta),
                            r: 0.7 + 1.1 * (age - ta),
                            thick: 0.35 / (1.0 + age - ta),
                            hot: if j < 2 { 1150.0 } else { 300.0 },
                            white: 0.45,
                        })
                    }
                }
            }
            for c in 0..k.crew {
                let mut q = R::new(k.seed, 90 + c as u64);
                let sp = v(q.r(-1., 1.), q.r(-1., 1.), q.r(0.3, 1.0)).norm() * 30.0 + vel * 0.5;
                let pp = p + sp * age.min(4.0) + v(0., 0., -3.0 * age * age.min(4.0));
                if pp.2 > shore(pp.0, pp.1) {
                    ball_crew(s, pp, c as u64)
                }
            }
        }
    }
    if headless {
        let sway = 0.1;
        let pp = v(-4.0, -9.0, base);
        for (n, dx, dy, a) in [("wave", -2.6, -2.2, 0.9), ("up", 1.7, -1.6, 1.3), ("both", 3.2, -0.6, 1.5)] {
            s.place(person(n, Dress::Suit, 1.6), T::new(M::rot(v(0., 0., 1.), a), pp + v(dx, dy, 0.)))
        }
        let mut m = Mesh::new();
        let (cab, _) = {
            let mut kk = k.clone();
            let l = kk.stages.len();
            kk.stages = vec![kk.stages[l - 1].clone()];
            kk.stages[0].len = kk.stages[0].r * 1.3;
            kk.struts = 2;
            kk.fins = 4;
            kk.span = 0.0;
            kk.booster = None;
            rocket(&kk, 1, false, true)
        };
        m.add(&cab, &T::ONE);
        s.place(m, T::new(M::rot(v(0.3, 1., 0.), sway), pp));
        {
            let mut m = Mesh::new();
            with(&mut m, P::ROPE, |m| {
                for i in 0..4 {
                    let a = TAU * i as f64 / 4.0;
                    m.rod(pp + v(0., 0., 3.0), pp + v(0.45 * a.cos(), 0.45 * a.sin(), 1.75), 0.016, 6, W)
                }
            });
            s.place(m, T::ONE)
        }
        s.place(chute(4.6, 6.0), T::new(M::rot(v(0.4, 1., 0.), 0.16), pp + v(0., 0., 3.0)))
    }
    let fume = Fume::new(puffs, 0.95, g(o, "lump", 9.0), fires, skyl, 17);
    s.far.push(Box::new(Within { air: sky_orb("here", &b, o, 6.24e6, 14.0), fume }));
    crowd(s, eye, look, o, t)
}
fn ball_crew(s: &mut Scene, p: V, i: u64) {
    let mut m = Mesh::new();
    let mut q = R::new(i, 3);
    let t = T::new(M::rot(q.ball(), q.r(0., 1.2)), p);
    with(&mut m, P::CANVAS, |m| m.ball(&t, 0.85, 40, W));
    with(&mut m, P::BAND, |m| m.torus(&t, 0.84, 0.05, 40, 8, W));
    with(&mut m, P::BELLJAR, |m| m.ball(&T::at(t.ap(v(0.2, 0., 0.95))), 0.23, 28, W));
    with(&mut m, P::S1, |m| m.ball(&T::at(t.ap(v(0.2, 0., 0.93))), 0.15, 20, W));
    s.place(m, T::ONE)
}
thread_local! { static FOLK: std::cell::RefCell<std::collections::HashMap<&'static str, usize>> = Default::default(); }
fn folk(s: &mut Scene) {
    for n in ["up", "both", "stand", "wave", "sit"] {
        let i = s.mesh(person(n, Dress::Smock, 3.0));
        FOLK.with(|f| f.borrow_mut().insert(n, i));
    }
}
