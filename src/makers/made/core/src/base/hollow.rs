use super::{homes::*, math::*, mats::K, mesh::Mesh, record::Rec, trace::Scene};
use std::sync::Arc;

#[derive(Clone)]
pub enum Shape {
    Wheel { big: f64, w: f64 },
    Drum { big: f64, w: f64 },
    Strip { big: f64, mid: f64 },
    Deck { w: f64 },
}
#[derive(Clone)]
pub struct Floor {
    pub shape: Shape,
    pub high: Arc<dyn Fn(f64, f64) -> f64 + Send + Sync>,
}
impl Floor {
    pub fn at(&self, u: f64, vv: f64, h: f64) -> T {
        let g = (self.high)(u, vv) + h;
        self.raw(u, vv, g)
    }
    pub fn raw(&self, u: f64, vv: f64, g: f64) -> T {
        match self.shape {
            Shape::Wheel { big, .. } | Shape::Drum { big, .. } => {
                let a = u / big;
                let (s, c) = a.sin_cos();
                let e = v(s, 0.0, -c);
                T::new(M(v(c, 0., s), v(0., 1., 0.), -e), e * (big - g) + v(0., vv, 0.))
            }
            Shape::Strip { big, mid } => {
                let (s, c) = (mid - vv / big).sin_cos();
                let up = v(-s, 0., c);
                let ax = v(0., 1., 0.);
                T::new(M(ax, up.cross(ax), up), up * (g - big) + ax * u)
            }
            Shape::Deck { .. } => T::at(v(u, vv, g)),
        }
    }
    pub fn round(&self) -> f64 {
        match self.shape {
            Shape::Wheel { big, .. } | Shape::Drum { big, .. } => TAU * big,
            _ => f64::MAX,
        }
    }
    pub fn net(&self, u0: f64, u1: f64, nu: usize, v0: f64, v1: f64, nv: usize, k: &(dyn Fn(f64, f64) -> K + Sync)) -> Mesh {
        let w = nv + 1;
        let pu = |i: f64| u0 + (u1 - u0) * i / nu as f64;
        let pv = |j: f64| v0 + (v1 - v0) * j / nv as f64;
        let mut p = vec![V::default(); (nu + 1) * w];
        let n4 = (nu + 1).div_ceil(4);
        for (c, ch) in p.chunks_mut(w * n4).enumerate() {
            for (m, q) in ch.iter_mut().enumerate() {
                *q = self.at(pu((c * n4 + m / w) as f64), pv((m % w) as f64), 0.0).p
            }
        }
        let g = |i: usize, j: usize| p[i * w + j];
        let closed = ((u1 - u0) - self.round()).abs() < 1e-3;
        let nn = |i: usize, j: usize| {
            let (a, b) = if closed { ((i + 1) % nu, (i + nu - 1) % nu) } else { ((i + 1).min(nu), i.max(1) - 1) };
            let a = g(a, j) - g(b, j);
            let b = g(i, (j + 1).min(nv)) - g(i, j.max(1) - 1);
            a.cross(b).norm()
        };
        let mut m = Mesh::new();
        m.t.reserve(nu * nv * 2);
        for i in 0..nu {
            for j in 0..nv {
                let q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)];
                m.quadn(
                    q.map(|c| g(c.0, c.1)),
                    q.map(|c| nn(c.0, c.1)),
                    q.map(|c| (pu(c.0 as f64), pv(c.1 as f64))),
                    k(pu(i as f64 + 0.5), pv(j as f64 + 0.5)),
                )
            }
        }
        m
    }
}
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Use {
    Town,
    Farm,
    Park,
}
#[derive(Clone)]
pub struct Valley {
    pub floor: Floor,
    pub half: f64,
    pub long: f64,
    pub stream: f64,
    pub part: f64,
    pub uses: Vec<Use>,
    pub ages: Vec<f64>,
    pub seed: u64,
    pub night: f64,
    pub eye: (f64, f64),
    pub terrace: Vec<(f64, f64)>,
    pub floors: (usize, usize),
    pub run: f64,
}
impl Valley {
    pub fn which(&self, u: f64) -> usize {
        ((u.rem_euclid(self.long)) / self.part) as usize % self.uses.len()
    }
    pub fn brook(long: f64, half: f64, u: f64) -> f64 {
        let a = TAU * u / long;
        half * (0.20 * (a * 7.0).sin() + 0.10 * (a * 17.0 + 1.0).sin() + 0.05 * (a * 31.0 + 2.0).sin())
    }
    pub fn way(&self, u: f64, sg: f64) -> f64 {
        let c = Valley::brook(self.long, self.half, u);
        let a = TAU * u / self.long;
        c + sg * (self.stream + self.half * (0.14 + 0.05 * (a * 23.0 + sg).sin()))
    }
    pub fn new(shape: Shape, half: f64, long: f64, steps: usize, uses: Vec<Use>, ages: Vec<f64>, seed: u64) -> Valley {
        let stream = (half * 0.055).clamp(1.6, 14.0);
        let flat = half * 0.52;
        let rise = 4.4;
        let run = if steps > 0 { (half - flat) / steps as f64 } else { 0.0 };
        let terrace: Vec<(f64, f64)> = (0..steps).map(|i| (flat + run * i as f64, rise * (i + 1) as f64)).collect();
        let tt = terrace.clone();
        let high = move |u: f64, x: f64| -> f64 {
            let d = (x - Valley::brook(long, half, u)).abs();
            let q = v((TAU * u / long).cos() * long / 160.0, (TAU * u / long).sin() * long / 160.0, x / 26.0);
            let mut h = 1.5 + 0.9 * fbm(q, 4, 0.5, 0.0, 77 + seed as u32) + 1.0 * step(half * 0.12, half * 0.45, d);
            let bed = step(stream * 0.55, stream * 1.7, d);
            h = mix(-0.9, h, bed);
            for (a, z) in &tt {
                if x.abs() > *a {
                    h = 2.4 + z
                }
            }
            h
        };
        Valley {
            floor: Floor { shape, high: Arc::new(high) },
            half,
            long,
            stream,
            part: long / uses.len() as f64,
            uses,
            ages,
            seed,
            night: 0.0,
            eye: (0.0, 0.0),
            terrace,
            floors: (1, 3),
            run: 0.0,
        }
    }
    fn stuff(&self, u: f64, x: f64) -> K {
        let d = (x - Valley::brook(self.long, self.half, u)).abs();
        if d < self.stream * 1.12 {
            return K::ROCK;
        }
        for sg in [-1.0, 1.0] {
            if (x - self.way(u, sg)).abs() < 1.35 {
                return K::ROAD;
            }
        }
        if let Some((a, _)) = self.terrace.iter().rev().find(|t| x.abs() > t.0) {
            let e = x.abs() - a;
            return if e < 2.4 { K::PAVE } else { K::LAWN };
        }
        match self.uses[self.which(u)] {
            Use::Farm => {
                let id = self.plot(u, x);
                if id.1 {
                    K::ROAD
                } else {
                    [K::SOIL, K::WHEAT, K::LAWN, K::WHEAT, K::GRASS, K::LAWN][(id.0 % 6) as usize]
                }
            }
            _ => {
                if fbm(v(u / 14.0, x / 14.0, 3.0), 3, 0.5, 0.0, 12) > 0.2 {
                    K::GRASS
                } else {
                    K::LAWN
                }
            }
        }
    }
    fn plot(&self, u: f64, x: f64) -> (u64, bool) {
        let (a, b) = (u / 24.0, x / (self.half * 0.26));
        (
            hash2(a.floor() as i64 as u64 & 0xffff, b.floor() as i64 as u64 & 0xffff),
            (a - a.floor()) * 24.0 < 0.8 || (b - b.floor()) * self.half * 0.26 < 0.6,
        )
    }
    fn clear(&self, u: f64, x: f64, r: f64) -> bool {
        let d = (x - Valley::brook(self.long, self.half, u)).abs();
        d > self.stream * 1.3 + r
            && (x - self.way(u, 1.0)).abs() > 1.4 + r
            && (x - self.way(u, -1.0)).abs() > 1.4 + r
            && ((u - self.eye.0).powi(2) + (x - self.eye.1).powi(2)).sqrt() > 3.0 + r
            && self.terrace.iter().all(|t| (x.abs() - t.0).abs() > r * 0.5)
            && x.abs() < self.half - r * 0.6
    }
    pub fn furnish(&self, s: &mut Scene, base: &T, rec: &Rec, much: f64) -> Vec<V> {
        let f = &self.floor;
        let mut q = R::new(self.seed, 77);
        let mut lamps = vec![];
        let ne = self.eye;
        let nu = (self.long / 2.2) as usize;
        let nv = (self.half * 2.0 / 0.9) as usize;
        let st = |u: f64, x: f64| {
            let k = self.stuff(u, x);
            if k == K::ROAD && [-1.0, 1.0].iter().any(|g| (x - self.way(u, *g)).abs() < 1.5) {
                K::LAWN
            } else {
                k
            }
        };
        s.place(f.net(0.0, self.long, nu.min(6000), -self.half, self.half, nv.min(220), &st), *base);
        let mut wa = Mesh::new();
        let n = (self.long / 4.0) as usize;
        for i in 0..n {
            let (a, b) = (self.long * i as f64 / n as f64, self.long * (i + 1) as f64 / n as f64);
            let e = |u: f64, sg: f64| {
                (f.raw(u, Valley::brook(self.long, self.half, u) + sg * self.stream * 1.9, 0.0), u, sg * self.stream * 1.9)
            };
            let q = [e(a, -1.0), e(b, -1.0), e(b, 1.0), e(a, 1.0)];
            wa.quadn(q.map(|c| c.0.p), q.map(|c| c.0.m.2), q.map(|c| (c.1, c.2)), K::WATER)
        }
        s.place(wa, *base);
        let mut rb = Mesh::new();
        let n = (self.long / 0.9) as usize;
        for sg in [-1.0, 1.0] {
            for i in 0..n {
                let (a, b) = (self.long * i as f64 / n as f64, self.long * (i + 1) as f64 / n as f64);
                let wide = |u: f64, e: f64| self.way(u, sg) + e * (1.25 + 0.06 * noise(v(u * 0.7, e * 3.0, sg), 9));
                let p = |u: f64, k: usize| {
                    let e = k as f64 / 3.0 - 1.0;
                    let x = wide(u, e);
                    (f.at(u, x, 0.13 - 0.10 * e.powi(6)), u, x)
                };
                for k in 0..6 {
                    let q = [p(a, k), p(b, k), p(b, k + 1), p(a, k + 1)];
                    rb.quadn(q.map(|c| c.0.p), q.map(|c| c.0.m.2), q.map(|c| (c.1, c.2)), K::ROAD)
                }
            }
        }
        s.place(rb, *base);
        let mut w = Mesh::new();
        for (a, _) in &self.terrace {
            for sg in [-1.0, 1.0] {
                let n = (self.long / 6.0) as usize;
                for i in 0..n {
                    let (u0, u1) = (self.long * i as f64 / n as f64, self.long * (i + 1) as f64 / n as f64);
                    let p = |u: f64, d: f64, h: f64| f.at(u, sg * (a + 0.12), 0.0).ap(v(0., sg * d, h));
                    let (lo, hi) = (-5.0, 0.0);
                    if sg > 0.0 {
                        w.quad(p(u0, -0.3, lo), p(u1, -0.3, lo), p(u1, -0.2, hi), p(u0, -0.2, hi), K::ROCK)
                    } else {
                        w.quad(p(u1, -0.3, lo), p(u0, -0.3, lo), p(u0, -0.2, hi), p(u1, -0.2, hi), K::ROCK)
                    }
                    let t = f.at((u0 + u1) * 0.5, sg * (a + 0.02), 0.45);
                    w.block(&t, v(u1 - u0 - 0.02, 0.36, 0.95), 0.03, if hash2(i as u64, 4) % 5 == 0 { K::PAVE } else { K::ROCK })
                }
            }
        }
        s.place(w, *base);
        let kinds: Vec<Vec<usize>> = (0..3)
            .map(|a| {
                let age = a as f64 * 0.5;
                let st = Style {
                    floors: self.floors,
                    plot: (5.5 + 1.5 * (1.0 - age), 9.5),
                    age,
                    night: self.night,
                    roof: if a == 2 { 0.35 } else { 0.0 },
                    pull: rec.gravity,
                };
                (0..16).map(|i| s.mesh(dwelling(rec, &st, self.seed * 100 + a as u64 * 20 + i))).collect()
            })
            .collect();
        for (pi, us) in self.uses.iter().enumerate() {
            let u0 = pi as f64 * self.part;
            let age = self.ages[pi];
            let set = &kinds[(age * 2.0).round() as usize];
            let dense = match us {
                Use::Town => 0.78,
                Use::Park => 0.10,
                Use::Farm => 0.16,
            } * much;
            for sg in [-1.0, 1.0] {
                let mut rows: Vec<(f64, f64)> = self.terrace.iter().map(|t| (t.0 + 7.4, 1.0)).collect();
                if rows.is_empty() {
                    rows = (0..4).map(|i| (self.half * (0.35 + 0.17 * i as f64), 0.8)).collect()
                }
                for (x, k) in rows {
                    if x > self.half - 1.0 {
                        continue;
                    }
                    let mut u = u0 + q.r(2.0, 8.0);
                    while u < u0 + self.part - 5.0 {
                        let wide = q.r(9.0, 14.0);
                        if q.u() < dense * k {
                            let t = f.at(u, sg * (x + q.r(-0.6, 0.8)), 0.0);
                            if self.clear(u, sg * x, 1.0) && ((u - ne.0).abs() > 11.0 || (sg * x - ne.1).abs() > 11.0) {
                                let yaw = if sg > 0.0 { -PI * 0.5 } else { PI * 0.5 };
                                s.put(
                                    set[q.i(16)],
                                    base.then(&T::new(t.m.mul(&M::rot(v(0., 0., 1.), yaw + 0.06 * q.n())), t.p)),
                                    q.0,
                                )
                            }
                        }
                        u += wide
                    }
                }
            }
        }
        let sp: Vec<(Grow, f64)> = vec![(ORCHARD, 3.0), (ROUND, 5.0), (POPLAR, 2.0), (BIRCH, 3.0), (BUSH, 1.0)];
        let tr: Vec<Vec<usize>> = sp
            .iter()
            .enumerate()
            .map(|(i, g)| (0..3).map(|j| s.mesh(tree(&g.0, self.seed * 31 + i as u64 * 7 + j))).collect())
            .collect();
        let area = self.long * self.half * 2.0;
        let nt = (area / 34.0 * much).min(60000.0) as usize;
        for _ in 0..nt {
            let u = q.r(0.0, self.long);
            let x = q.r(-self.half, self.half);
            let us = self.uses[self.which(u)];
            let d = (x - Valley::brook(self.long, self.half, u)).abs();
            let wood = fbm(v(u / 45.0, x / 30.0, 9.0), 3, 0.5, 0.0, 15 + self.seed as u32);
            let near_way = [-1.0, 1.0].iter().any(|g| ((x - self.way(u, *g)).abs() - 2.6).abs() < 0.9);
            let dice = q.u();
            let ter = self.terrace.first().is_some_and(|t| x.abs() > t.0);
            let k = if d < self.stream * 2.6 {
                if dice < 0.30 {
                    3
                } else if dice < 0.65 {
                    4
                } else {
                    continue;
                }
            } else if ter {
                if dice < 0.10 {
                    0
                } else if dice < 0.35 {
                    4
                } else {
                    continue;
                }
            } else if near_way && us != Use::Farm {
                if dice < 0.4 {
                    if self.which(u) % 2 == 0 {
                        1
                    } else {
                        2
                    }
                } else {
                    continue;
                }
            } else {
                match us {
                    Use::Park => {
                        if wood > 0.05 && dice < 0.7 {
                            if dice < 0.35 {
                                1
                            } else {
                                3
                            }
                        } else if dice < 0.06 {
                            4
                        } else {
                            continue;
                        }
                    }
                    Use::Farm => {
                        if dice < 0.03 {
                            0
                        } else {
                            continue;
                        }
                    }
                    Use::Town => {
                        if dice < 0.14 {
                            0
                        } else if dice < 0.22 {
                            4
                        } else {
                            continue;
                        }
                    }
                }
            };
            let sc = q.r(0.65, 1.15);
            let g = sp[k].0;
            let r = g.high * g.spread * 0.5 * sc;
            if !self.clear(u, x, (r * 0.35).min(1.6)) {
                continue;
            }
            if ((u - ne.0).powi(2) + (x - ne.1).powi(2)).sqrt() < r + 4.0 {
                continue;
            }
            let t = f.at(u, x, 0.0);
            s.put(tr[k][q.i(3)], base.then(&T::new(t.m.mul(&M::rot(v(0., 0., 1.), q.r(0., TAU))).scale(sc), t.p)), q.0)
        }
        let cw: Vec<usize> = (0..3).map(|i| s.mesh(crop(6.0, 5.0, 0.95, 0.22, i, K::WHEAT))).collect();
        let cg: Vec<usize> = (0..3).map(|i| s.mesh(crop(6.0, 5.0, 0.55, 0.45, i + 9, K::LEAFY))).collect();
        for (pi, us) in self.uses.iter().enumerate() {
            if *us != Use::Farm {
                continue;
            }
            let mut u = pi as f64 * self.part + 3.0;
            while u < (pi + 1) as f64 * self.part - 3.0 {
                let mut x = -self.terrace.first().map_or(self.half, |t| t.0) + 3.0;
                while x < self.terrace.first().map_or(self.half, |t| t.0) - 2.0 {
                    let id = self.plot(u, x).0 % 6;
                    if self.clear(u, x, 2.2) {
                        let t = f.at(u, x, 0.0);
                        match id {
                            1 | 3 => s.put(cw[q.i(3)], base.then(&t), q.0),
                            2 | 5 => s.put(cg[q.i(3)], base.then(&t), q.0),
                            0 => s.put(
                                tr[0][q.i(3)],
                                base.then(&T::new(t.m.mul(&M::rot(v(0., 0., 1.), q.r(0., 6.))).scale(0.8), t.p)),
                                q.0,
                            ),
                            _ => {}
                        }
                    }
                    x += 5.2
                }
                u += 6.2
            }
        }
        let mut m = Mesh::new();
        let nb = (self.long / 170.0) as usize;
        for i in 0..nb {
            let u = (i as f64 + 0.3 + 0.4 * q.u()) * self.long / nb as f64;
            let c = Valley::brook(self.long, self.half, u);
            let l = self.stream * 3.6 + 3.0;
            let t = f.raw(u, c, 1.3);
            bridge(&mut m, &T::new(t.m.mul(&M::rot(v(0., 0., 1.), PI * 0.5)), t.p), l, 2.2, 0.9)
        }
        let nl = (self.long / 27.0) as usize;
        for i in 0..nl {
            for sg in [-1.0, 1.0] {
                let u = (i as f64 + 0.5 * (sg + 1.0) * 0.5) * self.long / nl as f64;
                let t = f.at(u, self.way(u, sg) + sg * 1.6, 0.0);
                let e = lamp_post(&mut m, &T::new(t.m.mul(&M::rot(v(0., 0., 1.), -sg * PI * 0.5)), t.p), 3.4, self.night > 0.0);
                lamps.push(base.ap(e))
            }
            for (a, _) in &self.terrace {
                for sg in [-1.0, 1.0] {
                    let u = (i as f64 + 0.7) * self.long / nl as f64;
                    let t = f.at(u, sg * (a + 0.9), 0.0);
                    let e =
                        lamp_post(&mut m, &T::new(t.m.mul(&M::rot(v(0., 0., 1.), sg * PI * 0.5)), t.p), 3.0, self.night > 0.0);
                    lamps.push(base.ap(e))
                }
            }
        }
        let np = (self.long / 9.0) as u64;
        for i in 0..np {
            let u = q.r(0.0, self.long);
            if (u - ne.0).abs() < 3.0 || (u > ne.0 - 9.0 && u < ne.0 + self.run) {
                continue;
            }
            let ti = q.i(self.terrace.len() + 2);
            let sg = if q.u() < 0.5 { 1.0 } else { -1.0 };
            let x = if ti < self.terrace.len() {
                sg * (self.terrace[ti].0 + 1.4 + q.r(-0.4, 0.6))
            } else {
                self.way(u, sg) + q.r(-0.7, 0.7)
            };
            let t = f.at(u, x, 0.02);
            let yaw = if q.u() < 0.5 { 0.0 } else { PI } + 0.2 * q.n();
            person(
                &mut m,
                &T::new(t.m.mul(&M::rot(v(0., 0., 1.), yaw)), t.p),
                rec.height * q.r(0.9, 1.08),
                if q.u() < 0.75 { 0 } else { 1 },
                self.seed * 1000 + i,
            )
        }
        s.place(m, *base);
        let tf: Vec<usize> =
            (0..6).map(|i| s.mesh(tuft(self.seed + i, 260, 0.75, 0.32, if i % 3 == 0 { K::LAWN } else { K::GRASS }))).collect();
        let nr = 46.0;
        let k = 3.4;
        for _ in 0..(nr * nr * k * if self.run > 0.0 { 2.6 } else { 1.0 }) as usize {
            let r = nr * q.u().powf(0.7);
            let a = q.r(0., TAU);
            let (u, x) = (ne.0 + r * a.cos() + if self.run > 0.0 { self.run * 0.5 * q.u() } else { 0.0 }, ne.1 + r * a.sin());
            if x.abs() > self.half {
                continue;
            }
            let kd = self.stuff(u, x);
            if kd != K::GRASS && kd != K::LAWN {
                continue;
            }
            let t = f.at(u, x, 0.0);
            s.put(tf[q.i(6)], base.then(&T::new(t.m.mul(&M::rot(v(0., 0., 1.), q.r(0., 6.))).scale(q.r(0.6, 1.15)), t.p)), q.0)
        }
        lamps
    }
}
