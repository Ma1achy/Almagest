impl Rig {
    pub fn stroll(&self) -> f64 {
        if self.limbs.is_empty() || self.mode.flies() {
            return self.mode.speed();
        }
        (mix(0.20, 0.09, self.stout) * mix(1.0, 0.6, self.sprawl) * self.g * self.hip).sqrt()
    }
    pub fn way(&self, acts: Vec<Act>, x: f64, y: f64, seconds: f64, land: Land) -> Way {
        let under = |x: f64, y: f64| -land(x, y);
        let land: Land = if self.mode.hangs() { &under } else { land };
        let mut w =
            Way::new(acts, V(x, y, 0.0), self.gaits.clone(), seconds, self.soles.iter().map(|s| s.at.len()).fold(0.0, f64::max));
        if self.limbs.is_empty() || self.mode.flies() {
            return w;
        }
        let (a, b) = (w.phase(-3.0).floor() as i64 - 3, w.phase(seconds + 5.0).ceil() as i64 + 3);
        w.falls = (0..self.limbs.len())
            .map(|i| {
                let mut l: Vec<Fall> = (a..=b)
                    .map(|k| {
                        let q = self.print(&w, i, k, land);
                        Fall { n: k, p: q.0, down: q.1, leave: q.2, over: 0.0 }
                    })
                    .filter(|f| f.down.is_finite())
                    .collect();
                if l.first().is_none_or(|f| f.down > 0.0) && w.rows[0][3] < 1e-9 {
                    let r0 = w.rows[0][2];
                    let g = self.gaits.at(0.0);
                    let n = (r0 - g.lag[i]).floor() as i64;
                    let (p, a) = w.place(0.0);
                    let q = p + R::euler(a, 0.0, 0.0).of(self.soles[i].at);
                    let leave = w.when(n as f64 + g.lag[i] + g.duty).or(w.when(r0 + 1e-6)).unwrap_or(f64::INFINITY);
                    l.retain(|f| f.n > n);
                    l.insert(0, Fall { n, p: V(q.0, q.1, land(q.0, q.1)), down: -1e9, leave, over: 0.0 });
                }
                let lift = 0.35 * 0.1 * self.hip;
                for j in 0..l.len().saturating_sub(1) {
                    let (p, q) = (l[j].p, l[j + 1].p);
                    for n in 1..10 {
                        let s = n as f64 / 10.0;
                        let x = mixv(p, q, ease(s));
                        let arch = 16.0 * (s * (1.0 - s)).powi(2);
                        l[j].over = l[j].over.max((land(x.0, x.1) + lift * arch - x.2) / arch.max(0.2));
                    }
                }
                l
            })
            .collect();
        w
    }
    fn print(&self, w: &Way, i: usize, k: i64, land: Land) -> (V, f64, f64, f64) {
        let t0 = w.when(k as f64);
        let gone = w.rows.len() as f64 / HZ - 2.0;
        let v0 = w.speed(t0.unwrap_or(gone));
        let q = self.gaits.at(v0);
        let l = q.lag[i];
        let t = w.when(k as f64 + l);
        let leave = w.when(k as f64 + l + q.duty).unwrap_or(f64::INFINITY);
        let swing = 1.15 * (1.0 - q.duty) / q.hz;
        let before = {
            let q = {
                let t0 = w.when(k as f64 - 1.0);
                self.gaits.at(w.speed(t0.unwrap_or(gone)))
            };
            w.when(k as f64 - 1.0 + q.lag[i] + q.duty)
        };
        let down = match (t, before) {
            (Some(a), Some(b)) => a.min(b + swing.max(0.12)),
            (None, Some(b)) => b + swing.max(0.12),
            (Some(a), None) => a,
            _ => f64::INFINITY,
        };
        if !down.is_finite() {
            return (O, down, leave, q.duty);
        }
        let half = 0.5 * q.duty / q.hz;
        let mid = w.when(k as f64 + l + 0.5 * q.duty).unwrap_or(down + half).min(down + half);
        let (p, a) = w.place(mid);
        let s = &self.soles[i];
        let h = R::euler(a, 0.0, 0.0);
        let c = |j: u64| chance(self.seed ^ hash(i as u64, 91), hash(k as u64, j)) - 0.5;
        let base = p + h.of(V(s.at.0 + 0.035 * self.hip * c(1), s.at.1 + 0.03 * self.hip * c(2), 0.0));
        let e = 0.5 * s.long;
        let mut best = (f64::MAX, base);
        for n in 0..9 {
            let (dx, dy) = ((n % 3) as f64 - 1.0, (n / 3) as f64 - 1.0);
            let q = base + h.of(V(dx * 0.10 * self.hip, dy * 0.06 * self.hip, 0.0));
            let z = land(q.0, q.1);
            let tilt = (land(q.0 + e, q.1) - z).abs()
                + (land(q.0 - e, q.1) - z).abs()
                + (land(q.0, q.1 + e) - z).abs()
                + (land(q.0, q.1 - e) - z).abs();
            let c = tilt + 0.06 * self.hip * (dx.abs() + dy.abs());
            if c < best.0 {
                best = (c, q);
            }
        }
        let q = best.1;
        (V(q.0, q.1, land(q.0, q.1)), down, leave, q_d(&self.gaits, v0))
    }
}
