pub fn trunk(
    p: &Pal,
    g: &mut Rng,
    r: f32,
    h: f32,
    fine: f32,
    see: f32,
    deep: f32,
    dead: f32,
    cut: bool,
) -> (Mesh, impl Fn(f32, f32) -> (V, V)) {
    let lich = if deep > 5.5 { 0.10 } else { 0.24 };
    let crust = |x: f32, z: f32, sd: f32, c: f32| crust(x * 1.9, z * 1.9, sd, c);
    let sd = g.r(0.0, 99.0);
    let mut m = Mesh::default();
    let shape = move |phi: f32, z: f32| -> f32 {
        let foot = (-(z / (r * 0.7)).max(-0.3)).exp();
        r * (1.0
            + 0.07 * noise(V(phi.cos() * 1.5, phi.sin() * 1.5, z / r * 0.25 + sd))
            + foot * 0.30 * (0.5 + 0.9 * noise(V(phi.cos() * 2.2, phi.sin() * 2.2, sd))).max(0.0)
            - 0.06 * z / (r * 12.0))
    };
    let bare = move |phi: f32, z: f32| -> f32 {
        if dead <= 0.0 {
            0.0
        } else {
            smooth(-0.02, 0.03, 0.9 * fbm(V(phi.cos() * r * 0.007, phi.sin() * r * 0.007, z * 0.0045 + sd), 5) + dead - 0.5)
        }
    };
    let surf = move |phi: f32, z: f32| -> (f32, f32, f32) {
        let (b, pl) = bark(phi * r, z, sd, deep);
        let k = bare(phi, z);
        let grain = 0.5 * fbm(V(phi * r * 0.55, z * 0.02, sd), 4)
            - 1.1 * smooth(0.86, 0.99, ridge(V(phi * r * 0.05 + 0.6 * noise(V(phi * 9.0, z * 0.01, sd)), z * 0.0035, sd), 2))
            + 0.7 * noise(V(phi * r * 0.05, z * 0.008, sd + 3.0));
        let c = if k < 0.4 && pl > 0.5 { crust(phi * r, z, sd, lich).map_or(0.0, |c| c.0) } else { 0.0 };
        (shape(phi, z) + mix(b, grain - 0.6 * deep, k) + c, pl, k)
    };
    let nz = ((h / fine) as usize).clamp(8, 1500);
    let np = ((TAU * r / fine) as usize).clamp(24, 1500);
    let turn = move |j: usize| -> f32 {
        let t = j as f32 / np as f32;
        see + TAU * t - 0.72 * (TAU * t).sin()
    };
    let (m_b, m_w) = (p.bark, p.wood);
    let nt = if cut { (r / fine / 1.2) as usize } else { 1 }.clamp(1, 500);
    let jag = move |phi: f32, q: f32| {
        0.10 * r * noise(V(q * phi.cos() * 1.8, q * phi.sin() * 1.8, sd))
            + 0.13 * r * ridge(V(q * phi.cos() * 3.5, q * phi.sin() * 3.5, sd), 3) * q * q
            + 1.6 * noise(V(q * phi.cos() * r * 0.2, q * phi.sin() * r * 0.2, sd))
    };
    m.wide(nz + nt, np, false, true, m_b, |i, j| {
        let phi = turn(j);
        if i < nz {
            let z = -20.0 + (h + 20.0 + if cut { jag(phi, 1.0) } else { 0.0 }) * i as f32 / (nz - 1) as f32;
            let (rr, pl, k) = surf(phi, z);
            let q = V(phi.cos() * r, phi.sin() * r, z);
            let a = if k > 0.5 {
                [
                    0.20 + 1.1 * sat(fbm(V(phi * r * 0.03, z * 0.006, sd), 4) + 0.2)
                        + 0.25 * noise(V(phi * r * 0.4, z * 0.015, sd)).max(0.0),
                    0.12 + 0.75 * sat(fbm(q * 0.014, 4) * 1.6 + 0.15),
                    0.0,
                    0.0,
                ]
            } else {
                [0.5 * (1.0 - pl) + 0.5 * sat(fbm(q * 0.03, 3) + 0.3), 0.7 * (1.0 - pl) + 0.4 * sat(noise(q * 0.012)), 0.0, 0.0]
            };
            (V(rr * phi.cos(), rr * phi.sin(), z), a)
        } else {
            let q = 1.0 - (i - nz + 1) as f32 / nt as f32;
            let rr = surf(phi, h).0 * q;
            let ring = 0.5 + 0.5 * ((rr + 2.0 * noise(V(rr * 0.05, phi, sd))) * TAU / 3.4).sin();
            (
                V(rr * phi.cos(), rr * phi.sin(), h + jag(phi, q) + 0.5 * ring),
                [
                    0.45 + 0.35 * ring + 0.8 * sat(fbm(V(rr * phi.cos(), rr * phi.sin(), 0.0) * 0.02, 3) + 0.3),
                    0.45 * sat(noise(V(rr * phi.cos(), rr * phi.sin(), 5.0) * 0.03) + 0.2),
                    0.0,
                    0.0,
                ],
            )
        }
    });
    m.outward(0);
    for k in 0..m.t.len() {
        let i = m.t[k][0] as usize;
        let (ring, j) = (i / np, i % np);
        let phi = turn(j);
        let z = -20.0 + (h + 20.0) * ring as f32 / (nz - 1) as f32;
        if ring >= nz || bare(phi, z) > 0.5 {
            m.m[k] = m_w
        } else if bark(phi * r, z, sd, deep).1 > 0.5 {
            if let Some(c) = crust(phi * r, z, sd, lich) {
                m.m[k] = p.lichen;
                if m.t[k][0] as usize == i {
                    for v in m.t[k] {
                        m.v[v as usize].a = lichen_skin(&c)
                    }
                }
            }
        }
    }
    (m, move |phi: f32, z: f32| {
        let rr = surf(phi, z).0;
        (V(rr * phi.cos(), rr * phi.sin(), z), V(phi.cos(), phi.sin(), 0.0))
    })
}
pub fn spray(g: &mut Rng, kind: Leaf, n: usize, mat: u16, bark: u16, autumn: f32) -> Mesh {
    let mut m = Mesh::default();
    for _ in 0..9 {
        let d = V(g.g(), g.g(), g.g() * 0.35).unit() * g.r(200.0, 420.0);
        tube(&mut m, 5, 4, bark, |t| d * t + UP * (-30.0 * t * t), |t, _| 2.2 * (1.0 - 0.7 * t), |_, _, _| [1.0, 0.3, 0.0, 0.0]);
        for _ in 0..n / 9 {
            let t = g.u().sqrt();
            let p = d * t + V(g.g(), g.g(), g.g()) * 34.0;
            let up = (UP + V(g.g(), g.g(), g.g()) * 0.45).unit();
            let q = M::stand(p, up, g.r(0.0, TAU), 1.0);
            let (l, w) = match kind {
                Leaf::Birch => (26.0, 20.0),
                Leaf::Beech => (38.0, 24.0),
                Leaf::Oak => (46.0, 26.0),
            };
            let s = g.r(0.7, 1.2);
            let o = m.v.len() as u32;
            let br = if g.u() < autumn { g.r(0.5, 1.8) } else { 0.1 };
            for (x, y, z) in [
                (0.0, -1.0, 0.0),
                (1.0, -0.25, 0.16),
                (0.55, 0.45, 0.12),
                (0.0, 1.0, -0.15),
                (-0.55, 0.45, 0.12),
                (-1.0, -0.25, 0.16),
            ] {
                m.v.push(Vert { p: q.p(V(x * w * s, y * l * s, z * w * s)), n: V::default(), a: [br, 0.0, br, 0.0] })
            }
            for t in [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 5]] {
                m.t.push(t.map(|i| i + o));
                m.m.push(mat)
            }
        }
    }
    m
}
pub fn drop(mat: u16) -> Mesh {
    let mut m = Mesh::default();
    let n = 18;
    m.grid(n, n * 2, false, true, mat, |i, j| {
        let (a, b) = (PI * i as f32 / (n - 1) as f32, PI * j as f32 / n as f32);
        let z = a.cos();
        (V(a.sin() * b.cos(), a.sin() * b.sin(), if z > 0.0 { z * 0.86 } else { z * 0.5 } + 0.12), [0.0; 4])
    });
    m.outward(0);
    m
}
