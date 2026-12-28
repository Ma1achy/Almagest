impl Walker {
    pub fn gait(&self, v: f64) -> Gait {
        let mut k = gait(v, self.hip, self.g, self.b.gallops);
        if self.pairs > 2 {
            let gap = 2.0 * self.b.half / (self.pairs - 1) as f64;
            let most = 1.15 * gap / k.duty * (1.0 + 0.8 * k.run);
            k.stride = k.stride.min(most);
        }
        let c = 2.0 * self.span / (k.duty * k.stride);
        if c < 1.0 {
            k.duty *= c.powf(k.run);
            k.stride *= c.powf(1.0 - k.run);
        }
        k
    }
    fn beat(&self, phase: f64) -> f64 {
        phase + 0.045 * wander(phase * 0.45, self.seed ^ 77)
    }

    pub fn clocks(&self) -> Vec<f64> {
        self.feet.iter().map(|q| frac(self.beat(self.phase) + q.off)).collect()
    }
    pub fn height(&self) -> f64 {
        self.z.x + 0.5 * (self.vault[0].x + self.vault[1].x)
    }
    pub fn time(&self) -> f64 {
        self.tick as f64 * DT
    }
    fn heading(&self) -> R {
        R::euler(self.yaw, 0.0, 0.0)
    }
    fn trunk(&self, x: V, yaw: f64, s: Option<f64>) -> (V, R) {
        let q = |n: &Num| s.map_or(n.x, |s| n.at(s));
        let h = R::euler(yaw, 0.0, 0.0);
        (
            x + h.of(V(q(&self.surge), q(&self.sway), 0.0))
                + Z * (q(&self.floor) + q(&self.z) + 0.5 * (q(&self.vault[0]) + q(&self.vault[1]))),
            h.then(R::euler(
                0.0,
                q(&self.pitch)
                    + q(&self.slope)
                    + (q(&self.vault[1]) - q(&self.vault[0])) / (2.0 * self.b.half.max(0.2 * self.hip)),
                q(&self.roll) + q(&self.side),
            )),
        )
    }
    fn neck_line(&self, bend: f64, turn: f64) -> Vec<V> {
        let mut p = vec![O];
        for (l, s) in self.b.neck.iter().zip(&self.neck_share) {
            let q = p[p.len() - 1];
            let s = if bend < -0.6 { mix(*s, 0.92, smooth(0.6, 1.6, -bend)) } else { *s };
            let a = R::euler(turn * s, 0.0, 0.0).then(R::about(Y, -bend * s));
            p.push(q + a.of(*l));
        }
        p
    }
    fn hip_at(&self, i: usize, c: V, a: R, arch: f64, bend: f64, foot: V) -> (V, R) {
        let l = &self.b.legs[i];
        let s = (l.hip.0 / self.b.half.max(1e-6)).clamp(-1.3, 1.3);
        let (p, r) = girdle(c, a, arch, bend, self.b.half, s);
        let h0 = p + r.of(V(0.0, l.hip.1, l.hip.2));
        let ahead = r.back(foot - h0).0 - l.joints[l.joints.len() - 1].0;
        (h0 + r.0 * (self.b.slide * ahead.clamp(-0.8 * self.hip, 0.8 * self.hip)), r)
    }
}
