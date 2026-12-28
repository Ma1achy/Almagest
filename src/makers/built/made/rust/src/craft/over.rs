pub fn over(o: &O) -> Result<(Scene, Cam), crate::request::Fault> {
    let id = o.get("id").cloned().unwrap_or("winged-carrier".into());
    let mut ch = changes(o);
    let wing = id.starts_with("winged") || id == "kite-home";
    if wing {
        ch.push(("state.open".into(), g(o, "open", 1.0).to_string()))
    }
    let loose = g(o, "loose", 0.0) > 0.0;
    if loose {
        ch.push(("state.apart".into(), "1".into()))
    }
    let c = try_make(&id, &ch)?;
    let mut s = Scene::new();
    s.loose = loose;
    s.stars = g(o, "stars", 0.0);
    let (se, sa) = (g(o, "sunup", 24.0).to_radians(), g(o, "sunaz", 70.0).to_radians());
    s.suns.push(sun(v(se.cos() * sa.sin(), se.cos() * sa.cos(), se.sin()), g(o, "au", 1.0)));
    let high = g(o, "high", 260.0) * 1e3;
    let rw = g(o, "rw", 6371.0) * 1e3;
    let kind = match o.get("kind").map(|s| s.as_str()) {
        Some("ice") => Kind::Ice,
        Some("bare") => Kind::Bare,
        _ => Kind::Living,
    };
    let mut w = Globe::new(v(0., 0., -rw - high), rw, kind, g(o, "world", 4.0) as u32);
    w.cloud = g(o, "cloud", 0.45);
    w.sea = g(o, "wet", 0.05);
    w.towns = g(o, "towns", 0.0);
    w.turn = M::rot(v(g(o, "tx", 0.4), 0.7, 0.5), g(o, "turn", 1.3));
    if g(o, "world", 4.0) > 0.0 {
        s.far.push(Box::new(w))
    }
    let att = M::rot(v(0., 0., 1.), g(o, "yaw", 0.0).to_radians())
        .mul(&M::rot(v(1., 0., 0.), g(o, "pitch", 90.0).to_radians()))
        .mul(&M::rot(v(0., 0., 1.), g(o, "roll", 0.0).to_radians()));
    let only = |n: &str| !wing || n.starts_with("orbiter");
    let (mut lo, mut hi) = (V::all(1e30), V::all(-1e30));
    for p in &c.pieces {
        if only(&p.name) {
            for t in &p.m.t {
                for q in t.p {
                    let q = p.at.ap(v(q[0] as f64, q[1] as f64, q[2] as f64));
                    lo = v(lo.0.min(q.0), lo.1.min(q.1), lo.2.min(q.2));
                    hi = v(hi.0.max(q.0), hi.1.max(q.1), hi.2.max(q.2))
                }
            }
        }
    }
    let mid = (lo + hi) * 0.5;
    let size = (hi - lo).len() * 0.5;
    let t = T::new(att, -att.ap(mid));
    c.put(&mut s, &t, &only);
    for l in &c.lamps {
        s.lamp(t.ap(l.0), l.1, l.2, l.3)
    }
    if g(o, "fire", 0.0) > 0.0 {
        for j in jets(&c, &t, &|f| !f.small || c.fires.iter().all(|f| f.small), 0.0, g(o, "t", 1.0), g(o, "fire", 0.0)) {
            j.lamps(&mut s);
            s.far.push(Box::new(j))
        }
        if let Some(f) = c.fires.iter().find(|f| f.burn == Burn::Fusion) {
            s.far.push(Box::new(Torch {
                p: t.ap(f.p),
                dir: t.m.ap(f.dir).norm(),
                r: f.re,
                long: f.re * 90.0,
                jet: c.get("jet"),
                hot: 1.0,
            }));
            s.lamp(t.ap(f.p) + t.m.ap(f.dir).norm() * f.re * 2.0, f.re, 2.0e4 * (f.re / 10.0).powi(2), 12000.0)
        }
    }
    if o.contains_key("with") {
        let b = try_make(&o["with"], &[])?;
        let p = v(g(o, "wx", 30.0), g(o, "wy", 10.0), g(o, "wz", -6.0));
        let a = M::rot(v(0.3, 0.5, 1.0), g(o, "wturn", 1.0));
        b.put(&mut s, &T::new(a, p), &|_| true);
        for l in &b.lamps {
            s.lamp(T::new(a, p).ap(l.0), l.1, l.2, l.3)
        }
    }
    if g(o, "traffic", 0.0) > 0.0 {
        let n = g(o, "traffic", 0.0) as u64;
        for k in 0..n {
            let f = super::traffic::flier(9, k, 9.81, rw, 86164.0);
            let q = f.at(g(o, "t", 0.0));
            let p = v(q.0, q.1, q.2) + v(0., 0., -rw - high);
            s.points.push((p, V::all(g(o, "lamp", 1.0))))
        }
    }
    let (az, el) = (g(o, "az", 30.0).to_radians(), g(o, "el", 14.0).to_radians());
    let lens = g(o, "lens", 40.0);
    let dist = size * g(o, "far", 1.0) * lens / 18.0;
    let e = v(el.cos() * az.sin(), -el.cos() * az.cos(), el.sin()) * dist;
    Ok((s, cam(e, v(g(o, "lx", 0.0), g(o, "ly", 0.0), g(o, "lz", 0.0)) * size, v(0., 0., 1.), lens)))
}
