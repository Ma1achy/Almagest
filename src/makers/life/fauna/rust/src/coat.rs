//! source: cloud/animals-2 540087f4c
use crate::body::{body::*, flesh::Tie, vector::*, par, record::*};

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
    KEYS.iter().position(|x| *x == k).expect("the coat keys cover every property in the bundled coat")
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
                    let g =
                        |i: usize| v[i.min(v.len() - 1)].parse::<f32>().expect("the embedded coat gives numeric pigment levels");
                    o.push((key(&format!("{k}{i}")), g(a) + (g(a + 1) - g(a)) * (x - a as f32)));
                }
            }
            "hide" => {
                for (i, c) in ["r", "g", "b"].iter().enumerate() {
                    o.push((key(&format!("hide-{c}")), v[i].parse().expect("the embedded coat gives numeric hide colours")));
                }
            }
            "r" | "soft" | "rough" | "on" | "edge" | "turn" | "s" => {}
            _ => o.push((key(k), v[0].parse().expect("each scalar property of the bundled coat is numeric"))),
        }
    }
    o
}
pub fn lay(l: &Line, p: &mut Paint) {
    for (i, v) in sets(l) {
        p[i] = v;
    }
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
                        let t: Vec<Tie> = crate::body::flesh::ties(&b.bones, &l.words, sd, l.no);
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
