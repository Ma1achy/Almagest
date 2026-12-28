pub type C = (f32, f32);
pub fn line(a: &mut [C], inv: bool) {
    let n = a.len();
    let mut j = 0;
    for i in 1..n {
        let mut b = n >> 1;
        while j & b > 0 {
            j ^= b;
            b >>= 1;
        }
        j |= b;
        if i < j {
            a.swap(i, j);
        }
    }
    let mut l = 2;
    while l <= n {
        let t = std::f64::consts::TAU / l as f64 * if inv { 1.0 } else { -1.0 };
        let tw: Vec<C> =
            (0..l / 2).map(|k| ((t * k as f64).cos() as f32, (t * k as f64).sin() as f32)).collect();
        for c in a.chunks_mut(l) {
            let (p, q) = c.split_at_mut(l / 2);
            for k in 0..l / 2 {
                let (x, y) = q[k];
                let w = tw[k];
                let v = (x * w.0 - y * w.1, x * w.1 + y * w.0);
                let u = p[k];
                p[k] = (u.0 + v.0, u.1 + v.1);
                q[k] = (u.0 - v.0, u.1 - v.1);
            }
        }
        l *= 2;
    }
}
pub fn plane(a: &mut Vec<C>, n: usize, inv: bool) {
    for _ in 0..2 {
        crate::rows::rows(a, n, &|_, row| line(row, inv));
        for j in 0..n {
            for i in 0..j {
                a.swap(j * n + i, i * n + j);
            }
        }
    }
}
#[inline]
pub fn num(i: usize, n: usize, l: f32) -> f32 {
    (if i <= n / 2 { i as f32 } else { i as f32 - n as f32 }) * std::f32::consts::TAU / l
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn there_and_back() {
        let n = 64;
        let a: Vec<C> = (0..n * n).map(|i| ((i * 7919 % 101) as f32, 0.0)).collect();
        let mut b = a.clone();
        plane(&mut b, n, false);
        plane(&mut b, n, true);
        for i in 0..n * n {
            assert!((b[i].0 / (n * n) as f32 - a[i].0).abs() < 1e-2);
        }
    }
}
