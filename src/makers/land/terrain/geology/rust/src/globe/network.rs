use super::*;

pub struct Spot {
    k: [u32; 16],
    w: [f32; 16],
}
impl Spot {
    pub fn at(n: usize, d: V) -> Spot {
        let (f, u, v) = place(d);
        let (x, y) = (u * n as f32 - 0.5, v * n as f32 - 0.5);
        let (i, j) = (x.floor() as i32, y.floor() as i32);
        let w = |t: f32| {
            [
                (1.0 - t) * (1.0 - t) * (1.0 - t) / 6.0,
                (3.0 * t * t * t - 6.0 * t * t + 4.0) / 6.0,
                (-3.0 * t * t * t + 3.0 * t * t + 3.0 * t + 1.0) / 6.0,
                t * t * t / 6.0,
            ]
        };
        let (wx, wy) = (w(x - i as f32), w(y - j as f32));
        let m = n as i32;
        let mut o = Spot { k: [0; 16], w: [0.0; 16] };
        for b in 0..4 {
            for c in 0..4 {
                let (p, q) = (i + c - 1, j + b - 1);
                let k = if p >= 0 && q >= 0 && p < m && q < m {
                    f * n * n + (q * m + p) as usize
                } else {
                    let (g, u, v) = place(chart(f, p as f64 + 0.5, q as f64 + 0.5, n));
                    let z = |t: f32| ((t * n as f32) as usize).min(n - 1);
                    g * n * n + z(v) * n + z(u)
                };
                let z = (4 * b + c) as usize;
                o.k[z] = k as u32;
                o.w[z] = wx[c as usize] * wy[b as usize];
            }
        }
        o
    }
    pub fn of(&self, a: &[f32]) -> f32 {
        self.channels(|i| [a[i]])[0]
    }
    #[inline]
    pub fn channels<const N: usize>(&self, read: impl Fn(usize) -> [f32; N]) -> [f32; N] {
        let mut sum = [0.0; N];
        for (&k, &weight) in self.k.iter().zip(&self.w) {
            let values = read(k as usize);
            for i in 0..N {
                sum[i] += weight * values[i];
            }
        }
        sum
    }
}
pub fn cubic(a: &[f32], n: usize, d: V) -> f32 {
    Spot::at(n, d).of(a)
}
pub fn dirs(n: usize) -> Vec<V> {
    steps::finish(dirs_steps(n))
}
pub async fn dirs_steps(n: usize) -> Vec<V> {
    let mut o = vec![[0f32; 3]; 6 * n * n];
    let p = P(o.as_mut_ptr() as *mut f32);
    steps::rows(6 * n, 16, |r| {
        let s = p.slice(r * n * 3, n * 3);
        for x in 0..n {
            s[3 * x..3 * x + 3].copy_from_slice(&chart(r / n, x as f64 + 0.5, (r % n) as f64 + 0.5, n))
        }
    }).await;
    o
}
pub fn net<const LENGTHS: usize>(n: usize, radius: f64, dir: &[V]) -> Net<LENGTHS> {
    steps::finish(net_steps(n, radius, dir))
}
pub async fn net_steps<const LENGTHS: usize>(n: usize, radius: f64, dir: &[V]) -> Net<LENGTHS> {
    let c = 6 * n * n;
    let mut nb = vec![[u32::MAX; 8]; c];
    let mut len = vec![[0f32; LENGTHS]; c];
    let mut area = vec![0f32; c];
    let (np, lp, ap) =
        (P(nb.as_mut_ptr() as *mut f32), P(len.as_mut_ptr() as *mut f32), P(area.as_mut_ptr()));
    let m = n as i32;
    steps::rows(6 * n, 16, |r| {
        let (f, y) = (r / n, (r % n) as i32);
        for x in 0..m {
            let i = r * n + x as usize;
            let o = np.slice(i * 8, 8);
            let l = lp.slice(i * LENGTHS, LENGTHS);
            let mut used = [u32::MAX; 8];
            for (k, (a, b)) in DIR.into_iter().enumerate() {
                let (p, q) = (x + a, y + b);
                let j = if p >= 0 && q >= 0 && p < m && q < m {
                    (f * n * n) as u32 + (q * m + p) as u32
                } else {
                    let (g, u, v) = place(chart(f, p as f64 + 0.5, q as f64 + 0.5, n));
                    let c = |t: f32| ((t * n as f32) as usize).min(n - 1);
                    (g * n * n + c(v) * n + c(u)) as u32
                };
                let j = if used.contains(&j) || j as usize == i { u32::MAX } else { j };
                used[k] = j;
                o[k] = f32::from_bits(j);
                if k >= LENGTHS { continue; }
                if j != u32::MAX {
                    l[k] = crate::grid::len(sub(dir[j as usize], dir[i])) * radius as f32
                } else {
                    l[k] = 1.0
                }
            }
            let q = std::f64::consts::FRAC_PI_4;
            let t = |k: f64| {
                let a = ((k + 0.5) / n as f64 * 2.0 - 1.0) * q;
                sin(a) / cos(a)
            };
            let (u, v) = (t(x as f64), t(y as f64));
            let s = 2.0 * q / n as f64;
            let z = 1.0 + u * u + v * v;
            ap.slice(i, 1)[0] =
                (s * s * (1.0 + u * u) * (1.0 + v * v) / (z * z.sqrt()) * radius * radius) as f32;
        }
    }).await;
    Net { n: c, nb, len, area }
}
pub fn nearest<const LENGTHS: usize>(net: &Net<LENGTHS>, dir: &[V], radius: f64, src: &[u32], far: f32) -> (Vec<f32>, Vec<u32>) {
    steps::finish(nearest_steps(net, dir, radius, src, far))
}
pub async fn nearest_steps<const LENGTHS: usize>(net: &Net<LENGTHS>, dir: &[V], radius: f64, src: &[u32], far: f32) -> (Vec<f32>, Vec<u32>) {
    let mut d = vec![far; net.n];
    let mut s = vec![u32::MAX; net.n];
    let mut h = BinaryHeap::new();
    for &i in src {
        d[i as usize] = 0.0;
        s[i as usize] = i;
        h.push(At(0.0, i))
    }
    let mut visits = 0usize;
    while let Some(At(z, i)) = h.pop() {
        visits += 1;
        if visits % 2048 == 0 { steps::pause().await; }
        if z > d[i as usize] {
            continue;
        }
        let k = s[i as usize];
        for q in net.nb[i as usize] {
            if q == u32::MAX {
                continue;
            }
            let e = len(sub(dir[q as usize], dir[k as usize])) * radius as f32;
            if e < d[q as usize] {
                d[q as usize] = e;
                s[q as usize] = k;
                h.push(At(e, q))
            }
        }
    }
    (d, s)
}

#[test]
fn charter_distances_need_only_one_edge_length() {
    let dir = dirs(8);
    let full = net::<8>(8, 1.0, &dir);
    let crust = net::<1>(8, 1.0, &dir);
    assert_eq!(crust.nb, full.nb);
    assert_eq!(crust.area, full.area);
    for i in 0..full.n {
        assert_eq!(crust.len[i], [full.len[i][0]]);
    }
    let (distance, source) = nearest(&crust, &dir, 1.0, &[2, 0, 2], 1.0);
    assert_eq!(source[0], 0);
    assert_eq!(source[2], 2);
    assert_eq!(distance[1], len(sub(dir[source[1] as usize], dir[1])));
}

#[test]
fn charter_interpolates_four_columns_in_the_same_order_as_one() {
    let dir = dirs(9);
    let fields = [0, 1, 2, 0].map(|axis| dir.iter().map(|d| d[axis]).collect::<Vec<_>>());
    for d in dir {
        let at = Spot::at(9, d);
        let together = at.channels(|i| fields.each_ref().map(|field| field[i]));
        assert_eq!(together, fields.each_ref().map(|field| at.of(field)));
    }
}

#[test]
fn charter_nearest_uses_no_edge_lengths_on_the_fault_net() {
    let dir = dirs(8);
    let full = net::<8>(8, 1.0, &dir);
    let faults = net::<0>(8, 1.0, &dir);
    assert_eq!(std::mem::size_of_val(faults.len.as_slice()), 0);
    let sources = [0, 19, 70, 79, 204];
    assert_eq!(
        nearest(&faults, &dir, 1.0, &sources, 1.0),
        nearest(&full, &dir, 1.0, &sources, 1.0),
    );
}
