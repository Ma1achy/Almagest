impl Smoke {
    pub fn new(
        puffs: &[Puff],
        res: usize,
        sund: V,
        sunl: V,
        skyl: V,
        lamps: &[(V, f64, f64, f64)],
        ground: f64,
        seed: u32,
        drift: V,
        fine: f64,
    ) -> Smoke {
        let (mut lo, mut hi) = (V::all(1e30), V::all(-1e30));
        for p in puffs {
            let r = V::all(p.r * 1.25);
            let (a, b) = (p.p - r, p.p + r);
            lo = v(lo.0.min(a.0), lo.1.min(a.1), lo.2.min(a.2));
            hi = v(hi.0.max(b.0), hi.1.max(b.1), hi.2.max(b.2))
        }
        lo.2 = lo.2.max(ground - 1.0);
        let sz = hi - lo;
        let cell = sz.max() / res as f64;
        let n = [(sz.0 / cell) as usize + 2, (sz.1 / cell) as usize + 2, (sz.2 / cell) as usize + 2];
        let tot = n[0] * n[1] * n[2];
        let mut dens = vec![0f32; tot];
        let mut pale = vec![0f32; tot];
        let slab = n[0] * n[1];
        let at = |i: usize| {
            let z = i / slab;
            let y = (i % slab) / n[0];
            let x = i % n[0];
            lo + v(x as f64, y as f64, z as f64) * cell
        };
        for (z, (dc, pc)) in dens.chunks_mut(slab * n[2].div_ceil(4)).zip(pale.chunks_mut(slab * n[2].div_ceil(4))).enumerate() {
            let z0 = z * n[2].div_ceil(4);
            let zl = dc.len() / slab;
            for p in puffs {
                let p = &{
                    let r0 = p.r.max(1.25 * cell);
                    Puff { r: r0, k: p.k * (p.r / r0).powi(2), ..*p }
                };
                let r = p.r * 1.2;
                let f = |x: f64, l: f64| ((x - l) / cell).floor();
                let (a, b) = (p.p - V::all(r) - lo, p.p + V::all(r) - lo);
                let _ = f;
                let cl = |x: f64, m: usize| (x / cell).max(0.0).min((m - 1) as f64) as usize;
                let (kz0, kz1) = (cl(a.2, n[2]).max(z0), (cl(b.2, n[2]) + 1).min(z0 + zl));
                for k in kz0..kz1 {
                    for j in cl(a.1, n[1])..=cl(b.1, n[1]) {
                        for i in cl(a.0, n[0])..=cl(b.0, n[0]) {
                            let q = lo + v(i as f64, j as f64, k as f64) * cell;
                            let x = (q - p.p).len() / p.r;
                            if x < 1.2 {
                                let w = (1.0 - (x / 1.2).powi(2)).powi(2) * p.k;
                                let at = (k - z0) * slab + j * n[0] + i;
                                dc[at] += w as f32;
                                pc[at] += (w * p.al) as f32
                            }
                        }
                    }
                }
            }
        }
        for i in 0..tot {
            if dens[i] > 0.0 {
                pale[i] /= dens[i]
            }
            if at(i).2 < ground {
                dens[i] = 0.0
            }
        }
        let mut s = Smoke {
            lo,
            hi,
            puffs: puffs.to_vec(),
            ground,
            n,
            cell,
            dens,
            pale,
            sun: vec![],
            sky: vec![],
            glow: vec![],
            g: 0.62,
            fine,
            seed,
            drift,
            sunl,
            sund,
            skyl,
        };
        let run = |s: &Smoke, p: V, d: V, far: f64, step0: f64| -> f64 {
            let mut t = step0 * 0.5;
            let mut tau = 0.0;
            while t < far {
                let q = p + d * t;
                if !s.inside(q) {
                    break;
                }
                tau += s.read(&s.dens, q) * 0.62 * step0;
                t += step0;
                if tau > 40.0 {
                    break;
                }
            }
            tau
        };
        let mut sun = vec![0f32; tot];
        let mut sky = vec![0f32; tot];
        let mut glow = vec![[0f32; 3]; tot];
        let b = Band::new(BandKind::Visible);
        let ch = tot.div_ceil(16);
        {
            let sr = &s;
            for (c, ((a, k), g)) in sun.chunks_mut(ch).zip(sky.chunks_mut(ch)).zip(glow.chunks_mut(ch)).enumerate() {
                for i in 0..a.len() {
                    let id = c * ch + i;

                    let p = at(id);
                    a[i] = (run(sr, p, sund, 1e9, cell * 1.6)) as f32;
                    let up = (run(sr, p, v(0., 0., 1.), 1e9, cell * 3.0)
                        + run(sr, p, v(0.8, 0., 0.6), 1e9, cell * 3.0)
                        + run(sr, p, v(-0.5, 0.65, 0.6), 1e9, cell * 3.0)
                        + run(sr, p, v(-0.5, -0.65, 0.6), 1e9, cell * 3.0))
                        * 0.25;
                    k[i] = up as f32;
                    let mut e = V::default();
                    for l in lamps {
                        let q = l.0 - p;
                        let d = q.len();
                        if d < l.3 * 0.3 {
                            continue;
                        }
                        let t = run(sr, p, q / d, d, cell * 2.0 + d * 0.02);
                        let e0 = b.lamp(l.1 / (4.0 * PI) / (d * d).max(6.0 * l.3 * l.3), l.2);
                        e += e0 * ((-t).exp() + 0.35 * (-t * 0.25).exp())
                    }
                    g[i] = [e.0 as f32, e.1 as f32, e.2 as f32]
                }
            }
        }
        s.sun = sun;
        s.sky = sky;
        s.glow = glow;
        s
    }
    fn inside(&self, p: V) -> bool {
        let q = p - self.lo;
        q.0 >= 0.0
            && q.1 >= 0.0
            && q.2 >= 0.0
            && q.0 < (self.n[0] - 1) as f64 * self.cell
            && q.1 < (self.n[1] - 1) as f64 * self.cell
            && q.2 < (self.n[2] - 1) as f64 * self.cell
    }
    fn eight(&self, p: V) -> (usize, [f64; 3]) {
        let q = (p - self.lo) / self.cell;
        let (i, j, k) = ((q.0 as usize).min(self.n[0] - 2), (q.1 as usize).min(self.n[1] - 2), (q.2 as usize).min(self.n[2] - 2));
        (k * self.n[0] * self.n[1] + j * self.n[0] + i, [q.0 - i as f64, q.1 - j as f64, q.2 - k as f64])
    }
    fn read(&self, f: &[f32], p: V) -> f64 {
        let (i, w) = self.eight(p);
        let (x, xy) = (self.n[0], self.n[0] * self.n[1]);
        let g = |a: usize| f[a] as f64;
        let l = |a: usize| mix(g(a), g(a + 1), w[0]);
        mix(mix(l(i), l(i + x), w[1]), mix(l(i + xy), l(i + xy + x), w[1]), w[2])
    }
    fn hue(&self, p: V) -> V {
        let (i, w) = self.eight(p);
        let xy = self.n[0] * self.n[1];
        let x = self.n[0];
        let g = |a: usize| {
            let q = self.glow[a];
            v(q[0] as f64, q[1] as f64, q[2] as f64)
        };
        let l = |a: usize| g(a).mix(g(a + 1), w[0]);
        l(i).mix(l(i + x), w[1]).mix(l(i + xy).mix(l(i + xy + x), w[1]), w[2])
    }
    fn thick(&self, p: V, foot: f64) -> f64 {
        let d = self.read(&self.dens, p);
        if d <= 1e-6 {
            return 0.0;
        }
        let q = (p - self.drift) / self.fine;
        let bill = {
            let mut a = 0.0;
            let mut k = 1.0;
            let mut am = 0.55;
            for o in 0..6 {
                let e = 1.0 - step(0.3, 0.8, foot / self.fine * k);
                if e <= 0.0 {
                    break;
                }
                a += am * e * (3.4 * noise(q * k + V::all(o as f64 * 9.1), self.seed + o).abs() - 0.75);
                k *= 2.1;
                am *= 0.58
            }
            a
        };
        let peak = 1.0 - (-d * self.fine * 1.6).exp();
        let x = peak * 1.7 - 0.80 + 0.85 * bill * (1.0 - 0.45 * peak);
        d * step(0.0, 0.30, x) * 1.5
    }
    fn crease(&self, p: V, foot: f64) -> f64 {
        let q = (p - self.drift) / self.fine;
        let mut a = 0.0;
        let mut k = 1.0;
        let mut am = 0.55;
        for o in 0..5 {
            let e = 1.0 - step(0.3, 0.8, foot / self.fine * k);
            if e <= 0.0 {
                break;
            }
            a += am * e * (3.4 * noise(q * k + V::all(o as f64 * 9.1), self.seed + o).abs() - 0.75);
            k *= 2.1;
            am *= 0.62
        }
        mix(0.42, 1.22, step(-0.75, 0.75, a))
    }
}
impl Far for Smoke {
    fn puffs(&self) -> Option<Vec<f64>> {
        let head = [self.puffs.len() as f64, self.ground, self.fine];
        Some(head.into_iter().chain(self.puffs.iter().flat_map(|p| [p.p.0, p.p.1, p.p.2, p.r, p.k])).collect())
    }
    fn fume(&self) -> Option<Vec<u32>> {
        Some(crate::fume::smoke(self, self.n, self.cell, &self.dens, &self.pale, &self.sun, &self.sky, &self.glow))
    }
    fn look(&self, b: &Band, _: &[Sun], o: V, d: V, far: f64, angle: f64, rough: bool, dice: f64) -> Option<Seen> {
        let (mut a, mut e) = (0f64, far);
        let hi = self.lo + v((self.n[0] - 1) as f64, (self.n[1] - 1) as f64, (self.n[2] - 1) as f64) * (self.cell * 0.9999);
        for k in 0..3 {
            let i = 1.0 / d.at(k);
            let (p, q) = ((self.lo.at(k) - o.at(k)) * i, (hi.at(k) - o.at(k)) * i);
            a = a.max(p.min(q));
            e = e.min(p.max(q))
        }
        if a >= e {
            return None;
        }
        let n = if rough { 14.0 } else { 110.0 };
        let h = ((e - a) / n).max(self.cell * if rough { 1.2 } else { 0.35 });
        let mut t = a + h * dice;
        let mut l = V::default();
        let mut tr = 1.0;
        let mut near = far;
        let c = d.dot(self.sund);
        let ph = |g: f64| phase_hg(c, g);
        let (p0, p1, p2) = (ph(self.g), ph(self.g * 0.5), ph(0.1));
        let vis = b.kind != BandKind::Thermal;
        while t < e {
            let p = o + d * t;
            if !self.inside(p) {
                t += h;
                continue;
            }
            let coarse = self.read(&self.dens, p);
            if coarse <= 1e-6 {
                t += h * 1.5;
                continue;
            }
            let k = self.thick(p, angle * t);
            if k > 1e-7 {
                if near == far {
                    near = t
                }
                let al = self.read(&self.pale, p).min(0.998);
                let ts = self.read(&self.sun, p);
                let up = self.read(&self.sky, p);
                let mut j = V::default();
                if vis {
                    j = {
                        let lost = (3.0 * (1.0 - al) * 0.4).sqrt();
                        let many = |t: f64| (-t * lost).exp() / (1.0 + 0.28 * t);
                        self.sunl * (al * p0 * (-ts).exp() + al * 0.215 * many(ts) * (0.75 + 0.5 * p2 * 4.0 * PI * 0.5))
                            + self.skyl * (al * 0.95 * many(up) + 0.03)
                    } + self.hue(p) * (al / (4.0 * PI) * 2.2)
                } else {
                    j += b.body(300.0) * (1.0 - al * 0.2)
                }
                if vis && !rough {
                    j = j * self.crease(p, angle * t)
                }
                let x = k * h;
                let w = 1.0 - (-x).exp();
                l += j * (tr * w);
                tr *= 1.0 - w;
                if tr < 4e-3 {
                    tr = 0.0;
                    break;
                }
            }
            t += h
        }
        if near == far {
            None
        } else {
            Some(Seen { light: l, through: V::all(tr), near })
        }
    }
    fn shade(&self, _: &Band, p: V, d: V) -> V {
        let (mut a, mut e) = (0f64, 1e30f64);
        let hi = self.lo + v((self.n[0] - 1) as f64, (self.n[1] - 1) as f64, (self.n[2] - 1) as f64) * (self.cell * 0.9999);
        for k in 0..3 {
            let i = 1.0 / d.at(k);
            let (x, y) = ((self.lo.at(k) - p.at(k)) * i, (hi.at(k) - p.at(k)) * i);
            a = a.max(x.min(y));
            e = e.min(x.max(y))
        }
        if a >= e {
            return V::all(1.0);
        }
        let n = 14;
        let h = (e - a) / n as f64;
        let mut tau = 0.0;
        for i in 0..n {
            let q = p + d * (a + h * (i as f64 + 0.5));
            if self.inside(q) {
                tau += self.read(&self.dens, q) * 0.62 * h
            }
        }
        V::all((-tau * 0.8).exp())
    }
}
