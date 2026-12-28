impl Rig {
    fn walk(&self, b: &Body, bn: &Bones, w: &Way, t: f64, land: Land) -> Pose {
        let tr = self.trunk(w, t, land);
        let rest: Vec<Fr> = bn.rest();
        let low = w.bow(t);
        let at = |q: &[f64], x: f64| -> f64 {
            let r = &self.rows;
            let n = r.len();
            if n == 1 || x <= r[0] {
                return q[0];
            }
            if x >= r[n - 1] {
                return q[n - 1];
            }
            let i = r.iter().rposition(|y| *y <= x).expect("the first row is below x after the endpoint cases").min(n - 2);
            mix(q[i], q[i + 1], smooth(0.0, 1.0, (x - r[i]) / (r[i + 1] - r[i])))
        };
        let (x0, x1) = (
            rest.iter().map(|r| r.p.0 as f64).fold(1e9, f64::min) - self.com.0,
            rest.iter().map(|r| r.p.0 as f64).fold(-1e9, f64::max) - self.com.0,
        );
        const M: usize = 40;
        let step = (x1 - x0).max(1e-3) / M as f64;
        let r = &self.rows;
        let (lo, hi) = (r[0], r[r.len() - 1]);
        let frame = |x: f64| -> R {
            let q = x.clamp(lo - 0.15 * self.long, hi + 0.15 * self.long);
            let e = 0.03 * self.long.max(0.3 * self.hip);
            let pitch = if r.len() > 1 {
                let a = |x: f64| at(&tr.zs, x);
                let own = (a(q.clamp(lo, hi) + e) - a(q.clamp(lo, hi) - e)) / (2.0 * e);
                if r.len() == 2 {
                    tr.slope
                } else {
                    (0.5 * own + 0.5 * tr.slope).atan()
                }
            } else {
                tr.slope
            };
            R::euler(tr.yaw + at(&tr.gy, x) + tr.curl * q * 0.8 * self.flex.max(0.3), pitch - 0.05 * low, at(&tr.gr, x) + tr.lean)
        };
        let mut line = vec![O; M + 1];
        let mut fs = vec![];
        for i in 0..=M {
            fs.push(frame(x0 + step * i as f64));
            if i > 0 {
                line[i] = line[i - 1] + (fs[i - 1].0 + fs[i].0) * (0.5 * step);
            }
        }
        let spot = |x: f64| -> (V, R) {
            let u = ((x - x0) / step).clamp(0.0, M as f64 - 1e-6);
            let i = u as usize;
            let f = u - i as f64;
            let a = &fs[i];
            let b = &fs[i + 1];
            (mixv(line[i], line[i + 1], f), R::look(mixv(a.0, b.0, f), mixv(a.2, b.2, f)))
        };
        let ground = if r.len() > 2 { at(&tr.zs, 0.0) } else { tr.mz + tr.slope.tan() * (0.0 - tr.mr) };
        let c0 = spot(0.0).0;
        let mut base = V(tr.p.0, tr.p.1, ground + tr.z - 0.02 * self.hip * low) - c0.flat() - Z * c0.2;
        let put = |q: V, base: V| -> (V, R) {
            let (c, f) = spot(q.0 - self.com.0);
            (base + c + f.of(V(0.0, q.1, 0.0)) + mixv(Z, f.2, 0.35).unit() * q.2, f)
        };
        let tip: Vec<f64> = (0..self.limbs.len())
            .map(|i| {
                let l = &self.limbs[i];
                let f = &tr.feet[i];
                let a = l.heel * mix(0.55, 0.12, self.stout) * tr.go;
                if f.down {
                    a * smooth(0.68, 1.0, f.u)
                } else {
                    a * (1.0 - smooth(0.0, 0.75, f.u)) + 0.35 * a * (PI * f.u).sin()
                }
            })
            .collect();
        let ankles: Vec<V> = (0..self.limbs.len())
            .map(|i| {
                let l = &self.limbs[i];
                let f = &tr.feet[i];
                if l.n == l.ids.len() {
                    return f.p;
                }
                let e = l.rest[l.n] - l.rest[l.n + 1];
                let hd = R::euler(tr.yaw, 0.0, 0.0);
                f.p + hd.of(R::about(Y, tip[i]).of(e))
            })
            .collect();
        let mut lack = 0.0;
        for (l, a) in self.limbs.iter().zip(&ankles) {
            let q = put(l.rest[0], base).0;
            let d = *a - q;
            let far = d.flat().len().min(0.97 * l.most * 0.96);
            let dz = -d.2 - ((0.97 * l.most).powi(2) - far * far).sqrt();
            lack += (dz + 0.004 * self.hip).max(0.0).powi(4);
        }
        let lack = lack.powf(0.25);
        base.2 -= lack.min(0.45 * self.hip);
        for _ in 0..6 {
            let mut pull = O;
            for (i, (l, a)) in self.limbs.iter().zip(&ankles).enumerate() {
                if !tr.feet[i].down {
                    continue;
                }
                let d = *a - put(l.rest[0], base).0;
                let over = (d.len() - 0.992 * l.most).max(0.0);
                pull += d.unit() * over;
            }
            if pull.len() < 1e-7 {
                break;
            }
            base += pull * 0.8;
        }
        let mut fr: Vec<Fr> = rest
            .iter()
            .map(|q| {
                let (p, f) = put(up(q.p), base);
                let m = |a: F| dn(f.of(up(a)));
                Fr { p: dn(p), a: m(q.a), f: m(q.f), o: m(q.o) }
            })
            .collect();
        let mut ch: Vec<(Vec<usize>, Vec<F>)> = vec![];
        let mut short: f64 = 0.0;
        let mut roll: Vec<Option<(F, F)>> = vec![None; rest.len()];
        for (i, l) in self.limbs.iter().enumerate() {
            let (q, f) = put(l.rest[0], base);
            let (mut j, s, own) = l.reach(q, ankles[i], f);
            for (k, r) in own.iter().enumerate() {
                let b = l.ids[k];
                roll[b] = Some((dn(r.of(up(rest[b].f))), dn(r.of(up(rest[b].o)))));
            }
            if s > 1e-6 && tr.feet[i].down {
                short = short.max(s);
            }
            if l.n < l.ids.len() {
                let k = j[l.n];
                let _ = k;
                j.push(tr.feet[i].p);
            }
            ch.push((l.ids.clone(), j.into_iter().map(dn).collect()));
        }
        let (gy, gp) = self.gaze(t);
        let hd = |t: f64| R::euler(w.place(t).1, 0.0, 0.0);
        if let Some(n) = &self.neck {
            let (q, f) = put(n.root, base);
            let late = 0.10 * (self.hip.max(0.05)).sqrt();
            let head = hd(t + 2.0 * late).then(R::euler(gy, 0.35 * tr.slope + gp, 0.0));
            let m = n.links.len();
            let lie = |a: f64, b: f64| {
                let mut p = q;
                let mut j = vec![dn(p)];
                for (i, l) in n.links.iter().enumerate() {
                    let s = ((i as f64 + 1.0) / m as f64).powf(0.8);
                    let rise = (l.2 / l.len()).clamp(-1.0, 1.0).asin();
                    let down = if i + 1 == m { 0.35 * b + 0.65 * a } else { a } * (rise + 1.4);
                    let rotation = part(f, head, s);
                    let turned = if down == 0.0 { rotation } else { rotation.then(R::about(Y, down)) };
                    p += turned.of(*l);
                    j.push(dn(p));
                }
                (p, j)
            };
            let b = low;
            let mut a = 0.0;
            if b > 1e-4 {
                let (mut lo, mut hi) = (0.0, 1.0);
                for _ in 0..24 {
                    let k = 0.5 * (lo + hi);
                    let e = lie(k, 1.0).0;
                    if e.2 > land(e.0, e.1) + 0.02 * self.hip {
                        lo = k
                    } else {
                        hi = k
                    }
                }
                a = 0.5 * (lo + hi) * b;
            }
            let j = lie(a, b).1;
            ch.push((n.ids.clone(), j));
        }
        if let Some(n) = &self.tail {
            let (q, f) = put(n.root, base);
            let m = n.links.len();
            let mut p = q;
            let mut j = vec![dn(p)];
            let full: f64 = n.links.iter().map(|l| l.len()).sum();
            let lag = 0.55 * (full / self.g).sqrt();
            let ph = w.phase(t);
            for (i, l) in n.links.iter().enumerate() {
                let s = (i as f64 + 1.0) / m as f64;
                let back = hd(t - lag * s).back(X);
                let _ = back;
                let turn = wrap(w.place(t - lag * s).1 - tr.yaw);
                let sw = mix(0.05, 0.16, self.sprawl) * tr.go * s * (TAU * (ph - 0.30 * s)).sin()
                    + 0.22 * s * wander(t * 0.35 - 0.5 * s, self.seed ^ 21);
                let nod = 0.05 * s * tr.go * (TAU * (2.0 * ph - 0.35 * s)).sin();
                let r = f.then(R::euler(0.8 * turn + sw, nod - 0.4 * tr.slope * s, 0.0));
                p += r.of(*l);
                j.push(dn(p));
            }
            ch.push((n.ids.clone(), j));
        }
        for (k, n) in self.free.iter().enumerate() {
            let (q, f) = put(n.root, base);
            let m = n.links.len() as f64;
            let mut p = q;
            let mut j = vec![dn(p)];
            let ph = w.phase(t);
            let sd = if n.root.1 >= 0.0 { 0.0 } else { 0.5 };
            for (i, l) in n.links.iter().enumerate() {
                let s = (i as f64 + 1.0) / m;
                let a = 0.10 * tr.go * (TAU * (ph + sd - 0.12 * s)).sin()
                    + 0.10 * s * wander(t * 0.5 - 0.3 * s, self.seed ^ (40 + k as u64));
                p += f.then(R::euler(0.0, a, 0.0)).of(*l);
                j.push(dn(p));
            }
            ch.push((n.ids.clone(), j));
        }
        fr = bn.follow_from(fr, &ch);
        let was = fr.clone();
        let mut moved = vec![false; fr.len()];
        for i in 0..fr.len() {
            if let Some((f, o)) = roll[i] {
                let a = fr[i].a;
                let f = (f - a * f.dot(a)).unit();
                let o2 = a.cross(f);
                fr[i].f = f;
                fr[i].o = if o2.dot(o) < 0.0 { -o2 } else { o2 };
                moved[i] = true;
            } else if let Some(k) = bn.b[i].up {
                if moved[k] {
                    let (q, h, c) = (was[k], fr[k], was[i]);
                    let m = |v: F| h.dir(q.local(v));
                    let keep = ch.iter().any(|(ids, _)| ids.contains(&i));
                    let a = if keep { c.a } else { m(c.a) };
                    let f = m(c.f);
                    let f = (f - a * f.dot(a)).unit();
                    let o = m(c.o);
                    let o2 = a.cross(f);
                    fr[i] =
                        Fr { p: if keep { c.p } else { h.p + m(c.p - q.p) }, a, f, o: if o2.dot(o) < 0.0 { -o2 } else { o2 } };
                    moved[i] = true;
                }
            }
        }
        let soles = self
            .limbs
            .iter()
            .map(|l| up(b.mark(&l.name, &fr).expect("the rig was built from these foot marks").0))
            .collect();
        let com = put(self.com, base).0;
        Pose { fr, feet: tr.feet, soles, com, short, speed: tr.k.v }
    }
}
