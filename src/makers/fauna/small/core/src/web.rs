/// source: orb-web 25-30 radii
fn web(g: &mut Geo, k: &host::Skins, hub: V, s: &mut Scene, r: &mut Rng) -> Geo {
    let n = 28;
    let silk = |g: &mut Geo, a: V, b: V, w: f32, sag: f32| {
        let p: Vec<V> = (0..=6)
            .map(|i| {
                let t = i as f32 / 6.0;
                a + (b - a) * t - Z * (sag * 4.0 * t * (1.0 - t))
            })
            .collect();
        g.strand(&p, &|_| w, &|_| V(0.93, 0.93, 0.90), k.hair);
    };
    let mut an: Vec<f32> = (0..n).map(|i| (i as f32 + 0.3 * (r.u() - 0.5)) / n as f32 * 6.2831853).collect();
    an.push(an[0] + 6.2831853);
    let far = |a: f32| 150.0 * (1.0 + 0.16 * (2.0 * a + 0.4).cos() - 0.18 * a.sin());
    let at = |a: f32, d: f32| hub + V(d * a.cos(), 1.6 * noise(V(d * a.cos() * 0.01, d * a.sin() * 0.01, 2.0)), d * a.sin());
    let mut drop = Geo::default();
    drop.ball(O, V::all(1.0), 12, V::all(1.0), k.dew);
    let drop = s.model(drop);
    let mut bead = |p: V, q: f32| s.put(drop, M::at(p).by(&M::size(q)));
    for i in 0..n {
        let a = an[i];
        silk(g, at(a, 2.0), at(a, far(a)), 0.012, 0.0);
        let mut d = 30.0;
        while d < far(a) {
            bead(at(a, d), r.r(0.05, 0.13));
            d += r.r(1.6, 5.0);
        }
    }
    let c: Vec<f32> = vec![0.45, 1.5, 2.55, 3.75, 5.2];
    for i in 0..5 {
        let (a, b) = (at(c[i], 215.0), at(c[(i + 1) % 5], 215.0));
        silk(g, a, b, 0.022, -4.0);
        silk(g, a, a + (a - hub) * 1.3, 0.024, 0.0);
    }
    for j in 0..5 {
        for i in 0..n {
            silk(
                g,
                at(an[i], 3.0 + 1.6 * j as f32 + 0.057 * i as f32),
                at(an[i + 1], 3.0 + 1.6 * j as f32 + 0.057 * (i + 1) as f32),
                0.010,
                0.0,
            );
        }
    }
    let turns = 31;
    for j in 0..turns {
        for i in 0..n {
            let f = |i: usize| {
                let t = (j as f32 + i as f32 / n as f32) / turns as f32;
                let a = an[i % n];
                let up = 0.5 + 0.5 * a.sin();
                24.0 + (far(a) - 34.0) * t.powf(1.0 + 0.12 * up) + 0.35 * noise(V(j as f32 * 3.7, i as f32 * 1.9, 4.0))
            };
            if j > 24 && noise(V(j as f32 * 0.9, i as f32 * 0.25, 8.0)) > 0.35 {
                continue;
            }
            let (a, b) = (at(an[i], f(i)), at(an[i + 1], f(i + 1)));
            let l = (b - a).len();
            let sag = 0.055 * l + 0.10;
            silk(g, a, b, 0.008, sag);
            let q0 = r.r(0.16, 0.26);
            let gap = 0.95;
            let m = (l / gap) as usize;
            for q in 1..m {
                let t = (q as f32 + 0.25 * r.g()) / m as f32;
                let big = if q % 3 == 0 { 1.0 } else { 0.55 };
                bead(a + (b - a) * t - Z * (sag * 4.0 * t * (1.0 - t) + 0.02), q0 * big * r.r(0.75, 1.15));
            }
        }
    }
    let mut h = Geo::default();
    h.sheet(4, 4, false, k.hair, &|u, v| Vert {
        p: hub + V(60.0 * (u - 0.5), 0.0, 60.0 * (v - 0.5)),
        n: O,
        uv: [u, v, 0.0, 0.0],
        c: V::all(1.0),
        k: 1.0,
    });
    h
}
