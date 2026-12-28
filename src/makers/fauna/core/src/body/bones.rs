use super::{m::*, record::Line};
use std::collections::HashMap;
#[derive(Clone, Copy, Debug)]
pub struct Fr {
    pub p: V,
    pub a: V,
    pub f: V,
    pub o: V,
}
impl Fr {
    pub fn at(&self, t: f32, f: f32, o: f32) -> V {
        self.p + self.a * t + self.f * f + self.o * o
    }
    pub fn dir(&self, v: V) -> V {
        self.a * v.0 + self.f * v.1 + self.o * v.2
    }
    pub fn local(&self, q: V) -> V {
        V(q.dot(self.a), q.dot(self.f), q.dot(self.o))
    }
}
#[derive(Clone, Debug)]
pub struct Bone {
    pub name: String,
    pub up: Option<usize>,
    pub len: f32,
    pub from: V,
    pub rest: Fr,
    pub range: [[f32; 2]; 3],
    pub side: f32,
    pub r: [f32; 2],
}
#[derive(Clone, Debug, Default)]
pub struct Bones {
    pub b: Vec<Bone>,
    pub by: HashMap<String, usize>,
}

#[derive(Clone, Debug)]
pub struct Pose {
    pub turn: Vec<V>,
    pub root: V,
    pub tilt: V,
    pub tone: Vec<f32>,
}
pub fn turn(v: V, ax: V, deg: f32) -> V {
    let (s, c) = (deg * 0.017453292).sin_cos();
    v * c + ax.cross(v) * s + ax * (ax.dot(v) * (1.0 - c))
}
impl Fr {
    pub fn turned(&self, t: V, side: f32) -> Fr {
        let mut r = *self;
        let mut go = |ax: V, d: f32| {
            if d != 0.0 {
                r.a = turn(r.a, ax, d);
                r.f = turn(r.f, ax, d);
                r.o = turn(r.o, ax, d);
            }
        };
        let h = if self.a.cross(self.f).dot(self.o) > 0.0 { 1.0 } else { -1.0 };
        let _ = side;
        go(self.a, t.2 * h);
        go(self.f, -t.1 * h);
        go(self.o, t.0 * h);
        r
    }
}
impl Bones {
    pub fn read(lines: &[Line]) -> Bones {
        let mut s = Bones::default();
        for l in lines.iter().filter(|l| l.kind == "bone" || l.kind == "chain") {
            let sides: &[f32] = if l.pair() { &[1.0, -1.0] } else { &[0.0] };
            for &sd in sides {
                let tag = if sd > 0.0 {
                    ".l"
                } else if sd < 0.0 {
                    ".r"
                } else {
                    ""
                };
                let n = if l.kind == "chain" { l.or("n", 1.0) as usize } else { 1 };
                let len = l.num("len").expect("the embedded skeleton gives every bone a length") / n as f32;
                let d = l.list("dir").unwrap_or(vec![0.0]);
                let splay = l.list("splay").unwrap_or(vec![0.0]);
                let from = l.list("from");
                let rg = l.list("range").unwrap_or(vec![-20.0, 20.0, -8.0, 8.0, -8.0, 8.0]);
                let r = l.list("r").unwrap_or(vec![len * 0.1, len * 0.1]);
                let pname = l.words.first().map(|x| x.as_str()).unwrap_or("-");
                let mut up = if pname == "-" { None } else { Some(s.find(pname, sd, l.no)) };
                for i in 0..n {
                    let name = format!("{}{}{}", l.base(), if n > 1 { (i + 1).to_string() } else { String::new() }, tag);
                    let u = if n > 1 { i as f32 / (n - 1) as f32 } else { 0.0 };
                    let g = |v: &[f32]| {
                        let x = u * (v.len() - 1) as f32;
                        let k = (x as usize).min(v.len().max(2) - 2);
                        if v.len() == 1 {
                            v[0]
                        } else {
                            v[k] + (v[k + 1] - v[k]) * (x - k as f32)
                        }
                    };
                    let (pi, sp) = (g(&d) * 0.017453292, g(&splay) * 0.017453292);
                    let a = V(pi.cos() * sp.cos(), sp.sin() * if sd < 0.0 { -1.0 } else { 1.0 }, pi.sin() * sp.cos()).unit();
                    let fl = if i == 0 { from.clone() } else { None };
                    let place = match (up, &fl) {
                        (None, f) => {
                            let f = f.clone().unwrap_or(vec![0.0, 0.0, 1.0]);
                            V(f[0], f[1], f[2])
                        }
                        (Some(k), Some(f)) => V(
                            f[0] * s.b[k].len,
                            f.get(1).copied().unwrap_or(0.0),
                            f.get(2).copied().unwrap_or(0.0) * if s.b[k].side == 0.0 && sd < 0.0 { -1.0 } else { 1.0 },
                        ),
                        (Some(k), None) => V(s.b[k].len, 0.0, 0.0),
                    };
                    let place = match (if i == 0 { l.list("place") } else { None }, up) {
                        (Some(q), Some(k)) => {
                            let q = V(q[0], q[1] * if sd < 0.0 { -1.0 } else { 1.0 }, q[2]);
                            s.b[k].rest.local(q - s.b[k].rest.p)
                        }
                        (Some(q), None) => V(q[0], q[1], q[2]),
                        _ => place,
                    };
                    let p = match up {
                        None => place,
                        Some(k) => s.b[k].rest.at(place.0, place.1, place.2),
                    };
                    let f = if let Some(v) = l.list("front") {
                        V(v[0], v[1] * if sd < 0.0 { -1.0 } else { 1.0 }, v[2])
                    } else if sd != 0.0 {
                        V(1.0, 0.0, 0.0)
                    } else {
                        let left = V(-a.2, 0.0, a.0);
                        let same = match up {
                            Some(k) if s.b[k].up.is_some() && s.b[k].side == 0.0 => {
                                let q = &s.b[k].rest;
                                q.f.dot(V(-q.a.2, 0.0, q.a.0)) > 0.0
                            }
                            _ => left.2 >= 0.0,
                        };
                        if same {
                            left
                        } else {
                            -left
                        }
                    };
                    let f = (f - a * f.dot(a)).unit();
                    let mut o = a.cross(f);
                    let want = if sd != 0.0 { sd } else { 1.0 };
                    if o.1 * want < 0.0 || (o.1 == 0.0 && o.2 < 0.0) {
                        o = -o;
                    }
                    let k = s.b.len();
                    s.by.insert(name.clone(), k);
                    s.b.push(Bone {
                        name,
                        up,
                        len,
                        from: place,
                        rest: Fr { p, a, f, o },
                        range: [
                            [rg[0], rg[1]],
                            [rg.get(2).copied().unwrap_or(-8.0), rg.get(3).copied().unwrap_or(8.0)],
                            [rg.get(4).copied().unwrap_or(-8.0), rg.get(5).copied().unwrap_or(8.0)],
                        ],
                        side: sd,
                        r: [r[0], *r.last().expect("every supplied bone radius has at least one value")],
                    });
                    up = Some(k);
                }
            }
        }
        s
    }
    pub fn find(&self, name: &str, side: f32, no: usize) -> usize {
        let n = name.trim_end_matches('~');
        let tag = if side < 0.0 { ".r" } else { ".l" };
        *self
            .by
            .get(&format!("{n}{tag}"))
            .or_else(|| self.by.get(n))
            .expect("the embedded skeleton declares its parent bones first")
    }
    pub fn get(&self, name: &str) -> usize {
        *self.by.get(name).expect("the deer skeleton contains each named attachment")
    }
    pub fn rest(&self) -> Vec<Fr> {
        self.b.iter().map(|b| b.rest).collect()
    }
    pub fn still(&self) -> Pose {
        Pose { turn: vec![V::default(); self.b.len()], root: V::default(), tilt: V::default(), tone: vec![0.0; self.b.len()] }
    }
    pub fn pose(&self, p: &Pose) -> Vec<Fr> {
        let mut o: Vec<Fr> = Vec::with_capacity(self.b.len());
        for (i, b) in self.b.iter().enumerate() {
            let t = p.turn[i];
            let c = |k: usize, x: f32| x.max(b.range[k][0]).min(b.range[k][1]);
            let t = V(c(0, t.0), c(1, t.1), c(2, t.2));
            let base = match b.up {
                None => {
                    let mut r = b.rest;
                    r.p += p.root;
                    r.turned(p.tilt, 0.0)
                }
                Some(k) => {
                    let (q, h) = (&self.b[k].rest, &o[k]);
                    let m = |v: V| h.dir(q.local(v));
                    Fr { p: h.at(b.from.0, b.from.1, b.from.2), a: m(b.rest.a), f: m(b.rest.f), o: m(b.rest.o) }
                }
            };
            o.push(base.turned(t, b.side));
        }
        o
    }
    pub fn follow(&self, base: &Pose, chains: &[(Vec<usize>, Vec<V>)]) -> Vec<Fr> {
        self.follow_from(self.pose(base), chains)
    }
    pub fn follow_from(&self, start: Vec<Fr>, chains: &[(Vec<usize>, Vec<V>)]) -> Vec<Fr> {
        let s0 = start.clone();
        let mut o = start;
        let mut set = vec![false; self.b.len()];
        let mut want: HashMap<usize, (V, V)> = HashMap::new();
        for (b, p) in chains {
            for (k, &i) in b.iter().enumerate() {
                want.insert(i, (p[k], p[k + 1]));
            }
        }
        for i in 0..self.b.len() {
            if let Some(k) = self.b[i].up {
                if set[k] {
                    let (q, h, c) = (s0[k], o[k], s0[i]);
                    let m = |v: V| h.dir(q.local(v));
                    o[i] = Fr { p: h.p + m(c.p - q.p), a: m(c.a), f: m(c.f), o: m(c.o) };
                    set[i] = true;
                }
            }
            if let Some(&(p, q)) = want.get(&i) {
                let a = (q - p).unit();
                let r = o[i];
                let ax = r.a.cross(a);
                let s = ax.len();
                let g = |v: V| if s < 1e-6 { v } else { turn(v, ax.unit(), s.atan2(r.a.dot(a)) * 57.29578) };
                o[i] = Fr { p, a, f: g(r.f), o: g(r.o) };
                set[i] = true;
            }
        }
        o
    }
}
