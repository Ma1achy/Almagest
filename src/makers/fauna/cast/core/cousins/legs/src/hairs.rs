fn strand(p: V, t: V, n: V, len: f32, lift: f32, wave: V) -> [V; 4] {
    let d = |a: f32| t * a.cos() + n * a.sin();
    let l = len / 3.0;
    let p1 = p + d(lift * 1.5) * l;
    let p2 = p1 + (d(lift * 0.9) + wave * 0.5).unit() * l;
    let p3 = p2 + (d(lift * 0.35) + wave).unit() * l;
    [p, p1, p2, p3]
}
/// source: Cook et al. 2007 stochastic simplification
pub fn hairs(pl: &Plan, c: &Coat, s: &Skin, sp: &[Spot], p: &[V], n: &[V], wide: f32, cover: f32) -> Vec<Hair> {
    let parts = par(s.f.len(), |fi| {
        let t = s.f[fi];
        let [i, j, k] = t.map(|x| x as usize);
        if [i, j, k].iter().filter(|x| sp[**x].stuff != Stuff::Fur).count() > 0 {
            return vec![];
        }
        let (a, b, d) = (s.p[i], s.p[j], s.p[k]);
        let (e1, e2) = (b - a, d - a);
        let cr = e1.cross(e2);
        let area = 0.5 * cr.len();
        if area < 1e-12 {
            return vec![];
        }
        let rn = cr.unit();
        let len = (sp[i].len + sp[j].len + sp[k].len) / 3.0;
        let w = wide;
        let want = cover * area / (len * w);
        let mut r = Dice((fi as u64).wrapping_mul(0x9E37).wrapping_add((c.seed * 1000.0) as u64));
        let cnt = (want + r.u()) as usize;
        let (q1, q2) = (p[j] - p[i], p[k] - p[i]);
        let qn = q1.cross(q2).unit();
        let (g11, g12, g22) = (e1.dot(e1), e1.dot(e2), e2.dot(e2));
        let det = (g11 * g22 - g12 * g12).max(1e-20);
        (0..cnt)
            .map(|_| {
                let (mut u, mut v) = (r.u(), r.u());
                if u + v > 1.0 {
                    u = 1.0 - u;
                    v = 1.0 - v;
                }
                let m = |f: &dyn Fn(usize) -> V| f(i) * (1.0 - u - v) + f(j) * u + f(k) * v;
                let rest = a + e1 * u + e2 * v;
                let fl = m(&|x| sp[x].flow);
                let (x1, x2) = (fl.dot(e1), fl.dot(e2));
                let (ca, cb) = ((x1 * g22 - x2 * g12) / det, (x2 * g11 - x1 * g12) / det);
                let nn = m(&|x| n[x]).unit();
                let _ = (rn, qn);
                let mut t = q1 * ca + q2 * cb;
                t = (t - nn * t.dot(nn)).unit();
                let sd = nn.cross(t);
                let q = rest * (62.0 + 20.0 * (0.03 / len.max(0.01)).min(2.0));
                let lock = V(noise(q), noise(q + V(31.0, 7.0, 3.0)), noise(q + V(5.0, 17.0, 41.0)));
                let fine = rest * 210.0;
                let lk2 = noise(fine);
                let cl = c.clump;
                let turn = 0.30 * cl * lock.0 + 0.22 * cl * lk2 + 0.16 * (r.u() + r.u() - 1.0);
                let t2 = (t + sd * turn).unit();
                let sc = |f: &dyn Fn(usize) -> f32| f(i) * (1.0 - u - v) + f(j) * u + f(k) * v;
                let guard = r.u() < 0.025;
                let l = if guard { 1.2 } else { 1.0 } * sc(&|x| sp[x].len) * (0.62 + 0.5 * r.u()) * (1.0 + 0.18 * cl * lock.1);
                let up = (0.55 + 0.45 * (0.0009 / wide).min(1.0))
                    * if guard { 1.8 } else { 1.0 }
                    * sc(&|x| sp[x].lift)
                    * (0.65 + 0.6 * r.u())
                    * (1.0 + 0.55 * cl * lock.2);
                let pg = Pig { eu: sc(&|x| sp[x].pig.eu), ph: sc(&|x| sp[x].pig.ph) };
                let calm = (0.0009 / wide).min(1.0);
                let one = 1.0 + 0.32 * calm * (r.u() - 0.5);
                let old = 1.0 + 0.20 * noise(rest * 7.0) + 0.26 * noise(rest * 19.0) + 0.42 * lock.1 * cl;
                let root = Pig { eu: pg.eu * (1.0 - 0.30 * calm) * one, ph: pg.ph * (1.0 - 0.35 * calm) };
                let tip = Pig { eu: pg.eu * one * old * (1.0 + 0.8 * (r.u() < 0.12) as u8 as f32 * calm), ph: pg.ph * one * old };
                Hair {
                    p: strand(m(&|x| p[x]) - nn * 0.0004, t2, nn, l, up.max(0.05), sd * (0.10 * (r.u() - 0.5)) + nn * 0.0),
                    r: 0.5 * w * (0.7 + 0.6 * r.u()),
                    a: code(tint(root)),
                    b: code(tint(tip)),
                }
            })
            .collect()
    });
    let _ = pl;
    parts.into_iter().flatten().collect()
}
