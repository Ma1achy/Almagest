use super::{bvh::*, math::*, mats::K};
#[derive(Clone, Copy)]
pub struct Tri {
    pub p: [[f32; 3]; 3],
    pub n: [[f32; 3]; 3],
    pub uv: [[f32; 2]; 3],
    pub mat: u16,
    pub near: Near,
}
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Near {
    pub from: f32,
    pub to: f32,
    pub over: Option<(u16, f32)>,
    pub kin: u16,
}
#[derive(Default)]
pub struct Mesh {
    pub t: Vec<Tri>,
}
impl Tri {
    pub fn shows(&self, cell: f64) -> bool {
        cell >= self.near.from as f64 && (self.near.to == 0.0 || cell < self.near.to as f64)
    }
}
type Bounds = ([f32; 3], [f32; 3]);
// source: Morton (1966), the bits of three coordinates laid in turn
fn along_curve(boxes: &[Bounds], lo: [f32; 3], hi: [f32; 3]) -> Vec<u32> {
    let wide = [0, 1, 2].map(|k| hi[k] - lo[k]).into_iter().fold(f32::MIN_POSITIVE, f32::max);
    let spread = |mut x: u64| {
        x = (x | x << 32) & 0x1f00000000ffff;
        x = (x | x << 16) & 0x1f0000ff0000ff;
        x = (x | x << 8) & 0x100f00f00f00f00f;
        x = (x | x << 4) & 0x10c30c30c30c30c3;
        (x | x << 2) & 0x1249249249249249
    };
    let mut keyed: Vec<(u64, u32)> = boxes
        .iter()
        .enumerate()
        .map(|(i, b)| {
            let c = [0, 1, 2].map(|k| spread((((b.0[k] + b.1[k]) * 0.5 - lo[k]) / wide * 65535.0) as u64));
            (c[0] | c[1] << 1 | c[2] << 2, i as u32)
        })
        .collect();
    keyed.sort_unstable();
    keyed.into_iter().map(|(_, i)| i).collect()
}
fn boxes(t: &[Tri]) -> Vec<Bounds> {
    t.iter()
        .map(|t| {
            let g = |i: usize, f: fn(f32, f32) -> f32| f(f(t.p[0][i], t.p[1][i]), t.p[2][i]);
            ([g(0, f32::min), g(1, f32::min), g(2, f32::min)], [g(0, f32::max), g(1, f32::max), g(2, f32::max)])
        })
        .collect()
}
pub struct Blas {
    pub t: Vec<Tri>,
    pub tree: Tree,
    pub lo: V,
    pub hi: V,
}
fn f(p: V) -> [f32; 3] {
    [p.0 as f32, p.1 as f32, p.2 as f32]
}
impl Mesh {
    pub fn new() -> Mesh {
        Mesh::default()
    }
    pub fn take(&mut self) -> Mesh {
        std::mem::take(self)
    }
    pub fn face(&mut self, p: [V; 3], n: Option<[V; 3]>, uv: [(f64, f64); 3], k: K) {
        let g = (p[1] - p[0]).cross(p[2] - p[0]);
        if g.len() < 1e-14 {
            return;
        }
        let g = g.norm();
        let n = n.unwrap_or([g; 3]);
        self.t.push(Tri { p: p.map(f), n: n.map(f), uv: uv.map(|q| [q.0 as f32, q.1 as f32]), mat: k as u16, near: Near::default() })
    }
    pub fn tri(&mut self, a: V, b: V, c: V, n: Option<[V; 3]>, k: K) {
        let g = (b - a).cross(c - a).norm();
        let (x, y) = frame(g);
        self.face([a, b, c], n, [a, b, c].map(|p| (p.dot(x), p.dot(y))), k)
    }
    pub fn quad(&mut self, a: V, b: V, c: V, d: V, k: K) {
        let x = (b - a).norm();
        let g = x.cross(d - a).norm();
        let y = g.cross(x);
        let q = [a, b, c, d].map(|p| ((p - a).dot(x), (p - a).dot(y)));
        self.face([a, b, c], None, [q[0], q[1], q[2]], k);
        self.face([a, c, d], None, [q[0], q[2], q[3]], k)
    }
    pub fn quadn(&mut self, p: [V; 4], n: [V; 4], uv: [(f64, f64); 4], k: K) {
        self.face([p[0], p[1], p[2]], Some([n[0], n[1], n[2]]), [uv[0], uv[1], uv[2]], k);
        self.face([p[0], p[2], p[3]], Some([n[0], n[2], n[3]]), [uv[0], uv[2], uv[3]], k)
    }
    pub fn block(&mut self, t: &T, s: V, bevel: f64, k: K) {
        let h = s * 0.5;
        let b = bevel.min(h.0.min(h.1).min(h.2) * 0.9);
        for ax in 0..3 {
            for sg in [-1.0, 1.0] {
                let e = |i: usize, x: f64| {
                    let mut a = [0.0; 3];
                    a[i] = x;
                    v(a[0], a[1], a[2])
                };
                let (u, w) = ((ax + 1) % 3, (ax + 2) % 3);
                let c = e(ax, sg * h.at(ax));
                let (hu, hw) = (h.at(u) - b, h.at(w) - b);
                let q = [c + e(u, -hu) + e(w, -hw), c + e(u, hu) + e(w, -hw), c + e(u, hu) + e(w, hw), c + e(u, -hu) + e(w, hw)]
                    .map(|p| t.ap(p));
                if sg > 0.0 {
                    self.quad(q[0], q[1], q[2], q[3], k)
                } else {
                    self.quad(q[3], q[2], q[1], q[0], k)
                }
                if b > 0.0 {
                    for su in [-1.0, 1.0] {
                        let a0 = e(ax, sg * h.at(ax)) + e(u, su * hu);
                        let a1 = e(ax, sg * (h.at(ax) - b)) + e(u, su * h.at(u));
                        let q = [a0 + e(w, -hw), a0 + e(w, hw), a1 + e(w, hw), a1 + e(w, -hw)].map(|p| t.ap(p));
                        if sg * su > 0.0 {
                            self.quad(q[3], q[2], q[1], q[0], k)
                        } else {
                            self.quad(q[0], q[1], q[2], q[3], k)
                        }
                    }
                }
            }
        }
        if b > 0.0 {
            for i in 0..8 {
                let s = [
                    if i & 1 == 0 { -1.0 } else { 1.0 },
                    if i & 2 == 0 { -1.0 } else { 1.0 },
                    if i & 4 == 0 { -1.0 } else { 1.0 },
                ];
                let g = |x: f64, y: f64, z: f64| t.ap(v(s[0] * (h.0 - x), s[1] * (h.1 - y), s[2] * (h.2 - z)));
                let (a, c, d) = (g(0.0, b, b), g(b, 0.0, b), g(b, b, 0.0));
                if s[0] * s[1] * s[2] > 0.0 {
                    self.tri(a, c, d, None, k)
                } else {
                    self.tri(a, d, c, None, k)
                }
            }
        }
    }
    pub fn slab(&mut self, t: &T, s: V, k: K) {
        self.block(t, s, 0.0, k)
    }
    pub fn beam(&mut self, a: V, b: V, w: f64, h: f64, up: V, k: K) {
        let d = b - a;
        let m = M::look(d, up.cross(d));
        self.slab(&T::new(m, (a + b) * 0.5), v(w, h, d.len()), k)
    }
    pub fn tube(&mut self, a: V, b: V, r: f64, seg: usize, k: K) {
        self.cone(a, b, r, r, seg, false, k)
    }
    pub fn rod(&mut self, a: V, b: V, r: f64, seg: usize, k: K) {
        self.cone(a, b, r, r, seg, true, k)
    }
    pub fn cone(&mut self, a: V, b: V, ra: f64, rb: f64, seg: usize, caps: bool, k: K) {
        let d = b - a;
        let l = d.len();
        if l < 1e-9 {
            return;
        }
        let t = T::new(M::look(d, frame(d.norm()).0), a);
        let mut p = vec![];
        if caps {
            p.push((0.0, 0.0))
        }
        p.push((ra, 0.0));
        p.push((rb, l));
        if caps {
            p.push((0.0, l))
        }
        self.turned(&t, &p, seg, 0.0, TAU, 0.6, k)
    }

    pub fn turned(&mut self, t: &T, pr: &[(f64, f64)], seg: usize, a0: f64, a1: f64, soft: f64, k: K) {
        let n = pr.len();
        if n < 2 {
            return;
        }
        let nn: Vec<(f64, f64)> = (0..n - 1)
            .map(|i| {
                let (dr, dz) = (pr[i + 1].0 - pr[i].0, pr[i + 1].1 - pr[i].1);
                let l = (dr * dr + dz * dz).sqrt().max(1e-12);
                (dz / l, -dr / l)
            })
            .collect();
        let at = |i: usize, j: usize| -> (f64, f64) {
            let a = nn[i];
            let o = if j == i {
                if i == 0 {
                    return a;
                }
                nn[i - 1]
            } else {
                if i + 1 >= n - 1 {
                    return a;
                }
                nn[i + 1]
            };
            if a.0 * o.0 + a.1 * o.1 > soft.cos() {
                let s = (a.0 + o.0, a.1 + o.1);
                let l = (s.0 * s.0 + s.1 * s.1).sqrt().max(1e-9);
                (s.0 / l, s.1 / l)
            } else {
                a
            }
        };
        let big = pr.iter().fold(0.0f64, |a, p| a.max(p.0));
        let mut run = vec![0.0];
        for i in 0..n - 1 {
            run.push(run[i] + ((pr[i + 1].0 - pr[i].0).powi(2) + (pr[i + 1].1 - pr[i].1).powi(2)).sqrt())
        }
        for s in 0..seg {
            let (x, y) = (a0 + (a1 - a0) * s as f64 / seg as f64, a0 + (a1 - a0) * (s + 1) as f64 / seg as f64);
            let (cx, cy) = ((x.cos(), x.sin()), (y.cos(), y.sin()));
            for i in 0..n - 1 {
                let (p, q) = (pr[i], pr[i + 1]);
                let g = |c: (f64, f64), r: (f64, f64)| t.ap(v(r.0 * c.0, r.0 * c.1, r.1));
                let h = |c: (f64, f64), m: (f64, f64)| t.m.ap(v(m.0 * c.0, m.0 * c.1, m.1)).norm();
                let (m0, m1) = (at(i, i), at(i, i + 1));
                self.quadn(
                    [g(cx, p), g(cy, p), g(cy, q), g(cx, q)],
                    [h(cx, m0), h(cy, m0), h(cy, m1), h(cx, m1)],
                    [(x * big, run[i]), (y * big, run[i]), (y * big, run[i + 1]), (x * big, run[i + 1])],
                    k,
                )
            }
        }
    }
    pub fn ball(&mut self, t: &T, r: f64, seg: usize, k: K) {
        let p: Vec<(f64, f64)> = (0..=seg / 2)
            .map(|i| {
                let a = PI * i as f64 / (seg / 2) as f64;
                (r * a.sin(), -r * a.cos())
            })
            .collect();
        self.turned(t, &p, seg, 0.0, TAU, 1.0, k)
    }
    pub fn torus(&mut self, t: &T, big: f64, r: f64, seg: usize, sr: usize, k: K) {
        let p: Vec<(f64, f64)> = (0..=sr)
            .map(|i| {
                let a = TAU * i as f64 / sr as f64;
                (big + r * a.cos(), r * a.sin())
            })
            .collect();
        self.turned(t, &p, seg, 0.0, TAU, 1.5, k)
    }
    pub fn sweep(&mut self, p: &[V], r: f64, seg: usize, k: K) {
        for i in 0..p.len().saturating_sub(1) {
            self.tube(p[i], p[i + 1], r, seg, k);
            if i > 0 && r > 0.02 {
                self.ball(&T::at(p[i]), r, seg.max(4), k)
            }
        }
    }
    pub fn cable(&mut self, a: V, b: V, sag: V, r: f64, k: K) {
        let n = 8;
        let p: Vec<V> = (0..=n)
            .map(|i| {
                let t = i as f64 / n as f64;
                a.mix(b, t) + sag * (4.0 * t * (1.0 - t))
            })
            .collect();
        for i in 0..n {
            self.tube(p[i], p[i + 1], r, 4, k)
        }
    }
    pub fn plate(&mut self, t: &T, ring: &[(f64, f64)], thick: f64, k: K) {
        let n = ring.len();
        let c = ring.iter().fold((0.0, 0.0), |a, p| (a.0 + p.0 / n as f64, a.1 + p.1 / n as f64));
        for i in 0..n {
            let (p, q) = (ring[i], ring[(i + 1) % n]);
            let g = |p: (f64, f64), z: f64| t.ap(v(p.0, p.1, z));
            let h = thick * 0.5;
            self.tri(g(c, h), g(p, h), g(q, h), None, k);
            self.tri(g(c, -h), g(q, -h), g(p, -h), None, k);
            self.quad(g(p, -h), g(q, -h), g(q, h), g(p, h), k)
        }
    }
    pub fn truss(&mut self, a: V, b: V, w: f64, bays: usize, r: f64, up: V, k: K) {
        let d = b - a;
        let m = M::look(d, up.cross(d));
        let t = T::new(m, a);
        let l = d.len();
        let h = w * 0.5;
        let c = [(-h, -h), (h, -h), (h, h), (-h, h)];
        let at = |i: usize, z: f64| t.ap(v(c[i % 4].0, c[i % 4].1, z));
        let sg = if r * 40.0 > w { 8 } else { 6 };
        for i in 0..4 {
            self.rod(at(i, 0.0), at(i, l), r, sg, k)
        }
        for j in 0..=bays {
            let z = l * j as f64 / bays as f64;
            for i in 0..4 {
                self.tube(at(i, z), at(i + 1, z), r * 0.75, sg, k);
                self.block(&T::new(m, at(i, z)), v(r * 3.2, r * 3.2, r * 4.0), r * 0.5, k)
            }
            if j < bays {
                let y = l * (j + 1) as f64 / bays as f64;
                for i in 0..4 {
                    if (i + j) % 2 == 0 {
                        self.tube(at(i, z), at(i + 1, y), r * 0.6, sg, k)
                    } else {
                        self.tube(at(i + 1, z), at(i, y), r * 0.6, sg, k)
                    }
                }
            }
        }
    }
    pub fn add(&mut self, o: &Mesh, t: &T) {
        let s = |n: [f32; 3]| f(t.m.ap(v(n[0] as f64, n[1] as f64, n[2] as f64)).norm());
        let q = |p: [f32; 3]| f(t.ap(v(p[0] as f64, p[1] as f64, p[2] as f64)));
        self.t.extend(o.t.iter().map(|x| Tri { p: x.p.map(q), n: x.n.map(s), uv: x.uv, mat: x.mat, near: x.near }))
    }
    pub fn area(&self, k: K) -> f64 {
        self.t
            .iter()
            .filter(|t| t.mat == k as u16)
            .map(|t| {
                let g = |i: usize| v(t.p[i][0] as f64, t.p[i][1] as f64, t.p[i][2] as f64);
                (g(1) - g(0)).cross(g(2) - g(0)).len() * 0.5
            })
            .sum()
    }
    pub fn done(self) -> Blas {
        if crate::rest::in_vain() {
            return Blas { tree: Tree { nodes: vec![], order: vec![] }, t: vec![], lo: V::default(), hi: V::default() };
        }
        let mut bx = boxes(&self.t);
        let mut kin: std::collections::BTreeMap<u16, Bounds> = std::collections::BTreeMap::new();
        for (t, b) in self.t.iter().zip(&bx).filter(|(t, _)| t.near.kin > 0) {
            let k = kin.entry(t.near.kin).or_insert(*b);
            *k = ([0, 1, 2].map(|i| k.0[i].min(b.0[i])), [0, 1, 2].map(|i| k.1[i].max(b.1[i])))
        }
        for (t, b) in self.t.iter().zip(&mut bx) {
            if let Some(k) = kin.get(&t.near.kin) {
                *b = *k
            }
        }
        let (lo, hi) = bx.iter().fold(([f32::MAX; 3], [f32::MIN; 3]), |(lo, hi), b| {
            ([0, 1, 2].map(|k| lo[k].min(b.0[k])), [0, 1, 2].map(|k| hi[k].max(b.1[k])))
        });
        let order = along_curve(&bx, lo, hi);
        let t: Vec<Tri> = order.iter().map(|&i| self.t[i as usize]).collect();
        let wide = |q: [f32; 3]| if t.is_empty() { V::default() } else { v(q[0] as f64, q[1] as f64, q[2] as f64) };
        let (lo, hi) = (wide(lo), wide(hi));
        Blas { tree: Tree { nodes: vec![], order: vec![] }, t, lo, hi }
    }
}
impl Blas {
    pub fn trace_ready(&mut self) {
        if self.tree.nodes.is_empty() {
            self.tree = Tree::build(&boxes(&self.t), 4);
            self.t = self.tree.order.iter().map(|&i| self.t[i as usize]).collect()
        }
    }
}
