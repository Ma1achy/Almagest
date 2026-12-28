impl Maker<'_> {
    fn hide(&mut self, s: &mut Scene, name: &str) -> u32 {
        let name = if name.is_empty() { "shell" } else { name };
        if let Some(i) = self.hides.get(name) {
            return *i;
        }
        let h = self.rec.get("hides").get(name);
        assert!(*h != J::Nil, "no hide called {name}");
        let k = s.skin(hide(h, self.pose.dust));
        self.hides.insert(name.into(), k);
        k
    }
    fn fur(&mut self, s: &mut Scene, g: &mut Geo, l: &Line, list_: &[J], from: usize, r: &mut Rng) {
        let to = g.f.len();
        for f in list_ {
            let sk = self.hide(s, if f.has("hide") { f.s("hide") } else { "hair" });
            let ar = f.ns("area");
            let ar = if ar.len() == 4 { ar } else { vec![0.0, 1.0, 0.0, 180.0] };
            let ln = f.ns("L");
            let ln = [ln[0], *ln.get(1).unwrap_or(&ln[0])];
            let thin = (self.pose.error_mm / 0.02).max(1.0);
            let rad = f.n("r", 0.006) * thin.powf(0.75).max(1.0);
            let per = f.n("per", 100.0) * self.pose.hair / thin.powf(0.95);
            let (lift, lay, bend, stray, tuft) =
                (f.n("lift", 40.0), f.n("lay", 0.0).to_radians(), f.n("bend", 25.0), f.n("stray", 12.0), f.n("tuft", 0.25));
            let c = f.ns("c");
            let c = if c.len() == 3 { V(c[0], c[1], c[2]) } else { V::all(0.03) };
            let tip = f.ns("tip");
            let tip = if tip.len() == 3 { V(tip[0], tip[1], tip[2]) } else { c };
            let bands: Vec<(f32, V)> = f
                .l("bands")
                .iter()
                .map(|b| {
                    let b = b.nums();
                    (b[0], V(b[1], b[2], b[3]))
                })
                .collect();
            let plume = f.n("plume", 0.0);
            let blunt = f.n("blunt", 0.1);
            let soft = f.n("soft", 0.02);
            let curl = f.n("curl", 0.0);
            for t in from..to {
                let q = g.f[t];
                let v = [g.v[q[0] as usize], g.v[q[1] as usize], g.v[q[2] as usize]];
                if v[0].k <= 0.0 {
                    continue;
                }
                let (u, a) = (v[0].uv[0], (v[0].uv[1] - 0.5) * 360.0);
                if u < ar[0] - 2.0 * soft || u > ar[1] + 2.0 * soft || a.abs() < ar[2] - 5.0 || a.abs() > ar[3] + 5.0 {
                    continue;
                }
                let area = (v[1].p - v[0].p).cross(v[2].p - v[0].p).len() * 0.5;
                let want = area * per;
                let n = want as usize + (r.u() < want.fract()) as usize;
                for _ in 0..n {
                    let (mut x, mut y) = (r.u(), r.u());
                    if x + y > 1.0 {
                        x = 1.0 - x;
                        y = 1.0 - y;
                    }
                    let p = v[0].p * (1.0 - x - y) + v[1].p * x + v[2].p * y;
                    let (u, a) = (v[0].uv[0] * (1.0 - x - y) + v[1].uv[0] * x + v[2].uv[0] * y, a.abs());
                    let uj = u + soft * r.g();
                    if uj < ar[0] || uj > ar[1] || a + 3.0 * r.g() < ar[2] || a + 3.0 * r.g() > ar[3] {
                        continue;
                    }
                    let (o, side, up) = l.at(u);
                    let _ = (side, up);
                    let mut nn = (v[0].n * (1.0 - x - y) + v[1].n * x + v[2].n * y).unit();
                    if nn.dot(p - o) < 0.0 {
                        nn = -nn;
                    }
                    let ax = (l.at((u + 0.02).min(1.0)).0 - l.at((u - 0.02).max(0.0)).0).unit();
                    let tt = ax.off(nn);
                    let tt = if tt.len() > 0.15 { tt.unit() } else { basis(nn).0 };
                    let tu = V(noise(p * 1.9), noise(p * 1.9 + V(5.0, 9.0, 1.0)), noise(p * 1.9 + V(3.0, 1.0, 8.0))) * tuft;
                    let w = (lay + (stray * r.g()).to_radians()) as f32;
                    let dir = turn(tt, nn, w);
                    let li = (lift + stray * r.g()).to_radians();
                    let mut d = (dir * li.cos() + nn * li.sin() + tu).unit();
                    if d.dot(nn) < 0.04 {
                        d = (d + nn * (0.06 - d.dot(nn))).unit();
                    }
                    let len = (ln[0] + (ln[1] - ln[0]) * r.u()) * (1.0 + 0.18 * noise(p * 2.7));
                    let ben =
                        (dir * (1.0) - nn * 0.35 + V(r.g(), r.g(), r.g()) * (0.35 + curl)).unit() * (bend.to_radians() * 0.42);
                    let steps = if len / rad > 60.0 { 5 } else { 3 };
                    let mut pts = vec![p - d * (0.3 * rad)];
                    let mut q = p;
                    for _ in 0..steps {
                        q = q + d * (len / steps as f32);
                        pts.push(q);
                        d = (d + ben + V(r.g(), r.g(), r.g()) * (0.10 * curl)).unit();
                    }
                    let base = if bands.is_empty() {
                        c
                    } else {
                        let mut b = bands[0].1;
                        for (k, col) in &bands {
                            if uj + 0.012 * r.g() >= *k {
                                b = *col;
                            }
                        }
                        b
                    };
                    let j = 1.0 + 0.22 * r.g();
                    let (c0, c1) = (base * j, if tip == c { base * j } else { tip * j });
                    let rr = rad * (0.75 + 0.5 * r.u());
                    g.strand(&pts, &|t| rr * lerp(1.0, blunt, t.powf(1.6)), &|t| mix(c0, c1, t).max(V::all(0.004)), sk);
                    if plume > 0.0 && self.pose.error_mm < 0.03 {
                        let nb = (plume * len) as usize;
                        for b in 0..nb {
                            let t = 0.12 + 0.86 * (b as f32 + r.u()) / nb as f32;
                            let x = t * steps as f32;
                            let i = (x as usize).min(steps - 1);
                            let p = mix(pts[i], pts[i + 1], x - i as f32);
                            let ax = (pts[i + 1] - pts[i]).unit();
                            let (m, n2) = basis(ax);
                            let an = 6.2831853 * r.u();
                            let dd = (ax * 0.8 + (m * an.cos() + n2 * an.sin()) * 0.6).unit();
                            let bl = 0.045 + 0.05 * r.u();
                            g.strand(&[p, p + dd * bl], &|t| rr * 0.42 * (1.0 - 0.7 * t), &|_| mix(c0, c1, t), sk);
                        }
                    }
                }
            }
        }
    }
    fn spines(&mut self, s: &mut Scene, g: &mut Geo, l: &Line, lo: &Loft, list_: &[J], r: &mut Rng) {
        for q in list_ {
            let sk = self.hide(s, if q.has("hide") { q.s("hide") } else { "shell" });
            let n = q.n("count", 1.0) as usize;
            let u = {
                let u = q.ns("at");
                [u[0], *u.get(1).unwrap_or(&u[0])]
            };
            let an = q.ns("angle");
            let (len, rad) = (q.n("L", 0.5), q.n("r", 0.05));
            let lift = q.n("lift", 45.0).to_radians();
            let c = q.ns("c");
            let c = if c.len() == 3 { V(c[0], c[1], c[2]) } else { V::all(1.0) };
            for a in &an {
                for i in 0..n {
                    let t = if n > 1 { i as f32 / (n - 1) as f32 } else { 0.5 };
                    let uu = u[0] + (u[1] - u[0]) * t + 0.01 * r.g() * q.n("loose", 1.0);
                    let p = lo.point(l, uu, *a, 1.0, -rad);
                    let (o, ..) = l.at(uu);
                    let nn = (p - o).unit();
                    let ax = (l.at((uu + 0.02).min(1.0)).0 - l.at((uu - 0.02).max(0.0)).0).unit();
                    let nn = nn.off(ax).unit();
                    let d = ax * lift.cos() + nn * lift.sin();
                    let k = len * (1.0 + 0.2 * r.g()) * lerp(1.0, q.n("last", 1.0), t);
                    let hook = q.n("hook", 0.15);
                    let pts: Vec<V> = (0..7)
                        .map(|i| {
                            let t = i as f32 / 6.0;
                            p + d * (k * t) + (ax * hook - nn * hook * 0.4) * (k * t * t)
                        })
                        .collect();
                    g.tube(&pts, &|t| rad * (1.0 - t).max(0.0).powf(0.7) + 0.002, 8, c, sk);
                }
            }
        }
    }
    fn shell(&mut self, s: &mut Scene, g: &mut Geo, j: &J, l: &Line, skin: u32, r: &mut Rng, seed: f32) -> Loft {
        let mut lo = Loft::read(j, skin);
        lo.seed = seed;
        let from = g.f.len();
        if j.has("segs") {
            let q = j.get("segs");
            let n = q.n("count", 6.0) as usize;
            let ls = q.ns("L");
            let cut: Vec<f32> = {
                let tot: f32 = (0..n).map(|i| list(&ls, i as f32 / (n - 1).max(1) as f32)).sum();
                let mut c = 0.0;
                let mut o = vec![0.0];
                for i in 0..n {
                    c += list(&ls, i as f32 / (n - 1).max(1) as f32) / tot;
                    o.push(c);
                }
                o
            };
            let hides = q.l("hides");
            let lap = q.n("lap", 0.03);
            let sk = if self.rec.get("hides").has("soft") { self.hide(s, "soft") } else { skin };
            let mut inner = lo.clone();
            inner.grow = -q.n("step", 0.05) * 1.3;
            inner.thick = 0.0;
            inner.arc = [-180.0, 180.0];
            inner.skin = sk;
            inner.tint.clear();
            inner.relief.clear();
            inner.make(g, l, self.pose.error_mm * 1.5);
            for v in g.v.iter_mut().rev().take(4) {
                let _ = v;
            }
            let start = g.f.len();
            for t in from..start {
                let f = g.f[t];
                for k in f {
                    g.v[k as usize].k = 0.0;
                }
            }
            for i in 0..n {
                let mut p = lo.clone();
                p.range = [cut[i], (cut[i + 1] + lap).min(1.0)];
                p.step = q.n("step", 0.05);
                p.seed = seed + i as f32;
                if let Some(J::S(h)) = hides.get(i.min(hides.len().max(1) - 1)) {
                    p.skin = self.hide(s, h);
                }
                if q.has("arcs") {
                    for a in q.l("arcs") {
                        let a = a.nums();
                        let mut p = p.clone();
                        p.arc = [a[0], a[1]];
                        p.make(g, l, self.pose.error_mm);
                    }
                } else {
                    p.make(g, l, self.pose.error_mm);
                }
            }
        } else {
            lo.make(g, l, self.pose.error_mm);
        }
        self.fur(s, g, l, j.l("fur"), from, r);
        self.spines(s, g, l, &lo, j.l("spines"), r);
        lo
    }
}
