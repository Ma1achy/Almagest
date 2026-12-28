pub fn moss(g: &mut Rng, feather: bool, mat: u16) -> Mesh {
    let mut m = Mesh::default();
    let lean = V(g.g(), g.g(), 0.0) * 0.22;
    let blade = |m: &mut Mesh, p: V, d: V, l: f32, w: f32, up: V, a: [f32; 4]| {
        let s = d.cross(up).unit();
        let n = s.cross(d);
        let o = m.v.len() as u32;
        for (t, k, z) in [(0.0, 0.55, 0.0), (0.45, 1.0, 0.05), (1.0, 0.04, -0.05)] {
            let c = p + d * (l * t) + n * (l * z);
            for q in [-1.0f32, 1.0] {
                m.v.push(Vert { p: c + s * (w * k * q) + n * (w * 0.45 * k), n: V::default(), a });
            }
            m.v.push(Vert { p: c, n: V::default(), a })
        }
        for r in 0..2u32 {
            let b = o + r * 3;
            for (x, y) in [(0, 2), (2, 1)] {
                m.t.push([b + x, b + y, b + 3 + y]);
                m.t.push([b + x, b + 3 + y, b + 3 + x]);
                m.m.push(mat);
                m.m.push(mat)
            }
        }
    };
    if feather {
        let h = g.r(16.0, 30.0);
        let ax = |t: f32| V(lean.0 * h * t + h * 0.45 * t * t, lean.1 * h * t, h * (t - 0.42 * t * t));
        tube(&mut m, 10, 5, mat, ax, |t, _| 0.24 * (1.0 - 0.7 * t), |_, _, _| [0.8, 0.0, 0.2, 0.0]);
        for i in 0..34 {
            let t = 0.12 + 0.86 * i as f32 / 34.0;
            let s = if i % 2 == 0 { 1.0 } else { -1.0 };
            let p = ax(t);
            let d0 = (ax((t + 0.02).min(1.0)) - ax(t - 0.02)).unit();
            let l = h * 0.30 * (1.0 - t).powf(0.7) * smooth(0.0, 0.3, t) + 1.2;
            let d = (d0 * 0.75 + V(0.0, s, 0.10)).unit();
            let new = smooth(0.75, 1.0, t);
            let n = (l / 0.42) as usize + 2;
            for k in 0..n {
                let u = k as f32 / n as f32;
                let q = p + d * (l * u) + UP * (-0.10 * l * u * u);
                let a = 2.4 * k as f32;
                let (x, y) = basis(d);
                let r = (x * a.cos() + y * a.sin()) * 0.85 + d * 0.8;
                blade(&mut m, q, r.unit(), 0.95, 0.17, d, [0.25 * g.u(), 0.0, 0.2 + 0.5 * new + 0.2 * g.u(), 0.0])
            }
        }
    } else {
        let h = g.r(9.0, 24.0);
        let ax = |t: f32| V(lean.0 * h * t * t, lean.1 * h * t * t, h * t);
        tube(&mut m, 6, 5, mat, ax, |_, _| 0.17, |_, _, _| [1.2, 0.0, 0.0, 0.0]);
        let n = (h * 5.2) as usize;
        for i in 0..n {
            let t = 0.10 + 0.90 * i as f32 / n as f32;
            let a = 2.39996 * i as f32;
            let op = mix(1.15, 0.35, t.powi(6));
            let d = V(a.cos() * op.sin(), a.sin() * op.sin(), op.cos());
            blade(
                &mut m,
                ax(t),
                d,
                3.3 * mix(0.8, 1.0, t) * g.r(0.8, 1.15),
                0.32,
                UP,
                [0.9 * smooth(0.5, 0.0, t), 0.6 * smooth(0.35, 0.0, t), 0.15 + 0.7 * smooth(0.8, 1.0, t), 0.0],
            )
        }
    }
    m
}
pub fn lump(g: &mut Rng, n: usize, mat: u16, flat: f32) -> Mesh {
    let mut m = Mesh::default();
    let sd = V(g.r(0.0, 99.0), g.r(0.0, 99.0), 0.0);
    m.grid(n, n * 2, false, true, mat, |i, j| {
        let (a, b) = (PI * i as f32 / (n - 1) as f32, PI * j as f32 / n as f32);
        let q = V(a.sin() * b.cos(), a.sin() * b.sin(), a.cos());
        let r = 1.0 + 0.7 * fbm(q * 1.3 + sd, 4) - 0.25 * ridge(q * 1.1 + sd, 2);
        (V(q.0 * r, q.1 * r * 0.8, q.2 * r * flat), [0.3 * sat(noise(q * 2.0 + sd) + 0.5), 0.0, 0.0, 0.0])
    });
    m.outward(0);
    m
}
pub fn twig(g: &mut Rng, l: f32, r: f32, mat: u16) -> Mesh {
    let mut m = Mesh::default();
    let b = V(0.0, g.g(), g.g() * 0.4) * (l * 0.06);
    let sd = g.r(0.0, 99.0);
    let ax = |t: f32| {
        V((t - 0.5) * l, 0.0, 0.0)
            + b * (4.0 * t * (1.0 - t))
            + V(0.0, noise(V(t * 5.0, sd, 0.0)), noise(V(t * 5.0, sd, 5.0))) * (l * 0.035)
    };
    tube(
        &mut m,
        (l / 0.8) as usize + 4,
        18,
        mat,
        ax,
        |t, a| {
            r * (1.0 - 0.45 * t)
                * (1.0
                    + 0.10 * fbm(V(a.cos() * 2.0, a.sin() * 2.0, t * l * 0.16 + sd), 4)
                    + 0.22 * smooth(0.5, 0.7, noise(V(t * l * 0.06, sd, 0.0))))
        },
        |t, a, _| [0.6 + 0.8 * fbm(V(a.cos(), a.sin(), t * l * 0.05), 3), 0.2, 0.0, 0.0],
    );
    m
}
pub fn grass(g: &mut Rng, mat: u16) -> Mesh {
    let mut m = Mesh::default();
    let l = g.r(60.0, 220.0);
    let w = g.r(0.8, 2.2);
    let (b, k) = (g.r(0.1, 1.0), g.r(0.0, 0.35));
    let dry = if g.u() < 0.25 { g.r(0.4, 1.4) } else { 0.1 };
    m.grid(26, 5, false, false, mat, |i, j| {
        let t = i as f32 / 25.0;
        let s = j as f32 * 0.5 - 1.0;
        let a = b * t * 1.3;
        (
            V(s * w * (1.0 - t.powi(3)) + k * l * 0.2 * t * t, l * t * a.sin(), l * t * a.cos() + s.abs() * w * 0.55),
            [
                dry * (0.4 + t)
                    + 0.25 * noise(V(t * 9.0, l, 0.0)).abs()
                    + 0.9 * smooth(0.9, 1.0, t)
                    + if j == 2 { 0.0 } else { 0.22 },
                0.0,
                0.0,
                0.0,
            ],
        )
    });
    m
}
