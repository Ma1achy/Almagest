fn ground(g: &mut Geo, k: &host::Skins, kind: &str, r: &mut Rng) {
    let far = if kind == "crab" { 900.0 } else { 300.0 };
    let sand = kind == "crab";
    let ants = kind == "ants";
    let f = |x: f32, y: f32| {
        let q = V(x, y, 3.0);
        if sand {
            2.5 * noise(q * 0.012) + 0.7 * noise(q * 0.05) + 0.35 * noise(q * 0.35)
        } else if ants {
            2.0 * noise(q * 0.02) + 0.45 * noise(q * 0.14) + 0.16 * noise(q * 0.9) + 0.06 * noise(q * 3.1)
        } else {
            5.0 * noise(q * 0.02) + 1.6 * noise(q * 0.09) + 0.5 * noise(q * 0.4) + 0.2 * noise(q * 1.7)
        }
    };
    let n = 620;
    let warp = |t: f32| {
        let s = 2.0 * t - 1.0;
        far * s * (0.12 + 0.88 * s.abs().powf(1.6))
    };
    let c = if sand {
        V(2.7, 2.6, 2.35)
    } else if ants {
        V(3.4, 3.5, 3.3)
    } else {
        V(0.8, 0.75, 0.7)
    };
    g.sheet(n, n, false, k.soil, &|u, v| {
        let (x, y) = (warp(u), warp(v));
        Vert { p: V(x, y, f(x, y)), n: O, uv: [u, v, x, y], c: c * (1.0 + 0.2 * noise(V(x * 0.05, y * 0.05, 1.0))), k: 1.0 }
    });
    let (m, big) = if sand {
        (26000, 0.42)
    } else if ants {
        (9000, 0.16)
    } else {
        (7000, 0.55)
    };
    let near = if sand {
        170.0
    } else if ants {
        34.0
    } else {
        80.0
    };
    for _ in 0..m {
        let a = r.u() * 6.2831853;
        let d = near * r.u().powf(0.6);
        let (x, y) = (d * a.cos(), d * a.sin());
        let s = big * (0.45 + 1.4 * r.u().powi(3));
        let hue = r.u();
        let c = if hue < 0.55 {
            V(1.6, 1.45, 1.2)
        } else if hue < 0.8 {
            V(1.0, 0.75, 0.55)
        } else if hue < 0.93 {
            V(0.45, 0.43, 0.42)
        } else {
            V(2.4, 2.4, 2.3)
        };
        pebble(g, V(x, y, f(x, y) + s * 0.2), s, r.u() * 90.0, c * 0.9, k.stone, 5);
    }
    let many = if sand {
        46
    } else if ants {
        26
    } else {
        30
    };
    for _ in 0..many {
        let a = r.u() * 6.2831853;
        let d = near * r.r(0.32, 1.7);
        let (x, y) = (d * a.cos(), d * a.sin());
        let s = if sand {
            r.r(3.0, 17.0)
        } else if ants {
            r.r(0.4, 1.5)
        } else {
            r.r(1.0, 5.0)
        };
        if d < s + if sand {
            58.0
        } else if ants {
            9.0
        } else {
            26.0
        } {
            continue;
        }
        let j = r.r(0.5, 1.25);
        pebble(g, V(x, y, f(x, y) + s * 0.15), s, r.u() * 90.0, V(j, j * 0.96, j * 0.90), k.stone, 26);
    }
    if sand {
        for _ in 0..12 {
            let a = r.u() * 6.28;
            let d = r.r(75.0, 210.0);
            let o = V(d * a.cos(), d * a.sin(), 1.0);
            for _ in 0..14 {
                let y = r.u() * 6.28;
                let m = M::look(V(o.0, o.1, f(o.0, o.1) + r.r(0.5, 4.0)), V(y.cos(), y.sin(), r.r(0.0, 0.25)), Z);
                let sd = r.u() * 40.0;
                host::Sheet {
                    l: r.r(18.0, 60.0),
                    w: &[0.3, 0.8, 1.0, 0.7, 0.9, 0.3],
                    wide: r.r(2.0, 5.0),
                    curl: 0.1,
                    curl2: -0.6,
                    cup: 0.1,
                    ruff: 3.0,
                    notch: 0.1,
                    cell: 0.9,
                    seed: sd,
                    c: &|_, _| V(0.28, 0.22, 0.13),
                }
                .put(g, &m, k.dry);
            }
        }
    }
}
fn pebble(g: &mut Geo, o: V, s: f32, seed: f32, c: V, m: u32, n: usize) {
    let ax = V(1.0 + 0.35 * noise(V(seed, 1.5, 0.5)), 1.0 + 0.35 * noise(V(seed, 5.5, 0.5)), 0.72);
    g.sheet(n, n * 2, true, m, &|u, v| {
        let (a, b) = (u * 3.14159265, -v * 6.2831853);
        let d = V(a.sin() * b.cos(), a.sin() * b.sin(), a.cos());
        let q = 1.0
            + 0.32 * noise(d * 1.1 + V(seed, 0.0, 0.0))
            + 0.12 * noise(d * 2.9 + V(seed, 3.0, 0.0))
            + if n > 12 { 0.03 * noise(d * 9.0 + V(seed, 3.0, 0.0)) } else { 0.0 };
        Vert {
            p: o + d * ax * (s * q),
            n: O,
            uv: [u, v, u * s * 3.0, v * s * 6.0],
            c: c * (1.0 + 0.15 * noise(d * 2.0 + V(seed, 8.0, 0.0))),
            k: 1.0,
        }
    });
}
fn litter(g: &mut Geo, k: &host::Skins, n: usize, r: &mut Rng, few: bool) {
    for i in 0..n {
        let a = r.u() * 6.2831853;
        let d = if few { r.r(16.0, 60.0) } else { 95.0 * r.u().sqrt() };
        let l = r.r(34.0, 62.0) * if few { 0.35 } else { 1.0 };
        let y = r.u() * 6.28;
        let j = r.r(0.45, 1.1);
        let sd = r.u() * 40.0;
        let m = M::at(V(
            d * a.cos() - 0.5 * l * y.cos(),
            d * a.sin() - 0.5 * l * y.sin(),
            2.4 + 0.24 * i as f32 * if few { 0.0 } else { 1.0 },
        ))
        .by(&M::turn(Z, y))
        .by(&M::turn(X, 0.16 * r.g()))
        .by(&M::turn(Y, 0.08 * r.g()));
        let c = V(j * 1.1, j * r.r(0.72, 0.98), j * r.r(0.5, 0.85));
        host::Sheet {
            l,
            w: &[0.08, 0.5, 0.9, 1.0, 0.92, 0.66, 0.3, 0.03],
            wide: l * 0.27,
            curl: 0.35 * r.g(),
            curl2: 0.4 * r.g(),
            cup: 0.20 * r.g(),
            ruff: 0.055 * l,
            notch: 0.0,
            cell: 0.55,
            seed: sd,
            c: &|u, v| c * (1.0 + 0.35 * noise(V(u * 3.0, v * 2.0, sd))),
        }
        .put(g, &m, k.dry);
    }
    for _ in 0..if few { 4 } else { 9 } {
        let a = r.u() * 6.28;
        let q = r.u() * 6.28;
        let d = r.r(22.0, 70.0);
        let l = r.r(14.0, 40.0) * if few { 0.3 } else { 1.0 };
        let o = V(d * a.cos(), d * a.sin(), 4.0 + 3.0 * r.u());
        let p: Vec<V> = (0..7)
            .map(|i| {
                let t = i as f32 / 6.0;
                o + V(q.cos(), q.sin(), 0.02 * r.g()) * (l * t) + V(r.g(), r.g(), r.g()) * (0.01 * l)
            })
            .collect();
        let rad = 0.02 * l + 0.2;
        g.tube(&curve(&p, 5), &|t| rad * (1.0 - 0.4 * t), 12, V(0.9, 0.8, 0.7), k.bark);
    }
}
fn wet(g: &mut Geo, on: &Geo, k: &host::Skins, per: f32, big: f32, r: &mut Rng, ok: &dyn Fn(V) -> bool) {
    let mut q = Geo::default();
    for (i, f) in on.f.iter().enumerate() {
        let v = [on.v[f[0] as usize], on.v[f[1] as usize], on.v[f[2] as usize]];
        if ok(v[0].p) && on.m[i] == k.dry {
            let b = q.v.len() as u32;
            q.v.extend_from_slice(&v);
            q.tri(b, b + 1, b + 2, 0);
        }
    }
    host::dew(g, &q, k, per * 4.0, big, r);
}
