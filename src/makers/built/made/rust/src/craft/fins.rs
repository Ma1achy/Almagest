pub fn feed(m: &mut Mesh, t: &T, a: f64, z0: f64, z1: f64, r: f64, d: f64, k: K) {
    let c = round(a);
    let p = |z: f64, o: f64| t.ap(c * (r + o) + v(0., 0., z));
    m.sweep(
        &[
            p(z1 + d, -d),
            p(z1 + d * 0.2, d * 0.35),
            p(z1 - d, d * 0.72),
            p(z0 + d, d * 0.72),
            p(z0 - d * 0.2, d * 0.35),
            p(z0 - d, -d),
        ],
        d * 0.5,
        18,
        k,
    );
    let n = ((z1 - z0) / 3.0).ceil() as usize;
    for i in 0..n {
        let z = mix(z0, z1, (i as f64 + 0.5) / n as f64);
        m.torus(&T::new(t.m, p(z, d * 0.72)), d * 0.53, d * 0.05, 18, 6, K::ALU);
        m.slab(&t.then(&face(c * (r + d * 0.2) + v(0., 0., z), c, v(0., 0., 1.))), v(0.07, d * 1.3, d * 0.5), K::ALU)
    }
}
#[allow(clippy::too_many_arguments)]
pub fn fin(m: &mut Mesh, t: &T, a: f64, z: f64, r: f64, root: f64, tip: f64, span: f64, sweep: f64, thick: f64, k: K) {
    let c = round(a);
    let s = v(-c.1, c.0, 0.0);
    let sec = |o: f64, ch: f64, z0: f64, th: f64| -> Vec<V> {
        let p = [
            (0.0, 0.16),
            (0.12, 0.7),
            (0.35, 1.0),
            (0.65, 0.85),
            (0.9, 0.35),
            (1.0, 0.0),
            (0.9, -0.35),
            (0.65, -0.85),
            (0.35, -1.0),
            (0.12, -0.7),
            (0.0, -0.16),
        ];
        p.iter().map(|(u, w)| c * (r + o) + v(0., 0., z0 + u * ch) + s * (w * th * 0.5)).collect()
    };
    let g: Vec<Vec<V>> = (0..=5)
        .map(|i| {
            let u = i as f64 / 5.0;
            sec(span * u - 0.02 * r, mix(root, tip, u), z - sweep * u + 0.0, thick * mix(1.0, 0.45, u))
        })
        .collect();
    loft(m, t, &g, true, 0.45, &|_, _| Some(k));
    let e = &g[5];
    let mid = e.iter().fold(V::default(), |a, b| a + *b) / e.len() as f64;
    for i in 0..e.len() {
        let j = (i + 1) % e.len();
        m.tri(t.ap(mid), t.ap(e[i]), t.ap(e[j]), None, k)
    }
}
pub fn grid_fin(m: &mut Mesh, t: &T, a: f64, z: f64, r: f64, s: f64, out: f64, k: K) {
    let c = round(a);
    let y = v(-c.1, c.0, 0.0);
    let d = (c * out.sin() + v(0., 0., 1.0) * out.cos()).norm();
    let n = d.cross(y).norm();
    let b = c * (r + 0.02) + v(0., 0., z);
    let p = |u: f64, w: f64| b + d * (s * 0.22 + u * s) + y * ((w - 0.5) * s * 0.85);
    m.rod(t.ap(b - y * s * 0.2), t.ap(b + y * s * 0.2), s * 0.07, 12, K::PIPE);
    m.rod(t.ap(b), t.ap(p(0.0, 0.5)), s * 0.06, 12, K::PIPE);
    let dep = s * 0.13;
    for i in 0..=1 {
        m.beam(t.ap(p(i as f64, 0.0)), t.ap(p(i as f64, 1.0)), s * 0.02, dep, t.m.ap(n), k);
        m.beam(t.ap(p(0.0, i as f64)), t.ap(p(1.0, i as f64)), s * 0.02, dep, t.m.ap(n), k)
    }
    let n0 = 7;
    for i in 1..2 * n0 {
        let e = i as f64 / n0 as f64;
        let (u0, w0) = if e < 1.0 { (0.0, e) } else { (e - 1.0, 1.0) };
        let (u1, w1) = if e < 1.0 { (e, 0.0) } else { (1.0, e - 1.0) };
        m.beam(t.ap(p(u0, w0)), t.ap(p(u1, w1)), s * 0.008, dep * 0.9, t.m.ap(n), k);
        m.beam(t.ap(p(u0, 1.0 - w0)), t.ap(p(u1, 1.0 - w1)), s * 0.008, dep * 0.9, t.m.ap(n), k)
    }
}
