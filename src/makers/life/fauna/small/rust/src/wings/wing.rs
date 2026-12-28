use crate::{geo::*, json::J, look::*, math::*};
pub type P = [f32; 2];
fn pts(j: &[J]) -> Vec<P> {
    j.iter()
        .map(|p| {
            let n = p.nums();
            [n[0], n[1]]
        })
        .collect()
}
fn seg(p: P, a: P, b: P) -> (f32, f32) {
    let (ex, ey) = (b[0] - a[0], b[1] - a[1]);
    let t = sat(((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / (ex * ex + ey * ey).max(1e-12));
    ((p[0] - a[0] - ex * t).hypot(p[1] - a[1] - ey * t), t)
}
pub fn smooth_line(p: &[P], closed: bool, k: usize) -> Vec<P> {
    let n = p.len() as i32;
    let q = |i: i32| if closed { p[i.rem_euclid(n) as usize] } else { p[i.max(0).min(n - 1) as usize] };
    let mut o = vec![];
    let m = if closed { n } else { n - 1 };
    for i in 0..m {
        for j in 0..k {
            let t = j as f32 / k as f32;
            let (a, b, c, d) = (q(i - 1), q(i), q(i + 1), q(i + 2));
            let f = |x: usize| {
                0.5 * (2.0 * b[x]
                    + (c[x] - a[x]) * t
                    + (2.0 * a[x] - 5.0 * b[x] + 4.0 * c[x] - d[x]) * t * t
                    + (3.0 * b[x] - a[x] - 3.0 * c[x] + d[x]) * t * t * t)
            };
            o.push([f(0), f(1)]);
        }
    }
    if !closed {
        o.push(p[n as usize - 1]);
    }
    o
}
fn within(l: &[P], p: P) -> bool {
    let mut c = false;
    let n = l.len();
    for i in 0..n {
        let (a, b) = (l[i], l[(i + 1) % n]);
        if (a[1] > p[1]) != (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0] {
            c = !c;
        }
    }
    c
}
#[derive(Clone, Debug, Default)]
pub struct Net {
    o: P,
    h: f32,
    n: [usize; 2],
    d: Vec<f32>,
}
impl Net {
    fn new(o: P, e: P, h: f32, f: &(dyn Fn(P) -> f32 + Sync)) -> Net {
        let n = [((e[0] - o[0]) / h) as usize + 2, ((e[1] - o[1]) / h) as usize + 2];
        let d = (0..n[0] * n[1]).map(|i| f([o[0] + (i % n[0]) as f32 * h, o[1] + (i / n[0]) as f32 * h])).collect();
        Net { o, h, n, d }
    }
    pub fn at(&self, p: P) -> f32 {
        let (x, y) = (
            ((p[0] - self.o[0]) / self.h).max(0.0).min(self.n[0] as f32 - 1.001),
            ((p[1] - self.o[1]) / self.h).max(0.0).min(self.n[1] as f32 - 1.001),
        );
        let (i, j) = (x as usize, y as usize);
        let (u, v) = (x - i as f32, y - j as f32);
        let g = |a: usize, b: usize| self.d[b * self.n[0] + a];
        (g(i, j) * (1.0 - u) + g(i + 1, j) * u) * (1.0 - v) + (g(i, j + 1) * (1.0 - u) + g(i + 1, j + 1) * u) * v
    }
}
#[derive(Clone, Debug)]
enum Shape {
    All,
    Spot(P, P, f32),
    Rim(f32, f32),
    Line(Vec<P>, f32, f32),
    Veins(f32),
    Waves(f32),
    Root(f32),
    Dots(Vec<P>, f32),
    Patch(Vec<P>),
}
#[derive(Clone, Debug)]
struct Mark {
    shape: Shape,
    c: C4,
    soft: f32,
    much: f32,
    rag: f32,
    side: i32,
    film: f32,
    blot: f32,
    bx: [f32; 4],
}
#[derive(Clone, Debug)]
pub struct Paint {
    marks: Vec<Mark>,
    rim: Net,
    vein: Net,
    rows: f32,
    wide: f32,
    long: f32,
    thru: C4,
    worn: f32,
    root: P,
    gloss: f32,
    seed: f32,
    ragged: f32,
    fray: f32,
}
fn c4(l: &[f32]) -> C4 {
    if l.len() == 1 {
        return C4::all(l[0]);
    }
    if l.len() < 3 {
        return C4::all(0.5);
    }
    C4(l[0], l[1], l[2], *l.get(3).unwrap_or(&(l[2] * 0.4)))
}
include!("wing_paint.rs");
pub struct Wing {
    pub geo: Geo,
    pub fringe: Vec<(P, P)>,
    pub paint: Option<Paint>,
}
/// source: Hoffmann et al. 2018 insect wing venation
fn nets(out: &[P], main: &[Vec<P>], size: &dyn Fn(P) -> f32, seed: u64) -> Vec<(P, P)> {
    let mut r = Rng::new(seed, 77);
    let (lo, hi) = boxed(out);
    let mut c: Vec<P> = vec![];
    let mut fail = 0;
    let dv = |p: P| main.iter().flat_map(|l| l.windows(2).map(move |s| seg(p, s[0], s[1]).0)).fold(1e9f32, f32::min);
    while fail < 4000 && c.len() < 4000 {
        let p = [r.r(lo[0], hi[0]), r.r(lo[1], hi[1])];
        if !within(out, p) {
            continue;
        }
        let s = size(p);
        if c.iter().any(|q| (q[0] - p[0]).hypot(q[1] - p[1]) < s) || dv(p) < 0.33 * s {
            fail += 1;
            continue;
        }
        c.push(p);
        fail = 0;
    }
    let mut o = vec![];
    for i in 0..c.len() {
        for j in i + 1..c.len() {
            let (a, b) = (c[i], c[j]);
            let d = [b[0] - a[0], b[1] - a[1]];
            let l = d[0].hypot(d[1]);
            if l > 4.0 * size(a) {
                continue;
            }
            let m = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5];
            let e = [-d[1] / l, d[0] / l];
            let (mut t0, mut t1) = (-3.0 * l, 3.0 * l);
            for (k, q) in c.iter().enumerate() {
                if k == i || k == j {
                    continue;
                }
                let g = [q[0] - a[0], q[1] - a[1]];
                if g[0].hypot(g[1]) > 8.0 * l {
                    continue;
                }
                let den = e[0] * g[0] + e[1] * g[1];
                let num = 0.5 * (q[0] * q[0] + q[1] * q[1] - a[0] * a[0] - a[1] * a[1]) - m[0] * g[0] - m[1] * g[1];
                if den.abs() < 1e-9 {
                    if num < 0.0 {
                        t1 = t0 - 1.0;
                    }
                    continue;
                }
                let t = num / den;
                if den > 0.0 {
                    t1 = t1.min(t);
                } else {
                    t0 = t0.max(t);
                }
                if t0 >= t1 {
                    break;
                }
            }
            if t1 <= t0 {
                continue;
            }
            let at = |t: f32| [m[0] + e[0] * t, m[1] + e[1] * t];
            let cut = |a: P, b: P| -> Option<f32> {
                let mut best: Option<f32> = None;
                for l in main.iter().chain(std::iter::once(&out.to_vec())) {
                    let n = l.len();
                    for s in 0..n - 1 {
                        if let Some(t) = cross(a, b, l[s], l[s + 1]) {
                            if best.map_or(true, |x| t < x) {
                                best = Some(t);
                            }
                        }
                    }
                }
                best
            };
            if cut(a, b).is_some() {
                continue;
            }
            let (p, q) = (at(t0), at(t1));
            let mid = at(0.5 * (t0 + t1));
            let mid = if cut(a, m).is_none() && t0 < 0.0 && t1 > 0.0 { m } else { mid };
            if !within(out, mid) {
                continue;
            }
            let f = |z: P| {
                let t = cut(mid, z).unwrap_or(1.0);
                [mid[0] + (z[0] - mid[0]) * t, mid[1] + (z[1] - mid[1]) * t]
            };
            o.push((f(p), f(q)));
        }
    }
    o
}
fn cross(a: P, b: P, c: P, d: P) -> Option<f32> {
    let r = [b[0] - a[0], b[1] - a[1]];
    let s = [d[0] - c[0], d[1] - c[1]];
    let k = r[0] * s[1] - r[1] * s[0];
    if k.abs() < 1e-12 {
        return None;
    }
    let t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / k;
    let u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / k;
    if t > 1e-4 && t <= 1.0 && (0.0..=1.0).contains(&u) {
        Some(t)
    } else {
        None
    }
}
fn boxed(l: &[P]) -> (P, P) {
    l.iter().fold(([1e9f32, 1e9f32], [-1e9f32, -1e9f32]), |(a, b), p| {
        ([a[0].min(p[0]), a[1].min(p[1])], [b[0].max(p[0]), b[1].max(p[1])])
    })
}

include!("wing_growth.rs");
