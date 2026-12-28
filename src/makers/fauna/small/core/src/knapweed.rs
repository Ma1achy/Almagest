pub fn knapweed(g: &mut Geo, k: &Skins, seed: u64, fine: f32) {
    let mut r = Rng::new(seed, 21);
    let cup: Vec<f32> = vec![0.18, 0.62, 0.90, 1.0, 0.96, 0.84, 0.74];
    let h = 13.0;
    let rad = 7.2;
    g.sheet(40, 48, true, k.stem, &|u, v| {
        let a = v * 6.2831853;
        let w = rad * 0.92 * list(&cup, u);
        Vert { p: V(w * a.cos(), w * a.sin(), u * h), n: O, uv: [u, v, u * h, a * w], c: V(0.8, 0.75, 0.6), k: 1.0 }
    });
    let n = 95;
    for i in 0..n {
        let u = 0.06 + 0.92 * (i as f32 / n as f32).powf(0.8);
        let a = i as f32 * 2.3999632;
        let w = rad * 0.93 * list(&cup, u);
        let w2 = rad * 0.93 * list(&cup, (u + 0.05).min(1.0));
        let t = V((w2 - w) * a.cos(), (w2 - w) * a.sin(), 0.05 * h).unit();
        let nn = V(a.cos(), a.sin(), 0.0).off(t).unit();
        let m = M::look(V(w * a.cos(), w * a.sin(), u * h) + nn * 0.1, t, nn);
        let l = 4.4;
        Sheet {
            l,
            w: &[0.8, 1.0, 1.0, 0.8, 0.55],
            wide: 1.35,
            curl: -0.12,
            curl2: 0.35,
            cup: -0.35,
            ruff: 0.05,
            notch: 0.0,
            cell: 0.35 + fine * 3.0,
            seed: i as f32,
            c: &|u, _| mix(V(1.5, 1.35, 1.0), V(0.9, 0.55, 0.35), smooth(0.4, 0.8, u)),
        }
        .put(g, &m, k.leaf);
        let e = m.pt(V(l * 0.86, 0.0, 0.10));
        let ax = m.dir(X);
        let sd = m.dir(Y);
        Sheet {
            l: 1.8,
            w: &[0.9, 1.0, 0.7, 0.2],
            wide: 0.75,
            curl: 0.35,
            curl2: 0.2,
            cup: -0.2,
            ruff: 0.05,
            notch: 0.0,
            cell: 0.25 + fine * 3.0,
            seed: i as f32,
            c: &|_, _| V(0.35, 0.20, 0.13),
        }
        .put(g, &M::look(e, ax, nn), k.dry);
        let nf = if fine > 0.05 { 5 } else { 13 };
        for j in 0..nf {
            let s = 2.0 * j as f32 / (nf - 1) as f32 - 1.0;
            let b = e + ax * (1.4 * (1.0 - 0.6 * s * s)) + sd * (0.7 * s);
            let d = (ax * (1.0 - 0.75 * s * s) + sd * s * 1.1 + nn * 0.35 + V(r.g(), r.g(), r.g()) * 0.10).unit();
            let q = 1.25 * r.r(0.7, 1.1);
            g.strand(
                &[b - d * 0.2, b + d * (0.5 * q), b + d * q - nn * 0.12],
                &|t| 0.055 * (1.0 - 0.85 * t) + fine * 0.2,
                &|_| V(0.13, 0.065, 0.035),
                k.hair,
            );
        }
    }
    let n = 185;
    for i in 0..n {
        let q = ((i as f32 + 0.5) / n as f32).sqrt();
        let a = i as f32 * 2.3999632 + 0.2 * r.g();
        let el = lerp(1.52, 0.30, q.powf(1.5)) + 0.17 * r.g();
        let d = V(a.cos() * el.cos(), a.sin() * el.cos(), el.sin());
        let o = V(a.cos(), a.sin(), 0.0) * (rad * 0.62 * q) + Z * (h - 1.0 + 1.4 * (1.0 - q));
        let m = M::look(o, d, Z);
        let j = 1.0 + 0.17 * r.g();
        let old = smooth(0.35, 0.0, q);
        let c0 = mix(V(0.66, 0.42, 0.74), V(0.56, 0.24, 0.60), old);
        let c1 = mix(V(0.66, 0.225, 0.60), V(0.44, 0.115, 0.43), old) * j;
        let l = lerp(9.0, 11.5, q) * r.r(0.80, 1.10);
        floret(g, k, &m, l, lerp(4.2, 5.6, q), lerp(0.35, 0.95, q), c0, c1, &mut r, fine);
    }
}
