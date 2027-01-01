use crate::math::*;
pub type V = [f32; 3];
#[inline(always)]
pub fn dot(a: V, b: V) -> f32 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
#[inline(always)]
pub fn cross(a: V, b: V) -> V {
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
#[inline(always)]
pub fn mad(a: V, b: V, s: f32) -> V {
    [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s]
}
#[inline(always)]
pub fn scale(a: V, s: f32) -> V {
    [a[0] * s, a[1] * s, a[2] * s]
}
#[inline(always)]
pub fn sub(a: V, b: V) -> V {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
#[inline(always)]
pub fn len(a: V) -> f32 {
    dot(a, a).sqrt()
}
#[inline(always)]
pub fn unit(a: V) -> V {
    scale(a, 1.0 / len(a).max(1e-20))
}
#[inline(always)]
pub fn east(d: V) -> V {
    let r = (d[0] * d[0] + d[1] * d[1]).sqrt();
    if r < 1e-6 {
        [0.0, 1.0, 0.0]
    } else {
        [-d[1] / r, d[0] / r, 0.0]
    }
}
fn tan(x: f64) -> f64 {
    sin(x) / cos(x)
}
#[inline]
pub fn atan(x: f32) -> f32 {
    let h = |x: f32| x / (1.0 + (1.0 + x * x).sqrt());
    let y = h(h(x));
    let z = y * y;
    4.0 * y * (1.0 - z * (1.0 / 3.0 - z * (0.2 - z * (1.0 / 7.0 - z * (1.0 / 9.0 - z / 11.0)))))
}
pub fn asin(x: f32) -> f32 {
    let c = (1.0 - x * x).max(0.0).sqrt();
    if x.abs() <= c {
        atan(x / c.max(1e-9))
    } else {
        (std::f32::consts::FRAC_PI_2 - atan(c / x.abs())) * x.signum()
    }
}

pub fn chart(f: usize, x: f64, y: f64, n: usize) -> V {
    let q = std::f64::consts::FRAC_PI_4;
    let u = tan((x / n as f64 * 2.0 - 1.0) * q);
    let v = tan((y / n as f64 * 2.0 - 1.0) * q);
    let w = if f & 1 == 1 { -1.0 } else { 1.0 };
    let r = 1.0 / (u * u + v * v + 1.0).sqrt();
    let p = if f < 2 {
        [w, u, v]
    } else if f < 4 {
        [v, w, u]
    } else {
        [u, v, w]
    };
    [(p[0] * r) as f32, (p[1] * r) as f32, (p[2] * r) as f32]
}

#[inline(always)]
fn side(d: V) -> (usize, f32, f32) {
    let a = [d[0].abs(), d[1].abs(), d[2].abs()];
    let k = if a[0] >= a[1] && a[0] >= a[2] {
        0
    } else if a[1] >= a[2] {
        1
    } else {
        2
    };
    let w = a[k];
    let f = 2 * k + (d[k] < 0.0) as usize;
    (f, d[(k + 1) % 3] / w, d[(k + 2) % 3] / w)
}
#[inline(always)]
fn turn(x: f32) -> f32 {
    (atan(x) * (4.0 / std::f32::consts::PI) + 1.0) * 0.5
}
#[inline(always)]
pub fn place(d: V) -> (usize, f32, f32) {
    let (f, u, v) = side(d);
    (f, turn(u), turn(v))
}
pub struct Grid {
    pub n: usize,
    pub c: usize,
    pub dir: Vec<V>,
    pub area: Vec<f32>,
    pub nb: Vec<[u32; 4]>,
    pub el: Vec<[f32; 4]>,
    pub geo: Vec<[f32; 4]>,
    pub nrm: Vec<[V; 4]>,
    pub lat: Vec<f32>,
    rows: Vec<f32>,
}
/// Where each row of cells begins on a face, in tangents of its angle: the first number that `place` puts into it.
fn rows(n: usize) -> Vec<f32> {
    let row = |x: f32| ((turn(x) * n as f32) as usize).min(n - 1);
    let mut o = vec![f32::NEG_INFINITY];
    for k in 1..n {
        let (mut low, mut high) = (-1.0f32, 1.0f32);
        loop {
            let mid = low + (high - low) * 0.5;
            if mid <= low || mid >= high {
                break;
            }
            if row(mid) >= k {
                high = mid
            } else {
                low = mid
            }
        }
        o.push(high)
    }
    o.push(f32::INFINITY);
    o
}
impl Grid {
    pub fn new(n: usize) -> Grid {
        let c = 6 * n * n;
        let mut g = Grid {
            n,
            c,
            dir: vec![[0.0; 3]; c],
            area: vec![0.0; c],
            nb: vec![[0; 4]; c],
            el: vec![[0.0; 4]; c],
            geo: vec![[0.0; 4]; c],
            nrm: vec![[[0.0; 3]; 4]; c],
            lat: vec![0.0; c],
            rows: rows(n),
        };
        for f in 0..6 {
            for y in 0..n {
                for x in 0..n {
                    let i = f * n * n + y * n + x;
                    let (xf, yf) = (x as f64, y as f64);
                    g.dir[i] = chart(f, xf + 0.5, yf + 0.5, n);
                    g.lat[i] = asin(g.dir[i][2]);
                    let k = [
                        chart(f, xf, yf, n),
                        chart(f, xf + 1.0, yf, n),
                        chart(f, xf + 1.0, yf + 1.0, n),
                        chart(f, xf, yf + 1.0, n),
                    ];
                    let tri = |a: V, b: V, c: V| 0.5 * len(cross(sub(b, a), sub(c, a)));
                    g.area[i] = tri(k[0], k[1], k[2]) + tri(k[0], k[2], k[3]);
                    for (q, (dx, dy, a, b)) in
                        [(-1.0, 0.0, 0, 3), (1.0, 0.0, 1, 2), (0.0, -1.0, 0, 1), (0.0, 1.0, 3, 2)]
                            .into_iter()
                            .enumerate()
                    {
                        let o = chart(f, xf + 0.5 + dx, yf + 0.5 + dy, n);
                        g.nb[i][q] = g.cell(o) as u32;
                        let e = sub(k[b], k[a]);
                        let m = unit([k[a][0] + k[b][0], k[a][1] + k[b][1], k[a][2] + k[b][2]]);
                        let mut w = unit(cross(e, m));
                        let d = sub(o, g.dir[i]);
                        if dot(w, d) < 0.0 {
                            w = scale(w, -1.0)
                        }
                        g.el[i][q] = len(e);
                        g.nrm[i][q] = w;
                    }
                }
            }
        }
        let t: f64 = g.area.iter().map(|&a| a as f64).sum();
        let k = (4.0 * std::f64::consts::PI / t) as f32;
        for a in g.area.iter_mut() {
            *a *= k
        }
        for i in 0..c {
            for q in 0..4 {
                let j = g.nb[i][q] as usize;
                let d = len(sub(g.dir[j], g.dir[i]));
                g.geo[i][q] = g.el[i][q] / d;
            }
        }
        for i in 0..c {
            for q in 0..4 {
                let j = g.nb[i][q] as usize;
                if j > i {
                    let p = g.back(i, j);
                    g.el[j][p] = g.el[i][q];
                    g.geo[j][p] = g.geo[i][q];
                    g.nrm[j][p] = scale(g.nrm[i][q], -1.0);
                }
            }
        }
        g
    }
    pub fn back(&self, i: usize, j: usize) -> usize {
        self.nb[j].iter().position(|&k| k as usize == i).expect("neighbours know each other")
    }
    #[inline(always)]
    pub fn cell(&self, d: V) -> usize {
        let (f, u, v) = side(d);
        let n = self.n;
        // source: OURS, x (1.273 - 0.273 |x|) stands within 0.005 of 4/pi atan x, a third of a row of 64; the table then settles which side of the line
        let q = |x: f32| {
            let near = (x * (1.273 - 0.273 * x.abs()) + 1.0) * 0.5 * n as f32;
            let mut k = (near.max(0.0) as usize).min(n - 1);
            while x < self.rows[k] {
                k -= 1
            }
            while x >= self.rows[k + 1] {
                k += 1
            }
            k
        };
        f * n * n + q(v) * n + q(u)
    }
    pub fn four(&self, d: V) -> ([usize; 4], [f32; 4]) {
        let n = self.n as i32;
        let (f, u, v) = place(d);
        let (x, y) = (u * n as f32 - 0.5, v * n as f32 - 0.5);
        let (i, j) = (x.floor() as i32, y.floor() as i32);
        let (p, q) = (x - i as f32, y - j as f32);
        let at = |a: i32, b: i32| {
            if a >= 0 && b >= 0 && a < n && b < n {
                f * self.n * self.n + (b * n + a) as usize
            } else {
                self.over(f, a, b)
            }
        };
        (
            [at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)],
            [(1.0 - p) * (1.0 - q), p * (1.0 - q), (1.0 - p) * q, p * q],
        )
    }
    pub fn over(&self, f: usize, a: i32, b: i32) -> usize {
        let n = self.n as i32;
        let (ox, oy) = (a < 0 || a >= n, b < 0 || b >= n);
        let (a1, b1) = (a.clamp(0, n - 1), b.clamp(0, n - 1));
        let c = f * self.n * self.n + (b1 * n + a1) as usize;
        if ox {
            self.nb[c][(a >= n) as usize] as usize
        } else if oy {
            self.nb[c][2 + (b >= n) as usize] as usize
        } else {
            c
        }
    }
    pub fn blur(&self, a: &[f32], k: usize) -> Vec<f32> {
        let [out] = self.blurs([(a, k)]);
        out
    }
    /// source: OURS, fields spread over the same neighbours in one walk, each taken out after its own number of steps
    pub fn blurs<const N: usize>(&self, fields: [(&[f32], usize); N]) -> [Vec<f32>; N] {
        let mut s: Vec<[f32; N]> = (0..self.c).map(|i| fields.map(|(a, _)| a[i])).collect();
        let mut t = s.clone();
        let mut out = fields.map(|(a, k)| if k == 0 { a.to_vec() } else { vec![] });
        for step in 1..=fields.iter().map(|f| f.1).max().unwrap_or(0) {
            for (o, (own, b)) in t.iter_mut().zip(s.iter().zip(&self.nb)) {
                let [b0, b1, b2, b3] = b.map(|j| &s[j as usize]);
                for z in 0..N {
                    o[z] = 0.4 * own[z] + 0.15 * (b0[z] + b1[z] + b2[z] + b3[z])
                }
            }
            std::mem::swap(&mut s, &mut t);
            for (z, field) in out.iter_mut().enumerate() {
                if fields[z].1 == step {
                    *field = s.iter().map(|x| x[z]).collect()
                }
            }
        }
        out
    }
    pub fn each<F: Fn(usize, &mut [f32]) + Sync>(&self, f: F, out: P) {
        let b = self.n * self.n / 4;
        par(self.c / b, |k| {
            for i in k * b..(k + 1) * b {
                f(i, out.slice(i, 1))
            }
        });
    }
}
