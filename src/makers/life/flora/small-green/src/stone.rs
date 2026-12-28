use crate::geometry::*;
fn smax(a: f32, b: f32, k: f32) -> f32 {
    let h = sat(0.5 + 0.5 * (a - b) / k);
    mix(b, a, h) + k * h * (1.0 - h)
}
#[derive(Clone)]
pub struct Stone {
    pub at: V,
    pub r: V,
    pub worn: f32,
    seed: f32,
    cuts: Vec<(V, f32)>,
    pub rough: f32,
}
impl Stone {
    pub fn new(seed: u64, at: V, r: V, worn: f32) -> Stone {
        let mut g = Rng::new(seed, 501);
        let mut cuts = vec![];
        let base = M::stand(V::default(), V(g.g() * 0.25, g.g() * 0.25, 1.0), g.r(0.0, TAU), 1.0);
        for (a, b) in [(base.x, 1.0), (base.x, -1.0), (base.y, 1.0), (base.y, -1.0), (base.z, 1.0), (base.z, -1.0)] {
            cuts.push(((a * b + V(g.g(), g.g(), g.g()) * 0.13).unit(), g.r(0.72, 0.98)))
        }
        for _ in 0..9 {
            cuts.push((V(g.g(), g.g(), g.g() * 0.8).unit(), g.r(0.80, 1.08)))
        }
        Stone { at, r, worn, seed: g.r(0.0, 900.0), cuts, rough: 1.0 }
    }
    pub fn dist(&self, p: V) -> f32 {
        let s = self.r.0.min(self.r.1).min(self.r.2);
        let q = p - self.at;
        let q = V(q.0 / self.r.0, q.1 / self.r.1, q.2 / self.r.2);
        let far = (q.len() - 1.5) * s;
        if far > s * 0.6 {
            return far;
        }
        let k = mix(0.05, 0.45, self.worn);
        let mut d = q.len() - mix(1.35, 1.02, self.worn);
        for (n, o) in &self.cuts {
            d = smax(d, q.dot(*n) - o, k)
        }
        let a = self.rough * (1.0 - 0.75 * self.worn);
        d * s
            - a * (0.075 * s * fbm(q * 1.6 + V(self.seed, 0.0, 0.0), 3)
                + 0.030 * s * (ridge(q * 2.6 + V(0.0, self.seed, 0.0), 3) - 0.6))
            - 0.010 * s * fbm(q * 9.0 + V(self.seed, 3.0, 0.0), 2) * (0.3 + a)
    }
}
pub struct Heap {
    pub all: Vec<Stone>,
    side: f32,
    clear: f32,
    by: std::collections::HashMap<(i32, i32), Vec<u32>>,
}
impl Heap {
    pub fn new(all: Vec<Stone>, side: f32) -> Heap {
        let clear = side * 0.5;
        let mut by: std::collections::HashMap<(i32, i32), Vec<u32>> = Default::default();
        for (n, s) in all.iter().enumerate() {
            let r = s.r.max() * 1.45 + clear;
            let c = |v: f32| (v / side).floor() as i32;
            for j in c(s.at.1 - r)..=c(s.at.1 + r) {
                for i in c(s.at.0 - r)..=c(s.at.0 + r) {
                    by.entry((i, j)).or_default().push(n as u32)
                }
            }
        }
        Heap { all, side, clear, by }
    }
    pub fn near(&self, p: V) -> impl Iterator<Item = &Stone> {
        self.by
            .get(&((p.0 / self.side).floor() as i32, (p.1 / self.side).floor() as i32))
            .into_iter()
            .flatten()
            .map(|n| &self.all[*n as usize])
    }
    pub fn dist(&self, p: V, most: f32) -> f32 {
        let mut d = most.min(self.clear);
        for s in self.near(p) {
            let c = (p - s.at).len() - s.r.max() * 1.45;
            if c < d {
                d = d.min(if c > s.r.max() { c } else { s.dist(p) })
            }
        }
        if d >= self.clear {
            most.min(self.clear)
        } else {
            d
        }
    }
}

pub fn granite(p: V, px: f32, seed: f32) -> (f32, [f32; 3]) {
    let keep = |s: f32| smooth(1.2, 3.0, s / px);
    let q = p + V(seed, seed * 0.7, 0.0);
    let mut h = 0.0;
    let mut dark = 0.0;
    let mut pale = 0.0;
    let w = V(noise(q * 0.21), noise(q * 0.21 + V(5.0, 1.0, 9.0)), noise(q * 0.21 + V(1.0, 8.0, 2.0))) * 1.7;
    let g = (q + w) * 0.36;
    let (mut b0, mut b1, mut id) = (9e9f32, 9e9f32, 0u32);
    let k = keep(2.8);
    if k > 0.0 {
        let (i, j, l) = (g.0.floor() as i32, g.1.floor() as i32, g.2.floor() as i32);
        for c in -1..2 {
            for b in -1..2 {
                for a in -1..2 {
                    let (x, y, z) = (i + a, j + b, l + c);
                    let d = V(x as f32 + hu(x, y, z, 1), y as f32 + hu(x, y, z, 2), z as f32 + hu(x, y, z, 3)) - g;
                    let d = d.dot(d);
                    if d < b0 {
                        b1 = b0;
                        b0 = d;
                        id = hash(x, y, z, 4)
                    } else if d < b1 {
                        b1 = d
                    }
                }
            }
        }
        let e = b1.sqrt() - b0.sqrt();
        let t = (id & 1023) as f32 / 1023.0;
        let z = (id >> 10 & 1023) as f32 / 1023.0;
        if t < 0.10 {
            dark += k * (0.55 + 0.4 * z);
            h -= k * 0.10
        } else if t < 0.42 {
            dark += k * 0.24;
            h += k * (0.16 + 0.1 * z)
        } else {
            pale = k * (z - 0.5);
            h += k * 0.10 * z
        }
        h -= k * 0.20 * smooth(0.10, 0.0, e)
    }
    h += 0.55 * fbm(q * 0.045, 4) * keep(6.0) + 1.6 * fbm(q * 0.011, 3) * keep(30.0)
        - 0.7 * keep(5.0) * smooth(0.42, 0.62, noise(q * 0.13) + 0.3 * noise(q * 0.4));
    let stain = fbm(q * 0.006, 4);
    let rust = 0.10 + 0.42 * smooth(0.05, 0.40, stain) + 0.25 * noise(q * 0.09).max(0.0);
    let dirt = 0.22 + 0.35 * smooth(0.1, -0.5, h) + 0.45 * sat(fbm(q * 0.017 + V(9.0, 0.0, 0.0), 4) + 0.1);
    (h, [rust, (dark - 0.30 * pale).max(0.0), dirt])
}
