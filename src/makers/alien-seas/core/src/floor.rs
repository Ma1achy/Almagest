use planet_ocean::{
    alien::{
        land::{Form, Ground},
        seas::{bed, Scene},
    },
    core::*,
    dive::{
        floor::{Floor, Land},
        light::*,
        matter::*,
    },
};

pub struct Bed {
    pub name: String,
    pub g: Ground,
    shelf: Shelf,
    pub bands: Bands,
}
impl Bed {
    pub fn new(name: &str, v: &Scene) -> Result<Bed, planet_ocean::Fault> {
        let bands = Bands::new("visible", v.shot.air.star);
        Ok(Bed {
            name: name.into(),
            g: bed(v, "visible").map_err(|_| planet_ocean::Fault::MissingFormation)?,
            shelf: Shelf::new(&bands),
            bands,
        })
    }
    pub fn high(&self, x: f32, y: f32) -> f32 {
        self.g.sand(x, y)
    }
    pub fn tone(&self, p: V3, n: V3, fp: f32) -> S {
        self.g.coat(&self.shelf, p, n, 0, 0, fp).r
    }
    pub fn paints(&self) -> ([S; 7], [f32; 5]) {
        let g = &self.g;
        let (a, b, c) = g.stuff();
        let s = |i| self.shelf.get(i);
        (
            [s(a), s(b), s(c), g.film, g.other, s(ANHYDRITE), s(RUST)],
            [
                match g.form {
                    Form::Springs | Form::Towers => 1.0,
                    Form::Basin => 2.0,
                    Form::Blocks | Form::Slope => 3.0,
                    _ => 0.0,
                },
                g.seed as f32,
                g.cover,
                g.share,
                g.lake,
            ],
        )
    }
}

#[derive(Default)]
pub struct Net {
    pub cell: f32,
    pub p: Vec<V3>,
    pub n: Vec<V3>,
    pub q: Vec<V3>,
    pub f: Vec<[u32; 3]>,
}

/// Corners at the middle of what crosses each cell of a grid (Gibson 1998), a square for each edge that crosses.
fn net(lo: V3, cell: f32, n: [usize; 3], value: &(dyn Fn(V3) -> f32 + Sync)) -> (Vec<V3>, Vec<[u32; 3]>) {
    let at = |i: usize, j: usize, k: usize| {
        [lo[0] + i as f32 * cell, lo[1] + j as f32 * cell, lo[2] + k as f32 * cell]
    };
    let layer = n[0] * n[1];
    let mut d = vec![0f32; layer * n[2]];
    par(&mut d, layer, |k, out| {
        for j in 0..n[1] {
            for i in 0..n[0] {
                out[j * n[0] + i] = value(at(i, j, k));
            }
        }
    });
    let o = |i: usize, j: usize, k: usize| (k * n[1] + j) * n[0] + i;
    let mut own = vec![u32::MAX; d.len()];
    let mut p: Vec<V3> = vec![];
    let mut f = vec![];
    for k in 0..n[2] - 1 {
        for j in 0..n[1] - 1 {
            for i in 0..n[0] - 1 {
                let c = |q: usize| d[o(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))];
                let m = (0..8).fold(0u32, |m, q| m | ((c(q) < 0.0) as u32) << q);
                if m == 0 || m == 255 {
                    continue;
                }
                let mut s = [0f32; 3];
                let mut w = 0.0;
                for a in 0..8usize {
                    for x in 0..3 {
                        let b = a | 1 << x;
                        if b == a {
                            continue;
                        }
                        let (u, v) = (c(a), c(b));
                        if (u < 0.0) == (v < 0.0) {
                            continue;
                        }
                        let t = u / (u - v);
                        for y in 0..3 {
                            s[y] += (a >> y & 1) as f32 + if y == x { t } else { 0.0 };
                        }
                        w += 1.0;
                    }
                }
                own[o(i, j, k)] = p.len() as u32;
                p.push([0, 1, 2].map(|y| lo[y] + ([i, j, k][y] as f32 + s[y] / w) * cell));
            }
        }
    }
    for k in 1..n[2] - 1 {
        for j in 1..n[1] - 1 {
            for i in 1..n[0] - 1 {
                let u = d[o(i, j, k)];
                for (v, a, b) in [
                    (o(i + 1, j, k), [0, 1, 0], [0, 0, 1]),
                    (o(i, j + 1, k), [0, 0, 1], [1, 0, 0]),
                    (o(i, j, k + 1), [1, 0, 0], [0, 1, 0]),
                ] {
                    if (u < 0.0) == (d[v] < 0.0) {
                        continue;
                    }
                    let q = |s: usize, t: usize| {
                        own[o(i - s * a[0] - t * b[0], j - s * a[1] - t * b[1], k - s * a[2] - t * b[2])]
                    };
                    let c = [q(1, 1), q(0, 1), q(0, 0), q(1, 0)];
                    let c = if u < 0.0 { c } else { [c[3], c[2], c[1], c[0]] };
                    f.push([c[0], c[1], c[2]]);
                    f.push([c[0], c[2], c[3]]);
                }
            }
        }
    }
    (p, f)
}

const DEEP: f32 = 0.15;
const OVER: f32 = 1.5;
pub fn nets(s: &Floor, v: &Scene, g: &Bed) -> Vec<Net> {
    let mut out = vec![];
    let mut inner: Option<(V3, V3)> = None;
    for (lo, cell, n) in s.grids() {
        let hi = [0, 1, 2].map(|a| lo[a] + (n[a] - 1) as f32 * cell);
        let fp = 0.5 * cell;
        let (p, f) = net(lo, cell, n, &|p| s.hard(p, fp).0);
        let low: Vec<bool> = p.iter().map(|p| p[2] < s.sand(p[0], p[1]) - DEEP).collect();
        let within = |q: V3| {
            inner.map_or(false, |(a, b)| {
                (0..3).all(|c| q[c] > a[c] + OVER * cell && q[c] < b[c] - OVER * cell)
            })
        };
        let f: Vec<[u32; 3]> = f
            .into_iter()
            .filter(|t| !t.iter().all(|i| low[*i as usize]) && !t.iter().all(|i| within(p[*i as usize])))
            .collect();
        cut(cell, &p, &f, lo, 0.25 * (hi[0] - lo[0]), &mut out, &|p| {
            let e = 0.6 * cell;
            let mut m = [0.0; 3];
            for k in K4 {
                m = add(m, k, s.hard(add(p, k, e), fp).0);
            }
            let m = unit(m);
            let (_, what, id) = s.hard(p, fp);
            let kind = if what == 2 {
                let h = frac(id);
                let e = 0.98 * frac(id.rotate_left(10));
                if h < 0.7 {
                    1.0 + e
                } else {
                    2.0 + e
                }
            } else {
                0.0
            };
            (m, [if what == 1 { g.g.crusted(p) } else { 0.0 }, kind, open(s, p, m)])
        });
        inner = Some((lo, hi));
    }
    if v.shot.place.lid > 0.0 {
        let t = v.shot.place.lid;
        for (half, cell, hole) in [(14.0f32, 0.2f32, 0.0f32), (60.0, 0.8, 14.0)] {
            let m = v.shot.at;
            let lo = [m[0] - half, m[1] - half, -3.2 * t];
            let n = [
                (2.0 * half / cell) as usize + 1,
                (2.0 * half / cell) as usize + 1,
                (3.1 * t / cell) as usize + 1,
            ];
            let (p, f) = net(lo, cell, n, &|p| s.roof(p, 0.5 * cell));
            let within = |q: V3| (q[0] - m[0]).abs().max((q[1] - m[1]).abs()) < hole - OVER * cell;
            let f: Vec<[u32; 3]> =
                f.into_iter().filter(|t| !t.iter().all(|i| within(p[*i as usize]))).collect();
            cut(cell, &p, &f, lo, 0.5 * half, &mut out, &|p| {
                let e = 0.6 * cell;
                let mut g = [0.0; 3];
                for k in K4 {
                    g = add(g, k, s.roof(add(p, k, e), 0.5 * cell));
                }
                (unit(g), [0.0, 4.0, 1.0])
            });
        }
    }
    out
}
fn frac(h: u32) -> f32 {
    planet_water::noise::unit(h)
}
const K4: [V3; 4] = [[1.0, -1.0, -1.0], [-1.0, -1.0, 1.0], [-1.0, 1.0, -1.0], [1.0, 1.0, 1.0]];
fn open(s: &Floor, p: V3, n: V3) -> f32 {
    let up = add(p, n, 0.06);
    let t = unit(if n[2].abs() < 0.9 { cross(n, [0.0, 0.0, 1.0]) } else { cross(n, [1.0, 0.0, 0.0]) });
    let b = cross(n, t);
    (0..6)
        .map(|i| {
            let d = if i == 0 {
                n
            } else {
                let a = 6.2832 * i as f32 / 5.0;
                add(add(mul(n, 0.55), t, 0.835 * a.cos()), b, 0.835 * a.sin())
            };
            s.free(up, d, 0.02, 14.0, 0.35)
        })
        .sum::<f32>()
        / 6.0
}
fn cut(
    cell: f32,
    p: &[V3],
    f: &[[u32; 3]],
    lo: V3,
    side: f32,
    out: &mut Vec<Net>,
    dress: &(dyn Fn(V3) -> (V3, V3) + Sync),
) {
    let mut used = vec![false; p.len()];
    for t in f {
        for i in t {
            used[*i as usize] = true;
        }
    }
    let mut worn = vec![([0f32; 3], [0f32; 3]); p.len()];
    par(&mut worn, 1024, |k, o| {
        for (i, o) in o.iter_mut().enumerate() {
            if used[1024 * k + i] {
                *o = dress(p[1024 * k + i]);
            }
        }
    });
    let square = |t: &[u32; 3]| {
        let q = p[t[0] as usize];
        ((q[1] - lo[1]) / side) as usize * 64 + ((q[0] - lo[0]) / side) as usize
    };
    let mut by: std::collections::BTreeMap<usize, Vec<[u32; 3]>> = Default::default();
    for t in f {
        by.entry(square(t)).or_default().push(*t);
    }
    for l in by.into_values() {
        let mut m = Net { cell, ..Net::default() };
        let mut had = std::collections::HashMap::new();
        for t in l {
            let t = t.map(|i| {
                *had.entry(i).or_insert_with(|| {
                    let j = i as usize;
                    m.p.push(p[j]);
                    m.n.push(worn[j].0);
                    m.q.push(worn[j].1);
                    m.p.len() as u32 - 1
                })
            });
            m.f.push(t);
        }
        out.push(m);
    }
}

pub fn facts(v: &Scene) -> String {
    let (w, s) = (&v.world, &v.shot);
    let l = &s.liquid;
    let three = |p: &V3| format!("[{},{},{}]", p[0], p[1], p[2]);
    let list = |v: Vec<String>| format!("[{}]", v.join(","));
    format!("{{\"world\":{{\"name\":\"{}\",\"seed\":{},\"radiusM\":{},\"gravity\":{},\"star\":{},\"flux\":{},\"dayS\":{},\"locked\":{},\"pressure\":{},\"warmth\":{},\"deep\":{},\"ice\":{},\"oxygen\":{}}},", w.name, w.seed, w.radius, w.g, w.teff(), w.flux(), w.day, w.locked, w.p0, w.warmth, w.deep, w.ice, w.oxygen)
        + &format!("\"form\":\"{:?}\",\"depth\":{},\"under\":{},\"eye\":{},\"az\":{},\"pitch\":{},\"fov\":{},\"sun\":[{},{}],\"gain\":{},\"sunless\":{},\"lid\":{},\"pass\":{},\"wind\":{},", v.form, s.place.depth, s.place.under, three(&s.at), s.az, s.pitch, s.fov, s.sun, s.el, s.gain, s.sunless, s.place.lid, s.pass, s.u)
        + &format!("\"sea\":{{\"chl\":{},\"cdom\":{},\"silt\":{},\"chalk\":{}}},\"dyes\":{},\"milk\":{},\"murk\":{},\"strata\":{},", l.chl, l.cdom, l.silt, l.chalk, list(s.dyes.iter().map(|d| format!("[{},{},{}]", d.0, d.1, d.2)).collect()), s.milk, s.murk, list(s.strata.iter().map(three).collect()))
        + &format!("\"specks\":{},\"lamps\":{},\"moons\":{},\"ev\":{},\"wb\":{}}}", s.drift.many, list(s.lamps.iter().map(|l| format!("{{\"at\":{},\"to\":{},\"power\":{},\"hot\":{},\"edge\":{},\"warm\":{}}}", three(&l.0), three(&l.1), l.2, l.3, l.4, l.5)).collect()), list(s.moons.iter().map(|m| format!("{{\"to\":{},\"half\":{},\"far\":{},\"albedo\":{}}}", three(&m.to), m.half, m.moon.far, m.moon.albedo)).collect()), s.ev, s.wb)
}
pub fn all_facts(name: &str) -> String {
    let v = planet_ocean::porter::zones::view(name);
    let w = planet_ocean::alien::world::world(v.world);
    let l = &v.water;
    let moons: Vec<String> = planet_ocean::alien::globe::hung(&w, &v.moons)
        .iter()
        .map(|m| {
            format!(
                "{{\"to\":[{},{},{}],\"half\":{},\"far\":{},\"albedo\":{}}}",
                m.to[0], m.to[1], m.to[2], m.half, m.moon.far, m.moon.albedo
            )
        })
        .collect();
    format!("{{\"world\":{{\"name\":\"{}\",\"seed\":{},\"radiusM\":{},\"gravity\":{},\"star\":{},\"flux\":{},\"dayS\":{},\"locked\":{},\"pressure\":{},\"warmth\":{},\"deep\":{},\"ice\":{},\"oxygen\":{}}},", w.name, w.seed, w.radius, w.g, w.teff(), w.flux(), w.day, w.locked, w.p0, w.warmth, w.deep, w.ice, w.oxygen)
        + &format!("\"form\":\"Open\",\"depth\":{},\"under\":0,\"eye\":[{},{},{}],\"az\":{},\"pitch\":{},\"fov\":{},\"sun\":[{},{}],\"gain\":{},\"sunless\":false,\"lid\":0,\"pass\":1,\"wind\":{},", w.deep, v.eye[0], v.eye[1], v.eye[2], v.az, v.pitch, v.fov, v.sun, v.el, v.gain, v.u)
        + &format!("\"sea\":{{\"chl\":{},\"cdom\":{},\"silt\":{},\"chalk\":{}}},\"dyes\":[],\"milk\":0,\"murk\":0,\"strata\":[],\"specks\":0,\"lamps\":[{}],\"moons\":[{}],\"ev\":0,\"wb\":0,\"rain\":{}}}", l.chl, l.cdom, l.silt, l.chalk, if v.torch > 0.0 { format!("{{\"at\":[-0.75,0.55,0],\"to\":[0,0,1],\"power\":{},\"hot\":0,\"edge\":0,\"warm\":1}}", v.torch) } else { String::new() }, moons.join(","), v.rain)
}
