//! source: starling equal-radius turns and turn waves
use crate::{cast::four, vector::*};
pub fn settle(n: usize, gap: f32, shape: V, seed: f32) -> Vec<V> {
    let vol = n as f32 * gap.powi(3) * 1.15;
    let k = (vol / (4.18879 * shape.0 * shape.1 * shape.2)).powf(1.0 / 3.0);
    let ax = shape * k;
    let mut r = Rng::new((seed * 1000.0) as u64, 77);
    let mut p: Vec<V> = vec![];
    while p.len() < n {
        let q = V(r.u() * 2.0 - 1.0, r.u() * 2.0 - 1.0, r.u() * 2.0 - 1.0);
        let l = q.len();
        let edge = 1.0 + 0.45 * noise(q * 1.7 + V::all(seed)) + 0.25 * noise(q * 4.1 + V::all(seed * 2.0));
        if l < edge {
            p.push(q * ax);
        }
    }
    for _ in 0..40 {
        let near = neighbours(&p, gap * 1.8, 7);
        let mut o = p.clone();
        for i in 0..n {
            let mut f = V::all(0.0);
            for &j in &near[i] {
                let d = p[i] - p[j as usize];
                let l = d.len().max(1e-4);
                let e = V(d.0 / 1.25, d.1 / 0.92, d.2 / 0.90).len();
                f += d * ((gap / e - 1.0).max(-0.25).min(1.0) * 0.16 / l * gap);
            }
            o[i] = p[i] + f;
        }
        p = o;
    }
    p
}
pub fn neighbours(p: &[V], r: f32, k: usize) -> Vec<Vec<u32>> {
    let key = |q: V| ((q.0 / r).floor() as i32, (q.1 / r).floor() as i32, (q.2 / r).floor() as i32);
    let mut m: std::collections::HashMap<(i32, i32, i32), Vec<u32>> = Default::default();
    for (i, q) in p.iter().enumerate() {
        m.entry(key(*q)).or_default().push(i as u32);
    }
    p.iter()
        .enumerate()
        .map(|(i, q)| {
            let c = key(*q);
            let mut v: Vec<(f32, u32)> = vec![];
            for a in -1..2 {
                for b in -1..2 {
                    for d in -1..2 {
                        if let Some(l) = m.get(&(c.0 + a, c.1 + b, c.2 + d)) {
                            for &j in l {
                                if j as usize != i {
                                    let e = (p[j as usize] - *q).len();
                                    if e < r {
                                        v.push((e, j));
                                    }
                                }
                            }
                        }
                    }
                }
            }
            v.sort_by(|a, b| a.0.total_cmp(&b.0));
            v.truncate(k);
            v.into_iter().map(|x| x.1).collect()
        })
        .collect()
}
#[derive(Clone, Copy, Debug)]
pub struct Member {
    pub at: V,
    pub vel: V,
    pub acc: V,
}
pub struct Group {
    pub off: Vec<V>,
    pub seed: f32,
    pub speed: f32,
    pub gap: f32,
    pub wave: f32,
    pub path: Box<dyn Fn(f32) -> V + Sync>,
}
impl Group {
    pub fn place(&self, i: usize, t: f32) -> V {
        let o = self.off[i];
        let r = four(self.seed, 1000 + i as i32);
        let lag = (o.0 * 0.8 + o.1 * 0.6) / self.wave + 0.12 * (r[0] - 0.5);
        let c = (self.path)(t - lag);
        let back = (self.path)(t);
        let _ = back;
        let q = o * (0.35 / (self.gap * 9.0));
        let s = t * 0.22;
        let stir = V(noise(q + V(s, 0.0, self.seed)), noise(q + V(7.0, s, self.seed)), noise(q + V(3.0, 9.0, s + self.seed)))
            * (self.gap * 3.4);
        let own = V(
            noise(V(t * 0.55 + r[1] * 90.0, i as f32 * 0.37, 1.0)),
            noise(V(t * 0.55 + r[2] * 90.0, i as f32 * 0.37, 5.0)),
            noise(V(t * 0.5 + r[3] * 90.0, i as f32 * 0.37, 9.0)),
        ) * (self.gap * 0.38);
        c + o + stir + own + self.dir(t - lag) * (self.speed * lag)
    }
    fn dir(&self, t: f32) -> V {
        ((self.path)(t + 0.05) - (self.path)(t - 0.05)).unit()
    }
    pub fn member(&self, i: usize, t: f32) -> Member {
        let h = 0.08;
        let (a, b, c) = (self.place(i, t - h), self.place(i, t), self.place(i, t + h));
        Member { at: b, vel: (c - a) * (0.5 / h), acc: (c - b * 2.0 + a) * (1.0 / (h * h)) }
    }
}
pub fn apart(all: &mut [Member], long: f32, beside: f32) {
    for _ in 0..12 {
        let at: Vec<V> = all.iter().map(|m| m.at).collect();
        let near = neighbours(&at, long, 14);
        for i in 0..all.len() {
            let f = all[i].vel.unit();
            let mut push = V::all(0.0);
            for &j in &near[i] {
                let e = closeness(at[i] - at[j as usize], f, long, beside);
                if e < 1.0 {
                    let d = at[i] - at[j as usize];
                    let w = d - f * d.dot(f) + V(0.0, 0.0, if i < j as usize { 0.004 } else { -0.004 });
                    push += w.unit() * (beside * 0.35 * (1.0 - e));
                }
            }
            all[i].at = at[i] + push;
        }
    }
}
pub fn closeness(d: V, f: V, long: f32, beside: f32) -> f32 {
    let a = d.dot(f);
    let s = d - f * a;
    ((a / long).powi(2) + s.dot(s) / (beside * beside)).sqrt()
}

pub fn heading(m: &Member, lean: f32, grav: f32) -> [V; 3] {
    let f = m.vel.unit();
    let side = m.acc - f * m.acc.dot(f);
    let up = (V(0.0, 0.0, grav) + side * lean);
    let up = (up - f * up.dot(f)).unit();
    [f, up.cross(f).unit(), up]
}
