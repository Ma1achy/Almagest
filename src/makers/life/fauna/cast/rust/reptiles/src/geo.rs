use crate::vector::*;
#[derive(Clone, Copy, Debug)]
pub struct Stuff {
    pub mel: f32,
    pub yel: f32,
    pub red: f32,
    pub blue: f32,
    pub peak: f32,
    pub soft: f32,
    pub rough: f32,
    pub thin: f32,
}
impl Default for Stuff {
    fn default() -> Self {
        Stuff { mel: 0.3, yel: 0.3, red: 0.2, blue: 0.2, peak: 540.0, soft: 0.0, rough: 0.38, thin: 0.0 }
    }
}
impl Stuff {
    pub fn pack(&self) -> [f32; 8] {
        [self.mel, self.yel, self.red, self.blue, self.peak, self.soft, self.rough, self.thin]
    }
    pub fn from(a: [f32; 8]) -> Stuff {
        Stuff { mel: a[0], yel: a[1], red: a[2], blue: a[3], peak: a[4], soft: a[5], rough: a[6], thin: a[7] }
    }
    pub fn mix(&self, o: &Stuff, t: f32) -> Stuff {
        let (a, b) = (self.pack(), o.pack());
        let mut c = [0.0; 8];
        for i in 0..8 {
            c[i] = a[i] + (b[i] - a[i]) * t;
        }
        Stuff::from(c)
    }
}
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Kind {
    Hide,
    Eye,
    Claw,
    Rock,
    Leaf,
    Soil,
    Water,
    Grey,
    Tongue,
}
#[derive(Clone)]
pub struct Mesh {
    pub kind: Kind,
    pub pos: Vec<V>,
    pub nrm: Vec<V>,
    pub stuff: Vec<Stuff>,
    pub uv: Vec<[f32; 2]>,
    pub tri: Vec<[u32; 3]>,
}
impl Mesh {
    pub fn new(kind: Kind) -> Mesh {
        Mesh { kind, pos: vec![], nrm: vec![], stuff: vec![], uv: vec![], tri: vec![] }
    }
    pub fn put(&mut self, p: V, n: V, s: Stuff, uv: [f32; 2]) -> u32 {
        self.pos.push(p);
        self.nrm.push(n);
        self.stuff.push(s);
        self.uv.push(uv);
        self.pos.len() as u32 - 1
    }
    pub fn join(&mut self, o: &Mesh) {
        let b = self.pos.len() as u32;
        self.pos.extend(&o.pos);
        self.nrm.extend(&o.nrm);
        self.stuff.extend(&o.stuff);
        self.uv.extend(&o.uv);
        self.tri.extend(o.tri.iter().map(|t| [t[0] + b, t[1] + b, t[2] + b]));
    }
    pub fn normals(&mut self) {
        let mut n = vec![V::all(0.0); self.pos.len()];
        for t in &self.tri {
            let (a, b, c) = (self.pos[t[0] as usize], self.pos[t[1] as usize], self.pos[t[2] as usize]);
            let f = (b - a).cross(c - a);
            for k in t {
                n[*k as usize] += f;
            }
        }
        self.nrm = n.into_iter().map(|v| v.unit()).collect();
    }
    pub fn weave(&mut self, base: u32, nu: u32, nv: u32, round: bool) {
        for i in 0..nu - 1 {
            for j in 0..if round { nv } else { nv - 1 } {
                let k = (j + 1) % nv;
                let (a, b, c, d) = (base + i * nv + j, base + (i + 1) * nv + j, base + (i + 1) * nv + k, base + i * nv + k);
                self.tri.push([a, b, c]);
                self.tri.push([a, c, d]);
            }
        }
    }
    pub fn volume(&self) -> f64 {
        self.tri
            .iter()
            .map(|t| {
                let (a, b, c) = (self.pos[t[0] as usize], self.pos[t[1] as usize], self.pos[t[2] as usize]);
                a.dot(b.cross(c)) as f64 / 6.0
            })
            .sum::<f64>()
            .abs()
    }
}
pub struct Grid {
    cell: f32,
    map: std::collections::HashMap<(i32, i32, i32), Vec<u32>>,
}
impl Grid {
    fn key(&self, p: V) -> (i32, i32, i32) {
        ((p.0 / self.cell).floor() as i32, (p.1 / self.cell).floor() as i32, (p.2 / self.cell).floor() as i32)
    }
    pub fn new(cell: f32) -> Grid {
        Grid { cell, map: Default::default() }
    }
    pub fn add(&mut self, i: u32, p: V, r: f32) {
        let (a, b) = (self.key(p - V::all(r)), self.key(p + V::all(r)));
        for x in a.0..=b.0 {
            for y in a.1..=b.1 {
                for z in a.2..=b.2 {
                    self.map.entry((x, y, z)).or_default().push(i);
                }
            }
        }
    }
    pub fn at(&self, p: V) -> &[u32] {
        self.map.get(&self.key(p)).map(|v| &v[..]).unwrap_or(&[])
    }
}
pub fn each<T: Send, F: Fn(usize) -> T + Sync>(n: usize, f: F) -> Vec<T> {
    (0..n).map(f).collect()
}
pub fn curve(p: &[V], n: usize) -> Vec<V> {
    if p.len() == 2 {
        return (0..=n).map(|i| mix(p[0], p[1], i as f32 / n as f32)).collect();
    }
    let g = |i: i32| -> V {
        let l = p.len() as i32;
        if i < 0 {
            p[0] * 2.0 - p[1]
        } else if i >= l {
            p[l as usize - 1] * 2.0 - p[l as usize - 2]
        } else {
            p[i as usize]
        }
    };
    let m = 12 * (p.len() - 1);
    let raw: Vec<V> = (0..=m)
        .map(|i| {
            let x = i as f32 / 12.0;
            let k = (x.floor() as i32).min(p.len() as i32 - 2);
            let t = x - k as f32;
            let (a, b, c, d) = (g(k - 1), g(k), g(k + 1), g(k + 2));
            let (t1, t2, t3) = {
                let q = |u: V, v: V| (u - v).len().max(1e-6).sqrt();
                let t1 = q(a, b);
                let t2 = t1 + q(b, c);
                (t1, t2, t2 + q(c, d))
            };
            let s = t1 + (t2 - t1) * t;
            let l = |u: V, v: V, x: f32, y: f32| u * ((y - s) / (y - x)) + v * ((s - x) / (y - x));
            let (a1, a2, a3) = (l(a, b, 0.0, t1), l(b, c, t1, t2), l(c, d, t2, t3));
            let (b1, b2) = (l(a1, a2, 0.0, t2), l(a2, a3, t1, t3));
            l(b1, b2, t1, t2)
        })
        .collect();
    even(&raw, n)
}
pub fn length(p: &[V]) -> f32 {
    p.windows(2).map(|w| (w[1] - w[0]).len()).sum()
}
pub fn even(p: &[V], n: usize) -> Vec<V> {
    let all = length(p);
    let mut o = Vec::with_capacity(n + 1);
    let mut k = 0;
    let mut s = 0.0;
    for i in 0..=n {
        let t = all * i as f32 / n as f32;
        loop {
            let l = (p[k + 1] - p[k]).len();
            if s + l >= t || k + 2 >= p.len() {
                o.push(mix(p[k], p[k + 1], ((t - s) / l.max(1e-9)).min(1.0)));
                break;
            }
            s += l;
            k += 1;
        }
    }
    o
}
