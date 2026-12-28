use crate::{fft::*, hydro::rate2, vector::*, rows::rows};
pub struct Flow {
    pub n: usize,
    pub dx: f32,
    pub x0: f32,
    pub y0: f32,
    pub a: Vec<[f32; 7]>,
}
pub struct Ask<'a> {
    pub at: (f32, f32),
    pub n: usize,
    pub dx: f32,
    pub bed: &'a (dyn Fn(f32, f32) -> f32 + Sync),
    pub level: &'a (dyn Fn(f32, f32) -> f32 + Sync),
    pub way: (f32, f32),
    pub speed: f32,
    pub g: f32,
    pub tension: f32,
    pub life: f32,
    pub waves: f32,
}
pub fn head(t: &[f32], rim: &[f32], n: usize) -> Vec<f32> {
    let mut o: Vec<f32> = if n > 24 {
        let m = n / 2;
        let (mut a, mut b) = (vec![0f32; m * m], vec![0f32; m * m]);
        for j in 0..m {
            for i in 0..m {
                let k = |v: &[f32]| {
                    v[2 * j * n + 2 * i]
                        + v[2 * j * n + 2 * i + 1]
                        + v[(2 * j + 1) * n + 2 * i]
                        + v[(2 * j + 1) * n + 2 * i + 1]
                };
                a[j * m + i] = 0.25 * k(t);
                b[j * m + i] = 0.25 * k(rim);
            }
        }
        let c = head(&a, &b, m);
        let mut o = rim.to_vec();
        for j in 1..n - 1 {
            for i in 1..n - 1 {
                let (x, y) = ((i as f32 - 0.5) * 0.5, (j as f32 - 0.5) * 0.5);
                let (p, q) = ((x as usize).min(m - 2), (y as usize).min(m - 2));
                let (u, v) = (x - p as f32, y - q as f32);
                o[j * n + i] = (c[q * m + p] * (1.0 - u) + c[q * m + p + 1] * u) * (1.0 - v)
                    + (c[(q + 1) * m + p] * (1.0 - u) + c[(q + 1) * m + p + 1] * u) * v;
            }
        }
        o
    } else {
        rim.to_vec()
    };
    let face = |a: f32, b: f32| 2.0 * a * b / (a + b + 1e-20);
    let many = if n > 24 { 90 } else { 500 };
    let w = if n > 24 { 1.75 } else { 1.6 };
    for _ in 0..many {
        for c in 0..2 {
            for j in 1..n - 1 {
                let mut i = 1 + (j + c) % 2;
                while i < n - 1 {
                    let k = j * n + i;
                    let q = [
                        face(t[k], t[k - 1]),
                        face(t[k], t[k + 1]),
                        face(t[k], t[k - n]),
                        face(t[k], t[k + n]),
                    ];
                    let s = q[0] + q[1] + q[2] + q[3];
                    let v = (q[0] * o[k - 1] + q[1] * o[k + 1] + q[2] * o[k - n] + q[3] * o[k + n]) / s;
                    o[k] += w * (v - o[k]);
                    i += 2;
                }
            }
        }
    }
    o
}
pub fn standing(b: &[C], n: usize, l: f32, u: (f32, f32), h: f32, g: f32, tension: f32) -> Vec<f32> {
    let mut z = b.to_vec();
    for j in 0..n {
        for i in 0..n {
            let (kx, ky) = (num(i, n, l), num(j, n, l));
            let k = kx.hypot(ky);
            let o = j * n + i;
            if k == 0.0 {
                z[o] = (0.0, 0.0);
                continue;
            }
            let a = kx * u.0 + ky * u.1;
            let e = 0.12 + 0.03 * k * u.0.hypot(u.1) + 4e-6 * k * k * 20.0;
            let num = a * a / (k * h).min(20.0).cosh();
            let (re, im) = (a * a - e * e - rate2(k, h, g, tension), -2.0 * a * e);
            let m = re * re + im * im + 1e-12;
            let (x, y) = z[o];
            let (p, q) = (num * re / m, -num * im / m);
            z[o] = (x * p - y * q, x * q + y * p);
        }
    }
    plane(&mut z, n, true);
    let c = 1.0 / (n * n) as f32;
    z.iter().map(|v| v.0 * c).collect()
}
impl Flow {
    pub fn new(q: &Ask) -> Flow {
        let (n, dx) = (q.n, q.dx);
        let (x0, y0) = (q.at.0 - 0.5 * (n - 1) as f32 * dx, q.at.1 - 0.5 * (n - 1) as f32 * dx);
        let p = |i: usize, j: usize| (x0 + i as f32 * dx, y0 + j as f32 * dx);
        let mut g = vec![(0f32, 0f32); n * n];
        rows(&mut g, n, &|j, r| {
            for (i, v) in r.iter_mut().enumerate() {
                let (x, y) = p(i, j);
                *v = ((q.bed)(x, y), (q.level)(x, y));
            }
        });
        let depth: Vec<f32> = g.iter().map(|v| (v.1 - v.0).max(0.0)).collect();
        let wet: Vec<f32> = depth.iter().copied().filter(|d| *d > 0.02).collect();
        let mean = (wet.iter().sum::<f32>() / wet.len().max(1) as f32).max(0.03);
        let mut broad = depth.clone();
        let r = ((1.2 * mean / dx) as usize).clamp(1, 14);
        for _ in 0..2 {
            let mut o = vec![0f32; n * n];
            for j in 0..n {
                let mut s = 0.0;
                let c = |i: i32| broad[j * n + i.clamp(0, n as i32 - 1) as usize];
                for i in -(r as i32)..=r as i32 {
                    s += c(i);
                }
                for i in 0..n as i32 {
                    o[i as usize * n + j] = s / (2 * r + 1) as f32;
                    s += c(i + r as i32 + 1) - c(i - r as i32);
                }
            }
            broad = o;
        }
        let (ux, uy) = q.way;
        let mut slack = vec![0f32; n * n];
        rows(&mut slack, n, &|j, r| {
            for (i, v) in r.iter_mut().enumerate() {
                let k = j * n + i;
                if depth[k] <= 0.0 {
                    continue;
                }
                let mut s = 0.0f32;
                let mut run = 0.0;
                let mut gap = 0.6 * dx;
                while run < 5.0 * mean + 1.5 {
                    let (a, b) = (i as f32 - ux * run / dx, j as f32 - uy * run / dx);
                    if a < 0.0 || b < 0.0 || a >= n as f32 - 1.0 || b >= n as f32 - 1.0 {
                        break;
                    }
                    let m = b as usize * n + a as usize;
                    let block = 1.0 - depth[m] / broad[m].max(0.05);
                    if block > 0.45 {
                        s = s.max(smooth(0.45, 1.0, block) * (-run / (2.0 * mean + 0.3)).exp());
                    }
                    gap *= 1.12;
                    run += gap;
                }
                *v = s;
            }
        });
        let tr: Vec<f32> =
            depth.iter().zip(&slack).map(|(d, s)| d.max(1e-4).powf(5.0 / 3.0) * (1.0 - 0.88 * s)).collect();
        let rim: Vec<f32> = (0..n * n)
            .map(|k| {
                let (x, y) = p(k % n, k / n);
                -(x - q.at.0) * ux - (y - q.at.1) * uy
            })
            .collect();
        let hd = head(&tr, &rim, n);
        let mut o = vec![[0f32; 7]; n * n];
        let (mut sp, mut sw) = (0.0f64, 0.0f64);
        let face = |a: f32, b: f32| 2.0 * a * b / (a + b + 1e-20);
        for j in 1..n - 1 {
            for i in 1..n - 1 {
                let k = j * n + i;
                let d = depth[k];
                o[k][0] = d;
                o[k][6] = slack[k];
                if d < 0.004 {
                    continue;
                }
                let f = |a: usize, b: usize| face(tr[a], tr[b]) * (hd[a] - hd[b]);
                let (qx, qy) = (0.5 * (f(k - 1, k) + f(k, k + 1)), 0.5 * (f(k - n, k) + f(k, k + n)));
                let e = d.max(0.03);
                o[k][1] = qx / e;
                o[k][2] = qy / e;
                sp += qx.hypot(qy) as f64;
                sw += d as f64;
            }
        }
        let c = (q.speed as f64 * sw / sp.max(1e-12)) as f32;
        let top = 2.6 * q.speed + 0.3;
        for v in o.iter_mut() {
            v[1] *= c;
            v[2] *= c;
            let s = v[1].hypot(v[2]);
            if s > top {
                v[1] *= top / s;
                v[2] *= top / s;
            }
        }
        let l = n as f32 * dx;
        let edge = |k: usize| {
            let (i, j) = (k % n, k / n);
            smooth(0.0, 0.08 * n as f32, i.min(j).min(n - 1 - i).min(n - 1 - j) as f32)
        };
        let mut b: Vec<C> = (0..n * n)
            .map(|k| ((broad[k] - depth[k]).clamp(-0.5 * mean, 0.85 * broad[k].max(0.0)) * edge(k), 0.0))
            .collect();
        plane(&mut b, n, false);
        let us = [0.28f32, 0.5, 0.85, 1.4, 2.3, 3.8];
        let ws: Vec<Vec<f32>> = us
            .iter()
            .map(|u| {
                if *u > 2.2 * top {
                    vec![]
                } else {
                    standing(&b, n, l, (u * ux, u * uy), mean, q.g, q.tension)
                }
            })
            .collect();
        for k in 0..n * n {
            let s = o[k][1].hypot(o[k][2]);
            if o[k][0] < 0.01 {
                continue;
            }
            let f = if s <= us[0] {
                0.0
            } else {
                let mut i = 0;
                while i < us.len() - 1 && us[i + 1] < s {
                    i += 1;
                }
                if i == us.len() - 1 {
                    i as f32
                } else {
                    i as f32 + (s / us[i]).ln() / (us[i + 1] / us[i]).ln()
                }
            };
            let i = f as usize;
            let rd = |i: usize| ws.get(i).and_then(|w| w.get(k)).copied().unwrap_or(0.0);
            let z = rd(i) + (rd(i + 1) - rd(i)) * (f - i as f32);
            let cap = (0.45 * o[k][0] + 0.02).min(0.35 * s * s / q.g + 0.004);
            let z = q.waves * z * smooth(0.18, 0.34, s);
            o[k][3] = cap * (z / cap).tanh();
        }
        let at = |i: usize, j: usize, c: usize| o[j * n + i][c];
        let mut src = vec![0f32; n * n];
        for j in 2..n - 2 {
            for i in 2..n - 2 {
                let k = j * n + i;
                let d = o[k][0];
                if d < 0.02 {
                    continue;
                }
                let (u, v) = (o[k][1], o[k][2]);
                let s = u.hypot(v);
                let fr = s / (q.g * d).sqrt();
                let st = ((at(i + 1, j, 3) - at(i - 1, j, 3)).hypot(at(i, j + 1, 3) - at(i, j - 1, 3)))
                    / (2.0 * dx);
                let (a, b) = (u / s.max(1e-3), v / s.max(1e-3));
                let sl = |x: i32, y: i32| {
                    let m = ((j as i32 + y) as usize) * n + (i as i32 + x) as usize;
                    o[m][1].hypot(o[m][2])
                };
                let slow = -((sl(1, 0) - sl(-1, 0)) * a + (sl(0, 1) - sl(0, -1)) * b) / (2.0 * dx);
                src[k] = 1.0 * smooth(0.95, 1.9, fr) * smooth(0.5, 1.3, s) * smooth(0.04, 0.16, d)
                    + 1.6 * smooth(0.20, 0.45, st) * smooth(0.4, 1.0, s)
                    + 0.7 * smooth(0.6, 3.0, slow) * smooth(0.6, 1.4, s);
            }
        }
        let ro = &o;
        let mut fo = vec![(0f32, 0f32); n * n];
        rows(&mut fo, n, &|j, r| {
            for (i, v) in r.iter_mut().enumerate() {
                if ro[j * n + i][0] < 0.004 {
                    continue;
                }
                let (mut x, mut y) = (i as f32, j as f32);
                let (mut a, mut c, mut b) = (0.0f32, 0.0f32, 0.0f32);
                for _ in 0..110 {
                    if x < 1.0 || y < 1.0 || x >= n as f32 - 2.0 || y >= n as f32 - 2.0 {
                        break;
                    }
                    let k = y as usize * n + x as usize;
                    let (u, w) = (ro[k][1], ro[k][2]);
                    let s = u.hypot(w).max(0.02);
                    let dt = (1.3 * dx / s).min(0.8);
                    let q1 = src[k] * dt;
                    c += q1 * (-a / q.life).exp();
                    b += q1 * (-a / 0.7).exp();
                    a += dt;
                    if a > 5.0 * q.life {
                        break;
                    }
                    x -= u * dt / dx;
                    y -= w * dt / dx;
                }
                *v = (1.0 - (-1.5 * c).exp(), 1.0 - (-1.8 * b).exp());
            }
        });
        for k in 0..n * n {
            o[k][4] = fo[k].0;
            o[k][5] = fo[k].1;
        }
        Flow { n, dx, x0, y0, a: o }
    }

    pub fn at(&self, x: f32, y: f32) -> ([f32; 7], f32) {
        let (u, v) = ((x - self.x0) / self.dx, (y - self.y0) / self.dx);
        let n = self.n as f32;
        if !(u >= 0.0 && v >= 0.0 && u < n - 1.001 && v < n - 1.001) {
            return ([0.0; 7], 0.0);
        }
        let (i, j) = (u as usize, v as usize);
        let (p, q) = (u - i as f32, v - j as f32);
        let k = j * self.n + i;
        let (a, b, c, d) = (&self.a[k], &self.a[k + 1], &self.a[k + self.n], &self.a[k + self.n + 1]);
        let mut o = [0.0; 7];
        for e in 0..7 {
            o[e] = (a[e] * (1.0 - p) + b[e] * p) * (1.0 - q) + (c[e] * (1.0 - p) + d[e] * p) * q;
        }
        (o, smooth(0.01, 0.09, u.min(v).min(n - 1.0 - u).min(n - 1.0 - v) / n))
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    fn ask(bed: &(dyn Fn(f32, f32) -> f32 + Sync)) -> Flow {
        Flow::new(&Ask {
            at: (0.0, 0.0),
            n: 256,
            dx: 0.1,
            bed,
            level: &|_, _| 0.0,
            way: (1.0, 0.0),
            speed: 0.9,
            g: 9.81,
            tension: 7.4e-5,
            life: 4.0,
            waves: 1.0,
        })
    }
    #[test]
    fn volume_is_kept() {
        let f = ask(&|x, y| {
            if (x + 2.0).hypot(y - 1.0) < 1.2 || (x - 4.0).hypot(y + 2.0) < 0.9 {
                0.3
            } else {
                -0.6 * (1.0 - (y / 9.0f32).powi(2))
            }
        });
        let through = |i: usize| {
            (1..255)
                .map(|j| {
                    let a = f.a[j * 256 + i];
                    a[0].max(0.03) * a[1]
                })
                .sum::<f32>()
        };
        let q = through(40);
        for i in [80, 100, 120, 160, 210] {
            let r = through(i) / q;
            assert!((r - 1.0).abs() < 0.06, "{i}: {r}");
        }
    }
    #[test]
    fn fast_in_the_middle_slack_behind_stones() {
        let f = ask(&|x, y| if x.hypot(y) < 0.8 { 0.4 } else { -0.7 * (1.0 - (y / 10.0f32).powi(2)) });
        let s = |x: f32, y: f32| {
            let a = f.at(x, y).0;
            a[1].hypot(a[2])
        };
        assert!(s(-6.0, 0.0) > 1.4 * s(-6.0, 7.5));
        assert!(s(1.4, 0.0) < 0.5 * s(1.4, 2.0), "{} {}", s(1.4, 0.0), s(1.4, 2.0));
    }
    #[test]
    fn standing_waves_have_their_length() {
        let n = 512;
        let dx = 0.05;
        let u = 1.0f32;
        let mut b: Vec<C> = (0..n * n)
            .map(|k| {
                let x = (k % n) as f32 * dx - 8.0;
                ((-(x / 0.15f32).powi(2)).exp() * 0.02, 0.0)
            })
            .collect();
        plane(&mut b, n, false);
        let z = standing(&b, n, n as f32 * dx, (u, 0.0), 0.25, 9.81, 0.0);
        let row: Vec<f32> = z[0..n].to_vec();
        let bent: Vec<f32> = (0..n).map(|i| row[(i + 6) % n] + row[(i + n - 6) % n] - 2.0 * row[i]).collect();
        let up: f32 = bent[60..130].iter().map(|v| v * v).sum();
        let dn: f32 = bent[190..260].iter().map(|v| v * v).sum();
        assert!(dn > 8.0 * up, "{dn} {up}");
        let mut c = vec![];
        for i in 175..300 {
            if row[i] < 0.0 && row[i + 1] >= 0.0 {
                c.push(i as f32 - row[i] / (row[i + 1] - row[i]));
            }
        }
        let l = (c[2] - c[0]) * 0.5 * dx;
        assert!((l - 0.63).abs() < 0.07, "length {l}");
    }
}
