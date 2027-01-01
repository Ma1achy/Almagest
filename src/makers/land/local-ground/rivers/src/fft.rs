pub type C = (f32, f32);
#[path = "../../../../../core/math/fourier/fft.rs"]
mod fft;
pub fn plane(a: &mut Vec<C>, n: usize, inv: bool) {
    let plan = fft::Plan::new(n, inv);
    for _ in 0..2 {
        crate::rows::rows(a, n, &|_, row| plan.line(row));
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
