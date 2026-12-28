use crate::cast::One;
use ::body::{
    bones::Fr,
    vector::{Rng, V},
    mesh::Mesh,
    record::{matches, Line},
    skin::carry_dir,
};
use animals_2::write::Sheet as Out;
use feathers::{
    lie::{lay, Set, Sheet, Skin, LONG, NY},
    vector::V as F,
    pigment::{look, Dose, VISIBLE},
    plume::{Feather, Plume},
    vane::{grow, Make},
    wing,
};
use std::collections::HashMap;
fn f(v: V) -> F {
    F(v.0, v.1, v.2)
}
fn u(v: F) -> V {
    V(v.0, v.1, v.2)
}

struct Hull {
    p: Vec<V>,
    n: Vec<V>,
    way: Vec<V>,
    cell: f32,
    at: HashMap<(i32, i32, i32), Vec<u32>>,
}
impl Hull {
    fn key(&self, p: V) -> (i32, i32, i32) {
        ((p.0 / self.cell).floor() as i32, (p.1 / self.cell).floor() as i32, (p.2 / self.cell).floor() as i32)
    }
    fn new(p: Vec<V>, n: Vec<V>, way: Vec<V>, cell: f32) -> Hull {
        let mut h = Hull { p, n, way, cell, at: HashMap::new() };
        for i in 0..h.p.len() {
            let k = h.key(h.p[i]);
            h.at.entry(k).or_default().push(i as u32);
        }
        h
    }
    fn near(&self, q: V) -> usize {
        let k = self.key(q);
        for r in 1..6 {
            let mut b = (f32::MAX, 0);
            for x in -r..=r {
                for y in -r..=r {
                    for z in -r..=r {
                        if let Some(l) = self.at.get(&(k.0 + x, k.1 + y, k.2 + z)) {
                            for &i in l {
                                let d = (self.p[i as usize] - q).len();
                                if d < b.0 {
                                    b = (d, i as usize);
                                }
                            }
                        }
                    }
                }
            }
            if b.0 < r as f32 * self.cell {
                return b.1;
            }
        }
        (0..self.p.len())
            .min_by(|a, b| (self.p[*a] - q).len().total_cmp(&(self.p[*b] - q).len()))
            .expect("the contour has a root vertex")
    }
}
impl Skin for Hull {
    fn dist(&self, p: F) -> f32 {
        let q = u(p);
        let i = self.near(q);
        (q - self.p[i]).dot(self.n[i])
    }
    fn normal(&self, p: F) -> F {
        f(self.n[self.near(u(p))])
    }
    fn flow(&self, p: F) -> F {
        f(self.way[self.near(u(p))])
    }
    fn settle(&self, p: F) -> (F, F) {
        let q = u(p);
        let i = self.near(q);
        (f(q - self.n[i] * (q - self.p[i]).dot(self.n[i])), f(self.n[i]))
    }
}
fn dose(l: &Line) -> Dose {
    Dose {
        eu: l.or("eu", 2.5),
        ph: l.or("ph", 0.2),
        film: l.or("film", 0.0),
        film_peak: l.or("peak", 480.0),
        gloss: 0.4,
        ..Default::default()
    }
}

fn weave(p: &Plume, of: &(dyn Fn(&Feather, f32, f32) -> Dose + Sync), scale: f32, mat: u32) -> Out {
    let mut o = Out { m: Mesh { p: vec![], n: vec![], t: vec![] }, uv: vec![], col: vec![], mat: vec![] };
    for b in &p.barbs {
        let k = p.feathers[b.feather as usize];
        let q = &p.pts[b.first as usize..b.first as usize + b.n as usize];
        let base = o.m.p.len() as u32;
        for i in 0..q.len() {
            let d = u(q[(i + 1).min(q.len() - 1)].p) - u(q[i.saturating_sub(1)].p);
            let s = u(q[i].s);
            let n = d.cross(s).unit();
            let (a, c) = b.at(i as f32 / (q.len() - 1).max(1) as f32);
            let l = look(&of(&k, a, c), VISIBLE, 0.8, 0.0);
            let col = (u(l.back) + u(l.film) * 0.030) * (0.85 + 0.3 * k.own(3));
            let by = crate::cast::byte(col, k.own(5));
            for z in [-1.0, 1.0] {
                o.m.p.push((u(q[i].p) + s * z) * scale);
                o.m.n.push(n);
                o.uv.push([a, c]);
                o.col.push(by);
            }
        }
        for i in 0..q.len() as u32 - 1 {
            let j = base + 2 * i;
            o.m.t.push([j, j + 1, j + 3]);
            o.m.t.push([j, j + 3, j + 2]);
            o.mat.push(mat);
            o.mat.push(mat);
        }
    }
    o
}

pub fn sheets(o: &One, lines: &[Line], fr: &[Fr], pos: Vec<V>, nrm: Vec<V>, scale: f32, coarse: f32, mat: u32) -> Vec<Out> {
    if !lines.iter().any(|l| ["plume", "wing", "fan"].contains(&l.kind.as_str())) {
        return vec![];
    }
    let (b, s) = (o.body(), &o.beast.skin);
    let (rest, seed) = (b.bones.rest(), b.who.seed);
    let way: Vec<V> = (0..pos.len()).map(|i| carry_dir(s.flow[i], &s.b.w[i], &rest, fr)).collect();
    let edge = {
        let t = &s.m.t;
        let n = t.len().min(4000);
        t[..n].iter().map(|t| (pos[t[0] as usize] - pos[t[1] as usize]).len()).sum::<f32>() / n as f32
    };
    let hull = Hull::new(pos, nrm, way, 1.6 * edge);
    let mut out = vec![];
    let bare = |n: &str| n.trim_end_matches(".l").trim_end_matches(".r").to_string();
    let pl: Vec<&Line> = lines.iter().filter(|l| l.kind == "plume").collect();
    if !pl.is_empty() {
        let of: Vec<Option<usize>> = b
            .bones
            .b
            .iter()
            .map(|x| pl.iter().rposition(|l| matches(&l.name, &x.name) || matches(&l.name, &bare(&x.name))))
            .collect();
        let tri: Vec<(usize, usize, f32)> =
            s.m.t
                .iter()
                .enumerate()
                .filter_map(|(i, t)| {
                    let k = of[s.bone[t[0] as usize] as usize]?;
                    if pl[k].or("len", 0.0) <= 0.0 {
                        return None;
                    }
                    let q = t.map(|x| hull.p[x as usize]);
                    Some((i, k, (q[1] - q[0]).cross(q[2] - q[0]).len() * 0.5 / pl[k].or("gap", 0.004).powi(2)))
                })
                .collect();
        let mut roots: Vec<(V, usize, u32)> = vec![];
        let mut rg = Rng::new(seed, 501);
        let mut left = 0.0;
        for (i, k, n) in tri {
            left += n;
            while left > 0.0 {
                left -= 1.0;
                let (mut x, mut y) = (rg.u(), rg.u());
                if x + y > 1.0 {
                    x = 1.0 - x;
                    y = 1.0 - y;
                }
                let q = s.m.t[i].map(|x| hull.p[x as usize]);
                roots.push((q[0] * (1.0 - x - y) + q[1] * x + q[2] * y, k, roots.len() as u32));
            }
        }
        let gap: Vec<f32> = pl.iter().map(|l| l.or("gap", 0.004)).collect();
        let cell = gap.iter().fold(0.0f32, |a, b| a.max(*b));
        let mut seen: HashMap<(i32, i32, i32), Vec<V>> = HashMap::new();
        roots.retain(|(p, k, _)| {
            let c = ((p.0 / cell).floor() as i32, (p.1 / cell).floor() as i32, (p.2 / cell).floor() as i32);
            for x in -1..=1 {
                for y in -1..=1 {
                    for z in -1..=1 {
                        if seen
                            .get(&(c.0 + x, c.1 + y, c.2 + z))
                            .is_some_and(|l| l.iter().any(|q| (*q - *p).len() < 0.62 * gap[*k]))
                        {
                            return false;
                        }
                    }
                }
            }
            seen.entry(c).or_default().push(*p);
            true
        });
        let parts: Vec<Plume> = ::body::par(roots.len(), |i| {
            let (p, k, id) = roots[i];
            let l = pl[k];
            let mut r = Rng::new(seed ^ 77, id as u64);
            let len = l.or("len", 0.01) * (0.85 + 0.3 * r.u());
            let half = l.or("half", 0.3) * len;
            let loose = l.or("loose", 0.4);
            let sh = lay(
                &hull,
                f(p),
                &Set {
                    len,
                    half,
                    bed: 0.02 * len,
                    lift: l.or("lift", 0.20),
                    yaw: 0.22 * (r.u() - 0.5),
                    roll: 0.09,
                    camber: 0.10,
                    follow: 0.6,
                    tip: 0.05 * loose * r.u(),
                },
            );
            let mut o = Plume::default();
            grow(
                Feather { seed: id, len, half, tract: k as u16, ..Default::default() },
                &Make {
                    barbs: (16.0 / coarse).clamp(5.0, 40.0),
                    pts: 3,
                    blunt: 0.6,
                    down: 0.25,
                    zip: 0.75 - 0.5 * loose,
                    loose: 0.8,
                    stray: 0.10 + 0.12 * loose,
                    shaft: 0.008 * len,
                    bend: 0.35,
                    ..Default::default()
                },
                &sh,
                &mut o,
            );
            o
        });
        let mut all = Plume::default();
        for p in parts {
            all.join(p);
        }
        let d: Vec<Dose> = pl.iter().map(|l| dose(l)).collect();
        out.push(weave(
            &all,
            &|k, a, _| {
                let q = d[k.tract as usize];
                q.times(0.8 + 0.35 * a)
            },
            scale,
            mat,
        ));
    }
    for l in lines.iter().filter(|l| l.kind == "wing") {
        let n = l.opt.get("bones").expect("bundled wing records name their three bones").clone();
        let li = |k: &str| l.list(k).unwrap_or_default();
        for (side, tag) in [(1.0f32, ".l"), (-1.0, ".r")] {
            let i: Vec<usize> = n.iter().map(|x| b.bones.get(&format!("{x}{tag}"))).collect();
            let end = |k: usize| fr[k].at(b.bones.b[k].len, 0.0, 0.0);
            let (sh, el, wr, tip) = (fr[i[0]].p, fr[i[1]].p, fr[i[2]].p, end(i[2]));
            let lvl = l.or("up", 1.0) > 0.5;
            let face = |a: V| {
                let w = if lvl { V(0.0, 0.0, 1.0) } else { V(0.0, side, 0.0) };
                (w - a * w.dot(a)).unit()
            };
            let (hand, arm) = ((tip - wr).unit(), (wr - el).unit());
            let plan = wing::Plan {
                humerus: (el - sh).len(),
                ulna: (wr - el).len(),
                hand: (tip - wr).len(),
                primaries: li("first"),
                secondaries: li("second"),
                tertials: li("third"),
                slim: l.or("slim", 0.075),
                lead: l.or("lead", 0.35),
                cover: 0.42,
                rows: 4,
                barb: 0.0011,
                arm: b.bones.b[i[1]].r[0].max(0.002) * 2.0,
                fringe: 0.1,
                blunt: 0.45,
            };
            let q = wing::Pose {
                shoulder: f(sh),
                elbow: f(el),
                wrist: f(wr),
                tip: f(tip),
                up: f(face(arm)),
                up_hand: f(face(hand)),
                open: l.or("open", 1.0),
                bend: l.or("bend", 0.05),
                twist: 0.05,
                slats: 0.06,
                side: if lvl { side } else { side * l.or("back", 1.0) },
            };
            let care = wing::Care {
                coarse: coarse.max(0.8),
                seed: seed * 2 + (side > 0.0) as u64,
                wet: 0.0,
                wear: 0.15,
                moult: None,
                gap: 0.0004,
                shut: false,
            };
            let p = wing::build(&plan, &q, &care, &|p, up, h, _| p + up * h);
            let d = dose(l);
            out.push(weave(&p, &|k, a, _| d.times(0.85 + 0.3 * a * k.own(1)), scale, mat));
        }
    }
    for l in lines.iter().filter(|l| l.kind == "fan") {
        let c = &l.opt.get("bones").expect("bundled fan records name their chain")[0];
        let mut ids = vec![];
        while let Some(&k) = b.bones.by.get(&format!("{c}{}", ids.len() + 1)) {
            ids.push(k);
        }
        let (n, a0, a1) = (l.or("n", 20.0) as usize, l.or("from", 0.4), l.or("to", 1.0));
        let (len, half) = (l.list("len").expect("bundled tail fans specify feather lengths"), l.or("half", 0.12));
        let mut all = Plume::default();
        for i in 0..n {
            for side in [1.0f32, -1.0] {
                let t = i as f32 / (n - 1) as f32;
                let x = (a0 + (a1 - a0) * t) * ids.len() as f32;
                let k = ids[(x as usize).min(ids.len() - 1)];
                let q = fr[k].at(b.bones.b[k].len * (x - (x as usize).min(ids.len() - 1) as f32), 0.0, 0.0);
                let y = t * (len.len() - 1) as f32;
                let j = (y as usize).min(len.len().max(2) - 2);
                let ln = len[j] + (len[(j + 1).min(len.len() - 1)] - len[j]) * (y - j as f32);
                let up = fr[k].f;
                let out_ = fr[k].a.cross(up).unit();
                let out_ = if out_.1 * side < 0.0 { -out_ } else { out_ };
                let ang = l.or("spread", 34.0).to_radians() * (1.0 - 0.80 * t);
                let d = (fr[k].a * ang.cos() + out_ * ang.sin()).unit();
                let w = up.cross(d).unit();
                let mut sh = Sheet { p: vec![], n: vec![], na: 7 };
                for a in 0..7 {
                    let s = a as f32 / 6.0 * LONG;
                    let c = q + d * (s * ln) + up * (0.0008 * (n - i) as f32 * 0.3 - 0.03 * ln * s * s + 0.0006 * side);
                    for y in 0..NY {
                        let v = y as f32 / (NY - 1) as f32 * 2.0 - 1.0;
                        sh.p.push(f(c + w * (v * half * ln) - up * (0.10 * half * ln * v * v)));
                        sh.n.push(f(up));
                    }
                }
                grow(
                    Feather {
                        seed: (i * 2) as u32 + (side > 0.0) as u32,
                        len: ln,
                        half: half * ln,
                        index: i as u16,
                        side,
                        ..Default::default()
                    },
                    &Make {
                        barbs: (90.0 / coarse).clamp(10.0, 160.0),
                        pts: 4,
                        blunt: 0.5,
                        widest: 0.7,
                        down: 0.06,
                        zip: 0.93,
                        loose: 0.6,
                        stray: 0.02,
                        shaft: 0.006 * ln,
                        bend: 0.28,
                        ..Default::default()
                    },
                    &sh,
                    &mut all,
                );
            }
        }
        let d = dose(l);
        out.push(weave(&all, &|k, a, _| d.times(0.85 + 0.3 * a * k.own(1)), scale, mat));
    }
    out
}
