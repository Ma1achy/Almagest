impl Globe {
    pub fn new(c: V, r: f64, kind: Kind, seed: u32) -> Globe {
        let mut g = Globe {
            c,
            r,
            turn: M::ONE,
            kind,
            seed,
            air: if kind == Kind::Living { 1.0 } else { 0.0 },
            cloud: 0.5,
            sea: 0.05,
            towns: 0.0,
            tint: [0.08, 0.12, 0.14, 0.16, 0.2, 0.25, 0.25, 0.07],
            table: vec![],
        };
        if g.air > 0.0 {
            g.table = (0..NH * NM)
                .map(|i| {
                    let h = TOP * ((i / NM) as f64 / (NH - 1) as f64).powi(2);
                    let m = -0.35 + 1.35 * ((i % NM) as f64 / (NM - 1) as f64);
                    g.column(h, m)
                })
                .collect()
        }
        g
    }
    pub fn dens(h: f64) -> [f64; 3] {
        [(-h / HR).exp(), (-h / HM).exp(), (1.0 - ((h - 25e3) / 15e3).abs()).max(0.0)]
    }
    fn column(&self, h: f64, m: f64) -> [f64; 3] {
        let o = v(0., 0., self.r + h);
        let d = v((1.0 - m * m).max(0.0).sqrt(), 0., m);
        let Some((_, e)) = ball(o, d, V::default(), self.r + TOP) else { return [0.0; 3] };
        let mut s = [0.0; 3];
        let n = 80;
        let mut last = 0.0;
        for i in 0..n {
            let t = e * ((i + 1) as f64 / n as f64).powf(1.5);
            let q = o + d * ((t + last) * 0.5);
            let hh = q.len() - self.r;
            if hh < -12e3 {
                return [1e9; 3];
            }
            let k = Self::dens(hh.max(0.0));
            for j in 0..3 {
                s[j] += k[j] * (t - last)
            }
            last = t
        }
        s
    }
    fn path(&self, h: f64, m: f64) -> [f64; 3] {
        if h >= TOP {
            return [0.0; 3];
        }
        let y = (h.max(0.0) / TOP).sqrt() * (NH - 1) as f64;
        let x = clamp((m + 0.35) / 1.35, 0.0, 1.0) * (NM - 1) as f64;
        let (i, j) = ((y as usize).min(NH - 2), (x as usize).min(NM - 2));
        let (a, b) = (y - i as f64, x - j as f64);
        let g = |i: usize, j: usize| self.table[i * NM + j];
        let mut o = [0.0; 3];
        for k in 0..3 {
            o[k] = mix(mix(g(i, j)[k], g(i, j + 1)[k], b), mix(g(i + 1, j)[k], g(i + 1, j + 1)[k], b), a)
        }
        o
    }
    pub fn betas(&self, b: &Band) -> (V, V, V) {
        let f = |l: f64| {
            (
                1.16e-5 * (0.55 / l).powf(4.08),
                4e-6 * (0.55 / l).powf(1.2),
                if l < 0.75 { 2.4e-6 * (-((l - 0.60) / 0.055).powi(2)).exp() } else { 0.0 },
            )
        };
        let (x, y, z) = (f(b.um[0]), f(b.um[1]), f(b.um[2]));
        (v(x.0, y.0, z.0) * self.air, v(x.1, y.1, z.1) * self.air, v(x.2, y.2, z.2) * self.air)
    }
    pub fn dim(&self, k: [f64; 3], be: &(V, V, V)) -> V {
        (be.0 * k[0] + be.1 * (k[1] * 1.1) + be.2 * k[2]).map(|x| (-x).exp())
    }

    pub fn clouds(&self, n: V, foot: f64) -> f64 {
        if self.cloud <= 0.0 {
            return 0.0;
        }
        let s = self.seed + 100;
        let lat = n.2;
        let w = v(noise(n * 2.1, s), noise(n * 2.1 + V::all(31.), s), noise(n * 2.1 + V::all(67.), s));
        let w2 = v(
            noise(n * 6.5 + w * 1.5, s + 1),
            noise(n * 6.5 + w * 1.5 + V::all(9.), s + 1),
            noise(n * 6.5 + w * 1.5 + V::all(47.), s + 1),
        );
        let q = n + w * 0.17 + w2 * 0.028;
        let belt = 0.35 * (-(lat / 0.12).powi(2)).exp() - 0.30 * (-((lat.abs() - 0.42) / 0.16).powi(2)).exp()
            + 0.25 * step(0.55, 0.8, lat.abs());
        let big = fbm(q * 3.2, 4, 0.55, foot * 3.2, s + 2);
        let front = 1.0 - (noise(q * 4.0, s + 3)).abs() * 3.2;
        let cov = 0.95 * big + 0.28 * front.max(-0.6) + belt + (self.cloud - 0.5) * 1.6 - 0.12;
        if cov < -0.75 {
            return 0.0;
        }
        let kind = step(-0.35, 0.45, noise(n * 9.0 + w, s + 7) + 0.4 * noise(n * 23.0, s + 8));
        let fine = fbm(q * 17.0, 12, mix(0.52, 0.68, kind), foot * 17.0, s + 4) * mix(0.75, 1.0, kind)
            + 0.30
                * kind
                * clamp(fbm(n * 420.0 + w2 * 9.0, 4, 0.6, foot * 420.0, s + 9) * 2.0, -1.0, 0.6)
                * (1.0 - step(0.15, 0.6, foot * 420.0));
        let k = foot * 330.0;
        let puffs = if k < 0.6 {
            let patch = step(-0.15, 0.45, fbm(n * 17.0 + w2 * 0.8, 3, 0.6, foot * 17.0, s + 6));
            let g = fbm(n * 330.0 + w2 * 6.0, 5, 0.68, k, s + 5);
            (g * 1.5 + 0.72 * patch - 0.62).max(-0.3)
        } else {
            0.0
        };
        let calm = step(0.30, -0.30, cov);
        clamp((cov + 0.62 * fine - 0.05).max(calm * puffs * 0.9 * (1.0 - step(0.2, 0.6, k))), 0.0, 1.4)
    }
    pub fn land(&self, n: V, foot: f64) -> f64 {
        let s = self.seed;
        let w = v(noise(n * 1.7, s), noise(n * 1.7 + V::all(13.), s), noise(n * 1.7 + V::all(29.), s));
        let q = n + w * 0.32;
        fbm(q * 1.5, 14, 0.53, foot * 1.5, s + 1) - self.sea
    }
    pub fn relief(&self, n: V, foot: f64) -> f64 {
        let s = self.seed + 9;
        let f = 24.0;
        let mut a = 1.0;
        let mut g = 0.0;
        let mut k = f;
        for i in 0..8 {
            let e = 1.0 - step(0.25, 0.6, foot * k);
            if e <= 0.0 {
                break;
            }
            g += a * e * (0.5 - noise(n * k, s + i).abs());
            a *= 0.52;
            k *= 2.07
        }
        g
    }
    fn craters(&self, n: V, foot: f64) -> f64 {
        let mut h = 0.0;
        let mut k = 5.0;
        let mut a = 1.0;
        for i in 0..8 {
            if foot * k > 0.35 {
                break;
            }
            let (d, _, id) = cells(n * k, self.seed + 40 + i);
            if id & 7 > if i < 3 { 3 } else { 5 } {
                a *= 0.55;
                k *= 2.13;
                continue;
            }
            let fresh = 0.25 + 0.75 * ((id >> 16 & 255) as f64 / 255.0).powi(2);
            let r = 0.18 + 0.27 * ((id >> 8 & 255) as f64 / 255.0).powi(3);
            let x = d / r;
            if x < 1.6 {
                h += a * r * fresh * if x < 1.0 { x * x * 1.0 - 0.75 } else { 0.25 * (1.0 - (x - 1.0) / 0.6).powi(2) }
            }
            a *= 0.47;
            k *= 2.13
        }
        h
    }
    fn ground(&self, b: &Band, suns: &[Sun], n0: V, d: V, foot: f64, rough: bool) -> V {
        let n = self.turn.tr(n0);
        let p = self.c + n0 * self.r;
        let mut out = V::default();
        let airy = self.air > 0.0;
        let foot = if rough { foot.max(0.01) } else { foot };
        let bump = |f: &dyn Fn(V) -> f64, amp: f64, e: f64| -> V {
            let (a, c) = frame(n);
            let h = f(n);
            let g = (a * (f((n + a * e).norm()) - h) + c * (f((n + c * e).norm()) - h)) * (amp / e);
            self.turn.ap((n - g).norm())
        };
        let e = foot.max(2e-5) * 1.2;
        let lat = n.2;
        let (mut rho, mut nn, mut sea, mut h) = (b.rho(&self.tint), n0, false, 1.0);
        match self.kind {
            Kind::Living => {
                h = self.land(n, foot);
                if h < 0.0 {
                    sea = true;
                    let shoal = (h * 60.0).exp() * 0.5;
                    rho = b
                        .rho(&[0.03, 0.036, 0.016, 0.005, 0.001, 0.0, 0.0, 0.01])
                        .mix(b.rho(&[0.06, 0.14, 0.15, 0.06, 0.01, 0.0, 0.0, 0.01]), shoal)
                } else {
                    let wet = 0.55 * noise(n * 3.0, self.seed + 5)
                        + 0.35 * fbm(n * 14.0, 5, 0.6, foot * 14.0, self.seed + 6)
                        + 0.6 * (-(lat / 0.2).powi(2)).exp()
                        - 0.55 * (-((lat.abs() - 0.42) / 0.13).powi(2)).exp()
                        + 0.15;
                    let green = b.rho(&[0.03, 0.038, 0.062, 0.045, 0.30, 0.18, 0.08, 0.03]);
                    let sand = b.rho(&[0.09, 0.17, 0.225, 0.28, 0.36, 0.45, 0.4, 0.06]);
                    let scrub = b.rho(&[0.05, 0.08, 0.115, 0.13, 0.27, 0.27, 0.2, 0.04]);
                    rho = sand.mix(scrub, step(-0.35, 0.0, wet)).mix(green, step(0.0, 0.35, wet))
                        * (1.0 + 0.35 * fbm(n * 90.0, 6, 0.65, foot * 90.0, self.seed + 7));
                    if !rough {
                        nn = bump(&|m| self.relief(m, foot), 0.0010, e)
                    }
                }
                let snow = step(0.80, 0.90, lat.abs() + 0.06 * noise(n * 9.0, 3) + 0.05 * h.max(0.0));
                if snow > 0.0 {
                    rho = rho.mix(b.rho(&[0.8, 0.8, 0.8, 0.78, 0.65, 0.1, 0.05, 0.02]), snow);
                    if snow > 0.5 {
                        sea = false
                    }
                }
            }
            Kind::Bare => {
                rho *= 1.0 - 0.35 * step(-0.1, 0.25, fbm(n * 1.6, 6, 0.55, foot * 1.6, self.seed + 1))
                    + 0.12 * fbm(n * 20.0, 6, 0.6, foot * 20.0, self.seed + 2);
                if !rough {
                    nn = bump(&|m| self.craters(m, foot), 0.17, e)
                }
            }
            Kind::Ice => {
                let t = fbm(n * 2.2 + V::all(0.5 * noise(n * 3.0, 9)), 7, 0.6, foot * 2.2, self.seed + 1);
                let dark = b.rho(&[0.05, 0.09, 0.15, 0.24, 0.35, 0.4, 0.3, 0.08]);
                rho = b.rho(&[0.6, 0.66, 0.68, 0.68, 0.62, 0.2, 0.1, 0.03]).mix(dark, step(0.10, 0.75, t) * 0.7);
                let cr = 1.0 - (noise(n * 6.0 + V::all(0.5 * noise(n * 5.0, 4)), self.seed + 3)).abs() * 30.0;
                rho *= (1.0 - 0.35 * cr.max(0.0)) * (1.0 + 0.12 * fbm(n * 30.0, 7, 0.65, foot * 30.0, 77));
                if !rough {
                    nn = bump(&|m| self.craters(m, foot) + 0.02 * self.relief(m, foot), 0.085, e)
                }
            }
        }
        let cl = if airy { self.clouds(n, foot) } else { 0.0 };
        let tau = 95.0 * (cl - 0.10).max(0.0).powf(1.35);
        let veil = tau * 0.13 / (1.0 + tau * 0.13);
        let be = self.betas(b);
        if b.kind == BandKind::Thermal {
            let day = suns.iter().map(|s| s.see(p, b).0.dot(n0).max(0.0)).fold(0.0, f64::max);
            let t = if airy {
                let g = 301.0 - 48.0 * lat * lat - if sea { 0.0 } else { 6.0 - 18.0 * day };
                mix(g, g - 25.0 - 45.0 * clamp(cl, 0.0, 1.0), 1.0 - (-tau * 0.5).exp())
            } else {
                (95f64.powi(4) + 390f64.powi(4) * day).powf(0.25)
            };
            return b.body(t) * (V::all(1.0) - b.rho(&if airy { [0.04; 8] } else { self.tint }));
        }
        for s in suns {
            let (l, _, sun) = s.see(p, b);
            let up = n0.dot(l);
            if up < -0.12 {
                continue;
            }
            let t = if airy {
                self.dim(self.path(20.0, up), &be)
            } else if up > 0.0 {
                V::all(1.0)
            } else {
                V::default()
            };
            let mu = nn.dot(l).max(0.0) * step(-0.02, 0.02, up);
            let mut lit = sun * t * mu;
            let skyl = if airy { sun * be.0 * (0.30 * HR * step(-0.12, 0.25, up)) * V(0.9, 1.0, 1.0) } else { V::default() };
            if cl > 0.0 || (airy && !rough) {
                let side = l - n0 * up;
                let sl = side.len().max(1e-6);
                let hs = 9e3 / self.r;
                let run = |k: f64, from: f64| {
                    let q = self.turn.tr((n0 + side * (k / sl)).norm());
                    let top = self.clouds(q, foot.max(k * 0.15));
                    let need = from + k * up.max(0.02) / hs / (sl);
                    step(-0.05, 0.25, top - need) * step(0.1, 0.4, top)
                };
                let reach = (hs * sl / up.max(0.04)).min(0.03);
                let mut sh = 1.0;
                if !rough {
                    for i in 1..=4 {
                        sh *= 1.0 - 0.6 * run(reach * (i as f64 / 4.5).powi(2), cl)
                    }
                }
                lit = lit * sh.max(0.12);
                if cl > 0.10 {
                    let g = if rough { n0 } else { bump(&|m| self.clouds(m, foot), 0.0032, e.max(2.2e-4)) };
                    let k = 0.45 * up.max(0.0) + 0.55 * g.dot(l).max(0.0);
                    out += (sun * self.dim(self.path(7e3, up), &be) * (k * sh) + skyl * 0.6) * (veil * 0.92 / PI)
                }
            }
            let mut c = rho * (lit + skyl) / PI;
            if sea {
                let hv = (l - d).norm();
                let nh = n0.dot(hv).max(1e-3);
                let a2 = 0.022f64;
                let t2 = (1.0 - nh * nh) / (nh * nh);
                let dd = (-t2 / a2).exp() / (PI * a2 * nh.powi(4));
                let fr = 0.02 + 0.98 * (1.0 - hv.dot(-d).max(0.0)).powi(5);
                let nv = n0.dot(-d).max(0.04);
                c +=
                    sun * t * (dd * fr / (4.0 * nv) * step(-0.01, 0.03, up)).min(1.2) * if cl > 0.0 { (-tau).exp() } else { 1.0 };
                c += skyl * (0.06 / PI)
            }
            out += c * (1.0 - veil)
        }
        if self.towns > 0.0 && h > 0.0 && !sea {
            out += self.lamps(b, n, foot, h) * (1.0 - 0.7 * veil)
        }
        out
    }
    pub fn lamps(&self, b: &Band, n: V, foot: f64, h: f64) -> V {
        let s = self.seed + 300;
        let mut l = 0.0;
        let coast = 0.35 + 0.65 * (-h * 9.0).exp();
        let folk = step(-0.25, 0.45, fbm(n * 5.0, 4, 0.6, 0.0, s) + 0.35 * coast);
        for (i, (k, a)) in [(22.0, 1.0), (60.0, 0.55), (190.0, 0.35), (600.0, 0.22)].into_iter().enumerate() {
            let (d, d2, id) = cells(n * k, s + i as u32);
            let big = ((id >> 3 & 1023) as f64 / 1023.0).powi(3);
            let r = 0.03 + 0.20 * big;
            let grid = 1.0 + 0.9 * fbm(n * k * 14.0, 5, 0.8, foot * k * 14.0, s + 9);
            l += a * folk * (-(d / r).powi(2) * 1.2 - (d / r) * 0.8).exp() * grid.max(0.0) * clamp(1.0, 0.0, 1.0);
            let w = (foot * k * 0.8).max(0.004);
            let way = (-((d2 - d) / w).powi(2)).exp() * 0.0016 / w;
            l += a * 0.5 * folk * folk * way
        }
        b.lamp(self.towns / PI, 3300.0) * l
    }
}
