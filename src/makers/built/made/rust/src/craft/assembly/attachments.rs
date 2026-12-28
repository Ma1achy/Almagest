pub fn wing(m: &mut Mesh, t: &T, area: f64, width: f64, r: &mut R) -> f64 {
    let w = width * 0.5 - 0.35;
    let len = area / (2.0 * w);
    let n = (len / 0.42).round() as usize;
    let ph = len / n as f64;
    m.rod(t.ap(v(0., 0., -1.2)), t.ap(v(0., 0., 0.9)), 0.42, 20, K::WHITE);
    m.torus(&T::new(t.m, t.ap(v(0., 0., 0.9))), 0.42, 0.04, 20, 6, K::ALU);
    m.truss(t.ap(v(0., 0., 0.9)), t.ap(v(0., 0., len + 1.7)), 0.36, (len / 0.5) as usize, 0.013, t.m.1, K::STEEL);
    for z in [1.15, len + 1.65] {
        m.block(&T::new(t.m, t.ap(v(0., 0.0, z))), v(width + 0.1, 0.20, 0.24), 0.03, K::CLOTH);
        m.beam(t.ap(v(-width * 0.5, 0.13, z)), t.ap(v(width * 0.5, 0.13, z)), 0.06, 0.06, t.m.2, K::ALU)
    }
    for s in [-1.0, 1.0] {
        let x0 = 0.35 * s;
        let x1 = (0.35 + w) * s;
        for i in 0..n {
            let z = 1.38 + i as f64 * ph;
            let (a, b) = (0.030 * if i % 2 == 0 { 1.0 } else { -1.0 }, 0.030 * if i % 2 == 0 { -1.0 } else { 1.0 });
            let sag = 0.05 * (PI * i as f64 / n as f64).sin() + r.n() * 0.004;
            let g = |x: f64, y: f64, z: f64| t.ap(v(x, y + sag, z));
            m.quad(g(x0, a, z), g(x1, a, z), g(x1, b, z + ph), g(x0, b, z + ph), K::CELL);
            m.quad(g(x0, a - 0.006, z), g(x1, a - 0.006, z), g(x1, b - 0.006, z + ph), g(x0, b - 0.006, z + ph), K::KAPTON)
        }
        for x in [x0, x1, (x0 + x1) * 0.5] {
            m.tube(t.ap(v(x, -0.05, 1.2)), t.ap(v(x, -0.05, len + 1.6)), 0.005, 4, K::STEEL)
        }
    }
    for s in [-1.0, 1.0] {
        m.tube(t.ap(v(0., 0., 0.4)), t.ap(v(width * 0.5 * s, 0., 1.1)), 0.03, 6, K::ALU);
        m.tube(t.ap(v(0., 0., len + 2.3)), t.ap(v(width * 0.5 * s, 0., len + 1.7)), 0.004, 4, K::STEEL)
    }
    len
}
pub fn radiator(m: &mut Mesh, t: &T, area: f64, width: f64, hot: bool) -> f64 {
    let k = if hot { K::HOTRAD } else { K::RAD };
    let n = ((area / width) / 2.6).round().max(1.0) as usize;
    let l = area / width / n as f64;
    m.block(&T::new(t.m, t.ap(v(0., 0., -0.25))), v(width * 0.9, 0.5, 0.4), 0.05, K::CLOTH);
    let fold: f64 = 0.10;
    for i in 0..n {
        let s = if i % 2 == 0 { fold } else { -fold };
        let q = t.then(&T::new(M::rot(v(1., 0., 0.), s), v(0., 0.0, i as f64 * (l * fold.cos() + 0.03) + l * 0.5 * fold.cos())));
        m.block(&q, v(width, 0.035, l), 0.008, k);
        for x in [-width * 0.5 - 0.02, width * 0.5 + 0.02] {
            m.beam(q.ap(v(x, 0., -l * 0.5)), q.ap(v(x, 0., l * 0.5)), 0.05, 0.05, q.m.1, K::ALU)
        }
        let z = i as f64 * (l * fold.cos() + 0.03);
        for x in [-width * 0.38, width * 0.38] {
            m.torus(&T::new(M::look(t.m.0, t.m.2), t.ap(v(x, 0., z))), 0.10, 0.018, 12, 6, K::STEEL)
        }
        if i + 1 < n {
            let a = t.ap(v(0.0, 0.14, z));
            let b = t.ap(v(0.0, -0.14, z + l));
            m.beam(a, b, 0.05, 0.04, t.m.0, K::ALU);
            m.beam(t.ap(v(0.12, -0.14, z)), t.ap(v(0.12, 0.14, z + l)), 0.05, 0.04, t.m.0, K::ALU)
        }
    }
    l * n as f64
}
pub fn dish(m: &mut Mesh, t: &T, r: f64) {
    let p: Vec<(f64, f64)> = (0..=10)
        .map(|i| {
            let x = r * i as f64 / 10.0;
            (x, x * x / (2.2 * r))
        })
        .collect();
    m.turned(t, &p, 36, 0.0, TAU, 1.0, K::WHITE);
    m.torus(&T::new(t.m, t.ap(v(0., 0., r / 2.2))), r, 0.012 * r.max(1.0), 36, 6, K::ALU);
    let f = t.ap(v(0., 0., r * 0.62));
    for i in 0..3 {
        let a = TAU * i as f64 / 3.0;
        m.tube(t.ap(v(r * 0.8 * a.cos(), r * 0.8 * a.sin(), 0.64 * r / 2.2)), f, 0.012, 5, K::ALU)
    }
    m.rod(f, t.ap(v(0., 0., r * 0.5)), r * 0.08, 10, K::CLOTH);
    m.rod(t.ap(v(0., 0., -0.35 * r)), t.ap(v(0., 0., 0.02)), r * 0.10, 10, K::ALU);
    m.block(&T::new(t.m, t.ap(v(0., 0., -0.4 * r))), V::all(r * 0.3), 0.02, K::CLOTH)
}
pub fn arm(m: &mut Mesh, p: &[V], r: f64) {
    for i in 0..p.len() - 1 {
        let d = (p[i + 1] - p[i]).norm();
        m.rod(p[i] + d * r * 2.0, p[i + 1] - d * r * 2.0, r, 18, K::CLOTH);
        for f in [0.2, 0.5, 0.8] {
            let c = p[i].mix(p[i + 1], f);
            m.rod(c - d * 0.03, c + d * 0.03, r * 1.12, 18, K::ALU)
        }
    }
    for q in p {
        let n = v(0.3, 0.2, 1.0).norm();
        m.rod(*q - n * r * 1.7, *q + n * r * 1.7, r * 1.35, 16, K::WHITE)
    }
    let e = *p.last().expect("an arm connects at least two points");
    let d = (e - p[p.len() - 2]).norm();
    m.cone(e, e + d * r * 3.5, r * 1.1, r * 0.8, 16, true, K::ALU)
}
pub fn tank(m: &mut Mesh, t: &T, r: f64, len: f64, k: K) {
    let mut p = vec![];
    for i in 0..=8 {
        let a = PI * 0.5 * i as f64 / 8.0;
        p.push((r * a.sin(), r * 0.6 * (1.0 - a.cos())))
    }
    for i in 0..=8 {
        let a = PI * 0.5 * i as f64 / 8.0;
        p.push((r * a.cos(), len - r * 0.6 * (1.0 - a.sin())))
    }
    m.turned(t, &p, 40, 0.0, TAU, 0.8, k);
    for z in [r * 0.6, len - r * 0.6] {
        m.turned(t, &[(r, z - 0.05), (r * 1.02, z - 0.04), (r * 1.02, z + 0.04), (r, z + 0.05)], 40, 0.0, TAU, 0.3, K::ALU)
    }
    m.rod(t.ap(v(0., 0., -0.2)), t.ap(v(0., 0., 0.05)), r * 0.2, 14, K::STEEL);
    m.sweep(
        &[t.ap(v(0., r * 0.2, -0.12)), t.ap(v(0., r * 1.08, 0.0)), t.ap(v(0., r * 1.08, len * 0.98))],
        0.03 * r.max(0.7),
        8,
        K::FOIL,
    )
}
