use crate::{hydro::Hydro, pat::*};
#[derive(Clone, Copy, Debug, Default)]
pub struct Node {
    pub x: f32,
    pub y: f32,
    pub z: f32,
    pub q: f32,
    pub w: f32,
    pub d: f32,
    pub u: f32,
    pub slope: f32,
    pub k: f32,
    pub s: f32,
}
#[derive(Clone, Copy, Debug)]
pub struct At {
    pub s: f32,
    pub n: f32,
    pub v: Node,
    pub tx: f32,
    pub ty: f32,
}
pub struct Course {
    pub p: Vec<Node>,
    cell: f32,
    x0: f32,
    y0: f32,
    nx: i32,
    ny: i32,
    grid: Vec<Vec<u32>>,
}
pub fn space(p: &[[f32; 4]], gap: f32) -> Vec<[f32; 4]> {
    let mut o = vec![p[0]];
    let mut left = gap;
    for i in 1..p.len() {
        let (a, b) = (p[i - 1], p[i]);
        let l = (b[0] - a[0]).hypot(b[1] - a[1]);
        let mut t = left;
        while t <= l {
            let f = t / l;
            let mut c = [0.0; 4];
            for k in 0..4 {
                c[k] = a[k] + (b[k] - a[k]) * f;
            }
            o.push(c);
            t += gap;
        }
        left = t - l;
    }
    o
}
pub fn ease(p: &mut Vec<[f32; 4]>, times: usize) {
    for _ in 0..times {
        let q = p.clone();
        for i in 1..p.len() - 1 {
            for k in 0..4 {
                p[i][k] = 0.25 * q[i - 1][k] + 0.5 * q[i][k] + 0.25 * q[i + 1][k];
            }
        }
    }
}
/// Bends grow because the outer bank is worn by the curve felt upstream (Howard and Knutson 1984, form recalled). Returns the line and the loops that were cut off.
pub fn bends(
    mut p: Vec<[f32; 4]>,
    w: f32,
    steps: usize,
    rate: f32,
    hold: &dyn Fn(f32, f32) -> f32,
    seed: u32,
) -> (Vec<[f32; 4]>, Vec<Vec<[f32; 4]>>) {
    let gap = 0.6 * w;
    p = space(&p, gap);
    let mut lakes = vec![];
    for t in 0..steps {
        let m = p.len();
        let mut run = 0.0f32;
        let mut mv = vec![(0.0f32, 0.0f32); m];
        for i in 1..m - 1 {
            let (a, b, c) = (p[i - 1], p[i], p[i + 1]);
            let (ax, ay, cx, cy) = (b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]);
            let (la, lc) = (ax.hypot(ay) + 1e-6, cx.hypot(cy) + 1e-6);
            let k = ((ax * cy - ay * cx) / (la * lc) * 2.0 / (la + lc) * w).clamp(-0.7, 0.7);
            let keep = (-la / (2.2 * w)).exp();
            run = run * keep + k * (1.0 - keep);
            let push = 2.5 * run - k;
            let (tx, ty) = ((ax + cx) / (la + lc), (ay + cy) / (la + lc));
            let end = (i.min(m - 1 - i) as f32 / 10.0).min(1.0);
            let v = -rate * w * push * end * hold(b[0], b[1]);
            let j = if t < 3 { 0.06 * w * (bit(hash(i as i32, t as i32, 3, seed), 1) - 0.5) } else { 0.0 };
            mv[i] = (-ty * v + j, tx * v + j);
        }
        for i in 0..m {
            p[i][0] += mv[i].0;
            p[i][1] += mv[i].1;
        }
        let mut q = vec![p[0]];
        for i in 1..m {
            let a = *q.last().expect("the new course starts with the first point");
            let b = p[i];
            let l = (b[0] - a[0]).hypot(b[1] - a[1]);
            if l > 1.7 * gap {
                let mut c = [0.0; 4];
                for k in 0..4 {
                    c[k] = 0.5 * (a[k] + b[k]);
                }
                q.push(c);
            }
            if l > 0.45 * gap || i == m - 1 {
                q.push(b);
            }
        }
        p = q;
        if t % 4 == 3 {
            let mut i = 0;
            while i < p.len() {
                let mut j = (i + 80).min(p.len() - 1);
                while j > i + 6 {
                    if (p[i][0] - p[j][0]).hypot(p[i][1] - p[j][1]) < 1.3 * w {
                        lakes.push(p[i..=j].to_vec());
                        p.drain(i + 1..j);
                        break;
                    }
                    j -= 1;
                }
                i += 1;
            }
        }
    }
    ease(&mut p, 3);
    (space(&p, 0.5 * w), lakes)
}
impl Course {
    pub fn new(p: &[[f32; 4]], size: &dyn Fn(f32, f32) -> Hydro) -> Course {
        let n = p.len();
        let mut o: Vec<Node> = vec![];
        let mut s = 0.0;
        for i in 0..n {
            if i > 0 {
                s += (p[i][0] - p[i - 1][0]).hypot(p[i][1] - p[i - 1][1]);
            }
            o.push(Node { x: p[i][0], y: p[i][1], z: p[i][2], q: p[i][3], s, ..Node::default() });
        }
        for i in 0..n {
            let r = 4.min(n / 4).max(1);
            let (a, b) = (i.saturating_sub(r), (i + r).min(n - 1));
            o[i].slope = ((o[a].z - o[b].z) / (o[b].s - o[a].s).max(1e-6)).max(2e-5);
            let h = size(o[i].q, o[i].slope);
            o[i].w = h.w;
            o[i].d = h.d;
            o[i].u = h.u;
            if i > 0 && i < n - 1 {
                let (e, f) =
                    ((o[i].x - o[i - 1].x, o[i].y - o[i - 1].y), (o[i + 1].x - o[i].x, o[i + 1].y - o[i].y));
                let (l, m) = (e.0.hypot(e.1), f.0.hypot(f.1));
                o[i].k = 2.0 * (e.0 * f.1 - e.1 * f.0) / (l * m * (l + m)).max(1e-9);
            }
        }
        for _ in 0..3 {
            let q: Vec<(f32, f32, f32)> = o.iter().map(|v| (v.k, v.d, v.u)).collect();
            for i in 1..n - 1 {
                let f = |g: &dyn Fn(&(f32, f32, f32)) -> f32| {
                    0.25 * g(&q[i - 1]) + 0.5 * g(&q[i]) + 0.25 * g(&q[i + 1])
                };
                o[i].k = f(&|v| v.0);
                o[i].d = f(&|v| v.1);
                o[i].u = f(&|v| v.2);
            }
        }
        Self::hashed(o)
    }
    fn hashed(p: Vec<Node>) -> Course {
        let (mut a, mut b, mut c, mut d) = (1e30f32, 1e30f32, -1e30f32, -1e30f32);
        let mut w = 0.0f32;
        for v in &p {
            a = a.min(v.x);
            b = b.min(v.y);
            c = c.max(v.x);
            d = d.max(v.y);
            w = w.max(v.w);
        }
        let cell = (3.0 * w).max((c - a).max(d - b) / 700.0).max(1e-3);
        let (nx, ny) = (((c - a) / cell) as i32 + 1, ((d - b) / cell) as i32 + 1);
        let mut grid = vec![vec![]; (nx * ny) as usize];
        for i in 0..p.len() - 1 {
            let (u, v) = (&p[i], &p[i + 1]);
            let f = |x: f32, o: f32| ((x - o) / cell) as i32;
            for j in f(u.y.min(v.y), b)..=f(u.y.max(v.y), b) {
                for k in f(u.x.min(v.x), a)..=f(u.x.max(v.x), a) {
                    grid[(j * nx + k) as usize].push(i as u32);
                }
            }
        }
        Course { p, cell, x0: a, y0: b, nx, ny, grid }
    }
    pub fn near(&self, x: f32, y: f32, r: f32) -> Option<At> {
        let mut best = (r * r, 0usize, 0.0f32);
        let mut hit = false;
        let (ci, cj) =
            (((x - self.x0) / self.cell).floor() as i32, ((y - self.y0) / self.cell).floor() as i32);
        let top = (r / self.cell).ceil() as i32 + 1;
        for ring in 0..=top {
            if hit && ((ring - 1).max(0) as f32 * self.cell).powi(2) > best.0 {
                break;
            }
            for j in -ring..=ring {
                let step = if j.abs() == ring { 1 } else { (2 * ring).max(1) };
                let mut i = -ring;
                while i <= ring {
                    let (a, b) = (ci + i, cj + j);
                    if a >= 0 && b >= 0 && a < self.nx && b < self.ny {
                        for &k in &self.grid[(b * self.nx + a) as usize] {
                            let (u, v) = (&self.p[k as usize], &self.p[k as usize + 1]);
                            let (ex, ey) = (v.x - u.x, v.y - u.y);
                            let t = (((x - u.x) * ex + (y - u.y) * ey) / (ex * ex + ey * ey).max(1e-12))
                                .clamp(0.0, 1.0);
                            let d = (u.x + t * ex - x).powi(2) + (u.y + t * ey - y).powi(2);
                            if d < best.0 {
                                best = (d, k as usize, t);
                                hit = true;
                            }
                        }
                    }
                    i += step;
                }
            }
        }
        if !hit {
            return None;
        }
        let (d2, k, t) = best;
        let (a, b) = (&self.p[k], &self.p[k + 1]);
        let l = |f: fn(&Node) -> f32| f(a) + (f(b) - f(a)) * t;
        let tan = |i: usize| {
            let (a, b) = (&self.p[i.saturating_sub(1)], &self.p[(i + 1).min(self.p.len() - 1)]);
            let (x, y) = (b.x - a.x, b.y - a.y);
            let m = x.hypot(y).max(1e-9);
            (x / m, y / m)
        };
        let (ta, tb) = (tan(k), tan(k + 1));
        let (tx, ty) = (ta.0 + (tb.0 - ta.0) * t, ta.1 + (tb.1 - ta.1) * t);
        let m = tx.hypot(ty).max(1e-6);
        let (tx, ty) = (tx / m, ty / m);
        let v = Node {
            x: l(|v| v.x),
            y: l(|v| v.y),
            z: l(|v| v.z),
            q: l(|v| v.q),
            w: l(|v| v.w),
            d: l(|v| v.d),
            u: l(|v| v.u),
            slope: l(|v| v.slope),
            k: l(|v| v.k),
            s: l(|v| v.s),
        };
        let side = tx * (y - v.y) - ty * (x - v.x);
        Some(At { s: v.s, n: d2.sqrt().copysign(side), v, tx, ty })
    }
    pub fn at(&self, s: f32) -> At {
        let i = self.p.partition_point(|v| v.s < s).clamp(1, self.p.len() - 1);
        let (a, b) = (&self.p[i - 1], &self.p[i]);
        let t = ((s - a.s) / (b.s - a.s).max(1e-9)).clamp(0.0, 1.0);
        self.near(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, 1e6)
            .expect("the point interpolated on this segment lies on the course")
    }
    pub fn len(&self) -> f32 {
        self.p.last().expect("a course contains at least one segment").s
    }
    pub fn share(&self, x: f32, y: f32, fp: f32) -> f32 {
        let far = fp + 0.6 * self.p.iter().map(|v| v.w).fold(0.0, f32::max).min(self.cell);
        match self.near(x, y, far) {
            None => 0.0,
            Some(a) => {
                let (h, r) = (0.5 * a.v.w, 0.5 * fp);
                let n = a.n.abs();
                ((h.min(n + r) - (-h).max(n - r)).max(0.0) / fp).min(1.0)
            }
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    use crate::vector::Rng;
    fn wavy() -> Course {
        let p: Vec<[f32; 4]> = (0..400)
            .map(|i| {
                let x = i as f32 * 5.0;
                [x, 60.0 * (x / 90.0).sin(), 10.0 - 0.001 * x, 25.0]
            })
            .collect();
        Course::new(&p, &|q, s| Hydro::new(q, s, 0.05, 9.81))
    }
    #[test]
    fn nearest_is_nearest() {
        let c = wavy();
        let mut r = Rng::new(3, 4);
        for _ in 0..300 {
            let (x, y) = (r.u() * 2000.0, r.u() * 300.0 - 150.0);
            let a = c.near(x, y, 1e5).unwrap();
            let mut b = 1e9f32;
            for i in 0..=4000 {
                let f = i as f32 / 4000.0 * (c.p.len() - 1) as f32;
                let k = f as usize;
                let t = f - k as f32;
                let (u, v) = (&c.p[k.min(c.p.len() - 1)], &c.p[(k + 1).min(c.p.len() - 1)]);
                b = b.min((u.x + t * (v.x - u.x) - x).hypot(u.y + t * (v.y - u.y) - y));
            }
            assert!((a.n.abs() - b).abs() < 0.3, "{} {b}", a.n);
        }
    }
    #[test]
    fn thin_rivers_keep_their_water_and_have_no_gaps() {
        let c = wavy();
        let w = c.p[0].w;
        let whole = c.len() * w;
        for fp in [4.0f32, 20.0, 60.0, 150.0] {
            let mut a = 0.0;
            let (nx, ny) = ((2100.0 / fp) as i32 + 4, (420.0 / fp) as i32 + 4);
            for j in 0..ny {
                for i in 0..nx {
                    let (x, y) = ((i as f32 - 1.5) * fp, j as f32 * fp - 210.0 - fp);
                    let _ = x;
                    a += c.share(x, y, fp) * fp * fp;
                }
            }
            assert!((a / whole - 1.0).abs() < 0.2, "fp {fp}: {}", a / whole);
            for v in &c.p {
                assert!(c.share(v.x, v.y, fp) >= 0.98 * (w / fp).min(1.0));
            }
        }
    }
    #[test]
    fn bends_grow_and_cut() {
        let p: Vec<[f32; 4]> = (0..200).map(|i| [i as f32 * 20.0, 0.0, 0.0, 25.0]).collect();
        let (q, _) = bends(p, 20.0, 400, 0.3, &|_, _| 1.0, 5);
        let l: f32 = q.windows(2).map(|v| (v[1][0] - v[0][0]).hypot(v[1][1] - v[0][1])).sum();
        assert!(l > 1.3 * 3980.0, "sinuosity {}", l / 3980.0);
    }
}
