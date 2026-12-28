use crate::{bvh::*, geometry::*};

pub type B5 = [f32; 5];
pub const WAVES: [f32; 5] = [365.0, 450.0, 540.0, 620.0, 850.0];
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Kind {
    Flesh,
    Sheet,
    Solid,
    Water,
}
#[derive(Clone, Debug)]
pub struct Mat {
    pub kind: Kind,
    pub refl: B5,
    pub tran: B5,

    pub ss: B5,

    pub sa: B5,
    pub pig: [B5; 3],
    pub rough: f32,
    pub f0: f32,

    pub bump: (f32, f32),

    pub glow: B5,

    pub warm: f32,
}
impl Mat {
    pub fn solid(refl: B5, rough: f32) -> Mat {
        Mat {
            kind: Kind::Solid,
            refl,
            tran: [0.0; 5],
            ss: [1.0; 5],
            sa: [0.0; 5],
            pig: [[0.0; 5]; 3],
            rough,
            f0: 0.035,
            bump: (0.0, 1.0),
            glow: [0.0; 5],
            warm: 0.0,
        }
    }
    pub fn sheet(refl: B5, tran: B5, rough: f32) -> Mat {
        Mat { kind: Kind::Sheet, tran, ..Mat::solid(refl, rough) }
    }
    pub fn flesh(ss: B5, sa: B5, rough: f32) -> Mat {
        Mat { kind: Kind::Flesh, ss, sa, ..Mat::solid([0.5; 5], rough) }
    }
    pub fn pig(mut self, i: usize, p: B5) -> Mat {
        self.pig[i] = p;
        self
    }
    pub fn bump(mut self, slope: f32, size: f32) -> Mat {
        self.bump = (slope, size);
        self
    }
    pub fn warm(mut self, k: f32) -> Mat {
        self.warm = k;
        self
    }
    pub fn glow(mut self, g: B5) -> Mat {
        self.glow = g;
        self
    }
}
#[derive(Clone, Copy, Debug, Default)]
pub struct Vert {
    pub p: V,
    pub n: V,
    pub a: [f32; 4],
}
#[derive(Default)]
pub struct Mesh {
    pub v: Vec<Vert>,
    pub t: Vec<[u32; 3]>,
    pub m: Vec<u16>,
    pub b: Bvh,
    tri: Vec<Tri>,
}
impl Mesh {
    pub fn grid(
        &mut self,
        nu: usize,
        nv: usize,
        wu: bool,
        wv: bool,
        mat: u16,
        mut f: impl FnMut(usize, usize) -> (V, [f32; 4]),
    ) -> usize {
        let o = self.v.len();
        for i in 0..nu {
            for j in 0..nv {
                let (p, a) = f(i, j);
                self.v.push(Vert { p, n: V::default(), a })
            }
        }
        self.sew(o, nu, nv, wu, wv, mat)
    }
    pub fn wide(
        &mut self,
        nu: usize,
        nv: usize,
        wu: bool,
        wv: bool,
        mat: u16,
        f: impl Fn(usize, usize) -> (V, [f32; 4]) + Sync,
    ) -> usize {
        if nu * nv < 60_000 {
            return self.grid(nu, nv, wu, wv, mat, f);
        }
        let o = self.v.len();
        for r in par((0..nu).collect(), |i| {
            (0..nv)
                .map(|j| {
                    let (p, a) = f(i, j);
                    Vert { p, n: V::default(), a }
                })
                .collect::<Vec<_>>()
        }) {
            self.v.extend(r)
        }
        self.sew(o, nu, nv, wu, wv, mat)
    }
    fn sew(&mut self, o: usize, nu: usize, nv: usize, wu: bool, wv: bool, mat: u16) -> usize {
        let t0 = self.t.len();
        for i in 0..if wu { nu } else { nu - 1 } {
            for j in 0..if wv { nv } else { nv - 1 } {
                let q = |a: usize, b: usize| (o + (a % nu) * nv + b % nv) as u32;
                let (a, b, c, d) = (q(i, j), q(i + 1, j), q(i + 1, j + 1), q(i, j + 1));
                let l = |x: u32, y: u32| (self.v[x as usize].p - self.v[y as usize].p).len();
                let (x, y) = if l(a, c) <= l(b, d) { ([a, b, c], [a, c, d]) } else { ([a, b, d], [b, c, d]) };
                for t in [x, y] {
                    let e = |k: usize| self.v[t[k] as usize].p;
                    if (e(1) - e(0)).cross(e(2) - e(0)).len() > 1e-12 {
                        self.t.push(t);
                        self.m.push(mat)
                    }
                }
            }
        }
        let _ = t0;
        o
    }
    pub fn lids(&mut self, o: usize, nu: usize, nv: usize, mat: u16) {
        for (r, flip) in [(o, false), (o + (nu - 1) * nv, true)] {
            for j in 1..nv - 1 {
                let (a, b, c) = (r as u32, (r + j) as u32, (r + j + 1) as u32);
                self.t.push(if flip { [a, c, b] } else { [a, b, c] });
                self.m.push(mat)
            }
        }
    }
    pub fn outward(&mut self, t0: usize) {
        let c = self.v[self.t[t0][0] as usize].p;
        let mut s = 0f64;
        for t in &self.t[t0..] {
            let p = |k: usize| self.v[t[k] as usize].p - c;
            s += p(0).cross(p(1)).dot(p(2)) as f64
        }
        if s < 0.0 {
            for t in &mut self.t[t0..] {
                t.swap(1, 2)
            }
        }
    }
    pub fn normals(&mut self) {
        for x in &mut self.v {
            x.n = V::default()
        }
        for t in &self.t {
            let [a, b, c] = t.map(|i| self.v[i as usize].p);
            let n = (b - a).cross(c - a);
            for i in t {
                self.v[*i as usize].n += n
            }
        }
        for x in &mut self.v {
            x.n = x.n.unit()
        }
    }
    pub fn append(&mut self, o: &Mesh, m: &M) {
        let k = self.v.len() as u32;
        self.v.extend(o.v.iter().map(|x| Vert { p: m.p(x.p), n: m.d(x.n).unit(), a: x.a }));
        self.t.extend(o.t.iter().map(|t| t.map(|i| i + k)));
        self.m.extend_from_slice(&o.m)
    }
    pub fn close(&mut self) {
        let bx: Vec<(V, V)> = self
            .t
            .iter()
            .map(|t| {
                let [a, b, c] = t.map(|i| self.v[i as usize].p);
                (a.lo(b).lo(c), a.hi(b).hi(c))
            })
            .collect();
        let (b, ord) = Bvh::build(&bx, 4);
        self.b = b;
        self.t = ord.iter().map(|i| self.t[*i as usize]).collect();
        self.m = ord.iter().map(|i| self.m[*i as usize]).collect();
        self.tri = self
            .t
            .iter()
            .map(|t| {
                let [a, b, c] = t.map(|i| self.v[i as usize].p);
                Tri { a, e: b - a, f: c - a }
            })
            .collect();
    }
    #[inline]
    pub fn ng(&self, t: u32) -> V {
        let q = &self.tri[t as usize];
        q.e.cross(q.f)
    }
    #[inline]
    pub fn ray<const ANY: bool>(&self, o: V, d: V, t0: f32, t1: f32) -> Option<(f32, u32, f32, f32)> {
        self.ray_but::<ANY>(o, d, t0, t1, u32::MAX)
    }
    #[inline]
    pub fn ray_in<const ANY: bool>(&self, root: u32, o: V, d: V, t0: f32, t1: f32) -> Option<(f32, u32, f32, f32)> {
        let mut best = None;
        let mut far = t1;
        self.b.walk_from(root, o, d, t0, t1, |s, n, _| {
            for i in s..s + n {
                if let Some((t, u, w)) = self.tri[i as usize].hit(o, d, t0, far) {
                    far = t;
                    best = Some((t, i, u, w));
                    if ANY {
                        return -1.0;
                    }
                }
            }
            far
        });
        best
    }
    #[inline]
    pub fn ray_but<const ANY: bool>(&self, o: V, d: V, t0: f32, t1: f32, but: u32) -> Option<(f32, u32, f32, f32)> {
        let mut best = None;
        let mut far = t1;
        self.b.walk(o, d, t0, t1, |s, n, _| {
            for i in s..s + n {
                if i == but {
                    continue;
                }
                if let Some((t, u, w)) = self.tri[i as usize].hit(o, d, t0, far) {
                    far = t;
                    best = Some((t, i, u, w));
                    if ANY {
                        return -1.0;
                    }
                }
            }
            far
        });
        best
    }
    pub fn bounds(&self) -> (V, V) {
        self.v.iter().fold((V::all(1e30), V::all(-1e30)), |(a, b), x| (a.lo(x.p), b.hi(x.p)))
    }
}
pub struct Tri {
    a: V,
    e: V,
    f: V,
}
impl Tri {
    #[inline]
    fn hit(&self, o: V, d: V, t0: f32, t1: f32) -> Option<(f32, f32, f32)> {
        let p = d.cross(self.f);
        let det = self.e.dot(p);
        if det.abs() < 1e-24 {
            return None;
        }
        let k = 1.0 / det;
        let s = o - self.a;
        let u = s.dot(p) * k;
        if !(0.0..=1.0).contains(&u) {
            return None;
        }
        let q = s.cross(self.e);
        let w = d.dot(q) * k;
        if w < 0.0 || u + w > 1.0 {
            return None;
        }
        let t = self.f.dot(q) * k;
        if t > t0 && t < t1 {
            Some((t, u, w))
        } else {
            None
        }
    }
}
pub struct Inst {
    pub mesh: u32,
    pub m: M,
    pub inv: M,
    pub tint: f32,
    pub lamp: f32,
}
#[derive(Default)]
pub struct Scene {
    pub mats: Vec<Mat>,
    pub mesh: Vec<Mesh>,
    pub inst: Vec<Inst>,
    way: Vec<(u32, u32)>,
    b: Bvh,
    pub land: Option<(crate::ground::Bed, V)>,
}
#[derive(Clone, Copy)]
pub struct Hit {
    pub t: f32,
    pub inst: u32,
    pub tri: u32,
    pub u: f32,
    pub w: f32,
}
pub struct Surf {
    pub p: V,
    pub n: V,
    pub ng: V,
    pub a: [f32; 4],
    pub mat: usize,
    pub loc: V,
}
impl Scene {
    pub fn mat(&mut self, m: Mat) -> u16 {
        self.mats.push(m);
        (self.mats.len() - 1) as u16
    }
    pub fn add(&mut self, m: Mesh) -> u32 {
        self.mesh.push(m);
        (self.mesh.len() - 1) as u32
    }
    pub fn put(&mut self, mesh: u32, m: M, tint: f32) {
        self.inst.push(Inst { mesh, inv: m.inv(), m, tint, lamp: 1.0 })
    }
    pub fn once(&mut self, m: Mesh, at: M) -> u32 {
        let k = self.add(m);
        self.put(k, at, 1.0);
        k
    }
    pub fn close(&mut self) {
        for m in &mut self.mesh {
            m.normals();
            m.close()
        }
        let hull: Vec<Vec<(V, V, u32)>> = self
            .mesh
            .iter()
            .map(|m| {
                let (a, b) = m.bounds();
                m.b.open(if (b - a).len() > 200.0 { 2 } else { 1 })
            })
            .collect();
        let mut bx = vec![];
        let mut way = vec![];
        for (k, i) in self.inst.iter().enumerate() {
            let ab = |v: V| V(v.0.abs(), v.1.abs(), v.2.abs());
            let (ax, ay, az) = (ab(i.m.x), ab(i.m.y), ab(i.m.z));
            for (a, b, c) in &hull[i.mesh as usize] {
                let (m, h) = (i.m.p((*a + *b) * 0.5), (*b - *a) * 0.5);
                let e = ax * h.0 + ay * h.1 + az * h.2;
                bx.push((m - e, m + e));
                way.push((k as u32, *c))
            }
        }
        let (b, ord) = Bvh::build(&bx, 1);
        self.b = b;
        self.way = ord.iter().map(|i| way[*i as usize]).collect();
    }
    pub fn tris(&self) -> (usize, u64) {
        (self.mesh.iter().map(|m| m.t.len()).sum(), self.inst.iter().map(|i| self.mesh[i.mesh as usize].t.len() as u64).sum())
    }
    #[inline]
    pub fn ray(&self, o: V, d: V, t0: f32, t1: f32) -> Option<Hit> {
        let mut best = None;
        let mut far = t1;
        self.b.walk(o, d, t0, t1, |s, n, _| {
            for q in s..s + n {
                let (i, c) = self.way[q as usize];
                let k = &self.inst[i as usize];
                if let Some((t, tri, u, w)) = self.mesh[k.mesh as usize].ray_in::<false>(c, k.inv.p(o), k.inv.d(d), t0, far) {
                    far = t;
                    best = Some(Hit { t, inst: i, tri, u, w })
                }
            }
            far
        });
        best
    }
    pub fn free(&self, o: V, d: V, t0: f32, t1: f32) -> f32 {
        let mut o = o;
        let mut left = 1.0;
        for _ in 0..6 {
            let mut hit: Option<(f32, u32, u32)> = None;
            self.b.walk(o, d, t0, t1, |s, n, _| {
                for q in s..s + n {
                    let (i, c) = self.way[q as usize];
                    let k = &self.inst[i as usize];
                    if let Some((t, tri, _, _)) = self.mesh[k.mesh as usize].ray_in::<true>(c, k.inv.p(o), k.inv.d(d), t0, t1) {
                        hit = Some((t, i, tri));
                        return -1.0;
                    }
                }
                t1
            });
            match hit {
                None => return left,
                Some((t, i, tri)) => {
                    let me = &self.mesh[self.inst[i as usize].mesh as usize];
                    if self.mats[me.m[tri as usize] as usize].kind != Kind::Water {
                        return 0.0;
                    }
                    left *= 0.93;
                    o = o + d * (t + t0)
                }
            }
        }
        0.0
    }
    pub fn surf(&self, h: &Hit, o: V, d: V) -> Surf {
        let k = &self.inst[h.inst as usize];
        let me = &self.mesh[k.mesh as usize];
        self.surf_at(k, me, h.tri, h.u, h.w, o + d * h.t)
    }
    pub fn surf_at(&self, k: &Inst, me: &Mesh, tri: u32, u: f32, w: f32, p: V) -> Surf {
        let t = me.t[tri as usize];
        let [a, b, c] = t.map(|i| &me.v[i as usize]);
        let q = 1.0 - u - w;
        let mut x = [0.0; 4];
        for i in 0..4 {
            x[i] = a.a[i] * q + b.a[i] * u + c.a[i] * w
        }
        for i in 0..3 {
            x[i] *= k.tint
        }
        let ng = k.m.d(me.ng(tri)).unit();
        let mut n = k.m.d(a.n * q + b.n * u + c.n * w).unit();
        if n.dot(ng) < 0.0 {
            n = -n
        }
        Surf { p, n, ng, a: x, mat: me.m[tri as usize] as usize, loc: a.p * q + b.p * u + c.p * w }
    }
}
