//! The planet as six squares of N x N cells, the same sectors and equal-angle cells as `planet-land/land.ts` (Globe). Every cell has four
//! neighbours, also across sector edges and at the eight corners, so what leaves one cell enters another and nothing is lost at a seam.
use crate::exact::*;
pub type V = [f32; 3];
#[inline(always)] pub fn dot(a: V, b: V) -> f32 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
#[inline(always)] pub fn cross(a: V, b: V) -> V { [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] }
#[inline(always)] pub fn mad(a: V, b: V, s: f32) -> V { [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s] }
#[inline(always)] pub fn scale(a: V, s: f32) -> V { [a[0] * s, a[1] * s, a[2] * s] }
#[inline(always)] pub fn sub(a: V, b: V) -> V { [a[0] - b[0], a[1] - b[1], a[2] - b[2]] }
#[inline(always)] pub fn len(a: V) -> f32 { dot(a, a).sqrt() }
#[inline(always)] pub fn unit(a: V) -> V { scale(a, 1.0 / len(a).max(1e-20)) }
/// East and north at a direction; at a pole, some fixed pair.
#[inline(always)] pub fn east(d: V) -> V { let r = (d[0] * d[0] + d[1] * d[1]).sqrt(); if r < 1e-6 { [0.0, 1.0, 0.0] } else { [-d[1] / r, d[0] / r, 0.0] } }
fn tan(x: f64) -> f64 { sin(x) / cos(x) }
/// Angle whose tangent is x, for |x| <= about 1.3 (series after two halvings), in own arithmetic.
#[inline] pub fn atan(x: f32) -> f32 { let h = |x: f32| x / (1.0 + (1.0 + x * x).sqrt()); let y = h(h(x)); let z = y * y; 4.0 * y * (1.0 - z * (1.0 / 3.0 - z * (0.2 - z * (1.0 / 7.0 - z * (1.0 / 9.0 - z / 11.0))))) }
/// Arc sine and full-circle angle from `atan`.
pub fn asin(x: f32) -> f32 { let c = (1.0 - x * x).max(0.0).sqrt(); if x.abs() <= c { atan(x / c.max(1e-9)) } else { (std::f32::consts::FRAC_PI_2 - atan(c / x.abs())) * x.signum() } }
pub fn atan2(y: f32, x: f32) -> f32 { let pi = std::f32::consts::PI; if x.abs() >= y.abs() { let a = atan(y / if x == 0.0 { 1e-20 } else { x }); if x >= 0.0 { a } else if y >= 0.0 { a + pi } else { a - pi } } else { let a = atan(x / y); if y > 0.0 { pi / 2.0 - a } else { -pi / 2.0 - a } } }
/// Direction of a point of sector f, coordinates in cells (0..N).
pub fn chart(f: usize, x: f64, y: f64, n: usize) -> V {
    let q = std::f64::consts::FRAC_PI_4; let u = tan((x / n as f64 * 2.0 - 1.0) * q); let v = tan((y / n as f64 * 2.0 - 1.0) * q); let w = if f & 1 == 1 { -1.0 } else { 1.0 }; let r = 1.0 / (u * u + v * v + 1.0).sqrt();
    let p = if f < 2 { [w, u, v] } else if f < 4 { [v, w, u] } else { [u, v, w] }; [(p[0] * r) as f32, (p[1] * r) as f32, (p[2] * r) as f32]
}
/// Sector and coordinates in 0..1 of a direction.
#[inline(always)] pub fn place(d: V) -> (usize, f32, f32) {
    let a = [d[0].abs(), d[1].abs(), d[2].abs()]; let k = if a[0] >= a[1] && a[0] >= a[2] { 0 } else if a[1] >= a[2] { 1 } else { 2 }; let w = a[k]; let f = 2 * k + (d[k] < 0.0) as usize; let (u, v) = (d[(k + 1) % 3] / w, d[(k + 2) % 3] / w);
    let t = |x: f32| (atan(x) * (4.0 / std::f32::consts::PI) + 1.0) * 0.5; (f, t(u), t(v))
}
pub struct Grid { pub n: usize, pub c: usize, pub dir: Vec<V>, /** on the unit sphere */ pub area: Vec<f32>, pub nb: Vec<[u32; 4]>, /** edge length on the unit sphere */ pub el: Vec<[f32; 4]>, /** edge length over distance between centres */ pub geo: Vec<[f32; 4]>, /** outward level normal of each edge */ pub nrm: Vec<[V; 4]>, pub lat: Vec<f32> }
impl Grid {
    pub fn new(n: usize) -> Grid {
        let c = 6 * n * n; let mut g = Grid { n, c, dir: vec![[0.0; 3]; c], area: vec![0.0; c], nb: vec![[0; 4]; c], el: vec![[0.0; 4]; c], geo: vec![[0.0; 4]; c], nrm: vec![[[0.0; 3]; 4]; c], lat: vec![0.0; c] };
        for f in 0..6 { for y in 0..n { for x in 0..n { let i = f * n * n + y * n + x; let (xf, yf) = (x as f64, y as f64); g.dir[i] = chart(f, xf + 0.5, yf + 0.5, n); g.lat[i] = asin(g.dir[i][2]);
            let k = [chart(f, xf, yf, n), chart(f, xf + 1.0, yf, n), chart(f, xf + 1.0, yf + 1.0, n), chart(f, xf, yf + 1.0, n)];
            let tri = |a: V, b: V, c: V| 0.5 * len(cross(sub(b, a), sub(c, a))); g.area[i] = tri(k[0], k[1], k[2]) + tri(k[0], k[2], k[3]);
            for (q, (dx, dy, a, b)) in [(-1.0, 0.0, 0, 3), (1.0, 0.0, 1, 2), (0.0, -1.0, 0, 1), (0.0, 1.0, 3, 2)].into_iter().enumerate() {
                let o = chart(f, xf + 0.5 + dx, yf + 0.5 + dy, n); g.nb[i][q] = g.cell(o) as u32; let e = sub(k[b], k[a]); let m = unit([k[a][0] + k[b][0], k[a][1] + k[b][1], k[a][2] + k[b][2]]); let mut w = unit(cross(e, m)); let d = sub(o, g.dir[i]); if dot(w, d) < 0.0 { w = scale(w, -1.0) } g.el[i][q] = len(e); g.nrm[i][q] = w; } } } }
        let t: f64 = g.area.iter().map(|&a| a as f64).sum(); let k = (4.0 * std::f64::consts::PI / t) as f32; for a in g.area.iter_mut() { *a *= k }
        for i in 0..c { for q in 0..4 { let j = g.nb[i][q] as usize; let d = len(sub(g.dir[j], g.dir[i])); g.geo[i][q] = g.el[i][q] / d; } }
        // both sides of an edge hold the very same numbers, whichever sector they were made in
        for i in 0..c { for q in 0..4 { let j = g.nb[i][q] as usize; if j > i { let p = g.back(i, j); g.el[j][p] = g.el[i][q]; g.geo[j][p] = g.geo[i][q]; g.nrm[j][p] = scale(g.nrm[i][q], -1.0); } } } g
    }
    pub fn back(&self, i: usize, j: usize) -> usize { self.nb[j].iter().position(|&k| k as usize == i).expect("neighbours know each other") }
    #[inline(always)] pub fn cell(&self, d: V) -> usize { let (f, u, v) = place(d); let n = self.n; let q = |t: f32| ((t * n as f32) as usize).min(n - 1); f * n * n + q(v) * n + q(u) }
    /// Slope of a field, per radian: the plane that best fits the four neighbours. Exact for a plane on any skewed cell, so sector edges do not show.
    pub fn grad(&self, a: &[f32], i: usize) -> V { let d = self.dir[i]; let e = self.nrm[i][1]; let e = unit(mad(e, d, -dot(e, d))); let f = cross(d, e); let (mut xx, mut xy, mut yy, mut x, mut y) = (0.0, 0.0, 0.0, 0.0, 0.0); for q in 0..4 { let j = self.nb[i][q] as usize; let p = sub(self.dir[j], d); let (u, v) = (dot(p, e), dot(p, f)); let w = a[j] - a[i]; xx += u * u; xy += u * v; yy += v * v; x += u * w; y += v * w; } let det = 1.0 / (xx * yy - xy * xy); mad(scale(e, (x * yy - y * xy) * det), f, (y * xx - x * xy) * det) }
    /// What a plain exchange between centres misses where cells are not square: for each cell, the sum over its edges of strength times edge length times
    /// slope along (edge normal less the line between centres). Equal and opposite on the two sides, so it moves things and makes none.
    pub fn skew(&self, a: &[f32], w: &[[f32; 4]]) -> Vec<f32> { let mut g = vec![[0f32; 3]; self.c]; let gp = P(g.as_mut_ptr() as *mut f32); let b = self.n * self.n / 4; par(self.c / b, |k| for i in k * b..(k + 1) * b { gp.slice(3 * i, 3).copy_from_slice(&self.grad(a, i)) }); let mut o = vec![0f32; self.c]; let g = &g;
        self.each(|i, x| { let mut s = 0.0; for q in 0..4 { let j = self.nb[i][q] as usize; let (lo, hi, sg) = if i < j { (i, j, 1.0) } else { (j, i, -1.0) }; let t = unit(sub(self.dir[hi], self.dir[lo])); let n = scale(self.nrm[i][q], sg); let m = sub(n, t); s += sg * w[i][q] / self.geo[i][q] * self.el[i][q] * 0.5 * dot([g[lo][0] + g[hi][0], g[lo][1] + g[hi][1], g[lo][2] + g[hi][2]], m); } x[0] = s; }, P(o.as_mut_ptr())); o }
    /// Smooth reading at any direction: bilinear between cell centres, with cells past a sector edge taken from the next sector.
    #[inline] pub fn read(&self, a: &[f32], d: V) -> f32 { let (k, w) = self.four(d); a[k[0]] * w[0] + a[k[1]] * w[1] + a[k[2]] * w[2] + a[k[3]] * w[3] }
    pub fn four(&self, d: V) -> ([usize; 4], [f32; 4]) {
        let n = self.n as i32; let (f, u, v) = place(d); let (x, y) = (u * n as f32 - 0.5, v * n as f32 - 0.5); let (i, j) = (x.floor() as i32, y.floor() as i32); let (p, q) = (x - i as f32, y - j as f32);
        let at = |a: i32, b: i32| if a >= 0 && b >= 0 && a < n && b < n { f * self.n * self.n + (b * n + a) as usize } else { self.over(f, a, b) }; ([at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)], [(1.0 - p) * (1.0 - q), p * (1.0 - q), (1.0 - p) * q, p * q])
    }
    /// Cell just past an edge; past a corner, the nearer of the two beside it.
    pub fn over(&self, f: usize, a: i32, b: i32) -> usize { let n = self.n as i32; let (ox, oy) = (a < 0 || a >= n, b < 0 || b >= n); let (a1, b1) = (a.clamp(0, n - 1), b.clamp(0, n - 1)); let c = f * self.n * self.n + (b1 * n + a1) as usize; if ox { self.nb[c][(a >= n) as usize] as usize } else if oy { self.nb[c][2 + (b >= n) as usize] as usize } else { c } }
    /// Repeated averaging with the neighbours: a bell of about sqrt(k) cells.
    pub fn blur(&self, a: &[f32], k: usize) -> Vec<f32> { let mut s = a.to_vec(); let mut t = s.clone(); for _ in 0..k { let p = P(t.as_mut_ptr()); let sr = &s; self.each(|i, o| o[0] = { let b = &self.nb[i]; 0.4 * sr[i] + 0.15 * (sr[b[0] as usize] + sr[b[1] as usize] + sr[b[2] as usize] + sr[b[3] as usize]) }, p); std::mem::swap(&mut s, &mut t); } s }
    /// The same width of bell, made on a grid coarser by 4 and read back smoothly.
    pub fn wide(&self, a: &[f32], k: usize) -> Vec<f32> { if k < 32 || self.n < 64 { return self.blur(a, k) } static KEEP: std::sync::Mutex<Vec<std::sync::Arc<Grid>>> = std::sync::Mutex::new(vec![]); let m = self.n / 4; let q = { let mut l = KEEP.lock().unwrap(); if let Some(q) = l.iter().find(|q| q.n == m) { q.clone() } else { let q = std::sync::Arc::new(Grid::new(m)); l.push(q.clone()); q } };
        let n = self.n; let (mut s, mut w) = (vec![0f32; q.c], vec![0f32; q.c]); for i in 0..self.c { let k = i / (n * n) * m * m + i / n % n / 4 * m + i % n / 4; s[k] += a[i] * self.area[i]; w[k] += self.area[i]; } for i in 0..q.c { s[i] /= w[i] } let s = q.blur(&s, k / 16); let mut o = vec![0f32; self.c]; self.each(|i, x| x[0] = q.read(&s, self.dir[i]), P(o.as_mut_ptr())); o }
    /// f(cell, its output) over all cells, in blocks on the threads.
    pub fn each<F: Fn(usize, &mut [f32]) + Sync>(&self, f: F, out: P) { let b = self.n * self.n / 4; par(self.c / b, |k| for i in k * b..(k + 1) * b { f(i, out.slice(i, 1)) }); }
    pub fn mean(&self, a: &[f32]) -> f32 { let mut s = 0f64; for i in 0..self.c { s += (a[i] * self.area[i]) as f64 } (s / (4.0 * std::f64::consts::PI)) as f32 }
}
/// Sparse balance: (c + sum of w) x - sum of w x(neighbour) = b, when `own` is the plain sum; own may differ for conserved flow. Solved by multigrid with fixed counts.
pub struct Op { pub n: usize, pub w: Vec<[f32; 4]>, pub own: Vec<f32> }
pub struct Tower { nb: Vec<Vec<[u32; 4]>>, ns: Vec<usize> }
impl Tower {
    pub fn new(g: &Grid) -> Tower { let (mut nb, mut ns) = (vec![g.nb.clone()], vec![g.n]); while *ns.last().unwrap() > 4 && ns.last().unwrap() % 2 == 0 { let n = *ns.last().unwrap(); let m = n / 2; let f = nb.last().unwrap(); let par_ = |c: usize| { let (s, y, x) = (c / (n * n), c / n % n, c % n); (s * m * m + y / 2 * m + x / 2) as u32 };
        let mut t = vec![[0u32; 4]; 6 * m * m]; for s in 0..6 { for y in 0..m { for x in 0..m { let c = |a: usize, b: usize| s * n * n + (2 * y + b) * n + 2 * x + a; t[s * m * m + y * m + x] = [par_(f[c(0, 0)][0] as usize), par_(f[c(1, 0)][1] as usize), par_(f[c(0, 0)][2] as usize), par_(f[c(0, 1)][3] as usize)]; } } } nb.push(t); ns.push(m); } Tower { nb, ns } }
    /// dif: exchange with each neighbour (symmetric); adv: what is carried in from it; own: everything that leaves or is lost, without dif.
    pub fn solve(&self, dif: &[[f32; 4]], adv: &[[f32; 4]], own: &[f32], b: &[f32], x: &mut [f32], cycles: usize) {
        let mut ops = vec![]; let (mut d, mut a, mut o) = (dif.to_vec(), adv.to_vec(), own.to_vec());
        for l in 0..self.ns.len() { let n = self.ns[l]; ops.push(Op { n, w: d.iter().zip(&a).map(|(p, q)| [p[0] + q[0], p[1] + q[1], p[2] + q[2], p[3] + q[3]]).collect(), own: o.iter().zip(&d).map(|(p, q)| p + q[0] + q[1] + q[2] + q[3]).collect() }); if l + 1 == self.ns.len() { break }
            let m = n / 2; let (mut d2, mut a2, mut o2) = (vec![[0f32; 4]; 6 * m * m], vec![[0f32; 4]; 6 * m * m], vec![0f32; 6 * m * m]);
            for s in 0..6 { for y in 0..m { for q in 0..m { let k = s * m * m + y * m + q; let c = |i: usize, j: usize| s * n * n + (2 * y + j) * n + 2 * q + i; let e = [[c(0, 0), c(0, 1)], [c(1, 0), c(1, 1)], [c(0, 0), c(1, 0)], [c(0, 1), c(1, 1)]];
                for z in 0..4 { d2[k][z] = 0.5 * (d[e[z][0]][z] + d[e[z][1]][z]); a2[k][z] = a[e[z][0]][z] + a[e[z][1]][z]; }
                // carried water that only moves inside the coarse cell cancels
                let all = [c(0, 0), c(1, 0), c(0, 1), c(1, 1)]; let inside = a[all[0]][1] + a[all[0]][3] + a[all[1]][0] + a[all[1]][3] + a[all[2]][1] + a[all[2]][2] + a[all[3]][0] + a[all[3]][2]; o2[k] = o[all[0]] + o[all[1]] + o[all[2]] + o[all[3]] - inside; } } }
            d = d2; a = a2; o = o2; }
        for _ in 0..cycles { self.cycle(&ops, 0, b, x) }
    }
    fn sweep(&self, op: &Op, l: usize, b: &[f32], x: &mut Vec<f32>, t: &mut Vec<f32>) {
        let nb = &self.nb[l]; let p = P(t.as_mut_ptr()); let (xs, n2) = (&x[..], op.n * op.n); let go = |lo: usize, hi: usize| { let out = p.slice(lo, hi - lo); for i in lo..hi { let (k, w) = (&nb[i], &op.w[i]); let s = b[i] + w[0] * xs[k[0] as usize] + w[1] * xs[k[1] as usize] + w[2] * xs[k[2] as usize] + w[3] * xs[k[3] as usize]; out[i - lo] = xs[i] + 0.85 * (s / op.own[i].max(1e-20) - xs[i]); } };
        if op.n >= 64 { let q = n2 / 4; par(24, |k| go(k * q, (k + 1) * q)) } else { go(0, 6 * n2) } std::mem::swap(x, t);
    }
    fn cycle(&self, ops: &[Op], l: usize, b: &[f32], x0: &mut [f32]) {
        let op = &ops[l]; let mut x = x0.to_vec(); let mut t = x.clone(); let last = l + 1 == ops.len(); for _ in 0..if last { 40 } else { 2 } { self.sweep(op, l, b, &mut x, &mut t) }
        if !last { let n = op.n; let m = n / 2; let mut r = vec![0f32; 6 * m * m]; let nb = &self.nb[l]; for i in 0..x.len() { let (k, w) = (&nb[i], &op.w[i]); let e = b[i] - op.own[i] * x[i] + w[0] * x[k[0] as usize] + w[1] * x[k[1] as usize] + w[2] * x[k[2] as usize] + w[3] * x[k[3] as usize]; r[i / (n * n) * m * m + i / n % n / 2 * m + i % n / 2] += e; }
            let mut y = vec![0f32; r.len()]; self.cycle(ops, l + 1, &r, &mut y); if l > 0 { self.cycle(ops, l + 1, &r, &mut y) } for i in 0..x.len() { x[i] += y[i / (n * n) * m * m + i / n % n / 2 * m + i % n / 2]; } for _ in 0..2 { self.sweep(op, l, b, &mut x, &mut t) } }
        x0.copy_from_slice(&x);
    }
}
