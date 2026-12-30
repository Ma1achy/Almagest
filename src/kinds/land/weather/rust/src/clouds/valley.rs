// source: cloud/planet-clouds-4 relief.rs; km
use crate::{
    math::*,
    noise::*,
    weather::{add, dot, frame, unit, V},
};

pub struct Relief {
    pub c: V,
    pub e: V,
    pub n: V,
    pub r: f64,
    pub half: f64,
    pub nx: usize,
    pub cell: f64,
    pub h: Vec<f32>,
    pub mat: Vec<[f32; 3]>,
    pub top: Vec<Vec<f32>>,
    pub hi: f32,
    pub shade: Vec<f32>,
    pub lee: Vec<[f32; 3]>,
    pub blow: [f32; 2],
    pub damp: f32,
}

// source: Barnes et al. 2014 priority-flood drainage order
fn flood(h: &[f32], n: usize, out: &[bool]) -> (Vec<u32>, Vec<u32>) {
    use std::{cmp::Reverse, collections::BinaryHeap};
    let mut to = vec![u32::MAX; n * n];
    let mut order = Vec::with_capacity(n * n);
    let mut q = BinaryHeap::new();
    let key = |x: f32| ((x.max(-20.0) + 20.0) * 1e8) as i64;
    let mut lake = vec![false; n * n];
    let mut seen = vec![false; n * n];
    for j in 0..n {
        for i in 0..n {
            let o = j * n + i;
            if out[o] {
                q.push(Reverse((key(h[o]), o as u32)));
                seen[o] = true;
                to[o] = o as u32;
            }
        }
    }
    while let Some(Reverse((k, o))) = q.pop() {
        order.push(o);
        if k > key(h[o as usize]) {
            lake[o as usize] = true;
        }
        let (i, j) = (o as i32 % n as i32, o as i32 / n as i32);
        for (a, b) in [(1, 0), (0, 1), (-1, 0), (0, -1), (1, 1), (-1, 1), (1, -1), (-1, -1)] {
            let (x, y) = (i + a, j + b);
            if x < 0 || y < 0 || x >= n as i32 || y >= n as i32 {
                continue;
            }
            let p = (y * n as i32 + x) as usize;
            if seen[p] {
                continue;
            }
            seen[p] = true;
            to[p] = o;
            q.push(Reverse((key(h[p]).max(k + 1), p as u32)));
        }
    }
    for o in 0..n * n {
        if to[o] == o as u32 || lake[o] {
            continue;
        }
        let (i, j) = (o as i32 % n as i32, o as i32 / n as i32);
        let mut best = 0f32;
        for (a, b) in [(1, 0), (0, 1), (-1, 0), (0, -1), (1, 1), (-1, 1), (1, -1), (-1, -1)] {
            let (x, y) = (i + a, j + b);
            if x < 0 || y < 0 || x >= n as i32 || y >= n as i32 {
                continue;
            }
            let p = (y * n as i32 + x) as usize;
            let s = (h[o] - h[p]) / ((a * a + b * b) as f32).sqrt();
            if s > best {
                best = s;
                to[o] = p as u32;
            }
        }
    }
    (order, to)
}

pub fn carve(h: &mut [f32], n: usize, cell: f64, k: f32) -> Vec<f32> {
    let src = h.to_vec();
    let blur = |a: &[f32], r: usize| -> Vec<f32> {
        let mut a = a.to_vec();
        for _ in 0..2 {
            let mut b = vec![0f32; n * n];
            for j in 0..n {
                let mut s = 0f64;
                let g = |i: i64| a[j * n + i.clamp(0, n as i64 - 1) as usize] as f64;
                for i in -(r as i64)..=r as i64 {
                    s += g(i);
                }
                for i in 0..n as i64 {
                    b[j * n + i as usize] = (s / (2 * r + 1) as f64) as f32;
                    s += g(i + r as i64 + 1) - g(i - r as i64);
                }
            }
            for i in 0..n {
                let mut s = 0f64;
                let g = |j: i64| b[j.clamp(0, n as i64 - 1) as usize * n + i] as f64;
                for j in -(r as i64)..=r as i64 {
                    s += g(j);
                }
                for j in 0..n as i64 {
                    a[j as usize * n + i] = (s / (2 * r + 1) as f64) as f32;
                    s += g(j + r as i64 + 1) - g(j - r as i64);
                }
            }
        }
        a
    };
    let land: Vec<f32> = src.iter().map(|x| x.max(0.0)).collect();
    let up = blur(&land, (2.5 / cell) as usize + 1);
    let q = |v: &[f32], p: f32| {
        let mut a: Vec<f32> = v.iter().step_by(7).cloned().filter(|x| *x > 0.0).collect();
        a.sort_by(f32::total_cmp);
        if a.is_empty() {
            0.0
        } else {
            a[((a.len() - 1) as f32 * p) as usize]
        }
    };
    let (lo, hi) = (q(&up, 0.02), q(&up, 0.98).max(0.05));
    let range = q(&land, 0.97) - if src.iter().any(|x| *x <= 0.0) { 0.0 } else { q(&land, 0.03) };
    let rise: Vec<f32> = up
        .iter()
        .map(|&x| 0.35 + 0.65 * ((x - lo) / (hi - lo).max(0.02)).clamp(0.0, 1.2))
        .collect();
    let sea: Vec<bool> = src.iter().map(|x| *x <= 0.0).collect();
    for o in 0..n * n {
        h[o] = if sea[o] { src[o] } else { 0.02 + 0.10 * land[o] / hi.max(0.1) };
    }
    let mut area = vec![1f32; n * n];
    let mut rim: Vec<f32> = (0..n)
        .flat_map(|i| [up[i], up[(n - 1) * n + i], up[i * n], up[i * n + n - 1]])
        .collect();
    rim.sort_by(f32::total_cmp);
    let cut = rim[rim.len() * 3 / 10];
    let coast = sea.iter().any(|x| *x);
    let out: Vec<bool> = (0..n * n)
        .map(|o| {
            let (i, j) = (o % n, o / n);
            sea[o] || (!coast && (i == 0 || j == 0 || i == n - 1 || j == n - 1) && up[o] <= cut)
        })
        .collect();
    for _ in 0..(150.0 * k) as usize {
        let (order, to) = flood(h, n, &out);
        area.fill(1.0);
        for &o in order.iter().rev() {
            let t = to[o as usize];
            if t != o {
                let a = area[o as usize];
                area[t as usize] += a;
            }
        }
        for &o in &order {
            let o = o as usize;
            let t = to[o] as usize;
            if t == o || sea[o] {
                continue;
            }
            let e = (o as i64 - t as i64).unsigned_abs() as usize;
            let diag = if e == 1 || e == n { 1.0 } else { 1.4142 };
            let f = 0.055 * (area[o] * (cell * cell) as f32).powf(0.45) / (cell as f32 * diag);
            h[o] = (h[o] + 0.020 * rise[o] + f * h[t].max(0.0)) / (1.0 + f);
        }
        let s = h.to_vec();
        let c = cell as f32;
        for j in 1..n - 1 {
            for i in 1..n - 1 {
                let o = j * n + i;
                if sea[o] {
                    continue;
                }
                let mut d = 0f32;
                for p in [o - 1, o + 1, o - n, o + n] {
                    let g = s[p].max(0.0) - s[o];
                    let st = (g / c).abs();
                    d += g * (0.022 + 0.20 * smooth(0.6, 1.1, st));
                }
                h[o] += d;
            }
        }
    }
    let top = q(h, 0.97).max(0.01);
    for o in 0..n * n {
        if !sea[o] {
            h[o] = (h[o] * range / top).max(0.002);
        }
    }
    area
}

impl Relief {
    pub fn from_patch(d: &[f32], c: V, half: f64, n: usize, r: f64, datum: f32, k: f32) -> Relief {
        let mut h: Vec<f32> = (0..n * n)
            .map(|o| {
                let x = d[o * 5] * 1e-3;
                if x > 0.0 {
                    (x - datum).max(0.004)
                } else {
                    x
                }
            })
            .collect();
        let mat: Vec<[f32; 3]> = (0..n * n).map(|o| [d[o * 5 + 2], d[o * 5 + 4], 0.0]).collect();
        for _ in 0..2 {
            let s = h.clone();
            for j in 1..n - 1 {
                for i in 1..n - 1 {
                    let o = j * n + i;
                    if s[o] <= 0.0 {
                        continue;
                    }
                    let m = 0.25 * (s[o - 1] + s[o + 1] + s[o - n] + s[o + n]);
                    h[o] = mix(s[o], m, 0.35);
                    if h[o] <= 0.0 {
                        h[o] = 0.001;
                    }
                }
            }
        }
        Relief::from(h, mat, c, half, n, r, k)
    }

    pub fn from(mut h: Vec<f32>, mut mat: Vec<[f32; 3]>, c: V, half: f64, n: usize, r: f64, k: f32) -> Relief {
        let cell = 2.0 * half / n as f64;
        if k > 0.0 {
            let a = carve(&mut h, n, cell, k);
            for o in 0..n * n {
                mat[o][2] = a[o].log10();
            }
        }
        let (e, nn) = frame(c);
        let mut t = Relief {
            c,
            e,
            n: nn,
            r,
            half,
            nx: n,
            cell,
            h,
            mat,
            top: vec![],
            hi: 0.0,
            shade: vec![],
            lee: vec![],
            blow: [1.0, 0.0],
            damp: -1.0,
        };
        t.hi = t.h.iter().fold(0f32, |a, &b| a.max(b)) + 0.03;
        let mut a = t.h.clone();
        let mut m = n;
        for _ in 0..7 {
            let q = m.div_ceil(2);
            let mut b = vec![-9f32; q * q];
            for j in 0..m {
                for i in 0..m {
                    let o = &mut b[j / 2 * q + i / 2];
                    *o = o.max(a[j * m + i]);
                }
            }
            t.top.push(
                (0..q * q)
                    .map(|o| {
                        let (x, y) = (o % q, o / q);
                        let mut v = -9f32;
                        for j in y.saturating_sub(1)..(y + 2).min(q) {
                            for i in x.saturating_sub(1)..(x + 2).min(q) {
                                v = v.max(b[j * q + i]);
                            }
                        }
                        v
                    })
                    .collect(),
            );
            a = b;
            m = q;
        }
        t
    }

    #[inline]
    pub fn uv(&self, d: V) -> Option<(f64, f64)> {
        let (x, y, z) = (dot(d, self.e), dot(d, self.n), dot(d, self.c));
        if z < 0.9 {
            return None;
        }
        let s = (x * x + y * y).sqrt();
        let k = if s < 1e-9 { 1.0 } else { s.atan2(z) / s } * self.r / self.cell;
        let h = self.nx as f64 * 0.5;
        let (u, v) = (x * k + h - 0.5, y * k + h - 0.5);
        if u < 2.0 || v < 2.0 || u >= h * 2.0 - 3.0 || v >= h * 2.0 - 3.0 {
            None
        } else {
            Some((u, v))
        }
    }

    pub fn dir(&self, i: f64, j: f64) -> V {
        let h = self.nx as f64 * 0.5;
        let (x, y) = ((i + 0.5 - h) * self.cell / self.r, (j + 0.5 - h) * self.cell / self.r);
        let t = (x * x + y * y).sqrt().max(1e-12);
        let k = t.sin() / t;
        unit(add(add(sc(self.c, t.cos()), self.e, x * k), self.n, y * k))
    }

    #[inline]
    pub fn at(&self, u: f64, v: f64) -> (f32, f32, f32) {
        let (i, j) = ((u + 0.5).floor(), (v + 0.5).floor());
        let (x, y) = ((u - i) as f32, (v - j) as f32);
        let w = |t: f32| [0.5 * (0.5 - t) * (0.5 - t), 0.75 - t * t, 0.5 * (0.5 + t) * (0.5 + t)];
        let g = |t: f32| [t - 0.5, -2.0 * t, t + 0.5];
        let (wx, wy, gx, gy) = (w(x), w(y), g(x), g(y));
        let (mut z, mut a, mut b) = (0f32, 0f32, 0f32);
        for q in 0..3 {
            let o = (j as usize + q - 1) * self.nx + i as usize - 1;
            let r = &self.h[o..o + 3];
            let s = r[0] * wx[0] + r[1] * wx[1] + r[2] * wx[2];
            z += wy[q] * s;
            b += gy[q] * s;
            a += wy[q] * (r[0] * gx[0] + r[1] * gx[1] + r[2] * gx[2]);
        }
        let c = self.cell as f32;
        (z, a / c, b / c)
    }

    #[inline]
    pub fn edge(&self, u: f64, v: f64) -> f32 {
        let h = self.nx as f64 * 0.5;
        let e = (1.0 - (u - h).abs().max((v - h).abs()) / h) as f32;
        smooth(0.0, 0.22, e)
    }

    #[inline]
    pub fn z(&self, d: V) -> f32 {
        match self.uv(d) {
            Some((u, v)) => {
                let z = self.at(u, v).0;
                if z > 0.0 {
                    z * self.edge(u, v)
                } else {
                    z
                }
            }
            None => 0.0,
        }
    }

    pub fn rough(&self, p: V, slope: f32, foot: f64) -> f32 {
        let a = (0.10 + 0.9 * smooth(0.10, 0.6, slope)) * self.cell as f32 * 0.16;
        let (x, _) = fbm(p, self.cell * 2.2, 0.002, foot, 0.85, 991);
        a * x
    }

    pub fn ground(&self, d: V, foot: f64) -> Option<(f32, V, f32, [f32; 3])> {
        let (u, v) = self.uv(d)?;
        let k = self.edge(u, v);
        let (z, a, b) = self.at(u, v);
        let s = (a * a + b * b).sqrt();
        let p = sc(d, self.r);
        let (e, n) = (self.e, self.n);
        let h = foot.max(0.001) * 1.5;
        let r0 = self.rough(p, s, foot);
        let ra = self.rough(add(p, e, h), s, foot);
        let rb = self.rough(add(p, n, h), s, foot);
        let nn = unit(add(
            add(d, e, -((a * k) as f64 + (ra - r0) as f64 / h)),
            n,
            -((b * k) as f64 + (rb - r0) as f64 / h),
        ));
        let o = v as usize * self.nx + u as usize;
        Some(((z + r0) * k, nn, s, self.mat[o]))
    }

    pub fn hit(&self, o: V, d: V, t0: f64, t1: f64, px: f64) -> Option<f64> {
        let mut t = t0;
        let mut last = t0;
        for _ in 0..900 {
            if t >= t1 {
                return None;
            }
            let p = add(o, d, t);
            let rr = dot(p, p).sqrt();
            let z = (rr - self.r) as f32;
            if z < -0.05 {
                return None;
            }
            let up = sc(p, 1.0 / rr);
            let am = -dot(up, d);
            if z > self.hi {
                if am <= 0.0 {
                    return None;
                }
                t += ((z - self.hi) as f64 / am.max(0.02)).max(0.02).min(5.0);
                last = t;
                continue;
            }
            let Some((u, v)) = self.uv(up) else {
                t += 0.4 + 0.01 * t;
                last = t;
                continue;
            };
            let fine = (px * t).max(0.004);
            let mut go = 0f64;
            for (l, m) in self.top.iter().enumerate() {
                let q = 2usize << l;
                let w = {
                    let mut a = self.nx;
                    for _ in 0..=l {
                        a = a.div_ceil(2);
                    }
                    a
                };
                let h = m[v as usize / q * w + u as usize / q];
                if z > h + 0.03 {
                    go = go.max(
                        (self.cell * q as f64).min(if am > 0.0 { ((z - h) as f64 / am).max(0.0) } else { 1e9 }),
                    );
                } else {
                    break;
                }
            }
            if go > 0.0 {
                t += go.max(fine);
                last = t;
                continue;
            }
            let (h, a, b) = self.at(u, v);
            let k = self.edge(u, v);
            let h = if h > 0.0 { h * k } else { 0.0 };
            let gap = z
                - h
                - if h > 0.0 && fine < self.cell {
                    self.rough(sc(up, self.r), (a * a + b * b).sqrt(), fine * 2.0) * k
                } else {
                    0.0
                };
            if gap <= 0.0 {
                let (mut x, mut y) = (last, t);
                for _ in 0..9 {
                    let m = 0.5 * (x + y);
                    let p = add(o, d, m);
                    let rr = dot(p, p).sqrt();
                    let up = sc(p, 1.0 / rr);
                    let g = match self.uv(up) {
                        Some((u, v)) => {
                            let (h, a, b) = self.at(u, v);
                            if h > 0.0 {
                                let k = self.edge(u, v);
                                h * k
                                    + if fine < self.cell {
                                        self.rough(sc(up, self.r), (a * a + b * b).sqrt(), fine * 2.0) * k
                                    } else {
                                        0.0
                                    }
                            } else {
                                0.0
                            }
                        }
                        None => 0.0,
                    };
                    if (rr - self.r) as f32 <= g {
                        y = m;
                    } else {
                        x = m;
                    }
                }
                return Some(y);
            }
            last = t;
            t += (0.45 * gap as f64).max(fine * 0.7).min(self.cell * 1.5);
        }
        None
    }

    // source: trapped linear lee wave, stability N = 0.012 /s
    pub fn wave(&mut self, wind: [f32; 2]) {
        let u = (wind[0] * wind[0] + wind[1] * wind[1]).sqrt().max(1.0);
        let (wx, wy) = (wind[0] / u, wind[1] / u);
        self.blow = [wx, wy];
        let lam = (6.2832 * u / 0.012 * 1e-3).clamp(3.0, 26.0);
        let k = 6.2832 / lam;
        let n = self.nx;
        let q = 4usize;
        let m = n / q;
        let dc = (self.cell * q as f64) as f32;
        let mut c = vec![0f32; m * m];
        for j in 0..m {
            for i in 0..m {
                let mut s = 0.0;
                for b in 0..q {
                    for a in 0..q {
                        s += self.h[(j * q + b) * n + i * q + a].max(0.0);
                    }
                }
                c[j * m + i] = s / (q * q) as f32;
            }
        }
        let at = |x: f32, y: f32| -> f32 {
            let (x, y) = (x.clamp(0.0, m as f32 - 1.01), y.clamp(0.0, m as f32 - 1.01));
            let (i, j) = (x as usize, y as usize);
            let (a, b) = (x - i as f32, y - j as f32);
            let o = j * m + i;
            (c[o] * (1.0 - a) + c[o + 1] * a) * (1.0 - b) + (c[o + m] * (1.0 - a) + c[o + m + 1] * a) * b
        };
        let mut v = vec![0f32; m * m];
        let mut cap = vec![0f32; m * m];
        let (pv, pc) = (P(v.as_mut_ptr()), P(cap.as_mut_ptr()));
        par(m, |j| {
            let row = pv.slice(j * m, m);
            let ro = pc.slice(j * m, m);
            for i in 0..m {
                let (x, y) = (i as f32, j as f32);
                let ds = lam / 26.0;
                let mut s = 0.0;
                let mut a = 0f32;
                while s < 3.2 * lam {
                    let mut dh = 0.0;
                    for l in [-1.0f32, 0.0, 1.0] {
                        let o = l * 0.16 * lam;
                        let p = |s: f32| at(x - (wx * s + wy * o) / dc, y - (wy * s - wx * o) / dc);
                        dh += (p(s) - p(s + ds)) / 3.0;
                    }
                    a += dh * (k * s).cos() * (-s / (1.5 * lam)).exp();
                    s += ds;
                }
                row[i] = -a;
                let mut t = 0f32;
                for q in 0..9 {
                    let s = 0.35 * q as f32;
                    t = t.max(at(x - wx * s / dc, y - wy * s / dc) - 0.05 * s - 0.03 * s * s);
                }
                ro[i] = t;
            }
        });
        let mut wide = c.clone();
        let r = ((12.0 / dc) as usize).max(1);
        for _ in 0..2 {
            let s = wide.clone();
            let mut b = vec![0f32; m * m];
            for j in 0..m {
                for i in 0..m {
                    let (a, z) = (i.saturating_sub(r), (i + r).min(m - 1));
                    b[j * m + i] = (a..=z).map(|x| s[j * m + x]).sum::<f32>() / (z - a + 1) as f32;
                }
            }
            for j in 0..m {
                for i in 0..m {
                    let (a, z) = (j.saturating_sub(r), (j + r).min(m - 1));
                    wide[j * m + i] = (a..=z).map(|y| b[y * m + i]).sum::<f32>() / (z - a + 1) as f32;
                }
            }
        }
        self.lee = (0..n * n)
            .map(|o| {
                let (x, y) = (((o % n) as f32 + 0.5) / q as f32 - 0.5, ((o / n) as f32 + 0.5) / q as f32 - 0.5);
                let g = |c: &[f32]| {
                    let (x, y) = (x.clamp(0.0, m as f32 - 1.01), y.clamp(0.0, m as f32 - 1.01));
                    let (i, j) = (x as usize, y as usize);
                    let (a, b) = (x - i as f32, y - j as f32);
                    let o = j * m + i;
                    (c[o] * (1.0 - a) + c[o + 1] * a) * (1.0 - b)
                        + (c[o + m] * (1.0 - a) + c[o + m + 1] * a) * b
                };
                [g(&v), g(&cap), g(&wide)]
            })
            .collect();
    }

    #[inline]
    pub fn lift(&self, d: V) -> [f32; 3] {
        if self.lee.is_empty() {
            return [0.0; 3];
        }
        match self.uv(d) {
            Some((u, v)) => {
                let h = self.nx as f64 * 0.5;
                let e = smooth(0.0, 0.35, (1.0 - (u - h).abs().max((v - h).abs()) / h) as f32);
                let a = self.lee[v as usize * self.nx + u as usize];
                [a[0] * e, a[1], a[2]]
            }
            None => [0.0; 3],
        }
    }

    pub fn cast(&mut self, s: V) {
        let n = self.nx;
        let mut v = vec![-9f32; n * n];
        let out = P(v.as_mut_ptr());
        let me = &*self;
        par(n, |j| {
            let row = out.slice(j * n, n);
            for i in 0..n {
                let d = me.dir(i as f64, j as f64);
                let p = sc(d, me.r);
                let el = dot(d, s).max(-0.05);
                let tn = el / (1.0 - el * el).sqrt();
                let flat = unit(add(s, d, -el));
                let mut t = me.cell;
                let mut b = -9f32;
                while t < 90.0 {
                    let drop = t * tn + t * t / (2.0 * me.r);
                    if me.hi as f64 - drop < b as f64 {
                        break;
                    }
                    let q = unit(add(p, flat, t));
                    let Some((x, y)) = me.uv(q) else { break };
                    let o = y as usize * n + x as usize;
                    b = b.max((me.h[o].max(0.0) * me.edge(x, y)) - drop as f32);
                    t += (me.cell * 0.9).max(0.012 * t);
                }
                row[i] = b;
            }
        });
        self.shade = v;
    }

    #[inline]
    pub fn lit(&self, p: V) -> f32 {
        if self.shade.is_empty() {
            return 1.0;
        }
        let rr = dot(p, p).sqrt();
        let z = (rr - self.r) as f32;
        let Some((u, v)) = self.uv(sc(p, 1.0 / rr)) else { return 1.0 };
        let (i, j) = (u as usize, v as usize);
        let (x, y) = ((u - i as f64) as f32, (v - j as f64) as f32);
        let o = j * self.nx + i;
        let a = &self.shade;
        let h = (a[o] * (1.0 - x) + a[o + 1] * x) * (1.0 - y)
            + (a[o + self.nx] * (1.0 - x) + a[o + self.nx + 1] * x) * y;
        smooth(-0.012, 0.030, z - h)
    }

    pub fn sunlit(&self, p: V, s: V) -> f32 {
        let mut t = 0.03;
        let mut m = 1f32;
        for _ in 0..70 {
            let q = add(p, s, t);
            let rr = dot(q, q).sqrt();
            let z = (rr - self.r) as f32;
            if z > self.hi {
                break;
            }
            let Some((u, v)) = self.uv(sc(q, 1.0 / rr)) else { break };
            let g = z - self.at(u, v).0 * self.edge(u, v);
            m = m.min(smooth(-0.006, 0.006, g / t as f32));
            if m <= 0.0 {
                return 0.0;
            }
            t += (0.6 * g.max(0.0) as f64).max(self.cell * 0.4);
        }
        m
    }
}
