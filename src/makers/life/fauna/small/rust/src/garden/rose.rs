pub fn rose(g: &mut Geo, k: &Skins, seed: u64) {
    let mut r = Rng::new(seed, 22);
    for i in 0..5 {
        let a = i as f32 * 1.2566371 + 0.10 * r.g();
        let m = M::turn(Z, a)
            .by(&M::at(V(1.6, 0.0, 0.35 * (i % 2) as f32)))
            .by(&M::turn(Y, -0.10 - 0.10 * r.u()))
            .by(&M::turn(X, 0.10 + 0.05 * r.g()));
        let sd = r.u() * 50.0;
        Sheet {
            l: 25.0 * r.r(0.94, 1.06),
            w: &[0.10, 0.34, 0.64, 0.88, 1.0, 1.0, 0.86, 0.66, 0.30],
            wide: 13.5,
            curl: 0.55 + 0.2 * r.g(),
            curl2: -0.75 + 0.3 * r.g(),
            cup: 0.20,
            ruff: 1.5,
            notch: 0.055,
            cell: 0.28,
            seed: sd,
            c: &|u, y| {
                let t = smooth(0.12, 0.85, u + 0.10 * noise(V(u * 4.0, y * 5.0, sd)) + 0.10 * y.abs());
                mix(V(1.38, 1.36, 1.25), V(1.36, 0.80, 0.94), t * (0.72 + 0.22 * noise(V(y * 7.0, u * 2.0, sd))).max(0.2))
            },
        }
        .put(g, &m, k.petal);
    }
    for i in 0..5 {
        let a = (i as f32 + 0.5) * 1.2566371 + 0.1 * r.g();
        let m = M::turn(Z, a).by(&M::at(V(1.5, 0.0, -0.6))).by(&M::turn(Y, 0.5));
        Sheet {
            l: 15.0,
            w: &[1.0, 0.95, 0.6, 0.35, 0.25, 0.05],
            wide: 2.4,
            curl: -0.7,
            curl2: 0.3,
            cup: 0.2,
            ruff: 0.3,
            notch: 0.0,
            cell: 0.5,
            seed: i as f32,
            c: &white,
        }
        .put(g, &m, k.leaf);
    }
    g.ball(V(0.0, 0.0, 0.6), V(2.3, 2.3, 1.3), 14, V(0.75, 0.62, 0.20), k.pollen);
    g.ball(V(0.0, 0.0, 2.0), V(1.0, 1.0, 1.1), 10, V(0.85, 0.95, 0.50), k.pollen);
    for i in 0..18 {
        let a = i as f32 * 2.4;
        let q = 0.8 * (i as f32 / 18.0).sqrt();
        g.ball(V(q * a.cos(), q * a.sin(), 3.0 - 0.6 * q), V::all(0.26), 6, V(0.9, 0.95, 0.55), k.pollen);
    }
    let n = 115;
    for i in 0..n {
        let q = (i as f32 + 0.5) / n as f32;
        let a = i as f32 * 2.3999632 + 0.2 * r.g();
        let b = V(a.cos(), a.sin(), 0.0) * (2.0 + 0.9 * q) + Z * 0.9;
        let l = lerp(4.5, 8.5, q) * r.r(0.85, 1.12);
        let el = lerp(1.25, 0.42, q) + 0.13 * r.g();
        let d = V(a.cos() * el.cos(), a.sin() * el.cos(), el.sin());
        let sidev = V(-a.sin(), a.cos(), 0.0) * (0.25 * r.g());
        let p: Vec<V> = (0..=7)
            .map(|j| {
                let t = j as f32 / 7.0;
                b + d * (l * t) + (Z * 0.18 + sidev * 0.4) * (l * t * t)
            })
            .collect();
        g.tube(&p, &|t| 0.13 * (1.0 - 0.35 * t), 6, V(1.4, 1.25, 0.62), k.petal);
        let e = p[7];
        let old = r.u() < 0.3;
        let m = M::look(e, V(r.g(), r.g(), 0.4 * r.g()).unit(), d);
        let c = if old { V(0.62, 0.42, 0.28) } else { V(1.0, 0.92, 0.75) };
        let sd = r.u() * 90.0;
        let sz = r.r(0.62, 0.92);
        let bow = r.r(-0.35, 0.5);
        for sgn in [-1.0f32, 1.0] {
            let mut z = Geo::default();
            let sh = if old { 0.34 } else { 0.14 };
            z.sheet(16, 24, true, k.pollen, &|u, v| {
                let (a, b) = (u * 3.14159265, -v * 6.2831853);
                let d = V(a.sin() * b.cos(), a.sin() * b.sin(), a.cos());
                let n = noise(d * 2.1 + V(sd, sgn * 3.0, 0.0)) + 0.6 * noise(d * 5.0 + V(sd, 1.0, sgn));
                let slit = (-(d.1 * sgn - 0.35 - 0.2 * d.0).powi(2) * 40.0).exp() * smooth(-0.2, 0.3, d.2);
                let q = (1.0 + sh * n - 0.35 * slit) * sz;
                let x = d.0 * 0.66 * q;
                V::all(0.0);
                Vert {
                    p: V(x, (0.18 + 0.05 * noise(V(sd, sgn, 2.0))) * sgn + d.1 * 0.22 * q, 0.1 + d.2 * 0.27 * q - bow * x * x),
                    n: O,
                    uv: [u, v, u * 2.0, v * 1.8],
                    c: c * (1.0 + 0.35 * n) * (1.0 - 0.55 * slit),
                    k: 1.0,
                }
            });
            g.add(&z, &m);
        }
        for _ in 0..if old { 8 } else { 34 } {
            let q = e + V(r.g(), r.g(), r.g()).unit() * r.r(0.3, 0.62);
            g.ball(q, V::all(0.026), 4, V::all(1.25), k.pollen);
        }
    }
    for _ in 0..500 {
        let a = r.u() * 6.28;
        let q = 3.0 + 11.0 * r.u() * r.u();
        g.ball(V(q * a.cos(), q * a.sin(), 0.62 + 0.026 * q * q * 0.3), V::all(0.028), 4, V::all(1.2), k.pollen);
    }
}
pub fn leaf(g: &mut Geo, k: &Skins, m: &M, l: f32, wide: f32, seed: f32, cell: f32) {
    let n = (l / 2.3).round();
    Sheet {
        l,
        w: &[0.05, 0.50, 0.84, 1.0, 0.98, 0.84, 0.58, 0.28, 0.02],
        wide,
        curl: 0.18,
        curl2: -0.55,
        cup: 0.22,
        ruff: 0.05 * wide,
        notch: 0.0,
        cell,
        seed,
        c: &white,
    }
    .put(g, &M(m.0), k.leaf);
    let b = g.v.len();
    let _ = (n, b);
    let line: Vec<V> = (0..=20)
        .map(|i| {
            let t = i as f32 / 20.0;
            let a = |u: f32| 0.18 * u - 0.55 * u * u * u;
            let mut p = O;
            for j in 0..40 {
                let u = t * (j as f32 + 0.5) / 40.0;
                p += V(a(u).cos(), 0.0, a(u).sin()) * (t * l / 40.0);
            }
            m.pt(p - Z * 0.06)
        })
        .collect();
    g.tube(&line, &|t| 0.022 * wide * (1.3 - t), 8, V(1.2, 1.2, 1.0), k.stem);
}
pub fn rose_spray(g: &mut Geo, k: &Skins, m: &M, seed: u64) {
    let mut r = Rng::new(seed, 23);
    let tip: Vec<V> = (0..=5)
        .map(|i| {
            let t = i as f32 / 5.0;
            m.pt(V(62.0 * t, 5.0 * t * t, 8.0 * t - 16.0 * t * t))
        })
        .collect();
    g.tube(&curve(&tip, 6), &|t| 0.75 - 0.3 * t, 10, V(1.0, 0.9, 0.8), k.stem);
    for i in 0..7 {
        let t = if i == 6 { 1.0 } else { 0.32 + 0.27 * (i / 2) as f32 };
        let q = {
            let x = t * 5.0;
            let i = (x as usize).min(4);
            mix(tip[i], tip[i + 1], x - i as f32)
        };
        let sg: f32 = if i == 6 {
            0.0
        } else if i % 2 == 0 {
            1.0
        } else {
            -1.0
        };
        let d = m.dir(V(1.0 - 0.45 * sg.abs(), sg * 0.9, 0.05 + 0.10 * r.g())).unit();
        let mm = M::look(q, d, m.dir(Z + V(r.g(), r.g(), 0.0) * 0.12));
        leaf(g, k, &mm, 27.0 * r.r(0.85, 1.1), 8.5 * r.r(0.9, 1.1), r.u() * 40.0, 0.45);
    }
}
