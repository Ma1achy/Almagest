pub fn soil_only() -> bool {
    SOIL.load(std::sync::atomic::Ordering::Relaxed)
}
pub fn wood(sc: &mut Scene, p: &Pal, bed: &Bed, f: &Floor, sky: &Sky, eye: V, to: V, gap: f32) {
    if soil_only() {
        return;
    }
    let mut g = Rng::new(f.seed, 33);
    let view = V(to.0 - eye.0, to.1 - eye.1, 0.0).unit();
    let sp: Vec<u32> = (0..6)
        .map(|_| {
            let l = spray(&mut g, f.leaf, 260, p.fresh, p.bark, f.autumn);
            sc.add(l)
        })
        .collect();
    let yel: Vec<u32> = (0..4)
        .map(|_| {
            let l = spray(&mut g, f.leaf, 260, p.leaf, p.bark, 1.0);
            sc.add(l)
        })
        .collect();
    let shut = |c: V, r: f32| -> bool {
        let q = c - to;
        let s = q.dot(sky.sun);
        s > 0.0 && (q - sky.sun * s).len() < gap + r
    };
    let mut done: Vec<V> = vec![];
    let mut tries = 0;
    let trunks: Vec<(u32, f32)> = (0..5)
        .map(|_| {
            let r = g.r(70.0, 190.0);
            let mut m = Mesh::default();
            let sd = g.r(0.0, 99.0);
            let mat = if f.white { p.birch } else { p.bark };
            let b = V(g.g(), g.g(), 0.0) * 260.0;
            tube(
                &mut m,
                420,
                120,
                mat,
                |t| V(0.0, 0.0, -150.0 + 14_000.0 * t) + b * (t * (1.0 - t) * 3.0),
                |t, a| {
                    let z = 14_000.0 * t;
                    r * (1.0 - 0.6 * t) * (1.0 + 0.5 * (-z / 260.0).exp())
                        + if f.white { 1.5 * noise(V(a * 3.0, z * 0.01, sd)) } else { bark(a * r, z, sd, 9.0).0 }
                },
                |t, a, _| {
                    let z = 14_000.0 * t;
                    if f.white {
                        let k = noise(V(a.cos() * 1.6, a.sin() * 1.6, z * 0.021 + sd))
                            + 0.5 * noise(V(a.cos() * 4.0, a.sin() * 4.0, z * 0.07 + sd));
                        let low = smooth(900.0, 100.0, z + 300.0 * noise(V(a.cos() * 2.0, a.sin() * 2.0, sd)));
                        [0.25 + 0.3 * sat(noise(V(a.cos(), a.sin(), z * 0.004))), smooth(0.40, 0.55, k + 0.6 * low), 0.0, 0.0]
                    } else {
                        [0.5 * sat(noise(V(a.cos() * 3.0, a.sin() * 3.0, z * 0.004))), 0.4, 0.0, 0.0]
                    }
                },
            );
            (sc.add(m), r)
        })
        .collect();
    while done.len() < f.trees && tries < f.trees * 30 {
        tries += 1;
        let q = f.from + 26_000.0 * g.u().powf(0.7);
        let a = g.r(0.0, TAU);
        let c = V(to.0 + q * a.cos(), to.1 + q * a.sin(), 0.0);
        let e = V(c.0 - eye.0, c.1 - eye.1, 0.0);
        if e.len() < 900.0
            || (e.dot(view) > 0.0 && e.len() < 2600.0 && (e.dot(view) / e.len()) > 0.93)
            || done.iter().any(|d| (*d - c).len() < 1100.0)
            || shut(V(c.0, c.1, sky.sun.2 / V(sky.sun.0, sky.sun.1, 0.0).len().max(0.05) * q), 260.0)
        {
            continue;
        }
        done.push(c);
        let (k, _) = trunks[(g.n() % 5) as usize];
        sc.put(
            k,
            M::stand(V(c.0, c.1, bed.soil(c.0, c.1) - 60.0), V(g.g() * 0.03, g.g() * 0.03, 1.0), g.r(0.0, TAU), g.r(0.7, 1.25)),
            1.0,
        );
        let n = (150.0 * f.crown * CROWN.load(std::sync::atomic::Ordering::Relaxed) as f32 * 0.01) as usize;
        let (lo, hi, w) = (g.r(2600.0, 5200.0), g.r(9500.0, 14_500.0), g.r(1300.0, 2600.0));
        for _ in 0..n {
            let t = g.u();
            let z = mix(lo, hi, t);
            let r = w * (1.0 - (2.0 * t - 0.8).powi(2) * 0.5).max(0.15) * g.u().sqrt();
            let a = g.r(0.0, TAU);
            let s = V(c.0 + r * a.cos(), c.1 + r * a.sin(), z);
            if shut(s, 330.0) {
                continue;
            }
            let k = if g.u() < f.autumn * 0.8 { yel[(g.n() % 4) as usize] } else { sp[(g.n() % 6) as usize] };
            sc.put(k, M::stand(s, V(g.g() * 0.35, g.g() * 0.35, 1.0), g.r(0.0, TAU), g.r(0.9, 1.6)), g.r(0.6, 1.4))
        }
    }
    for _ in 0..(f.trees * 6) {
        let q = g.r(3500.0, 30_000.0);
        let a = g.r(0.0, TAU);
        let c = V(to.0 + q * a.cos(), to.1 + q * a.sin(), 0.0);
        let e = V(c.0 - eye.0, c.1 - eye.1, 0.0);
        if e.len() < 2800.0 {
            continue;
        }
        let k = if g.u() < f.autumn * 0.5 { yel[(g.n() % 4) as usize] } else { sp[(g.n() % 6) as usize] };
        for _ in 0..4 {
            let s = V(c.0 + g.g() * 380.0, c.1 + g.g() * 380.0, bed.soil(c.0, c.1) + g.r(60.0, 900.0));
            if shut(s, 330.0) {
                continue;
            }
            sc.put(k, M::stand(s, V(g.g() * 0.3, g.g() * 0.3, 1.0), g.r(0.0, TAU), g.r(0.8, 1.4)), 1.0)
        }
    }
}
pub fn guests(sc: &mut Scene, p: &Pal, b: &Mesh, at: &M, g: &mut Rng, dew: usize, grit: usize, needles: usize, big: f32) {
    let d = drop(p.water);
    let d = sc.add(d);
    for (q, n) in land(b, g, dew, |_, n| n.2 > 0.05) {
        let s = (big * (0.55 * g.g()).exp()).clamp(0.08, 2.0 * big);
        sc.put(d, M::stand(at.p(q), (at.d(n) + UP * 0.1).unit(), 0.0, s), 1.0)
    }
    let l = lump(g, 9, p.crumb, 0.8);
    let l = sc.add(l);
    for (q, n) in land(b, g, grit, |_, n| n.2 > 0.2) {
        sc.put(l, M::stand(at.p(q), at.d(n), g.r(0.0, TAU), 0.30 * (0.7 * g.g()).exp()), g.r(0.5, 2.0))
    }
    for (q, n) in land(b, g, needles, |_, n| n.2 > 0.55) {
        let t = twig(g, 17.0, 0.42, p.needle);
        let k = sc.add(t);
        let nn = at.d(n).unit();
        sc.put(k, M::stand(at.p(q) + nn * 0.5, nn, g.r(0.0, TAU), g.r(0.6, 1.0)), 1.0)
    }
}
