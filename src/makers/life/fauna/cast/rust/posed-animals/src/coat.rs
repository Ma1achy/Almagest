use ::body::{body::*, bones::*, flesh::Tie, vector::*, par, parts::*, record::*};

pub const KEYS: [&str; 24] = [
    "len",
    "thick",
    "dense",
    "wool",
    "wooldense",
    "lift",
    "curl",
    "clump",
    "eu0",
    "eu1",
    "eu2",
    "eu3",
    "ph0",
    "ph1",
    "ph2",
    "ph3",
    "white",
    "bare",
    "hide-r",
    "hide-g",
    "hide-b",
    "sag",
    "mud",
    "vary",
];
pub type Paint = [f32; 24];
pub fn key(k: &str) -> usize {
    KEYS.iter().position(|x| *x == k).expect("bundled coats name registered paint channels")
}
pub struct Coat {
    pub base: Paint,
    pub lines: Vec<Line>,
    pub pith: f32,
    pub murk: f32,
    pub along: f32,
    pub round: f32,
}
fn sets(l: &Line) -> Vec<(usize, f32)> {
    let mut o = vec![];
    for (k, v) in &l.opt {
        match k.as_str() {
            "eu" | "ph" => {
                for i in 0..4 {
                    let x = i as f32 / 3.0 * (v.len() - 1) as f32;
                    let a = (x as usize).min(v.len().max(2) - 2);
                    let g = |i: usize| v[i.min(v.len() - 1)].parse::<f32>().expect("bundled coats give numeric pigment values");
                    o.push((key(&format!("{k}{i}")), g(a) + (g(a + 1) - g(a)) * (x - a as f32)));
                }
            }
            "hide" => {
                for (i, c) in ["r", "g", "b"].iter().enumerate() {
                    o.push((key(&format!("hide-{c}")), v[i].parse().expect("bundled coats give numeric pigment values")));
                }
            }
            "r" | "soft" | "rough" | "on" | "edge" | "turn" | "s" => {}
            _ => o.push((key(k), v[0].parse().expect("bundled coats give numeric pigment values"))),
        }
    }
    o
}
impl Coat {
    pub fn read(text: &str, who: &Who) -> Coat {
        let lines = fit(&parse(text, &|_| String::new()), who);
        let mut base = [0.0; 24];
        for l in lines.iter().filter(|l| l.kind == "all") {
            for (i, v) in sets(l) {
                base[i] = v;
            }
        }
        let c = lines.iter().find(|l| l.kind == "coat");
        let g = |k: &str, d: f32| c.map(|c| c.or(k, d)).unwrap_or(d);
        Coat { base, pith: g("pith", 0.5), murk: g("murk", 2.0), along: g("along", 0.28), round: g("round", 0.35), lines }
    }
    pub fn paint(&self, b: &Body, s: &Skin) -> Vec<Paint> {
        let rest = b.bones.rest();
        let mut o = vec![self.base; s.m.p.len()];
        for l in &self.lines {
            let set = if l.kind == "area" || l.kind == "spot" { sets(l) } else { vec![] };
            match l.kind.as_str() {
                "area" => {
                    let hit: Vec<bool> = b
                        .bones
                        .b
                        .iter()
                        .map(|x| matches(&l.name, x.name.trim_end_matches(".l").trim_end_matches(".r")))
                        .collect();
                    assert!(hit.iter().any(|x| *x), "coat line {}: no bone {}", l.no, l.name);
                    let v = par(o.len(), |i| {
                        let w: f32 = s.b.w[i].iter().map(|&(k, w)| if hit[k as usize] { w } else { 0.0 }).sum();
                        let mut p = o[i];
                        for &(k, x) in &set {
                            p[k] += (x - p[k]) * w;
                        }
                        p
                    });
                    o = v;
                }
                "spot" => {
                    let on = l.or("on", 1.0);
                    if on <= 0.0 {
                        continue;
                    }
                    let sides: Vec<f32> = if l.pair() { vec![1.0, -1.0] } else { vec![0.0] };
                    for sd in sides {
                        let t: Vec<Tie> = ::body::flesh::ties(&b.bones, &l.words, sd, l.no);
                        let c: Vec<V> = t.iter().map(|t| t.at(&b.bones, &rest)).collect();
                        let r = l.list("r").unwrap_or(vec![0.05]);
                        let soft = l.or("soft", 0.35);
                        let rough = l.or("rough", 0.25);
                        let v = par(o.len(), |i| {
                            let p = s.m.p[i];
                            let mut best = 9.0f32;
                            if c.len() == 1 {
                                best = (p - c[0]).len() / r[0];
                            }
                            for (k, w) in c.windows(2).enumerate() {
                                let e = w[1] - w[0];
                                let u = sat((p - w[0]).dot(e) / e.dot(e).max(1e-12));
                                let q = (k as f32 + u) / (c.len() - 1) as f32 * (r.len() - 1) as f32;
                                let j = (q as usize).min(r.len().max(2) - 2);
                                let rr = if r.len() == 1 { r[0] } else { r[j] + (r[j + 1] - r[j]) * (q - j as f32) };
                                best = best.min((p - w[0] - e * u).len() / rr);
                            }
                            if best > 2.5 {
                                return o[i];
                            }
                            let n = V(l.no as f32 * 3.1, sd * 5.0 + b.who.seed as f32, 0.0);
                            let rm = r[0] / b.unit.max(0.1);
                            let _ = rm;
                            let e = best + rough * (0.6 * noise(p * (2.2 / r[0]) + n) + 0.4 * noise(p * (7.0 / r[0]) + n));
                            let w = on * smooth(1.0 + soft, 1.0 - soft, e);
                            let mut q = o[i];
                            for &(k, x) in &set {
                                q[k] += (x - q[k]) * w;
                            }
                            q
                        });
                        o = v;
                    }
                }
                _ => {}
            }
        }
        o
    }
}
pub struct Field {
    pub rest: Vec<V>,
    pub p: Vec<V>,
    pub n: Vec<V>,
    pub t: Vec<[u32; 3]>,
    pub flow: Vec<V>,
    pub paint: Vec<Paint>,
}
#[derive(Clone, Copy)]
pub struct Eye {
    pub at: V,
    pub look: V,
    pub tan: f32,
    pub w: f32,
    pub aspect: f32,
    pub even: f32,
}
impl Eye {
    pub fn px(&self, p: V) -> f32 {
        if self.even > 0.0 {
            return self.even;
        }
        (p - self.at).len() * 2.0 * self.tan / self.w
    }
    pub fn sees(&self, p: V, pad: f32) -> bool {
        if self.even > 0.0 {
            return true;
        }
        let f = self.look;
        let d = p - self.at;
        let z = d.dot(f);
        if z < 0.05 {
            return false;
        }
        let r = f.cross(V(0.0, 0.0, 1.0)).unit();
        let u = r.cross(f);
        d.dot(r).abs() < z * self.tan * pad + 0.15 && d.dot(u).abs() < z * self.tan * self.aspect * pad + 0.15
    }
}
#[derive(Clone, Copy)]
pub struct Strand {
    pub p: [V; 4],
    pub w: [f32; 2],
    pub a: [u8; 4],
    pub b: [u8; 4],
}
#[derive(Clone, Copy, Debug)]
pub struct State {
    pub wet: f32,
    pub mud: f32,
    pub dust: f32,
    pub fluff: f32,
    pub wind: V,
}
impl Default for State {
    fn default() -> State {
        State { wet: 0.0, mud: 0.0, dust: 0.0, fluff: 0.0, wind: V::default() }
    }
}
fn code(eu: [f32; 4], ph: [f32; 4], mud: [f32; 4]) -> ([u8; 4], [u8; 4]) {
    let mut a = [0u8; 4];
    let mut b = [0u8; 4];
    for k in 0..4 {
        a[k] = ((eu[k].max(0.0) / 8.0).sqrt() * 255.0).min(255.0) as u8;
        b[k] = (((ph[k].max(0.0) / 8.0).sqrt() * 15.0 + 0.5).min(15.0) as u8) << 4 | (mud[k].max(0.0).min(1.0) * 15.0) as u8;
    }
    (a, b)
}
pub fn strand(p: [V; 4], w: [f32; 2], eu: [f32; 4], ph: [f32; 4], mud: [f32; 4]) -> Strand {
    let (a, b) = code(eu, ph, mud);
    Strand { p, w, a, b }
}
fn hash(a: u32, b: u32) -> u64 {
    ((a as u64) << 32 | b as u64).wrapping_mul(0x9E3779B97F4A7C15)
}
fn tuft(p: V, s: f32, salt: f32) -> (V, f32) {
    let q = p * (1.0 / s);
    let c = V(q.0.floor(), q.1.floor(), q.2.floor());
    let mut b = (9.0f32, V::default(), 0.0);
    for i in -1..2 {
        for j in -1..2 {
            for k in -1..2 {
                let g = c + V(i as f32, j as f32, k as f32);
                let h = |z: f32| 0.5 + 0.5 * noise(V(g.0 * 0.713 + z, g.1 * 0.917 + salt, g.2 * 0.619 + z * 1.7));
                let m = g + V(h(0.3), h(3.7), h(7.1));
                let d = (m - q).dot(m - q);
                if d < b.0 {
                    b = (d, m, h(11.3));
                }
            }
        }
    }
    (b.1 * s, b.2)
}
pub fn grow(f: &Field, eye: &Eye, st: &State, seed: u64, budget: usize, min_px: f32) -> Vec<Strand> {
    let (kl, kt, kd, kw, kwd, kli, kc, kcl, kb, ks, km, kv) = (
        key("len"),
        key("thick"),
        key("dense"),
        key("wool"),
        key("wooldense"),
        key("lift"),
        key("curl"),
        key("clump"),
        key("bare"),
        key("sag"),
        key("mud"),
        key("vary"),
    );
    let (e0, p0) = (key("eu0"), key("ph0"));
    struct Plan {
        guard: f32,
        wool: f32,
        thin: f32,
        thinw: f32,
    }
    let plan = par(f.t.len(), |i| {
        let t = f.t[i];
        let g = |v: &Vec<V>, k: usize| v[t[k] as usize];
        let ar = (g(&f.rest, 1) - g(&f.rest, 0)).cross(g(&f.rest, 2) - g(&f.rest, 0)).len() * 0.5e6;
        let m = (g(&f.p, 0) + g(&f.p, 1) + g(&f.p, 2)) * (1.0 / 3.0);
        let n = (g(&f.n, 0) + g(&f.n, 1) + g(&f.n, 2)).unit();
        let mut p = [0f32; 24];
        for k in 0..3 {
            for (a, b) in p.iter_mut().zip(&f.paint[t[k] as usize]) {
                *a += b / 3.0;
            }
        }
        if p[kb] > 0.97 {
            return Plan { guard: 0.0, wool: 0.0, thin: 1.0, thinw: 1.0 };
        }
        let px = eye.px(m);
        let face = if eye.even > 0.0 { 1.0 } else { n.dot((eye.at - m).unit()) };
        let seen = eye.sees(m, 1.08);
        let mut lod = 1.0;
        if !seen {
            lod *= 3.0;
        }
        if face < -0.25 {
            lod *= 3.0;
        }
        let want = (min_px * px * lod).max(1e-6).min(0.05 * p[kl] * 1e-3 + 1e-4);
        let wr = p[kt] * 0.5e-6;
        let q = (wr / want).min(1.0);
        let ww = 11e-6f32;
        let qw = (ww / (want * 0.8)).min(1.0);
        let k = 1.0 - p[kb];
        Plan { guard: ar * p[kd] * q * k, wool: ar * p[kwd] * qw * k, thin: q, thinw: qw }
    });
    let total: f32 = plan.iter().map(|p| p.guard + p.wool).sum();
    let cut = (budget as f32 / total.max(1.0)).min(1.0);
    let out: Vec<Vec<Strand>> = par(f.t.len(), |i| {
        let mut o = vec![];
        let q = &plan[i];
        if q.guard + q.wool <= 0.0 {
            return o;
        }
        let t = f.t[i];
        let mut r = Rng::new(hash(i as u32, 7) ^ seed, 11);
        let (ng, nw) = (q.guard * cut, q.wool * cut);
        let count = |x: f32, r: &mut Rng| x as usize + ((x.fract()) > r.u()) as usize;
        let (ng, nw) = (count(ng, &mut r), count(nw, &mut r));
        let v = |a: &Vec<V>, k: usize| a[t[k] as usize];
        let (r0, r1, r2) = (v(&f.rest, 0), v(&f.rest, 1), v(&f.rest, 2));
        let (q0, q1, q2) = (v(&f.p, 0), v(&f.p, 1), v(&f.p, 2));
        let (a1, a2) = (r1 - r0, r2 - r0);
        let (g11, g12, g22) = (a1.dot(a1), a1.dot(a2), a2.dot(a2));
        let det = (g11 * g22 - g12 * g12).max(1e-20);
        let map = |d: V| {
            let (x, y) = (d.dot(a1), d.dot(a2));
            let (u, w) = ((g22 * x - g12 * y) / det, (g11 * y - g12 * x) / det);
            (q1 - q0) * u + (q2 - q0) * w
        };
        for j in 0..ng + nw {
            let wool = j >= ng;
            let (mut a, mut b) = (r.u(), r.u());
            if a + b > 1.0 {
                a = 1.0 - a;
                b = 1.0 - b;
            }
            let w = [1.0 - a - b, a, b];
            let mix3 = |z: &Vec<V>| v(z, 0) * w[0] + v(z, 1) * w[1] + v(z, 2) * w[2];
            let mut p = [0f32; 24];
            for k in 0..3 {
                for (x, y) in p.iter_mut().zip(&f.paint[t[k] as usize]) {
                    *x += y * w[k];
                }
            }
            if r.u() < p[kb] * 1.15 - 0.10 {
                continue;
            }
            let (root0, root, n) = (mix3(&f.rest), mix3(&f.p), mix3(&f.n).unit());
            let fl = map(mix3(&f.flow));
            let fl = (fl - n * fl.dot(n)).unit();
            let side = n.cross(fl);
            let g = |r: &mut Rng| r.u() + r.u() + r.u() - 1.5;
            let long = if wool { p[kw] } else { p[kl] } * 1e-3 * (1.0 + 0.30 * g(&mut r)).max(0.35);
            if long < 2e-4 {
                continue;
            }
            let wr = if wool { 11e-6 } else { p[kt] * 0.5e-6 } * (1.0 + 0.25 * g(&mut r));
            let thin = if wool { q.thinw } else { q.thin };
            let wide = wr / (thin * cut).max(1e-3);
            let wide = wide.min(0.16 * long + 2e-4);
            let wet = st.wet;
            let (tf, tr) = tuft(root0, (0.16 * p[kl] * 1e-3).max(0.0022) * (1.0 + 1.2 * wet), 1.0);
            let (tb, trb) = tuft(root0, (0.55 * p[kl] * 1e-3).max(0.008), 5.0);
            let ln = noise(root0 * 9.0 + V(seed as f32, 0.0, 0.0));
            let ln2 = noise(root0 * 45.0 + V(0.0, seed as f32, 0.0));
            let lift = (p[kli]
                * (1.0 + 0.35 * g(&mut r) + 0.35 * (tr - 0.5) + 0.35 * ln)
                * (1.0 - 0.6 * wet)
                * (1.0 + st.fluff)
                * if wool { 1.7 } else { 1.0 })
            .max(4.0)
            .min(88.0)
                * 0.017453292;
            let swerve =
                0.10 * g(&mut r) + 0.42 * (trb - 0.5) + 0.22 * (tr - 0.5) + 0.20 * ln + if wool { 1.1 * g(&mut r) } else { 0.0 };
            let clump = (p[kcl] + 0.55 * wet).min(0.96) * if wool { 0.7 } else { 1.0 };
            let pull = map(tf - root0);
            let pull = pull - n * pull.dot(n);
            let pull2 = map(tb - root0);
            let pull2 = pull2 - n * pull2.dot(n);
            let (sw, cw) = swerve.sin_cos();
            let along = fl * cw + side * sw;
            let wv = st.wind - n * st.wind.dot(n);
            let curl = p[kc] * if wool { 3.0 } else { 1.0 };
            let ph = 6.28 * r.u();
            let mut pt = [root; 4];
            let base = root - n * (0.02 * long).min(4e-4);
            pt[0] = base;
            let mut at = base;
            for k in 1..4 {
                let u = k as f32 / 3.0;
                let ang = lift * (1.55 - 1.05 * u);
                let d = along * ang.cos() + n * ang.sin();
                let mut d = d + wv * (0.018 * u * (long / 0.03).min(2.0));
                d.2 -= p[ks] * u * (long / 0.05).min(2.5) * 0.5;
                let d = d.unit();
                let bow = side * (curl * 0.30 * (ph + 5.0 * u).sin()) + n * (curl * 0.18 * (ph * 1.7 + 6.0 * u).cos());
                at += (d + bow).unit() * (long / 3.0);
                pt[k] = at;
            }
            for k in 1..4 {
                let u = k as f32 / 3.0;
                let c = clump * u * u.sqrt();
                let far = pull.len();
                pt[k] += pull * c * (0.45 * long / far.max(1e-6)).min(1.0)
                    + pull2 * (0.22 * clump * u * (0.35 * long / pull2.len().max(1e-6)).min(1.0));
                let h = (pt[k] - root).dot(n);
                let min = 0.0003 + 0.03 * long * u;
                if h < min {
                    pt[k] += n * (min - h);
                }
            }
            let va = p[kv] * (0.55 * g(&mut r) + 0.8 * (tr - 0.5) + 0.28 * ln + 0.45 * ln2);
            let mut eu = [0f32; 4];
            let mut phe = [0f32; 4];
            let pale = r.u() < p[key("white")];
            for k in 0..4 {
                eu[k] = p[e0 + k] * (1.0 + va).max(0.15);
                phe[k] = p[p0 + k] * (1.0 + 0.6 * va).max(0.2);
                if wool {
                    eu[k] = p[e0] * 0.55 * (1.0 + 0.4 * va);
                    phe[k] = p[p0] * 0.75;
                }
                if pale {
                    eu[k] *= 0.03;
                    phe[k] *= 0.12;
                }
            }
            let dirt = {
                let lo = p[km] * st.mud;
                let a = sat(lo * (1.0 + 0.9 * noise(root0 * 22.0) + 0.7 * noise(root0 * 70.0)) - 0.12);
                [a * 0.7, a, a * 0.9, a * 0.7 + 0.25 * st.dust].map(|x| x + 0.12 * st.dust)
            };
            o.push(strand(pt, [wide, wide * if wool { 0.6 } else { 0.12 }], eu, phe, dirt));
        }
        o
    });
    out.concat()
}
pub fn lock(
    root: V,
    dir: V,
    len: f32,
    w: f32,
    sag: f32,
    curl: f32,
    parts: usize,
    eu: f32,
    ph: f32,
    stay: &dyn Fn(V) -> V,
    r: &mut Rng,
    wind: V,
    out: &mut Vec<Strand>,
) {
    let n = parts * 3;
    let st = len / n as f32;
    let (mut p, mut d) = (root, dir.unit());
    let mut pts = vec![p];
    let f0 = 6.28 * r.u();
    let (a, b) = basis(d);
    for k in 0..n {
        let u = k as f32 / n as f32;
        let turn = a * ((f0 + u * 9.0).sin() * curl) + b * ((f0 * 1.7 + u * 7.0).cos() * curl);
        d = (d + V(0.0, 0.0, -sag * st * 10.0) + wind * (0.012 * u * st * 30.0) + turn * (st * 8.0)).unit();
        p = stay(p + d * st);
        if (p - pts[k]).len() > 1e-6 {
            d = mix(d, (p - pts[k]).unit(), 0.6).unit();
        }
        pts.push(p);
    }
    let we = |u: f32| w * (1.0 - 0.85 * u.powi(3));
    for k in 0..parts {
        let i = k * 3;
        out.push(strand(
            [pts[i], pts[i + 1], pts[i + 2], pts[i + 3]],
            [we(i as f32 / n as f32), we((i + 3) as f32 / n as f32)],
            [eu; 4],
            [ph; 4],
            [0.0; 4],
        ));
    }
}
pub fn on_skin(s: &Skin, mv: &::body::skin::Moved, paint: Vec<Paint>) -> Field {
    Field { rest: s.m.p.clone(), p: mv.p.clone(), n: mv.n.clone(), t: s.m.t.clone(), flow: s.flow.clone(), paint }
}
pub fn on_ear(b: &Body, th: &Thing, rest: &Thing, fr: &[Fr], outp: &Paint, inp: &Paint, rim: &Paint) -> Field {
    let f = b.bones.rest()[th.bone];
    let _ = fr;
    let paint = th
        .uv
        .iter()
        .map(|q| {
            let inn = q[0] > 5.0;
            let u = if inn { q[0] - 10.0 } else { q[0] };
            let mut p = if inn { *inp } else { *outp };
            let e = smooth(0.80, 0.97, u.abs()).max(smooth(0.90, 1.0, q[1]));
            for k in 0..24 {
                p[k] += (rim[k] - p[k]) * e;
            }
            if inn {
                let m = smooth(0.75, 0.2, u.abs()) * smooth(0.0, 0.5, q[1]);
                p[key("dense")] *= 1.0 - 0.75 * m;
                p[key("len")] *= 1.0 - 0.45 * m;
            }
            p
        })
        .collect();
    let flow = th
        .uv
        .iter()
        .map(|q| {
            let u = if q[0] > 5.0 { q[0] - 10.0 } else { q[0] };
            (f.a + if q[0] > 5.0 { f.o * (-0.8 * u) } else { f.o * (0.35 * u) }).unit()
        })
        .collect();
    Field { rest: rest.m.p.clone(), p: th.m.p.clone(), n: th.m.n.clone(), t: th.m.t.clone(), flow, paint }
}
