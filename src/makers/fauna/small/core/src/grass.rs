pub fn blade(g: &mut Geo, k: &Skins, o: V, yaw: f32, lean: f32, l: f32, wide: f32, bend: f32, dry: bool, r: &mut Rng, n: f32) {
    let j = V(1.0 + 0.16 * r.g(), 1.0 + 0.08 * r.g(), 1.0 + 0.10 * r.g());
    let m = M::at(o).by(&M::turn(Z, yaw)).by(&M::turn(Y, -(1.5708 - lean))).by(&M::turn(X, 0.3 * r.g()));
    let seed = r.u() * 50.0;
    Sheet {
        l,
        w: &[0.6, 0.9, 1.0, 0.95, 0.82, 0.55, 0.08],
        wide,
        curl: -bend * 0.6,
        curl2: -bend,
        cup: 0.35,
        ruff: wide * 0.25,
        notch: 0.0,
        cell: l / n,
        seed,
        c: &|u, _| mix(V(1.1, 1.0, 0.9), j, smooth(0.0, 0.3, u)),
    }
    .put(g, &m, if dry { k.dry } else { k.blade });
}
pub fn bent(g: &mut Geo, k: &Skins, o: V, yaw: f32, h: f32, r: &mut Rng, tight: f32) {
    let d = V(yaw.cos(), yaw.sin(), 0.0);
    let p: Vec<V> = (0..=10)
        .map(|i| {
            let t = i as f32 / 10.0;
            o + Z * (h * t * (1.0 - 0.06 * t)) + d * (h * 0.22 * t * t * t)
        })
        .collect();
    let c = V(1.5, 1.15, 0.75);
    g.tube(&p, &|t| 0.7 - 0.42 * t, 5, c, k.stem);
    let n = 64;
    for i in 0..n {
        let t = 0.70 + 0.30 * i as f32 / n as f32;
        let x = t * 10.0;
        let i0 = (x as usize).min(9);
        let q = mix(p[i0], p[i0 + 1], x - i0 as f32);
        let a = i as f32 * 2.4;
        let s = (1.0 - (t - 0.70) / 0.30).powf(0.7);
        let e = q + V(a.cos(), a.sin(), 0.0) * (h * 0.055 * s * tight * r.r(0.4, 1.0)) + Z * (h * 0.02 * r.r(0.5, 1.6));
        g.rod.push(Rod { a: q, ra: 0.10, b: e, rb: 0.08, ca: V(0.35, 0.28, 0.13), cb: V(0.40, 0.28, 0.13), m: k.hair });
        let ax = (e - q).unit() * 0.4 + Z;
        g.ball(e, V(0.75, 0.75, 2.1 * ax.unit().2), 5, V(1.15, 0.9, 0.75), k.dry);
    }
}
pub fn daisy(g: &mut Geo, k: &Skins, m: &M, rad: f32, seed: u64, fine: f32) {
    let mut r = Rng::new(seed, 24);
    let mut z = Geo::default();
    let core = rad * 0.32;
    z.ball(O, V(core, core, core * 0.5), if fine > 0.5 { 7 } else { 14 }, V(1.0, 0.95, 0.7), k.pollen);
    if fine < 0.5 {
        for i in 0..230 {
            let q = ((i as f32 + 0.5) / 230.0).sqrt();
            let a = i as f32 * 2.3999632;
            z.ball(
                V(core * q * a.cos(), core * q * a.sin(), core * 0.5 * (1.0 - q * q).max(0.0).sqrt() + 0.05),
                V(0.28, 0.28, 0.45),
                6,
                V(1.0, 0.95, 0.75),
                k.pollen,
            );
        }
    }
    for i in 0..21 {
        let a = i as f32 * 0.29920 + 0.05 * r.g();
        let mm = M::turn(Z, a).by(&M::at(V(core * 0.85, 0.0, -0.12 * (i % 3) as f32))).by(&M::turn(Y, -0.12 + 0.10 * r.g()));
        Sheet {
            l: rad * r.r(0.66, 0.76),
            w: &[0.5, 0.85, 1.0, 1.0, 0.92, 0.55],
            wide: rad * 0.115,
            curl: 0.10,
            curl2: -0.5 + 0.2 * r.g(),
            cup: 0.18,
            ruff: 0.12,
            notch: 0.05,
            cell: (0.45 + fine * 2.0).min(rad / 6.0),
            seed: r.u() * 50.0,
            c: &|_, _| V(1.42, 1.42, 1.36),
        }
        .put(&mut z, &mm, k.petal);
    }
    g.add(&z, m);
}
pub fn buttercup(g: &mut Geo, k: &Skins, m: &M, rad: f32, seed: u64) {
    let mut r = Rng::new(seed, 25);
    let mut z = Geo::default();
    for i in 0..5 {
        let mm = M::turn(Z, i as f32 * 1.2566 + 0.1 * r.g()).by(&M::at(V(0.6, 0.0, 0.0))).by(&M::turn(Y, -0.55));
        Sheet {
            l: rad,
            w: &[0.15, 0.6, 0.95, 1.0, 0.85, 0.3],
            wide: rad * 0.52,
            curl: 0.45,
            curl2: -0.3,
            cup: 0.3,
            ruff: 0.1,
            notch: 0.0,
            cell: rad / 7.0,
            seed: i as f32,
            c: &|_, _| V(1.35, 0.98, 0.05),
        }
        .put(&mut z, &mm, k.petal);
    }
    z.ball(V(0.0, 0.0, rad * 0.25), V::all(rad * 0.26), 8, V(0.9, 1.0, 0.6), k.pollen);
    g.add(&z, m);
}
pub struct Mead {
    pub far: f32,
    pub tall: f32,
    pub much: f32,
    pub flowers: [f32; 4],
    pub seed: u64,
}
