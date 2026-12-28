pub fn hot(s: &Shape, sp: [f64; 4]) -> (Vec<f32>, Vec<f32>) {
    let n = s.h.n;
    let dx = s.h.dx;
    let [x, y, t0, q0] = sp;
    let cw = 4.186e6 * q0 as f32;
    let mut t = vec![0f32; n * n];
    let mut q = vec![0f32; n * n];
    if !s.h.holds(x, y, 0.02) {
        return (t, q);
    }
    let c = {
        let i = ((x - s.h.x0) / dx as f64) as usize;
        let j = ((y - s.h.y0) / dx as f64) as usize;
        j * n + i
    };
    let mut pool = vec![false; n * n];
    let mut st = vec![c];
    pool[c] = true;
    while let Some(k) = st.pop() {
        let (i, j) = (k % n, k / n);
        if i == 0 || j == 0 || i == n - 1 || j == n - 1 {
            continue;
        }
        for m in [k - 1, k + 1, k - n, k + n] {
            if !pool[m] && s.full[m] - s.h.v[m] > 0.004 {
                pool[m] = true;
                st.push(m)
            }
        }
    }
    let mut own: Vec<f32> = pool.iter().map(|x| *x as u8 as f32).collect();
    {
        let mut to: Vec<Vec<(usize, f32)>> = vec![vec![]; n * n];
        pass(&s.full, &s.order, n, |k, m, w| to[k].push((m, w)));
        for &k in &s.order {
            let k = k as usize;
            if !pool[k] {
                let b: f32 = to[k].iter().map(|(m, w)| own[*m] * w).sum();
                let (a, c) = s.h.xy(k);
                own[k] = if (a - x).hypot(c - y) < 14.0 { b } else { 0.0 }
            }
        }
    }
    let pool: Vec<bool> = own.iter().map(|x| *x > 0.5).collect();
    let hc = 60.0;
    let edge: Vec<usize> = (0..n * n)
        .filter(|k| {
            pool[*k] && {
                let (i, j) = (k % n, k / n);
                i > 0 && j > 0 && i < n - 1 && j < n - 1 && [k - 1, k + 1, k - n, k + n].iter().any(|m| !pool[*m])
            }
        })
        .collect();
    let area = pool.iter().filter(|x| **x).count() as f32 * dx * dx;
    let mut heat = vec![0f32; n * n];
    for k in 0..n * n {
        if pool[k] {
            let (a, b) = s.h.xy(k);
            let r2 = ((a - x).powi(2) + (b - y).powi(2)) as f32;
            t[k] = t0 as f32 * exp(-hc * 3.1416 * r2.min(area / 3.1416) / cw)
        }
    }
    let out = t0 as f32 * exp(-hc * area / cw);
    let (full, order) = {
        let b = blur(&s.full, n, ((0.7 / dx) as usize).max(1));
        flood(&b, n, dx)
    };
    for k in &edge {
        let (i, j) = (k % n, k / n);
        for m in [j * n + i - 1, j * n + i + 1, (j - 1) * n + i, (j + 1) * n + i] {
            if !pool[m] {
                let w = q0 as f32 / edge.len() as f32 / 2.0;
                q[m] += w;
                heat[m] += w * out
            }
        }
    }
    pass(&full, &order, n, |k, m, w| {
        if pool[k] || pool[m] || q[k] <= 1e-9 {
            return;
        }
        let tk = heat[k] / q[k];
        let tk = tk * exp(-hc * dx * dx * smooth(0.0, 2e-6, q[k] / dx) / (4.186e6 * q[k]));
        q[m] += q[k] * w;
        heat[m] += q[k] * w * tk
    });
    for k in 0..n * n {
        if !pool[k] && q[k] > 1e-9 {
            t[k] = heat[k] / q[k] * smooth(2e-8, 6e-7, q[k] / dx)
        }
    }
    for k in 0..n * n {
        if pool[k] {
            q[k] = 1.0
        }
    }
    (t, q)
}
