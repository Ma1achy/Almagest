use super::{
    globe::*,
    land::*,
    math::*,
    mats::*,
    mesh::*,
    parts::*,
    record::*,
    scenes::{cam, g, sun, O},
    trace::*,
};
fn vec3(j: &J, k: &str, or: V) -> V {
    match j.get(k) {
        Some(J::L(_)) => v(j.n(&format!("{k}.0"), 0.), j.n(&format!("{k}.1"), 0.), j.n(&format!("{k}.2"), 0.)),
        _ => or,
    }
}
pub fn stuff(n: &str) -> K {
    match n {
        "SILK" => K::SILK,
        "WHITE" => K::WHITE,
        "CLOTH" => K::CLOTH,
        "STEEL" => K::STEEL,
        "MIRROR" => K::MIRROR,
        "ALU" => K::ALU,
        "COPPER" => K::COPPER,
        "GLASS" => K::GLASS,
        "FOIL" => K::FOIL,
        "PANE" => K::PANE,
        "SLAG" => K::SLAG,
        "REDROCK" => K::REDROCK,
        "SHELL" => K::SHELL,
        _ => K::HULL,
    }
}
pub fn all() -> J {
    J::read(&crate::files::read(format!("{}/kinds.json", Rec::dir())).expect("base/kinds.json is embedded"))
        .expect("the built-in kinds table is JSON")
}
pub fn names(j: &J) -> Vec<String> {
    match j.get("kinds") {
        Some(J::O(m)) => m.keys().cloned().collect(),
        _ => vec![],
    }
}
fn list(j: &J, k: &str) -> Vec<J> {
    match j.get(k) {
        Some(J::L(l)) => l.clone(),
        _ => vec![],
    }
}
const Y: V = v(0., 1., 0.);
fn turny(at: V, face: V) -> T {
    let z = face.norm();
    T::new(M::look(z, if z.0.abs() > 0.9 { Y } else { v(1., 0., 0.) }), at)
}
pub fn moved(s: &mut Scene, n0: usize, t: &T) {
    let old: Vec<Inst> = s.inst.drain(n0..).collect();
    for i in old {
        s.put(i.mesh, t.then(&i.t), i.seed)
    }
}
include!("kind_parts.rs");
pub fn kind(s: &mut Scene, j: &J, id: &str) {
    let e = j.get("kinds").and_then(|k| k.get(id)).expect("the row request checks its names against the same kinds table");
    let h = Hand::of(&Rec::load("drum-city"));
    let whole = e.s("whole", "");
    (|| {
        Some(match whole.as_str() {
            "" => {
                let mut m = Mesh::new();
                for (i, p) in list(e, "parts").iter().enumerate() {
                    let sd = hash2(i as u64, id.len() as u64 * 31);
                    if p.s("p", "") == "from" {
                        let from = j.get("kinds").and_then(|k| k.get(&p.s("kind", ""))).expect("lent from a kind that is there");
                        let only = p.s("only", "");
                        let mut o = Mesh::new();
                        for q in list(from, "parts").iter().filter(|q| only.split(',').any(|x| x == q.s("p", ""))) {
                            part(s, &mut o, q, &h, sd)
                        }
                        m.add(&o, &T::new(M::ONE.scale(p.n("size", 1.0)), vec3(p, "move", V::default())))
                    } else {
                        part(s, &mut m, p, &h, sd)
                    }
                }
                s.place(m, T::ONE)
            }
            "cycler" => {
                let n = s.lamps.len();
                super::cycler::whole(s, 0.0, v(0.5, 0.4, 0.8).norm());
                s.lamps.truncate(n)
            }
            "raft" => {
                let r = Rec::load("cloud-raft");
                let n = s.inst.len();
                super::raft::build(s, &r, false, v(1e7, 0., 0.));
                moved(s, n, &T::new(M(v(1., 0., 0.), v(0., 0., -1.), Y), V::default()))
            }
            "wheel" => {
                let r = Rec::load("wheel-valley");
                let w = super::wheel::Wheel::of(&r);
                super::wheel::build(s, &r, &w, &T::ONE, true, false);
                super::wheel::still(s, &r, &w, v(0.9, 0.3, 0.5).norm())
            }
            "bag" => {
                let r = Rec::load("bag-roost");
                let w = super::bag::Bag::of(&r);
                super::bag::build(s, &r, &w, &T::ONE, false, true, 0.0, false);
                super::bag::still(s, &r, &w, v(0.5, 0.4, 0.8).norm())
            }
            "pair" => {
                let r = Rec::load("pair-valleys");
                let w = super::pair::Drum::of(&r, 0.55);
                super::pair::build(s, &r, &w, &T::ONE, false, 0.0);
                let n = s.inst.len();
                super::pair::build(s, &r, &w, &T::new(M::rot(Y, 1.0), V::default()), false, 0.0);
                moved(s, n, &T::at(v(9.2 * r.radius, 0., 0.)))
            }
            _ => return None,
        })
    })()
    .expect("the kinds table references built-in structures")
}
pub fn tower(m: &mut Mesh, at: V) {
    let mut z = 0.0;
    let mut w = 58.0;
    for i in 0..6 {
        let h = [70.0, 62.0, 56.0, 50.0, 42.0, 30.0][i];
        m.block(&T::new(M(v(1., 0., 0.), v(0., 0., -1.), Y), at + Y * (z + h * 0.5)), v(w, w, h), 0.6, K::CITY);
        m.block(&T::new(M(v(1., 0., 0.), v(0., 0., -1.), Y), at + Y * (z + h)), v(w + 1.5, w + 1.5, 1.6), 0.2, K::CONC);
        z += h;
        w *= 0.86
    }
    m.tube(at + Y * z, at + Y * (z + 22.0), 0.9, 8, K::STEEL)
}
pub fn mountain(at: V) -> Mesh {
    let n = 420;
    let (w, hi) = (3600.0, 3200.0);
    let f = move |x: f64, z: f64| {
        let d = (x * x + z * z).sqrt() / w;
        let q = v(x / 1900.0, z / 1900.0, 0.3);
        let rg: f64 = (0..7)
            .map(|i| {
                let k = 2.03f64.powi(i);
                0.5f64.powi(i) * (0.5 - noise(q * k + V::all(i as f64 * 7.0), 31).abs())
            })
            .sum();
        hi * ((1.0 - d).max(0.0).powf(1.35) * (0.72 + 0.42 * rg) + 0.05 * rg * (1.0 - d).clamp(0.0, 1.0))
    };
    let mut m = net(0., 0., 20.0, w, n, 0.0, TAU, 700, &f, &|x, z| {
        let h = f(x, z);
        let sl = ((f(x + 20., z) - h).powi(2) + (f(x, z + 20.) - h).powi(2)).sqrt() / 20.0;
        if h > hi * 0.55 && sl < 1.15 {
            K::LIME
        } else if h < hi * 0.22 && sl < 0.7 {
            K::GRASS
        } else {
            K::ROCK
        }
    });
    let t = T::new(M(v(1., 0., 0.), v(0., 0., -1.), Y), at);
    let mut o = Mesh::new();
    o.add(&m, &t);
    m.t.clear();
    o
}
pub fn row(o: &O) -> (Scene, Cam) {
    let j = all();
    let mut s = Scene::new();
    {
        let mut q = sun(v(0.75, 0.42, 0.75), 1.0);
        q.temp = g(o, "star", 5772.0);
        if q.temp < 5000.0 {
            q.rad *= (5772.0 / q.temp).powi(2) * g(o, "light", 0.33f64).sqrt()
        }
        s.suns.push(q)
    }
    s.stars = 0.0;
    let ids: Vec<String> = o["ids"].split(',').map(|x| x.to_string()).collect();
    let wide = g(o, "wide", 3000.0);
    let tilt = g(o, "tilt", 0.45);
    let mut m = Mesh::new();
    for (i, id) in ids.iter().enumerate() {
        let at = v(g(o, &format!("x{i}"), 0.0), g(o, &format!("y{i}"), 0.0), 0.);
        let n = s.inst.len();
        match id.as_str() {
            "tower" => tower(&mut m, at),
            "mountain" => {
                let q = mountain(at);
                s.place(q, T::ONE)
            }
            "person" => person2(&mut m, at),
            _ => {
                kind(&mut s, &j, id);
                let up = matches!(id.as_str(), "cloud-raft" | "thrower");
                let r = if up {
                    M::rot(v(1., 0., 0.), 0.12)
                } else {
                    M::rot(v(1., 0., 0.), tilt + g(o, &format!("t{i}"), 0.0))
                        .mul(&M::rot(v(0., 0., 1.), g(o, &format!("s{i}"), 0.35)))
                };
                moved(&mut s, n, &T::new(r, at))
            }
        }
    }
    s.place(m, T::ONE);
    {
        let mut p = Globe::new(v(-3.2e6, -4.5e6, 9.5e6), 6.36e6, Kind::Living, 4);
        p.cloud = 0.9;
        s.far.push(Box::new(p));
    }
    let d = wide * 14.0;
    let c = v(g(o, "cx", 0.0), g(o, "cy", 0.0), 0.);
    (s, Cam { eye: c + v(0., 0., d), look: c, up: Y, lens: 36.0 * d / wide, open: 0.0, sharp: 10.0 })
}
fn person2(m: &mut Mesh, at: V) {
    suited(m, &T::new(M(v(1., 0., 0.), v(0., 0., -1.), Y), at), 3)
}

include!("vast.rs");
#[cfg(test)]
mod tests {
    use super::*;
    use crate::base::{budget::*, hollow::*};
    #[test]
    fn every_listed_kind_grows_and_is_as_large_as_it_says() {
        let j = all();
        let n = names(&j);
        assert!(n.len() >= 17);
        for id in n {
            let e = j.get("kinds").unwrap().get(&id).unwrap();
            if e.s("whole", "") != "" {
                continue;
            }
            let mut s = Scene::new();
            kind(&mut s, &j, &id);
            let mut lo = V::all(1e9);
            let mut hi = V::all(-1e9);
            for i in &s.inst {
                let m = &s.meshes[i.mesh];
                if m.t.is_empty() {
                    continue;
                }
                for k in 0..8 {
                    let q = i.t.ap(v(
                        if k & 1 == 0 { m.lo.0 } else { m.hi.0 },
                        if k & 2 == 0 { m.lo.1 } else { m.hi.1 },
                        if k & 4 == 0 { m.lo.2 } else { m.hi.2 },
                    ));
                    lo = v(lo.0.min(q.0), lo.1.min(q.1), lo.2.min(q.2));
                    hi = v(hi.0.max(q.0), hi.1.max(q.1), hi.2.max(q.2))
                }
            }
            let d = (hi - lo).max();
            let say = e.n("span", 0.0);
            assert!(d > say * 0.6 && d < say * 1.8, "{id}: {d} against {say}")
        }
    }
    #[test]
    fn same_seed_same_kind() {
        let j = all();
        let f = || {
            let mut s = Scene::new();
            kind(&mut s, &j, "blown-lobes");
            s.meshes
                .iter()
                .flat_map(|m| {
                    m.t.iter().flat_map(|t| t.p.iter().flatten().map(|x| x.to_bits()).collect::<Vec<_>>()).collect::<Vec<_>>()
                })
                .collect::<Vec<u32>>()
        };
        assert!(f() == f())
    }
    #[test]
    fn up_is_toward_the_axis_and_frames_are_square() {
        let h = std::sync::Arc::new(|_: f64, _: f64| 0.0);
        for sh in
            [Shape::Wheel { big: 862.0, w: 50.0 }, Shape::Drum { big: 900.0, w: 500.0 }, Shape::Strip { big: 1600.0, mid: 2.1 }]
        {
            let f = Floor { shape: sh.clone(), high: h.clone() };
            for (u, x) in [(0.0, 0.0), (400.0, 30.0), (-900.0, -44.0)] {
                let t = f.at(u, x, 0.0);
                let to = -v(t.p.0, 0., t.p.2).norm();
                assert!(t.m.2.dot(to) > 1.0 - 1e-12);
                assert!(t.m.0.cross(t.m.1).dot(t.m.2) > 1.0 - 1e-9);
                let e = f.at(u, x, 10.0);
                assert!(((e.p - t.p).len() - 10.0).abs() < 1e-9);
                let a = f.at(u + 0.01, x, 0.0).p - t.p;
                assert!((a.len() - 0.01).abs() < 1e-6 && a.norm().dot(t.m.0) > 0.999)
            }
        }
    }
    #[test]
    fn mirror_light_comes_down_from_the_axis() {
        let b = Band::new(BandKind::Visible);
        let s = crate::base::wheel::day(0.0, 1.0, 0.0);
        let p = v(300.0, 12.0, -800.0);
        let (d, _, e) = s.see(p, &b);
        assert!(d.dot(-v(p.0, 0., p.2).norm()) > 0.999);
        assert!(e.1 > 100.0 && e.1 < 170.0)
    }
    #[test]
    fn wheel_fins_and_cells_meet_the_budget() {
        let r = Rec::load("wheel-valley");
        let w = crate::base::wheel::Wheel::of(&r);
        let b = budget(&r);
        let mut s = Scene::new();
        crate::base::wheel::still(&mut s, &r, &w, v(1.0, 0.2, 0.0).norm());
        let area = |k: K| {
            s.inst
                .iter()
                .map(|i| {
                    s.meshes[i.mesh]
                        .t
                        .iter()
                        .filter(|t| t.mat == k as u16)
                        .map(|t| {
                            let g = |j: usize| v(t.p[j][0] as f64, t.p[j][1] as f64, t.p[j][2] as f64);
                            (g(1) - g(0)).cross(g(2) - g(0)).len() * 0.5
                        })
                        .sum::<f64>()
                })
                .sum::<f64>()
        };
        let f = area(K::RAD) / 2.0 / b.radiate;
        assert!(f > 0.95 && f < 1.3, "fins {f}");
        let c = area(K::CELL) / 2.0 / b.collect;
        assert!(c > 0.85 && c < 1.3, "cells {c}")
    }
    #[test]
    fn left_ship_only_loses() {
        let r = Rec::load("long-way");
        let h = Hand::of(&r);
        let n = |y: f64| {
            let mut s = Scene::new();
            crate::base::cycler::shell(&mut s, &crate::base::cycler::Ring::of(&r, y), &T::ONE, &h, 1);
            s.meshes[0].t.iter().filter(|t| t.mat == K::GLASS as u16).count()
        };
        let (a, b, c) = (n(0.0), n(100.0), n(400.0));
        assert!(a > b && b > c && c > 0, "{a} {b} {c}")
    }
}
