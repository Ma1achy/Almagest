use super::{globe::*, hollow::*, homes::*, math::*, mats::*, mesh::Mesh, parts::*, record::Rec, trace::Scene};
use std::sync::Arc;
#[derive(Clone)]
pub struct Country {
    pub floor: Floor,
    pub u: (f64, f64),
    pub half: f64,
    pub seed: u64,
    pub eye: (f64, f64),
    pub night: f64,
    pub sea: f64,
    pub ages: f64,
    pub woods: f64,
    pub towns: Vec<(f64, f64, f64)>,
    pub crop: bool,
}
fn sd(s: u64, k: u32) -> u32 {
    (s as u32).wrapping_mul(97).wrapping_add(k)
}
impl Country {
    pub fn new(shape: Shape, u: (f64, f64), half: f64, hill: f64, round: bool, seed: u64) -> Country {
        let l = u.1 - u.0;
        let at = move |a: f64, x: f64| {
            if round {
                let t = TAU * a / l;
                v(t.cos() * l / TAU, t.sin() * l / TAU, x)
            } else {
                v(a, x, 0.)
            }
        };
        let river = move |a: f64| {
            half * (0.35 * (TAU * a / l * 2.0 + seed as f64).sin()
                + 0.13 * (TAU * a / l * 5.0 + 1.0).sin()
                + 0.05 * (TAU * a / l * 13.0).sin())
        };
        let high = move |a: f64, x: f64| {
            let p = at(a, x);
            let s = (hill * 9.0).clamp(120.0, 900.0);
            let mut h = hill * (0.45 + 1.1 * fbm(p / s, 7, 0.46, 0.0, sd(seed, 1)));
            let ridge = fbm(p / (s * 1.7), 5, 0.5, 0.0, sd(seed, 2));
            h += hill * 1.3 * step(0.15, 0.6, ridge);
            h = h.max(1.2 + 0.3 * h.abs().min(3.0));
            let lake = fbm(p / (s * 2.2), 3, 0.5, 0.0, sd(seed, 3));
            let d = (x - river(a)).abs() + 5.0 * noise(p / 26.0, sd(seed, 6));
            let w = half * 0.012 + half * 0.10 * step(0.18, 0.5, lake);
            let bed = step(w, w + half * 0.10, d);
            mix(-3.0, h, bed)
        };
        let mut q = R::new(seed, 70);
        let n = 8 + (l * half * 2.0 / 2.6e6).sqrt() as usize * 5;
        let towns =
            (0..n).map(|_| (q.r(u.0 + l * 0.04, u.1 - l * 0.04), q.r(-half * 0.8, half * 0.8), q.r(70.0, 210.0))).collect();
        Country {
            floor: Floor { shape, high: Arc::new(high) },
            u,
            half,
            seed,
            eye: (0., 0.),
            night: 0.0,
            sea: 0.0,
            ages: 0.5,
            woods: 0.5,
            towns,
            crop: true,
        }
    }
    fn field(&self, u: f64, x: f64) -> (u64, f64) {
        let (a, b) = (
            (u + 18.0 * noise(v(u / 160.0, x / 160.0, 1.0), 9)) / 95.0,
            (x + 18.0 * noise(v(u / 150.0, x / 150.0, 7.0), 9)) / 62.0,
        );
        let e = ((a - a.floor()).min(a.ceil() - a) * 95.0).min((b - b.floor()).min(b.ceil() - b) * 62.0);
        (hash2(a.floor() as i64 as u64, b.floor() as i64 as u64), e)
    }
    fn wood(&self, u: f64, x: f64) -> f64 {
        fbm(v(u / 420.0, x / 420.0, 3.0), 5, 0.55, 0.0, sd(self.seed, 5)) + 0.32 * (self.woods - 0.5)
    }
    fn town(&self, u: f64, x: f64) -> f64 {
        self.towns.iter().map(|t| 1.0 - ((u - t.0).powi(2) + (x - t.1).powi(2)).sqrt() / t.2).fold(-9.0, f64::max)
    }
    pub fn stuff(&self, u: f64, x: f64) -> K {
        let h = (self.floor.high)(u, x);
        let t = self.town(u, x);
        if h < 0.15 {
            return if noise(v(u / 40.0, x / 40.0, 0.), 3) > 0.25 { K::SAND } else { K::GRASS };
        }
        if t > 0.25 {
            return if hash2((u / 13.0) as i64 as u64, (x / 13.0) as i64 as u64) % 3 == 0 { K::LAWN } else { K::PAVE };
        }
        let e = 6.0;
        let sl = (((self.floor.high)(u + e, x) - h).powi(2) + ((self.floor.high)(u, x + e) - h).powi(2)).sqrt() / e;
        if sl > 1.05 + 0.5 * step(400.0, 150.0, ((u - self.eye.0).powi(2) + (x - self.eye.1).powi(2)).sqrt()) {
            return K::ROCK;
        }
        let (id, edge) = self.field(u, x);
        if self.wood(u, x) > 0.18 {
            return K::GRASS;
        }
        if sl < 0.22 && self.crop {
            if edge < 1.6 {
                return K::ROAD;
            }
            return [K::WHEAT, K::LAWN, K::GRASS, K::SOIL, K::LAWN, K::WHEAT, K::LEAFY, K::GRASS][(id % 8) as usize];
        }
        if sl < 0.4 {
            K::LAWN
        } else {
            K::GRASS
        }
    }
    pub fn furnish(&self, s: &mut Scene, base: &T, rec: &Rec, near: f64) -> Vec<(V, f64)> {
        let f = &self.floor;
        let mut q = R::new(self.seed, 71);
        let (u0, u1) = self.u;
        let l = u1 - u0;
        let ne = self.eye;
        let mut lamps = vec![];
        let st = |u: f64, x: f64| self.stuff(u, x);
        s.place(
            f.net(
                u0,
                u1,
                ((l / 4.0) as usize).min(1900),
                -self.half,
                self.half,
                ((self.half * 2.0 / 3.6) as usize).min(620),
                &st,
            ),
            *base,
        );
        if ne.0 > u0 && ne.0 < u1 {
            let r = 230.0;
            let (a, b) = ((ne.0 - r).max(u0), (ne.0 + r).min(u1));
            let (c, d) = ((ne.1 - r).max(-self.half), (ne.1 + r).min(self.half));
            let up = Floor {
                shape: f.shape.clone(),
                high: {
                    let h = f.high.clone();
                    Arc::new(move |u, x| {
                        h(u, x)
                            + 0.05 * step(r, r * 0.8, (u - ne.0).abs().max((x - ne.1).abs()))
                            + 0.10 * fbm(v(u * 0.6, x * 0.6, 0.), 4, 0.55, 0.0, 6)
                    })
                },
            };
            s.place(up.net(a, b, 560, c, d, 560, &st), *base)
        }
        let mut w = Mesh::new();
        let (nu, nx) = ((l / 60.0) as usize, (self.half * 2.0 / 50.0) as usize);
        for i in 0..nu {
            for j in 0..nx {
                let e = |i: usize, j: usize| {
                    let (u, x) = (u0 + l * i as f64 / nu as f64, -self.half + 2.0 * self.half * j as f64 / nx as f64);
                    (f.raw(u, x, self.sea), u, x)
                };
                let c = [e(i, j), e(i + 1, j), e(i + 1, j + 1), e(i, j + 1)];
                if c.iter().all(|c| (f.high)(c.1, c.2) > 9.0) {
                    continue;
                }
                w.quadn(c.map(|c| c.0.p), c.map(|c| c.0.m.2), c.map(|c| (c.1, c.2)), K::WATER)
            }
        }
        s.place(w, *base);
        let sp = [ORCHARD, ROUND, POPLAR, BIRCH, BUSH];
        let tr: Vec<Vec<usize>> = sp
            .iter()
            .enumerate()
            .map(|(i, g)| (0..3).map(|j| s.mesh(tree(g, self.seed * 31 + i as u64 * 7 + j))).collect())
            .collect();
        let groves: Vec<usize> = (0..6)
            .map(|i| {
                let mut m = Mesh::new();
                let mut q = R::new(i, 88);
                for j in 0..11u64 {
                    let g = Grow { leaves: 1100, limbs: 8, leaf: 1.05, ..[ROUND, BIRCH, ROUND, POPLAR][q.i(4)] };
                    m.add(&tree(&g, i * 50 + j), &T::new(M::ONE.scale(q.r(0.7, 1.2)), v(q.r(-18., 18.), q.r(-18., 18.), 0.)))
                }
                s.mesh(m)
            })
            .collect();
        let dist = |u: f64, x: f64| ((u - ne.0).powi(2) + (x - ne.1).powi(2)).sqrt();
        let area = l * self.half * 2.0;
        for _ in 0..(area / 700.0) as usize {
            let (u, x) = (q.r(u0, u1), q.r(-self.half, self.half));
            let dice = q.u();
            if dist(u, x) < near || self.town(u, x) > 0.1 {
                continue;
            }
            let h = (f.high)(u, x);
            let (_, e) = self.field(u, x);
            if h < 2.0 || !(self.wood(u, x) > 0.14 || e < 6.0 && dice < 0.35 || dice < 0.03) {
                continue;
            }
            let t = f.at(u, x, -0.4);
            s.put(
                groves[q.i(6)],
                base.then(&T::new(
                    t.m.mul(&M::rot(v(0., 0., 1.), q.r(0., TAU)))
                        .scale(q.r(0.75, 1.2) * if self.wood(u, x) > 0.14 { 1.0 } else { 0.55 }),
                    t.p,
                )),
                q.0,
            )
        }
        let na = (PI * near * near / 55.0) as usize;
        for _ in 0..na.min(90000) {
            let r = near * q.u().sqrt();
            let a = q.r(0., TAU);
            let (u, x) = (ne.0 + r * a.cos(), ne.1 + r * a.sin());
            if u < u0 || u > u1 || x.abs() > self.half || r < 9.0 {
                continue;
            }
            let h = (f.high)(u, x);
            if h < 0.8 {
                continue;
            }
            let dice = q.u();
            let (_, e) = self.field(u, x);
            let tw = self.town(u, x);
            let wd = self.wood(u, x);
            let k = if tw > 0.0 {
                if dice < 0.05 {
                    0
                } else if dice < 0.10 {
                    4
                } else {
                    continue;
                }
            } else if h < 2.2 {
                if dice < 0.25 {
                    3
                } else if dice < 0.5 {
                    4
                } else {
                    continue;
                }
            } else if wd > 0.14 {
                if dice < 0.35 {
                    1
                } else if dice < 0.6 {
                    3
                } else if dice < 0.66 {
                    4
                } else {
                    continue;
                }
            } else if e < 3.5 {
                if dice < 0.30 {
                    4
                } else if dice < 0.42 {
                    1
                } else if dice < 0.48 {
                    2
                } else {
                    continue;
                }
            } else if dice < 0.008 {
                1
            } else {
                continue;
            };
            let t = f.at(u, x, -0.05);
            s.put(tr[k][q.i(3)], base.then(&T::new(t.m.mul(&M::rot(v(0., 0., 1.), q.r(0., TAU))).scale(q.r(0.6, 1.2)), t.p)), q.0)
        }
        let kinds: Vec<Vec<usize>> = (0..3)
            .map(|a| {
                let age = a as f64 * 0.5;
                let st = Style {
                    floors: (1, 3),
                    plot: (6.0, 10.0),
                    age,
                    night: self.night,
                    roof: if a == 0 { 0.0 } else { 0.35 },
                    pull: rec.gravity,
                };
                (0..14).map(|i| s.mesh(dwelling(rec, &st, self.seed * 100 + a as u64 * 20 + i))).collect()
            })
            .collect();
        let mut m = Mesh::new();
        for (n, t) in self.towns.iter().enumerate() {
            let turn = q.r(0., TAU);
            let nr = (t.2 / 21.0) as i64;
            for i in -nr..=nr {
                for j in -nr..=nr {
                    let (a, b) =
                        (i as f64 * 17.0 + q.n() * 1.6 + if i % 4 == 0 { 3.0 } else { 0.0 }, j as f64 * 15.0 + q.n() * 1.6);
                    let d = (a * a + b * b).sqrt();
                    if d > t.2 * q.r(0.65, 1.05) || (i.rem_euclid(5) == 2 && j.rem_euclid(4) == 1) {
                        continue;
                    }
                    let (u, x) = (t.0 + a * turn.cos() - b * turn.sin(), t.1 + a * turn.sin() + b * turn.cos());
                    if u < u0 + 5.0 || u > u1 - 5.0 || x.abs() > self.half - 9.0 || dist(u, x) < 15.0 {
                        continue;
                    }
                    let h = (f.high)(u, x);
                    if h < 2.0 {
                        continue;
                    }
                    let ag = if d < t.2 * 0.35 {
                        2
                    } else if d < t.2 * 0.75 {
                        1
                    } else {
                        0
                    };
                    let g = f.at(u, x, -0.2);
                    s.put(
                        kinds[ag][q.i(14)],
                        base.then(&T::new(g.m.mul(&M::rot(v(0., 0., 1.), turn + PI * 0.5 * q.i(4) as f64 + 0.05 * q.n())), g.p)),
                        q.0,
                    );
                    let e = f.at(u + 8.0, x + 7.0, 3.4);
                    if self.night > 0.0 && q.u() < 0.6 {
                        if dist(u, x) < 420.0 {
                            let g = f.at(u + 8.0, x + 7.0, 0.0);
                            lamps.push((base.ap(lamp_post(&mut m, &g, 3.4, true)), 0.0))
                        } else {
                            lamps.push((base.ap(e.p), 2.0e-4 * q.r(0.5, 2.0)))
                        }
                    }
                    if dist(u, x) < 300.0 && q.u() < 0.8 {
                        let g = f.at(u + 8.5 + q.n(), x + q.r(-6., 6.), 0.05);
                        person(
                            &mut m,
                            &T::new(g.m.mul(&M::rot(v(0., 0., 1.), q.r(0., 6.))), g.p),
                            rec.height * q.r(0.92, 1.06),
                            q.i(2),
                            q.0,
                        )
                    }
                }
            }
            let g = f.at(t.0 + 17.0 * 2.0 * turn.cos() - 15.0 * turn.sin(), t.1 + 34.0 * turn.sin() + 15.0 * turn.cos(), 0.0);
            if n % 2 == 0 && dist(t.0, t.1) > 80.0 {
                m.turned(&T::new(g.m, g.ap(v(0., 0., 0.))), &[(9.0, -1.0), (9.0, 0.5), (0.0, 0.5)], 32, 0.0, TAU, 0.3, K::PAVE);
                for k in 0..12 {
                    let a = TAU * k as f64 / 12.0;
                    m.rod(
                        g.ap(v(8.0 * a.cos(), 8.0 * a.sin(), 0.5)),
                        g.ap(v(8.0 * a.cos(), 8.0 * a.sin(), 5.0)),
                        0.22,
                        10,
                        K::TIMBER,
                    )
                }
                m.turned(
                    &T::new(g.m, g.ap(v(0., 0., 5.0))),
                    &[(10.0, 0.0), (6.0, 2.6), (1.5, 4.0), (1.5, 5.5), (0.0, 6.4)],
                    32,
                    0.0,
                    TAU,
                    0.2,
                    if n % 4 == 0 { K::COPPER } else { K::ROOF },
                )
            }
        }
        for i in 0..260u64 {
            let (u, x) =
                if i < 60 { (ne.0 + q.n() * 260.0, ne.1 + q.n() * 260.0) } else { (q.r(u0, u1), q.r(-self.half, self.half)) };
            if u < u0 || u > u1 || x.abs() > self.half || (f.high)(u, x) > -1.6 {
                continue;
            }
            let t = f.raw(u, x, self.sea);
            let t = T::new(t.m.mul(&M::rot(v(0., 0., 1.), 0.6 + 0.3 * q.n())), t.p);
            boat(&mut m, &t, q.r(4.5, 9.0), q.0)
        }
        s.place(m, *base);
        let tf: Vec<usize> =
            (0..6).map(|i| s.mesh(tuft(self.seed + i, 260, 0.75, 0.38, if i % 3 == 0 { K::LAWN } else { K::GRASS }))).collect();
        let nr = 60.0;
        for _ in 0..14000 {
            let r = nr * q.u().powf(0.75);
            let a = q.r(0., TAU);
            let (u, x) = (ne.0 + r * a.cos(), ne.1 + r * a.sin());
            if u < u0 || u > u1 || x.abs() > self.half {
                continue;
            }
            let kd = self.stuff(u, x);
            if !matches!(kd, K::GRASS | K::LAWN | K::LEAFY) {
                continue;
            }
            let t = f.at(u, x, 0.0);
            s.put(tf[q.i(6)], base.then(&T::new(t.m.mul(&M::rot(v(0., 0., 1.), q.r(0., 6.))).scale(q.r(0.6, 1.3)), t.p)), q.0)
        }
        lamps
    }
}
pub fn boat(m: &mut Mesh, t: &T, len: f64, seed: u64) {
    let mut q = R::new(seed, 3);
    let n = 14;
    let p = |i: usize, sg: f64, k: f64| {
        let u = i as f64 / n as f64;
        let w = len * 0.15 * (PI * u.powf(0.62)).sin().max(0.02).powf(0.7);
        t.ap(v(
            (u - 0.45) * len,
            sg * w * k,
            if k < 0.9 { -0.10 * len * 0.4 } else { len * (0.055 + 0.05 * (u - 0.4).powi(2) * 4.0) },
        ))
    };
    let k = [K::LIME, K::BLUEW, K::ROSE, K::TIMBER][q.i(4)];
    for i in 0..n {
        for sg in [-1.0, 1.0] {
            let e = [p(i, sg, 1.0), p(i + 1, sg, 1.0), p(i + 1, sg, 0.55), p(i, sg, 0.55)];
            if sg > 0.0 {
                m.quad(e[0], e[1], e[2], e[3], k)
            } else {
                m.quad(e[3], e[2], e[1], e[0], k)
            }
        }
        m.quad(p(i, -1.0, 0.95), p(i + 1, -1.0, 0.95), p(i + 1, 1.0, 0.95), p(i, 1.0, 0.95), K::TIMBER)
    }
    let h = len * 1.15;
    let b = t.ap(v(len * 0.08, 0., 0.));
    let top = t.ap(v(len * 0.04, 0., h));
    m.rod(b, top, 0.03 + 0.004 * len, 7, K::TIMBER);
    let c = [K::LINEN, K::LINEN, K::AWNR, K::AWNY][q.i(4)];
    let e = t.ap(v(-len * 0.42, len * 0.13, len * 0.17));
    let f = t.ap(v(len * 0.06, 0., len * 0.17));
    let bel = t.m.1 * (len * 0.06);
    let mid = |a: V, b: V| (a + b) * 0.5 + bel;
    let (x, y, z) = (mid(top, e), mid(e, f), mid(top, f));
    for w in [[top, x, z], [x, e, y], [z, y, f], [x, y, z]] {
        m.tri(w[0], w[1], w[2], None, c)
    }
    m.rod(f, e, 0.03, 6, K::TIMBER);
    let j = t.ap(v(len * 0.53, 0., len * 0.08));
    m.tri(top - t.m.2 * (h * 0.15), f + t.m.0 * (len * 0.03), j, None, c);
    m.block(&T::new(t.m, t.ap(v(-len * 0.2, 0., len * 0.10))), v(0.5, 0.4, 0.5), 0.1, K::AWNB)
}

pub struct Sky {
    pub big: f64,
    pub half: f64,
    pub low: f64,
    pub top: f64,
    pub much: f64,
    pub thick: f64,
    pub suns: Vec<Sun>,
    pub win: f64,
    pub day: V,
    pub seed: u32,
}
impl Sky {
    fn dens(&self, p: V, foot: f64, oct: u32) -> f64 {
        let r = (p.0 * p.0 + p.2 * p.2).sqrt();
        let h = self.big - r;
        if h < self.low || h > self.top || p.1.abs() > self.half {
            return 0.0;
        }
        let x = (h - self.low) / (self.top - self.low);
        let shape = step(0.0, 0.22, x) * (1.0 - x).powf(0.6);
        let s = (self.top - self.low) * 0.9;
        let n = fbm(p / s, oct, 0.52, foot / s, self.seed);
        ((n * 0.9 + self.much) * shape - 0.30).max(0.0).min(0.4) * 2.5
    }
    fn lit(&self, p: V, d: V) -> f64 {
        if self.win <= 0.0 {
            return 1.0;
        }
        let e = v(d.0, 0., d.2);
        let l = e.len();
        if l < 1e-6 {
            return 0.0;
        }
        let e = e / l;
        let b = p.0 * e.0 + p.2 * e.2;
        let c = p.0 * p.0 + p.2 * p.2 - self.big * self.big;
        let t = -b + (b * b - c).max(0.0).sqrt();
        let q = v(p.0 + e.0 * t, 0., p.2 + e.2 * t) / self.big;
        let a = q.dot(e).clamp(-1.0, 1.0).acos();
        step(self.win + 0.02, self.win - 0.02, a)
    }
    fn span(&self, o: V, d: V, far: f64) -> Option<(f64, f64)> {
        let r = self.big - self.low;
        let a = d.0 * d.0 + d.2 * d.2;
        let b = o.0 * d.0 + o.2 * d.2;
        let c = o.0 * o.0 + o.2 * o.2 - r * r;
        let (mut t0, mut t1) = if a > 1e-9 {
            let h = b * b - a * c;
            if h <= 0.0 {
                return None;
            }
            let h = h.sqrt();
            ((-b - h) / a, (-b + h) / a)
        } else if c < 0.0 {
            (0.0, 1e9)
        } else {
            return None;
        };
        if d.1.abs() > 1e-9 {
            let (x, y) = ((-self.half - o.1) / d.1, (self.half - o.1) / d.1);
            t0 = t0.max(x.min(y));
            t1 = t1.min(x.max(y))
        }
        t0 = t0.max(0.0);
        t1 = t1.min(far);
        if t1 > t0 {
            Some((t0, t1))
        } else {
            None
        }
    }
}
impl Far for Sky {
    fn look(&self, b: &Band, _s: &[Sun], o: V, d: V, far: f64, angle: f64, rough: bool, dice: f64) -> Option<Seen> {
        if b.kind == BandKind::Thermal {
            return None;
        }
        let (t0, t1) = self.span(o, d, far.min(9000.0))?;
        let n = if rough { 10 } else { 56 };
        let dt = (t1 - t0) / n as f64;
        let mut tr = 1.0;
        let mut light = V::default();
        let mut near = t1;
        for i in 0..n {
            let t = t0 + dt * (i as f64 + dice);
            let p = o + d * t;
            let k = self.dens(p, angle * t + dt * 0.25, if rough { 3 } else { 7 }) * self.thick;
            if k <= 0.0 {
                continue;
            }
            near = near.min(t);
            let mut l = self.day;
            for s in &self.suns {
                let (sd, _, e) = s.see(p, b);
                let w = self.lit(p, sd);
                if w <= 0.0 {
                    continue;
                }
                let mut od = 0.0;
                for (j, h) in [(0usize, 18.0f64), (1, 60.0), (2, 150.0)] {
                    od += self.dens(p + sd * h, 20.0 * (j as f64 + 1.0), 4) * self.thick * [35.0, 60.0, 120.0][j]
                }
                let c = d.dot(sd);
                let g = |g: f64| (1.0 - g * g) / (4.0 * PI * (1.0 + g * g - 2.0 * g * c).powf(1.5));
                l += e
                    * (w * ((-od).exp() * (0.6 * g(0.75) + 0.4 * g(-0.1))
                        + 0.45 * (-od * 0.22).exp() * g(0.3)
                        + 0.12 * (-od * 0.05).exp() * g(0.0)))
            }
            let a = (-k * dt).exp();
            light += l * (tr * (1.0 - a));
            tr *= a;
            if tr < 0.01 {
                break;
            }
        }
        if tr > 0.9999 {
            return None;
        }
        Some(Seen { light, through: V::all(tr), near })
    }
    fn shade(&self, _b: &Band, p: V, d: V) -> V {
        let Some((a, e)) = self.span(p, d, self.big * 1.6) else { return V::all(1.0) };
        let n = 9;
        let dt = (e - a) / n as f64;
        let mut od = 0.0;
        for i in 0..n {
            od += self.dens(p + d * (a + dt * (i as f64 + 0.5)), 30.0, 4) * self.thick * dt
        }
        V::all(0.12 + 0.88 * (-od * 0.5).exp())
    }
}
pub fn edge(m: &mut Mesh, f: &Floor, x: f64, u: (f64, f64), h: &Hand) {
    let n = ((u.1 - u.0) / 3.0) as usize;
    for i in 0..n {
        let a = f.at(mix(u.0, u.1, i as f64 / n as f64), x, 0.0);
        let b = f.at(mix(u.0, u.1, (i + 1) as f64 / n as f64), x, 0.0);
        m.rod(a.p, a.ap(v(0., 0., 1.1)), 0.03, 6, K::STEEL);
        for z in [0.6, 1.1] {
            m.rod(a.ap(v(0., 0., z)), b.ap(v(0., 0., z)), 0.022, 6, if z > 1.0 { h.rail } else { K::STEEL })
        }
    }
}
