pub fn part(o: &O) -> Result<(Scene, Cam), crate::request::Fault> {
    let c = try_make(&o.get("id").cloned().unwrap_or("three-to-the-moon".into()), &changes(o))?;
    let t = g(o, "t", 2.2);
    let mut s = Scene::new();
    let (se, sa) = (g(o, "sunup", 8.0).to_radians(), g(o, "sunaz", 100.0).to_radians());
    s.suns.push(sun(v(se.cos() * sa.sin(), se.cos() * sa.cos(), se.sin()), 1.0));
    let mut w = Globe::new(v(0., 0., -6.371e6 - 6.7e4), 6.371e6, Kind::Living, 4);
    w.cloud = 0.5;
    w.turn = M::rot(v(0.4, 0.7, 0.5), g(o, "turn", 1.3));
    s.far.push(Box::new(Dome(w)));
    let lean = M::rot(v(0., 1., 0.), g(o, "lean", 62.0).to_radians());
    let low = |n: &str| n == "stage0" || n == "inter0" || n.starts_with("side");
    let j = c.joints.first().copied().unwrap_or(0.0);
    let up = T::new(lean, -lean.ap(v(0., 0., j)));
    let gap = 0.5 * 9.0 * t * t * 0.35 + 1.4 * t;
    let fall = lean.mul(&M::rot(v(0.3, 1.0, 0.0), 0.012 * t * t));
    let dn = T::new(fall, -fall.ap(v(0., 0., j)) - lean.ap(v(0., 0., gap)));
    c.put(&mut s, &up, &|n| !low(n));
    c.put(&mut s, &dn, &low);
    let on = step(1.2, 2.0, t);
    if on > 0.0 {
        for j in jets(&c, &up, &|f| f.stage == 1, 6.0, t, on) {
            j.lamps(&mut s);
            s.far.push(Box::new(j))
        }
    }
    let d = lean.ap(v(0., 0., 1.));
    let sy = c.design.as_ref().and_then(|d| d.stages.first()).ok_or(crate::request::Fault::InvalidRecord)?.r;
    let mut pf = vec![];
    let mut q = R::new(3, 3);
    for i in 0..90 {
        let a = q.r(0.0, TAU);
        let age = t - 0.4 * q.u();
        if age < 0.0 {
            continue;
        }
        let y = lean.ap(round(a));
        let _ = i;
        pf.push(Puff {
            p: y * (sy * (1.0 + 1.8 * age * q.r(0.6, 1.2))) - d * (gap * 0.3 + age * 9.0 * q.u()),
            r: sy * (0.25 + 0.9 * age),
            k: 0.10 / (sy * (0.3 + age * age)),
            al: 0.98,
        })
    }
    let b = Band::new(BandKind::Visible);
    let sd = v(se.cos() * sa.sin(), se.cos() * sa.cos(), se.sin());
    let sl = s.suns[0].see(V::default(), &b).2;
    s.far.push(Box::new(Smoke::new(&pf, 70, sd, sl, V::all(0.6), &[], -1e9, 5, V::default(), sy * 0.7)));
    let h = c.tall;
    let (az, el) = (g(o, "az", 20.0).to_radians(), g(o, "el", 10.0).to_radians());
    let e = v(el.cos() * az.sin(), -el.cos() * az.cos(), el.sin()) * (h * g(o, "far", 1.7));
    Ok((s, cam(e, d * (h * g(o, "la", 0.0)), v(0., 0., 1.), g(o, "lens", 40.0))))
}
