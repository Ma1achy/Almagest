use crate::{bones::*, m::*, record::Line};
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Kind {
    Bone,
    Muscle,
    Sheet,
    Fat,
    Organ,
    Cut,
}

#[derive(Clone, Copy, Debug)]
pub struct Tie {
    pub b: usize,
    pub t: f32,
    pub f: f32,
    pub o: f32,
}
impl Tie {
    pub fn at(&self, s: &Bones, fr: &[Fr]) -> V {
        fr[self.b].at(self.t * s.b[self.b].len, self.f, self.o)
    }
}
#[derive(Clone, Debug)]
pub struct Part {
    pub name: String,
    pub kind: Kind,
    pub side: f32,
    pub ties: Vec<Tie>,
    pub way: Way,
    pub k: f32,
    pub rest_len: f32,
    pub lie: Vec<usize>,
    pub hold: [f32; 2],
    pub vol: f32,
}
#[derive(Clone, Debug)]
pub enum Way {
    Loft(Vec<[f32; 5]>),
    Muscle { w: Vec<f32>, roll: Vec<f32>, t: f32, belly: f32, tend: [f32; 2], flat: f32 },
    Knob([f32; 3]),
}
#[derive(Clone, Copy, Debug)]
pub struct Sec {
    pub c: V,
    pub t: V,
    pub u: V,
    pub s: V,
    pub up: f32,
    pub dn: f32,
    pub w: f32,
    pub eu: f32,
    pub ed: f32,
    pub bend: f32,
    pub b: (usize, usize, f32),
}
#[derive(Clone, Debug)]
pub struct Tube {
    pub part: usize,
    pub kind: Kind,
    pub sec: Vec<Sec>,
    pub step: f32,
    pub k: f32,
    pub lo: V,
    pub hi: V,
    pub ball: Option<(V, V, V, V, [f32; 3])>,
}
#[inline(always)]
fn oval(x: f32, z: f32, a: f32, w: f32, r: f32, ra: f32, e: f32) -> f32 {
    let (x, z, a) = (x.abs() / w, z.abs() / r, a.abs() / ra);
    if e == 2.0 {
        let g = (x * x + z * z + a * a).sqrt();
        let l = ((x / w) * (x / w) + (z / r) * (z / r) + (a / ra) * (a / ra)).sqrt();
        if g < 1e-5 {
            return -w.min(r);
        }
        return (g - 1.0) * g / l;
    }
    let (px, pz) = (x.max(1e-6).powf(e), z.max(1e-6).powf(e));
    let h = px + pz;
    let q = h.powf(1.0 / e);
    let g = (q * q + a * a).sqrt();
    if g < 1e-4 {
        return -w.min(r);
    }
    let m = q / h.max(1e-12);
    let (dx, dz) = (px / x.max(1e-6) * m / w, pz / z.max(1e-6) * m / r);
    let l = ((dx * dx + dz * dz) * (q / g) * (q / g) + (a / ra / g) * (a / ra / g)).sqrt();
    (g - 1.0) / l.max(1e-9)
}
impl Tube {
    pub fn rise(&self, p: V) -> f32 {
        let (_, s) = self.dist(p);
        let i = (s as usize).min(self.sec.len() - 2);
        let u = s - i as f32;
        let (a, b) = (&self.sec[i], &self.sec[i + 1]);
        let l = |x: f32, y: f32| x + (y - x) * u;
        let q = p - mix(a.c, b.c, u);
        let (x, z, y) = (
            q.dot(mix(a.s, b.s, u)),
            q.dot(mix(a.u, b.u, u)),
            0.0f32
                .max((self.sec[0].c - p).dot(self.sec[0].t))
                .max((p - self.sec[self.sec.len() - 1].c).dot(self.sec[self.sec.len() - 1].t)),
        );
        let w = l(a.w, b.w);
        let x = x.abs() / w.max(1e-4);
        if x > 1.0 || z < -0.05 || z > 0.09 {
            return 0.0;
        }
        let over = smooth(0.02, 0.0, y.abs());
        2.0 * l(a.up, b.up) * smooth(1.0, 0.25, x) * over * smooth(-0.05, -0.02, z) * smooth(0.09, 0.05, z)
    }
    pub fn dist(&self, p: V) -> (f32, f32) {
        if let Some((c, a, f, o, r)) = self.ball {
            let q = p - c;
            return (oval(q.dot(o), q.dot(f), q.dot(a), r[2], r[1], r[0], 2.0), 0.0);
        }
        let n = self.sec.len();
        let mut c = [(0f32, 0f32); 160];
        let mut best = f32::MAX;
        for i in 0..n - 1 {
            let (a, b) = (self.sec[i].c, self.sec[i + 1].c);
            let e = b - a;
            let t = sat((p - a).dot(e) / e.dot(e).max(1e-12));
            let q = p - a - e * t;
            let d = q.dot(q);
            c[i] = (d, i as f32 + t);
            best = best.min(d);
        }
        let iv = 1.0 / (1.1 * self.step * self.step + 0.025 * best);
        let (mut ws, mut sw) = (0f32, 0f32);
        for x in &c[..n - 1] {
            let g = (x.0 - best) * iv;
            if g < 7.0 {
                let w = 1.0 - g * (1.0 / 7.0);
                let w = w * w;
                let w = w * w;
                let w = w * w;
                ws += w * x.1;
                sw += w;
            }
        }
        let s0 = ws / sw;
        let at = (s0 as usize).min(n - 2);
        let u = s0 - at as f32;
        let over = (self.sec[0].c - p).dot(self.sec[0].t).max((p - self.sec[n - 1].c).dot(self.sec[n - 1].t)).max(0.0);
        let (a, b) = (&self.sec[at], &self.sec[at + 1]);
        let l = |x: f32, y: f32| x + (y - x) * u;
        let c = mix(a.c, b.c, u);
        let q = p - c;
        let t = mix(a.t, b.t, u).unit();
        let up = mix(a.u, b.u, u);
        let s = mix(a.s, b.s, u);
        let q = q - t * q.dot(t);
        let (x, z) = (q.dot(s) / s.len().max(1e-6), q.dot(up) / up.len().max(1e-6));
        let lim = l(a.w, b.w) * 1.4;
        let z = z + l(a.bend, b.bend) * x.abs().min(lim) * x.abs().min(lim);
        let r = if z >= 0.0 { l(a.up, b.up) } else { l(a.dn, b.dn) };
        let e = if z >= 0.0 { l(a.eu, b.eu) } else { l(a.ed, b.ed) };
        let w = l(a.w, b.w);
        let cap = (w.min(r)).max(1e-4);
        (oval(x, z, over, w, r, cap, e), at as f32 + u)
    }
}
fn tie(s: &Bones, w: &[String], side: f32, no: usize) -> Tie {
    let b = s.find(&w[0], side, no);
    let g = |i: usize| w.get(i).map(|x| x.parse::<f32>().expect("body ties use numeric offsets")).unwrap_or(0.0);
    let m = if s.b[b].side == 0.0 && side < 0.0 { -1.0 } else { 1.0 };
    Tie { b, t: g(1), f: g(2), o: g(3) * m }
}
pub fn tie_of(s: &Bones, w: &[String], side: f32, no: usize) -> Tie {
    tie(s, w, side, no)
}
pub fn ties(s: &Bones, w: &[String], side: f32, no: usize) -> Vec<Tie> {
    w.split(|x| x == ":").map(|g| tie(s, g, side, no)).collect()
}
fn spline(p: &[V], i: usize, u: f32) -> V {
    let n = p.len();
    let g = |k: i32| p[k.max(0).min(n as i32 - 1) as usize];
    let i = i as i32;
    let (a, b, c, d) = (g(i - 1), g(i), g(i + 1), g(i + 2));
    let (m0, m1) = ((c - a) * 0.5, (d - b) * 0.5);
    let (u2, u3) = (u * u, u * u * u);
    b * (2.0 * u3 - 3.0 * u2 + 1.0) + m0 * (u3 - 2.0 * u2 + u) + c * (3.0 * u2 - 2.0 * u3) + m1 * (u3 - u2)
}
fn num(v: &[f32], x: f32) -> f32 {
    let x = x.max(0.0).min(v.len() as f32 - 1.0);
    let i = (x as usize).min(v.len().max(2) - 2);
    if v.len() == 1 {
        return v[0];
    }
    let t = x - i as f32;
    let g = |k: i32| v[k.max(0).min(v.len() as i32 - 1) as usize];
    let i = i as i32;
    let (a, b, c, d) = (g(i - 1), g(i), g(i + 1), g(i + 2));
    let (m0, m1) = ((c - a) * 0.5, (d - b) * 0.5);
    let (u2, u3) = (t * t, t * t * t);
    let y = b * (2.0 * u3 - 3.0 * u2 + 1.0) + m0 * (u3 - 2.0 * u2 + t) + c * (3.0 * u2 - 2.0 * u3) + m1 * (u3 - u2);
    y.max(0.5 * b.min(c))
}
impl Part {
    pub fn read(s: &Bones, lines: &[Line]) -> Vec<Part> {
        let mut o = vec![];
        let rest = s.rest();
        for l in lines {
            if l.num("on").map(|x| x < 0.5).unwrap_or(false) {
                continue;
            }
            let kind = match l.kind.as_str() {
                "muscle" => Kind::Muscle,
                "sheet" => Kind::Sheet,
                "groove" | "cut" => Kind::Cut,
                "knob" => Kind::Bone,
                "ball" => Kind::Organ,
                "loft" => match l.text("kind").unwrap_or("organ") {
                    "bone" => Kind::Bone,
                    "fat" => Kind::Fat,
                    "cut" => Kind::Cut,
                    _ => Kind::Organ,
                },
                "bone" | "chain" => Kind::Bone,
                _ => continue,
            };
            let sides: &[f32] = if l.pair() { &[1.0, -1.0] } else { &[0.0] };
            for &sd in sides {
                let tag = if sd > 0.0 {
                    ".l"
                } else if sd < 0.0 {
                    ".r"
                } else {
                    ""
                };
                let name = format!("{}{}", l.base(), tag);
                let (ties, way) = match l.kind.as_str() {
                    "bone" | "chain" => {
                        let n = l.or("n", 1.0) as usize;
                        if l.opt.get("r").is_none() || l.num("hide").is_some() {
                            continue;
                        }
                        for i in 0..n {
                            let b = s.get(&format!(
                                "{}{}{}",
                                l.base(),
                                if l.kind == "chain" && n > 1 { (i + 1).to_string() } else { String::new() },
                                tag
                            ));
                            let r = l.list("r").expect("the guard requires a radius field");
                            let (r0, r1) = (r[0], *r.last().expect("split always gives a first radius"));
                            let mid = r
                                .get(if r.len() > 2 { 1 } else { 0 })
                                .copied()
                                .expect("the middle index is chosen within the radius list")
                                * if r.len() > 2 { 1.0 } else { 0.78 };
                            let k = |t: f32, r: f32| (Tie { b, t, f: 0.0, o: 0.0 }, [r, r, r, 2.0, 2.0]);
                            let v = [
                                k(0.02, r0),
                                k(0.18, r0 * 0.4 + mid * 0.6),
                                k(0.5, mid),
                                k(0.82, r1 * 0.4 + mid * 0.6),
                                k(0.98, r1),
                            ];
                            o.push(Part {
                                name: s.b[b].name.clone(),
                                kind,
                                side: sd,
                                ties: v.iter().map(|x| x.0).collect(),
                                way: Way::Loft(v.iter().map(|x| x.1).collect()),
                                k: l.or("k", 0.25 * mid),
                                rest_len: 0.0,
                                lie: vec![],
                                hold: [0.0, 1.0],
                                vol: 0.0,
                            });
                        }
                        continue;
                    }
                    "loft" | "cut" => {
                        let v: Vec<(Tie, [f32; 5])> = l
                            .sub
                            .iter()
                            .map(|q| {
                                let b = s.find(&q.name, sd, q.no);
                                let g = |i: usize, d: f32| {
                                    q.words
                                        .get(i)
                                        .map(|x| x.parse::<f32>().expect("loft sections store numeric offsets"))
                                        .unwrap_or(d)
                                };
                                let m = if s.b[b].side == 0.0 && sd < 0.0 { -1.0 } else { 1.0 };
                                (
                                    Tie { b, t: g(0, 0.0), f: q.or("f", 0.0), o: q.or("o", 0.0) * m },
                                    [g(1, 0.01), g(2, 0.01), g(3, 0.01), g(4, 2.0), g(5, g(4, 2.0))],
                                )
                            })
                            .collect();
                        (v.iter().map(|x| x.0).collect(), Way::Loft(v.iter().map(|x| x.1).collect()))
                    }
                    "knob" | "ball" => {
                        let r = l.list("r").unwrap_or(vec![0.02]);
                        (
                            vec![tie(s, &l.words, sd, l.no)],
                            Way::Knob([r[0], r.get(1).copied().unwrap_or(r[0]), r.get(2).copied().unwrap_or(r[0])]),
                        )
                    }
                    _ => {
                        let t = ties(s, &l.words, sd, l.no);
                        let w = l.list("w").unwrap_or(vec![0.02]);
                        let te = l.list("tend").unwrap_or(vec![0.06, 0.12]);
                        (
                            t,
                            Way::Muscle {
                                w,
                                roll: l.list("roll").unwrap_or(vec![0.0]),
                                t: l.or("t", 0.01),
                                belly: l.or("belly", 0.45),
                                tend: [te[0], *te.last().expect("the tendon list has its first value")],
                                flat: l.or("e", 2.0),
                            },
                        )
                    }
                };
                let k = l.or(
                    "k",
                    match kind {
                        Kind::Bone => 0.012,
                        Kind::Muscle | Kind::Sheet => 0.010,
                        _ => 0.02,
                    },
                );
                let mut p = Part { name, kind, side: sd, ties, way, k, rest_len: 0.0, lie: vec![], hold: [0.0, 1.0], vol: 0.0 };
                p.rest_len = p.length(s, &rest);
                let t = p.tube(s, &rest, 0, 0.0, &[]);
                p.vol = volume(&t);
                if let Some(v) = l.list("hold") {
                    p.hold = [v[0], v[1]];
                }
                o.push(p);
            }
        }
        for l in lines {
            if let Some(v) = l.opt.get("lie") {
                let ids: Vec<usize> = o
                    .iter()
                    .enumerate()
                    .filter(|(_, p)| v.iter().any(|x| p.name == *x || p.name.trim_end_matches(".l").trim_end_matches(".r") == x))
                    .map(|(i, _)| i)
                    .collect();
                assert!(!ids.is_empty(), "line {}: nothing named {:?}", l.no, v);
                for i in 0..o.len() {
                    let n = o[i].name.trim_end_matches(".l").trim_end_matches(".r").to_string();
                    if n == l.base() && o[i].kind != Kind::Bone {
                        let sd = o[i].side;
                        o[i].lie = ids.iter().copied().filter(|&k| k != i && (o[k].side == 0.0 || o[k].side == sd)).collect();
                    }
                }
            }
        }
        o
    }
}
include!("tube.rs");
pub fn step_of(s: &[Sec]) -> f32 {
    (s.windows(2).map(|w| (w[1].c - w[0].c).len()).sum::<f32>() / (s.len() as f32 - 1.0)).max(1e-4)
}
pub fn volume(t: &Tube) -> f32 {
    if let Some(b) = &t.ball {
        return 4.18879 * b.4[0] * b.4[1] * b.4[2];
    }
    t.sec
        .windows(2)
        .map(|w| {
            let a = |s: &Sec| {
                let k = |e: f32| 4.0 - 0.8584 * (2.0 / e).powf(1.6);
                0.5 * s.w * (s.up * k(s.eu) + s.dn * k(s.ed))
            };
            (w[1].c - w[0].c).len() * 0.5 * (a(&w[0]) + a(&w[1]))
        })
        .sum()
}
#[derive(Clone, Debug)]
pub struct Push {
    pub name: String,
    pub at: Tie,
    pub r: [f32; 3],
    pub amp: f32,
    pub fat: bool,
    pub side: f32,
}
impl Push {
    pub fn read(s: &Bones, lines: &[Line]) -> Vec<Push> {
        let mut o = vec![];
        for l in lines.iter().filter(|l| l.kind == "dent" || l.kind == "swell" || l.kind == "pad") {
            let sides: &[f32] = if l.pair() { &[1.0, -1.0] } else { &[0.0] };
            for &sd in sides {
                let r = l.list("r").unwrap_or(vec![0.03]);
                let a = l.or("amp", 0.005);
                o.push(Push {
                    name: l.base().into(),
                    at: tie(s, &l.words, sd, l.no),
                    r: [r[0], r.get(1).copied().unwrap_or(r[0]), r.get(2).copied().unwrap_or(r[0])],
                    amp: if l.kind == "dent" { -a } else { a },
                    fat: l.kind == "pad",
                    side: sd,
                });
            }
        }
        o
    }
}
#[derive(Clone, Copy, Debug)]
pub struct PushAt {
    pub c: V,
    pub a: V,
    pub f: V,
    pub o: V,
    pub r: [f32; 3],
    pub amp: f32,
}
#[derive(Clone, Copy, Debug)]
pub struct EyeAt {
    pub c: V,
    pub look: V,
    pub up: V,
    pub side: V,
    pub r: f32,
    pub w: f32,
    pub hu: f32,
    pub hd: f32,
    pub lid: f32,
}
#[inline(always)]
pub fn smin(a: f32, b: f32, k: f32) -> f32 {
    if k <= 0.0 {
        return a.min(b);
    }
    let h = (k - (a - b).abs()).max(0.0) / k;
    a.min(b) - h * h * k * 0.25
}
pub struct Field {
    pub unit: f32,
    pub tubes: Vec<Tube>,
    pub push: Vec<PushAt>,
    pub eyes: Vec<EyeAt>,
    pub fat: f32,
    lo: V,
    h: f32,
    n: [usize; 3],
    cell: Vec<(u32, u32)>,
    item: Vec<u16>,
    pcell: Vec<(u32, u32)>,
    pitem: Vec<u16>,
    pub reach: f32,
}
impl Field {
    pub fn new(tubes: Vec<Tube>, push: Vec<PushAt>, eyes: Vec<EyeAt>, fat: f32, unit: f32) -> Field {
        let reach = 0.07 * unit;
        let h = 0.05 * unit;
        let (mut lo, mut hi) = (V::all(1e9), V::all(-1e9));
        for t in &tubes {
            lo = lo.min(t.lo);
            hi = hi.max(t.hi);
        }
        let lo = lo - V::all(reach);
        let s = hi + V::all(reach) - lo;
        let n = [(s.0 / h) as usize + 1, (s.1 / h) as usize + 1, (s.2 / h) as usize + 1];
        let mid = |i: usize| lo + V((i % n[0]) as f32 + 0.5, (i / n[0] % n[1]) as f32 + 0.5, (i / n[0] / n[1]) as f32 + 0.5) * h;
        let far = 0.87 * h;
        let near: Vec<(Vec<u16>, Vec<u16>)> = crate::par(n[0] * n[1] * n[2], |i| {
            let c = mid(i);
            let mut l: Vec<(f32, u16)> = tubes
                .iter()
                .enumerate()
                .filter_map(|(k, t)| {
                    let d = (t.lo - c).max(c - t.hi).max(V::default()).len();
                    if d >= far + reach {
                        return None;
                    }
                    let x = t.dist(c).0;
                    if 0.55 * x < far + reach {
                        Some((x, k as u16))
                    } else {
                        None
                    }
                })
                .collect();
            l.sort_by(|a, b| a.0.total_cmp(&b.0));
            let a: Vec<u16> = l.into_iter().map(|x| x.1).collect();
            let b = push
                .iter()
                .enumerate()
                .filter(|(_, p)| (c - p.c).len() < far + 2.6 * p.r[0].max(p.r[1]).max(p.r[2]))
                .map(|(k, _)| k as u16)
                .collect();
            (a, b)
        });
        let (mut cell, mut item, mut pcell, mut pitem) = (vec![], vec![], vec![], vec![]);
        for (a, b) in near {
            cell.push((item.len() as u32, a.len() as u32));
            item.extend(a);
            pcell.push((pitem.len() as u32, b.len() as u32));
            pitem.extend(b);
        }
        Field { unit, tubes, push, eyes, fat, lo, h, n, cell, item, pcell, pitem, reach }
    }
    fn slot(&self, p: V) -> Option<usize> {
        let q = (p - self.lo) * (1.0 / self.h);
        if q.0 < 0.0 || q.1 < 0.0 || q.2 < 0.0 {
            return None;
        }
        let (i, j, k) = (q.0 as usize, q.1 as usize, q.2 as usize);
        if i >= self.n[0] || j >= self.n[1] || k >= self.n[2] {
            return None;
        }
        Some((k * self.n[1] + j) * self.n[0] + i)
    }
    pub fn near(&self, p: V) -> &[u16] {
        match self.slot(p) {
            Some(c) => {
                let (a, n) = self.cell[c];
                &self.item[a as usize..(a + n) as usize]
            }
            None => &[],
        }
    }
    pub fn at(&self, p: V) -> f32 {
        let mut d = self.reach;
        let mut cut = [(0f32, 0f32); 24];
        let mut nc = 0;
        let mut rise = 0.0;
        for &i in self.near(p) {
            let t = &self.tubes[i as usize];
            if t.kind == Kind::Sheet {
                rise += t.rise(p);
                continue;
            }
            let b = (t.lo - p).max(p - t.hi).max(V::default()).len();
            if b > d.max(0.0) + t.k {
                continue;
            }
            let x = t.dist(p).0;
            if t.kind == Kind::Cut {
                if nc < 24 {
                    cut[nc] = (x, t.k);
                    nc += 1;
                }
            } else {
                d = smin(d, x, t.k);
            }
        }
        if let Some(c) = self.slot(p) {
            d -= self.fat + rise;
            let (a, n) = self.pcell[c];
            for &i in &self.pitem[a as usize..(a + n) as usize] {
                let g = &self.push[i as usize];
                let q = p - g.c;
                let (x, y, z) = (q.dot(g.a) / g.r[0], q.dot(g.f) / g.r[1], q.dot(g.o) / g.r[2]);
                let e = x * x + y * y + z * z;
                if e < 6.5 {
                    d -= g.amp * (-e).exp();
                }
            }
        }
        for i in 0..nc {
            d = -smin(-d, cut[i].0, cut[i].1);
        }
        for e in &self.eyes {
            let q = p - e.c;
            let l = q.len();
            if l < e.r * 2.2 {
                d = smin(d, l - e.r - e.lid, e.r * 0.55);
                let (x, y, z) = (q.dot(e.side) / e.w, q.dot(e.up), q.dot(e.look));
                if z > 0.0 {
                    let hh = if y > 0.0 { e.hu } else { e.hd } * (1.0 - x * x).max(0.0).powf(0.62);
                    let open = if x.abs() < 1.0 { y.abs() - hh } else { ((x.abs() - 1.0) * e.w).hypot(y) }
                        + 1.6 * (0.30 * e.r - z).max(0.0);
                    d = -smin(-d, open, e.lid * 0.8);
                }
            }
        }
        d
    }
    pub fn grad(&self, p: V, e: f32) -> V {
        let (a, b, c, d) = (V(1.0, -1.0, -1.0), V(-1.0, -1.0, 1.0), V(-1.0, 1.0, -1.0), V(1.0, 1.0, 1.0));
        (a * self.at(p + a * e) + b * self.at(p + b * e) + c * self.at(p + c * e) + d * self.at(p + d * e)).unit()
    }
    pub fn owners(&self, p: V, soft: f32) -> (Vec<(usize, f32)>, usize, f32) {
        let mut v: Vec<(usize, f32)> = vec![];
        let (mut best, mut part, mut along) = (f32::MAX, 0, 0.0);
        let l: Vec<(f32, usize, f32)> = self
            .near(p)
            .iter()
            .filter(|&&i| {
                self.tubes[i as usize].kind != Kind::Cut
                    && (self.tubes[i as usize].kind != Kind::Sheet || self.tubes[i as usize].rise(p) > 0.0005)
            })
            .map(|&i| {
                let (d, s) = self.tubes[i as usize].dist(p);
                (d, i as usize, s)
            })
            .collect();
        for &(d, i, s) in &l {
            if d < best {
                best = d;
                part = i;
                along = s;
            }
        }
        for &(d, i, s) in &l {
            let w = (-(d - best) / soft).exp();
            if w < 0.01 {
                continue;
            }
            let t = &self.tubes[i];
            let k = (s as usize).min(t.sec.len() - 1);
            let (a, b, u) = t.sec[k].b;
            for (b, w) in [(a, w * (1.0 - u)), (b, w * u)] {
                if w <= 0.0 {
                    continue;
                }
                if let Some(x) = v.iter_mut().find(|x| x.0 == b) {
                    x.1 += w;
                } else {
                    v.push((b, w));
                }
            }
        }
        (v, part, along)
    }
}
