impl Skin {
    pub fn grow(f: &(dyn Fn(V) -> f32 + Sync), lo: V, hi: V, h: f32, paint: P) -> Skin {
        let g = |p: V| f(p);
        let mut m = net::net(&g, lo, hi, h);
        let e = h * 0.35;
        for _ in 0..3 {
            m.p = crate::body::par(m.p.len(), |i| {
                let p = m.p[i];
                let d = f(p);
                let g = V(
                    f(p + V(e, 0., 0.)) - f(p - V(e, 0., 0.)),
                    f(p + V(0., e, 0.)) - f(p - V(0., e, 0.)),
                    f(p + V(0., 0., e)) - f(p - V(0., 0., e)),
                ) * (0.5 / e);
                let l = g.dot(g);
                if l < 0.2 {
                    p
                } else {
                    p - g * ((d / l).clamp(-0.4 * h, 0.4 * h))
                }
            });
        }
        Skin { p: m.p, t: m.t.into_iter().map(|t| (t, paint)).collect() }
    }
    fn cut(&mut self, s: &(dyn Fn(V) -> f32 + Sync), to: P, from: Option<P>) {
        let v = crate::body::par(self.p.len(), |i| s(self.p[i]));
        let mut mid = std::collections::HashMap::new();
        let mut out = Vec::with_capacity(self.t.len());
        let old = std::mem::take(&mut self.t);
        let mut p = std::mem::take(&mut self.p);
        for (t, k) in old {
            if from.map_or(false, |f| f != k) {
                out.push((t, k));
                continue;
            }
            let n = t.iter().filter(|&&i| v[i as usize] < 0.0).count();
            if n == 0 {
                out.push((t, k));
                continue;
            }
            if n == 3 {
                out.push((t, to));
                continue;
            }
            let lone = (0..3)
                .find(|&j| (v[t[j] as usize] < 0.0) == (n == 1))
                .expect("a crossing triangle has exactly one vertex on the minority side");
            let (a, b, c) = (t[lone], t[(lone + 1) % 3], t[(lone + 2) % 3]);
            let mut m = |i: u32, j: u32| {
                *mid.entry((i.min(j), i.max(j))).or_insert_with(|| {
                    let (x, y) = (v[i as usize], v[j as usize]);
                    let u = (x / (x - y)).clamp(0.02, 0.98);
                    p.push(p[i as usize] * (1.0 - u) + p[j as usize] * u);
                    p.len() as u32 - 1
                })
            };
            let (ab, ac) = (m(a, b), m(a, c));
            let (ka, kb) = if n == 1 { (to, k) } else { (k, to) };
            out.push(([a, ab, ac], ka));
            out.push(([ab, b, c], kb));
            out.push(([ab, c, ac], kb));
        }
        self.p = p;
        self.t = out;
    }
    pub fn into(self, m: &mut super::mesh::Mesh, by: &dyn Fn(V) -> w::V, grey: bool) {
        let idx: Vec<[u32; 3]> = self.t.iter().map(|t| t.0).collect();
        let q: Vec<w::V> = self.p.iter().map(|p| by(*p)).collect();
        let p32: Vec<V> = q.iter().map(|p| V(p.0 as f32, p.1 as f32, p.2 as f32)).collect();
        let n = net::normals(&p32, &idx);
        for (t, k) in &self.t {
            let g = |i: usize| {
                let p = p32[t[i] as usize];
                [p.0, p.1, p.2]
            };
            let e = |i: usize| {
                let p = n[t[i] as usize];
                [p.0, p.1, p.2]
            };
            let u = |i: usize| {
                let p = p32[t[i] as usize];
                [p.1 + 0.7 * p.0, p.2]
            };
            let k = if grey && !matches!(k, P::WHITE_EYE | P::PUPIL | P::TOOTH | P::MOUTH | P::TONGUE) { P::GREY } else { *k };
            m.t.push(Tri { p: [g(0), g(1), g(2)], n: [e(0), e(1), e(2)], uv: [u(0), u(1), u(2)], mat: super::paint::id(k), near: Default::default() });
        }
    }
}
