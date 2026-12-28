//! source: cloud/reef-life
use super::light::*;
use crate::core::*;
type M = [f32; 12];
#[inline]
fn pt(m: &M, p: V3) -> V3 {
    [
        m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3],
        m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7],
        m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11],
    ]
}
#[inline]
fn dir(m: &M, p: V3) -> V3 {
    [
        m[0] * p[0] + m[1] * p[1] + m[2] * p[2],
        m[4] * p[0] + m[5] * p[1] + m[6] * p[2],
        m[8] * p[0] + m[9] * p[1] + m[10] * p[2],
    ]
}
#[inline]
fn back(m: &M, p: V3) -> V3 {
    [
        m[0] * p[0] + m[4] * p[1] + m[8] * p[2],
        m[1] * p[0] + m[5] * p[1] + m[9] * p[2],
        m[2] * p[0] + m[6] * p[1] + m[10] * p[2],
    ]
}
fn join(a: &M, b: &M) -> M {
    let mut o = [0.0; 12];
    for r in 0..3 {
        for c in 0..4 {
            o[4 * r + c] = a[4 * r] * b[c]
                + a[4 * r + 1] * b[4 + c]
                + a[4 * r + 2] * b[8 + c]
                + if c == 3 { a[4 * r + 3] } else { 0.0 };
        }
    }
    o
}
fn undo(m: &M) -> M {
    let r = |i: usize| [m[4 * i], m[4 * i + 1], m[4 * i + 2]];
    let (a, b, c) = (r(0), r(1), r(2));
    let (x, y, z) = (cross(b, c), cross(c, a), cross(a, b));
    let d = 1.0 / dot(a, x);
    let t = [m[3], m[7], m[11]];
    let mut o = [0.0; 12];
    for i in 0..3 {
        let q = [x[i] * d, y[i] * d, z[i] * d];
        o[4 * i] = q[0];
        o[4 * i + 1] = q[1];
        o[4 * i + 2] = q[2];
        o[4 * i + 3] = -dot(q, t);
    }
    o
}
#[derive(Clone, Copy)]
struct Cube {
    a: V3,
    b: V3,
}
impl Cube {
    const NONE: Cube = Cube { a: [1e30; 3], b: [-1e30; 3] };
    fn add(&mut self, p: V3) {
        for i in 0..3 {
            self.a[i] = self.a[i].min(p[i]);
            self.b[i] = self.b[i].max(p[i]);
        }
    }
    fn with(&mut self, o: &Cube) {
        self.add(o.a);
        self.add(o.b);
    }
    #[inline]
    fn cut(&self, o: V3, q: V3, far: f32) -> Option<f32> {
        let (mut x, mut y) = (0f32, far);
        for i in 0..3 {
            let (s, t) = ((self.a[i] - o[i]) * q[i], (self.b[i] - o[i]) * q[i]);
            x = x.max(s.min(t));
            y = y.min(s.max(t));
        }
        if x <= y {
            Some(x)
        } else {
            None
        }
    }
}
struct Tree {
    node: Vec<(Cube, u32, u32)>,
    order: Vec<u32>,
}
impl Tree {
    fn new(b: &[Cube], leaf: usize) -> Tree {
        let mut t = Tree { node: vec![], order: (0..b.len() as u32).collect() };
        if !b.is_empty() {
            t.split(b, 0, b.len(), leaf);
        }
        t
    }
    fn split(&mut self, b: &[Cube], i: usize, j: usize, leaf: usize) {
        let mut all = Cube::NONE;
        let mut mid = Cube::NONE;
        let c = |k: u32| {
            let q = &b[k as usize];
            [q.a[0] + q.b[0], q.a[1] + q.b[1], q.a[2] + q.b[2]]
        };
        for k in &self.order[i..j] {
            all.with(&b[*k as usize]);
            mid.add(c(*k));
        }
        let me = self.node.len();
        self.node.push((all, i as u32, (j - i) as u32));
        if j - i <= leaf {
            return;
        }
        let e = [mid.b[0] - mid.a[0], mid.b[1] - mid.a[1], mid.b[2] - mid.a[2]];
        let ax = if e[0] > e[1] && e[0] > e[2] {
            0
        } else if e[1] > e[2] {
            1
        } else {
            2
        };
        if e[ax] <= 0.0 {
            return;
        }
        let m = (i + j) / 2;
        self.order[i..j].select_nth_unstable_by(m - i, |x, y| c(*x)[ax].total_cmp(&c(*y)[ax]));
        self.split(b, i, m, leaf);
        let two = self.node.len() as u32;
        self.split(b, m, j, leaf);
        self.node[me].1 = two;
        self.node[me].2 = 0;
    }
    #[inline]
    fn walk(&self, o: V3, d: V3, far: &mut f32, mut f: impl FnMut(&[u32], &mut f32) -> bool) {
        if self.node.is_empty() {
            return;
        }
        let q = d.map(|v| 1.0 / if v.abs() < 1e-12 { 1e-12 } else { v });
        let mut st = [(0u32, 0f32); 48];
        let mut n = 1;
        match self.node[0].0.cut(o, q, *far) {
            Some(t) => st[0] = (0, t),
            None => return,
        }
        while n > 0 {
            n -= 1;
            let (k, t) = st[n];
            if t > *far {
                continue;
            }
            let (_, at, c) = self.node[k as usize];
            if c > 0 {
                if f(&self.order[at as usize..(at + c) as usize], far) {
                    return;
                }
                continue;
            }
            let (x, y) =
                (self.node[k as usize + 1].0.cut(o, q, *far), self.node[at as usize].0.cut(o, q, *far));
            match (x, y) {
                (Some(a), Some(b)) => {
                    if a < b {
                        st[n] = (at, b);
                        st[n + 1] = (k + 1, a);
                    } else {
                        st[n] = (k + 1, a);
                        st[n + 1] = (at, b);
                    }
                    n += 2;
                }
                (Some(a), None) => {
                    st[n] = (k + 1, a);
                    n += 1;
                }
                (None, Some(b)) => {
                    st[n] = (at, b);
                    n += 1;
                }
                _ => {}
            }
        }
    }
}
struct Shape {
    p: Vec<V3>,
    n: Vec<V3>,
    c: Vec<[u8; 4]>,
    t: Vec<[u32; 3]>,
    m: Vec<u16>,
    tree: Tree,
    all: Cube,
}
struct Stuff {
    base: S,
    p1: S,
    p2: S,
    thin: f32,
    f0: f32,
    bump: f32,
    fine: f32,
}
struct Inst {
    shape: u32,
    to: M,
    inv: M,
    tint: V3,
}
pub struct Life {
    shape: Vec<Shape>,
    stuff: Vec<Stuff>,
    mat: Vec<u32>,
    inst: Vec<Inst>,
    tree: Tree,
    pub tris: usize,
}
#[derive(Clone, Copy)]
pub struct Met {
    pub t: f32,
    inst: u32,
    tri: u32,
    u: f32,
    v: f32,
}
pub struct Skin {
    pub n: V3,
    pub r: S,
    pub thin: S,
    pub shine: f32,
    pub open: f32,
}
impl Life {
    pub fn meet(&self, o: V3, d: V3, far: f32, any: bool) -> Option<Met> {
        let mut best = None;
        let mut far = far;
        self.tree.walk(o, d, &mut far, |list, far| {
            for k in list {
                let i = &self.inst[*k as usize];
                let s = &self.shape[i.shape as usize];
                let (p, q) = (pt(&i.inv, o), dir(&i.inv, d));
                s.tree.walk(p, q, far, |ts, far| {
                    for t in ts {
                        let w = s.t[*t as usize];
                        let a = s.p[w[0] as usize];
                        let (e, g) = (add(s.p[w[1] as usize], a, -1.0), add(s.p[w[2] as usize], a, -1.0));
                        let h = cross(q, g);
                        let det = dot(e, h);
                        if det == 0.0 {
                            continue;
                        }
                        let iv = 1.0 / det;
                        let r = add(p, a, -1.0);
                        let u = dot(r, h) * iv;
                        if !(0.0..=1.0).contains(&u) {
                            continue;
                        }
                        let c = cross(r, e);
                        let v = dot(q, c) * iv;
                        if v < 0.0 || u + v > 1.0 {
                            continue;
                        }
                        let x = dot(g, c) * iv;
                        if x > 1e-4 && x < *far {
                            *far = x;
                            best = Some(Met { t: x, inst: *k, tri: *t, u, v });
                            if any {
                                return true;
                            }
                        }
                    }
                    false
                });
                if any && best.is_some() {
                    return true;
                }
            }
            false
        });
        best
    }
    pub fn skin(&self, h: &Met, d: V3, p: V3, fp: f32) -> Skin {
        let i = &self.inst[h.inst as usize];
        let s = &self.shape[i.shape as usize];
        let t = s.t[h.tri as usize];
        let w = [1.0 - h.u - h.v, h.u, h.v];
        let mut n = [0f32; 3];
        let mut c = [0f32; 4];
        for k in 0..3 {
            let q = t[k] as usize;
            n = add(n, s.n[q], w[k]);
            for z in 0..4 {
                c[z] += s.c[q][z] as f32 * w[k] / 128.0;
            }
        }
        let a = s.p[t[0] as usize];
        let g = cross(add(s.p[t[1] as usize], a, -1.0), add(s.p[t[2] as usize], a, -1.0));
        let mut g = unit(back(&i.inv, g));
        let mut n = unit(back(&i.inv, n));
        if dot(g, d) > 0.0 {
            g = mul(g, -1.0);
        }
        if dot(n, g) < 0.0 {
            n = mul(n, -1.0);
        }
        let m = &self.stuff[(self.mat[s.m[h.tri as usize] as usize] as usize).min(self.stuff.len() - 1)];
        let (mut a1, a2) = (c[0] * i.tint[0], c[1] * i.tint[1]);
        let pale = c[2] * i.tint[2];
        let see = smooth(0.8, 0.25, fp * m.fine);
        if m.bump > 0.0 && see > 0.0 {
            let q = mul(p, m.fine);
            let z = |k: u32| planet_water::noise::grad3(q[0], q[1], q[2], 400 + k);
            n = unit(add(n, [z(0), z(1), z(2)], m.bump * see));
            a1 *= 1.0 + 0.3 * z(3) * see;
        }
        if dot(n, g) < 0.05 {
            n = unit(add(n, g, 0.05 - dot(n, g)));
        }
        let r = each(|k| {
            (m.base[k] * pale).min(0.92)
                * exp(-(a1.max(0.0) * m.p1[k] + a2.max(0.0) * m.p2[k]))
                * (1.0 - 0.75 * m.thin)
        });
        let thin = if m.thin > 0.0 {
            each(|k| m.thin * exp(-0.75 * (a1.max(0.0) * m.p1[k] + a2.max(0.0) * m.p2[k])))
        } else {
            [0.0; N]
        };
        Skin { n, r, thin, shine: m.f0, open: sat(c[3]) }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    use planet_water::noise::Rand;
    #[test]
    fn the_tree_finds_what_a_full_search_finds() {
        let mut r = Rand(3);
        let mut q = || [(r.u() * 2.0 - 1.0) as f32, (r.u() * 2.0 - 1.0) as f32, (r.u() * 2.0 - 1.0) as f32];
        let mut p = vec![];
        let mut t = vec![];
        for i in 0..400u32 {
            let a = q();
            p.push(a);
            p.push(add(a, q(), 0.2));
            p.push(add(a, q(), 0.2));
            t.push([3 * i, 3 * i + 1, 3 * i + 2]);
        }
        let bx: Vec<Cube> = t
            .iter()
            .map(|t| {
                let mut b = Cube::NONE;
                for k in t {
                    b.add(p[*k as usize]);
                }
                b
            })
            .collect();
        let mk = |leaf| {
            let tree = Tree::new(&bx, leaf);
            let all = tree.node[0].0;
            Life {
                shape: vec![Shape {
                    n: p.clone(),
                    c: vec![[128; 4]; p.len()],
                    p: p.clone(),
                    t: t.clone(),
                    m: vec![0; t.len()],
                    tree,
                    all,
                }],
                stuff: vec![],
                mat: vec![0],
                inst: vec![{
                    let to = [0.0, -2.0, 0.0, 1.0, 2.0, 0.0, 0.0, 0.5, 0.0, 0.0, 2.0, -3.0];
                    Inst { shape: 0, inv: undo(&to), to, tint: [1.0; 3] }
                }],
                tree: Tree::new(&[Cube { a: [-9.0; 3], b: [9.0; 3] }], 1),
                tris: 400,
            }
        };
        let (a, b) = (mk(4), mk(1000));
        let mut hit = 0;
        for _ in 0..3000 {
            let (o, d) = (add([1.0, 0.5, -3.0], q(), 5.0), unit(q()));
            let (x, y) = (a.meet(o, d, 50.0, false), b.meet(o, d, 50.0, false));
            assert_eq!(x.is_some(), y.is_some());
            if let (Some(x), Some(y)) = (x, y) {
                hit += 1;
                assert!((x.t - y.t).abs() < 1e-4);
                assert!(a.meet(o, d, 50.0, true).is_some());
            }
        }
        assert!(hit > 60, "{hit}");
    }
}
