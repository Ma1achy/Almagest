use crate::vector::*;
#[derive(Clone, Copy, Debug)]
pub struct Sec {
    pub up: f32,
    pub dn: f32,
    pub w: f32,
    pub eu: f32,
    pub ed: f32,
}
impl Sec {
    pub const fn new(up: f32, dn: f32, w: f32) -> Sec {
        Sec { up, dn, w, eu: 2.0, ed: 2.0 }
    }
    pub fn mix(a: &Sec, b: &Sec, t: f32) -> Sec {
        let l = |x: f32, y: f32| x + (y - x) * t;
        Sec { up: l(a.up, b.up), dn: l(a.dn, b.dn), w: l(a.w, b.w), eu: l(a.eu, b.eu), ed: l(a.ed, b.ed) }
    }
}
#[derive(Clone, Copy, Debug)]
pub struct Node {
    pub p: V,
    pub up: V,
    pub b0: u8,
    pub b1: u8,
    pub w1: f32,
    pub s: Sec,
    pub k: f32,
}
#[derive(Clone, Debug)]
pub struct Loft {
    pub n: Vec<Node>,
    pub tag: u8,
    pub muscle: bool,
    pub len: f32,
}
#[derive(Clone, Debug)]
pub struct Posed {
    p: Vec<V>,
    up: Vec<V>,
    side: Vec<V>,
    s: Vec<Sec>,
    k: Vec<f32>,
    lo: V,
    hi: V,
    pub tag: u8,
}
fn cat(a: f32, b: f32, c: f32, d: f32, t: f32) -> f32 {
    let (t2, t3) = (t * t, t * t * t);
    0.5 * ((2.0 * b) + (c - a) * t + (2.0 * a - 5.0 * b + 4.0 * c - d) * t2 + (3.0 * b - a - 3.0 * c + d) * t3)
}
fn catv(a: V, b: V, c: V, d: V, t: f32) -> V {
    V(cat(a.0, b.0, c.0, d.0, t), cat(a.1, b.1, c.1, d.1, t), cat(a.2, b.2, c.2, d.2, t))
}
impl Loft {
    pub fn new(tag: u8, n: &[Node], per: usize) -> Loft {
        let m = n.len();
        let g = |i: i32| &n[i.max(0).min(m as i32 - 1) as usize];
        let mut o = vec![];
        for i in 0..m - 1 {
            let q = i as i32;
            let (a, b, c, d) = (g(q - 1), g(q), g(q + 1), g(q + 2));
            for j in 0..per + (i == m - 2) as usize {
                let t = j as f32 / per as f32;
                let c1 = |f: &dyn Fn(&Node) -> f32| cat(f(a), f(b), f(c), f(d), t);
                let (b0, b1, w1) = if b.b0 == c.b0 && b.b1 == c.b1 {
                    (b.b0, b.b1, b.w1 + (c.w1 - b.w1) * t)
                } else {
                    let x = if b.w1 > 0.5 { b.b1 } else { b.b0 };
                    let y = if c.w1 > 0.5 { c.b1 } else { c.b0 };
                    (x, y, t * t * (3.0 - 2.0 * t))
                };
                o.push(Node {
                    p: catv(a.p, b.p, c.p, d.p, t),
                    up: mix(b.up, c.up, t).unit(),
                    b0,
                    b1,
                    w1,
                    k: b.k + (c.k - b.k) * t,
                    s: Sec {
                        up: c1(&|n| n.s.up).max(1e-4),
                        dn: c1(&|n| n.s.dn).max(1e-4),
                        w: c1(&|n| n.s.w).max(1e-4),
                        eu: b.s.eu + (c.s.eu - b.s.eu) * t,
                        ed: b.s.ed + (c.s.ed - b.s.ed) * t,
                    },
                });
            }
        }
        let len = o.windows(2).map(|w| (w[1].p - w[0].p).len()).sum();
        Loft { n: o, tag, muscle: false, len }
    }
    pub fn muscle(tag: u8, a: (V, u8), b: (V, u8), out: V, th: f32, wide: f32, k: f32) -> Loft {
        let n: Vec<Node> = (0..7)
            .map(|i| {
                let t = i as f32 / 6.0;
                let q = (3.14159 * (0.06 + 0.88 * t)).sin().powf(0.75);
                Node { p: mix(a.0, b.0, t), up: out, b0: a.1, b1: b.1, w1: t, s: Sec::new(th * q, th * q, wide * q), k }
            })
            .collect();
        let len = (a.0 - b.0).len();
        Loft { n, tag, muscle: true, len }
    }
    pub fn pose(&self, bones: &[M]) -> Posed {
        let n = self.n.len();
        let mut p = vec![];
        let mut up = vec![];
        for a in &self.n {
            let (x, y) = (&bones[a.b0 as usize], &bones[a.b1 as usize]);
            p.push(mix(x.pt(a.p), y.pt(a.p), a.w1));
            up.push(mix(x.dir(a.up), y.dir(a.up), a.w1));
        }
        let mut f = 1.0;
        if self.muscle {
            let l = (p[n - 1] - p[0]).len();
            f = (self.len / l.max(1e-4)).sqrt().max(0.7).min(1.35);
        }
        let mut side = vec![];
        for i in 0..n {
            let d = (p[(i + 1).min(n - 1)] - p[i.max(1) - 1]).unit();
            let s = d.cross(up[i]);
            let s = if s.len() < 1e-4 { basis(d).0 } else { s.unit() };
            side.push(s);
            up[i] = s.cross(d).unit();
        }
        let s: Vec<Sec> = self.n.iter().map(|a| Sec { up: a.s.up * f, dn: a.s.dn * f, w: a.s.w * f, ..a.s }).collect();
        let mut lo = V::all(1e9);
        let mut hi = V::all(-1e9);
        for i in 0..n {
            let r = V::all(s[i].up.max(s[i].dn).max(s[i].w));
            lo = lo.min(p[i] - r);
            hi = hi.max(p[i] + r);
        }
        Posed { p, up, side, s, k: self.n.iter().map(|a| a.k).collect(), lo, hi, tag: self.tag }
    }
}
#[inline]
fn radius(s: &Sec, y: f32, z: f32, r: f32) -> f32 {
    let (c, q) = (y.abs() / r, z.abs() / r);
    let (h, e) = if z >= 0.0 { (s.up, s.eu) } else { (s.dn, s.ed) };
    if (e - 2.0).abs() < 1e-3 {
        1.0 / ((c / s.w).powi(2) + (q / h).powi(2)).sqrt()
    } else {
        ((c / s.w).powf(e) + (q / h).powf(e)).powf(-1.0 / e)
    }
}
pub struct Near {
    pub d: f32,
    pub k: f32,
    pub at: f32,
}
impl Posed {
    pub fn count(&self) -> usize {
        self.p.len()
    }
    pub fn ring(&self, i: usize, a: f32, wide: f32, more: f32) -> V {
        let (c, s) = (a.cos(), a.sin());
        let r = radius(&self.s[i], c, s, 1.0) * wide + more;
        self.p[i] + self.side[i] * (c * r) + self.up[i] * (s * r)
    }
    pub fn span(&self) -> (V, V) {
        (self.lo, self.hi)
    }
    #[inline]
    pub fn far(&self, q: V) -> f32 {
        let d = (self.lo - q).max(q - self.hi).max(V::all(0.0));
        d.len()
    }

    pub fn near(&self, q: V) -> Near {
        let n = self.p.len();
        let mut best = 1e18;
        let mut at = 0;
        let mut bt = 0.0;
        for i in 0..n - 1 {
            let e = self.p[i + 1] - self.p[i];
            let v = q - self.p[i];
            let t = sat(v.dot(e) / e.dot(e).max(1e-12));
            let w = v - e * t;
            let d = w.dot(w);
            if d < best {
                best = d;
                at = i;
                bt = t;
            }
        }
        let (a, b) = (at, at + 1);
        let c = mix(self.p[a], self.p[b], bt);
        let s = Sec::mix(&self.s[a], &self.s[b], bt);
        let up = mix(self.up[a], self.up[b], bt);
        let sd = mix(self.side[a], self.side[b], bt);
        let v = q - c;
        let (y, z) = (v.dot(sd), v.dot(up));
        let ax = v - sd * y - up * z;
        let l = ax.len();
        let r = (y * y + z * z).sqrt();
        let rr = if r > 1e-6 { radius(&s, y, z, r) } else { s.up.min(s.dn).min(s.w) };
        let d = if l > 1e-5 {
            let cap = s.up.min(s.dn).min(s.w);
            let t = (r / rr).hypot(l / cap);
            (t - 1.0) * (rr * r + cap * l) / (r + l).max(1e-6)
        } else {
            r - rr
        };
        Near { d, k: self.k[a] + (self.k[b] - self.k[a]) * bt, at: (a as f32 + bt) / (n - 1) as f32 }
    }
}
#[inline]
pub fn melt(a: f32, b: f32, k: f32) -> f32 {
    let h = (k - (a - b).abs()).max(0.0) / k;
    a.min(b) - h * h * k * 0.25
}
#[inline]
pub fn carve(a: f32, b: f32, k: f32) -> f32 {
    -melt(-a, b, k)
}
