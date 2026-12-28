use crate::{kinds::*, land::G, vector::*, paint::*, pat::*, place::*, scenes::*, stone::*};
use std::collections::HashMap;

const MANY: [u32; 4] = [6, 8, 8, 6];
const WIDE: [f32; 4] = [2.0, 0.5, 0.11, 0.02];
fn bin(d: f32) -> usize {
    if d > 1.2 {
        0
    } else if d > 0.25 {
        1
    } else if d > 0.05 {
        2
    } else {
        3
    }
}
pub const EACH: u32 = 48;
const HAND: u32 = 99;
pub struct Site {
    pub p: &'static Place<'static>,
    grit: Grit<'static, 'static>,
    of: Vec<(usize, Past)>,
    first: Vec<u32>,
}
fn told(q: Past) -> Past {
    let f = |x: f32| (x * 100.0) as usize as f32 / 100.0;
    Past { round: f(q.round), wind: f(q.wind), age: f(q.age), ..q }
}
impl Site {
    pub fn new(p: Place<'static>) -> Site {
        let p: &'static Place<'static> = Box::leak(Box::new(p));
        let mut of = vec![];
        let mut first = vec![];
        for l in &p.loads {
            first.push(of.len() as u32);
            for q in &l.of {
                of.push((kind(q.0), q.2));
            }
        }
        Site { grit: Grit::new(&p.loads, p.weather), p, of, first }
    }
    pub fn shapes(&self) -> u32 {
        self.of.len() as u32 * EACH
    }
    fn seed(kd: usize, bn: usize, v: u32) -> u32 {
        1000 + 37 * kd as u32 + v * 7 + 100 * bn as u32
    }
    pub fn solid(&self, id: u32) -> Solid {
        if id >= self.shapes() {
            return self.p.set[(id - self.shapes()) as usize].s.clone();
        }
        let (kd, past) = self.of[(id / EACH) as usize];
        let bn = (id % EACH / 12) as usize;
        Solid::new(kd, Self::seed(kd, bn, id % 12), WIDE[bn], told(past))
    }
    pub fn hand(&self) -> Vec<Stone> {
        let p = self.p;
        let base = &*p.base;
        let first = self.shapes();
        (0..p.set.len())
            .map(|i| {
                let q = &p.set[i];
                let up = V(q.lean.0, q.lean.1, 1.0).unit();
                let (a, b) = basis(up);
                let ax = a * q.yaw.cos() + b * q.yaw.sin();
                let mut s = Stone {
                    p: V(q.at.0, q.at.1, 0.0),
                    d: q.d,
                    rows: [ax, up.cross(ax), up],
                    half: q.s.half(),
                    shape: first + i as u32,
                    h: hash(i as i32, 1, 2, 9),
                    tone: 0.0,
                    sunk: 0.0,
                };
                let foot = s.foot();
                s.p.2 = q.z.unwrap_or_else(|| base(q.at.0, q.at.1) + foot * (1.0 - 2.0 * q.sink));
                s.sunk = q.sink * foot;
                s
            })
            .collect()
    }
    pub fn laid(&self, b: [f32; 4], least: f32) -> (Strewn, Vec<u32>) {
        let p = self.p;
        let base = &*p.base;
        let mut st = Strewn::default();
        let mut class_of: Vec<u32> = vec![];
        for s in self.hand() {
            st.add(s);
            class_of.push(HAND);
        }
        let mid = (0.5 * (b[0] + b[2]), 0.5 * (b[1] + b[3]));
        let round = 0.5 * (b[2] - b[0]).hypot(b[3] - b[1]);
        for (li, L) in p.loads.iter().enumerate() {
            let t: f32 = L.of.iter().map(|q| q.1).sum();
            for l in 0..22u32 {
                let D = class(l);
                if D < L.least || D < least {
                    break;
                }
                if D * 0.5 > L.top {
                    continue;
                }
                let grow = 2.5 * D;
                let mut got: Vec<Lot> = vec![];
                around(l, mid.0, mid.1, round + grow, L.seed, |q| {
                    if q.x < b[0] - grow
                        || q.x > b[2] + grow
                        || q.y < b[1] - grow
                        || q.y > b[3] + grow
                        || q.d > L.top
                        || q.d < L.least
                        || q.d < least
                    {
                        return;
                    }
                    if there(q.h, (L.law.share(D) * (L.where_)(q.x, q.y, D)).min(0.42)) {
                        got.push(q);
                    }
                });
                got.sort_by(|a, b| b.d.total_cmp(&a.d));
                for lot in got {
                    let mut r = bit(lot.h, 5) * t;
                    let mut k = 0;
                    for (i, q) in L.of.iter().enumerate() {
                        if r <= q.1 {
                            k = i;
                            break;
                        }
                        r -= q.1;
                        k = i;
                    }
                    let bn = bin(lot.d);
                    let v = (bit(lot.h, 6) * MANY[bn] as f32) as u32;
                    let (kd, past) = (kind(L.of[k].0), L.of[k].2);
                    let mut s =
                        drop(&st, base, lot, Solid::new(kd, Self::seed(kd, bn, v), 1.0, past).half(), L.rest);
                    s.shape = (self.first[li] + k as u32) * EACH + 12 * bn as u32 + v;
                    st.add(s);
                    class_of.push(l);
                }
            }
        }
        (st, class_of)
    }
    pub fn pieces(&self, b: [f32; 4], l: u32) -> Vec<Stone> {
        let (st, cls) = self.laid(b, 0.5 * class(l));
        st.all
            .iter()
            .zip(&cls)
            .filter(|(s, c)| **c == l && s.p.0 >= b[0] && s.p.0 < b[2] && s.p.1 >= b[1] && s.p.1 < b[3])
            .map(|q| *q.0)
            .collect()
    }
    pub fn plain(&self, id: u32) -> (V, V) {
        if id >= self.shapes() {
            let s = self.solid(id);
            return (s.half(), mean(s.k, &self.p.weather, s.past.age));
        }
        let (kd, past) = self.of[(id / EACH) as usize];
        (self.solid(id).half(), mean(kd, &self.p.weather, past.age))
    }
    pub fn ground(&self, at: &[(f32, f32)], fp: f32) -> Vec<G> {
        let mut b = [1e9f32, 1e9, -1e9, -1e9];
        for q in at {
            b = [b[0].min(q.0), b[1].min(q.1), b[2].max(q.0), b[3].max(q.1)];
        }
        let least = SOLID * fp;
        let (st, _) = if least < 4.0 { self.laid(b, least) } else { (Strewn::default(), vec![]) };
        at.iter().map(|q| (self.p.ground)(q.0, q.1, fp, &self.grit, &st)).collect()
    }
    /// source: draw.rs River::path
    pub fn bed(
        &self,
        at: &[(f32, f32)],
        fp: f32,
        w: &crate::stretch::Wet,
        s: &crate::stretch::Stretch,
    ) -> Vec<[f32; 6]> {
        let mut b = [1e9f32, 1e9, -1e9, -1e9];
        for q in at {
            b = [b[0].min(q.0), b[1].min(q.1), b[2].max(q.0), b[3].max(q.1)];
        }
        let least = SOLID * fp;
        let few = least < 4.0;
        let (st, _) = if few { self.laid(b, least) } else { (Strewn::default(), vec![]) };
        let sw = {
            let q = crate::planet_water::refract(
                [-w.sun.0, -w.sun.1, -w.sun.2],
                [0.0, 0.0, 1.0],
                1.0 / w.water.n,
            )
            .unwrap_or([0.0, 0.0, -1.0]);
            V(-q[0], -q[1], -q[2])
        };
        let mut known: HashMap<u32, Solid> = HashMap::new();
        let dry = Weather { dust: 0.0, ..self.p.weather };
        at.iter()
            .map(|q| {
                let (x, y) = *q;
                let g = (self.p.ground)(x, y, fp, &self.grit, &st);
                let is = |z: f32, c: V, deep: f32, share: f32| [z, c.0, c.1, c.2, deep, share];
                if g.way == 5 {
                    return is(g.z, g.c, 0.0, g.deep.clamp(0.0, 1.0));
                }
                let lv = s.level(x, y);
                let up = g.z - lv;
                if lv < -1e8 || up > 0.2 {
                    return is(g.z, g.c, 0.0, 0.0);
                }
                if up >= 0.0 {
                    return is(
                        g.z,
                        wetter(g.c, 0.95 * smooth(0.16, 0.02, up - 0.05 * gn(V(x, y, g.z) * 3.0, 55))),
                        0.0,
                        0.0,
                    );
                }
                if let Some(f) = &w.over {
                    let mut o = G { z: lv, ..G::default() };
                    f(x, y, fp, -up, &mut o);
                    if o.way == 2 {
                        return is(o.z, mix(g.c, o.c, o.q), 0.0, 0.0);
                    }
                    if o.way == 1 {
                        let snow = o.c.0.clamp(0.0, 1.0);
                        return is(
                            o.z,
                            V(0.62, 0.68, 0.72) * (0.35 + 0.585 * o.q) * (1.0 - snow)
                                + V(0.60, 0.605, 0.60) * ((1.0 + 0.22 * o.a) * snow),
                            0.0,
                            0.0,
                        );
                    }
                }
                let mut z = g.z;
                let e = fp.clamp(0.05, 0.3);
                let mut nrm = V(
                    -(s.base(x + e, y) - s.base(x - e, y)) / (2.0 * e),
                    -(s.base(x, y + e) - s.base(x, y - e)) / (2.0 * e),
                    1.0,
                )
                .unit();
                let mut c = g.c;
                let mut top: Option<Stone> = None;
                st.near(x, y, least, |q| {
                    if let Some(t) = q.top(x, y) {
                        if t > z {
                            z = t;
                            top = Some(*q);
                        }
                    }
                });
                if let Some(q) = top {
                    let h = q.half * (q.d * 0.93);
                    let v = V(x, y, z) - q.p;
                    let p = V(v.dot(q.rows[0]), v.dot(q.rows[1]), v.dot(q.rows[2]));
                    let m = V(p.0 / (h.0 * h.0), p.1 / (h.1 * h.1), p.2 / (h.2 * h.2)).unit();
                    nrm = (q.rows[0] * m.0 + q.rows[1] * m.1 + q.rows[2] * m.2).unit();
                    let so = known.entry(q.shape).or_insert_with(|| self.solid(q.shape));
                    c = self.painted(so, &dry, p * (1.0 / q.d), m, 0.0, 0.0, 0.0, fp).c
                        * w.stain
                        * (1.0 + 0.34 * q.tone);
                }
                let c = wetter(c, 0.95);
                let mut seen = 1.0f32;
                if few {
                    let far = ((lv - z).max(0.0) / sw.2).min(6.0 * least.max(0.3));
                    let mut r = 1.5 * fp;
                    while r < far {
                        let (a, b, h) = (x + sw.0 * r, y + sw.1 * r, z + sw.2 * r);
                        let mut hid = false;
                        st.near(a, b, least.max(0.5 * r), |q| {
                            if q.top(a, b).map_or(false, |t| t > h && 2.0 * q.p.2 - t < h) {
                                hid = true;
                            }
                        });
                        if hid {
                            seen = 0.0;
                            break;
                        }
                        r = r * 1.45 + fp;
                    }
                }
                is(
                    lv,
                    c * (0.75 * seen * (nrm.dot(sw).max(0.0) / sw.2).min(1.6) + 0.25 * (0.5 + 0.5 * nrm.2)),
                    (lv - z).max(1e-3),
                    1.0,
                )
            })
            .collect()
    }
    pub fn skin(&self, id: u32, ways: &[V], across: f32) -> Vec<Point> {
        let s = self.solid(id);
        let h = s.half();
        let w = Weather { dust: 0.0, ..self.p.weather };
        let step = across;
        let fp = across * s.size;
        ways.iter()
            .map(|u| {
                let d = V(u.0 * h.0, u.1 * h.1, u.2 * h.2).unit();
                let mut out = 1.3 * h.0.max(h.1).max(h.2);
                let f = |r: f32| s.d(d * r, step);
                let mut inn = out;
                for _ in 0..200 {
                    let v = f(inn);
                    if v < 0.0 {
                        break;
                    }
                    out = inn;
                    inn -= (0.6 * v).max(0.004);
                    if inn < 0.02 {
                        inn = 0.02;
                        break;
                    }
                }
                for _ in 0..14 {
                    let m = 0.5 * (inn + out);
                    if f(m) < 0.0 {
                        inn = m;
                    } else {
                        out = m;
                    }
                }
                let p = d * inn;
                let e = step * 0.55;
                let g = V(
                    s.d(p + V(e, 0.0, 0.0), step) - s.d(p - V(e, 0.0, 0.0), step),
                    s.d(p + V(0.0, e, 0.0), step) - s.d(p - V(0.0, e, 0.0), step),
                    s.d(p + V(0.0, 0.0, e), step) - s.d(p - V(0.0, 0.0, e), step),
                );
                let n = if g.len() > 1e-9 { g.unit() } else { d };
                let o = |r: f32| sat((r - s.d(p + n * r, step)) / r * 0.9);
                let edge = sat(sat((0.05 + s.d(p - n * 0.05, step)) / 0.05) * 1.6);
                self.painted(&s, &w, p, n, o(0.035), o(0.12), edge, fp)
            })
            .collect()
    }
    pub fn cast(&self, id: u32, n: usize) -> (Vec<Point>, Vec<[u32; 3]>) {
        let s = self.solid(id);
        let w = Weather { dust: 0.0, ..self.p.weather };
        let k = mesh(&s, n);
        let q = |x: u8| x as f32 / 255.0;
        (
            (0..k.pos.len())
                .map(|i| {
                    self.painted(
                        &s,
                        &w,
                        k.pos[i],
                        k.nrm[i],
                        q(k.col[i][0]),
                        q(k.col[i][1]),
                        q(k.col[i][2]),
                        s.size / n as f32,
                    )
                })
                .collect(),
            k.idx,
        )
    }
    fn painted(
        &self,
        s: &Solid,
        w: &Weather,
        p: V,
        n: V,
        hollow: f32,
        broad: f32,
        edge: f32,
        fp: f32,
    ) -> Point {
        let K = &KINDS[s.k];
        let ask = Ask {
            m: p * s.size,
            t: s.along(p),
            lam: if K.cross > 0.0 { Some(s.lamina(p)) } else { None },
            up: n.2,
            hollow,
            broad,
            edge,
            fp,
            seed: s.seed,
            age: s.past.age,
            fresh: if K.parts == Parts::Shell || K.name == "flint" {
                s.bitten(p)
            } else {
                s.bitten(p) * bit(s.seed, 7)
            },
            vein: s.vein(p),
            tone: 0.0,
            high: 1e3,
        };
        let q = rock(s.k, &ask, w);
        let f = sat(self.p.weather.dust * (0.85 * hollow * smooth(-0.3, 0.4, n.2) + 0.10)) * 0.95;
        let c = mix(q.c, self.p.weather.dust_c, f);
        Point { p, n, c, a: q.a + (1.0 - q.a) * f, hollow, edge }
    }
}
pub struct Point {
    pub p: V,
    pub n: V,
    pub c: V,
    pub a: f32,
    pub hollow: f32,
    pub edge: f32,
}
