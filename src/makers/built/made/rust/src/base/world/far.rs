use super::{globe::*, math::*, mats::*};
pub struct Ring {
    pub c: V,
    pub axis: V,
    pub r: f64,
    pub w: f64,
    pub wall: f64,
    pub land: Globe,
    pub hole: Option<(V, f64)>,
}
impl Ring {
    fn parts(&self, p: V) -> (V, f64, f64) {
        let q = p - self.c;
        let z = q.dot(self.axis);
        let e = q - self.axis * z;
        let l = e.len();
        (e / l, l, z)
    }
    fn meet(&self, o: V, d: V, near: f64) -> Option<(f64, u8)> {
        let q = o - self.c;
        let (dz, z) = (d.dot(self.axis), q.dot(self.axis));
        let dp = d - self.axis * dz;
        let e = q - self.axis * z;
        let (a, b) = (dp.dot(dp), e.dot(dp));
        let mut best: Option<(f64, u8)> = None;
        let mut put = |t: f64, k: u8| {
            if t > near && best.map_or(true, |x| t < x.0) {
                best = Some((t, k))
            }
        };
        let cc = (e.len() - self.r) * (e.len() + self.r);
        let h = b * b - a * cc;
        if h > 0.0 && a > 0.0 {
            let h = h.sqrt();
            let far = if b < 0.0 { (-b + h) / a } else { -cc / (b + h) };
            let nea = if b < 0.0 { cc / (-b + h) } else { (-b - h) / a };
            for (t, k) in [(far, 0u8), (nea, 2)] {
                if (z + dz * t).abs() < self.w * 0.5 {
                    put(t, k)
                }
            }
        }
        for sg in [-1.0, 1.0] {
            let zz = sg * self.w * 0.5;
            if dz.abs() > 1e-12 {
                let t = (zz - z) / dz;
                let p = e + dp * t;
                let l = p.len();
                if l < self.r && l > self.r - self.wall {
                    put(t, if z.abs() < self.w * 0.5 || sg * dz > 0.0 && z * sg < zz * sg { 1 } else { 2 })
                }
            }
        }
        best
    }
    fn landing(&self, suns: &[Sun], p: V) -> (V, V) {
        const WAYS: usize = 4000;
        let b = Band::new(BandKind::Visible);
        let look = |d: V| self.look(&b, suns, p, d.norm(), 1e30, 1e-3, false, 0.5).map_or((V::default(), V::all(1.0)), |s| (s.light, s.through));
        let (l, _, sun) = suns[0].see(p, &b);
        let mut sky = V::default();
        let up = -self.parts(p).0;
        let (a, c) = frame(up);
        for i in 0..WAYS {
            let z = ((i as f64 + 0.5) / WAYS as f64).sqrt();
            let (r, t) = ((1.0 - z * z).sqrt(), i as f64 * 2.399963);
            sky += look(a * (r * t.cos()) + c * (r * t.sin()) + up * z).0 * (PI / WAYS as f64)
        }
        (look(l).1, V(sky.0 / sun.0, sky.1 / sun.1, sky.2 / sun.2))
    }
    pub fn air(&self, p: V, d: V) -> [f64; 3] {
        {
            let (e, l, z) = self.parts(p);
            let mu = -d.dot(e);
            let h = (self.r - l).max(0.0);
            let side = (self.w * 0.5 - z.abs()) / d.dot(self.axis).abs().max(1e-6);
            if mu > 0.30 && side * mu > 45e3 {
                let up = clamp((40e3 - h) / 15e3, 0.0, 2.0);
                let oz = 15e3 * if up >= 1.0 { 1.0 - 0.5 * (2.0 - up).powi(2) } else { 0.5 * up * up };
                return [8.4e3 * (-h / 8.4e3).exp() / mu, 1.3e3 * (-h / 1.3e3).exp() / mu, oz / mu];
            }
        }
        let mut s = [0.0; 3];
        let mut t = 0.0;
        let (_, l, _) = self.parts(p);
        let mut h = self.r - l;
        let lean = (-d.dot(self.parts(p).0)).abs().max(0.045);
        for _ in 0..26 {
            let dt = (h.max(0.0) * 0.22 + 700.0) / lean;
            let q = p + d * (t + dt * 0.5);
            let (_, l, z) = self.parts(q);
            h = self.r - l;
            if h > 75e3 || z.abs() > self.w * 0.5 {
                break;
            }
            let k = Globe::dens(h.max(0.0));
            for j in 0..3 {
                s[j] += k[j] * dt
            }
            t += dt
        }
        s
    }
    fn ground(&self, b: &Band, suns: &[Sun], p: V, d: V, foot: f64, part: u8, rough: bool) -> V {
        let (e, _, z) = self.parts(p);
        let up = if part == 0 { -e } else { self.axis * -z.signum() };
        let g = &self.land;
        let n = (p - self.c) / 6.36e6;
        let f = foot.max(if rough { 2e4 } else { 0.0 }) / 6.36e6;
        let edge = self.w * 0.5 - z.abs();
        let mut rho;
        let mut nn = up;
        let mut sea = false;
        let mut h = 1.0;
        if part == 0 {
            h = g.land(n, f) + 0.25 * step(3e4, 0.0, edge);
            if h < 0.0 {
                sea = true;
                rho = b
                    .rho(&[0.03, 0.036, 0.016, 0.005, 0.001, 0.0, 0.0, 0.01])
                    .mix(b.rho(&[0.06, 0.14, 0.15, 0.06, 0.01, 0.0, 0.0, 0.01]), (h * 60.0).exp() * 0.6)
            } else {
                let wet = 0.5 * noise(n * 5.0, 5) + 0.35 * fbm(n * 20.0, 5, 0.6, f * 20.0, 6) + 0.25;
                let green = b.rho(&[0.03, 0.038, 0.066, 0.045, 0.30, 0.18, 0.08, 0.03]);
                let sand = b.rho(&[0.09, 0.17, 0.25, 0.33, 0.4, 0.45, 0.4, 0.06]);
                rho = sand.mix(green, step(-0.25, 0.25, wet)) * (1.0 + 0.4 * fbm(n * 300.0, 7, 0.65, f * 300.0, 7));
                let (a, c) = frame(up);
                let ee = f.max(1e-6) * 1.3;
                let q = g.relief(n, f);
                nn = (up - (a * (g.relief(n + a * ee, f) - q) + c * (g.relief(n + c * ee, f) - q)) * (0.0012 / ee)).norm()
            }
        } else {
            let ht = self.r - self.parts(p).1;
            let along = e.1.atan2(e.0) * self.r;
            let foot = f * 6.36e6;
            let rib = (along / 4000.0 - (along / 4000.0).round()).abs();
            let lift = ht / 2500.0;
            let seam =
                (1.0 - step(0.02, 0.05 + foot / 2500.0, (lift - lift.round()).abs())) * (1.0 - step(0.2, 1.5, foot / 2500.0));
            let ribs = (1.0 - step(0.05, 0.09 + foot / 4000.0, rib)) * (1.0 - step(0.3, 1.5, foot / 4000.0));
            rho = b.rho(&[0.10, 0.16, 0.18, 0.19, 0.22, 0.25, 0.25, 0.1])
                * (1.0 - 0.45 * seam + 0.35 * ribs)
                * (1.0 + 0.5 * fbm(v(along / 9000.0, ht / 30000.0, 1.0), 7, 0.6, foot / 9000.0, 12));
            let moss =
                step(0.05, 0.5, fbm(v(along / 5000.0, ht / 5000.0, 7.0), 6, 0.6, foot / 5000.0, 15) + 0.6 * (-ht / 6000.0).exp())
                    * (-ht / 9000.0).exp();
            rho = rho.mix(b.rho(&[0.03, 0.04, 0.06, 0.05, 0.28, 0.18, 0.08, 0.03]), moss);
            nn = (up + e.cross(self.axis) * (ribs * 0.5 * (along / 4000.0 - (along / 4000.0).round()).signum())).norm()
        }
        if b.kind == BandKind::Thermal {
            return b.body(288.0);
        }
        let cl = if part == 0 { g.clouds(n, f.max(2e-5)) * step(0.0, 2e4, edge) } else { 0.0 };
        let tau = 50.0 * (cl - 0.08).max(0.0).powf(1.5);
        let veil = tau * 0.13 / (1.0 + tau * 0.13);
        let be = g.betas(b);
        let mut out = V::default();
        for s in suns {
            let (l, _, sun) = s.see(p, b);
            let mu = up.dot(l);
            let k = if mu > 0.0 && self.meet(p + up * 3.0, l, 10.0).is_none() { 1.0 } else { 0.0 };
            let sk = sun * be.0 * (0.30 * 8.4e3 * step(-0.12, 0.25, mu)) * V(0.9, 1.0, 1.0);
            let t = if k > 0.0 { g.dim(self.air(p + up * 30.0, l), &be) } else { V::default() };
            let lit = sun * t * (k * nn.dot(l).max(0.0));
            let mut c = rho * (lit * (1.0 - 0.7 * veil) + sk) / PI;
            if sea {
                let hv = (l - d).norm();
                let nh = up.dot(hv).max(1e-3);
                let a2 = 0.022f64;
                let t2 = (1.0 - nh * nh) / (nh * nh);
                let fr = 0.02 + 0.98 * (1.0 - hv.dot(-d).max(0.0)).powi(5);
                c += sun * t * (k * ((-t2 / a2).exp() / (PI * a2 * nh.powi(4)) * fr / (4.0 * up.dot(-d).max(0.04))).min(60.0));
                c += sk * (0.3 / PI)
            }
            let cloud = (sun * t * (k * (0.35 * mu.max(0.0) + 0.3 * mu.max(0.0).sqrt())) + sk * 0.8) * (0.92 / PI);
            out += c * (1.0 - veil) + cloud * veil
        }
        if g.towns > 0.0 && part == 0 && h > 0.0 && !sea {
            out += g.lamps(b, n, f, h) * (1.0 - 0.7 * veil)
        }
        out
    }
}
impl Far for Ring {
    fn ring(&self, suns: &[Sun]) -> Option<Vec<f64>> {
        let (h, r) = self.hole.unwrap_or((self.c, 0.0));
        let floor = self.hole.map_or(self.c + frame(self.axis).0 * self.r, |x| x.0);
        let g = &self.land;
        let (through, sky) = self.landing(suns, floor - self.parts(floor).0 * 2.0);
        Some(vec![
            self.c.0, self.c.1, self.c.2, self.axis.0, self.axis.1, self.axis.2, self.r, self.w, self.wall, h.0, h.1, h.2, r,
            g.seed as f64, g.air, g.cloud, g.sea, g.towns, through.0, through.1, through.2, sky.0, sky.1, sky.2,
        ])
    }
    fn look(&self, b: &Band, suns: &[Sun], o: V, d: V, far: f64, angle: f64, rough: bool, dice: f64) -> Option<Seen> {
        let (_, l, z) = self.parts(o);
        let inside = l > self.r - self.wall && l < self.r && z.abs() < self.w * 0.5;
        let near = if let Some((c, r)) = self.hole {
            if inside {
                ball(o, d, c, r).map_or(0.0, |x| x.1.max(0.0))
            } else {
                0.0
            }
        } else {
            0.0
        };
        let m = self.meet(o, d, near.max(1.0));
        let end = m.map_or(4.0 * self.r, |x| x.0).min(far);
        let be = self.land.betas(b);
        let mut light = V::default();
        let mut cum = [0.0; 3];
        if b.kind != BandKind::Thermal {
            let mut segs: Vec<(f64, f64)> = vec![];
            let slant = |up: f64| (80e3 / up.abs().max(0.02)).min(1.6e6);
            if inside {
                segs.push((0.0, end.min(slant(d.dot(-self.parts(o).0)))))
            }
            if let Some((t, 0 | 1)) = m {
                if t <= far {
                    let up = d.dot(self.parts(o + d * t).0);
                    let a = (t - slant(up)).max(segs.first().map_or(0.0, |s| s.1));
                    if a < t {
                        segs.push((a, t))
                    }
                }
            }
            for (si, (a, e)) in segs.into_iter().enumerate() {
                let n = if rough { 5 } else { 16 };
                let mut last = a;
                for i in 0..n {
                    let x = (i + 1) as f64 / n as f64;
                    let t = if si == 0 && inside { a + (e - a) * x.powf(2.2) } else { a + (e - a) * (1.0 - (1.0 - x).powf(1.6)) };
                    let dt = t - last;
                    let q = o + d * (last + dt * (0.5 + 0.8 * (dice - 0.5)));
                    last = t;
                    let (_, l, z) = self.parts(q);
                    let h = self.r - l;
                    if h < 0.0 || z.abs() > self.w * 0.5 {
                        continue;
                    }
                    let k = Globe::dens(h);
                    let half = [cum[0] + k[0] * dt * 0.5, cum[1] + k[1] * dt * 0.5, cum[2] + k[2] * dt * 0.5];
                    for j in 0..3 {
                        cum[j] += k[j] * dt
                    }
                    for s in suns {
                        let (sd, _, sun) = s.see(q, b);
                        let c = d.dot(sd);
                        let pr = phase_cs(c, 0.0);
                        let pm = phase_hg(c, 0.76);
                        let lit = self.meet(q, sd, 1.0).is_none();
                        if lit {
                            let sp = self.air(q, sd);
                            let tr = self.land.dim([half[0] + sp[0], half[1] + sp[1], half[2] + sp[2]], &be);
                            light += sun * tr * (be.0 * (k[0] * (pr + 0.022)) + be.1 * (k[1] * pm)) * dt
                        } else {
                            light += sun * self.land.dim(half, &be) * be.0 * (k[0] * 0.010 * dt)
                        }
                    }
                }
            }
        }
        let through = self.land.dim(cum, &be);
        if let Some((t, k)) = m {
            if t <= far {
                let p = o + d * t;
                if k == 2 {
                    let mut c = V::default();
                    if b.kind == BandKind::Thermal {
                        return Some(Seen { light: b.body(255.0), through: V::default(), near: t });
                    }
                    for s in suns {
                        let (l, _, sun) = s.see(p, b);
                        let (e, _, z) = self.parts(p);
                        let up = if z.abs() > self.w * 0.4999 { self.axis * z.signum() } else { e };
                        let al = e.1.atan2(e.0) * self.r;
                        let foot = angle * t;
                        let pl = 1.0 + 0.4 * fbm(v(al / 9e4, z / 9e4, 0.0), 7, 0.7, foot / 9e4, 33);
                        let rib = 1.0 - 0.4 * (1.0 - step(0.0, 0.04 + foot / 3e4, (al / 3e4 - (al / 3e4).round()).abs()));
                        c += b.rho(&[0.05, 0.08, 0.09, 0.1, 0.12, 0.2, 0.2, 0.08]) * sun * (up.dot(l).max(0.0) * pl * rib / PI)
                    }
                    return Some(Seen { light: c, through: V::default(), near: t });
                }
                let mu = d.dot(self.parts(p).0).abs().max(0.03);
                light += through * self.ground(b, suns, p, d, angle * t / mu.sqrt(), k, rough);
                return Some(Seen { light, through: V::default(), near: 0.0 });
            }
        }
        if cum[0] == 0.0 {
            None
        } else {
            Some(Seen { light, through, near: 0.0 })
        }
    }
    fn shade(&self, b: &Band, p: V, d: V) -> V {
        let (e, l, z) = self.parts(p);
        let inside = l > self.r - self.wall && l < self.r + 200.0 && z.abs() < self.w * 0.5;
        if inside && d.dot(e) > 0.02 {
            return V::default();
        }
        if self.meet(p - e * 5.0, d, 50.0).is_some() {
            return V::default();
        }
        if inside && b.kind != BandKind::Thermal {
            self.land.dim(self.air(p, d), &self.land.betas(b))
        } else {
            V::all(1.0)
        }
    }
}
pub struct Orbit {
    pub axis: V,
    pub r: f64,
    pub wide: f64,
    pub fill: f64,
    pub long: f64,
    pub phase: f64,
}
pub struct Swarm {
    pub star: V,
    pub all: Vec<Orbit>,
    pub hole: f64,
    pub temp: f64,
    pub eye: V,
    pub sky: Vec<Vec<u32>>,
}
const NF: usize = 80;
impl Swarm {
    fn window(d: V) -> usize {
        let (a, b, c) = (d.0.abs(), d.1.abs(), d.2.abs());
        let (f, u, w, m) = if a >= b && a >= c {
            ((d.0 < 0.0) as usize, d.1, d.2, a)
        } else if b >= c {
            (2 + (d.1 < 0.0) as usize, d.0, d.2, b)
        } else {
            (4 + (d.2 < 0.0) as usize, d.0, d.1, c)
        };
        let q = |x: f64| (((x / m) * 0.5 + 0.5) * NF as f64).clamp(0.0, NF as f64 - 1.0) as usize;
        (f * NF + q(u)) * NF + q(w)
    }
    pub fn new(star: V, all: Vec<Orbit>, hole: f64, temp: f64, eye: V) -> Swarm {
        let mut sky = vec![vec![]; 6 * NF * NF];
        for (i, o) in all.iter().enumerate() {
            let (x, y) = frame(o.axis);
            let mut a = 0.0;
            while a < TAU {
                let p = star + (x * a.cos() + y * a.sin()) * o.r - eye;
                let l = p.len();
                if l > hole * 0.9 {
                    let d = p / l;
                    let (e, f) = frame(d);
                    let r = 0.6 * 2.0 / NF as f64;
                    for k in 0..9 {
                        let c = d + e * (r * ((k % 3) as f64 - 1.0)) + f * (r * ((k / 3) as f64 - 1.0));
                        let s: &mut Vec<u32> = &mut sky[Self::window(c)];
                        if s.last() != Some(&(i as u32)) {
                            s.push(i as u32)
                        }
                    }
                }
                a += (0.6 / NF as f64 * l / o.r).min(0.02)
            }
        }
        Swarm { star, all, hole, temp, eye, sky }
    }
}
impl Far for Swarm {
    fn look(&self, b: &Band, suns: &[Sun], o: V, d: V, far: f64, angle: f64, rough: bool, _dice: f64) -> Option<Seen> {
        if rough {
            return None;
        }
        let mut hits: Vec<(f64, V, f64)> = vec![];
        let q0 = o - self.star;
        let near_eye = (o - self.eye).len() < self.hole * 0.01;
        let some = if near_eye { &self.sky[Swarm::window(d)][..] } else { &[] };
        let every = if near_eye { 0..0 } else { 0..self.all.len() };
        for r in some.iter().map(|&i| &self.all[i as usize]).chain(every.map(|i| &self.all[i])) {
            let (z0, dz) = (q0.dot(r.axis), d.dot(r.axis));
            let e = q0 - r.axis * z0;
            let dp = d - r.axis * dz;
            let (a, bb) = (dp.dot(dp), e.dot(dp));
            let c = (e.len() - r.r) * (e.len() + r.r);
            let h = bb * bb - a * c;
            if h <= 0.0 || a < 1e-14 {
                continue;
            }
            let h = h.sqrt();
            for t in [(-bb - h) / a, (-bb + h) / a] {
                if t < self.hole || t > far {
                    continue;
                }
                let foot = angle * t * 0.75;
                let z = (z0 + dz * t).abs();
                let half = r.wide * 0.5;
                let p = q0 + d * t;
                let mu = d.dot(p.norm()).abs().max(1e-3);
                let fz = (foot * (1.0 - dz * dz).max(1e-6).sqrt()).max(1.0);
                let cov = if fz > half * 0.5 {
                    let s2 = 2.0 * fz * fz;
                    2.0 * half / (fz * TAU.sqrt()) * (-z * z / s2).exp()
                } else {
                    1.0 - step(half - fz, half + fz, z)
                };
                if cov < 1e-4 {
                    continue;
                }
                let (x, y) = frame(r.axis);
                let ang = p.dot(y).atan2(p.dot(x));
                let u = ang * r.r / r.long + r.phase;
                let k = foot / mu / r.long;
                let gap = {
                    let s = (u - u.round()).abs();
                    mix(1.0 - step(r.fill * 0.5 - 0.02 - k, r.fill * 0.5 + 0.02 + k, s), r.fill, step(0.25, 0.8, k))
                };
                let id = unit(hash2(u.round() as i64 as u64, (r.r * 1e-3) as u64));
                let cov = (cov * gap).min(1.0);
                if cov < 1e-4 {
                    continue;
                }
                let n = -p.norm();
                let front = d.dot(n) < 0.0;
                let mut l = V::default();
                if b.kind == BandKind::Thermal {
                    l = b.body(self.temp * (1.0 + 0.02 * (id - 0.5))) * 0.92
                } else if front {
                    for s in suns {
                        let (sd, _, sun) = s.see(o + d * t, b);
                        let tilt = v(
                            unit(hash2(id.to_bits(), 1)) - 0.5,
                            unit(hash2(id.to_bits(), 2)) - 0.5,
                            unit(hash2(id.to_bits(), 3)) - 0.5,
                        ) * 0.10;
                        let nn = (n + tilt).norm();
                        let hv = (sd - d).norm();
                        let nh = nn.dot(hv).max(0.0);
                        let a2 = 0.0016 + 0.02 * step(0.2, 0.8, k);
                        let t2 = (1.0 - nh * nh) / (nh * nh).max(1e-6);
                        let gl = (-t2 / a2).exp() / (PI * a2) * 0.05 / (4.0 * mu);
                        l += sun * (b.rho(&[0.05, 0.05, 0.045, 0.045, 0.06, 0.2, 0.3, 0.1]) * (1.0 / PI) + V::all(gl))
                    }
                }
                hits.push((t, l, cov))
            }
        }
        if hits.is_empty() {
            return None;
        }
        hits.sort_by(|a, b| a.0.total_cmp(&b.0));
        let mut light = V::default();
        let mut th = 1.0;
        let near = hits[0].0;
        for (_, l, c) in hits {
            light += l * (c * th);
            th *= 1.0 - c
        }
        Some(Seen { light, through: V::all(th), near })
    }
    fn shade(&self, _b: &Band, _p: V, _d: V) -> V {
        V::all(1.0)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    use crate::band::{Band, BandKind};

    #[test]
    fn the_ground_of_the_ring_has_six_tenths_of_the_sun_and_nine_klx_of_sky() {
        let set = crate::door::grow("base ring sunaz=160 sunup=14 eh=5 cloud=0.2").ok().expect("the line is known");
        let crate::door::Set::Base(s, _) = set else { panic!("the ring is a base scene") };
        let (b, p) = (Band::new(BandKind::Visible), v(0.0, 0.0, 2.0));
        let look = |d: V| s.far[0].look(&b, &s.suns, p, d.norm(), 1e30, 1e-3, false, 0.5).expect("the ring is seen every way");
        let (l, _, sun) = s.suns[0].see(p, &b);
        assert!((sun.lum() * l.2 - 32.18).abs() < 0.05);
        assert!((look(l).through.lum() - 0.598).abs() < 0.01);
        let n = 4000;
        let sky: f64 = (0..n)
            .map(|i| {
                let z = ((i as f64 + 0.5) / n as f64).sqrt();
                let (r, a) = ((1.0 - z * z).sqrt(), i as f64 * 2.399963);
                look(v(r * a.cos(), r * a.sin(), z)).light.lum() * PI / n as f64
            })
            .sum();
        assert!((sky - 9.02).abs() < 0.1, "{sky}")
    }
}
