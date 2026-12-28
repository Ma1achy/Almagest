pub fn slab_stone(m: &mut Mesh, g: &G, t: &T, s: V, seed: u64, k: K) {
    let mut r = R::new(seed, 9);
    let mut cuts: Vec<(V, f64)> = vec![];
    for ax in 0..3 {
        for e in [-1.0, 1.0] {
            let mut d = [0.0; 3];
            d[ax] = e;
            let lean = if ax == 2 { 0.16 } else { 0.09 };
            cuts.push((v(d[0] + lean * r.n(), d[1] + lean * r.n(), d[2] + 0.5 * lean * r.n()).norm(), 0.5 * r.r(0.90, 1.0)))
        }
    }
    for _ in 0..9 {
        cuts.push((r.ball(), r.r(0.56, 0.70)))
    }
    let n = clamp(s.max() / g.see * 0.6, 6.0, 40.0) as usize;
    let at = |i: usize, j: usize| {
        let (a, b) = (PI * i as f64 / n as f64, TAU * j as f64 / (2 * n) as f64);
        let d = v(a.sin() * b.cos(), a.sin() * b.sin(), a.cos());
        let mut l = 1.0f64;
        for (c, h) in &cuts {
            let q = d.dot(*c);
            if q > 1e-3 {
                l = l.min(h / q)
            }
        }
        let p = d * l;
        let q = v(p.0 * s.0, p.1 * s.1, p.2 * s.2);
        q + d * (0.07 * s.0.min(s.1) * fbm(q * (1.6 / s.0.max(0.4)), 5, 0.6, 0.0, seed as u32))
    };
    let q: Vec<V> = (0..(n + 1) * (2 * n + 1)).map(|k| at(k / (2 * n + 1), k % (2 * n + 1))).collect();
    let gp = |i: usize, j: usize| q[i * (2 * n + 1) + j];
    let nn = |i: usize, j: usize| {
        let a = gp((i + 1).min(n), j) - gp(i.max(1) - 1, j);
        let b = gp(i, (j + 1) % (2 * n)) - gp(i, (j + 2 * n - 1) % (2 * n));
        let c = a.cross(b);
        if c.len() < 1e-9 {
            t.m.ap(gp(i, j).norm()).norm()
        } else {
            t.m.ap(c).norm()
        }
    };
    for i in 0..n {
        for j in 0..2 * n {
            let e = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)];
            m.quadn(
                e.map(|c| t.ap(gp(c.0, c.1) + Z * (s.2 * 0.46))),
                e.map(|c| nn(c.0, c.1)),
                e.map(|c| (c.0 as f64 * 0.06, c.1 as f64 * 0.06)),
                k,
            )
        }
    }
}
pub fn prism(m: &mut Mesh, t: &T, ring: &[(f64, f64)], z0: f64, z1: &dyn Fn(f64, f64) -> f64, k: K) {
    let n = ring.len();
    let lo = |p: (f64, f64)| t.ap(v(p.0, p.1, z0));
    let hi = |p: (f64, f64)| t.ap(v(p.0, p.1, z1(p.0, p.1)));
    for i in 0..n {
        let (a, b) = (ring[i], ring[(i + 1) % n]);
        m.quad(lo(a), lo(b), hi(b), hi(a), k)
    }
    for i in 1..n - 1 {
        m.tri(hi(ring[0]), hi(ring[i]), hi(ring[i + 1]), None, k)
    }
}
pub fn bollard(m: &mut Mesh, p: V) {
    m.rod(p, p + Z * 0.55, 0.05, 10, K::DARK);
    m.turned(&T::at(p + Z * 0.55), &[(0.0, 0.10), (0.11, 0.08), (0.11, 0.05), (0.05, 0.0)], 12, 0.0, TAU, 0.3, K::DARK)
}
