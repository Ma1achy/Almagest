impl Paint {
    fn colour(&self, p: P, side: i32, id: V) -> (C4, f32) {
        let mut c = C4::all(0.2);
        let mut film = 0.0;
        let q = V(p[0], p[1], side as f32 * 3.0 + self.seed);
        let mut wob: Option<f32> = None;
        for (i, m) in self.marks.iter().enumerate() {
            if m.side != 0 && m.side != side || p[0] < m.bx[0] || p[0] > m.bx[1] || p[1] < m.bx[2] || p[1] > m.bx[3] {
                continue;
            }
            let w = *wob.get_or_insert_with(|| {
                let r = p[0].hypot(p[1] + 1.5);
                let across = p[0].atan2(p[1] + 1.5) * r;
                0.40 * noise(q * 0.55)
                    + 0.25 * noise(q * 1.7)
                    + self.fray
                        * (0.55 * noise(V(across * 3.1, r * 0.45, side as f32 + self.seed))
                            + 0.55 * noise(V(across * 7.5, r * 0.8, side as f32 + self.seed + 5.0)))
            });
            let far = |d: f32, r: f32| smooth(m.soft, -m.soft, d - r + w * self.ragged * (0.4 + m.soft));
            let mut k = match &m.shape {
                Shape::All => 1.0,
                Shape::Spot(o, r, a) => {
                    let (dx, dy) = (p[0] - o[0], p[1] - o[1]);
                    let (s, c) = a.sin_cos();
                    let (x, y) = ((dx * c + dy * s) / r[0], (dy * c - dx * s) / r[1]);
                    let l = x.hypot(y);
                    if l > 3.0 {
                        0.0
                    } else {
                        far((l - 1.0) * r[0].min(r[1]), 0.0)
                    }
                }
                Shape::Rim(a, b) => {
                    let d = self.rim.at(p);
                    far(d, *b) * if *a > 0.0 { smooth(a - m.soft, a + m.soft, d) } else { 1.0 }
                }
                Shape::Line(l, r0, r1) => {
                    let mut b = (1e9f32, 0.0);
                    for j in 0..l.len() - 1 {
                        let (d, t) = seg(p, l[j], l[j + 1]);
                        if d < b.0 {
                            b = (d, (j as f32 + t) / (l.len() - 1) as f32);
                        }
                    }
                    far(b.0, r0 + (r1 - r0) * b.1)
                }
                Shape::Veins(r) => far(self.vein.at(p), *r),
                Shape::Waves(s) => {
                    let d = self.rim.at(p);
                    let u = (p[0] * 0.55 - p[1] + 1.6 * w + 0.6 * noise(q * 2.6)) / s + d * 0.15 / s;
                    let v = 0.5 + 0.5 * (u * 6.2831853).sin() + 0.7 * noise(V(p[0] * 1.1, p[1] * 3.0, 5.0));
                    smooth(0.55, 0.95, v)
                }
                Shape::Root(r) => far(p[0].hypot(p[1]), *r),
                Shape::Dots(l, r) => l.iter().map(|o| far((p[0] - o[0]).hypot(p[1] - o[1]), *r)).fold(0.0, f32::max),
                Shape::Patch(l) => {
                    let mut d = 1e9f32;
                    for j in 0..l.len() {
                        d = d.min(seg(p, l[j], l[(j + 1) % l.len()]).0);
                    }
                    far(if within(l, p) { -d } else { d }, 0.0)
                }
            } * m.much;
            if m.blot > 0.0 {
                k *= smooth(-0.1, 0.35, noise(q * m.blot + V(i as f32 * 7.0, 0.0, 0.0)) + 0.12);
            }
            let u = hash(id.0, id.1, 11.0 + i as f32 * 0.7);
            let on = if m.rag > 0.0 {
                if u < sat((k - 0.06) / 0.88) {
                    1.0
                } else {
                    0.0
                }
            } else {
                k
            };
            if on > 0.0 {
                let g = |a: f32, b: f32| a + (b - a) * on;
                c = C4(g(c.0, m.c.0), g(c.1, m.c.1), g(c.2, m.c.2), g(c.3, m.c.3));
                film = if m.film > 0.0 || on > 0.5 {
                    if on > 0.5 {
                        m.film
                    } else {
                        film
                    }
                } else {
                    film
                };
            }
        }
        (c, film)
    }

    pub fn table(&self, inv: Option<&M>, o: &mut Vec<u32>) {
        let from = o.len();
        let t = self.thru;
        let mut h = [0.0f32; 32];
        if let Some(m) = inv {
            for k in 0..8 {
                h[k] = m.0[k] * if k % 4 == 3 { 1.0 } else { 1e3 };
            }
            h[19] = 1.0;
        }
        h[8] = self.rows;
        h[9] = self.wide;
        h[10] = self.long;
        h[11] = self.worn;
        h[12] = self.root[0];
        h[13] = self.root[1];
        h[14] = self.gloss;
        h[15] = self.seed;
        h[16] = t.0;
        h[17] = t.1;
        h[18] = t.2;
        o.extend(h.map(f32::to_bits));
        let far = {
            let (a, e) = (
                self.rim.o,
                [
                    self.rim.o[0] + self.rim.h * (self.rim.n[0] - 1) as f32,
                    self.rim.o[1] + self.rim.h * (self.rim.n[1] - 1) as f32,
                ],
            );
            let mut m = 0.0f32;
            for x in [a[0], e[0]] {
                for y in [a[1], e[1]] {
                    m = m.max((x - self.root[0]).hypot(y - self.root[1]));
                }
            }
            m
        };
        for (level, k) in [(0usize, 1.0f32), (1, 8.0)] {
            let step = self.rows * k;
            let rows = (far / step) as usize + 2;
            let at = o.len() - from;
            o[from + 20 + 2 * level] = rows as u32;
            o[from + 21 + 2 * level] = at as u32;
            o.resize(from + at + 3 * rows, 0);
            for j in 0..rows {
                let rr = j as f32 * step;
                let n = (6.2831853 * rr.max(self.rows) / (self.wide * k)).round().max(1.0);
                let r = rr + if level == 0 { self.long * 0.6 } else { 0.5 * step };
                let place = |i: f32, side: f32| -> P {
                    let q = (i - if level == 0 { 0.5 * hash(j as f32, 3.0, side) } else { 0.0 }) / n * 6.2831853;
                    [self.root[0] + r * q.sin(), self.root[1] + r * q.cos()]
                };
                let half = (n * 0.5) as i32 + 1;
                let near = -0.35 - if level == 1 { 0.75 * step } else { 0.0 };
                let (mut a, mut b) = (i32::MAX, i32::MIN);
                for i in -half..=half {
                    if self.rim.at(place(i as f32, 1.0)) > near {
                        a = a.min(i);
                        b = b.max(i);
                    }
                }
                if a > b {
                    continue;
                }
                let w = o.len() - from;
                o[from + at + 3 * j] = a as u32;
                o[from + at + 3 * j + 1] = (b - a + 1) as u32;
                o[from + at + 3 * j + 2] = w as u32;
                for i in a..=b {
                    for side in [1i32, -1] {
                        let p = place(i as f32, side as f32);
                        let gone = |p: P| {
                            let k = noise(V(p[0] * 0.45, p[1] * 0.45, self.seed + 40.0))
                                + 0.55 * noise(V(p[0] * 2.3, p[1] * 2.3, self.seed + 50.0))
                                + 0.5 * smooth(1.6, 0.0, self.rim.at(p));
                            self.worn > 0.0
                                && hash(i as f32, j as f32, 7.0 + side as f32) < self.worn * smooth(0.45, 1.1, k + self.worn)
                        };
                        let (c, film) = if level == 0 {
                            let (c, f) = self.colour(p, side, V(i as f32, j as f32, 0.0));
                            (c, if gone(p) { 1020.0 } else { f.min(1000.0) })
                        } else {
                            let (mut c, mut f) = (C4::all(0.0), 0.0f32);
                            for u in 0..9 {
                                let e =
                                    [p[0] + step * 0.33 * ((u % 3) as f32 - 1.0), p[1] + step * 0.33 * ((u / 3) as f32 - 1.0)];
                                let q = self.colour(
                                    e,
                                    side,
                                    V(i as f32 * 3.0 + (u % 3) as f32, j as f32 * 3.0 + (u / 3) as f32, 1.0),
                                );
                                c = C4(c.0 + q.0 .0 / 9.0, c.1 + q.0 .1 / 9.0, c.2 + q.0 .2 / 9.0, 0.0);
                                f = f.max(q.1);
                            }
                            (c, f.min(1000.0))
                        };
                        let c = {
                            let v = 1.0 - 0.10 * smooth(0.35, 0.05, self.vein.at(p));
                            V(c.0, c.1, c.2) * v
                        };
                        let q = |x: f32| (sat(x).sqrt() * 255.0 + 0.5) as u32;
                        o.push(q(c.0) | q(c.1) << 8 | q(c.2) << 16 | ((film / 4.0 + 0.5) as u32).min(255) << 24);
                    }
                }
            }
        }
    }
    pub fn dress(&self, l: &mut Lit, a: &At, band: Band) {
        let side = if a.du.cross(a.dv).dot(a.ng) * a.k.signum() > 0.0 { 1 } else { -1 };
        let p = [a.uv[2], a.uv[3]];
        let (x, y) = (p[0] - self.root[0], p[1] - self.root[1]);
        let r = x.hypot(y).max(0.05);
        let an = x.atan2(y);
        let near = smooth(0.7 * self.wide, 0.12 * self.wide, a.px);
        let jf = r / self.rows;
        let mut got = None;
        for q in 0..4 {
            let j = jf.floor() - 2.0 + q as f32;
            if j < 0.0 {
                continue;
            }
            let rr = j * self.rows;
            let n = (6.2831853 * rr.max(self.rows) / self.wide).round();
            let i0 = an / 6.2831853 * n + 0.5 * hash(j, 3.0, side as f32);
            for o in [0.0f32, 1.0] {
                let i = if o == 0.0 { i0.round() } else { i0.round() + if i0 > i0.round() { 1.0 } else { -1.0 } };
                let h = hash(i, j, side as f32 + 2.0);
                let t = (i0 - i) * 1.45 + 0.16 * (h - 0.5);
                let len = self.long * (0.92 + 0.22 * h);
                let s = (r - rr - self.rows * 0.4 * (hash(i, j, 5.0) - 0.5)) / len;
                if s < 0.0 {
                    continue;
                }
                let tip = 1.0 - 0.20 * (t * t) - 0.05 * (1.0 - (t * 9.4).cos()) * 0.5;
                if s < tip && t.abs() < 1.0 * smooth(-0.35, 0.35, s) {
                    got = Some((i, j, s / tip, t, h, rr, n));
                    break;
                }
            }
            if got.is_some() {
                break;
            }
        }
        let side_c = |p: P, id: V| self.colour(p, side, id);
        let gone = |rr: f32, i: f32, j: f32| {
            let w = self.worn;
            if w <= 0.0 {
                return false;
            }
            let k = noise(V(p[0] * 0.45, p[1] * 0.45, self.seed + 40.0))
                + 0.55 * noise(V(p[0] * 2.3, p[1] * 2.3, self.seed + 50.0))
                + 0.5 * smooth(1.6, 0.0, self.rim.at(p));
            let _ = rr;
            hash(i, j, 7.0 + side as f32) < w * smooth(0.45, 1.1, k + w)
        };
        let ways = |s: f32, i: f32, n: f32, rr: f32| {
            let q = (i - 0.5 * hash((rr / self.rows).round(), 3.0, side as f32)) / n * 6.2831853;
            let m = rr + s;
            [self.root[0] + m * q.sin(), self.root[1] + m * q.cos()]
        };
        let (mut c, mut nm, mut lone) = (C4::all(0.0), 0.0, false);
        let mut shade = 1.0;
        match got {
            Some((i, j, s, t, h, rr, n)) if near > 0.02 => {
                if gone(rr, i, j) {
                    lone = true;
                }
                let o = ways(self.long * 0.6, i, n, rr);
                let q = side_c(o, V(i, j, 0.0));
                c = q.0;
                nm = q.1;
                shade = 1.0
                    + near
                        * ((0.42 * (h - 0.5)) - 0.34 * smooth(0.45, 0.0, s) - 0.10 * smooth(0.55, 1.0, t.abs())
                            + 0.12 * smooth(0.8, 0.97, s));
                let out = V(o[0] - self.root[0], o[1] - self.root[1], 0.0).unit();
                let (ax, ay) = (a.du * out.0 + a.dv * out.1, a.dv * out.0 - a.du * out.1);
                let up = 0.10 * (hash(i, j, 8.0) - 0.5) + 0.07 * (s - 0.4);
                l.n = (l.n - ax * (up * near) + ay * ((0.20 * t + 0.16 * (hash(i, j, 9.0) - 0.5)) * near)).unit();
            }
            _ => {
                let id = V((p[0] * 9.0).floor(), (p[1] * 9.0).floor(), 0.0);
                let q = side_c(p, id);
                c = q.0;
                nm = q.1;
                if got.is_none() {
                    shade = 0.8;
                }
            }
        }
        let (o, _) = self.colour(p, -side, V(1.0, 1.0, 0.0));
        let (cv, ov, th) = (c.v(band), o.v(band), self.thru.v(band));
        if lone {
            l.kd = V(0.075, 0.055, 0.035);
            l.kt = (ov * 0.4 + V::all(0.05)) * V(0.9, 0.75, 0.55);
            l.r1 = 0.3;
            return;
        }
        let rr = p[0].hypot(p[1] + 1.5);
        let ac = p[0].atan2(p[1] + 1.5) * rr;
        let rub = 1.0
            + 0.16 * noise(V(ac * 4.5, rr * 0.35, 3.0))
            + 0.14 * noise(V(ac * 11.0, rr * 0.9, 8.0))
            + 0.16 * noise(V(p[0] * 0.7, p[1] * 0.7, self.seed + 3.0))
            + 0.12 * noise(V(p[0] * 2.9, p[1] * 2.9, self.seed + 6.0))
            - 0.10 * smooth(0.35, 0.05, self.vein.at(p));
        l.kd = cv * (shade * rub * (1.0 - 0.12 * nm.min(1.0)));
        l.kt = (cv * ov).sqrt() * th;
        l.r1 = self.gloss + 0.10 * (1.0 - near);
        l.f0 = 0.028;
        if nm > 1.0 {
            l.film = Film::Thin { n: 1.56, nm: nm * (1.0 + 0.05 * noise(V(p[0] * 9.0, p[1] * 9.0, 2.0))), gain: 2.3 };
            l.r2 = 0.42;
            l.kd = l.kd * 0.6;
        }
    }
}
