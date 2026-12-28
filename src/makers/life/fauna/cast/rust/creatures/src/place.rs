use crate::{
    kin::Kind,
    pic::*,
    plant::{self, Grown},
    rig::*,
    world::*,
    *,
};
use ::body::vector::V as F;
use motion::{
    math::{hash, O, TAU, V},
    wind::Wind,
};
pub struct Planted {
    pub g: Grown,
    pub at: V,
    pub turn: f64,
    pub far: bool,
}
pub struct Spot {
    pub w: World,
    pub wind: Wind,
    pub ground: Rough,
    pub plants: Vec<Planted>,
    pub tufts: Vec<(V, f64, u64)>,
    pub dirt: F,
    pub green: F,
}
impl Spot {
    pub fn new(w: &World, seed: u64, half: f64, keep: &[(f64, f64, f64)], many: f64, look: (f64, f64)) -> Spot {
        let l = Lot(hash(w.seed, hash(seed, 0x91ACE)));
        let ground = Rough { high: 0.10, seed: l.0 & 0xffff, slope: 0.0 };
        let fl: Vec<plant::Flora> = (0..3).map(|k| plant::Flora::new(w, k)).collect();
        let mut plants = vec![];
        let mut taken: Vec<(f64, f64, f64)> = keep.to_vec();
        let kinds: Vec<(plant::Role, f64, usize)> = plant::ROLES
            .iter()
            .map(|&r| {
                let s = r.share(w);
                let n = match r {
                    plant::Role::Canopy => 14.0,
                    plant::Role::Under => 14.0,
                    plant::Role::Herb => 34.0,
                    plant::Role::Reed => 14.0,
                    plant::Role::Store => 16.0,
                    plant::Role::Sail => 14.0,
                    plant::Role::Cup => 10.0,
                    plant::Role::Lamp => 12.0,
                    plant::Role::Float => 5.0,
                };
                (r, s, (n * s * many) as usize)
            })
            .collect();
        let mut jobs = vec![];
        for (i, (r, _, n)) in kinds.iter().enumerate() {
            for j in 0..*n {
                let q = l.sub((i * 1000 + j) as u64);
                let f = q.pick(9, &[1.0, 0.8, 0.6]);
                let k = plant::species(&fl[f], *r, q.pick(1, &[1.0, 1.0]) as u64);
                let k = plant::Green { seed: hash(k.seed, j as u64), ..k };
                let wide = 0.45 * k.tall;
                let mut at = None;
                for t in 0..24 {
                    let ang = q.r(20 + t, -0.62, 0.62);
                    let far = half * (0.10 + 0.95 * q.u(50 + t).powf(0.75));
                    let d = (look.1 - 0.0, look.0);
                    let _ = d;
                    let (x, y) = (far * ang.sin(), far * ang.cos());
                    let (x, y) = (
                        keep.first().map(|k| k.0).unwrap_or(0.0) + x + look.0 * far,
                        keep.first().map(|k| k.1).unwrap_or(0.0) + y - 0.12 * half,
                    );
                    if taken.iter().all(|k| (k.0 - x).powi(2) + (k.1 - y).powi(2) > (k.2 + 0.6 * wide).powi(2)) {
                        at = Some((x, y));
                        break;
                    }
                }
                if let Some((x, y)) = at {
                    taken.push((x, y, 0.5 * wide));
                    let far = y > 0.5 * half;
                    jobs.push((k, x, y, q.u(3) * TAU, far));
                }
            }
        }
        for (kind, x, y, turn, far) in jobs {
            let g = Grown::new(&kind, w, if far { 0.8 } else { 1.7 });
            let at = V(x, y, ground.at(x, y) - 0.01 * kind.tall);
            plants.push(Planted { g, at, turn, far });
        }
        let c = w.ground;
        let green = fl[0].leaf;
        let dirt = F(c[0] as f32, c[1] as f32, c[2] as f32);
        let n = (46000.0 * w.cover * many.min(1.0) * (half / 26.0).powf(1.3).clamp(1.0, 2.4)) as usize;
        let tufts = (0..n)
            .filter_map(|i| {
                let q = Lot(hash(l.0, 9_000_000 + i as u64));
                let far = half * q.u(1).powf(1.5);
                let ang = q.r(2, -0.9, 0.9);
                let (x, y) = (
                    keep.first().map(|k| k.0).unwrap_or(0.0) + far * ang.sin(),
                    keep.first().map(|k| k.1).unwrap_or(0.0) - 0.16 * half + far * ang.cos(),
                );
                let nz = |f: f64, o: f32| ::body::vector::noise(F((x * f) as f32 + o, (y * f) as f32, o * 0.37)) as f64 * 2.0 - 1.0;
                let patch = 1.3 * nz(0.30, 3.0) + 0.8 * nz(1.1, 11.0) + 0.7 * (q.u(4) - 0.5);
                if patch < -0.32 {
                    return None;
                }
                Some((
                    V(x, y, ground.at(x, y)),
                    (0.06 + 0.30 * q.u(3).powi(2) + 0.12 * patch.min(1.2)) * (9.81 / w.g).powf(0.3),
                    q.0,
                ))
            })
            .collect();
        Spot {
            w: w.clone(),
            wind: Wind::new(w.wind * 0.55, 0.4, 0.25, w.tall.max(1.0), w.seed),
            ground,
            plants,
            tufts,
            dirt,
            green,
        }
    }
    pub fn land(&self) -> impl Fn(f64, f64) -> f64 + Sync + '_ {
        |x, y| self.ground.at(x, y)
    }
    pub fn soil(&self, x: f64, y: f64, half: f64, front: f64) -> Vec<Sheet> {
        let litter = mixf(self.green * 1.3, F(0.20, 0.12, 0.06), 0.6);
        let c = self.dirt;
        let s = |a: f64, h: f64, cell: f64, z: f32, front: f64| {
            let mut s = self.ground.sheet(
                (x - a) as f32,
                (x + a) as f32,
                (y - front.max(0.55 * h)) as f32,
                (y + h) as f32,
                cell as f32,
                c,
            );
            for (p, c) in s.p.iter_mut().zip(&mut s.c) {
                p.2 += z;
                let n = ::body::vector::noise(*p * 60.0);
                let m = ::body::vector::noise(*p * 0.9) + 0.5 * ::body::vector::noise(*p * 5.0);
                let k = self.w.cover * (((m as f64) - 0.35) * 1.6).clamp(0.0, 0.85);
                let t = c.0 / self.dirt.0.max(1e-3);
                *c = mixf(*c, litter * t, k) * (0.80 + 0.4 * n);
            }
            s
        };
        vec![s((0.35 * half).max(0.6 * front), 0.45 * half, half / 700.0, 0.0, front), {
            let mut b = s(9.0 * half, 22.0 * half, half / 26.0, -0.03, 0.0);
            for p in &mut b.p {
                let d = (((p.0 as f64 - x).powi(2) + (p.1 as f64 - y).powi(2)).sqrt() / half - 1.6).max(0.0);
                let q = *p * (0.42 / half as f32);
                let n = ::body::vector::noise(F(q.0, q.1, 5.0)) as f64;
                let n2 = ::body::vector::noise(F(q.0 * 3.1, q.1 * 3.1, 9.0)) as f64;
                p.2 += (half * 0.42 * (d / 5.0).min(1.6) * ((n * 1.9 - 0.62).max(0.0) + 0.22 * n2)) as f32;
            }
            b.n = ::body::mesh::normals(&b.p, &b.t);
            b
        }]
    }
    pub fn leaves(&self, t: f64) -> Vec<Sheet> {
        let each: Vec<Vec<Sheet>> = ::body::par(self.plants.len(), |i| i)
            .into_iter()
            .map(|i| {
                let p = &self.plants[i];
                let mut s = p.g.sheets(&self.wind, O, t + p.at.0 * 0.01);
                let (c, n) = (p.turn.cos() as f32, p.turn.sin() as f32);
                let stay = self.w.locked;
                for s in &mut s {
                    for v in &mut s.p {
                        if !stay {
                            *v = F(v.0 * c - v.1 * n, v.0 * n + v.1 * c, v.2);
                        }
                        *v += dn(p.at);
                    }
                    if !stay {
                        for v in &mut s.n {
                            *v = F(v.0 * c - v.1 * n, v.0 * n + v.1 * c, v.2);
                        }
                    }
                }
                s
            })
            .collect();
        let mut o: Vec<Sheet> = each.into_iter().flatten().collect();
        let mut g = Sheet { gloss: 0.15, thin: 0.5, ..Default::default() };
        for (p, h, sd) in &self.tufts {
            let q = Lot(*sd);
            for b in 0..9u64 {
                let a = q.u(10 + b) * TAU;
                let at = *p + V(a.cos(), a.sin(), 0.0) * (0.45 * h * q.u(120 + b));
                let own = V(a.cos(), a.sin(), 0.0) * (0.15 + 0.55 * q.u(130 + b));
                let lean = motion::plant::blade(&self.wind, at, t, *h, 1.0, sd ^ b) + own;
                let hh = h * q.r(140 + b, 0.45, 1.25);
                let side = V(-a.sin(), a.cos(), 0.0) * (0.0085 * h + 0.0009);
                let i = g.p.len() as u32;
                let col = mixf(self.green, self.dirt, 0.25 + 0.55 * q.u(150 + b)) * (0.8 + 0.5 * q.u(160 + b)) as f32;
                for (s, w) in [(0.0, 1.0), (0.45, 0.8), (0.8, 0.45)] {
                    let c = at + motion::plant::arc(lean, hh, s);
                    for z in [-1.0, 1.0] {
                        g.p.push(dn(c + side * (w * z)));
                        g.n.push(F((a.cos() * 0.6) as f32, (a.sin() * 0.6) as f32, 0.8));
                        g.c.push(col * (0.55 + 0.6 * s as f32));
                    }
                }
                g.p.push(dn(at + motion::plant::arc(lean, hh, 1.0)));
                g.n.push(F(0.0, 0.0, 1.0));
                g.c.push(col * 1.2);
                for k in 0..2 {
                    let j = i + 2 * k;
                    g.t.push([j, j + 1, j + 3]);
                    g.t.push([j, j + 3, j + 2]);
                }
                g.t.push([i + 4, i + 5, i + 6]);
            }
        }
        if !g.t.is_empty() {
            o.push(g);
        }
        o
    }
}
fn mixf(a: F, b: F, t: f64) -> F {
    a + (b - a) * t as f32
}
pub struct Cast {
    pub a: std::sync::Arc<Animal>,
    pub k: Kind,
    pub way: Way,
}
impl Cast {
    pub fn sheets(&self, land: Land, t: f64, press: usize) -> (Vec<Sheet>, Pose) {
        let p = self.a.rig.pose(&self.a.b, &self.way, t, land);
        (self.a.sheets(&p.fr, press), p)
    }
}
