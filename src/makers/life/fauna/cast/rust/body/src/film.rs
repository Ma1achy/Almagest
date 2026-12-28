use crate::{body::*, bones::*, vector::*, mesh::*, record::*};
use std::collections::BTreeMap;
#[derive(Clone, Copy, Debug)]
pub struct Puff {
    pub full: f32,
    pub beat: f32,
}
impl Default for Puff {
    fn default() -> Puff {
        Puff { full: 1.0, beat: 0.0 }
    }
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Weave {
    Cell,
    Film,
    Cord,
}
#[derive(Clone, Debug)]
pub struct Sheet {
    pub name: String,
    pub weave: Weave,
    pub skin: String,
    pub m: Mesh,
    pub q: Vec<V>,
    pub uv: Vec<[f32; 2]>,
    pub rib: Vec<f32>,
    pub t: f32,
    pub shut: bool,
    pub opt: BTreeMap<String, Vec<String>>,
}
fn spline(p: &[V], x: f32) -> V {
    let n = p.len();
    if n == 1 {
        return p[0];
    }
    let i = (x.max(0.0) as usize).min(n - 2);
    let u = x - i as f32;
    let g = |k: i32| p[k.max(0).min(n as i32 - 1) as usize];
    let i = i as i32;
    let (a, b, c, d) = (g(i - 1), g(i), g(i + 1), g(i + 2));
    let (m0, m1) = ((c - a) * 0.5, (d - b) * 0.5);
    let (u2, u3) = (u * u, u * u * u);
    b * (2.0 * u3 - 3.0 * u2 + 1.0) + m0 * (u3 - 2.0 * u2 + u) + c * (3.0 * u2 - 2.0 * u3) + m1 * (u3 - u2)
}
fn weave(nu: usize, nv: usize, wrap: bool, t: &mut Vec<[u32; 3]>) {
    let w = if wrap { nu } else { nu + 1 };
    for j in 0..nv {
        for i in 0..nu {
            let a = (j * w + i) as u32;
            let b = (j * w + (i + 1) % w) as u32;
            let (c, d) = (a + w as u32, b + w as u32);
            t.push([a, c, b]);
            t.push([b, c, d]);
        }
    }
}
fn rail(s: &Bones, fr: &[Fr], name: &str) -> (Vec<V>, Vec<usize>) {
    let id: Vec<usize> = match s.by.get(name) {
        Some(&i) => vec![i],
        None => (1..)
            .map_while(|k| {
                let (b, tag) = match name.rsplit_once('.') {
                    Some((b, t)) => (b, format!(".{t}")),
                    None => (name, String::new()),
                };
                s.by.get(&format!("{b}{k}{tag}")).copied()
            })
            .collect(),
    };
    assert!(!id.is_empty(), "no chain '{name}'");
    let mut p: Vec<V> = id.iter().map(|&i| fr[i].p).collect();
    let l = *id.last().expect("the rail has been checked for at least one bone");
    p.push(fr[l].p + fr[l].a * s.b[l].len);
    (p, id)
}
fn length(p: &[V]) -> f32 {
    p.windows(2).map(|w| (w[1] - w[0]).len()).sum()
}
pub fn films(b: &Body, fr: &[Fr], fine: f32, state: &dyn Fn(&str) -> Puff) -> Vec<Sheet> {
    let rest = b.bones.rest();
    let mut o = vec![];
    for l in &b.lines {
        let sides: &[&str] = if l.pair() { &[".l", ".r"] } else { &[""] };
        for tag in sides {
            let name = format!("{}{tag}", l.base());
            let sided = |w: &str| if let Some(x) = w.strip_suffix('~') { format!("{x}{tag}") } else { w.to_string() };
            let s = match l.kind.as_str() {
                "cell" => cell(b, l, &rest, fr, fine, state(&name), &sided),
                "film" => film(b, l, &rest, fr, fine, &sided),
                "cord" => cord(b, l, &rest, fr, fine, &sided),
                _ => continue,
            };
            o.push(Sheet { name, skin: l.text("skin").unwrap_or("plain").into(), opt: l.opt.clone(), t: l.or("t", 0.01), ..s });
        }
    }
    o
}
fn blank(w: Weave) -> Sheet {
    Sheet {
        name: String::new(),
        weave: w,
        skin: String::new(),
        m: Mesh::default(),
        q: vec![],
        uv: vec![],
        rib: vec![],
        t: 0.0,
        shut: false,
        opt: BTreeMap::new(),
    }
}
fn cell(b: &Body, l: &Line, rest: &[Fr], fr: &[Fr], fine: f32, puff: Puff, sided: &dyn Fn(&str) -> String) -> Sheet {
    let g = l.or("gores", 16.0).round().max(3.0);
    let lobe = l.or("lobe", 0.10);
    let per = ((l.or("n", 10.0) * fine).round() as usize).max(2);
    let nu = g as usize * per;
    let nv = ((l.or("nv", 72.0) * fine).round() as usize).max(8);
    let seed = b.who.seed as f32 * 0.731 + l.no as f32 * 3.17;
    let twist = l.or("twist", 0.0);
    let sec: Vec<(usize, f32, f32, f32, f32)> = l
        .sub
        .iter()
        .map(|s| {
            let k = b.bones.get(&sided(&s.name));
            let n = |i: usize| s.words.get(i).and_then(|x| x.parse().ok()).unwrap_or(0.0f32);
            (k, n(0), n(1), if s.words.len() > 2 { n(2) } else { n(1) }, n(3))
        })
        .collect();
    assert!(sec.len() > 1, "line {}: a cell needs sections", l.no);
    let line = |f: &[Fr]| -> (Vec<V>, Vec<V>, Vec<V>) {
        let c: Vec<V> = sec.iter().map(|s| f[s.0].at(s.1 * b.bones.b[s.0].len, s.4, 0.0)).collect();
        (c, sec.iter().map(|s| f[s.0].f).collect(), sec.iter().map(|s| f[s.0].o).collect())
    };
    let (c, ff, oo) = line(fr);
    let (c0, _, _) = line(rest);
    let rr: Vec<V> = sec.iter().map(|s| V(s.2, s.3, 0.0)).collect();
    let len = length(&c0);
    let big = sec.iter().map(|s| s.2.max(s.3)).fold(0.0, f32::max);
    let ends = (sec[0].2 <= 0.02 * big, sec[sec.len() - 1].2 <= 0.02 * big);
    let mut s = blank(Weave::Cell);
    s.shut = ends.0 && ends.1;
    let slack = sat(1.0 - puff.full);
    let n = sec.len() as f32 - 1.0;
    for j in 0..=nv {
        let v = j as f32 / nv as f32;
        let v = if ends.0 && ends.1 {
            0.5 - 0.5 * (3.14159265 * v).cos()
        } else if ends.0 {
            v.powf(1.5)
        } else {
            v
        };
        let x = v * n;
        let p = spline(&c, x);
        let (f, o) = (spline(&ff, x).unit(), spline(&oo, x).unit());
        let r = spline(&rr, x);
        let round = |r: f32| r.max(0.0);
        let belly = (3.14159265 * v.max(0.02).min(0.98)).sin();
        let sq = 1.0 - puff.beat * smooth(0.15, 0.85, v) * 0.42;
        let from_end = (if ends.0 { v } else { 1.0 }).min(if ends.1 { 1.0 - v } else { 1.0 });
        for i in 0..nu {
            let u = i as f32 / nu as f32;
            let th = (u + twist * v) * 6.2831853;
            let ph = u * g;
            let w = (3.14159265 * ph).sin().abs();
            let arc = (w * (2.0 - w)).max(0.0).sqrt();
            let gore = ph.floor();
            let one = noise(V(gore * 1.7 + seed, 3.0, 0.5));
            let mid = ph - gore - 0.5;
            let mut k = 1.0
                - lobe * (1.0 + 0.35 * one) * (1.0 - arc)
                - slack * (0.10 + 0.55 * w * w * (0.75 + 0.5 * one)) * belly.powf(0.6) * (0.55 + 0.45 * v);
            let pk = 0.010 * (-from_end * 9.0).exp() + 0.022 * slack * (0.3 + 0.7 * belly);
            k += pk
                * w
                * ((mid * 37.0 + 2.4 * noise(V(gore + seed, v * 9.0, 1.0))).sin()
                    + 0.6 * noise(V(ph * 7.0, v * 5.0 + seed, 2.0)));
            k += 0.012 * noise(V(th.cos() * 1.6 + seed, th.sin() * 1.6, v * 3.0));
            let (rf, ro) = (round(r.0) * k * sq, round(r.1) * k * sq);
            s.m.p.push(p + f * (rf * th.cos()) + o * (ro * th.sin()));
            s.q.push(V(v * len, big * th.cos(), big * th.sin()));
            s.uv.push([v, u]);
            s.rib.push((1.0 - w / 0.16).max(0.0));
        }
    }
    weave(nu, nv, true, &mut s.m.t);
    s.m.normals();
    s
}
fn film(b: &Body, l: &Line, rest: &[Fr], fr: &[Fr], fine: f32, sided: &dyn Fn(&str) -> String) -> Sheet {
    let w: Vec<&String> = l.words.iter().filter(|w| *w != ":").collect();
    let n = l.list("n").unwrap_or(vec![40.0, 12.0]);
    let (nv, nu) = (((n[0] * fine) as usize).max(3), ((n.get(1).copied().unwrap_or(12.0) * fine) as usize).max(2));
    let (na, nb) = (sided(w[0]), sided(w[1]));
    let ((a, _), (c, _)) = (rail(&b.bones, fr, &na), rail(&b.bones, fr, &nb));
    let ((a0, _), (c0, _)) = (rail(&b.bones, rest, &na), rail(&b.bones, rest, &nb));
    let (la, lc) = (length(&a0), length(&c0));
    let (bil, sc, rip) = (l.or("billow", 0.0), l.or("scallop", 0.0), l.or("ripple", 0.0));
    let from = l.list("from").unwrap_or(vec![0.0, 1.0]);
    let seed = b.who.seed as f32 * 0.37 + l.no as f32;
    let mut s = blank(Weave::Film);
    let holds = l.or("holds", 0.0);
    let trim = l.or("trim", 0.0);
    for j in 0..=nv {
        let v = j as f32 / nv as f32;
        let t = from[0] + (from[1] - from[0]) * v;
        let at = |p: &[V], t: f32| spline(p, t * (p.len() - 1) as f32);
        let (p, q) = (at(&a, t), at(&c, t));
        let (p1, q1) = (at(&a, (t + 0.01).min(1.0)), at(&c, (t + 0.01).min(1.0)));
        let (p2, q2) = (at(&a, (t - 0.01).max(0.0)), at(&c, (t - 0.01).max(0.0)));
        let wide = (q - p).len();
        let nr = (q - p).cross((p1 - p2) + (q1 - q2)).unit();
        let wide0 = (at(&c0, t) - at(&a0, t)).len();
        let draw = 1.0 - sc * (3.14159265 * v * holds.max(1.0)).sin().abs();
        for i in 0..=nu {
            let u = i as f32 / nu as f32;
            let x = u * draw;
            let (p, q) = if trim > 0.0 {
                let t = t * (1.0 - trim * (3.14159265 * x).sin() * smooth(0.3, 1.0, v));
                (at(&a, t), at(&c, t))
            } else {
                (p, q)
            };
            let bow = (3.14159265 * x).sin();
            let fl = rip
                * wide
                * u
                * ((v * 23.0 + 3.0 * noise(V(v * 4.0, u * 2.0, seed))).sin() * 0.6 + noise(V(v * 11.0 + seed, u * 3.0, 4.0)));
            s.m.p.push(mix(p, q, x) + nr * (bil * wide * bow + fl));
            s.q.push(V(t * 0.5 * (la + lc), x * wide0, 0.0));
            s.uv.push([v, u]);
            s.rib.push(((u - 0.94) / 0.06).max(0.0).max((0.05 - u) / 0.05));
        }
    }
    weave(nu, nv, false, &mut s.m.t);
    s.m.normals();
    s
}
fn cord(b: &Body, l: &Line, rest: &[Fr], fr: &[Fr], fine: f32, sided: &dyn Fn(&str) -> String) -> Sheet {
    let nm = sided(&l.words[0]);
    let (p, id) = rail(&b.bones, fr, &nm);
    let (p0, _) = rail(&b.bones, rest, &nm);
    let len = length(&p0);
    let r = l.list("r").unwrap_or(vec![0.1]);
    let beads = l.or("beads", 0.0);
    let bulge = l.or("bulge", 0.6);
    let nu = ((l.or("nu", 10.0) * fine) as usize).max(3);
    let nv = ((l.or("n", 12.0 * id.len() as f32).max(beads * 7.0) * fine) as usize).max(3);
    let mut s = blank(Weave::Cord);
    let mut e = fr[id[0]].f;
    let seed = l.no as f32 + b.who.seed as f32;
    for j in 0..=nv {
        let v = j as f32 / nv as f32;
        let x = v * (p.len() - 1) as f32;
        let c = spline(&p, x);
        let d = (spline(&p, (x + 0.05).min((p.len() - 1) as f32)) - spline(&p, (x - 0.05).max(0.0))).unit();
        e = (e - d * e.dot(d)).unit();
        let o = d.cross(e);
        let y = v * (r.len().max(2) - 1) as f32;
        let k = (y as usize).min(r.len().max(2) - 2);
        let mut q = if r.len() == 1 { r[0] } else { r[k] + (r[k + 1] - r[k]) * (y - k as f32) };
        let vb = v + if beads > 0.0 { 0.42 / beads * noise(V(v * beads * 0.37, seed * 1.9, 7.0)) } else { 0.0 };
        let bead = if beads > 0.0 {
            let k = (vb * beads).floor();
            (3.14159265 * vb * beads).sin().abs().powi(3)
                * (0.62 + 0.95 * noise(V(k * 0.77 + 0.4, seed * 2.3, 1.5))).max(0.06).min(1.3)
        } else {
            0.0
        };
        q *= 1.0
            + bulge * bead * (0.8 + 0.4 * noise(V((v * beads).floor() * 1.3, seed, 0.5)))
            + 0.10 * noise(V(v * len / r[0].max(1e-4) * 0.4, seed, 1.0));
        if j == nv {
            q *= 0.2;
        }
        for i in 0..nu {
            let th = 6.2831853 * i as f32 / nu as f32;
            s.m.p.push(c + e * (q * th.cos()) + o * (q * th.sin()));
            s.q.push(V(v * len, r[0] * th.cos(), r[0] * th.sin()));
            s.uv.push([v, i as f32 / nu as f32]);
            s.rib.push(bead);
        }
    }
    weave(nu, nv, true, &mut s.m.t);
    s.m.normals();
    s
}
