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
    let [x, y, z] = d;
    let (face, normal, u, v) = if x.abs() >= y.abs() && x.abs() >= z.abs() {
        (0, x, y, z)
    } else if y.abs() >= z.abs() {
        (2, y, z, x)
    } else {
        (4, z, x, y)
    };
    (face + usize::from(normal < 0.0), u / normal.abs(), v / normal.abs())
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
    rows: Vec<(u32, f32)>,
}
#[inline(always)]
fn bucket(x: f32, n: usize) -> usize {
    ((x + 1.0) * n as f32) as usize
}

fn rows(n: usize) -> Vec<(u32, f32)> {
    let row = |x: f32| ((turn(x) * n as f32) as usize).min(n - 1);
    let mut rows = Vec::with_capacity(2 * n + 1);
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
        // source: cube face rows span at least pi/(2n) in tangent space, wider than one bucket
        let bin = bucket(high, n);
        assert!(bin >= rows.len(), "Increase tangent resolution so each bucket contains at most one row boundary");
        rows.resize(bin + 1, ((k - 1) as u32, high));
    }
    rows.resize(2 * n + 1, ((n - 1) as u32, f32::INFINITY));
    rows
}

#[test]
fn charter_row_bins_keep_both_sides_of_each_boundary() {
    for side in [4, 9, 16, 64, 128, 512] {
        let bins = rows(side);
        assert_eq!(bins.len(), 2 * side + 1);
        for &(k, cut) in &bins {
            if cut.is_finite() {
                assert_eq!(bins[bucket(cut, side)], (k, cut));
                let x = cut.next_down();
                let (base, limit) = bins[bucket(x, side)];
                assert_eq!(base + u32::from(x >= limit), k);
            }
        }
    }
}
impl Grid {
    #[cfg(test)]
    pub fn new(n: usize) -> Grid {
        steps::finish(Self::build(n))
    }
    pub async fn build(n: usize) -> Grid {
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
                if y % 8 == 0 { steps::pause().await; }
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
        steps::pause().await;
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
        steps::pause().await;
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
        let q = |x: f32| {
            let (row, cut) = self.rows[bucket(x, n)];
            row as usize + usize::from(x >= cut)
        };
        f * n * n + q(v) * n + q(u)
    }
    pub fn four(&self, d: V) -> ([usize; 4], [f32; 4]) {
        let n = self.n as i32;
        let (f, u, v) = place(d);
        let (x, y) = (u * n as f32 - 0.5, v * n as f32 - 0.5);
        let (i, j) = (x.floor() as i32, y.floor() as i32);
        let (p, q) = (x - i as f32, y - j as f32);
        let cells = if i >= 0 && j >= 0 && i + 1 < n && j + 1 < n {
            let k = f * self.n * self.n + (j * n + i) as usize;
            [k, k + 1, k + self.n, k + self.n + 1]
        } else {
            [self.over(f, i, j), self.over(f, i + 1, j),
             self.over(f, i, j + 1), self.over(f, i + 1, j + 1)]
        };
        (
            cells,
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
    pub fn each<F: Fn(usize, &mut [f32]) + Sync>(&self, f: F, out: P) {
        let b = self.n * self.n / 4;
        par(self.c / b, |k| {
            for i in k * b..(k + 1) * b {
                f(i, out.slice(i, 1))
            }
        });
    }
}

#[test]
fn charter_four_visits_the_same_cells_across_faces_and_interiors() {
    let grid = Grid::new(9);
    for face in 0..6 {
        for y in 0..9 {
            for x in 0..9 {
                let d = chart(face, x as f64 + 0.75, y as f64 + 0.75, grid.n);
                let expected = [(x, y), (x + 1, y), (x, y + 1), (x + 1, y + 1)]
                    .map(|(a, b)| grid.over(face, a, b));
                assert_eq!(grid.four(d).0, expected);
            }
        }
    }
}

#[test]
fn charter_axes_keep_face_order_at_ties() {
    assert_eq!(side([-1.0, 1.0, -1.0]), (1, 1.0, -1.0));
    assert_eq!(side([0.25, -0.5, 0.5]), (3, 1.0, 0.5));
    assert_eq!(side([-0.25, 0.5, -1.0]), (5, -0.25, 0.5));
}
