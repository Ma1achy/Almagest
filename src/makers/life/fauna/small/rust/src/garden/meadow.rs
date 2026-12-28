pub fn meadow(s: &mut Scene, k: &Skins, w: &Mead, clear: &dyn Fn(V) -> bool) -> Vec<(usize, V)> {
    let mut heads = vec![];
    let mut r = Rng::new(w.seed, 26);
    let mut tufts = vec![];
    for t in 0..7 {
        let mut g = Geo::default();
        let mut q = Rng::new(w.seed + t, 27);
        for _ in 0..34 {
            let a = q.u() * 6.2831853;
            let o = V(a.cos(), a.sin(), 0.0) * (24.0 * q.u().sqrt());
            blade(
                &mut g,
                k,
                o,
                a + 0.9 * q.g(),
                q.r(0.05, 0.42),
                w.tall * q.r(0.45, 1.05),
                q.r(1.3, 2.6),
                q.r(0.2, 1.7),
                q.u() < 0.13,
                &mut q,
                9.0,
            );
        }
        if t < 5 {
            for _ in 0..3 {
                let a = q.u() * 6.2831853;
                bent(
                    &mut g,
                    k,
                    V(a.cos(), a.sin(), 0.0) * 15.0,
                    a,
                    w.tall * q.r(1.15, 1.7),
                    &mut q,
                    if t % 2 == 0 { 1.0 } else { 0.35 },
                );
            }
        }
        tufts.push(s.model(g));
    }
    let mut fl = vec![];
    for t in 0..4u64 {
        let mut v = vec![];
        for i in 0..3u64 {
            let mut g = Geo::default();
            let mut q = Rng::new(w.seed + 10 * t + i, 28);
            let h = w.tall * [1.15, 1.25, 1.1, 0.7][t as usize] * q.r(0.85, 1.15);
            let top = V(q.g() * 0.08 * h, q.g() * 0.08 * h, h);
            stem(&mut g, k, &[O, top * 0.5 + V(q.g(), q.g(), 0.0) * (0.03 * h), top], 0.9, V::all(1.0));
            let m = M::at(top).by(&M::turn(V(q.g(), q.g(), 0.0) + X * 0.01, q.r(0.1, 0.5)));
            match t {
                0 => daisy(&mut g, k, &m, 20.0, i, 1.0),
                1 => {
                    let mut z = Geo::default();
                    knapweed(&mut z, k, i, 0.3);
                    g.add(&z, &M::at(top));
                }
                2 => buttercup(&mut g, k, &m, 10.5, i),
                _ => {
                    let mut z = Geo::default();
                    for j in 0..70 {
                        let q0 = 1.0 - 2.0 * (j as f32 + 0.5) / 95.0;
                        let a = j as f32 * 2.4;
                        let c = (1.0 - q0 * q0).max(0.0).sqrt();
                        let d = V(c * a.cos(), c * a.sin(), q0);
                        let j = q.r(0.8, 1.15);
                        let col = V(1.05, 0.40, 0.68) * j;
                        Sheet {
                            l: 9.0,
                            w: &[0.4, 0.8, 1.0, 0.7, 0.2],
                            wide: 1.3,
                            curl: 0.5,
                            curl2: 0.2,
                            cup: 0.9,
                            ruff: 0.1,
                            notch: 0.0,
                            cell: 1.6,
                            seed: 1.0,
                            c: &|u, _| mix(V(1.2, 1.0, 1.05), col, smooth(0.1, 0.6, u)),
                        }
                        .put(&mut z, &M::look(d * 3.5, d, Z), k.petal);
                    }
                    g.add(&z, &M::at(top));
                }
            }
            v.push((s.model(g), top));
        }
        fl.push(v);
    }
    let area = 3.14159 * w.far * w.far / 1e6;
    let n = (area * 520.0 * w.much) as usize;
    for _ in 0..n {
        let a = r.u() * 6.2831853;
        let q = w.far * r.u().sqrt();
        let o = V(a.cos(), a.sin(), 0.0) * q;
        let thin = (1.0 + q / 9000.0).min(4.0);
        if r.u() > 1.0 / (thin * thin) || clear(o) {
            continue;
        }
        let m = M::at(o).by(&M::turn(Z, r.u() * 6.28)).by(&M::cols(X * thin, Y * thin, Z, O)).by(&M::size(r.r(0.7, 1.25)));
        let j = 0.9 + 0.25 * r.u();
        s.put_part(tufts[(r.u() * 7.0) as usize % 7], m, 0.0, 1.0, V(j * r.r(0.75, 1.1), j, j * 0.9));
    }
    for t in 0..4 {
        let n = (area * w.flowers[t]) as usize;
        for _ in 0..n {
            let a = r.u() * 6.2831853;
            let mut q = w.far * r.u().sqrt();
            if noise(V(a * 2.0, q * 0.004, t as f32 * 7.0)) < -0.1 {
                q = w.far * r.u().sqrt();
            }
            let o = V(a.cos(), a.sin(), 0.0) * q;
            if clear(o) {
                continue;
            }
            let (id, top) = fl[t][(r.u() * 3.0) as usize % 3];
            let m = M::at(o).by(&M::turn(Z, r.u() * 6.28)).by(&M::size(r.r(0.8, 1.2)));
            heads.push((t, m.pt(top)));
            s.put(id, m);
        }
    }
    let mut g = Geo::default();
    let f = w.far * 1.02;
    g.sheet(60, 60, false, k.soil, &|u, v| {
        let (x, y) = ((2.0 * u - 1.0) * f, (2.0 * v - 1.0) * f);
        Vert { p: V(x, y, 6.0 * noise(V(x * 0.02, y * 0.02, 1.0))), n: O, uv: [u, v, x, y], c: V(0.9, 1.0, 0.8), k: 1.0 }
    });
    let m = s.model(g);
    s.put(m, M::ONE);
    heads
}
pub fn dew(g: &mut Geo, on: &Geo, k: &Skins, per: f32, big: f32, r: &mut Rng) {
    for f in &on.f {
        let p = [on.v[f[0] as usize].p, on.v[f[1] as usize].p, on.v[f[2] as usize].p];
        let n = (p[1] - p[0]).cross(p[2] - p[0]);
        let a = n.len() * 0.5;
        let n = n.unit();
        let n = if n.2 < 0.0 { -n } else { n };
        if r.u() < a * per {
            let q = big * r.u().powf(2.2).max(0.08);
            g.ball(p[0] + n * (q * 0.55), V::all(q), 12, V::all(1.0), k.dew);
        }
    }
}
