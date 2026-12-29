//! Transforms of volumes, lengths of twos, threes and fives. Stands in for scipy.fft: same sums, no scale on the way there, 1/n on the way back.
use std::f64::consts::TAU;

/// The next length at or over n that has no other factors.
pub fn fast_len(n: usize) -> usize {
    let mut m = n.max(1);
    loop {
        let mut q = m;
        for p in [2, 3, 5] { while q % p == 0 { q /= p; } }
        if q == 1 { return m; }
        m += 1;
    }
}

/// How many lines are taken together.
const B: usize = 16;

struct Pass { p: usize, m: usize, s: usize, w: Vec<[f32; 2]> }
pub struct Plan { n: usize, passes: Vec<Pass> }

impl Plan {
    pub fn new(n: usize) -> Plan {
        let (mut left, mut s, mut passes) = (n, 1, vec![]);
        while left > 1 {
            let p = if left % 4 == 0 { 4 } else if left % 2 == 0 { 2 } else if left % 3 == 0 { 3 } else { 5 };
            let m = left / p;
            let mut w = Vec::with_capacity(m * (p - 1));
            for a in 0..m { for q in 1..p { let t = -TAU * (a * q) as f64 / left as f64; w.push([t.cos() as f32, t.sin() as f32]); } }
            passes.push(Pass { p, m, s, w });
            left = m; s *= p;
        }
        Plan { n, passes }
    }
    /// `x` holds n rows of B numbers; `y` is room. True when the answer lies in `y`.
    fn run(&self, xr: &mut [f32], xi: &mut [f32], yr: &mut [f32], yi: &mut [f32]) -> bool {
        let mut flip = false;
        for q in &self.passes {
            if flip { step(q, yr, yi, xr, xi) } else { step(q, xr, xi, yr, yi) }
            flip = !flip;
        }
        flip
    }
}

#[inline(always)]
fn put(yr: &mut [f32], yi: &mut [f32], i: usize, r: f32, m: f32, w: [f32; 2]) { yr[i] = r * w[0] - m * w[1]; yi[i] = r * w[1] + m * w[0]; }

fn step(q: &Pass, xr: &[f32], xi: &[f32], yr: &mut [f32], yi: &mut [f32]) {
    let (p, m, s) = (q.p, q.m, q.s * B);
    for a in 0..m {
        let w = &q.w[a * (p - 1)..(a + 1) * (p - 1)];
        let (ir, ii): (Vec<&[f32]>, Vec<&[f32]>) = (0..p).map(|k| { let o = s * (a + m * k); (&xr[o..o + s], &xi[o..o + s]) }).unzip();
        let o = s * p * a;
        let (r, i) = (&mut yr[o..o + s * p], &mut yi[o..o + s * p]);
        match p {
            2 => {
                let (r0, r1) = r.split_at_mut(s); let (i0, i1) = i.split_at_mut(s);
                for b in 0..s {
                    let (ar, ai, br, bi) = (ir[0][b], ii[0][b], ir[1][b], ii[1][b]);
                    r0[b] = ar + br; i0[b] = ai + bi;
                    put(r1, i1, b, ar - br, ai - bi, w[0]);
                }
            }
            3 => {
                let (r0, r1) = r.split_at_mut(s); let (r1, r2) = r1.split_at_mut(s);
                let (i0, i1) = i.split_at_mut(s); let (i1, i2) = i1.split_at_mut(s);
                const H: f32 = 0.866_025_4;
                for b in 0..s {
                    let (ar, ai) = (ir[0][b], ii[0][b]);
                    let (tr, ti) = (ir[1][b] + ir[2][b], ii[1][b] + ii[2][b]);
                    let (dr, di) = (H * (ir[1][b] - ir[2][b]), H * (ii[1][b] - ii[2][b]));
                    let (cr, ci) = (ar - 0.5 * tr, ai - 0.5 * ti);
                    r0[b] = ar + tr; i0[b] = ai + ti;
                    put(r1, i1, b, cr + di, ci - dr, w[0]);
                    put(r2, i2, b, cr - di, ci + dr, w[1]);
                }
            }
            4 => {
                let (r0, r1) = r.split_at_mut(s); let (r1, r2) = r1.split_at_mut(s); let (r2, r3) = r2.split_at_mut(s);
                let (i0, i1) = i.split_at_mut(s); let (i1, i2) = i1.split_at_mut(s); let (i2, i3) = i2.split_at_mut(s);
                for b in 0..s {
                    let (ar, ai) = (ir[0][b] + ir[2][b], ii[0][b] + ii[2][b]);
                    let (br, bi) = (ir[0][b] - ir[2][b], ii[0][b] - ii[2][b]);
                    let (cr, ci) = (ir[1][b] + ir[3][b], ii[1][b] + ii[3][b]);
                    let (dr, di) = (ir[1][b] - ir[3][b], ii[1][b] - ii[3][b]);
                    r0[b] = ar + cr; i0[b] = ai + ci;
                    put(r1, i1, b, br + di, bi - dr, w[0]);
                    put(r2, i2, b, ar - cr, ai - ci, w[1]);
                    put(r3, i3, b, br - di, bi + dr, w[2]);
                }
            }
            _ => {
                const C1: f32 = 0.309_017; const C2: f32 = -0.809_017; const S1: f32 = 0.951_056_5; const S2: f32 = 0.587_785_25;
                for b in 0..s {
                    let (ar, ai) = (ir[0][b], ii[0][b]);
                    let (t1, u1) = (ir[1][b] + ir[4][b], ii[1][b] + ii[4][b]);
                    let (t2, u2) = (ir[2][b] + ir[3][b], ii[2][b] + ii[3][b]);
                    let (d1, e1) = (ir[1][b] - ir[4][b], ii[1][b] - ii[4][b]);
                    let (d2, e2) = (ir[2][b] - ir[3][b], ii[2][b] - ii[3][b]);
                    let (m1, n1) = (ar + C1 * t1 + C2 * t2, ai + C1 * u1 + C2 * u2);
                    let (m2, n2) = (ar + C2 * t1 + C1 * t2, ai + C2 * u1 + C1 * u2);
                    let (p1, q1) = (S1 * d1 + S2 * d2, S1 * e1 + S2 * e2);
                    let (p2, q2) = (S2 * d1 - S1 * d2, S2 * e1 - S1 * e2);
                    r[b] = ar + t1 + t2; i[b] = ai + u1 + u2;
                    put(r, i, s + b, m1 + q1, n1 - p1, w[0]);
                    put(r, i, 2 * s + b, m2 + q2, n2 - p2, w[1]);
                    put(r, i, 3 * s + b, m2 - q2, n2 + p2, w[2]);
                    put(r, i, 4 * s + b, m1 - q1, n1 + p1, w[3]);
                }
            }
        }
    }
}

/// A volume of complex numbers, the last axis fastest.
#[derive(Clone)]
pub struct Volume { pub n: [usize; 3], pub re: Vec<f32>, pub im: Vec<f32> }

impl Volume {
    pub fn new(n: [usize; 3]) -> Volume { let k = n[0] * n[1] * n[2]; Volume { n, re: vec![0.0; k], im: vec![0.0; k] } }

    /// Along one axis, in place.
    fn along(&mut self, axis: usize) {
        let n = self.n[axis];
        if n < 2 { return; }
        let plan = Plan::new(n);
        let stride = [self.n[1] * self.n[2], self.n[2], 1][axis];
        // starts of all lines, neighbours together
        let (a, b) = match axis { 0 => (self.n[1], self.n[2]), 1 => (self.n[0], self.n[2]), _ => (self.n[0], self.n[1]) };
        let start = |i: usize| -> usize { let (u, v) = (i / b, i % b); match axis { 0 => u * self.n[2] + v, 1 => u * self.n[1] * self.n[2] + v, _ => (u * self.n[1] + v) * self.n[2] } };
        let (mut xr, mut xi, mut yr, mut yi) = (vec![0f32; n * B], vec![0f32; n * B], vec![0f32; n * B], vec![0f32; n * B]);
        let lines = a * b;
        let mut at = 0;
        while at < lines {
            let c = B.min(lines - at);
            let starts: Vec<usize> = (at..at + c).map(start).collect();
            for k in 0..n { for (l, &o) in starts.iter().enumerate() { xr[k * B + l] = self.re[o + k * stride]; xi[k * B + l] = self.im[o + k * stride]; } }
            let (r, i) = if plan.run(&mut xr, &mut xi, &mut yr, &mut yi) { (&yr, &yi) } else { (&xr, &xi) };
            for k in 0..plan.n { for (l, &o) in starts.iter().enumerate() { self.re[o + k * stride] = r[k * B + l]; self.im[o + k * stride] = i[k * B + l]; } }
            at += c;
        }
    }
    pub fn forward(&mut self) { for a in [2, 1, 0] { self.along(a); } }
    /// With 1/n. The way back is the way there with the parts changed over.
    pub fn back(&mut self) {
        std::mem::swap(&mut self.re, &mut self.im);
        self.forward();
        std::mem::swap(&mut self.re, &mut self.im);
        let k = 1.0 / self.re.len() as f32;
        for v in self.re.iter_mut().chain(self.im.iter_mut()) { *v *= k; }
    }
}

/// One line, for rings of the sky; f64 outside, any length of fast_len.
pub fn line(re: &mut [f64], im: &mut [f64], back: bool) {
    let n = re.len();
    let (mut left, mut s) = (n, 1);
    let (mut xr, mut xi) = (re.to_vec(), im.to_vec());
    let sign = if back { TAU } else { -TAU };
    while left > 1 {
        let p = [4, 2, 3, 5].into_iter().find(|p| left % p == 0).expect("length");
        let m = left / p;
        let (mut yr, mut yi) = (vec![0.0; n], vec![0.0; n]);
        for a in 0..m { for q in 0..p {
            let turn: Vec<(f64, f64)> = (0..p).map(|k| { let t = sign * (((k * q) % p) as f64 / p as f64 + (a * q) as f64 / left as f64); (t.cos(), t.sin()) }).collect();
            for b in 0..s {
                let (mut r, mut i) = (0.0, 0.0);
                for (k, &(c, d)) in turn.iter().enumerate() { let o = b + s * (a + m * k); r += xr[o] * c - xi[o] * d; i += xr[o] * d + xi[o] * c; }
                yr[b + s * (p * a + q)] = r; yi[b + s * (p * a + q)] = i;
            }
        } }
        xr = yr; xi = yi; left = m; s *= p;
    }
    re.copy_from_slice(&xr); im.copy_from_slice(&xi);
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn there_and_back() {
        let n = [12, 10, 9];
        let mut v = Volume::new(n);
        for i in 0..v.re.len() { v.re[i] = ((i * 37 % 101) as f32).sin(); v.im[i] = ((i * 53 % 97) as f32).cos(); }
        let a = v.clone();
        v.forward();
        // one wave against the plain sum
        let (u, w, q) = (5, 3, 7);
        let (mut r, mut m) = (0.0f64, 0.0f64);
        for i in 0..12 { for j in 0..10 { for k in 0..9 {
            let t = -TAU * (u as f64 * i as f64 / 12.0 + w as f64 * j as f64 / 10.0 + q as f64 * k as f64 / 9.0);
            let o = (i * 10 + j) * 9 + k;
            r += a.re[o] as f64 * t.cos() - a.im[o] as f64 * t.sin(); m += a.re[o] as f64 * t.sin() + a.im[o] as f64 * t.cos();
        } } }
        let o = (u * 10 + w) * 9 + q;
        assert!((v.re[o] as f64 - r).abs() < 1e-3 && (v.im[o] as f64 - m).abs() < 1e-3);
        v.back();
        assert!(v.re.iter().zip(&a.re).chain(v.im.iter().zip(&a.im)).all(|(x, y)| (x - y).abs() < 1e-5));
    }
}
