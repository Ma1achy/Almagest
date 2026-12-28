use crate::{
    body::{tube, BROWN, DIRT, YOLK},
    geometry::*,
    mesh::*,
};
pub struct Pal {
    pub soil: u16,
    pub crumb: u16,
    pub leaf: u16,
    pub fresh: u16,
    pub needle: u16,
    pub bark: u16,
    pub wood: u16,
    pub moss: u16,
    pub grass: u16,
    pub water: u16,
    pub birch: u16,
    pub stone: u16,
    pub lichen: u16,
}
impl Pal {
    pub fn new(sc: &mut Scene, damp: f32) -> Pal {
        let d = 1.0 - 0.35 * damp;
        let k = |b: B5| b.map(|x| x * d);
        Pal {
            soil: sc.mat(
                Mat::solid(k([0.03, 0.045, 0.068, 0.095, 0.22]), 0.95).bump(0.35, 0.35).pig(0, BROWN).pig(1, DIRT).warm(-0.5),
            ),
            crumb: sc.mat(Mat::solid(k([0.03, 0.05, 0.08, 0.115, 0.25]), 0.9).bump(0.3, 0.25).pig(0, BROWN)),
            // source: ESTIMATE, published dead-leaf spectral shapes
            leaf: sc.mat(
                Mat::sheet([0.05, 0.13, 0.25, 0.40, 0.50], [0.005, 0.03, 0.10, 0.22, 0.42], 0.50)
                    .bump(0.10, 0.5)
                    .pig(0, BROWN)
                    .pig(1, DIRT)
                    .pig(2, YOLK),
            ),
            fresh: sc.mat(Mat::sheet([0.04, 0.045, 0.115, 0.06, 0.46], [0.004, 0.015, 0.14, 0.05, 0.45], 0.45).pig(0, BROWN)),
            needle: sc.mat(Mat::solid([0.05, 0.10, 0.17, 0.27, 0.48], 0.5).pig(0, BROWN).pig(1, DIRT)),
            bark: sc.mat(Mat::solid(k([0.05, 0.10, 0.135, 0.165, 0.32]), 0.9).bump(0.30, 0.6).pig(0, BROWN).pig(1, DIRT)),
            wood: sc.mat(Mat::solid([0.10, 0.24, 0.34, 0.43, 0.60], 0.75).bump(0.14, 0.4).pig(0, BROWN).pig(1, DIRT)),
            moss: sc.mat(
                Mat::sheet([0.03, 0.022, 0.095, 0.060, 0.40], [0.003, 0.012, 0.13, 0.060, 0.40], 0.45)
                    .pig(0, BROWN)
                    .pig(1, DIRT)
                    .pig(2, YOLK),
            ),
            grass: sc.mat(Mat::sheet([0.04, 0.035, 0.12, 0.07, 0.46], [0.004, 0.016, 0.15, 0.06, 0.44], 0.42).pig(0, BROWN)),
            water: sc.mat(Mat { kind: Kind::Water, ..Mat::solid([0.0; 5], 0.0) }),
            birch: sc.mat(Mat::solid([0.25, 0.52, 0.56, 0.58, 0.60], 0.6).bump(0.10, 0.8).pig(0, BROWN).pig(1, [2.0; 5])),
            stone: sc.mat(Mat::solid([0.10, 0.20, 0.225, 0.24, 0.27], 0.8).bump(0.25, 0.5).pig(1, DIRT)),
            lichen: sc.mat(Mat::solid([0.05, 0.27, 0.345, 0.31, 0.50], 0.95).bump(0.2, 0.2).pig(0, BROWN).pig(2, YOLK)),
        }
    }
}
pub struct Bed {
    pub seed: f32,
    pub rough: f32,
    pub hill: f32,
    n: usize,
    cell: f32,
    up: Vec<f32>,
    pub more: std::sync::Arc<dyn Fn(f32, f32) -> f32 + Send + Sync>,
}
impl Bed {
    pub fn new(seed: f32, half: f32, cell: f32, rough: f32, hill: f32, more: Box<dyn Fn(f32, f32) -> f32 + Send + Sync>) -> Bed {
        let n = (2.0 * half / cell) as usize + 1;
        Bed { seed, rough, hill, n, cell, up: vec![0.0; n * n], more: more.into() }
    }
    pub fn twin(&self) -> Bed {
        Bed { up: vec![], n: 0, more: self.more.clone(), ..*self }
    }
    pub fn soil(&self, x: f32, y: f32) -> f32 {
        let q = V(x, y, self.seed);
        self.hill * (noise(q * (1.0 / 5200.0)) + 0.30 * noise(q * (1.0 / 1300.0)) + 0.07 * noise(q * (1.0 / 330.0)))
            - self.hill * (noise(V(0.0, 0.0, self.seed)))
            + self.rough * (6.0 * noise(q * (1.0 / 95.0)) + 2.6 * noise(q * (1.0 / 31.0)))
            + (self.more)(x, y)
    }
    fn i(&self, x: f32, y: f32) -> Option<usize> {
        let h = (self.n - 1) as f32 * 0.5;
        let (i, j) = ((x / self.cell + h).round(), (y / self.cell + h).round());
        if i < 0.0 || j < 0.0 || i >= self.n as f32 || j >= self.n as f32 {
            None
        } else {
            Some(j as usize * self.n + i as usize)
        }
    }
    pub fn top(&self, x: f32, y: f32) -> f32 {
        self.soil(x, y) + self.i(x, y).map_or(0.0, |k| self.up[k])
    }
    pub fn raise(&mut self, x: f32, y: f32, r: f32, z: f32) {
        let s = (r / self.cell).ceil() as i32;
        for b in -s..s + 1 {
            for a in -s..s + 1 {
                let (px, py) = (x + a as f32 * self.cell, y + b as f32 * self.cell);
                if (px - x).powi(2) + (py - y).powi(2) > r * r {
                    continue;
                }
                let so = self.soil(px, py);
                if let Some(k) = self.i(px, py) {
                    self.up[k] = self.up[k].max(z - so)
                }
            }
        }
    }
    pub fn rest(&self, x: f32, y: f32, r: f32) -> (f32, V) {
        let mut h = [0f32; 8];
        for (i, k) in h.iter_mut().enumerate() {
            let a = TAU * i as f32 / 8.0;
            *k = self.top(x + a.cos() * r * 0.8, y + a.sin() * r * 0.8)
        }
        let (mut gx, mut gy, mut m) = (0.0, 0.0, 0.0);
        for (i, k) in h.iter().enumerate() {
            let a = TAU * i as f32 / 8.0;
            gx += k * a.cos() / 4.0;
            gy += k * a.sin() / 4.0;
            m += k / 8.0
        }
        let c = self.top(x, y);
        let hi = h
            .iter()
            .enumerate()
            .map(|(i, k)| {
                let a = TAU * i as f32 / 8.0;
                k - m - gx * a.cos() - gy * a.sin()
            })
            .fold(c - m, f32::max);
        (m + hi.clamp(0.0, r * 0.4) * 0.55, V(-gx / (r * 0.8), -gy / (r * 0.8), 1.0).unit())
    }
    pub fn face(&self, x: f32, y: f32, r: f32) -> (V, [f32; 4]) {
        let near = smooth(2500.0, 300.0, r);
        let q = V(x, y, self.seed);
        let mut z = self.soil(x, y);
        if near > 0.0 {
            z += near * self.rough * (1.5 * fbm(q * 0.12, 4) + 0.9 * (ridge(q * 0.21, 3) - 0.6));
            let (d, _, id) = cells(x * 0.33, y * 0.33, 3, 0.9);
            z += near * self.rough * 1.1 * (0.75 - d).max(0.0) * (id & 255) as f32 / 255.0
        }
        (V(x, y, z), [0.35 * sat(0.5 + fbm(q * 0.02, 3)), 0.35 * sat(noise(q * 0.09)), 0.0, 0.0])
    }
    pub fn mesh(&self, p: &Pal, mid: V, fine: f32, far: f32) -> Mesh {
        let np = 1100usize;
        let mut rs = vec![0.0f32];
        let mut r = fine;
        while r < far {
            rs.push(r);
            r += fine.max(r * TAU / np as f32 * 1.1)
        }
        let mut m = Mesh::default();
        m.wide(rs.len(), np, false, true, p.soil, |i, j| {
            let a = TAU * j as f32 / np as f32;
            let (x, y) = (mid.0 + rs[i] * a.cos(), mid.1 + rs[i] * a.sin());
            self.face(x, y, rs[i])
        });
        if m.t.first().is_some() {
            let t = m.t[m.t.len() / 2];
            let [a, b, c] = t.map(|i| m.v[i as usize].p);
            if (b - a).cross(c - a).2 < 0.0 {
                for t in &mut m.t {
                    t.swap(1, 2)
                }
            }
        }
        m
    }
}
include!("../wood/leaf.rs");
include!("../wood/undergrowth.rs");
include!("../wood/bark.rs");
include!("../wood/trunk.rs");
pub fn land(b: &Mesh, g: &mut Rng, n: usize, ok: impl Fn(V, V) -> bool) -> Vec<(V, V)> {
    let mut o = vec![];
    if b.t.is_empty() {
        return o;
    }
    let mut sum = vec![0f32; b.t.len()];
    let mut s = 0.0;
    for (i, t) in b.t.iter().enumerate() {
        let [a, c, d] = t.map(|i| b.v[i as usize].p);
        s += (c - a).cross(d - a).len();
        sum[i] = s
    }
    let mut tries = 0;
    while o.len() < n && tries < n * 12 + 50 {
        tries += 1;
        let q = g.u() * s;
        let i = sum.partition_point(|x| *x < q).min(b.t.len() - 1);
        let [a, c, d] = b.t[i].map(|i| b.v[i as usize].p);
        let (mut u, mut w) = (g.u(), g.u());
        if u + w > 1.0 {
            u = 1.0 - u;
            w = 1.0 - w
        }
        let p = a + (c - a) * u + (d - a) * w;
        let nn = (c - a).cross(d - a).unit();
        if ok(p, nn) {
            o.push((p, nn))
        }
    }
    o
}
