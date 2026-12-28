impl Walker {
    pub fn run(&mut self, t: f64, land: Land, order: &dyn Fn(f64) -> Order) {
        while (self.tick as f64) * DT < t - 1e-9 {
            let o = order(self.time());
            self.step(o, land);
        }
    }
    pub fn step(&mut self, o: Order, land: Land) {
        self.order = o;
        let (g, h) = (self.g, self.hip);
        let tn = (h / g).sqrt();
        let t = self.time();
        for n in [
            &mut self.x,
            &mut self.y,
            &mut self.z,
            &mut self.pitch,
            &mut self.roll,
            &mut self.surge,
            &mut self.sway,
            &mut self.arch,
            &mut self.bend,
            &mut self.slope,
            &mut self.side,
            &mut self.floor,
            &mut self.nod,
            &mut self.neck_bend,
            &mut self.neck_turn,
            &mut self.look,
            &mut self.feed,
            &mut self.stare,
        ] {
            n.keep();
        }
        for n in self.down.iter_mut().chain(self.vault.iter_mut()) {
            n.keep();
        }
        self.yaw0 = self.yaw;
        self.breaths0 = self.breaths;
        let lying = 0.5 * (self.down[0].x + self.down[1].x);
        let still = self.v < 0.02 * (g * h).sqrt() && self.feet.iter().all(|f| f.u < 0.0);
        let goal = if o.lie && (still || lying > 0.02) { 1.0 } else { 0.0 };
        let first = if goal > 0.5 { 1 } else { 0 };
        let lead = self.down[first].x;
        let next = if goal > 0.5 {
            if lead > 0.55 {
                1.0
            } else {
                0.0
            }
        } else if lead < 0.45 {
            0.0
        } else {
            self.down[1 - first].x.min(1.0)
        };
        let w = 2.1 / tn / 2.2;
        self.down[first].to(goal, w, 0.95);
        self.down[1 - first].to(next, w, 0.95);
        let lying = 0.5 * (self.down[0].x + self.down[1].x);
        let can = 1.0 - smooth(0.02, 0.15, lying);
        let want = o.speed * can;
        let most = g * mix(0.10, 0.62, o.hurry);
        let a = ((want - self.v) * 3.0 / tn.max(0.05) * 0.5).clamp(-most * 1.15, most);
        self.acc += (a - self.acc) * (1.0 - (-DT / (0.35 * tn)).exp());
        let was = self.v;
        self.v = (self.v + self.acc * DT).max(0.0);
        if want == 0.0 && self.v < 0.015 * (g * h).sqrt() {
            self.v = 0.0;
            self.acc = 0.0;
        }
        let acc = (self.v - was) / DT;
        let arm = (self.b.half * self.b.half + (self.b.wide + 0.3 * h).powi(2)).sqrt();
        let grip = (0.55 * g / self.v.max(0.05))
            .min(mix(0.75, 1.6, o.hurry) / tn * 0.6)
            .min(mix(0.30, 0.75, o.hurry) * (g * h).sqrt() / arm);
        let off = wrap(o.yaw - self.yaw);
        let tw = (off * 1.1 / tn).clamp(-grip, grip) * can;
        self.turn += (tw - self.turn) * (1.0 - (-DT / (0.8 * tn)).exp());
        let was_yaw = self.yaw;
        self.yaw += self.turn * DT;
        let dir = V((0.5 * (self.yaw + was_yaw)).cos(), (0.5 * (self.yaw + was_yaw)).sin(), 0.0);
        self.x.v = dir.0 * self.v;
        self.y.v = dir.1 * self.v;
        self.x.x += self.x.v * DT;
        self.y.x += self.y.v * DT;
        let least = 0.13 * (g * h).sqrt();
        let mut k = self.gait(self.v.max(least));
        let was_on = self.on;
        let on = self.v > 0.06 * (g * h).sqrt() || (want > 0.0 && self.v > 0.02 * (g * h).sqrt());
        self.go += ((on as u8 as f64) - self.go) * (1.0 - (-DT / (0.5 * tn)).exp());
        let swirl = self.turn.abs() * 1.25 * arm;
        let f = if on { self.v.max(least).max(swirl) / k.stride } else { 0.0 };
        k.duty = k.duty.min((1.0 - 0.85 * tn * f).max(0.45));
        let k = k;
        self.phase += f * DT;
        self.on = on;
        if on && !was_on {
            for q in &mut self.feet {
                q.last = i64::MIN;
                q.easing = 0.0;
                q.late = 0.0;
            }
        }
        let hd = self.heading();
        let here = V(self.x.x, self.y.x, 0.0);
        let (c, ax) = self.trunk(here, self.yaw, None);
        let (arch, bend) = (self.arch.x, self.bend.x);
        let hips: Vec<V> = (0..self.feet.len()).map(|i| self.hip_at(i, c, ax, arch, bend, self.feet[i].p).0).collect();
        let n = self.feet.len();
        let mut up_now = self.feet.iter().filter(|f| f.u >= 0.0).count();
        let may =
            if k.run > 0.5 || !self.b.order.is_empty() { n } else { ((n as f64 * (1.0 - k.duty) + 0.35).ceil() as usize).max(1) };
        let mut busy = up_now + self.feet.iter().filter(|f| f.easing > 0.0 && f.u < 0.0).count();
        let tuck = lying;
        let step_time = 1.05 * tn;
        let narrow = mix(1.0, 0.58, k.run);
        for i in 0..n {
            let l = &self.b.legs[i];
            let sole = l.joints[l.joints.len() - 1];
            let rest = l.hip + sole;
            let row = self.pairs - 1;
            let ahead = if row > 0 { l.pair as f64 / row as f64 } else { 0.5 };
            let fold = {
                let r = ((0.52 * self.limbs[i].full).powi(2) - self.b.belly.powi(2)).max(0.0).sqrt();
                let out = smooth(0.15, 0.5, sole.1.abs() / h);
                let a = mix(0.25, 1.35, out);
                V(l.hip.0 + r * a.cos(), l.hip.1 + l.side * r * a.sin(), 0.0)
            };
            let home = mixv(
                V(mix(rest.0, l.hip.0 + 0.2 * sole.0, self.go), rest.1 * mix(1.0, narrow, self.go), 0.0),
                fold,
                tuck * if ahead > 0.5 { self.down[1].x } else { self.down[0].x }.min(1.0),
            );
            let home = home
                + if self.pairs > 1 && l.pair == self.pairs - 1 {
                    X * (self.feed.x * h * if (l.side > 0.0) == (self.seed % 2 == 0) { 0.20 } else { -0.05 })
                } else {
                    O
                };
            let home = home + Y * (l.side * self.tight * 0.11 * h * if l.pair % 2 == 1 { 1.0 } else { -0.35 });
            let goal = if self.b.order.is_empty() { lag(l.pair, self.pairs, l.side, &k) } else { -self.b.order[i] };
            if on {
                let e = wrap((goal - self.feet[i].off) * TAU) / TAU;
                self.feet[i].off += e.clamp(-0.45 * f * DT, 0.45 * f * DT);
                if self.go < 0.05 {
                    self.feet[i].off = goal;
                }
            }
            let ph = self.beat(self.phase) + self.feet[i].off;
            let cyc = ph.floor() as i64;
            let p = ph - ph.floor();
            let ground = |remain: f64, me: &Walker| -> (V, R) {
                let ts = 1.6 * tn * (remain / (1.6 * tn)).tanh();
                let vm = (me.v + 0.5 * me.acc * ts).max(0.0);
                let mid = me.yaw + 0.5 * me.turn * ts;
                (here + V(mid.cos(), mid.sin(), 0.0) * (vm * remain), R::euler(me.yaw + me.turn * ts, 0.0, 0.0))
            };
            let half = if on { (0.5 * k.duty / f * (self.v + 0.3 * self.acc * tn).max(0.0)).min(0.62 * h) } else { 0.0 };
            let half_turn = if on { (0.5 * k.duty / f * self.turn).clamp(-0.5, 0.5) } else { 0.0 };
            let spot = R::euler(half_turn, 0.0, 0.0).of(home) + X * half;
            let far = (self.feet[i].p - hips[i] - dir * (self.v * DT * 1.5)).len()
                > 0.985 * self.limbs[i].full + h * mix(0.026, 0.002, k.run);
            let air = if on { (1.0 - k.duty) / f } else { step_time };
            if self.feet[i].u < 0.0 {
                let mut lift = false;
                if on {
                    if p >= k.duty && self.feet[i].last != cyc && (up_now < may || p > k.duty + 0.05) {
                        lift = true;
                    } else if far {
                        lift = true;
                        self.feet[i].off += k.duty - p;
                    }
                } else {
                    let q = here + hd.of(home);
                    let out = (self.feet[i].p.flat() - q).len();
                    if out > 0.045 * h {
                        self.feet[i].late += DT * (0.25 + (out / (0.12 * h)).powi(2)) / tn;
                    } else {
                        self.feet[i].late = 0.0;
                    }
                    let most = (n / 4).max(1).min(if n == 2 { 1 } else { n / 2 - 1 }.max(1));
                    let near = self.feet.iter().zip(&self.b.legs).enumerate().any(|(j, (q, m))| {
                        j != i
                            && (q.u >= 0.0 || q.easing > 0.0)
                            && ((m.pair as i64 - l.pair as i64).abs() <= (if n > 4 { 1 } else { 0 })
                                && (m.side == l.side || m.pair == l.pair))
                    });
                    if self.feet[i].easing <= 0.0
                        && ((self.feet[i].late > 0.5 && busy < most && !near) || (far && busy < n / 2 && !near))
                    {
                        self.feet[i].easing = 1e-6;
                        busy += 1;
                    }
                    if far {
                        self.feet[i].easing = 1.0;
                    }
                    if self.feet[i].easing > 0.0 {
                        self.feet[i].easing += DT / (0.55 * tn);
                        if self.feet[i].easing >= 1.0 {
                            lift = true;
                            self.feet[i].last = cyc;
                        }
                    }
                }
                if on {
                    self.feet[i].easing = 0.0;
                    self.feet[i].late = 0.0;
                }
                if lift {
                    up_now += 1;
                    let p0 = self.feet[i].p;
                    let (gp, gr) = ground(air, self);
                    let mut to = (gp + gr.of(spot)).flat();
                    let mut best = (1e9, O);
                    for a in 0..9 {
                        let d = if a == 0 {
                            O
                        } else {
                            let q = a as f64 * TAU / 8.0;
                            V(q.cos(), q.sin(), 0.0) * (0.10 * h)
                        };
                        let q = to + d;
                        let e = 0.05 * h;
                        let z = land(q.0, q.1);
                        let rough =
                            (land(q.0 + e, q.1) - land(q.0 - e, q.1)).abs() + (land(q.0, q.1 + e) - land(q.0, q.1 - e)).abs();
                        let cost = rough / h * 3.0 + (z - p0.2).abs() / h * 0.4 + d.len() / h * 1.2;
                        if cost < best.0 {
                            best = (cost, d);
                        }
                    }
                    to += best.1;
                    to.2 = land(to.0, to.1);
                    if on && p > k.duty {
                        self.feet[i].off -= p - k.duty;
                    }
                    let foot = &mut self.feet[i];
                    foot.last = cyc;
                    foot.u = 0.0;
                    foot.from = hd.back(p0 - here);
                    foot.from.2 = p0.2;
                    foot.to = to;
                    foot.high = h * mix(0.085, 0.17, k.run) * if on { 1.0 } else { 0.8 } * foot.quick;
                    foot.easing = 0.0;
                    foot.late = 0.0;
                    foot.adj = gr.back(best.1)
                        + V(
                            chance(self.seed ^ 5, cyc as u64 * 31 + i as u64) - 0.5,
                            0.4 * (chance(self.seed ^ 6, cyc as u64 * 31 + i as u64) - 0.5),
                            0.0,
                        ) * (0.07 * h);
                    foot.goal = spot + foot.adj;
                    foot.sweep = if on { (self.v * air).min(h * mix(0.5, 1.25, k.gallop)) } else { 0.0 };
                }
            }
            if self.feet[i].u >= 0.0 {
                let u = self.feet[i].u;
                let ph = self.beat(self.phase) + self.feet[i].off;
                let p = ph - ph.floor();
                let left = if on && p >= k.duty { ((1.0 - p) / f).max(DT) } else { ((1.0 - u) * step_time).max(DT) };
                let rate = if on { ((1.0 - u) / left).min(3.0 / air) } else { (1.0 / step_time).max(0.5 / air) };
                let u1 = u + rate * DT;
                let remain = (1.0 - u1).max(0.0) / rate;
                let (gp, gr) = ground(remain, self);
                if u1 < 0.75 {
                    let e = 1.0 - (-DT / (0.30 * tn)).exp();
                    let q = &mut self.feet[i];
                    q.goal = mixv(q.goal, spot + q.adj, e);
                }
                {
                    let q = &mut self.feet[i];
                    let w = gp + gr.of(q.goal);
                    q.to = V(w.0, w.1, land(w.0, w.1));
                }
                let q = &mut self.feet[i];
                q.was = q.p;
                if u1 >= 1.0 {
                    q.p = q.to;
                    q.u = -1.0;
                    q.easing = 0.0;
                    q.late = 0.0;
                    if on && p >= k.duty {
                        q.last = cyc;
                    }
                } else {
                    let u = u1;
                    q.u = u;
                    let sweep = X * -q.sweep;
                    let m = hermite(q.from.flat(), sweep, q.goal, sweep * 0.8, 1.0, u);
                    let mut w = here + hd.of(m);
                    let line = mix(q.from.2, q.to.2, ease(u * 1.15));
                    let bump = {
                        let s = u.powf(0.85);
                        16.0 * (s * (1.0 - s)).powi(2)
                    };
                    let c = smooth(0.0, 0.25, u) * (1.0 - smooth(0.72, 1.0, u));
                    let ahead = dir * (0.22 * h);
                    let lie =
                        0.25 * (land(w.0 - ahead.0, w.1 - ahead.1) + 2.0 * land(w.0, w.1) + land(w.0 + ahead.0, w.1 + ahead.1));
                    let z = mix(line, lie, c) + q.high * bump;
                    let g0 = land(w.0, w.1);
                    let k = 0.015 * h * c + 1e-6;
                    let d = (z - g0) / k;
                    w.2 = g0 + if d > 30.0 { d * k } else { (1.0 + d.exp()).ln() * k };
                    q.p = w;
                }
            } else {
                self.feet[i].was = self.feet[i].p;
            }
            let q = &mut self.feet[i];
            q.load0 = q.load;
            q.heel0 = q.heel;
            let stand = if q.u >= 0.0 { 0.0 } else { 1.0 - smooth(0.0, 1.0, q.easing) };
            let run = if q.u >= 0.0 { 0.0 } else { push((p / k.duty).min(1.0), k.run) };
            let w = mix(stand, run, self.go);
            q.load += (w - q.load) * (1.0 - (-DT / (0.06 * tn)).exp());
            if q.u >= 0.0 {
                q.load *= (-DT / (0.03 * tn)).exp();
            }
            let hl = if q.u >= 0.0 {
                0.9 * (1.0 - smooth(0.25, 0.9, q.u))
            } else if on {
                0.5 * smooth(0.72, 1.0, p / k.duty)
            } else {
                0.15 * smooth(0.5, 1.0, q.easing)
            };
            q.heel += (hl - q.heel) * (1.0 - (-DT / (0.12 * tn)).exp());
        }
        let (mut zf, mut sw) = (0.0, 0.0);
        let (mut cx, mut cy) = (0.0, 0.0);
        for (i, q) in self.feet.iter().enumerate() {
            let w = if q.u < 0.0 { 1.0 } else { 0.4 };
            let z = if q.u < 0.0 { q.p.2 } else { q.to.2 };
            zf += w * z;
            sw += w;
            let r = hd.back(q.p - here);
            let lw = self.share[i] * q.load.max(1e-4);
            cx += r.0 * lw;
            cy += r.1 * lw;
        }
        zf /= sw;
        let ls: f64 = self.feet.iter().zip(&self.share).map(|(q, s)| s * q.load.max(1e-4)).sum();
        cx /= ls;
        cy /= ls;
        let (mut fz, mut fw, mut bz, mut bw, mut lz, mut lw, mut rz, mut rw) = (0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
        for (q, l) in self.feet.iter().zip(&self.b.legs) {
            let z = if q.u < 0.0 { q.p.2 } else { q.to.2 };
            let s = l.hip.0 / self.b.half.max(1e-6);
            let (a, b) = (sat(0.5 + 0.5 * s), sat(0.5 - 0.5 * s));
            fz += a * z;
            fw += a;
            bz += b * z;
            bw += b;
            if l.side > 0.0 {
                lz += z;
                lw += 1.0
            } else {
                rz += z;
                rw += 1.0
            }
        }
        let span = 2.0 * self.b.half * 0.8;
        let tilt = if fw > 0.0 && bw > 0.0 && self.pairs > 1 { ((fz / fw - bz / bw) / span).atan() } else { 0.0 };
        let lean = if lw > 0.0 && rw > 0.0 { 0.45 * ((lz / lw - rz / rw) / (2.0 * self.b.wide + 0.3 * h)).atan() } else { 0.0 };
        self.slope.to(tilt, 3.2 / tn * 0.5, 0.9);
        self.side.to(lean, 2.4 / tn * 0.5, 0.9);
        let under = {
            let q = |s: f64| {
                let p = here + hd.of(V(s * self.b.half, 0.0, 0.0));
                land(p.0, p.1)
            };
            0.25 * (q(-1.0) + 2.0 * q(0.15) + q(1.0))
        };
        self.floor.to(mix(zf, under, k.run), mix(2.4, 4.5, k.run) / tn, 1.0);
        let peak = mix(1.0, 1.0 / k.duty, self.go);
        let mut fsum = 0.0;
        let (mut mp, mut mr, mut fx) = (0.0, 0.0, 0.0);
        for (i, q) in self.feet.iter().enumerate() {
            let f = self.share[i] * q.load * peak;
            fsum += f;
            let l = &self.b.legs[i];
            mp += f * (l.hip.0 - self.b.com);
            mr += f * l.hip.1;
            let r = hd.back(q.p - hips[i]);
            fx += -f * r.0 / h;
        }
        self.mean += (fsum.max(0.0) - self.mean) * (1.0 - (-DT * f.max(0.5 / tn) * 1.2).exp());
        let stand = (1.0 - self.go).powi(2);
        let lift = (fsum / self.mean.clamp(0.7, 1.4)).min(6.0) - 1.0;
        let beat = TAU * f * if k.gallop > 0.5 { 1.0 } else { 2.0 };
        let wz = mix((0.40 * beat).max(1.1 / tn), 2.6 / tn, stand);
        let low = 0.018 * h + k.run * 0.02 * h + 0.03 * h * k.gallop;
        let hb = |d: f64| mix(h, self.b.belly * 1.02, d);
        let (h0, h1) = (hb(self.down[0].x), hb(self.down[1].x));
        let zref = 0.5 * (h0 + h1) - low * self.go - 0.05 * h * smooth(0.0, 0.6, acc.abs() / g) - 0.025 * h * self.feed.x;
        self.z.to(zref, wz, mix(0.35, 0.95, stand));
        let stiff =
            (1.0 + (mix(1.5, 4.5, k.run) + 2.5 * k.gallop) * (zref - self.z.x0) / h - 0.9 * self.z.v0 * tn / h).clamp(0.3, 2.6);
        self.z.kick(g * (((lift + 1.0) * mix(stiff, 1.0, stand)).min(4.5) - 1.0) * (1.0 - stand));
        let len2 = (0.55 * self.b.half + 0.25 * h).powi(2).max(1e-6);
        let down_tilt = ((h1 - h0) / (2.0 * self.b.half)).atan();
        let wp = mix((0.8 * beat).max(1.4 / tn), 2.4 / tn, stand);
        self.pitch.to(
            down_tilt - 0.075 * self.feed.x + 0.10 * (acc / g).clamp(-0.7, 0.7) + 0.05 * k.gallop,
            wp,
            mix(0.5, 0.95, stand),
        );
        self.pitch.kick(0.55 * self.go * g * mp / len2 * 0.6);
        let wr = (1.3 * beat).max(2.0 / tn);
        let bank = -(self.v * self.turn / g).atan() * 0.7;
        let lean: f64 = self.feet.iter().zip(&self.b.legs).map(|(q, l)| l.side * q.load.min(1.5)).sum::<f64>() / n as f64;
        self.roll.to(bank + 0.07 * lean * self.go * (1.0 - 0.6 * k.run), wr, 0.6);
        self.roll.kick(0.30 * self.go * g * mr / (0.6 * self.b.wide + 0.15 * h).powi(2).max(1e-6) * 0.10);
        let ws = (0.6 * beat).max(1.5 / tn);
        self.surge.to(mix(0.25 * cx.clamp(-0.2 * h, 0.2 * h), 0.0, self.go), ws, 0.7);
        self.surge.kick(0.55 * self.go * g * fx * mix(1.0, 0.45, k.run));
        let sh = alive::shift(t, self.seed);
        self.sway.to(
            mix(0.45, 0.14 * (1.0 - 0.6 * k.run), self.go) * cy.clamp(-0.3 * h, 0.3 * h)
                + sh.1 * h * (1.0 - self.go) * (1.0 - lying),
            mix(1.7 / tn, ws.max(2.0 / tn), self.go),
            0.85,
        );
        let mut end = [(0.0, 1e-6); 2];
        for (i, q) in self.feet.iter().enumerate() {
            if q.u >= 0.0 {
                continue;
            }
            let l = &self.b.legs[i];
            let dx = hd.back(q.p - hips[i]).0;
            let rise = -dx * dx / (2.0 * h);
            let s = l.hip.0 / self.b.half.max(1e-6);
            for (e, w) in [(0, sat(0.5 - 0.5 * s)), (1, sat(0.5 + 0.5 * s))] {
                let w = w * (q.load + 0.05);
                end[e].0 += w * rise;
                end[e].1 += w;
            }
        }
        let mean = -(k.duty * k.stride).powi(2) / (24.0 * h);
        let stiffly = 0.75 * (1.0 - k.run) * self.go;
        for e in 0..2 {
            self.vault[e].to(((end[e].0 / end[e].1) - mean) * stiffly, 6.5 / tn, 0.9);
        }
        let (mut hind, mut fore, mut nh, mut nf, mut tw) = (0.0, 0.0, 0.0, 0.0, 0.0);
        for (q, l) in self.feet.iter().zip(&self.b.legs) {
            let r = hd.back(q.p - here).0 - l.hip.0 - l.joints[l.joints.len() - 1].0;
            let s = l.hip.0 / self.b.half.max(1e-6);
            if s < 0.0 {
                hind += r;
                nh += 1.0
            } else {
                fore += r;
                nf += 1.0
            }
            tw += r * l.side * -s.clamp(-1.0, 1.0);
        }
        if nh > 0.0 && nf > 0.0 {
            let gather = (hind / nh - fore / nf) / (1.3 * h);
            self.arch.to(self.b.flex * gather.clamp(-1.0, 1.0) * mix(0.18, 1.0, k.gallop) * self.go, 5.5 / tn * 0.8, 0.8);
        }
        let curve = (self.turn * 2.0 * self.b.half / self.v.max(0.8 * h / tn)).clamp(-0.7, 0.7);
        self.bend.to(
            self.b.side_bend * (tw / n as f64 / (0.4 * h)).clamp(-1.0, 1.0) * self.go * (1.0 - 0.7 * k.run) + curve,
            4.0 / tn * 0.8,
            0.8,
        );
        let nl: f64 = self.b.neck.iter().map(|l| l.len()).sum();
        self.feed.to(o.graze * (1.0 - smooth(0.0, 0.4, self.v * self.v / (g * h))), 1.5 / tn * 0.75, 0.95);
        self.stare.to(o.alert, 3.0 / tn * 0.75, 0.9);
        let feed = self.feed.x;
        let (c, ax) = self.trunk(here, self.yaw, None);
        let (fp, fr) = girdle(c, ax, self.arch.x, self.bend.x, self.b.half, 1.0);
        let root = fp + fr.of(self.b.neck_root - X * self.b.half);
        let turnto = o.watch.map(|w| {
            let d = hd.back(w - root);
            d.1.atan2(d.0).clamp(-1.9, 1.9)
        });
        let (gy, gp) = alive::gaze(t, mix(4.5, 1.8, o.alert), 0.9 * (1.0 - 0.8 * self.go) * (1.0 - 0.75 * feed), self.seed);
        let yaw = turnto.unwrap_or(gy) + self.turn * 0.35 * tn;
        let up = 0.20 * self.stare.x - 0.30 * k.gallop - 0.10 * k.run - 0.06 * self.go;
        let low = if feed > 0.001 {
            let lead = self.neck_line(0.0, 0.0);
            let q = root + hd.of(lead[lead.len() - 1].flat() * 1.1);
            let want = land(q.0, q.1) + self.b.head * 0.93 - root.2;
            let (mut a, mut b) = (-3.0, 0.3);
            for _ in 0..22 {
                let m = 0.5 * (a + b);
                let e = self.neck_line(m, 0.0);
                if e[e.len() - 1].2 > want {
                    b = m
                } else {
                    a = m
                }
            }
            0.5 * (a + b) + 0.05 * wander(t * 0.6, self.seed ^ 92)
        } else {
            0.0
        };
        let wn = 2.6 * (g / nl.max(0.02)).sqrt();
        let az = (self.z.v - self.z.v0) / DT;
        let ap = (self.pitch.v - self.pitch.v0) / DT * self.b.half;
        let ah = (self.surge.v - self.surge.v0) / DT;
        self.neck_bend.to(mix(up, low, ease(feed)), wn, 0.65);
        self.neck_bend.kick(-(0.45 * (az + ap)).clamp(-2.0 * g, 2.0 * g) / nl);
        self.neck_turn.to(0.55 * yaw + 0.12 * feed * wander(t * 0.35, self.seed ^ 91), wn, 0.75);
        self.nod.to(
            mix(self.b.face + gp + 0.25 * k.gallop, -1.28 + 0.06 * wander(t * 1.7, self.seed ^ 93), ease(feed)),
            wn * 1.3,
            0.75,
        );
        self.look.to(yaw * (1.0 - 0.8 * feed), wn * 1.2, 0.8);
        let hr = R::euler(self.yaw, 0.0, 0.0);
        if let Some(tail) = &mut self.tail {
            let (bp, br) = girdle(c, ax, self.arch.x, self.bend.x, self.b.half, -1.0);
            let tr = bp + br.of(self.b.tail_root + X * self.b.half);
            let rv = (tr - tail.p[0]) * (1.0 / DT);
            let sw = alive::flick(t, 7.0, self.seed ^ 0x7A1) * 0.6 * if (t as u64 / 7) % 2 == 0 { 1.0 } else { -1.0 };
            let r = br.then(R::euler(sw + 0.10 * wander(t * 0.6, self.seed ^ 95), -0.7 * k.gallop - 0.25 * self.stare.x, 0.0));
            tail.step(tr, rv, r, g, &|_| O);
        }
        let _ = hr;
        self.soft.step(V(ah, 0.0, az), self.b.flesh_hz, 0.22);
        let cost = (0.12 * k.fr).min(1.0) * self.go;
        let rate = if cost > self.work { 1.0 / 4.0 } else { 1.0 / 45.0 };
        self.work += (cost - self.work) * DT * rate;
        let bh = alive::breath_hz(self.b.mass, self.work);
        let bh = if k.gallop > 0.5 { f.max(1e-3) } else { bh };
        self.breaths += bh * DT;
        let vx = self.v + self.surge.v;
        let e = self.b.mass
            * (0.5
                * (vx * vx
                    + self.sway.v * self.sway.v
                    + (self.z.v + self.floor.v + 0.5 * (self.vault[0].v + self.vault[1].v)).powi(2))
                + g * (self.z.x + self.floor.x + 0.5 * (self.vault[0].x + self.vault[1].x)));
        if e > self.last_e && self.tick > 0 {
            self.energy.0 += e - self.last_e;
        }
        self.last_e = e;
        self.energy.1 += self.v * DT;
        self.tick += 1;
    }
}
