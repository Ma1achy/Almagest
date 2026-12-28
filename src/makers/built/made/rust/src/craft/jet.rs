impl Jet {
    pub fn new(fs: &[Fire], pa: f64, time: f64, level: f64, on: f64) -> Jet {
        let f = &fs[0];
        let n = fs.len() as f64;
        let c = fs.iter().fold(V::default(), |a, b| a + b.p) / n;
        let dir = f.dir.norm();
        let (x, y) = frame(dir);
        let at: Vec<(f64, f64)> = fs.iter().map(|q| ((q.p - c).dot(x), (q.p - c).dot(y))).collect();
        let all = at.iter().map(|q| (q.0 * q.0 + q.1 * q.1).sqrt()).fold(0.0, f64::max) + f.re;
        let fu = fuel(f.burn);
        let (t0, grit, m, hot) = match f.burn {
            Burn::Nuclear => (900.0, 0.0, 6.0, 8.3e3 / 2.0),
            _ => (
                fu.t_exit,
                fu.grit,
                if f.eps > 30.0 { 4.6 } else { 3.3 },
                8314.0 / if f.burn == Burn::Hydrogen { 13.0 } else { 23.0 },
            ),
        };
        let area = PI * f.re * f.re;
        let ve = fu.vac * 9.4;
        let rho = f.thrust / (ve * ve * area);
        let pe = rho * hot * t0;
        let g: f64 = 1.22;
        let over = pe / pa.max(1e-3);
        let mj = {
            let p0 = pe * (1.0 + 0.5 * (g - 1.0) * m * m).powf(g / (g - 1.0));
            ((((p0 / pa.max(1e-3)).powf((g - 1.0) / g) - 1.0) * 2.0 / (g - 1.0)).max(1.2)).sqrt()
        };
        let theta = clamp(nu(mj, g) - nu(m, g), -0.10, 1.35);
        let long = all * if pa > 3e3 { 34.0 * (over.max(0.4)).sqrt().min(2.2) } else { 90.0 };
        Jet {
            p: c,
            dir,
            x,
            y,
            at,
            re: f.re,
            all,
            b: f.burn,
            t0,
            rho,
            grit,
            mach: mj,
            over,
            pa,
            speed: ve,
            time,
            long,
            theta,
            film: if f.burn == Burn::Kero && level < 2005.0 { 1.0 } else { 0.0 },
            seed: 7,
            on,
        }
    }
    pub fn edge(&self, s: f64) -> f64 {
        let r = self.all;
        let big = r * clamp(0.62 * self.over.powf(0.5), 1.0, 60.0);
        let a = self.theta.tan().max(0.0);
        let open = if a > 1e-3 {
            (big - r).max(0.0) * (1.0 - (-s * a / (big - r).max(1e-6)).exp())
        } else {
            r * self.theta * (1.0 - (-s / r).exp())
        };
        r + open + s * if self.pa > 500.0 { 0.075 } else { 0.03 }
    }
    pub fn gas(&self, b: &Band, s: f64, u: f64, w: f64, foot: f64) -> Option<Gas> {
        if s < 0.0 || s > self.long {
            return None;
        }
        let rr = (u * u + w * w).sqrt();
        let env = self.edge(s);
        if rr > env * 1.35 {
            return None;
        }
        let f = s / self.long;
        let vac = self.pa < 500.0;
        let cell = 2.44 * self.re * (self.mach * self.mach - 1.0).max(0.2).sqrt() * if vac { 0.0 } else { 1.0 };
        let sc = env.max(self.re * 0.8);
        let adv = self.time * self.speed * 0.45;
        let q = v(u / sc * 1.5, w / sc * 1.5, (s - adv) / (self.all.max(self.re) * 3.6));
        let rough = fbm(q, 6, 0.62, foot / sc * 1.5, self.seed);
        let calm = step(0.0, 7.0 * self.all, s);
        let wob = rough * mix(0.03, 0.42, calm);
        let own = 1.0 - step(2.2 * self.all, 7.0 * self.all, s);
        let near = if own > 0.0 && self.at.len() > 1 {
            let rj = self.re + (env - self.all).max(-0.1 * self.re) + s * 0.06;
            let mut d = 9f64;
            for (a, c) in &self.at {
                d = d.min(((u - a).powi(2) + (w - c).powi(2)).sqrt() / rj)
            }
            d
        } else {
            9.0
        };
        let far = rr / env;
        let k = if self.at.len() > 1 {
            let mix_ = own;
            if near < 9.0 {
                near * mix_ + far * (1.0 - mix_)
            } else {
                far
            }
        } else {
            far
        };
        let x = k + wob;
        let body = 1.0 - step(if vac { 0.0 } else { mix(0.72, 0.42, calm) }, 1.16, x);
        if body <= 0.0 {
            return None;
        }
        let thin = (self.at.len() as f64 * self.re * self.re) / (env * env);
        let thin = if vac { thin } else { thin.powf(0.55) };
        let conc = self.rho
            * if vac { thin * (1.0 - far * far).max(0.0).powf(3.0) * 2.2 } else { self.over.min(4.0).max(0.6) * thin.min(1.0) };
        let air = step(4e3, 6e4, self.pa);
        let rim = step(0.45, 0.95, x) * calm;
        let mixd = clamp(rim + step(0.05, 0.35, f), 0.0, 1.0);
        let after = match self.b {
            Burn::Solid => 150.0,
            Burn::Hydrogen => 500.0,
            Burn::Methane => 650.0,
            _ => 480.0,
        } * air
            * mixd;
        let cool = mix(1.0, 0.42, step(0.38, 1.05, f + 0.22 * rough));
        let mut t = (self.t0 + after) * cool * (1.0 + 0.10 * rough * calm);
        if vac {
            t = self.t0 * thin.powf(0.22).max(0.05)
        }
        let mut dim = body * (1.0 - step(0.55, 1.0, f + 0.25 * rough));
        let mut own_l = V::default();
        if cell > 0.0 {
            let i = s / cell;
            let fade = (-i / 3.6).exp();
            let ph = i.fract();
            let disc = (-((ph - 0.93) / 0.10).powi(2)).exp() + (-((ph + 0.07) / 0.10).powi(2)).exp();
            let kk = if self.at.len() > 1 { near } else { far };
            let cone = 1.0 - step(0.10, 0.75, kk - 0.32 * (0.5 - (ph - 0.5).abs()));
            let hit = disc * cone * fade * step(0.02, 0.4, i);
            t += 900.0 * hit;
            dim *= 1.0 + 1.6 * hit;
            if self.b != Burn::Solid {
                own_l += b.lamp(1.0, 4200.0) * (hit * self.rho * 60.0)
            }
        }
        let um = b.um;
        let soot = conc
            * self.grit
            * dim
            * self.on
            * if mixd > 0.0 && self.b != Burn::Solid { 1.0 - 0.5 * step(0.55, 1.0, f) } else { 1.0 };
        let mut take;
        let mut toss = V::default();
        if self.b == Burn::Solid {
            let e = 3.0 * soot / (4.0 * 3900.0 * 1.6e-6) * 1.6;
            take = V::all(e * 0.25);
            toss = V::all(e * 0.75)
        } else {
            let fv = soot / 1800.0;
            let e = |l: f64| 4.9 * fv / (l * 1e-6);
            take = v(e(um[0]), e(um[1]), e(um[2]))
        }
        if self.film > 0.0 {
            let kk = if self.at.len() > 1 { near } else { far };
            let g = step(0.70, 0.92, kk) * (1.0 - step(1.6 * self.re, 4.5 * self.re, s + rough * 2.0 * self.re));
            t = mix(t, 1150.0, g);
            take = take * (1.0 + 2.0 * g)
        }
        // source: ESTIMATE, flame band hues
        let gasl = conc * dim * self.on;
        let hue = match self.b {
            Burn::Hydrogen | Burn::Nuclear => V(0.55, 0.50, 1.0),
            Burn::Methane => V(0.75, 0.55, 1.25),
            Burn::Kero | Burn::Alcohol => V(1.0, 0.75, 0.75),
            Burn::Storable => V(1.0, 0.72, 0.55),
            _ => V::all(0.0),
        };
        if b.kind == BandKind::Visible {
            own_l += hue
                * (gasl
                    * match self.b {
                        Burn::Hydrogen => 26.0,
                        Burn::Methane => 110.0,
                        Burn::Storable => 30.0,
                        Burn::Nuclear => 3.0,
                        _ => 60.0,
                    }
                    * (0.35 + air * mixd + 0.4 * (1.0 - calm)))
        } else if b.kind == BandKind::Thermal {
            take += V::all(gasl * 6.0)
        }
        if vac {
            toss += V::all(conc * dim * if self.b == Burn::Storable { 0.9 } else { 1.6 })
        }
        Some(Gas { take, toss, t, own: own_l })
    }
    pub fn lamps(&self, s: &mut Scene) -> f64 {
        let b = Band::new(BandKind::Visible);
        let mut all = 0.0;
        let n = 18;
        for i in 0..n {
            let (a, c) = (self.long * 0.85 * i as f64 / n as f64, self.long * 0.85 * (i + 1) as f64 / n as f64);
            let m = (a + c) * 0.5;
            let env = self.edge(m);
            let mut l = 0.0;
            let mut tau = 0.0;
            let k = 24;
            for q in 0..k {
                let u = env * 1.1 * (2.0 * (q as f64 + 0.5) / k as f64 - 1.0);
                if let Some(g) = self.gas(&b, m, u, 0.0, env) {
                    let ds = env * 2.2 / k as f64;
                    let tk = (g.take + g.toss).lum() * ds;
                    let e = (b.body(g.t) * g.take).lum() * ds + g.own.lum() * ds;
                    l += e * (-tau as f64).exp();
                    tau += tk
                }
            }
            let flow = l * PI * (PI * 2.0 * env * (c - a)) * 0.55;
            if flow > 1e-3 {
                s.lamp(self.p + self.dir * m, env * 0.8, flow, clamp(self.t0 + 300.0, 1500.0, 2600.0));
                all += flow
            }
        }
        all
    }
}
impl Far for Jet {
    fn fume(&self) -> Option<Vec<u32>> {
        Some(crate::fume::jet(self))
    }
    fn look(&self, b: &Band, suns: &[Sun], o: V, d: V, far: f64, angle: f64, rough: bool, dice: f64) -> Option<Seen> {
        let q = o - self.p;
        let (qs, ds) = (q.dot(self.dir), d.dot(self.dir));
        let (qp, dp) = (q - self.dir * qs, d - self.dir * ds);
        let r = self.edge(self.long).max(self.edge(self.long * 0.3)) * 1.36;
        let (a, bb, cc) = (dp.dot(dp), qp.dot(dp), qp.dot(qp) - r * r);
        let disc = bb * bb - a * cc;
        if disc <= 0.0 && a > 1e-12 {
            return None;
        }
        let (mut t0, mut t1) = if a > 1e-12 { ((-bb - disc.sqrt()) / a, (-bb + disc.sqrt()) / a) } else { (0.0, 1e30) };
        if ds.abs() > 1e-9 {
            let (x, y) = ((0.0 - qs) / ds, (self.long - qs) / ds);
            t0 = t0.max(x.min(y));
            t1 = t1.min(x.max(y))
        } else if qs < 0.0 || qs > self.long {
            return None;
        }
        t0 = t0.max(0.0);
        t1 = t1.min(far);
        if t1 <= t0 {
            return None;
        }
        let n0 = 48;
        let inside = |t: f64| {
            let p = q + d * t;
            let s = p.dot(self.dir);
            let rr = (p - self.dir * s).len();
            rr < self.edge(s.max(0.0)) * 1.3
        };
        let dt = (t1 - t0) / n0 as f64;
        let (mut a0, mut a1) = (None, t0);
        for i in 0..=n0 {
            let t = t0 + dt * i as f64;
            if inside(t) {
                if a0.is_none() {
                    a0 = Some((t - dt).max(t0))
                }
                a1 = (t + dt).min(t1)
            }
        }
        let t0 = a0?;
        let t1 = a1;
        let n = if rough { 10 } else { 44 };
        let h = (t1 - t0) / n as f64;
        let mut l = V::default();
        let mut tr = V::all(1.0);
        let mut near = far;
        for i in 0..n {
            let t = t0 + h * (i as f64 + dice);
            let p = q + d * t;
            let s = p.dot(self.dir);
            let Some(g) = self.gas(b, s, p.dot(self.x), p.dot(self.y), angle * t) else { continue };
            let e = g.take + g.toss;
            if e.max() <= 0.0 && g.own.max() <= 0.0 {
                continue;
            }
            if near == far {
                near = t
            }
            let mut src = b.body(g.t) * g.take + g.own;
            if g.toss.max() > 0.0 {
                for q in suns {
                    let (sd, _, sun) = q.see(o + d * t, b);
                    let c = d.dot(sd);
                    let gg = 0.55;
                    src += g.toss * sun * ((1.0 - gg * gg) / (4.0 * PI * (1.0f64 + gg * gg - 2.0 * gg * c).powf(1.5)))
                }
            }
            let k = e * h;
            let w = k.map(|x| if x > 1e-4 { (1.0 - (-x).exp()) / x } else { 1.0 });
            l += tr * src * w * h;
            tr = tr * k.map(|x| (-x).exp());
            if tr.max() < 3e-3 {
                break;
            }
        }
        if near == far {
            None
        } else {
            Some(Seen { light: l, through: tr, near })
        }
    }
    fn shade(&self, _: &Band, _: V, _: V) -> V {
        V::all(1.0)
    }
}
