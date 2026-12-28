use std::f64::consts::TAU;

pub fn fft2(a: &mut [[f32; 2]], n: usize) {
    let tw: Vec<[f32; 2]> = (0..n / 2)
        .map(|i| {
            let t = TAU * i as f64 / n as f64;
            [t.cos() as f32, t.sin() as f32]
        })
        .collect();
    let bits = n.trailing_zeros();
    let rev: Vec<usize> = (0..n).map(|i| (i.reverse_bits() >> (usize::BITS - bits)) as usize).collect();
    let line = |r: &mut [[f32; 2]]| {
        for i in 0..n {
            if i < rev[i] {
                r.swap(i, rev[i]);
            }
        }
        let mut s = 1;
        while s < n {
            let st = n / (2 * s);
            let mut i = 0;
            while i < n {
                for k in 0..s {
                    let w = tw[k * st];
                    let (x, y) = (r[i + k], r[i + k + s]);
                    let t = [y[0] * w[0] - y[1] * w[1], y[0] * w[1] + y[1] * w[0]];
                    r[i + k] = [x[0] + t[0], x[1] + t[1]];
                    r[i + k + s] = [x[0] - t[0], x[1] - t[1]];
                }
                i += 2 * s;
            }
            s *= 2;
        }
    };
    for r in a.chunks_mut(n) {
        if r.iter().any(|x| x[0] != 0.0 || x[1] != 0.0) {
            line(r);
        }
    }
    let mut b = vec![[0f32; 2]; n];
    for i in 0..n {
        for j in 0..n {
            b[j] = a[j * n + i];
        }
        line(&mut b);
        for j in 0..n {
            a[j * n + i] = b[j];
        }
    }
}
