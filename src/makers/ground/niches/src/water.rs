pub fn flood(v: &[f32], n: usize, dx: f32) -> (Vec<f32>, Vec<u32>) {
    use std::{cmp::Reverse, collections::BinaryHeap};
    #[derive(PartialEq)]
    struct K(f32, u32);
    impl Eq for K {}
    impl PartialOrd for K {
        fn partial_cmp(&self, o: &K) -> Option<std::cmp::Ordering> {
            Some(self.cmp(o))
        }
    }
    impl Ord for K {
        fn cmp(&self, o: &K) -> std::cmp::Ordering {
            self.0.total_cmp(&o.0).then(self.1.cmp(&o.1))
        }
    }
    let mut f = vec![f32::NAN; n * n];
    let mut q = BinaryHeap::new();
    for i in 0..n {
        for k in [i, (n - 1) * n + i, i * n, i * n + n - 1] {
            if f[k].is_nan() {
                f[k] = v[k];
                q.push(Reverse(K(v[k], k as u32)))
            }
        }
    }
    let mut o = Vec::with_capacity(n * n);
    let e = dx * 1e-5;
    while let Some(Reverse(K(h, k))) = q.pop() {
        o.push(k);
        let (i, j) = (k as usize % n, k as usize / n);
        for (a, b) in [(-1i32, 0i32), (1, 0), (0, -1), (0, 1), (-1, -1), (1, -1), (-1, 1), (1, 1)] {
            let (x, y) = (i as i32 + a, j as i32 + b);
            if x < 0 || y < 0 || x >= n as i32 || y >= n as i32 {
                continue;
            }
            let c = y as usize * n + x as usize;
            if f[c].is_nan() {
                f[c] = v[c].max(h + e);
                q.push(Reverse(K(f[c], c as u32)))
            }
        }
    }
    (f, o)
}

pub fn drain(_v: &[f32], full: &[f32], order: &[u32], n: usize, dx: f32) -> Vec<f32> {
    let mut a = vec![dx * dx; n * n];
    pass(full, order, n, |k, c, w| a_add(&mut a, k, c, w));
    a.iter().map(|x| x / dx).collect()
}
fn a_add(a: &mut [f32], k: usize, c: usize, w: f32) {
    a[c] += a[k] * w
}
pub fn pass(full: &[f32], order: &[u32], n: usize, mut f: impl FnMut(usize, usize, f32)) {
    for &k in order.iter().rev() {
        let k = k as usize;
        let (i, j) = (k % n, k / n);
        if i == 0 || j == 0 || i == n - 1 || j == n - 1 {
            continue;
        }
        let mut w = [0f32; 8];
        let mut s = 0.0;
        let nb = [k - 1, k + 1, k - n, k + n, k - n - 1, k - n + 1, k + n - 1, k + n + 1];
        for q in 0..8 {
            let d = (full[k] - full[nb[q]]) * if q < 4 { 1.0 } else { 0.7071 };
            if d > 0.0 {
                w[q] = d.sqrt() * d * if q < 4 { 1.0 } else { 0.7071 };
                s += w[q]
            }
        }
        if s > 0.0 {
            for q in 0..8 {
                if w[q] > 0.0 {
                    f(k, nb[q], w[q] / s)
                }
            }
        }
    }
}
pub fn lakes(v: &[f32], pond: &[f32], area: &[f32], n: usize, dx: f32, keep: f32) -> Vec<f32> {
    let mut o = vec![1000f32; n * n];
    let mut seen = vec![false; n * n];
    for s in 0..n * n {
        if seen[s] || pond[s] <= 0.004 {
            continue;
        }
        let mut c = vec![s];
        seen[s] = true;
        let mut i = 0;
        let mut a = 0f32;
        while i < c.len() {
            let k = c[i];
            i += 1;
            a = a.max(area[k] * dx);
            let (x, y) = (k % n, k / n);
            if x == 0 || y == 0 || x == n - 1 || y == n - 1 {
                continue;
            }
            for m in [k - 1, k + 1, k - n, k + n] {
                if !seen[m] && pond[m] > 0.004 {
                    seen[m] = true;
                    c.push(m)
                }
            }
        }
        let a = a.max(c.len() as f32 * dx * dx);
        let mut z: Vec<f32> = c.iter().map(|k| v[*k]).collect();
        z.sort_by(f32::total_cmp);
        let cells = ((a * keep / (dx * dx)) as usize).min(c.len());
        let rim = c.iter().map(|k| v[*k] + pond[*k]).fold(f32::MIN, f32::max);
        let level = if cells >= c.len() {
            rim
        } else if cells == 0 {
            z[0]
        } else {
            z[cells - 1]
        };
        for k in c {
            o[k] = v[k] - level
        }
    }
    o
}
