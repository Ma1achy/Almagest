impl Giant {
    fn ring(&self, k: f64, foot: f64) -> f64 {
        if !(1.24..2.27).contains(&k) {
            return 0.0;
        }
        let n = |f: f64, o: u32| fbm(v(k * f, 0.3, 0.7), o, 0.62, foot * f, self.seed + 9);
        let base = if k < 1.53 {
            0.10 + 0.10 * step(1.24, 1.53, k)
        } else if k < 1.95 {
            1.5 + 1.1 * n(9.0, 4)
        } else if k < 2.03 {
            0.07 + 0.05 * n(40.0, 3)
        } else {
            0.62 + 0.10 * n(20.0, 3)
        };
        let gap = 1.0 - step(0.0012, 0.0030, 0.0030 + foot - (k - 2.214).abs()).min(1.0) * 0.96;
        let edge = step(1.24, 1.26, k) * (1.0 - step(2.262, 2.270, k));
        (base * (0.8 * n(70.0, 5) + 0.7 * n(260.0, 5)).exp()).max(0.02) * gap * edge
    }
    fn light_of(&self, b: &Band, suns: &[Sun], p: V, d: V, foot: f64) -> V {
        let n = (p - self.c).norm();
        let lat = n.dot(self.axis).asin();
        let (a, e) = frame(self.axis);
        let lon = n.dot(e).atan2(n.dot(a));
        let jet = 0.25 * (lat * 9.0).sin();
        let q = v((lon + jet).cos() * lat.cos(), (lon + jet).sin() * lat.cos(), lat.sin());
        let curl = fbm(v(q.0 * 5.0, q.1 * 5.0, q.2 * 26.0), 6, 0.6, foot * 26.0, self.seed);
        let y = lat + 0.018 * curl;
        let t = 0.5
            + 0.5
                * (0.6 * (y * 21.0).sin()
                    + 0.5 * noise(v(y * 11.0, 0.4, 0.1), self.seed + 2)
                    + 0.35 * (y * 47.0).sin()
                    + 0.35 * curl);
        let pale = b.rho(&[0.20, 0.40, 0.55, 0.64, 0.55, 0.15, 0.10, 0.02]);
        let tan = b.rho(&[0.12, 0.25, 0.40, 0.54, 0.48, 0.12, 0.08, 0.02]);
        let rho = pale.mix(tan, clamp(t, 0.0, 1.0));
        let mut l = V::default();
        for s in suns.iter().take(1) {
            let (sd, _, e) = s.see(p, b);
            let mu = n.dot(sd);
            if mu <= -0.02 {
                continue;
            }
            let v0 = n.dot(-d).max(0.03);
            let sh = self.shade(b, p + n * (self.r * 1e-4), sd);
            l += e * sh * rho * (mu.max(0.0).powf(0.95) * v0.powf(0.12) / PI * 1.05)
        }
        if b.kind == BandKind::Thermal {
            l = b.body(95.0 + 4.0 * (t - 0.5))
        }
        l
    }
}
impl Far for Giant {
    fn look(&self, b: &Band, suns: &[Sun], o: V, d: V, far: f64, angle: f64, rough: bool, _dice: f64) -> Option<Seen> {
        let hit = ball(o, d, self.c, self.r).map(|h| h.0).filter(|t| *t > 0.0 && *t < far);
        let q = o - self.c;
        let dz = d.dot(self.axis);
        let t = -q.dot(self.axis) / dz;
        let mut ring = None;
        if t > 0.0 && t < far {
            let p = q + d * t;
            let k = p.len() / self.r;
            let foot = t * angle / self.r / dz.abs().max(0.02);
            let tau = self.ring(k, foot);
            if tau > 0.0 {
                let mu = dz.abs().max(0.02);
                let a = 1.0 - (-tau / mu).exp();
                let mut l = V::default();
                for s in suns.iter().take(1) {
                    let (sd, _, e) = s.see(o + d * t, b);
                    let mu0 = sd.dot(self.axis);
                    let same = mu0 * (-dz) > 0.0;
                    let w = b.rho(&[0.22, 0.38, 0.52, 0.62, 0.62, 0.35, 0.2, 0.02]);
                    let m0 = mu0.abs().max(0.02);
                    let one = if same {
                        m0 / (m0 + mu) * (1.0 - (-tau * (1.0 / m0 + 1.0 / mu)).exp())
                    } else {
                        let x = if (m0 - mu).abs() < 1e-3 { m0 + 1e-3 } else { m0 };
                        x / (x - mu) * ((-tau / x).exp() - (-tau / mu).exp())
                    };
                    let c = sd.dot(d);
                    let ph = 0.35 + 0.65 * (0.5 - 0.5 * c).powi(3) + 0.9 * (0.5 + 0.5 * c).powi(14);
                    let sh = if ball(o + d * t, sd, self.c, self.r).map_or(false, |h| h.1 > 0.0) { 0.0 } else { 1.0 };
                    l += e * w * (one * ph / PI * 1.3 * sh);
                    let day = clamp(0.5 + 0.5 * (p.norm()).dot(sd), 0.0, 1.0);
                    l += e * w * (0.010 * day * a)
                }
                if b.kind == BandKind::Thermal {
                    l = b.body(85.0) * a
                }
                ring = Some((t, l, 1.0 - a))
            }
        }
        let ball_l = hit.map(|t| (t, self.light_of(b, suns, o + d * t, d, if rough { 0.05 } else { t * angle / self.r })));
        match (ball_l, ring) {
            (None, None) => None,
            (Some((t, l)), None) => Some(Seen { light: l, through: V::default(), near: t }),
            (None, Some((t, l, a))) => Some(Seen { light: l, through: V::all(a), near: t }),
            (Some((t, l)), Some((u, m, a))) => {
                if u < t {
                    Some(Seen { light: m + l * a, through: V::default(), near: u })
                } else {
                    Some(Seen { light: l, through: V::default(), near: t })
                }
            }
        }
    }
    fn shade(&self, _b: &Band, p: V, d: V) -> V {
        let q = p - self.c;
        if ball(p, d, self.c, self.r * 0.9995).map_or(false, |h| h.0 > 0.0) {
            return V::default();
        }
        let dz = d.dot(self.axis);
        let t = -q.dot(self.axis) / dz;
        if t > 0.0 {
            let k = (q + d * t).len() / self.r;
            return V::all((-self.ring(k, 0.002) / dz.abs().max(0.02)).exp());
        }
        V::all(1.0)
    }
}
