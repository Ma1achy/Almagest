impl Rig {
    pub fn foot(&self, w: &Way, i: usize, t: f64, land: Land) -> Print {
        let _ = land;
        let q = self.gaits.at(w.speed(t));
        let l = &w.falls[i];
        let j = l.partition_point(|f| f.down <= t).max(1) - 1;
        let a = l[j];
        let lag = |d: f64, l: f64| if l.is_finite() { sat((t - d) / (l - d).max(1e-6)) } else { 0.5 * (1.0 - (-(t - d)).exp()) };
        if t < a.leave || j + 1 >= l.len() {
            let u = lag(a.down, a.leave);
            return Print {
                n: a.n,
                p: a.p,
                down: true,
                u,
                from: a.p,
                to: a.p,
                load: motion::walk::push(u.clamp(0.02, 0.98), q.run),
            };
        }
        let b = l[j + 1];
        let u = sat((t - a.leave) / (b.down - a.leave).max(1e-6));
        let e = ease(u);
        let lift = self.hip * mix(0.085, 0.15, q.run) * mix(1.0, 0.65, self.stout) * mix(1.0, 1.5, self.sprawl);
        let s = u.powf(0.88);
        let arch = 16.0 * (s * (1.0 - s)).powi(2);
        let p = mixv(a.p, b.p, e) + Z * (arch * lift.max(a.over));
        Print { n: a.n, p, down: false, u, from: a.p, to: b.p, load: 0.0 }
    }
    pub fn gaze(&self, t: f64) -> (f64, f64) {
        let k = (self.hip.max(0.1) / 1.0).powf(-0.3);
        (0.42 * wander(t * 0.33 * k, self.seed ^ 5), 0.10 * wander(t * 0.4 * k, self.seed ^ 6))
    }
    fn trunk(&self, w: &Way, t: f64, land: Land) -> Trunk {
        let (p, yaw) = w.place(t);
        let v = w.speed(t);
        let k = self.gaits.at(v);
        let go = smooth(0.0, 0.8 * self.gaits.all[0].v, v);
        let feet: Vec<Print> = (0..self.limbs.len()).map(|i| self.foot(w, i, t, land)).collect();
        let hd = R::euler(yaw, 0.0, 0.0);
        let sw = sway(&self.soles, &Gait { hz: k.hz.max(0.05), ..k.clone() }, &k.lag, self.hip, self.g);
        let s = sw.at(w.phase(t));
        let soft = |x: f64, m: f64| m * (x / m).tanh();
        let h = self.hip;
        let mut s = V(soft(s.0, 0.06 * h), soft(s.1, 0.10 * h), soft(s.2, 0.07 * h)) * go;
        let n = feet.len() as f64;
        let mid = feet.iter().fold(O, |a, f| a + hd.back(f.p.flat() - p)) * (1.0 / n);
        let want = self.soles.iter().fold(O, |a, s| a + s.at.flat()) * (1.0 / n);
        let idle = V(0.0, 0.035 * h * wander(t * 0.22, self.seed ^ 11), 0.0);
        s += ((mid - want).flat() * 0.8 + idle) * (1.0 - go);
        let z = |f: &Print| if f.down { f.p.2 } else { mix(f.from.2, f.to.2, ease(f.u)) };
        let m = self.rows.len();
        let mut gz = vec![0.0; m];
        let mut gr = vec![0.0; m];
        let mut gy = vec![0.0; m];
        for r in 0..m {
            let l: Vec<usize> = (0..feet.len()).filter(|&i| self.limbs[i].pair == r).collect();
            gz[r] = l.iter().map(|&i| z(&feet[i])).sum::<f64>() / l.len() as f64;
            if l.len() == 2 {
                let (a, b) = (l[0], l[1]);
                let wide = (self.soles[a].at.1 - self.soles[b].at.1).abs().max(0.05 * h);
                gr[r] = 0.55 * ((z(&feet[a]) - z(&feet[b])) / wide).atan();
                let x = |i: usize| hd.back(feet[i].p - p).0 - self.soles[i].at.0;
                gy[r] = -mix(0.10, 0.42, self.sprawl) * (0.4 + 0.6 * self.flex) * ((x(a) - x(b)) / wide.max(0.5 * h)).atan();
            }
        }
        let mz = gz.iter().sum::<f64>() / m as f64;
        let mr = self.rows.iter().sum::<f64>() / m as f64;
        let sl = if m > 1 {
            let a: f64 = self.rows.iter().zip(&gz).map(|(x, z)| (x - mr) * (z - mz)).sum();
            a / self.rows.iter().map(|x| (x - mr).powi(2)).sum::<f64>().max(1e-9)
        } else {
            let e = 0.5 * h;
            let q = p + hd.of(V(e, 0.0, 0.0));
            let r = p - hd.of(V(e, 0.0, 0.0));
            0.35 * (land(q.0, q.1) - land(r.0, r.1)) / (2.0 * e)
        };
        let zs: Vec<f64> = self
            .rows
            .iter()
            .zip(&gz)
            .map(|(x, z)| mix(mz + sl * (x - mr), *z, if m > 2 { 0.75 * self.flex } else { 0.0 }))
            .collect();
        let curl = if v > 1e-6 { w.turning(t) / v.max(0.3 * self.stroll()) } else { 0.0 };
        let lean = -(v * w.turning(t) / self.g).atan() * 0.8 * (1.0 - self.sprawl);
        Trunk {
            p: p + hd.of(V(s.0, s.1, 0.0)),
            z: s.2 - h * (0.012 + 0.03 * k.run + 0.02 * go * (1.0 - self.stout)) - self.low * (0.25 + 0.75 * go),
            yaw,
            slope: sl.atan(),
            zs,
            gr,
            gy,
            curl,
            lean,
            feet,
            go,
            mz,
            mr,
            k,
        }
    }
    pub fn pose(&self, b: &Body, w: &Way, t: f64, land: Land) -> Pose {
        if self.mode.hangs() {
            let mut p = self.walk(b, &flipped(&b.bones), w, t, &|x, y| -land(x, y));
            for f in &mut p.fr {
                *f = flip_frame(f);
            }
            for q in &mut p.soles {
                *q = flip(*q);
            }
            for f in &mut p.feet {
                f.p = flip(f.p);
                f.from = flip(f.from);
                f.to = flip(f.to);
            }
            p.com = flip(p.com);
            return p;
        }
        if self.limbs.is_empty() || self.mode.flies() {
            return crate::locomotion::pose(self, b, w, t, land);
        }
        self.walk(b, &b.bones, w, t, land)
    }
}
