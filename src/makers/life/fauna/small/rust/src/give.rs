use crate::{
    build::{self, Pose},
    cast,
    geo::*,
    look::*,
    math::*,
    trace::Scene,
    Args,
};
use std::collections::BTreeMap;

const MM: f32 = 1e-3;
pub const RAW: usize = 19;
const FROM: V = V(0.36, 0.48, 0.8);
#[derive(Default)]
pub struct Out {
    pub mats: Vec<[f32; RAW]>,
    pub meshes: Vec<Mesh>,
    pub copies: Vec<(u32, M, V)>,
}
#[derive(Default)]
pub struct Mesh {
    pub p: Vec<V>,
    pub n: Vec<V>,
    pub t: Vec<[f32; 3]>,
    pub code: Vec<u32>,
    pub f: Vec<[u32; 3]>,
    pub m: Vec<u32>,
    pub data: Vec<u32>,
}

fn eye(c: C4) -> [f32; 3] {
    [c.0, c.1, c.2]
}

fn raw(s: &Skin, hue: V, uv: [f32; 2], wing: u32) -> [f32; RAW] {
    let mut o = [0.0; RAW];
    let tint = |c: C4| {
        let v = V(c.0, c.1, c.2) * hue;
        [v.0, v.1, v.2]
    };
    o[1..4].copy_from_slice(&tint(s.kd));
    o[4..7].copy_from_slice(&tint(s.kt));
    o[7] = s.r1;
    o[8] = s.f0;
    o[9] = s.r2;
    match s.film {
        Film::None => {}
        Film::Twist { nm, wide, peak } => o[10..13].copy_from_slice(&[nm, wide, peak]),
        Film::Thin { n, nm, gain } => o[10..13].copy_from_slice(&[-nm, n, gain]),
    }
    let (kind, own): (f32, [f32; 6]) = match s.pat {
        Pat::None => (0.0, [0.0, 0.0, 0.0, 0.0, 0.0, 0.0]),
        Pat::Shell { pit, deep, bow, grain, dust, warm } => (1.0, [pit, deep, bow, grain, dust, warm]),
        Pat::Wing(_) => (2.0, [wing as f32, 0.0, 0.0, 0.0, 0.0, 0.0]),
        Pat::Clear { nm, wave, gain } => (3.0, [nm[0], nm[1], wave, gain, 0.0, 0.0]),
        Pat::Eye { facet, dark, ring } => (4.0, [facet, dark, ring, 0.0, 0.0, 0.0]),
        Pat::Petal { veins } => (5.0, [veins, uv[0], uv[1], 0.0, 0.0, 0.0]),
        Pat::Leaf { veins } => (6.0, [veins, uv[0], uv[1], 0.0, 0.0, 0.0]),
        Pat::Soil => (7.0, [0.0; 6]),
        Pat::Rock { grain } => (8.0, [grain, 0.0, 0.0, 0.0, 0.0, 0.0]),
        Pat::Stem => (9.0, [0.0; 6]),
        Pat::Snail => (10.0, [0.0; 6]),
        Pat::Skin { cell, deep } => (11.0, [cell, deep, 0.0, 0.0, 0.0, 0.0]),
    };
    o[0] = kind;
    o[13..19].copy_from_slice(&own);
    let g = eye(s.glow);
    if g[0] + g[1] + g[2] > 0.0 {
        o[16..19].copy_from_slice(&g);
        o[0] += 32.0;
    }
    if s.mfp > 0.0 && matches!(s.film, Film::None) {
        o[12] = s.mfp;
        o[0] += 64.0;
    }
    if eye(s.pass).iter().sum::<f32>() > 0.0 {
        o[10..13].copy_from_slice(&eye(s.pass));
        o[0] += 128.0;
    }
    if s.glass {
        o[0] = 13.0;
    }
    o
}
fn hair(s: &Skin, hue: V) -> [f32; RAW] {
    let mut o = [0.0; RAW];
    o[0] = 12.0;
    o[1..4].copy_from_slice(&[hue.0, hue.1, hue.2]);
    o[7] = s.hair[0];
    o[8] = s.hair[1];
    o
}
fn byte(x: f32) -> u32 {
    (sat(x) * 255.0 + 0.5) as u32
}
fn code(c: V, way: f32, u: f32, w: f32) -> u32 {
    let g = c.1.max(1e-4);
    let step = |x: f32, k: f32, most: f32, u: f32| {
        let v = (x.max(1e-4) / g).log2() * k;
        (if (v - v.round()).abs() < 1e-3 { v.round() } else { (v + u).floor() } + most * 0.5).clamp(0.0, most - 1.0) as u32
    };
    let r = step(c.0, 8.0, 32.0, u);
    let b = step(c.2, 4.0, 16.0, w);
    let a = ((way / 6.2831853 * 16.0).round() as i32).rem_euclid(16) as u32;
    let all = r | b << 5 | a << 9;
    (all & 255) | byte((g * 0.25).sqrt()) << 8 | (all >> 8) << 16
}
fn fold(d: V) -> [f32; 2] {
    let k = 1.0 / (d.0.abs() + d.1.abs() + d.2.abs()).max(1e-9);
    let (x, y) = (d.0 * k, d.1 * k);
    if d.2 >= 0.0 {
        [x, y]
    } else {
        [(1.0 - y.abs()) * x.signum(), (1.0 - x.abs()) * y.signum()]
    }
}

struct Seen {
    model: u32,
    to: M,
    tint: V,
}
pub fn scene(s: &Scene, o: &mut Out) {
    let mut by: BTreeMap<u32, Vec<Seen>> = BTreeMap::new();
    for i in &s.inst {
        if i.a <= 0.5 && i.b > 0.5 {
            by.entry(i.model).or_default().push(Seen { model: i.model, to: i.to, tint: i.tint });
        }
    }
    for l in by.values() {
        let q = &s.models[l[0].model as usize];
        if q.f.is_empty() && q.rod.is_empty() {
            continue;
        }
        let once = l.len() == 1;
        let to = if once { l[0].to } else { M::ONE };
        let first = o.meshes.len() as u32;
        mesh(s, l[0].model, &to, once, o);
        for i in first..o.meshes.len() as u32 {
            if once {
                o.copies.push((i, M::ONE, l[0].tint));
            } else {
                for c in l {
                    let mut m = c.to;
                    for k in [3, 7, 11] {
                        m.0[k] *= MM;
                    }
                    o.copies.push((i, m, c.tint));
                }
            }
        }
    }
}
fn mesh(s: &Scene, model: u32, to: &M, once: bool, o: &mut Out) {
    let q = &s.models[model as usize];
    let inv = to.inv();
    let mut r = Rng::new(model as u64, 41);
    let mut use_: BTreeMap<u32, usize> = BTreeMap::new();
    for m in &q.m {
        *use_.entry(*m).or_default() += 1;
    }
    let mut skins: Vec<u32> = use_.keys().copied().collect();
    skins.sort_by_key(|m| std::cmp::Reverse(use_[m]));
    for six in skins.chunks(6) {
        let mut z = Mesh::default();
        for &sk in six {
            let tris: Vec<usize> = (0..q.f.len()).filter(|&i| q.m[i] == sk).collect();
            let skin = &s.skins[sk as usize];
            let shell = matches!(skin.pat, Pat::Shell { .. });
            let mut mean = O;
            for &i in &tris {
                for k in q.f[i] {
                    mean += q.v[k as usize].c.min(V::all(1.6));
                }
            }
            let mean = (mean * (1.0 / (3 * tris.len()).max(1) as f32)).max(V::all(1e-4));
            let (mut du, mut us, mut uv) = (vec![O; q.v.len()], [0.0f32; 2], [0.0f32; 2]);
            for &i in &tris {
                let f = q.f[i];
                let v = f.map(|k| &q.v[k as usize]);
                let (e, g) = (v[1].p - v[0].p, v[2].p - v[0].p);
                let (x1, y1, x2, y2) =
                    (v[1].uv[2] - v[0].uv[2], v[1].uv[3] - v[0].uv[3], v[2].uv[2] - v[0].uv[2], v[2].uv[3] - v[0].uv[3]);
                let det = x1 * y2 - x2 * y1;
                if det.abs() > 1e-14 {
                    let d = (e * y2 - g * y1) * (1.0 / det);
                    if d.len() < 1e4 {
                        for k in f {
                            du[k as usize] += d;
                        }
                    }
                }
                for a in v {
                    us[0] += a.uv[0].abs();
                    us[1] += (a.uv[1] - 0.5).abs();
                    uv[0] += a.uv[2].abs();
                    uv[1] += a.uv[3].abs();
                }
            }
            let wing = if let Pat::Wing(w) = skin.pat {
                let at = z.data.len() as u32;
                s.wings[w as usize].table(if once { Some(&inv) } else { None }, &mut z.data);
                at
            } else {
                0
            };
            let slot = o.mats.len() as u32;
            o.mats.push(raw(skin, mean, [uv[0] / us[0].max(1e-6), uv[1] / us[1].max(1e-6)], wing));
            let shares = matches!(skin.pat, Pat::Petal { .. } | Pat::Leaf { .. } | Pat::Stem);
            let mut new = vec![u32::MAX; q.v.len()];
            for &i in &tris {
                let f = q.f[i].map(|k| {
                    let k = k as usize;
                    if new[k] == u32::MAX {
                        new[k] = z.p.len() as u32;
                        let v = &q.v[k];
                        let n = inv.tdir(v.n).unit();
                        let d = to.dir(du[k]);
                        let e1 = n.cross(FROM).unit();
                        let e2 = n.cross(e1);
                        let c = v.c;
                        let much = c.max3();
                        let c = V(c.0 / mean.0, c.1 / mean.1, c.2 / mean.2) * if much > 1.6 { 1.6 / much } else { 1.0 };
                        z.p.push(to.pt(v.p) * MM);
                        z.n.push(n);
                        let own = if shell {
                            if v.k <= 0.0 {
                                0.0
                            } else {
                                0.5 + 0.5 * sat((much - 1.6) / 16.0)
                            }
                        } else {
                            sat(v.k.abs())
                        };
                        z.t.push(if shares { [v.uv[0], v.uv[1], own] } else { [v.uv[2], v.uv[3], own] });
                        z.code.push(code(c, d.dot(e2).atan2(d.dot(e1)), r.u(), r.u()));
                    }
                    new[k]
                });
                z.f.push(f);
                z.m.push(slot);
            }
        }
        while z.data.len() % 6 != 0 {
            z.data.push(0);
        }
        o.meshes.push(z);
    }
    let mut use_: BTreeMap<u32, ()> = BTreeMap::new();
    for m in &q.rod {
        use_.insert(m.m, ());
    }
    let skins: Vec<u32> = use_.keys().copied().collect();
    let big = to.dir(X).len();
    for six in skins.chunks(6) {
        let mut z = Mesh::default();
        for &sk in six {
            let mut mean = O;
            let mut n = 0.0f32;
            for h in q.rod.iter().filter(|h| h.m == sk) {
                mean += h.ca + h.cb;
                n += 2.0;
            }
            let mean = (mean * (1.0 / n)).max(V::all(1e-4));
            let slot = o.mats.len() as u32;
            o.mats.push(hair(&s.skins[sk as usize], mean));
            let key = |p: V| [p.0.to_bits(), p.1.to_bits(), p.2.to_bits()];
            let mut from: std::collections::HashMap<[u32; 3], usize> = Default::default();
            let mine: Vec<usize> = (0..q.rod.len()).filter(|&i| q.rod[i].m == sk).collect();
            for &i in &mine {
                from.insert(key(q.rod[i].a), i);
            }
            let mut ends: std::collections::HashSet<[u32; 3]> = Default::default();
            for &i in &mine {
                ends.insert(key(q.rod[i].b));
            }
            let mut done = vec![false; q.rod.len()];
            for pass in 0..2 {
                for &i in &mine {
                    if done[i] || pass == 0 && ends.contains(&key(q.rod[i].a)) {
                        continue;
                    }
                    let mut line: Vec<(V, f32, V)> = vec![(q.rod[i].a, q.rod[i].ra, q.rod[i].ca)];
                    let mut k = i;
                    loop {
                        done[k] = true;
                        let h = &q.rod[k];
                        line.push((h.b, h.rb, h.cb));
                        match from.get(&key(h.b)) {
                            Some(&j) if !done[j] => k = j,
                            _ => break,
                        }
                    }
                    let pts: Vec<V> = line.iter().map(|l| to.pt(l.0)).collect();
                    let d0 = (pts[1] - pts[0]).unit();
                    let fr = frames(&pts, basis(d0).0);
                    let (u, w) = (r.u(), r.u());
                    for (j, l) in line.iter().enumerate() {
                        let d = (pts[(j + 1).min(pts.len() - 1)] - pts[j.max(1) - 1]).unit();
                        let c = V(l.2 .0 / mean.0, l.2 .1 / mean.1, l.2 .2 / mean.2);
                        let e = fold(d);
                        for a in 0..3 {
                            let t = a as f32 * 2.0943951;
                            let n = fr[j].0 * t.cos() + fr[j].1 * t.sin();
                            z.p.push((pts[j] + n * (l.1 * big * 1.209)) * MM);
                            z.n.push(n);
                            z.t.push([e[0], e[1], 1.0]);
                            z.code.push(code(c, 0.0, u, w));
                        }
                        if j > 0 {
                            let b = z.p.len() as u32 - 6;
                            for a in 0..3u32 {
                                let e = (a + 1) % 3;
                                z.f.push([b + a, b + 3 + a, b + 3 + e]);
                                z.f.push([b + a, b + 3 + e, b + e]);
                                z.m.push(slot);
                                z.m.push(slot);
                            }
                        }
                    }
                }
            }
        }
        o.meshes.push(z);
    }
}

pub fn words(head: &[f32; 19], z: &Out) -> Vec<u32> {
    let mut o: Vec<u32> = head.map(f32::to_bits).to_vec();
    let fs = |o: &mut Vec<u32>, v: &[f32]| o.extend(v.iter().map(|x| x.to_bits()));
    o.push(z.mats.len() as u32);
    for m in &z.mats {
        fs(&mut o, m);
    }
    o.push(z.meshes.len() as u32);
    for m in &z.meshes {
        o.extend([m.p.len() as u32, m.f.len() as u32, m.data.len() as u32]);
        for l in [&m.p, &m.n] {
            for v in l {
                fs(&mut o, &[v.0, v.1, v.2]);
            }
        }
        for t in &m.t {
            fs(&mut o, t);
        }
        o.extend(&m.code);
        for f in &m.f {
            o.extend(f);
        }
        o.extend(&m.m);
        o.extend(&m.data);
    }
    o.push(z.copies.len() as u32);
    for (i, m, t) in &z.copies {
        o.push(*i);
        fs(&mut o, &m.0);
        fs(&mut o, &[t.0, t.1, t.2]);
    }
    o
}
pub fn asked(t: &str) -> Result<Vec<u32>, crate::RequestFault> {
    use crate::RequestFault::*;
    let mut p = t.split_whitespace();
    let what = p.next().ok_or(InvalidRecord)?;
    let name = p.next().ok_or(InvalidRecord)?;
    let k = Args::parse(&p.collect::<Vec<_>>().join(" "))?;
    let mut z = Out::default();
    let mut head = [0.0; 19];
    if what == "picture" {
        let q = cast::try_stage(name, &k)?;
        let (v, l) = (&q.view, &q.light);
        head = [
            v.eye.0 * MM,
            v.eye.1 * MM,
            v.eye.2 * MM,
            v.look.0 * MM,
            v.look.1 * MM,
            v.look.2 * MM,
            v.fov,
            v.lens * MM,
            v.focus * MM,
            l.az,
            l.el,
            l.haze,
            l.cloud,
            l.star.0,
            l.star.1,
            l.star.2,
            l.gas,
            v.mist / MM,
            v.lean,
        ];
        scene(&q.near, &mut z);
        scene(&q.far, &mut z);
    } else {
        if what != "alone" {
            return Err(InvalidRecord);
        }
        if !crate::records::ALL.iter().any(|r| r.0 == name) {
            return Err(UnknownDesign);
        }
        let mut s = Scene::default();
        alone(&mut s, name, &k);
        scene(&s, &mut z);
    }
    Ok(words(&head, &z))
}

pub fn alone(s: &mut Scene, name: &str, k: &Args) -> build::Body {
    let rec = build::read(name);
    let len = rec.n("length", 15.0);
    let stand = rec.n("stand", 0.22 * len);
    let floor = |p: V, d: V| {
        if d.2 < -1e-3 {
            let t = -p.2 / d.2;
            if t > 0.0 {
                Some((p + d * t, Z))
            } else {
                None
            }
        } else {
            None
        }
    };
    let mut p = Pose::new(M::at(Z * stand).by(&M::size(k.n("size", 1.0))), k.n("seed", 1.0) as u64);
    if !rec.is("flies") {
        p.ground = Some(&floor);
    }
    p.error_mm = k.n("e", len / 600.0);
    p.worn = k.n("worn", 0.1);
    p.dust = k.n("dust", 0.1);
    p.hair = k.n("hair", 1.0);
    if let Some(u) = k.v("up").map(|v| v[0]) {
        for w in rec.l("wings") {
            p = p.wing(w.s("id"), u, k.n("sweep", 0.0), 0.0);
        }
    }
    build::grow(s, &rec, &p)
}
