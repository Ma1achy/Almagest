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

#[path = "bands.rs"]
mod bands;
pub use bands::Bands;
const SPREAD: usize = 3;
const NO: [f32; 8] = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9, 1e9, -1e9];

fn empty_bounds(n: usize) -> Vec<[f32; 8]> {
    vec![NO; (n / BL[0] + 1).pow(2)]
}

fn include_rows(bounds: &mut [[f32; 8]], n: usize, first: usize, rows: &[f32]) {
    let bl = BL[0];
    let m = n / bl + 1;
    for (j, row) in rows.chunks_exact(n * K).enumerate() {
        for (i, c) in row.chunks_exact(K).enumerate() {
            let q = &mut bounds[(first + j) / bl * m + i / bl];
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
}

impl Page {
    fn slopes(&mut self, output: &std::ops::Range<usize>) {
        let n = self.size;
        let tx = self.texel as f32;
        let rows = self.d.len() / (n * K);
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
        for j in output.start.max(1)..output.end.min(rows - 1) {
            for i in 1..n - 1 {
                let o = (j * n + i) * K;
                let at = |a: usize| &self.d[a..a + K];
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
                let w = &mut self.d[o + 16..o + 20];
                w[0] = a.0;
                w[1] = a.1;
                w[2] = b.0;
                w[3] = b.1;
            }
        }
    }
    fn spread(&mut self, output: &std::ops::Range<usize>) {
        let n = self.size;
        let rows = self.d.len() / (n * K);
        let mut has: Vec<u8> = (0..n * rows)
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
        for margin in (1..=SPREAD).rev() {
            let old = has.clone();
            for j in output.start.saturating_sub(margin).max(1)..(output.end + margin).min(rows - 1) {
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
                                b += self.d[q * K + l];
                                t += self.d[q * K + l + 1];
                                m += 1.0;
                            }
                        }
                        if m > 0.0 {
                            self.d[o * K + l] = b / m;
                            self.d[o * K + l + 1] = t / m;
                            has[o] |= 1 << g;
                        }
                    }
                }
            }
        }
    }
    fn bound(n: usize, mut fine: Vec<[f32; 8]>) -> Vec<Vec<[f32; 8]>> {
        let join = |a: &mut [f32; 8], b: &[f32; 8]| {
            for q in 0..4 {
                a[2 * q] = a[2 * q].min(b[2 * q]);
                a[2 * q + 1] = a[2 * q + 1].max(b[2 * q + 1]);
            }
        };
        let mut m0 = 0;
        let mut span = Vec::new();
        for (lv, bl) in BL.into_iter().enumerate() {
            let m = n / bl + 1;
            if lv > 0 {
                let mut a = vec![NO; m * m];
                let k = bl / BL[lv - 1];
                for j in 0..m0 {
                    for i in 0..m0 {
                        join(&mut a[j / k * m + i / k], &fine[j * m0 + i]);
                    }
                }
                fine = a;
            }
            span.push(
                (0..m * m)
                    .map(|q| {
                        let (x, y) = (q % m, q / m);
                        let mut o = NO;
                        for v in y.saturating_sub(1)..(y + 2).min(m) {
                            for u in x.saturating_sub(1)..(x + 2).min(m) {
                                join(&mut o, &fine[v * m + u]);
                            }
                        }
                        o
                    })
                    .collect(),
            );
            m0 = m;
        }
        span
    }

    fn pack(&mut self, kind: u32, first: usize, rows: std::ops::Range<usize>) {
        let n = self.size;
        let u8_ = |x: f32, lo: f32, hi: f32| -> f32 {
            quantize::byte(x, lo, hi) / 255.0 * (hi - lo) + lo
        };
        for (o, c) in self.d[rows].chunks_exact_mut(K).enumerate() {
            for k in [0, 1, 3, 4] {
                c[k] = quantize::rounded(c[k])
            }
            let di = |k: i32| (hash((o % n) as i32, (first + o / n) as i32, k, 77) & 255) as f32 / 255.0 - 0.5;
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
    pub fn spans(&self) -> Vec<f32> {
        self.span.iter().flatten().flatten().copied().collect()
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

impl Page {
    fn new(c: V, r: f64, half: f64, size: usize) -> Self {
        let (e, n) = frame(c);
        Self { c, e, n, texel: 2.0 * half / size as f64, size, r, d: vec![], span: vec![] }
    }

    fn prepare(&mut self, sky: &Sky, first: usize, rows: std::ops::Range<usize>) {
        let stride = self.size * K;
        let output = rows.start / stride..rows.end / stride;
        self.spread(&output);
        self.slopes(&output);
        if sky.packed {
            self.pack(sky.kind, first, rows);
        }
    }
}

impl Sky {
    pub fn load_page(&mut self, c: V, half: f64, size: usize, d: Vec<f32>) {
        let mut p = Page::new(c, self.r, half, size);
        p.d = d;
        p.prepare(self, 0, 0..p.d.len());
        self.hold(p);
    }

    fn hold(&mut self, mut p: Page) {
        let mut bounds = empty_bounds(p.size);
        include_rows(&mut bounds, p.size, 0, &p.d);
        p.span = Page::bound(p.size, bounds);
        self.pages.push(p);
        self.pages.sort_by(|a, b| a.texel.total_cmp(&b.texel));
    }

    // A page that other hands have laid and packed
    pub fn take_page(&mut self, c: V, half: f64, size: usize, columns: Vec<f32>) {
        self.hold(Page { d: columns, ..Page::new(c, self.r, half, size) });
    }

    pub fn add_page(&mut self, c: V, half: f64, size: usize, cut_km: f64) {
        let mut columns = vec![0f32; size * size * K];
        Footprint::new(c, self.r, half, size).cut_at(cut_km).lay(self, 0, &mut columns);
        self.load_page(c, half, size, columns);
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
