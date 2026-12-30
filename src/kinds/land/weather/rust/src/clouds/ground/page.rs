use super::*;

pub struct Page {
    pub c: V,
    e: V,
    n: V,
    pub texel: f64,
    pub size: usize,
    r: f64,
    d: Vec<f32>,
    span: Vec<Vec<[f32; 8]>>,
}
const BL: [usize; 3] = [8, 32, 128];

impl Page {
    pub(crate) fn slopes(&mut self) {
        let n = self.size;
        let tx = self.texel as f32;
        let src = P(self.d.as_mut_ptr());
        let all: &[f32] = src.slice(0, n * n * K);
        let up = |c: &[f32]| -> f32 {
            let ti = c[8] * (c[7] - c[6]);
            let td = c[5] * (c[4] - c[3]);
            if ti + td < 0.05 {
                return f32::NAN;
            }
            let w = smooth(1.0, 6.0, ti);
            let di = c[7] - 0.3;
            if td < 0.5 {
                di
            } else if ti < 0.05 {
                c[4]
            } else {
                di * w + c[4].min(di) * (1.0 - w)
            }
        };
        let lo = |c: &[f32]| -> f32 {
            if c[2] > 0.0 {
                c[1]
            } else {
                c[0]
            }
        };
        par(n, |j| {
            if j == 0 || j + 1 >= n {
                return;
            }
            for i in 1..n - 1 {
                let o = (j * n + i) * K;
                let at = |a: usize| &all[a..a + K];
                let me = at(o);
                let (hl, hu) = (lo(me), up(me));
                let nb = [o - K, o + K, o - n * K, o + n * K];
                let g = |f: &dyn Fn(&[f32]) -> f32, h: f32| -> (f32, f32) {
                    let v = nb.map(|q| {
                        let x = f(at(q));
                        if x.is_nan() || h.is_nan() {
                            0.0
                        } else {
                            x - h
                        }
                    });
                    (
                        ((v[1] - v[0]) / (2.0 * tx)).clamp(-1.6, 1.6),
                        ((v[3] - v[2]) / (2.0 * tx)).clamp(-1.6, 1.6),
                    )
                };
                let a = if me[2] > 0.0 { g(&lo, hl) } else { (0.0, 0.0) };
                let b = g(&up, hu);
                let w = src.slice(o + 16, 4);
                w[0] = a.0;
                w[1] = a.1;
                w[2] = b.0;
                w[3] = b.1;
            }
        });
    }
    pub(crate) fn spread(&mut self) {
        let n = self.size;
        let mut has: Vec<u8> = (0..n * n)
            .map(|o| {
                let c = &self.d[o * K..];
                let mut b = 0;
                for (g, l) in LAY.into_iter().enumerate() {
                    if c[l + 2] > 0.0 {
                        b |= 1 << g
                    }
                }
                b
            })
            .collect();
        for _ in 0..3 {
            let old = has.clone();
            let (pd, ph) = (P(self.d.as_mut_ptr()), has.as_mut_ptr() as usize);
            let old = &old;
            par(n - 2, |j| {
                let j = j + 1;
                let all: &[f32] = pd.slice(0, n * n * K);
                for i in 1..n - 1 {
                    let o = j * n + i;
                    if old[o] == 15 {
                        continue;
                    }
                    for (g, l) in LAY.into_iter().enumerate() {
                        if old[o] >> g & 1 == 1 {
                            continue;
                        }
                        let (mut b, mut t, mut m) = (0f32, 0f32, 0f32);
                        for q in [o - 1, o + 1, o - n, o + n, o - n - 1, o - n + 1, o + n - 1, o + n + 1] {
                            if old[q] >> g & 1 == 1 {
                                b += all[q * K + l];
                                t += all[q * K + l + 1];
                                m += 1.0;
                            }
                        }
                        if m > 0.0 {
                            let w = pd.slice(o * K + l, 2);
                            w[0] = b / m;
                            w[1] = t / m;
                            unsafe { *(ph as *mut u8).add(o) |= 1 << g }
                        }
                    }
                }
            });
        }
    }
    pub(crate) fn bound(&mut self) {
        const NO: [f32; 8] = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9, 1e9, -1e9];
        let join = |a: &mut [f32; 8], b: &[f32; 8]| {
            for q in 0..4 {
                a[2 * q] = a[2 * q].min(b[2 * q]);
                a[2 * q + 1] = a[2 * q + 1].max(b[2 * q + 1]);
            }
        };
        let n = self.size;
        let mut fine: Vec<[f32; 8]> = vec![];
        let mut m0 = 0;
        self.span.clear();
        for (lv, bl) in BL.into_iter().enumerate() {
            let m = n / bl + 1;
            let mut a = vec![NO; m * m];
            if lv == 0 {
                for j in 0..n {
                    for i in 0..n {
                        let c = &self.d[(j * n + i) * K..];
                        let q = &mut a[j / bl * m + i / bl];
                        for (g, l) in LAY.into_iter().enumerate() {
                            if c[l + 2] > 0.0 {
                                q[2 * g] = q[2 * g].min(c[l]);
                                q[2 * g + 1] = q[2 * g + 1].max(c[l + 1]);
                            }
                        }
                        if c[11] > 0.5 {
                            q[2] = 0.0;
                            q[3] = q[3].max(c[3])
                        }
                    }
                }
            } else {
                let k = bl / BL[lv - 1];
                for j in 0..m0 {
                    for i in 0..m0 {
                        join(&mut a[j / k * m + i / k], &fine[j * m0 + i]);
                    }
                }
            }
            self.span.push(
                (0..m * m)
                    .map(|q| {
                        let (x, y) = (q % m, q / m);
                        let mut o = NO;
                        for v in y.saturating_sub(1)..(y + 2).min(m) {
                            for u in x.saturating_sub(1)..(x + 2).min(m) {
                                join(&mut o, &a[v * m + u]);
                            }
                        }
                        o
                    })
                    .collect(),
            );
            fine = a;
            m0 = m;
        }
    }

    pub(crate) fn pack(&mut self, kind: u32) {
        let n = self.size;
        let half = |x: f32| -> f32 {
            if x == 0.0 || !x.is_finite() {
                return 0.0;
            }
            let e = x.abs().log2().floor().max(-14.0);
            let q = (e - 10.0).exp2();
            (x / q).round() * q
        };
        let u8_ = |x: f32, lo: f32, hi: f32| -> f32 {
            (((x - lo) / (hi - lo)).clamp(0.0, 1.0) * 255.0).round() / 255.0 * (hi - lo) + lo
        };
        for o in 0..n * n {
            let c = &mut self.d[o * K..(o + 1) * K];
            for k in [0, 1, 3, 4] {
                c[k] = half(c[k])
            }
            let di = |k: i32| (hash((o % n) as i32, (o / n) as i32, k, 77) & 255) as f32 / 255.0 - 0.5;
            {
                let th = u8_(c[13] - c[12], 0.0, 2.55);
                c[12] = u8_(c[12] + di(1) * 0.039, 1.0, 11.0);
                c[13] = c[12] + th;
                let th = u8_(c[7] - c[6], 0.0, 6.4);
                c[7] = u8_(c[7] + di(2) * 0.068, 3.0, 20.4);
                c[6] = c[7] - th;
            }
            for l in LAY {
                let k = l + 2;
                if c[k] > 0.0 {
                    c[k] = u8_(c[k].sqrt().sqrt() + di(3 + l as i32) * 0.0175, 0.0, 4.47).powi(4).max(1e-6)
                }
            }
            for k in [10, 15, 22] {
                c[k] = u8_(c[k], 0.0, 1.0)
            }
            c[11] = u8_(c[11], 0.0, 75.0);
            for k in 16..20 {
                c[k] = u8_(c[k], -1.6, 1.6)
            }
            c[9] = if kind == 0 {
                0.42 + 0.58 * smooth(0.0, 0.1, c[22])
            } else {
                u8_(c[9] + di(9) * 0.0063, 0.0, 1.6)
            };
        }
    }
    pub fn axes(&self) -> (V, V) {
        (self.e, self.n)
    }
    pub fn raw(&self) -> (&[f32], &Vec<Vec<[f32; 8]>>) {
        (&self.d, &self.span)
    }
    #[inline]
    pub fn at(&self, d: V) -> Option<(f64, f64)> {
        let (x, y, z) = (dot(d, self.e), dot(d, self.n), dot(d, self.c));
        let s = (x * x + y * y).sqrt();
        if z < -0.2 {
            return None;
        }
        let k = if s < 1e-9 { 1.0 } else { s.atan2(z) / s } * self.r / self.texel;
        let h = self.size as f64 * 0.5;
        let (u, v) = (x * k + h - 0.5, y * k + h - 0.5);
        if u < 1.0 || v < 1.0 || u >= h * 2.0 - 2.0 || v >= h * 2.0 - 2.0 {
            None
        } else {
            Some((u, v))
        }
    }
    #[inline]
    pub fn read(&self, u: f64, v: f64) -> Col {
        let (i, j) = (u as usize, v as usize);
        let (fx, fy) = ((u - i as f64) as f32, (v - j as f64) as f32);
        let o = (j * self.size + i) * K;
        let (a, b) = (&self.d[o..o + 2 * K], &self.d[o + self.size * K..o + self.size * K + 2 * K]);
        let (w0, w1, w2, w3) = ((1.0 - fx) * (1.0 - fy), fx * (1.0 - fy), (1.0 - fx) * fy, fx * fy);
        let mut c = [0f32; K];
        for k in 0..K {
            c[k] = a[k] * w0 + a[k + K] * w1 + b[k] * w2 + b[k + K] * w3;
        }
        c
    }
}

impl Sky {
    pub fn load_page(&mut self, c: V, half: f64, size: usize, d: Vec<f32>) {
        let (e, n) = frame(c);
        let mut p = Page {
            c,
            e,
            n,
            texel: 2.0 * half / size as f64,
            size,
            r: self.r,
            d,
            span: vec![],
        };
        p.spread();
        p.slopes();
        if self.packed {
            p.pack(self.kind);
        }
        p.bound();
        self.pages.push(p);
        self.pages.sort_by(|a, b| a.texel.total_cmp(&b.texel));
    }

    pub fn add_page(&mut self, c: V, half: f64, size: usize) {
        let (e, n) = frame(c);
        let mut p = Page {
            c,
            e,
            n,
            texel: 2.0 * half / size as f64,
            size,
            r: self.r,
            d: vec![0f32; size * size * K],
            span: vec![],
        };
        let out = P(p.d.as_mut_ptr());
        let h = size as f64 * 0.5;
        let me = &*self;
        let tx = p.texel;
        par(size, |j| {
            let row = out.slice(j * size * K, size * K);
            let mut f = [0f32; C];
            for i in 0..size {
                let (x, y) = ((i as f64 + 0.5 - h) * tx / me.r, (j as f64 + 0.5 - h) * tx / me.r);
                let t = (x * x + y * y).sqrt();
                if t > 1.75 {
                    continue;
                }
                let k = if t < 1e-12 { 1.0 } else { t.sin() / t };
                let d = add(add([c[0] * t.cos(), c[1] * t.cos(), c[2] * t.cos()], e, x * k), n, y * k);
                me.fine.read(d, &mut f);
                row[i * K..(i + 1) * K].copy_from_slice(&me.column(d, tx, &f));
            }
        });
        p.spread();
        p.slopes();
        if self.packed {
            p.pack(self.kind)
        }
        p.bound();
        self.pages.push(p);
        self.pages.sort_by(|a, b| a.texel.total_cmp(&b.texel));
    }

    pub fn clear(&self, d: V, z: f32, am: f64) -> Option<f64> {
        let w = if self.vox.is_empty() { 1e9 } else { self.way(sc(d, self.r + z as f64)) };
        if w <= 0.0 {
            return None;
        }
        self.clear_(d, z, am).map(|x| x.min(w))
    }
    pub fn face(&self, d: V, sx: f32, sy: f32) -> V {
        for p in &self.pages {
            if p.at(d).is_some() {
                let (e, n) = p.axes();
                return unit(add(add(d, e, -sx as f64), n, -sy as f64));
            }
        }
        d
    }
    fn clear_(&self, d: V, z: f32, am: f64) -> Option<f64> {
        for p in &self.pages {
            if let Some((u, v)) = p.at(d) {
                let h = p.size as f64 * 0.5;
                let e = (u - h).abs().max((v - h).abs()) / h;
                if e > 0.85 {
                    continue;
                }
                let mut best = 0f64;
                for (lv, bl) in BL.into_iter().enumerate() {
                    let m = p.size / bl + 1;
                    let q = &p.span[lv][v as usize / bl * m + u as usize / bl];
                    let mut g = 1e6f32;
                    for k in 0..4 {
                        let (b, t) = (q[2 * k] - if k == 2 { 1.15 } else { 0.45 }, q[2 * k + 1] + 1.05);
                        if t < b {
                            continue;
                        }
                        g = g.min(if z > t {
                            z - t
                        } else if z < b {
                            b - z
                        } else {
                            -1.0
                        });
                    }
                    if g <= 0.0 {
                        break;
                    }
                    best = best.max((p.texel * bl as f64).min(g as f64 / am));
                }
                return if best > 0.0 { Some(best) } else { None };
            }
        }
        None
    }
    #[inline]
    pub fn read(&self, d: V) -> (Col, f64) {
        let mut got: Option<(Col, f64, f32)> = None;
        for p in &self.pages {
            if let Some((u, v)) = p.at(d) {
                let c = p.read(u, v);
                if let Some((a, t, w)) = got {
                    let mut o = a;
                    for k in 0..K {
                        o[k] = mix(c[k], a[k], w);
                    }
                    return (o, mix(p.texel as f32, t as f32, w) as f64);
                }
                let h = p.size as f64 * 0.5;
                let e = (1.0 - ((u - h).abs().max((v - h).abs())) / h) as f32;
                if e > 0.12 {
                    return (c, p.texel);
                }
                got = Some((c, p.texel, smooth(0.0, 0.12, e)));
            }
        }
        match got {
            Some((c, t, _)) => (c, t),
            None => ([0.0; K], 1e9),
        }
    }
}
