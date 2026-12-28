use crate::{bvh::*, math::*};

#[derive(Clone, Copy, Debug)]
pub struct Vert {
    pub p: V,
    pub n: V,
    pub uv: [f32; 4],
    pub c: V,
    pub k: f32,
}
#[derive(Clone, Default)]
pub struct Geo {
    pub v: Vec<Vert>,
    pub f: Vec<[u32; 3]>,
    pub m: Vec<u32>,
    pub rod: Vec<Rod>,
}
#[derive(Clone, Copy, Debug)]
pub struct Rod {
    pub a: V,
    pub ra: f32,
    pub b: V,
    pub rb: f32,
    pub ca: V,
    pub cb: V,
    pub m: u32,
}
impl Geo {
    pub fn vert(&mut self, p: V, uv: [f32; 4], c: V, k: f32) -> u32 {
        self.v.push(Vert { p, n: O, uv, c, k });
        self.v.len() as u32 - 1
    }
    pub fn tri(&mut self, a: u32, b: u32, c: u32, m: u32) {
        if a != b && b != c && a != c {
            self.f.push([a, b, c]);
            self.m.push(m);
        }
    }
    pub fn sheet(&mut self, nu: usize, nv: usize, ring: bool, m: u32, f: &dyn Fn(f32, f32) -> Vert) {
        let b = self.v.len() as u32;
        let w = nv + 1;
        for i in 0..=nu {
            for j in 0..=nv {
                let mut x = f(i as f32 / nu as f32, j as f32 / nv as f32);
                if ring && j == nv {
                    x.p = f(i as f32 / nu as f32, 0.0).p;
                }
                self.v.push(x);
            }
        }
        let at = |i: usize, j: usize| b + (i * w + j) as u32;
        let from = self.f.len();
        for i in 0..nu {
            for j in 0..nv {
                let (a, c, d, e) = (at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1));
                self.tri(a, c, d, m);
                self.tri(a, d, e, m);
            }
        }
        let mut n = vec![O; (nu + 1) * w];
        for t in &self.f[from..] {
            let q = |k: u32| self.v[k as usize].p;
            let g = (q(t[1]) - q(t[0])).cross(q(t[2]) - q(t[0]));
            for k in t {
                n[(*k - b) as usize] += g;
            }
        }
        if ring {
            for i in 0..=nu {
                let s = n[i * w] + n[i * w + nv];
                n[i * w] = s;
                n[i * w + nv] = s;
            }
        }
        for e in [0, nu] {
            let p0 = self.v[at(e, 0) as usize].p;
            if (1..=nv).all(|j| (self.v[at(e, j) as usize].p - p0).len() < 1e-6) {
                let s = (0..=nv).fold(O, |a, j| a + n[e * w + j]);
                for j in 0..=nv {
                    n[e * w + j] = s;
                }
            }
        }
        for (i, x) in n.iter().enumerate() {
            let v = &mut self.v[b as usize + i];
            if v.n.len() < 0.5 {
                v.n = x.unit();
            }
        }
    }
    pub fn add(&mut self, o: &Geo, m: &M) {
        let b = self.v.len() as u32;
        let i = m.inv();
        let s = m.dir(X).len();
        for v in &o.v {
            let mut v = *v;
            v.p = m.pt(v.p);
            v.n = i.tdir(v.n).unit();
            self.v.push(v);
        }
        self.f.extend(o.f.iter().map(|t| [t[0] + b, t[1] + b, t[2] + b]));
        self.m.extend_from_slice(&o.m);
        self.rod.extend(o.rod.iter().map(|r| Rod { a: m.pt(r.a), b: m.pt(r.b), ra: r.ra * s, rb: r.rb * s, ..*r }));
    }
    pub fn strand(&mut self, p: &[V], r: &dyn Fn(f32) -> f32, c: &dyn Fn(f32) -> V, m: u32) {
        let n = p.len() - 1;
        for i in 0..n {
            let (s, t) = (i as f32 / n as f32, (i + 1) as f32 / n as f32);
            self.rod.push(Rod { a: p[i], ra: r(s), b: p[i + 1], rb: r(t), ca: c(s), cb: c(t), m });
        }
    }
    pub fn tube(&mut self, p: &[V], r: &dyn Fn(f32) -> f32, ns: usize, c: V, m: u32) {
        let n = p.len() - 1;
        let fr = frames(p, V(0.123, 0.456, 0.881).unit());
        let l: Vec<f32> = {
            let mut s = 0.0;
            let mut o = vec![0.0];
            for i in 0..n {
                s += (p[i + 1] - p[i]).len();
                o.push(s);
            }
            o
        };
        self.sheet(n, ns, true, m, &|u, v| {
            let i = (u * n as f32 + 0.5) as usize;
            let a = v * 6.2831853;
            let q = r(u);
            Vert { p: p[i] + (fr[i].0 * a.cos() + fr[i].1 * a.sin()) * q, n: O, uv: [u, v, l[i], a * q], c, k: 0.0 }
        });
    }
    pub fn ball(&mut self, o: V, r: V, nu: usize, c: V, m: u32) {
        self.sheet(nu, nu * 2, true, m, &|u, v| {
            let (a, b) = (u * 3.14159265, -v * 6.2831853);
            let d = V(a.sin() * b.cos(), a.sin() * b.sin(), a.cos());
            Vert { p: o + d * r, n: O, uv: [u, v, u * 3.14 * r.0, v * 6.28 * r.0], c, k: 0.0 }
        });
    }
}
pub fn frames(p: &[V], up: V) -> Vec<(V, V)> {
    let n = p.len();
    let t = |i: usize| (p[(i + 1).min(n - 1)] - p[i.max(1) - 1]).unit();
    let mut u = up.off(t(0)).unit();
    let mut o = vec![];
    for i in 0..n {
        let d = t(i);
        u = u.off(d).unit();
        o.push((u.cross(d), u));
    }
    o
}
pub fn curve(p: &[V], k: usize) -> Vec<V> {
    let n = p.len() as i32;
    let q = |i: i32| p[i.max(0).min(n - 1) as usize];
    let mut o = vec![];
    for i in 0..n - 1 {
        for j in 0..k {
            let t = j as f32 / k as f32;
            let (a, b, c, d) = (q(i - 1), q(i), q(i + 1), q(i + 2));
            o.push(
                (b * 2.0 + (c - a) * t + (a * 2.0 - b * 5.0 + c * 4.0 - d) * (t * t) + (b * 3.0 - a - c * 3.0 + d) * (t * t * t))
                    * 0.5,
            );
        }
    }
    o.push(q(n - 1));
    o
}
pub struct Model {
    pub v: Vec<Vert>,
    pub f: Vec<[u32; 3]>,
    pub m: Vec<u32>,
    pub tri: Vec<[f32; 9]>,
    pub tb: Bvh,
    pub rod: Vec<Rod>,
    pub rb: Bvh,
    pub all: Box3,
}
impl Model {
    pub fn new(g: Geo) -> Model {
        let bx: Vec<Box3> =
            g.f.iter()
                .map(|t| {
                    let mut b = Box3::NONE;
                    for &k in t {
                        b.pt(g.v[k as usize].p);
                    }
                    b
                })
                .collect();
        let tb = Bvh::new(&bx, 4);
        let f: Vec<[u32; 3]> = tb.order.iter().map(|&i| g.f[i as usize]).collect();
        let m = tb.order.iter().map(|&i| g.m[i as usize]).collect();
        let tri = f
            .iter()
            .map(|t| {
                let (a, b, c) = (g.v[t[0] as usize].p, g.v[t[1] as usize].p, g.v[t[2] as usize].p);
                let (e, f) = (b - a, c - a);
                [a.0, a.1, a.2, e.0, e.1, e.2, f.0, f.1, f.2]
            })
            .collect();
        let rx: Vec<Box3> = g
            .rod
            .iter()
            .map(|s| {
                let mut b = Box3::NONE;
                let w = V::all(s.ra.max(s.rb));
                b.pt(s.a - w);
                b.pt(s.a + w);
                b.pt(s.b - w);
                b.pt(s.b + w);
                b
            })
            .collect();
        let rb = Bvh::new(&rx, 4);
        let rod = rb.order.iter().map(|&i| g.rod[i as usize]).collect();
        let mut all = tb.all;
        all.add(&rb.all);
        Model { v: g.v, f, m, tri, tb, rod, rb, all }
    }
}
