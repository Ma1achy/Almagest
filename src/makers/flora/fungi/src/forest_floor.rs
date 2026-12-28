pub fn moss_at(f: &Floor, x: f32, y: f32) -> f32 {
    let q = V(x, y, f.seed as f32 * 3.1);
    smooth(-0.05, 0.10, fbm(q * (1.0 / 210.0), 4) + 0.9 * (f.moss - 0.5))
}
pub fn floor(sc: &mut Scene, p: &Pal, bed: &mut Bed, f: &Floor, st: &[Stand], eye: V, to: V) {
    let mut g = Rng::new(f.seed, 21);
    let clear = |x: f32, y: f32, r: f32| st.iter().all(|s| (s.0 - x).powi(2) + (s.1 - y).powi(2) > (s.2 + r).powi(2));
    let view = V(to.0 - eye.0, to.1 - eye.1, 0.0).unit();
    let mid = V(to.0, to.1, 0.0);
    let spot = |g: &mut Rng, r: f32| -> V {
        let q = r * g.u().sqrt();
        let a = g.r(0.0, TAU);
        mid + V(q * a.cos(), q * a.sin(), 0.0)
    };
    let seen = |c: V| (c - eye).dot(view) > -60.0;
    let near_eye = |c: V, r: f32| {
        let e = V(c.0 - eye.0, c.1 - eye.1, 0.0);
        e.len() < r
    };
    sc.land = Some((bed.twin(), mid));
    if soil_only() {
        return;
    }
    let soil = bed.mesh(p, mid, 0.7, 60_000.0);
    sc.once(soil, M::ID);
    let area = |r: f32| PI * r * r * 1e-6;
    let nr = f.near;
    let crumb: Vec<u32> = (0..10)
        .map(|_| {
            let l = lump(&mut g, 11, p.crumb, 0.7);
            sc.add(l)
        })
        .collect();
    for _ in 0..(area(nr) * f.crumbs) as usize {
        let c = spot(&mut g, nr);
        if !seen(c) {
            continue;
        }
        let s = 0.45 * (0.75 * g.g()).exp();
        let s = s.min(4.0);
        let z = bed.top(c.0, c.1);
        sc.put(
            crumb[(g.n() % 10) as usize],
            M::stand(V(c.0, c.1, z + 0.2 * s), V(g.g(), g.g(), 1.5).unit(), g.r(0.0, TAU), s),
            g.r(0.5, 2.0),
        );
        if s > 1.5 {
            bed.raise(c.0, c.1, s, z + s)
        }
    }
    let need: Vec<u32> = (0..12)
        .map(|_| {
            let l = g.r(12.0, 24.0);
            let mut m = Mesh::default();
            let b = g.r(-0.1, 0.1) * l;
            let tone = g.r(0.3, 1.6);
            tube(
                &mut m,
                8,
                6,
                p.needle,
                |t| V((t - 0.5) * l, b * 4.0 * t * (1.0 - t), 0.0),
                |t, a| 0.48 * (1.0 - 0.5 * (2.0 * t - 1.0).abs().powi(6)) * (1.0 - 0.35 * a.sin().abs()),
                |_, _, _| [tone, 0.3, 0.0, 0.0],
            );
            sc.add(m)
        })
        .collect();
    let lay = |g: &mut Rng, sc: &mut Scene, bed: &mut Bed, k: u32, r: f32, th: f32| {
        let c = spot(g, r);
        if !seen(c) || !clear(c.0, c.1, 3.0) {
            return;
        }
        let (z, n) = bed.rest(c.0, c.1, 9.0);
        sc.put(
            k,
            M::stand(V(c.0, c.1, z + th), (n + V(g.g(), g.g(), 0.0) * 0.12).unit(), g.r(0.0, TAU), g.r(0.8, 1.2)),
            g.r(0.5, 1.5),
        )
    };
    for i in 0..(area(nr * 1.4) * f.needles) as usize {
        lay(&mut g, sc, bed, need[i % 12], nr * 1.4, 0.4)
    }
    for _ in 0..(area(nr * 1.6) * f.twigs) as usize {
        let (l, r) = (g.r(35.0, 190.0), g.r(0.7, 3.0));
        let c = spot(&mut g, nr * 1.6);
        if !seen(c) || !clear(c.0, c.1, l * 0.4) || near_eye(c, 110.0) {
            continue;
        }
        let t = twig(&mut g, l, r, p.bark);
        let (z, n) = bed.rest(c.0, c.1, l * 0.4);
        let m = M::stand(V(c.0, c.1, z + r * 0.8), n, g.r(0.0, TAU), 1.0);
        for k in 0..12 {
            let q = m.p(V((k as f32 / 11.0 - 0.5) * l, 0.0, r));
            bed.raise(q.0, q.1, r, q.2)
        }
        let k = sc.add(t);
        sc.put(k, m, g.r(0.6, 1.5))
    }
    if f.moss > 0.0 {
        let sh: Vec<u32> = (0..32)
            .map(|i| {
                let l = moss(&mut g, f.feather != (i % 3 == 0), p.moss);
                sc.add(l)
            })
            .collect();
        let r = nr * 1.5;
        let n = (area(r) * 1e4 * if f.feather { 5.0 } else { 9.0 }) as usize;
        let mut hi = vec![];
        for _ in 0..n {
            let c = spot(&mut g, r);
            let w = moss_at(f, c.0, c.1);
            if g.u() > w || !seen(c) || !clear(c.0, c.1, -1.0) || near_eye(c, 45.0) {
                continue;
            }
            let z = bed.soil(c.0, c.1);
            let s = g.r(0.75, 1.2) * mix(0.55, 1.0, w);
            let kind = (noise(V(c.0, c.1, 5.0) * 0.022) > 0.1) as usize;
            sc.put(
                sh[((g.n() % 11) as usize * 3 + if kind == 1 { 0 } else { 1 + (g.n() % 2) as usize }) % 32],
                M::stand(V(c.0, c.1, z - 2.0), V(g.g() * 0.38, g.g() * 0.38, 1.0), g.r(0.0, TAU), s),
                g.r(0.6, 1.4),
            );
            if g.u() < 0.6 {
                hi.push((c.0, c.1, z + 11.0 * s))
            }
        }
        for (x, y, z) in hi {
            bed.raise(x, y, 5.0, z)
        }
    }
    if f.moss > 0.0 && nr > 600.0 {
        let pads: Vec<u32> = (0..6)
            .map(|_| {
                let mut m = Mesh::default();
                for _ in 0..46 {
                    let l = moss(&mut g, f.feather, p.moss);
                    let (r, a) = (34.0 * g.u().sqrt(), g.r(0.0, TAU));
                    m.append(
                        &l,
                        &M::stand(
                            V(r * a.cos(), r * a.sin(), -2.0),
                            V(g.g() * 0.25, g.g() * 0.25, 1.0),
                            g.r(0.0, TAU),
                            g.r(0.8, 1.2),
                        ),
                    )
                }
                sc.add(m)
            })
            .collect();
        let (r0, r1) = (nr * 1.45, nr * 7.0);
        let n = (area(r1) * 420.0) as usize;
        for _ in 0..n {
            let q = (r0 * r0 + (r1 * r1 - r0 * r0) * g.u()).sqrt();
            let a = g.r(0.0, TAU);
            let c = mid + V(q * a.cos(), q * a.sin(), 0.0);
            if g.u() > moss_at(f, c.0, c.1) || !seen(c) || !clear(c.0, c.1, 5.0) || near_eye(c, 250.0) {
                continue;
            }
            sc.put(
                pads[(g.n() % 6) as usize],
                M::stand(V(c.0, c.1, bed.soil(c.0, c.1)), V(g.g() * 0.08, g.g() * 0.08, 1.0), g.r(0.0, TAU), g.r(0.8, 1.3)),
                g.r(0.6, 1.4),
            )
        }
    }
    if f.shrubs > 0.0 {
        let sh: Vec<u32> = (0..5)
            .map(|_| {
                let l = spray(&mut g, Leaf::Beech, 330, p.fresh, p.bark, 0.25);
                sc.add(l)
            })
            .collect();
        for _ in 0..(area(9000.0) * f.shrubs) as usize {
            let q = 9000.0 * g.u().sqrt();
            let a = g.r(0.0, TAU);
            let c = mid + V(q * a.cos(), q * a.sin(), 0.0);
            let w = smooth(0.02, 0.22, fbm(V(c.0, c.1, 77.0) * (1.0 / 1700.0), 3));
            if g.u() > w || !clear(c.0, c.1, 90.0) || near_eye(c, 900.0) {
                continue;
            }
            let s = g.r(0.28, 0.50);
            sc.put(
                sh[(g.n() % 5) as usize],
                M::stand(V(c.0, c.1, bed.soil(c.0, c.1) + 170.0 * s), V(g.g() * 0.35, g.g() * 0.35, 1.0), g.r(0.0, TAU), s),
                g.r(0.5, 1.6),
            )
        }
    }
    if f.leaves > 0.0 {
        let mut kinds = |g: &mut Rng, nv: usize, n: usize| -> Vec<u32> {
            (0..n)
                .map(|_| {
                    let l = leaf(f.leaf, g, nv, p.leaf);
                    sc.add(l)
                })
                .collect()
        };
        let fine = kinds(&mut g, 100, 34);
        let coarse = kinds(&mut g, 18, 24);
        for (r0, r1, k) in [(0.0, nr, 1.0), (nr, 2600f32.max(nr * 3.2), 1.0), (2600f32.max(nr * 3.2), 11_000.0, 0.45)] {
            let n = ((area(r1) - area(r0)) * f.leaves * k) as usize;
            for _ in 0..n {
                let q = (r0 * r0 + (r1 * r1 - r0 * r0) * g.u()).sqrt();
                let a = g.r(0.0, TAU);
                let c = mid + V(q * a.cos(), q * a.sin(), 0.0);
                if !seen(c) || !clear(c.0, c.1, 13.0) || near_eye(c, 90.0) {
                    continue;
                }
                let (z, n) = bed.rest(c.0, c.1, 20.0);
                let up = (n + V(g.g(), g.g(), 0.0) * 0.16).unit();
                let flip = if g.u() < 0.4 { -1.0 } else { 1.0 };
                let k = if q < nr { fine[(g.n() % 34) as usize] } else { coarse[(g.n() % 24) as usize] };
                sc.put(
                    k,
                    M::stand(V(c.0, c.1, z + 0.8), up * flip, g.r(0.0, TAU), if r1 > 3000.0 { 1.6 } else { g.r(0.8, 1.15) }),
                    g.r(0.55, 1.5),
                );
                bed.raise(c.0, c.1, 13.0, z + 1.1)
            }
        }
    }
    for _ in 0..(area(1500.0) * f.grass) as usize {
        let c = spot(&mut g, 1500.0);
        let e = V(c.0 - eye.0, c.1 - eye.1, 0.0);
        let al = e.dot(view);
        if !seen(c)
            || !clear(c.0, c.1, 4.0)
            || near_eye(c, 260.0)
            || (al < V(to.0 - eye.0, to.1 - eye.1, 0.0).len() + 40.0 && (e - view * al).len() < 150.0)
        {
            continue;
        }
        let q = grass(&mut g, p.grass);
        let k = sc.add(q);
        for _ in 0..3 {
            let (x, y) = (c.0 + g.g() * 9.0, c.1 + g.g() * 9.0);
            sc.put(
                k,
                M::stand(V(x, y, bed.soil(x, y) - 2.0), V(g.g() * 0.1, g.g() * 0.1, 1.0), g.r(0.0, TAU), g.r(0.7, 1.1)),
                1.0,
            )
        }
    }
}
pub static CROWN: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(100);
pub static SOIL: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
