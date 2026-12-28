use super::noise::*;
pub const N: usize = 1024;

pub const SIDE: f32 = 7.3;
pub const FINE: f32 = 0.83;
pub const WIDE: f32 = 31.0;
pub struct Lace {
    lv: Vec<(usize, Vec<[f32; 3]>)>,
}
impl Lace {
    pub fn new(seed: u32) -> Lace {
        let mut v = vec![0f32; N * N];
        for j in 0..N {
            for i in 0..N {
                let (x, y) = (i as f32 / N as f32, j as f32 / N as f32);
                let wx = 0.030 * grad2w(x * 7.0, y * 7.0, seed + 1, 7)
                    + 0.012 * grad2w(x * 23.0, y * 23.0, seed + 2, 23);
                let wy = 0.030 * grad2w(x * 7.0, y * 7.0, seed + 3, 7)
                    + 0.012 * grad2w(x * 23.0, y * 23.0, seed + 4, 23);
                let mut s = 0.0;
                for (c, w, q) in [(9, 0.42, 5), (21, 0.34, 6), (52, 0.20, 7), (120, 0.10, 8)] {
                    let (a, b, id) = cells((x + wx) * c as f32, (y + wy) * c as f32, seed + q, c);
                    let big = 0.55 + 0.9 * unit(id.wrapping_mul(0x9E3779B1));
                    s += w * ((b - a) * 1.6 * big).min(1.3);
                }
                s += 0.30 * grad2w(x * 5.0, y * 5.0, seed + 9, 5)
                    + 0.16 * grad2w(x * 13.0, y * 13.0, seed + 10, 13);
                v[j * N + i] = s;
            }
        }
        let mut o: Vec<u32> = (0..(N * N) as u32).collect();
        o.sort_unstable_by(|a, b| v[*a as usize].total_cmp(&v[*b as usize]).then(a.cmp(b)));
        let mut u = vec![0f32; N * N];
        for (r, i) in o.iter().enumerate() {
            u[*i as usize] = (r as f32 + 0.5) / (N * N) as f32;
        }
        let mut a: Vec<[f32; 3]> = (0..N * N)
            .map(|q| {
                let (x, y) = ((q % N) as f32 / N as f32, (q / N) as f32 / N as f32);
                let l = 0.5 * grad2w(x * 11.0, y * 11.0, seed + 20, 11)
                    + 0.35 * grad2w(x * 29.0, y * 29.0, seed + 21, 29)
                    + 0.25 * grad2w(x * 71.0, y * 71.0, seed + 22, 71)
                    + 0.18 * grad2w(x * 160.0, y * 160.0, seed + 23, 160);
                [u[q], u[q] * u[q], l]
            })
            .collect();
        let mut lv = vec![];
        let mut n = N;
        loop {
            lv.push((n, a.clone()));
            if n <= 4 {
                break;
            }
            let m = n / 2;
            let mut b = vec![[0f32; 3]; m * m];
            for j in 0..m {
                for i in 0..m {
                    for c in 0..3 {
                        b[j * m + i][c] = 0.25
                            * (a[2 * j * n + 2 * i][c]
                                + a[2 * j * n + 2 * i + 1][c]
                                + a[(2 * j + 1) * n + 2 * i][c]
                                + a[(2 * j + 1) * n + 2 * i + 1][c]);
                    }
                }
            }
            a = b;
            n = m;
        }
        Lace { lv }
    }
    pub fn level(&self, n: usize) -> &[[f32; 3]] {
        &self
            .lv
            .iter()
            .find(|l| l.0 == n)
            .expect("the requested full foam level is built before its reductions")
            .1
    }
    fn read(&self, x: f32, y: f32, tx: f32) -> [f32; 3] {
        let lod = (tx * N as f32).max(1.0).log2().min((self.lv.len() - 1) as f32 - 0.001);
        let l0 = lod as usize;
        let f = lod - l0 as f32;
        let mut r = [0.0; 3];
        for z in 0..2 {
            let w = if z == 0 { 1.0 - f } else { f };
            if w <= 0.0 {
                continue;
            }
            let (n, a) = &self.lv[l0 + z];
            let (n, m) = (*n as i32, *n - 1);
            let (px, py) = (x * n as f32 - 0.5, y * n as f32 - 0.5);
            let (i, j) = (floor(px), floor(py));
            let (p, q) = (px - i as f32, py - j as f32);
            let at = |a_: i32, b: i32| ((b & m as i32) as usize) * n as usize + (a_ & m as i32) as usize;
            let (c0, c1, c2, c3) = (a[at(i, j)], a[at(i + 1, j)], a[at(i, j + 1)], a[at(i + 1, j + 1)]);
            for c in 0..3 {
                r[c] +=
                    w * ((c0[c] * (1.0 - p) + c1[c] * p) * (1.0 - q) + (c2[c] * (1.0 - p) + c3[c] * p) * q);
            }
        }
        r
    }

    pub fn cover(&self, x: f32, y: f32, life: f32, fp: f32) -> (f32, f32) {
        if life <= 0.002 {
            return (0.0, 0.0);
        }
        let (x, y) = (x + 1.9 * grad2(x / 13.0, y / 13.0, 93), y + 1.9 * grad2(x / 13.0, y / 13.0, 94));
        let a = self.read(x / SIDE, y / SIDE, fp / SIDE);
        let near = ((0.22 - fp) * 6.0).clamp(0.0, 1.0);
        let (l, k, c, s) = if near > 0.0 {
            (FINE, 0.20 * near, 0.8, 0.6)
        } else {
            (WIDE, 0.75 * ((fp - 0.22) * 4.0).clamp(0.0, 1.0), 0.6, 0.8)
        };
        let b = if k > 0.0 {
            self.read((c * x - s * y) / l, (s * x + c * y) / l, fp / l)
        } else {
            [0.5, 0.33, 0.0]
        };
        let u = a[0] + k * (b[0] - 0.5);
        let var = (a[1] - a[0] * a[0]).max(0.0) + k * k * (b[1] - b[0] * b[0]).max(0.0) + 2e-5;
        let life = if fp > 0.1 {
            let m = 0.55 * grad2(x / 9.7, y / 9.7, 91) + 0.45 * grad2(x / 3.9, y / 3.9, 92);
            (life + 0.9 * life * (1.0 - life) * m).clamp(0.0, 1.0)
        } else {
            life
        };
        let l = if k > 0.0 && life < 0.5 * k {
            (2.0 * k * life).sqrt() - 0.5 * k
        } else if k > 0.0 && life > 1.0 - 0.5 * k {
            1.0 + 0.5 * k - (2.0 * k * (1.0 - life).max(0.0)).sqrt()
        } else {
            life
        };
        (
            ((l - u) / (12.0 * var).sqrt() + 0.5).clamp(0.0, 1.0),
            a[2] + 0.6 * if near > 0.0 { near * b[2] } else { k * b[2] },
        )
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn share_equals_life_near_and_far() {
        let l = Lace::new(3);
        for life in [0.05, 0.3, 0.6, 0.9] {
            for fp in [0.01, 0.2, 1.0, 8.0] {
                let n = 160;
                let mut s = 0.0;
                for j in 0..n {
                    for i in 0..n {
                        s += l.cover(i as f32 * 0.337, j as f32 * 0.337, life, fp).0;
                    }
                }
                s /= (n * n) as f32;
                assert!((s - life).abs() < 0.045, "life {life} fp {fp}: {s}");
            }
        }
    }
}
