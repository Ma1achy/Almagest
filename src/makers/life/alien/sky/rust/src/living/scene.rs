use crate::{bvh::*, vector::*};
use std::collections::HashMap;
pub struct Tex {
    pub w: usize,
    pub h: usize,
    pub d: Vec<u8>,
}
impl Tex {
    pub fn at(&self, u: f32, v: f32) -> [f32; 4] {
        let (x, y) = ((u - u.floor()) * self.w as f32 - 0.5, (v - v.floor()) * self.h as f32 - 0.5);
        let (i, j) = (x.floor(), y.floor());
        let (p, q) = (x - i, y - j);
        let (w, h) = (self.w as i32, self.h as i32);
        let g = |a: i32, b: i32, c: usize| {
            self.d[((b.rem_euclid(h) * w + a.rem_euclid(w)) * 4) as usize + c] as f32 / 255.0
        };
        let mut o = [0.0; 4];
        for c in 0..4 {
            let (i, j) = (i as i32, j as i32);
            o[c] = (g(i, j, c) * (1.0 - p) + g(i + 1, j, c) * p) * (1.0 - q)
                + (g(i, j + 1, c) * (1.0 - p) + g(i + 1, j + 1, c) * p) * q;
        }
        o
    }
}
#[derive(Clone, Copy)]
pub struct Mat {
    pub kind: u32,
    pub refl: V,
    pub tran: V,
    pub rough: f32,
    pub f0: f32,
    pub vein: u32,
    pub nv: f32,
    pub tex: usize,
    pub bump: f32,
    pub moss: f32,
    pub spot: f32,
    pub lichen: f32,
}
pub struct Mesh {
    tri: Vec<[f32; 9]>,
    pub idx: Vec<[u32; 3]>,
    pub mat: Vec<u32>,
    pub pos: Vec<V>,
    pub nrm: Vec<V>,
    pub uv: Vec<[f32; 2]>,
    pub col: Vec<[u8; 4]>,
    b: Bvh,
    hull: Vec<V>,
}
pub struct Vol {
    n: [usize; 3],
    lo: V,
    hi: V,
    dens: Vec<f32>,
    pub col: Vec<[u8; 4]>,
    pub leaf: usize,
    pub wood: usize,
}
pub struct Part {
    id: u32,
    inv: M,
    tint: V,
}
pub struct Obj {
    parts: Vec<Part>,
    b: Bvh,
}
pub struct Inst {
    obj: u32,
    inv: M,
    tint: V,
    a: f32,
    b: f32,
}
pub struct Scene {
    pub tex: Vec<Tex>,
    pub mat: Vec<Mat>,
    pub mesh: Vec<Mesh>,
    pub vol: Vec<Vol>,
    pub obj: Vec<Obj>,
    pub inst: Vec<Inst>,
    b: Bvh,
    pub tris: u64,
    pub more: Option<crate::more::More>,
    pub frame: f32,
}
#[derive(Clone, Copy)]
pub struct Hit {
    pub t: f32,
    pub inst: u32,
    pub part: u32,
    pub tri: u32,
    pub u: f32,
    pub v: f32,
}
pub struct Surf {
    pub mat: Mat,
    pub n: V,
    pub ng: V,
    pub uv: [f32; 2],
    pub col: V,
    pub du: V,
    pub dv: V,
    pub local: V,
    pub open: f32,
    pub vol: bool,
    pub id: u32,
    pub inner: bool,
}
fn support(p: &[V]) -> Vec<V> {
    if p.len() < 150 {
        return p.to_vec();
    }
    let n = 90;
    let mut o = vec![];
    for k in 0..n {
        let z = 1.0 - 2.0 * (k as f32 + 0.5) / n as f32;
        let r = (1.0 - z * z).sqrt();
        let a = k as f32 * 2.3999632;
        let d = V(r * a.cos(), r * a.sin(), z);
        let mut b = p[0];
        let mut m = b.dot(d);
        for &q in p {
            let t = q.dot(d);
            if t > m {
                m = t;
                b = q;
            }
        }
        o.push(b);
    }
    o
}
fn tight(h: &[V], m: &M) -> Box3 {
    let mut o = Box3::NONE;
    for &p in h {
        o.pt(m.pt(p));
    }
    if h.len() == 90 {
        let e = (o.b - o.a) * 0.03;
        o.a = o.a - e;
        o.b = o.b + e;
    }
    o
}
fn moved(b: &Box3, m: &M) -> Box3 {
    let mut o = Box3::NONE;
    for k in 0..8 {
        o.pt(m.pt(V(
            if k & 1 > 0 { b.a.0 } else { b.b.0 },
            if k & 2 > 0 { b.a.1 } else { b.b.1 },
            if k & 4 > 0 { b.a.2 } else { b.b.2 },
        )));
    }
    o
}
fn build(
    pos: Vec<V>,
    nrm: Vec<V>,
    uv: Vec<[f32; 2]>,
    col: Vec<[u8; 4]>,
    idx: Vec<[u32; 3]>,
    mat: Vec<u32>,
) -> Mesh {
    let bx: Vec<Box3> = idx
        .iter()
        .map(|t| {
            let mut b = Box3::NONE;
            for &k in t {
                b.pt(pos[k as usize]);
            }
            b
        })
        .collect();
    let b = Bvh::new(&bx, 4);
    let idx: Vec<[u32; 3]> = b.order.iter().map(|&i| idx[i as usize]).collect();
    let mat = b.order.iter().map(|&i| mat[i as usize]).collect();
    let tri = idx
        .iter()
        .map(|t| {
            let (a, b, c) = (pos[t[0] as usize], pos[t[1] as usize], pos[t[2] as usize]);
            let (e, f) = (b - a, c - a);
            [a.0, a.1, a.2, e.0, e.1, e.2, f.0, f.1, f.2]
        })
        .collect();
    let hull = support(&pos);
    Mesh { tri, idx, mat, pos, nrm, uv, col, b, hull }
}
impl Scene {
    pub fn trace<const ANY: bool>(
        &self,
        o: V,
        d: V,
        tmin: f32,
        tmax: f32,
        xi: f32,
        rng: &mut Rng,
    ) -> Option<Hit> {
        let mut best: Option<Hit> = None;
        let mut far = tmax;
        self.b.walk(o, d, tmin, &mut far, |ii, _, far| {
            let iid = self.b.order[ii];
            let I = &self.inst[iid as usize];
            if xi < I.a || xi >= I.b {
                if !(I.a >= 2.0 && I.a - 2.0 == self.frame) {
                    return false;
                }
            }
            let (o1, d1) = (I.inv.pt(o), I.inv.dir(d));
            let ob = &self.obj[I.obj as usize];
            ob.b.walk(o1, d1, tmin, far, |pi, _, far| {
                let pid = ob.b.order[pi];
                let P = &ob.parts[pid as usize];
                let (o2, d2) = (P.inv.pt(o1), P.inv.dir(d1));
                if P.id >> 31 == 1 {
                    let v = &self.vol[(P.id & 0x7fffffff) as usize];
                    if let Some((t, c)) = v.pass(o2, d2, tmin, *far, rng) {
                        *far = t;
                        best = Some(Hit { t, inst: iid, part: pid, tri: c, u: rng.u(), v: rng.u() });
                        return ANY;
                    }
                    return false;
                }
                let m = &self.mesh[P.id as usize];
                m.b.walk(o2, d2, tmin, far, |f, n, far| {
                    for k in f..f + n {
                        let q = &m.tri[k];
                        let (a, e, g) = (V(q[0], q[1], q[2]), V(q[3], q[4], q[5]), V(q[6], q[7], q[8]));
                        let p = d2.cross(g);
                        let det = e.dot(p);
                        if det == 0.0 {
                            continue;
                        }
                        let iv = 1.0 / det;
                        let s = o2 - a;
                        let u = s.dot(p) * iv;
                        if !(u >= 0.0 && u <= 1.0) {
                            continue;
                        }
                        let c = s.cross(e);
                        let v = d2.dot(c) * iv;
                        if !(v >= 0.0 && u + v <= 1.0) {
                            continue;
                        }
                        let t = g.dot(c) * iv;
                        if t > tmin && t < *far {
                            if ANY {
                                let q = self.mat[m.mat[k] as usize].kind;
                                if q == 3 || (q == 6 && rng.u() < 0.86) {
                                    continue;
                                }
                            }
                            *far = t;
                            best = Some(Hit { t, inst: iid, part: pid, tri: k as u32, u, v });
                            if ANY {
                                return true;
                            }
                        }
                    }
                    false
                })
            })
        });
        best
    }
    pub fn surf(&self, h: &Hit, o: V, d: V) -> Surf {
        let I = &self.inst[h.inst as usize];
        let P = &self.obj[I.obj as usize].parts[h.part as usize];
        let back = |n: V| I.inv.tdir(P.inv.tdir(n));
        let tint = P.tint * I.tint;
        let local = I.inv.pt(o + d * h.t);
        if P.id >> 31 == 1 {
            let v = &self.vol[(P.id & 0x7fffffff) as usize];
            let c = v.col[h.tri as usize];
            let z = 1.0 - 2.0 * h.u;
            let r = (1.0 - z * z).max(0.0).sqrt();
            let a = 6.2831853 * h.v;
            let mut n = V(r * a.cos(), r * a.sin(), z * 1.35).unit();
            let wood = ((h.tri.wrapping_mul(2654435761) >> 8) ^ (h.u * 4096.0) as u32) & 255 < c[3] as u32;
            if n.dot(d) > 0.0 {
                n = -n;
            }
            let id = if wood { v.wood } else { v.leaf } as u32;
            let m = self.mat[id as usize];
            return Surf {
                mat: Mat { vein: 0, bump: 0.0, ..m },
                n,
                ng: n,
                uv: [0.0, 0.0],
                col: if wood {
                    V::all(1.0)
                } else {
                    V(c[0] as f32, c[1] as f32, c[2] as f32) * (1.0 / 128.0) * tint
                },
                du: V(0.0, 0.0, 0.0),
                dv: V(0.0, 0.0, 0.0),
                local,
                open: 1.0,
                vol: true,
                id,
                inner: false,
            };
        }
        let m = &self.mesh[P.id as usize];
        let t = m.idx[h.tri as usize];
        let w = [1.0 - h.u - h.v, h.u, h.v];
        let mut n = V(0.0, 0.0, 0.0);
        let mut uv = [0.0; 2];
        let mut c = [0f32; 4];
        for k in 0..3 {
            let i = t[k] as usize;
            n += m.nrm[i] * w[k];
            uv[0] += m.uv[i][0] * w[k];
            uv[1] += m.uv[i][1] * w[k];
            for q in 0..4 {
                c[q] += m.col[i][q] as f32 * w[k] / 128.0;
            }
        }
        let q = &m.tri[h.tri as usize];
        let (e, f) = (V(q[3], q[4], q[5]), V(q[6], q[7], q[8]));
        let mut ng = back(e.cross(f)).unit();
        let mut n = back(n).unit();
        let (a, b, cc) = (m.uv[t[0] as usize], m.uv[t[1] as usize], m.uv[t[2] as usize]);
        let (x1, y1, x2, y2) = (b[0] - a[0], b[1] - a[1], cc[0] - a[0], cc[1] - a[1]);
        let det = x1 * y2 - x2 * y1;
        let (mut du, mut dv) = (V(0.0, 0.0, 0.0), V(0.0, 0.0, 0.0));
        if det.abs() > 1e-20 {
            du = (e * y2 - f * y1) * (1.0 / det);
            dv = (f * x1 - e * x2) * (1.0 / det);
            let fw = |v: V| {
                let p = P.inv.inv().dir(v);
                I.inv.inv().dir(p)
            };
            if self.mat[m.mat[h.tri as usize] as usize].kind == 1 {
                du = fw(du);
                dv = fw(dv);
            }
        }
        let inner = ng.dot(d) > 0.0;
        if ng.dot(d) > 0.0 {
            ng = -ng;
        }
        if n.dot(ng) < 0.0 {
            n = -n;
        }
        let id = m.mat[h.tri as usize];
        let mat = self.mat[id as usize];
        Surf {
            mat,
            n,
            ng,
            uv,
            col: V(c[0], c[1], c[2]) * tint,
            du,
            dv,
            local,
            open: c[3],
            vol: false,
            id,
            inner,
        }
    }
}
impl Vol {
    fn pass(&self, o: V, d: V, tmin: f32, tmax: f32, rng: &mut Rng) -> Option<(f32, u32)> {
        let (mut a, mut b) = (tmin, tmax);
        for k in 0..3 {
            let i = 1.0 / if d[k].abs() < 1e-12 { 1e-12 } else { d[k] };
            let (x, y) = ((self.lo[k] - o[k]) * i, (self.hi[k] - o[k]) * i);
            a = a.max(x.min(y));
            b = b.min(x.max(y));
        }
        if a >= b {
            return None;
        }
        let s = self.hi - self.lo;
        let l = d.len();
        let mut left = -(1.0 - rng.u()).max(1e-9).ln();
        let p = o + d * (a + 1e-5 * (b - a)) - self.lo;
        let mut c = [0i32; 3];
        let mut nx = [0f32; 3];
        let mut st = [0f32; 3];
        let mut di = [0i32; 3];
        for k in 0..3 {
            let w = s[k] / self.n[k] as f32;
            c[k] = ((p[k] / w) as i32).max(0).min(self.n[k] as i32 - 1);
            let q = if d[k].abs() < 1e-12 { 1e-12 } else { d[k] };
            di[k] = if q > 0.0 { 1 } else { -1 };
            st[k] = (w / q).abs();
            nx[k] = (self.lo[k] + w * (c[k] + (q > 0.0) as i32) as f32 - o[k]) / q;
        }
        let mut t = a;
        loop {
            let k = if nx[0] < nx[1] {
                if nx[0] < nx[2] {
                    0
                } else {
                    2
                }
            } else if nx[1] < nx[2] {
                1
            } else {
                2
            };
            let e = nx[k].min(b);
            let i = (c[2] as usize * self.n[1] + c[1] as usize) * self.n[0] + c[0] as usize;
            let sg = self.dens[i];
            let step = sg * (e - t).max(0.0) * l;
            if step >= left {
                return Some((t + left / (sg * l), i as u32));
            }
            left -= step;
            t = e;
            if t >= b {
                return None;
            }
            nx[k] += st[k];
            c[k] += di[k];
            if c[k] < 0 || c[k] >= self.n[k] as i32 {
                return None;
            }
        }
    }
}
#[allow(dead_code)]
pub type Names = HashMap<String, usize>;
#[derive(Default)]
pub struct Raw {
    pub pos: Vec<V>,
    pub nrm: Vec<V>,
    pub uv: Vec<[f32; 2]>,
    pub col: Vec<[u8; 4]>,
    pub idx: Vec<[u32; 3]>,
    pub mat: Vec<u32>,
}
#[allow(dead_code)]
impl Scene {
    pub fn parts_of(&self, o: u32) -> Vec<(u32, M, V)> {
        self.obj[o as usize]
            .parts
            .iter()
            .filter(|p| p.id >> 31 == 0)
            .map(|p| (p.id, p.inv.inv(), p.tint))
            .collect()
    }
    pub fn empty() -> Scene {
        Scene {
            tex: vec![],
            mat: vec![],
            mesh: vec![],
            vol: vec![],
            obj: vec![],
            inst: vec![],
            b: Bvh::new(&[], 1),
            tris: 0,
            more: None,
            frame: 0.0,
        }
    }
    pub fn add_all(&mut self, raw: Vec<Raw>) -> u32 {
        let first = self.mesh.len() as u32;
        self.mesh.extend(raw.into_iter().map(|r| build(r.pos, r.nrm, r.uv, r.col, r.idx, r.mat)));
        first
    }
    pub fn object(&mut self, parts: &[(u32, M, V)]) -> u32 {
        let bx: Vec<Box3> = parts
            .iter()
            .map(|(i, m, _)| {
                let q = &self.mesh[*i as usize];
                if m.0[0] == 1.0 && m.0[5] == 1.0 && m.0[10] == 1.0 {
                    moved(&q.b.all, m)
                } else {
                    tight(&q.hull, m)
                }
            })
            .collect();
        self.obj.push(Obj {
            parts: parts.iter().map(|(i, m, t)| Part { id: *i, inv: m.inv(), tint: *t }).collect(),
            b: Bvh::new(&bx, 1),
        });
        self.obj.len() as u32 - 1
    }
    pub fn set_out(&mut self, put: &[(u32, M, V)]) {
        let bx: Vec<Box3> = put.iter().map(|(o, m, _)| moved(&self.obj[*o as usize].b.all, m)).collect();
        self.inst =
            put.iter().map(|(o, m, t)| Inst { obj: *o, inv: m.inv(), tint: *t, a: 0.0, b: 1.0 }).collect();
        self.b = Bvh::new(&bx, 1);
    }
}
