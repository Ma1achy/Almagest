impl Walker {
    pub fn mark(&self, ago: f64) -> Mark {
        let n = (ago * HZ).round() as i64;
        let s = n as f64 * DT;
        let f = self.v / self.gait(self.v).stride;
        Mark {
            tick: self.tick + n,
            phase: self.phase + f * s,
            x: self.x.x + self.yaw.cos() * self.v * s,
            y: self.y.x + self.yaw.sin() * self.v * s,
            yaw: self.yaw,
            v: self.v,
        }
    }
    pub fn enter(&mut self, m: &Mark, land: Land) {
        self.tick = m.tick;
        self.phase = m.phase;
        self.x = Num::set(m.x);
        self.y = Num::set(m.y);
        self.yaw = m.yaw;
        self.yaw0 = m.yaw;
        self.v = m.v;
        self.acc = 0.0;
        self.turn = 0.0;
        self.go = 1.0;
        self.on = true;
        self.vault = [Num::default(); 2];
        let h = self.hip;
        let k = self.gait(m.v);
        let hd = self.heading();
        let here = V(m.x, m.y, 0.0);
        let mut zs = 0.0;
        for i in 0..self.feet.len() {
            let l = &self.b.legs[i];
            let sole = l.joints[l.joints.len() - 1];
            let off = if self.b.order.is_empty() { lag(l.pair, self.pairs, l.side, &k) } else { -self.b.order[i] };
            let ph = self.beat(m.phase) + off;
            let p = ph - ph.floor();
            let home = V(l.hip.0 + 0.2 * sole.0, (l.hip.1 + sole.1) * mix(1.0, 0.58, k.run), 0.0);
            let x = if p < k.duty {
                (0.5 - p / k.duty) * k.duty * k.stride
            } else {
                (-0.5 + (p - k.duty) / (1.0 - k.duty)) * k.duty * k.stride
            };
            let q = here + hd.of(home + X * x);
            let q = V(q.0, q.1, land(q.0, q.1));
            let f = &mut self.feet[i];
            f.off = off;
            f.p = q;
            f.was = q;
            f.to = q;
            f.from = q;
            f.u = -1.0;
            f.easing = 0.0;
            f.late = 0.0;
            f.load = push((p / k.duty).min(1.0), k.run);
            f.load0 = f.load;
            f.last = ph.floor() as i64 - 1;
            zs += q.2;
        }
        self.floor = Num::set(zs / self.feet.len() as f64);
        self.z = Num::set(h * 0.98);
        if let Some(t) = &mut self.tail {
            let c = V(m.x, m.y, self.floor.x + h);
            t.lay(c + hd.of(self.b.tail_root), hd);
        }
    }
    pub fn plain(&mut self, m: &Mark, land: Land) -> Frame {
        self.enter(m, land);
        let h = self.hip;
        let k = self.gait(m.v);
        for i in 0..self.feet.len() {
            let p = frac(self.beat(m.phase) + self.feet[i].off);
            if p >= k.duty {
                let u = (p - k.duty) / (1.0 - k.duty);
                let f = &mut self.feet[i];
                let s = u.powf(0.85);
                f.p.2 += h * mix(0.085, 0.17, k.run) * 16.0 * (s * (1.0 - s)).powi(2);
                f.was = f.p;
                f.u = u;
            }
        }
        self.z.x = h * (0.98 - 0.02 * k.run);
        self.z.x0 = self.z.x;
        self.frame(m.tick as f64 * DT)
    }

}
