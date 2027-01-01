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
        let mut s = 0.0;
        for (k, w) in self.k.iter().zip(&self.w) {
            s += w * a[*k as usize]
        }
        s
    }
}
pub fn cubic(a: &[f32], n: usize, d: V) -> f32 {
    Spot::at(n, d).of(a)
}
pub fn dirs(n: usize) -> Vec<V> {
    let mut o = vec![[0f32; 3]; 6 * n * n];
    let p = P(o.as_mut_ptr() as *mut f32);
    par(6 * n, |r| {
        let s = p.slice(r * n * 3, n * 3);
        for x in 0..n {
            s[3 * x..3 * x + 3].copy_from_slice(&chart(r / n, x as f64 + 0.5, (r % n) as f64 + 0.5, n))
        }
    });
    o
}
pub fn net(n: usize, radius: f64, dir: &[V]) -> Net {
    let c = 6 * n * n;
    let mut nb = vec![[u32::MAX; 8]; c];
    let mut len = vec![[0f32; 8]; c];
    let mut area = vec![0f32; c];
    let (np, lp, ap) =
        (P(nb.as_mut_ptr() as *mut f32), P(len.as_mut_ptr() as *mut f32), P(area.as_mut_ptr()));
    let m = n as i32;
    par(6 * n, |r| {
        let (f, y) = (r / n, (r % n) as i32);
        for x in 0..m {
            let i = r * n + x as usize;
            let o = np.slice(i * 8, 8);
            let l = lp.slice(i * 8, 8);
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
    });
    Net { n: c, nb, len, area }
}
#[derive(PartialEq)]
struct Near(f32, u32, u32);
impl Eq for Near {}
impl Ord for Near {
    fn cmp(&self, o: &Self) -> std::cmp::Ordering {
        o.0.total_cmp(&self.0).then(o.1.cmp(&self.1))
    }
}
impl PartialOrd for Near {
    fn partial_cmp(&self, o: &Self) -> Option<std::cmp::Ordering> {
        Some(self.cmp(o))
    }
}

pub fn nearest(net: &Net, dir: &[V], radius: f64, src: &[u32], far: f32) -> (Vec<f32>, Vec<u32>) {
    let mut d = vec![far; net.n];
    let mut s = vec![u32::MAX; net.n];
    let mut h = BinaryHeap::new();
    for &i in src {
        d[i as usize] = 0.0;
        s[i as usize] = i;
        h.push(Near(0.0, i, i))
    }
    while let Some(Near(z, i, k)) = h.pop() {
        if s[i as usize] != k || z > d[i as usize] {
            continue;
        }
        for q in net.nb[i as usize] {
            if q == u32::MAX {
                continue;
            }
            let e = len(sub(dir[q as usize], dir[k as usize])) * radius as f32;
            if e < d[q as usize] {
                d[q as usize] = e;
                s[q as usize] = k;
                h.push(Near(e, q, k))
            }
        }
    }
    (d, s)
}
