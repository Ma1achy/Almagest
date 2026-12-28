use crate::{bvh::*, geo::*, kit::*, vector::*, scales::*};
pub struct Hull {
    pub pos: Vec<V>,
    pub nrm: Vec<V>,
    pub tri: Vec<[u32; 3]>,
    b: Bvh,
    near: Grid,
    of: Vec<Vec<u32>>,
    pub limb: Vec<u8>,
}
impl Hull {
    pub fn new(b: &Beast, limb: &dyn Fn(&str) -> u8) -> Hull {
        let p = b.still();
        let tri = b.skin.m.t.clone();
        let bx: Vec<Box3> = tri
            .iter()
            .map(|t| {
                let mut b = Box3::NONE;
                for k in t {
                    b.pt(p.pos[*k as usize]);
                }
                b
            })
            .collect();
        let mut of = vec![vec![]; p.pos.len()];
        let mut e = 0.0;
        for (i, t) in tri.iter().enumerate() {
            for k in 0..3 {
                of[t[k] as usize].push(i as u32);
                e += (p.pos[t[k] as usize] - p.pos[t[(k + 1) % 3] as usize]).len();
            }
        }
        let e = e / (3 * tri.len()) as f32;
        let mut g = Grid::new(3.0 * e);
        for (i, q) in p.pos.iter().enumerate() {
            g.add(i as u32, *q, 2.0 * e);
        }
        let names: Vec<u8> = b.body.bones.b.iter().map(|b| limb(&b.name)).collect();
        let limb = b.skin.bone.iter().map(|&i| names[i as usize]).collect();
        Hull { b: Bvh::new(&bx, 4), pos: p.pos, nrm: p.nrm, tri, near: g, of, limb }
    }
    fn hit(&self, o: V, d: V) -> Option<(f32, usize, [f32; 3])> {
        let mut far = 1e9;
        let mut best = None;
        self.b.walk(o, d, 0.0, &mut far, |f, n, far| {
            for k in f..f + n {
                let i = self.b.order[k] as usize;
                let t = self.tri[i];
                let (a, e, g) = (
                    self.pos[t[0] as usize],
                    self.pos[t[1] as usize] - self.pos[t[0] as usize],
                    self.pos[t[2] as usize] - self.pos[t[0] as usize],
                );
                let p = d.cross(g);
                let det = e.dot(p);
                if det == 0.0 {
                    continue;
                }
                let s = o - a;
                let u = s.dot(p) / det;
                let c = s.cross(e);
                let v = d.dot(c) / det;
                if u < 0.0 || v < 0.0 || u + v > 1.0 {
                    continue;
                }
                let t = g.dot(c) / det;
                if t > 0.0 && t < *far && e.cross(g).dot(d) > 0.0 {
                    *far = t;
                    best = Some((t, i, [1.0 - u - v, u, v]));
                }
            }
            false
        });
        best
    }
    pub fn limb_at(&self, p: V) -> u8 {
        let mut b = (f32::MAX, 0u8);
        for &i in self.near.at(p) {
            let d = (self.pos[i as usize] - p).len();
            if d < b.0 {
                b = (d, self.limb[i as usize]);
            }
        }
        b.1
    }
    pub fn onto(&self, o: V, d: V) -> Option<(V, V)> {
        let mut far = 1e9;
        let mut best = None;
        self.b.walk(o, d, 0.0, &mut far, |f, n, far| {
            for k in f..f + n {
                let t = self.tri[self.b.order[k] as usize];
                let (a, e, g) = (
                    self.pos[t[0] as usize],
                    self.pos[t[1] as usize] - self.pos[t[0] as usize],
                    self.pos[t[2] as usize] - self.pos[t[0] as usize],
                );
                let p = d.cross(g);
                let det = e.dot(p);
                if det == 0.0 {
                    continue;
                }
                let s = o - a;
                let u = s.dot(p) / det;
                let c = s.cross(e);
                let v = d.dot(c) / det;
                if u < 0.0 || v < 0.0 || u + v > 1.0 {
                    continue;
                }
                let q = g.dot(c) / det;
                if q > 0.0 && q < *far {
                    *far = q;
                    best = Some((
                        o + d * q,
                        (self.nrm[t[0] as usize] * (1.0 - u - v) + self.nrm[t[1] as usize] * u + self.nrm[t[2] as usize] * v)
                            .unit(),
                    ));
                }
            }
            false
        });
        best
    }
}
impl Skin for Hull {
    fn out(&self, from: V, dir: V) -> Option<(V, V)> {
        self.hit(from, dir).map(|(t, i, w)| {
            let q = self.tri[i];
            (
                from + dir * t,
                (self.nrm[q[0] as usize] * w[0] + self.nrm[q[1] as usize] * w[1] + self.nrm[q[2] as usize] * w[2]).unit(),
            )
        })
    }
    fn close(&self, p: V, reach: f32) -> Option<(V, V)> {
        let mut best = (f32::MAX, 0usize);
        for &i in self.near.at(p) {
            let d = self.pos[i as usize] - p;
            let d = d.dot(d);
            if d < best.0 {
                best = (d, i as usize);
            }
        }
        if best.0 > reach * reach {
            return None;
        }
        let mut o = (f32::MAX, V::all(0.0), V::all(0.0));
        for &t in &self.of[best.1] {
            let t = self.tri[t as usize];
            let (a, b, c) = (self.pos[t[0] as usize], self.pos[t[1] as usize], self.pos[t[2] as usize]);
            let (e, g) = (b - a, c - a);
            let s = p - a;
            let (ee, eg, gg, se, sg) = (e.dot(e), e.dot(g), g.dot(g), s.dot(e), s.dot(g));
            let det = ee * gg - eg * eg;
            if det < 1e-12 {
                continue;
            }
            let mut u = sat((gg * se - eg * sg) / det);
            let mut v = sat((ee * sg - eg * se) / det);
            let k = u + v;
            if k > 1.0 {
                u /= k;
                v /= k;
            }
            let q = a + e * u + g * v;
            let d = (q - p).dot(q - p);
            if d < o.0 {
                o = (
                    d,
                    q,
                    (self.nrm[t[0] as usize] * (1.0 - u - v) + self.nrm[t[1] as usize] * u + self.nrm[t[2] as usize] * v).unit(),
                );
            }
        }
        if o.0 == f32::MAX {
            None
        } else {
            Some((o.1, o.2))
        }
    }
}
pub struct Axis {
    p: Vec<V>,
    a: Vec<V>,
    f: Vec<V>,
    s: Vec<f32>,
    pub len: f32,
}
impl Axis {
    pub fn new(b: &Beast, ids: &[usize]) -> Axis {
        Axis::of(b, &b.rest(), ids)
    }
    pub fn of(b: &Beast, fr: &[body::bones::Fr], ids: &[usize]) -> Axis {
        let mut o = Axis { p: vec![], a: vec![], f: vec![], s: vec![], len: 0.0 };
        for &i in ids {
            let (p, a, f, _) = Beast::axes(&fr[i]);
            let l = b.len(i);
            o.p.push(p + a * (l * 0.5));
            o.a.push(a);
            o.f.push(f);
            o.s.push(o.len + 0.5 * l);
            o.len += l;
        }
        let n = ids.len() - 1;
        let (p, a, _, _) = Beast::axes(&fr[ids[n]]);
        let e = b.len(ids[n]);
        o.p.push(p + a * e);
        o.a.push(a);
        o.f.push(o.f[n]);
        o.s.push(o.len);
        let (p, a, _, _) = Beast::axes(&fr[ids[0]]);
        o.p.insert(0, p);
        o.a.insert(0, a);
        o.f.insert(0, o.f[0]);
        o.s.insert(0, 0.0);
        o
    }
    pub fn at(&self, t: f32) -> (V, V, V, V) {
        let x = t.max(0.0).min(1.0) * self.len;
        let mut i = 0;
        while i + 2 < self.s.len() && self.s[i + 1] < x {
            i += 1;
        }
        let k = sat((x - self.s[i]) / (self.s[i + 1] - self.s[i]).max(1e-6));
        let a = mix(self.a[i], self.a[i + 1], k).unit();
        let f = mix(self.f[i], self.f[i + 1], k);
        let f = (f - a * f.dot(a)).unit();
        let l = f.cross(a);
        (mix(self.p[i], self.p[i + 1], k), a, f, l)
    }
}
pub type Paint<'a> = dyn Fn(&Scale, &Spot, V, V) -> Stuff + Sync + 'a;
pub fn dress(
    h: &Hull,
    c: &Coat,
    p: &Posed,
    soft: &(dyn Fn(V, V) -> Stuff + Sync),
    paint: &Paint,
    size: &(dyn Fn(V) -> f32 + Sync),
) -> Mesh {
    relief(
        h,
        p,
        &|r, n, pull| c.at_pulled(r, n, pull).h,
        &|r, n, pull| {
            let s = c.at_pulled(r, n, pull);
            if s.id == u32::MAX {
                soft(r, n)
            } else {
                paint(&c.s[s.id as usize], &s, r, n).mix(&soft(r, n), s.soft)
            }
        },
        size,
    )
}

pub fn relief(
    h: &Hull,
    p: &Posed,
    high: &(dyn Fn(V, V, f32) -> f32 + Sync),
    stuff: &(dyn Fn(V, V, f32) -> Stuff + Sync),
    size: &(dyn Fn(V) -> f32 + Sync),
) -> Mesh {
    let warp = |i: usize| (-p.squeeze[i].0).max(0.0).min(0.35);
    fine(
        &h.tri,
        &|t| {
            let q = h.tri[t];
            let l = (0..3).map(|k| (p.pos[q[k] as usize] - p.pos[q[(k + 1) % 3] as usize]).len()).fold(0.0, f32::max);
            ((l / size(p.pos[q[0] as usize])).ceil() as usize).clamp(1, 24)
        },
        &|t, w| {
            let q = h.tri[t].map(|k| k as usize);
            let b3 = |l: &[V]| l[q[0]] * w[0] + l[q[1]] * w[1] + l[q[2]] * w[2];
            let (r, rn) = (b3(&h.pos), b3(&h.nrm).unit());
            let (x, n) = (b3(&p.pos), b3(&p.nrm).unit());
            let pull = warp(q[0]) * w[0] + warp(q[1]) * w[1] + warp(q[2]) * w[2];
            let lift = |l: &[V], nn: &[V], x: V| {
                let mut o = V::all(0.0);
                for k in 0..3 {
                    let (c, m) = (l[q[k]], nn[q[k]]);
                    o += (x - m * (x - c).dot(m)) * w[k];
                }
                x * 0.4 + o * 0.6
            };
            let x = lift(&p.pos, &p.nrm, x);
            let s = high(r, rn, pull);
            let (e1, e2) = (h.pos[q[1]] - h.pos[q[0]], h.pos[q[2]] - h.pos[q[0]]);
            let l = 0.5 * (e1.len() + e2.len()).max(1e-5);
            let d = (0.022f32).min(0.3 * l) / l;
            let (h1, h2) = ((high(r + e1 * d, rn, pull) - s) / d, (high(r + e2 * d, rn, pull) - s) / d);
            let (a, b) = (p.pos[q[1]] - p.pos[q[0]], p.pos[q[2]] - p.pos[q[0]]);
            let (aa, ab, bb) = (a.dot(a), a.dot(b), b.dot(b));
            let det = (aa * bb - ab * ab).max(1e-12);
            let g = (a * (bb * h1 - ab * h2) + b * (aa * h2 - ab * h1)) * (1.0 / det);
            let gl = g.len();
            let g = g * (1.0f32).min(3.0 / gl.max(1e-6));
            (x + n * s, (n - g).unit(), stuff(r, rn, pull), [r.0, r.1])
        },
    )
}

pub fn carry_tail(b: &Beast, h: &Hull, p: &mut Posed, chain: &str, limb: u8, blend: f32) {
    let ids = b.chain(chain, "");
    let (a0, a1) = (Axis::new(b, &ids), Axis::of(b, &p.fr, &ids));
    for i in 0..p.pos.len() {
        if h.limb[i] != limb {
            continue;
        }
        let q = h.pos[i];
        let s = a0.at(0.0);
        let x = (q - s.0).dot(s.1);
        let t = x / a0.len;
        let (c, a, f, l) = a0.at(t);
        let d = q - c;
        let (c1, a2, f1, l1) = a1.at(t);
        let o = c1 + f1 * d.dot(f) + l1 * d.dot(l) + a2 * d.dot(a);
        p.pos[i] = mix(p.pos[i], o, smooth(0.2 * blend, blend, x));
    }
    let mut m = Mesh::new(Kind::Hide);
    m.pos = std::mem::take(&mut p.pos);
    m.tri = b.skin.m.t.clone();
    m.normals();
    p.pos = m.pos;
    p.nrm = m.nrm;
}

pub fn carry_long(b: &Beast, ids: &[usize], fr: Vec<body::bones::Fr>, rigid: usize, blend: f32) -> Posed {
    let (r, n) = (b.rest(), &fr);
    let (a0, a1) = (Axis::new(b, ids), Axis::of(b, n, ids));
    let st = b.still();
    let start = a0.at(0.0);
    let q: Vec<(V, f32, V)> = each(st.pos.len(), |i| {
        let p = st.pos[i];
        let x = (p - start.0).dot(start.1);
        let t = x / a0.len;
        let (c, a, f, l) = a0.at(t);
        let d = p - c;
        let (u, v, w) = (d.dot(f), d.dot(l), d.dot(a));
        let (c1, aa, f1, l1) = a1.at(t);
        let long = c1 + f1 * u + l1 * v + aa * w;
        let e = 4.0 / a0.len;
        let turn = (a1.at(t + e).1 - a1.at(t - e).1).dot(l1) / (8.0f32).min(2.0 * e * a0.len);
        let pull = -turn * v;
        let (h0, h1) = (&r[rigid], &n[rigid]);
        let g = |v: V| body::vector::V(v.0, v.1, v.2);
        let l = h0.local(g(p) - h0.p);
        let hp = h1.p + h1.dir(l);
        let hp = V(hp.0, hp.1, hp.2);
        let k = smooth(-0.2 * blend, blend, x);
        (mix(hp, long, k), -pull * k, aa)
    });
    let mut m = Mesh::new(Kind::Hide);
    m.pos = q.iter().map(|x| x.0).collect();
    m.tri = b.skin.m.t.clone();
    m.normals();
    Posed { pos: m.pos, nrm: m.nrm, squeeze: q.iter().map(|x| (x.1, x.2)).collect(), fr }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn loops_that_touch_do_not_tear_each_other() {
        let text = "body worm cell=.5\nbone root - from=0,0,5 len=1 dir=0\nchain spine root n=60 len=240 dir=180 from=0,0,0 range=-90,90,-90,90,-90,90\nbone head root len=6 dir=0 from=0,0,0\nloft a k=.05\n  head .8 1 1 1\n  spine1 .5 5 5 5\n  spine15 .5 5 5 5\n  spine30 .5 5 5 5\n  spine45 .5 5 5 5\n  spine60 .5 5 5 5\nskin * thick=.1 gap=.1 edge=1.6\n";
        let body = body::Body::grow(text, &|_| String::new(), Default::default());
        let skin = body.skin(1.0);
        let b = Beast { body, skin: skin.into() };
        let ids = b.chain("spine", "");
        let line: Vec<V> = (0..=80)
            .map(|i| {
                let a = i as f32 * 0.16;
                let r = 14.0 + 1.75 * a;
                V(r * a.cos(), r * a.sin(), 5.0)
            })
            .collect();
        let l: Vec<f32> = ids.iter().map(|&i| b.len(i)).collect();
        let p = along(&line, &l);
        let up = V(0.0, 0.0, 1.0);
        let t = (p[1] - p[0]).unit();
        let fr = b.lay(&[
            Line { bones: ids.clone(), pts: p.clone(), front: vec![up; 60] },
            Line { bones: vec![b.id("head")], pts: vec![p[0], p[0] - t * 6.0], front: vec![up] },
        ]);
        let hd = b.id("head");
        let q = carry_long(&b, &ids, fr, hd, 3.0);
        let mut worst = 0.0f32;
        for t in &b.skin.m.t {
            for k in 0..3 {
                let (i, j) = (t[k] as usize, t[(k + 1) % 3] as usize);
                let (a, c) = ((q.pos[i] - q.pos[j]).len(), {
                    let (x, y) = (b.skin.m.p[i], b.skin.m.p[j]);
                    (x - y).len()
                });
                if c > 0.4 {
                    worst = worst.max(a / c);
                }
            }
        }
        assert!(worst < 1.9, "an edge stretched {worst} times");
    }
}
