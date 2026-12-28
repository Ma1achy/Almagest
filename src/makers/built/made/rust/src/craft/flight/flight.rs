impl Design {
    pub fn ride(&self, tip: f64, a: f64, b: f64, keep: bool) -> (Vec<Go>, f64, f64, f64) {
        let w = &self.world;
        let dt = 0.25;
        let moved = self.moved;
        let hold = |i: usize| {
            let s = &self.stages[i];
            s.prop
                + if s.side > 0 {
                    moved
                } else if i > 0 && self.stages[i - 1].side > 0 {
                    -moved
                } else {
                    0.0
                }
        };
        let force = |i: usize| {
            self.stages[i].thrust
                + if self.stages[i].side > 0 { self.stages[i].thrust * self.share / (1.0 - self.share) } else { 0.0 }
        };
        let (mut h, mut x, mut vr, mut vt) = (0.0f64, 0.0f64, 0.0f64, w.turn);
        let mut m = self.gross;
        let mut i = 0;
        let mut left = hold(0) - self.stages[0].keep;
        let mut t = 0.0;
        let mut log = vec![];
        let area = PI * self.stages[0].r * self.stages[0].r;
        let mut free: Option<f64> = None;
        let goal = w.round();
        loop {
            let s = &self.stages[i];
            let sth = force(i);
            let p = w.press(h);
            let isp0 = sth / 1.0;
            let vac = {
                let f = &s.fuel;
                if i == 0 && w.p > 2e3 {
                    f.vac / (f.vac - (f.vac - f.sea) * (w.p / 1.013e5).min(1.4))
                } else {
                    1.0
                }
            };
            let mdot = sth * vac / (s.fuel.vac * tech(self.level).isp * G0);
            let _ = isp0;
            let mut push = sth * vac - if i == 0 { (vac - 1.0) * sth * p / w.p.max(1.0) } else { 0.0 };
            if left <= 0.0 {
                push = 0.0
            }
            let (rx, ry) = (vt - w.turn, vr);
            let vv = (rx * rx + ry * ry).sqrt();
            let q = 0.5 * w.dens(h) * vv * vv;
            if push > m * w.g * 4.0 {
                push = m * w.g * 4.0
            }
            let nose = if vv < 60.0 {
                (1.0, 0.0)
            } else if q > 1500.0 || h < 5.0 * w.h && w.air > 0.0 {
                let (c, s) = (cos(tip), sin(tip));
                let u = ((ry * c - rx.max(0.0) * s) / vv, (rx.max(0.0) * c + ry * s) / vv);
                if vv < 160.0 {
                    u
                } else {
                    (ry / vv, rx / vv)
                }
            } else {
                let t0 = *free.get_or_insert(t);
                let k = a - b * (t - t0);
                let l = (1.0 + k * k).sqrt();
                (k / l, 1.0 / l)
            };
            let drag = q * area * 0.32;
            let r = w.r + h;
            let g = w.mu() / (r * r);
            let ar = push / m * nose.0 - drag / m * ry / vv.max(1.0) - g + vt * vt / r;
            let at = push / m * nose.1 - drag / m * rx / vv.max(1.0) - vr * vt / r;
            if h <= 0.0 && ar < 0.0 && t < 5.0 {
                left -= mdot * dt;
                m -= mdot * dt;
                t += dt;
                continue;
            }
            vr += ar * dt;
            vt += at * dt;
            h += vr * dt;
            x += vt * dt * w.r / r;
            t += dt;
            let used = push / (sth * vac).max(1.0) * mdot * dt;
            if left > 0.0 {
                left -= used;
                m -= used
            }
            if keep {
                log.push(Go { t, h, x, v: vv, nose: (nose.0).atan2(nose.1), m, stage: i, q, push })
            }
            if left <= 0.0 {
                if i + 1 < self.stages.len() {
                    m -= self.stages[i].dry + self.stages[i].keep;
                    i += 1;
                    left = hold(i)
                } else {
                    return (log, h, vr, vt - goal);
                }
            }
            if vt >= goal && h > 0.5 * w.low() {
                let ve = self.stages[i].fuel.vac * tech(self.level).isp * G0;
                let mut dv = ve * ln(m / (m - left));
                let mut mm = m - left - self.stages[i].dry;
                for s in &self.stages[i + 1..] {
                    let s: &Stage = s;
                    let m1 = mm;
                    dv += s.fuel.vac * tech(self.level).isp * G0 * ln(m1 / (m1 - s.prop));
                    mm -= s.prop + s.dry
                }
                return (log, h, vr, dv);
            }
            if h < -100.0 || t > 4000.0 {
                return (log, h, vr, -9e3);
            }
        }
    }
    pub fn fly(&self) -> (Vec<Go>, f64) {
        if self.stages.is_empty() {
            return (vec![], 0.0);
        }
        let goal = self.world.low();
        let mut best = (f64::MIN, 0.0, 0.0, 0.0);
        let score = |tip: f64, a: f64, b: f64| {
            let (_, h, vr, dv) = self.ride(tip, a, b, false);
            let miss = ((goal - h).max(0.0) * 2.0 * self.world.g).sqrt() * if h < goal { 1.0 } else { 0.0 };
            dv - vr.abs() * 1.2 - miss - (h - goal).max(0.0) * 0.0012
        };
        for i in 0..7 {
            for k in 0..7 {
                for l in 0..6 {
                    let (tip, a, b) = (0.01 + 0.025 * i as f64, 0.05 + 0.2 * k as f64, 0.0005 + 0.0011 * l as f64);
                    let s = score(tip, a, b);
                    if s > best.0 {
                        best = (s, tip, a, b)
                    }
                }
            }
        }
        let mut st = (0.012, 0.1, 0.0006);
        for _ in 0..34 {
            let mut moved = false;
            for (x, y, z) in [
                (1., 0., 0.),
                (-1., 0., 0.),
                (0., 1., 0.),
                (0., -1., 0.),
                (0., 0., 1.),
                (0., 0., -1.),
                (0., 1., 1.),
                (0., -1., -1.),
            ] {
                let (a, b, c) = (best.1 + x * st.0, best.2 + y * st.1, best.3 + z * st.2);
                let s = score(a, b, c);
                if s > best.0 {
                    best = (s, a, b, c);
                    moved = true
                }
            }
            if !moved {
                st = (st.0 * 0.5, st.1 * 0.5, st.2 * 0.5)
            }
        }
        (self.ride(best.1, best.2, best.3, true).0, best.0 - self.need.more)
    }
}
