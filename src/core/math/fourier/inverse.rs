#[path = "fft.rs"]
mod fft;

pub fn fft2(a: &mut [[f32; 2]], n: usize) {
    let plan = fft::Plan::new(n, true);
    for r in a.chunks_mut(n) {
        if r.iter().any(|x| x[0] != 0.0 || x[1] != 0.0) {
            plan.line(r);
        }
    }
    let mut b = vec![[0f32; 2]; n];
    for i in 0..n {
        for j in 0..n {
            b[j] = a[j * n + i];
        }
        plan.line(&mut b);
        for j in 0..n {
            a[j * n + i] = b[j];
        }
    }
}
