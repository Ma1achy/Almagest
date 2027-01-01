use super::super::{
    grow::*,
    kit::*,
    math::*,
    mats::*,
    mesh::Mesh,
    parts::{self, Hand},
    record::{Rec, J},
    size::*,
};
use super::{read::*, region::*, solid::*};

struct Shop<'a> {
    j: &'a J,
    st: Style,
    hd: Hand,
    level: f64,
    seed: u64,
    bells: Vec<(J, Vec<T>)>,
    kin: u16,
}
fn stuff(p: &J, key: &str, or: K) -> K {
    p.get(key).map_or(or, |k| if let J::S(s) = k { by(s) } else { or })
}
fn moved_by(j: &J, way: Way) -> T {
    let r = row(j, "turn");
    let turn = if r.len() < 4 { M::ONE } else { M::rot(v(r[0], r[1], r[2]), r[3].to_radians()) };
    T::new(turn, point(j, "by", way))
}
fn across(t: &T) -> T {
    let flip = |a: V| v(-a.0, a.1, a.2);
    T::new(M::look(flip(t.m.2), flip(t.m.0)), flip(t.p))
}
fn bell_kind(p: &J) -> J {
    let J::O(all) = p else { return J::Nil };
    J::O(all.iter().filter(|(k, _)| !["at", "dir", "round", "both", "mirror", "source", "turn", "by"].contains(&k.as_str())).map(|(k, x)| (k.clone(), x.clone())).collect())
}
fn form_of(kind: &J, way: Way) -> J {
    let J::O(all) = kind else { return J::Nil };
    let force = ["places", "stage", "thrust", "pc", "small", "as", "when", "unless"];
    let mut form: std::collections::BTreeMap<String, J> = all.iter().filter(|(k, _)| !force.contains(&k.as_str())).map(|(k, x)| (k.clone(), x.clone())).collect();
    form.insert("way".into(), J::N(way.0));
    J::O(form)
}
fn same(a: &J, b: &J) -> bool {
    match (a, b) {
        (J::N(a), J::N(b)) => a == b,
        (J::S(a), J::S(b)) => a == b,
        (J::B(a), J::B(b)) => a == b,
        (J::L(a), J::L(b)) => a.len() == b.len() && a.iter().zip(b).all(|(a, b)| same(a, b)),
        (J::O(a), J::O(b)) => a.len() == b.len() && a.iter().zip(b).all(|(a, b)| a.0 == b.0 && same(a.1, b.1)),
        (J::Nil, J::Nil) => true,
        _ => false,
    }
}
impl Shop<'_> {
    fn asked(&self, p: &J) -> bool {
        let on = |k: String| self.j.n(&format!("state.{k}"), 0.0) > 0.02;
        p.get("when").map_or(true, |_| on(p.s("when", ""))) && p.get("unless").map_or(true, |_| !on(p.s("unless", "")))
    }
    fn body(&mut self, parts: &[J], way: Way) -> Mesh {
        let mut m = Mesh::new();
        for p in parts {
            if !self.asked(p) {
                continue;
            }
            match p.s("as", "").as_str() {
                "mark" => {
                    self.kin += 1;
                    m = mark(p, way, m, stuff(p, "k", K::BLACK), self.kin)
                }
                "inlay" => {
                    let area = Region::read(p, way);
                    let (mut cut, rest) = area.divide(m);
                    for t in &mut cut.t {
                        t.mat = stuff(p, "k", K::DARK) as u16
                    }
                    m = rest;
                    m.t.append(&mut area.sink(cut, p.n("deep", 0.03), stuff(p, "rim", K::DARK)).t)
                }
                "gone" => m = Region::read(p, way).divide(m).1,
                "leaf" => {
                    let (cut, rest) = Region::read(p, way).divide(m);
                    m = rest;
                    m.t.append(&mut self.leaf(p, way, cut).t)
                }
                _ => {
                    let had: Vec<usize> = self.bells.iter().map(|b| b.1.len()).collect();
                    let one = self.part(p, way);
                    let (both, flip) = (p.n("both", 0.0) > 0.0, p.n("mirror", 0.0) > 0.0);
                    let mut ways: Vec<(T, bool)> = vec![];
                    let n = p.n("round.n", 1.0).max(1.0) as usize;
                    let own = moved_by(p, way);
                    for i in 0..n {
                        let turn = p.n("round.from", 0.0) + p.n("round.step", 360.0 / n as f64) * i as f64;
                        let t = T::new(M::rot(v(0., 0., 1.), turn.to_radians()), V::default()).then(&own);
                        if !flip {
                            m.add(&one, &t);
                            ways.push((t, false))
                        }
                        if both || flip {
                            m.add(&mirrored(&one), &t);
                            ways.push((t, true))
                        }
                    }
                    for (bell, places) in self.bells.iter_mut().zip(had.into_iter().chain(std::iter::repeat(0))) {
                        let new = bell.1.split_off(places);
                        bell.1.extend(ways.iter().flat_map(|(t, flip)| new.iter().map(move |at| t.then(&if *flip { across(at) } else { *at }))))
                    }
                }
            }
        }
        m
    }
    fn leaf(&self, p: &J, way: Way, cut: Mesh) -> Mesh {
        let (a, b) = (point(p, "hinge.0", way), point(p, "hinge.1", way));
        let open = self.j.n(&format!("state.{}", p.s("state", "open")), 0.0).clamp(0.0, 1.0);
        let turn = M::rot(b - a, (p.n("angle", 90.0) * open).to_radians());
        let t = T::new(turn, a - turn.ap(a));
        let mut o = Mesh::new();
        o.add(&cut, &t);
        if open > 0.02 {
            let mut lining = Mesh { t: cut.t };
            let deep = p.n("thick", 0.09) as f32;
            for q in &mut lining.t {
                for k in 0..3 {
                    for i in 0..3 {
                        q.p[k][i] -= q.n[k][i] * deep
                    }
                }
                q.mat = stuff(p, "lining", K::RAD) as u16
            }
            turn_over(&mut lining);
            o.add(&lining, &t)
        }
        o
    }
    fn part(&mut self, p: &J, way: Way) -> Mesh {
        let k = stuff(p, "k", self.st.tank);
        let mut m = Mesh::new();
        let ends = |a: &str| point(p, a, way);
        match p.s("as", "").as_str() {
            "body" => m = self.body(&list(p, "parts"), way),
            "copies" => {
                let places = rows(p, "places");
                let at = places.iter().map(|q| T::new(M::rot(v(0., 0., 1.), q.get(3).copied().unwrap_or(0.0).to_radians()), way.point(q))).collect();
                self.bells.push((p.clone(), at))
            }
            "turned" => {
                self.kin += 1;
                m = turned(p, way, k, self.kin)
            }
            "hull" => m = hull(p, way, k),
            "wing" => m = wing(p, way, k),
            "plate" => m = plate(p, way, k),
            "tunnel" => m = tunnel(p, way, k),
            "lattice" => m = lattice(p, way, k),
            "bell" => {
                let dir = Some(point(p, "dir", way)).filter(|d| d.len() > 0.0).unwrap_or(v(0., 0., -1.)).norm();
                let at = T::new(M::look(-dir, v(1., 0., 0.)), point(p, "at", way));
                let kind = bell_kind(p);
                match self.bells.iter_mut().find(|b| same(&b.0, &kind)) {
                    Some(b) => b.1.push(at),
                    None => self.bells.push((kind, vec![at])),
                }
            }
            "rod" => m.rod(ends("from"), ends("to"), p.n("r", 0.05), 14, k),
            "cone" => m.cone(ends("from"), ends("to"), p.n("r", 0.1), p.n("r2", 0.1), 24, true, k),
            "pipe" => {
                let q: Vec<V> = rows(p, "path").iter().map(|q| way.point(q)).collect();
                let steps = p.n("soft", 1.0) as usize;
                let line = if steps > 1 { super::curve::smooth(&q, steps, &|_| false) } else { q };
                m.sweep(&line, p.n("r", 0.05), 14, k)
            }
            "ball" => m.ball(&tt(ends("at")), p.n("r", 0.1), 32, k),
            "torus" => m.torus(&T::new(M::look(Some(ends("n")).filter(|n| n.len() > 0.0).unwrap_or(v(0., 0., 1.)), v(1., 0., 0.)), ends("at")), p.n("r", 1.0), p.n("r2", 0.05), 64, 10, k),
            "box" => {
                let s = row(p, "size");
                let n = Some(ends("n")).filter(|n| n.len() > 0.0).unwrap_or(v(0., 0., 1.));
                let x = Some(ends("x")).filter(|n| n.len() > 0.0).unwrap_or(v(1., 0., 0.));
                m.block(&T::new(M::look(n, x), ends("at")), v(s[0], s[1], s[2]), p.n("bevel", 0.01), k)
            }
            "module" => {
                let sizes = parts::Mod { r: p.n("r", 2.0), len: p.n("long", 6.0), windows: 0, boxes: p.n("boxes", 5.0) as usize, ends: [false, true], sides: vec![] };
                parts::module(&mut m, &tt(ends("at")), &sizes, &self.hd, self.seed)
            }
            "port" => parts::port(&mut m, &face(ends("at"), ends("n"), v(0., 0., 1.)), p.n("r", 0.55), &self.hd, false),
            "arm" => {
                let q: Vec<V> = rows(p, "path").iter().map(|q| way.point(q)).collect();
                parts::arm(&mut m, &q, p.n("r", 0.17))
            }
            "quad" => quad(&mut m, &face(ends("at"), ends("n"), v(0., 0., 1.)), p.n("size", 0.5), k),
            _ => {}
        }
        m
    }
}
impl Shop<'_> {
    fn bell(&self, p: &J, seed: u64) -> Mesh {
        let mut m = Mesh::new();
        let (re, rt) = (p.n("re", 1.0), p.n("rt", 0.25));
        engine_of(&mut m, &T::ONE, re, rt, p.n("long", 2.75 * (re - rt)), burn(&p.s("burn", "kero")), p.n("year", self.level), &self.st, seed);
        let coat = pairs(p, "coat");
        if !coat.is_empty() {
            m.turned(&T::ONE, &coat, 48, 0.0, TAU, 0.6, stuff(p, "coat_k", K::FOIL))
        }
        m
    }
}
fn fire(p: &J, at: &T, piece: usize) -> Fire {
    let (re, rt) = (p.n("re", 1.0), p.n("rt", 0.25));
    Fire {
        p: at.p,
        dir: -at.m.2,
        re,
        burn: burn(&p.s("burn", "kero")),
        thrust: p.n("thrust", 0.0),
        piece,
        stage: p.n("stage", 0.0) as usize,
        eps: (re / rt).powi(2),
        pc: p.n("pc", 7e6),
        small: p.n("small", 0.0) > 0.0,
    }
}
pub fn measured(j: &J, r: &Rec) -> Craft {
    let mut c = Craft { id: r.id.clone(), ..Default::default() };
    let level = j.n("craft.level", j.n("when", 2020.0));
    let world = World::of(j);
    let mut shop = Shop { j, st: style(j, r, level), hd: Hand::of(r), level, seed: r.seed, bells: vec![], kin: 0 };
    let cold = world.air > 0.1 && world.t > 240.0;
    let mut made: Vec<(J, std::rc::Rc<Mesh>)> = vec![];
    for g in list(j, "measured.pieces") {
        let way = Way(if g.n("aft", 0.0) > 0.0 { -1.0 } else { 1.0 });
        let m = shop.body(&list(&g, "parts"), way);
        let (frost, soot, flights) = (row(&g, "frost"), row(&g, "soot"), j.n("state.flights", 0.0));
        let wear = Wear {
            frost: if frost.len() == 2 && cold { j.n("state.pad", 0.0) } else { 0.0 },
            fz: if frost.len() == 2 { (frost[0], frost[1]) } else { (0.0, 0.0) },
            soot: if soot.len() == 2 && flights > 0.0 { soot_after(flights) } else { 0.0 },
            sz: if soot.len() == 2 { (soot[0], soot[1]) } else { (0.0, 1.0) },
            age: j.n("state.age", 0.0),
            ..CLEAN
        };
        let id = c.piece(&g.s("name", "body"), m, wear);
        c.pieces[id].sun_weeks = j.n("state.sun_weeks", g.n("sun_weeks", 0.0));
        c.pieces[id].worn = g.n("worn", 0.0);
        c.pieces[id].at = T::at(point(&g, "at", Way(1.0)));
        for (n, (kind, places)) in std::mem::take(&mut shop.bells).into_iter().enumerate() {
            c.fires.extend(places.iter().filter(|_| kind.get("thrust").is_some()).map(|at| fire(&kind, at, id)));
            let form = form_of(&kind, way);
            let known = made.iter().find(|m| same(&m.0, &form)).map(|m| m.1.clone());
            let m = known.unwrap_or_else(|| {
                let m = std::rc::Rc::new(if kind.get("parts").is_some() { shop.body(&list(&kind, "parts"), way) } else { shop.bell(&kind, r.seed + (id * 16 + n) as u64) });
                made.push((form, m.clone()));
                m
            });
            c.pieces[id].same.push(Same { m, at: places })
        }
    }
    c.joints = row(j, "measured.joints");
    let (low, high) = c.bounds();
    c.tall = high.2;
    c.wide = high.0.max(high.1).max(-low.0).max(-low.1);
    if let Some(J::O(facts)) = j.get("measured.facts") {
        for (name, x) in facts {
            if let J::N(x) = x {
                c.fact(name, *x)
            }
        }
    }
    let lit = j.n("measured.lit", 0.0) as usize;
    let push = c.fires.iter().filter(|f| f.stage <= lit).map(|f| f.thrust).sum();
    c.fact("thrust", push);
    c
}
