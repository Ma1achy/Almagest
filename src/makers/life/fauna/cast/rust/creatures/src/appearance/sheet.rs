use crate::{kin::*, pic::*, rig::*, world::*, *};
use ::body::{body::Who, vector::V as F};
use motion::math::{hash, V};
pub fn grown(k: &Kind, w: &World, fine: f32) -> Animal {
    let mut a = Animal::grow(&k.form.record(), Who { seed: k.form.seed & 0xffff, ..Who::default() }, fine, 1000.0, w.g);
    a.name = k.form.name.clone();
    a
}
pub fn dressed(k: &Kind, w: &World, fine: f32) -> Animal {
    let mut a = grown(k, w, fine);
    crate::dress::dress(&mut a, k);
    a
}
pub fn walker(w: &World, lo: f64, hi: f64) -> Option<Kind> {
    (1..400).map(|n| unpicked(w, n)).find(|k| k.form.go.is_empty() && k.mass > lo && k.mass < hi)
}
pub fn bounds(s: &[Sheet]) -> (F, F) {
    let (mut lo, mut hi) = (F::all(1e9), F::all(-1e9));
    for s in s {
        for p in &s.p {
            lo = lo.min(*p);
            hi = hi.max(*p);
        }
    }
    (lo, hi)
}
pub fn posed(a: &Animal, t: f64, press: usize) -> (Vec<Sheet>, V) {
    let land = |_: f64, _: f64| 0.0;
    let v = a.rig.stroll();
    let way = a.rig.way(vec![Act { t: 0.0, speed: v, yaw: 0.0, over: 1.0, bow: 0.0 }], 0.0, 0.0, t + 1.0, &land);
    let p = a.rig.pose(&a.b, &way, t, &land);
    (a.sheets(&p.fr, press), way.place(t).0)
}
pub fn unpicked(w: &World, n: u64) -> Kind {
    attempt(w, n, 0)
}
pub fn kept(w: &World, n: u64, fine: f32, near: &[Vec<f32>]) -> (Kind, Animal, crate::taste::Mark, Vec<String>) {
    use crate::taste::*;
    let mut no = vec![];
    let mut best: Option<(f64, Kind, Animal, Mark)> = None;
    for t in 0..6 {
        let k = attempt(w, n, t);
        let a = dressed(&k, w, fine);
        let m = {
            let mut m = read(&posed(&a, still(&a), 0).0, near);
            m.fault = fault(&a, &k, w);
            m
        };
        let s = score(&m) - m.fault.is_some() as u8 as f64 * 10.0;
        if s > 0.0 {
            return (k, a, m, no);
        }
        no.push(format!("{}: {}", k.form.name, m.fault.clone().unwrap_or(format!("outline {s:.2}"))));
        if best.as_ref().is_none_or(|b| s > b.0) {
            best = Some((s, k, a, m));
        }
    }
    let b = best.expect("the first of six attempts sets the best score");
    (b.1, b.2, b.3, no)
}
pub fn still(a: &Animal) -> f64 {
    if let crate::locomotion::Mode::Fly { hz, .. } = a.rig.mode {
        return 1.06 / hz;
    }
    1.37 / (a.rig.hip.max(0.05)).recip().sqrt().max(0.2) + 0.3
}
pub fn attempt(w: &World, n: u64, t: u64) -> Kind {
    let l = Lot(hash(w.seed, hash(n, 0x5EE7)));
    let f = Family::new(w, l.pick(1, &[1.0, 0.8, 0.6]) as u64);
    let p = places(w);
    let weights: Vec<f64> = p.iter().map(|q| q.feed.powf(0.25)).collect();
    let q = &p[l.pick(2, &weights)];
    species(&f, q, if t == 0 { n } else { hash(n, 1000 + t) })
}
pub fn rod(a: F, b: F, r: f32) -> Sheet {
    let d = (b - a).unit();
    let u = d.cross(F(0.0, 0.0, 1.0)).unit();
    let v = u.cross(d);
    let n = 14u32;
    let mut p = vec![];
    let mut t = vec![];
    for i in 0..n {
        let q = 6.2831853 * i as f32 / n as f32;
        let o = u * (r * q.cos()) + v * (r * q.sin() - r);
        p.push(a + o);
        p.push(b + o);
        let k = (i + 1) % n;
        t.push([2 * i, 2 * i + 1, 2 * k]);
        t.push([2 * k, 2 * i + 1, 2 * k + 1]);
    }
    Sheet::plain(p, t, F(0.14, 0.11, 0.08))
}
