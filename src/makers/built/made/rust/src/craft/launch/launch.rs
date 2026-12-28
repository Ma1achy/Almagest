pub fn launch(o: &O) -> Result<(Scene, Cam), crate::request::Fault> {
    let mut ch = changes(o);
    let t = g(o, "t", -60.0);
    ch.push(("state.pad".into(), g(o, "frost", 1.0).to_string()));
    let c = try_make(&o.get("id").cloned().unwrap_or("three-to-the-moon".into()), &ch)?;
    let (_, rec) = load(&c.id, &ch);
    let hd = Hand::of(&rec);
    let mut s = Scene::new();
    s.stars = g(o, "stars", 0.0);
    let (se, sa) = (g(o, "sunup", 4.0).to_radians(), g(o, "sunaz", 60.0).to_radians());
    let sd = v(se.cos() * sa.sin(), se.cos() * sa.cos(), se.sin());
    s.suns.push(sun(sd, 1.0));
    sky(&mut s, 0.0, g(o, "cloud", 0.35), g(o, "world", 4.0) as u32, g(o, "turn", 1.3));
    let site = pad::site(&mut s, &c, step(-1.0, 3.0, t), &hd, g(o, "lamps", 1.0) > 0.0, rec.seed);
    pad::coast(&mut s, site.half + 14.0, g(o, "land", 11.0) as u32, g(o, "sea", 1400.0));
    let d = c.design.clone().ok_or(crate::request::Fault::InvalidRecord)?;
    let hold = g(o, "wait", 3.0);
    let ride = d.fly().0;
    let at = |t: f64| -> (V, V) {
        let u = t - hold;
        if u <= 0.0 || ride.is_empty() {
            return (v(0., 0., site.deck), v(0., 0., -1.));
        }
        let i = ((u / 0.25) as usize).min(ride.len() - 2);
        let (a, b) = (&ride[i], &ride[i + 1]);
        let f = (u - a.t).max(0.0) / 0.25;
        let f = f.min(1.0);
        (
            v(-(mix(a.x, b.x, f) - d.world.turn * (a.t + f * 0.25)), 0.0, site.deck + mix(a.h, b.h, f)),
            v(-a.nose.cos() * step(100.0, 900.0, a.h), 0., -a.nose.sin()).norm(),
        )
    };
    let (p, dn) = at(t);
    let place = T::new(M::look(-dn, v(1., 0., 0.)), p);
    let place = T::new(if dn.2 < -0.99999 { M::ONE } else { place.m }, p);
    c.put(&mut s, &place, &|_| true);
    let (sl, sk) = air_light(&s, sd);
    let wind = v(g(o, "wx", 1.2), g(o, "wy", 0.6), 0.0);
    if t > 0.0 {
        let on = step(0.0, 1.2, t);
        let pa = 1.013e5 * (-(p.2) / 7600.0f64).exp();
        let firing: Vec<Jet> = jets(
            &c,
            &place,
            &|f| (f.stage == 0 || (c.fires.iter().any(|q| q.stage == 0) && d.stages[0].side > 0 && f.stage == 1)) && !f.small,
            pa,
            t,
            on,
        );
        let mut l2 = vec![];
        for mut j in firing {
            let room = p.2 - 1.0;
            if p.2 < j.long && room < j.long {
                j.long = j.long.min((room / -j.dir.2.min(-0.2)).max(j.all * 0.8) + 0.0).max(1.0);
            }
            let n0 = s.lamps.len();
            j.lamps(&mut s);
            for l in &s.lamps[n0..] {
                l2.push((l.p, l.flow, l.kelvin, l.r))
            }
            s.far.push(Box::new(j))
        }
        let tail = d.stages[0].r * if d.stages[0].side > 0 { 1.6 } else { 1.0 };
        let b = d.stages[0].fuel.b;
        let puffs = pad::clouds(t, c.get("thrust") * step(0.0, 1.0, t), b, &|tb| at(tb), tail, site.half, 7, wind, hold);
        if g(o, "smoke", 1.0) > 0.0 {
            l2.sort_by(|a, b| b.1.total_cmp(&a.1));
            l2.truncate(10);
            let l2: Vec<_> = l2.into_iter().step_by(2).map(|l| (l.0, l.1 * 2.0, l.2, l.3)).collect();
            s.far.push(Box::new(Smoke::new(
                &puffs,
                g(o, "res", 110.0) as usize,
                sd,
                sl,
                sk,
                &l2,
                0.0,
                21,
                wind * t + v(0., 0., 1.0 * t),
                (site.half * 0.75).max(1.0),
            )))
        }
    } else {
        let puffs = pad::breath(&c, site.deck, t, wind * 1.3, 3);
        if !puffs.is_empty() {
            s.far.push(Box::new(Smoke::new(
                &puffs,
                g(o, "res", 110.0) as usize,
                sd,
                sl,
                sk,
                &[],
                0.0,
                21,
                wind * t - v(0., 0., 1.2 * t),
                0.42 * d.stages[0].r.max(0.4),
            )))
        }
    }
    let h = c.tall;
    let (az, dist) = (g(o, "az", 20.0).to_radians(), g(o, "dist", 3.2) * h);
    let e = v(az.sin() * dist, -az.cos() * dist, g(o, "eye", 2.0));
    let look = v(g(o, "lx", 0.0) * h, 0.0, g(o, "lz", 0.6) * h + if g(o, "track", 0.0) > 0.0 { p.2 } else { 0.0 });
    Ok((s, cam(e, look, v(0., 0., 1.), g(o, "lens", 50.0))))
}
