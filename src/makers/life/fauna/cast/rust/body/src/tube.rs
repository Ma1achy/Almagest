impl Part {
    pub fn length(&self, s: &Bones, fr: &[Fr]) -> f32 {
        let c: Vec<V> = self.ties.iter().map(|t| t.at(s, fr)).collect();
        c.windows(2).map(|w| (w[1] - w[0]).len()).sum()
    }

    pub fn tube(&self, s: &Bones, fr: &[Fr], id: usize, tone: f32, all: &[Option<Tube>]) -> Tube {
        let c: Vec<V> = self.ties.iter().map(|t| t.at(s, fr)).collect();
        let n = c.len();
        if let Way::Knob(r) = &self.way {
            let f = &fr[self.ties[0].b];
            let m = r[0].max(r[1]).max(r[2]);
            let b = self.ties[0].b;
            return Tube {
                part: id,
                kind: self.kind,
                sec: vec![Sec {
                    c: c[0],
                    t: f.a,
                    u: f.f,
                    s: f.o,
                    up: r[1],
                    dn: r[1],
                    w: r[2],
                    eu: 2.0,
                    ed: 2.0,
                    bend: 0.0,
                    b: (b, b, 0.0),
                }],
                axis: Default::default(),
                k: self.k,
                lo: c[0] - V::all(m),
                hi: c[0] + V::all(m),
                ball: Some((c[0], f.a, f.f, f.o, *r)),
            };
        }
        let per = if n == 2 {
            14
        } else if n < 16 {
            7
        } else {
            4
        };
        let total = (n - 1) * per;
        let len = self.length(s, fr);
        let q = if self.rest_len > 0.0 && (self.kind == Kind::Muscle || self.kind == Kind::Sheet) {
            (self.rest_len / len.max(1e-4)).max(0.45).min(1.9)
        } else {
            1.0
        };
        let mut sec: Vec<Sec> = (0..=total)
            .map(|j| {
                let i = (j / per).min(n - 2);
                let u = (j - i * per) as f32 / per as f32;
                let x = i as f32 + u;
                let (a, b) = (&self.ties[i], &self.ties[i + 1]);
                let p = spline(&c, i, u);
                let e = 0.02;
                let t = (spline(&c, i, (u + e).min(1.0)) - spline(&c, i, (u - e).max(0.0))).unit();
                let bw = (a.b, b.b, smooth(0.0, 1.0, u));
                let sided = |k: usize| {
                    let mut f = fr[k];
                    if self.side < 0.0 && s.b[k].side == 0.0 {
                        f.o = -f.o;
                    }
                    f
                };
                let (fa, fb) = (&sided(a.b), &sided(b.b));
                match &self.way {
                    Way::Loft(v) => {
                        let g = |k: usize| num(&v.iter().map(|r| r[k]).collect::<Vec<_>>(), x);
                        let up = mix(fa.f, fb.f, u);
                        let up = up - t * up.dot(t);
                        let weak = up.len();
                        let up = if weak < 1e-3 { basis(t).0 } else { up.unit() };
                        let o0 = mix(fa.o, fb.o, u);
                        let mut sd = t.cross(up);
                        if sd.dot(o0) < 0.0 {
                            sd = -sd;
                        }
                        Sec { c: p, t, u: up, s: sd, up: g(0), dn: g(1), w: g(2), eu: g(3), ed: g(4), bend: weak, b: bw }
                    }
                    Way::Muscle { w, roll, t: th, belly, tend, flat } => {
                        let z = j as f32 / total as f32;
                        let at = |v: &[f32]| num(v, z * (v.len() as f32 - 1.0));
                        let weak;
                        let out = {
                            let o = mix(fa.o, fb.o, u);
                            let o = if o.len() < 0.2 { fa.o } else { o };
                            let o = o - t * o.dot(t);
                            weak = o.len();
                            if weak < 1e-3 {
                                basis(t).0
                            } else {
                                o.unit()
                            }
                        };
                        let r = at(roll);
                        let out = turn(out, t, if self.side < 0.0 { -r } else { r });
                        let sd = t.cross(out).unit();
                        let (a, b, m) = (tend[0], 1.0 - tend[1], *belly);
                        let y = if z < m { smooth(a - 0.08, m, z) } else { smooth(b + 0.10, m, z) };
                        let y = y.powf(0.75 + 0.55 * tone);
                        let f = if self.kind == Kind::Sheet { 0.0 } else { 0.14 } * (1.0 - y) + y;
                        let (qt, qw) = (q.powf(0.65), q.powf(0.35));
                        let wt = at(w) * qw * if self.lie.is_empty() { 0.55 + 0.45 * y.sqrt() } else { 0.80 + 0.20 * y.sqrt() };
                        let tt = th * f * qt;
                        Sec {
                            c: p,
                            t,
                            u: out,
                            s: sd,
                            up: tt.max(if self.kind == Kind::Sheet { 0.0 } else { 0.0012 }),
                            dn: tt.max(0.0012),
                            w: wt.max(0.0015),
                            eu: *flat,
                            ed: *flat,
                            bend: weak,
                            b: bw,
                        }
                    }
                    Way::Knob(_) => unreachable!(),
                }
            })
            .collect();
        for _ in 0..2 {
            for j in 0..sec.len() {
                let w = smooth(0.25, 0.60, sec[j].bend);
                if w >= 1.0 {
                    continue;
                }
                let n = sec.len();
                let q = [j.checked_sub(1), Some(j + 1).filter(|k| *k < n)]
                    .into_iter()
                    .flatten()
                    .max_by(|a, b| sec[*a].bend.total_cmp(&sec[*b].bend))
                    .expect("the section range includes its own bend");
                let (t, r) = (sec[j].t, sec[q]);
                let v = r.u - t * r.u.dot(t);
                let u = mix(v.unit(), if sec[j].u.dot(v) < 0.0 { -sec[j].u } else { sec[j].u }, w).unit();
                sec[j].u = u;
                let sd = t.cross(u).unit();
                sec[j].s = if sd.dot(r.s) < 0.0 { -sd } else { sd };
                sec[j].bend = sec[j].bend.max(0.9 * r.bend);
            }
        }
        for x in &mut sec {
            x.bend = 0.0;
        }
        if !self.lie.is_empty() && !all.is_empty() {
            let on: Vec<&Tube> = self.lie.iter().filter_map(|&k| all[k].as_ref()).collect();
            let d = |p: V| {
                let mut d = 1.0f32;
                for t in &on {
                    d = smin(d, t.dist(p).0, 0.05);
                }
                d
            };
            let n = sec.len();
            let old: Vec<Sec> = sec.clone();
            for j in 0..n {
                let z = j as f32 / (n - 1) as f32;
                let w = smooth(self.hold[0] - 0.12, self.hold[0] + 0.02, z).max(if self.hold[0] <= 0.0 { 1.0 } else { 0.0 })
                    * smooth(self.hold[1] + 0.12, self.hold[1] - 0.02, z).max(if self.hold[1] >= 1.0 { 1.0 } else { 0.0 });
                if w <= 0.0 {
                    continue;
                }
                let e = 0.012;
                let g = |p: V| {
                    V(
                        d(p + V(e, 0.0, 0.0)) - d(p - V(e, 0.0, 0.0)),
                        d(p + V(0.0, e, 0.0)) - d(p - V(0.0, e, 0.0)),
                        d(p + V(0.0, 0.0, e)) - d(p - V(0.0, 0.0, e)),
                    )
                    .unit()
                };
                let mut p = sec[j].c;
                let mut u = g(p);
                for _ in 0..4 {
                    let h = d(p) - 0.45 * sec[j].up;
                    p += u * -h.max(-0.06).min(0.06);
                    u = g(p);
                }
                let q = &mut sec[j];
                q.c = mix(q.c, p, w);
                q.u = mix(if q.u.dot(u) < 0.0 { -q.u } else { q.u }, u, w).unit();
                q.bend = w;
            }
            for _ in 0..4 {
                let q: Vec<(V, V)> = sec.iter().map(|s| (s.c, s.u)).collect();
                for j in 1..n - 1 {
                    if sec[j].bend <= 0.0 {
                        continue;
                    }
                    sec[j].c = (q[j - 1].0 + q[j + 1].0) * 0.25 + q[j].0 * 0.5;
                    sec[j].u = ((q[j - 1].1 + q[j + 1].1) * 0.25 + q[j].1 * 0.5).unit();
                }
            }
            for j in 0..n {
                let t = (sec[(j + 1).min(n - 1)].c - sec[j.max(1) - 1].c).unit();
                let w = sec[j].bend;
                sec[j].t = t;
                let u = sec[j].u;
                let u = (u - t * u.dot(t)).unit();
                sec[j].u = u;
                let mut sd = t.cross(u).unit();
                if sd.dot(old[j].s) < 0.0 {
                    sd = -sd;
                }
                sec[j].s = sd;
                if w > 0.0 {
                    let r = sec[j].w * 0.8;
                    let h = 0.5 * (d(sec[j].c + sd * r) + d(sec[j].c - sd * r)) - d(sec[j].c);
                    sec[j].bend = (w * h / (r * r)).max(-6.0).min(9.0);
                }
            }
            let b: Vec<f32> = sec.iter().map(|s| s.bend).collect();
            for j in 1..n - 1 {
                sec[j].bend = 0.25 * b[j - 1] + 0.5 * b[j] + 0.25 * b[j + 1];
            }
        }
        for i in 1..sec.len() {
            if sec[i].s.dot(sec[i - 1].s) < 0.0 {
                sec[i].s = -sec[i].s;
            }
        }
        if self.vol > 0.0 && self.kind == Kind::Muscle {
            let k = {
                let t = Tube {
                    part: id,
                    kind: self.kind,
                    axis: Default::default(),
                    sec: std::mem::take(&mut sec),
                    k: 0.0,
                    lo: V::default(),
                    hi: V::default(),
                    ball: None,
                };
                let v = volume(&t);
                sec = t.sec;
                (self.vol / v.max(1e-12)).max(0.6).min(1.7).sqrt()
            };
            for x in &mut sec {
                x.up *= k;
                x.dn *= k;
                x.w *= k;
            }
        }
        let (mut lo, mut hi) = (V::all(1e9), V::all(-1e9));
        for x in &sec {
            let m = V::all(x.up.max(x.dn).max(x.w) + x.bend.abs() * x.w * x.w);
            lo = lo.min(x.c - m);
            hi = hi.max(x.c + m);
        }
        Tube { part: id, kind: self.kind, axis: crate::axis::Axis::new(&sec), sec, k: self.k, lo, hi, ball: None }
    }
}
