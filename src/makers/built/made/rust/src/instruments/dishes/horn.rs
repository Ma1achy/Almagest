pub fn horn(m: &mut Mesh, g: &G, t: &T, throat: f64, mouth: f64, len: f64, turns: f64, k: K) -> (V, V) {
    let n = ((60.0 + 60.0 * turns) as usize).min(220);
    let grow = (mouth / throat).ln() / len;
    let path = |u: f64| -> V {
        let s = u * len;
        if turns <= 0.0 {
            return Z * s;
        }
        let a = TAU * turns * (1.0 - u);
        let r = len / (TAU * turns) * (0.25 + 1.0 * u * u);
        v(r * a.cos() - len / (TAU * turns) * 1.25, 0.30 * len * (1.0 - u).powi(2) * 0.5, -r * a.sin())
    };
    let sg = g.seg(mouth * 0.5).clamp(16, 64);
    let ring: Vec<(V, V, V, f64)> = (0..=n)
        .map(|i| {
            let u = i as f64 / n as f64;
            let c = path(u);
            let d = (path((u + 1e-3).min(1.0)) - path((u - 1e-3).max(0.0))).norm();
            let x = if turns > 0.0 { Y } else { X };
            let f = M::look(d, x);
            (c, f.0, f.1, 0.5 * throat * (grow * u * len).exp())
        })
        .collect();
    let mut s = 0.0;
    for i in 0..n {
        let (a, b) = (&ring[i], &ring[i + 1]);
        let l = (b.0 - a.0).len();
        for j in 0..sg {
            let e = |r: &(V, V, V, f64), j: usize, o: f64| {
                let q = TAU * j as f64 / sg as f64;
                let d = r.1 * q.cos() + r.2 * q.sin();
                (t.ap(r.0 + d * (r.3 + o)), t.m.ap(d).norm())
            };
            for (o, flip) in [(0.0, true), (0.06 * a.3 + 0.03, false)] {
                let q = [e(a, j, o), e(a, j + 1, o), e(b, j + 1, o), e(b, j, o)];
                let uv =
                    [(j, s), (j + 1, s), (j + 1, s + l), (j, s + l)].map(|z| (z.0 as f64 / sg as f64 * TAU * a.3.max(0.3), z.1));
                if flip {
                    m.quadn(
                        [q[3].0, q[2].0, q[1].0, q[0].0],
                        [-q[3].1, -q[2].1, -q[1].1, -q[0].1],
                        [uv[3], uv[2], uv[1], uv[0]],
                        k,
                    )
                } else {
                    m.quadn(q.map(|x| x.0), q.map(|x| x.1), uv, k)
                }
            }
        }
        s += l
    }
    let e = ring[n];
    let lip: Vec<V> = (0..=sg)
        .map(|j| {
            let q = TAU * j as f64 / sg as f64;
            t.ap(e.0 + (e.1 * q.cos() + e.2 * q.sin()) * (e.3 * 1.03))
        })
        .collect();
    for j in 0..sg {
        m.rod(lip[j], lip[j + 1], 0.045 * e.3 + 0.01, 8, k)
    }
    let _ = grow;
    (t.ap(ring[0].0), t.m.ap(ring[0].0 - ring[2].0).norm())
}

pub fn cloaked(m: &mut Mesh, t: &T, h: f64, seed: u64) {
    let mut r = R::new(seed, 78);
    let q = t.m.scale(h / 1.75);
    let s = h / 1.75;
    let t = &T::new(q, t.p);
    let k = [K::DEAL, K::BARK, K::HIDE, K::COAT][r.i(4)];
    let pr = [
        (0.33, 0.03),
        (0.30, 0.30),
        (0.265, 0.70),
        (0.235, 1.05),
        (0.235, 1.25),
        (0.215, 1.38),
        (0.14, 1.46),
        (0.085, 1.52),
        (0.10, 1.56),
    ];
    let (n, sub) = (72usize, 5usize);
    let (f0, f1) = (r.r(0., TAU), r.r(7., 11.));
    let at = |j: usize, i: usize| {
        let u = i as f64 / sub as f64;
        let a = (u as usize).min(pr.len() - 2);
        let w = u - a as f64;
        let (rr, z) = (mix(pr[a].0, pr[a + 1].0, w), mix(pr[a].1, pr[a + 1].1, w));
        let an = TAU * j as f64 / n as f64;
        let deep = 0.10 * (1.0 - (z / 1.4).min(1.0)) + 0.012;
        let fold =
            1.0 + deep * ((an * f1.round() + f0 + 1.3 * noise(v(an.cos() * 2.0, an.sin() * 2.0, z * 0.8), seed as u32)).sin());
        t.ap(v(rr * fold * an.cos() * 1.08, rr * fold * an.sin() * 0.80, z))
    };
    let ni = (pr.len() - 1) * sub;
    let no = |j: usize, i: usize| {
        (at((j + 1) % n, i) - at((j + n - 1) % n, i)).cross(at(j, (i + 1).min(ni)) - at(j, i.max(1) - 1)).norm()
    };
    for j in 0..n {
        for i in 0..ni {
            let c = [(j, i), ((j + 1) % n, i), ((j + 1) % n, i + 1), (j, i + 1)];
            m.quadn(c.map(|c| at(c.0, c.1)), c.map(|c| no(c.0, c.1)), c.map(|c| (c.0 as f64 * 0.02, c.1 as f64 * 0.035)), k)
        }
    }
    let p = |x: f64, y: f64, z: f64| t.ap(v(x, y, z));
    m.ball(&T::new(M(t.m.0 * 0.80, t.m.1 * 0.95, t.m.2 * 1.18), p(0., -0.01, 1.63)), 0.102, 20, K::FACE);
    m.ball(&T::new(M(t.m.0 * 0.92, t.m.1 * 1.05, t.m.2 * 1.10), p(0., 0.018, 1.655)), 0.108, 20, K::BARK);
    m.torus(&T::new(M(t.m.0 * 1.1, t.m.1, t.m.2), p(0., 0.05, 1.50)), 0.085, 0.045, 24, 8, k);
    for e in [-1.0, 1.0] {
        m.block(&T::new(t.m, p(0.10 * e, -0.10, 0.04)), v(0.09, 0.26, 0.08) * 1.0, 0.02 * s, K::DARK)
    }
}

pub fn bend(throat: f64, mouth: f64, len: f64, turns: f64, u: f64) -> (V, V, f64) {
    let path = |u: f64| -> V {
        if turns <= 0.0 {
            return Z * (u * len);
        }
        let a = TAU * turns * (1.0 - u);
        let r = len / (TAU * turns) * (0.25 + 1.0 * u * u);
        v(r * a.cos() - len / (TAU * turns) * 1.25, 0.30 * len * (1.0 - u).powi(2) * 0.5, -r * a.sin())
    };
    (path(u), (path((u + 1e-3).min(1.0)) - path((u - 1e-3).max(0.0))).norm(), 0.5 * throat * ((mouth / throat).ln() * u).exp())
}
