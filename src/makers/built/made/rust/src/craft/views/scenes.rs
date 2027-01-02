use super::{
    fire::*,
    globe::*,
    grow::*,
    kit::*,
    land,
    math::*,
    mats::*,
    mesh::*,
    pad,
    parts::{self, Hand},
    record::*,
    size::*,
    trace::*,
};
use std::collections::BTreeMap;
pub type O = BTreeMap<String, String>;
pub const AU: f64 = crate::constants::ASTRONOMICAL_UNIT_M;
pub fn g(o: &O, k: &str, d: f64) -> f64 {
    o.get(k).map_or(d, |v| v.parse().expect("request parsing checks numeric options before growth"))
}
pub fn cam(eye: V, look: V, up: V, lens: f64) -> Cam {
    Cam { eye, look, up, lens, open: 0.0, sharp: 10.0 }
}
pub fn sun(d: V, au: f64) -> Sun {
    Sun { at: d.norm() * (AU * au), rad: crate::constants::SOLAR_RADIUS_M, temp: 5772.0, share: 1.0, via: None }
}
pub fn text(p: &str) -> String {
    crate::files::read(p).expect("the craft catalogue and its referenced people are embedded")
}
pub fn home() -> String {
    "craft".into()
}
pub fn load(id: &str, more: &[(String, String)]) -> (J, Rec) {
    let mut j = J::read(&text(&format!("{}/{id}.json", home()))).expect("the requested craft is an embedded JSON record");
    for (k, x) in more {
        set(&mut j, k, x)
    }
    let who = j.s("people", "harbour-city-now");
    let a = format!("{}/peoples/{who}.json", home());
    let b = format!("base/peoples/{who}.json");
    let p = J::read(&crate::files::read(&a).unwrap_or_else(|_| text(&b)))
        .expect("the corresponding people record is embedded as JSON");
    let r = Rec::join(j.clone(), p);
    (j, r)
}
pub fn set(j: &mut J, path: &str, x: &str) {
    let mut at = j;
    let ks: Vec<&str> = path.split('.').collect();
    for (i, k) in ks.iter().enumerate() {
        let J::O(m) = at else { return };
        if i + 1 == ks.len() {
            m.insert(k.to_string(), x.parse::<f64>().map(J::N).unwrap_or(J::S(x.into())));
            return;
        }
        at = m.entry(k.to_string()).or_insert_with(|| J::O(BTreeMap::new()))
    }
}
#[cfg(test)]
pub fn make(id: &str, more: &[(String, String)]) -> Craft {
    try_make(id, more).expect("the craft under test must fit")
}
fn try_make(id: &str, more: &[(String, String)]) -> Result<Craft, crate::request::Fault> {
    let (j, r) = load(id, more);
    grown(&j, &r)
}
fn flown(id: &str, more: &[(String, String)]) -> Result<Craft, crate::request::Fault> {
    let (j, r) = load(id, more);
    let mut c = grown(&j, &r)?;
    if c.design.is_none() {
        c.design = Some(design(&j))
    }
    Ok(c)
}
pub fn parted(id: &str, more: &[(String, String)]) -> Result<Craft, crate::request::Fault> {
    let (j, r) = load(id, more);
    let mut c = grown(&j, &r)?;
    if c.flight.is_none() {
        let d = c.design.take().unwrap_or_else(|| design(&j));
        c.flight = Some(super::staging::Flight::of_design(&c, &d))
    }
    Ok(c)
}
pub fn grown(j: &J, r: &Rec) -> Result<Craft, crate::request::Fault> {
    let mut c = grown_(j, r)?;
    c.native = r.people.starts_with("harbour") || r.people.starts_with("people");
    let level = j.n("craft.level", j.n("when", 2020.0));
    c.style = Some(style(j, r, level));
    c.level = level;
    c.flight = super::staging::Flight::read(j, World::of(j));
    if j.n("state.cold", 0.0) > 0.0 {
        for p in &mut c.pieces {
            for t in &mut p.m.t {
                if t.mat == K::GLOWRAD as u16 {
                    t.mat = K::HOTRAD as u16
                }
            }
        }
    }
    Ok(c)
}
fn grown_(j: &J, r: &Rec) -> Result<Craft, crate::request::Fault> {
    if j.get("measured").is_some() {
        return Ok(super::measured::measured(j, r));
    }
    Ok(match r.kind.as_str() {
        "lander" => lander(j, r)?,
        "ship" => super::ship::ship(j, r),
        "rover" => super::small::rover(j, r),
        "tug" => super::small::tug(j, r),
        _ => rocket(j, r, &design(j)),
    })
}
pub fn changes(o: &O) -> Vec<(String, String)> {
    o.iter().filter_map(|(k, x)| k.strip_prefix("set.").map(|k| (k.to_string(), x.clone()))).collect()
}
pub struct Studio(pub f64);
impl Far for Studio {
    fn look(&self, b: &Band, _: &[Sun], _: V, d: V, far: f64, _: f64, rough: bool, _: f64) -> Option<Seen> {
        if far < 1e29 {
            return None;
        }
        let k = self.0 * if rough { 0.55 + 0.45 * d.2 } else { 0.62 + 0.10 * d.2 };
        Some(Seen { light: b.body(5772.0) * (k / b.body(5772.0).lum()), through: V::default(), near: 1e30 })
    }
    fn shade(&self, _: &Band, _: V, _: V) -> V {
        V::all(1.0)
    }
}
pub fn look(o: &O) -> Result<(Scene, Cam), crate::request::Fault> {
    let c = try_make(&o["id"], &changes(o))?;
    let mut s = Scene::new();
    let keep = c.kept(o.get("only"));
    if !c.pieces.iter().any(|p| keep(&p.name)) {
        return Err(crate::request::Fault::InvalidRecord);
    }
    c.put(&mut s, &T::ONE, &keep);
    for l in &c.lamps {
        s.lamp(l.0, l.1, l.2, l.3)
    }
    let (lo, hi) = c.bounds_of(&keep);
    let mid = (lo + hi) * 0.5;
    let size = (hi - lo).len() * 0.5;
    let (az, el) = (g(o, "az", 30.0).to_radians(), g(o, "el", 8.0).to_radians());
    let lens = g(o, "lens", 60.0);
    let (sa, se) = (g(o, "sunaz", -30.0).to_radians(), g(o, "sunup", 25.0).to_radians());
    s.suns.push(sun(v(se.cos() * (az + sa).sin(), -se.cos() * (az + sa).cos(), se.sin()), 1.0));
    s.stars = 0.0;
    let mut w = Globe::new(v(0., 0., -(6.36e6 + 4e5)), 6.36e6, Kind::Living, 4);
    w.cloud = 0.6;
    if g(o, "studio", 0.0) > 0.0 {
        s.far.push(Box::new(Studio(g(o, "studio", 0.0))))
    } else if g(o, "world", 1.0) > 0.0 {
        s.far.push(Box::new(w))
    }
    let look = v(mid.0 + g(o, "lx", 0.0), mid.1 + g(o, "ly", 0.0), mix(lo.2, hi.2, g(o, "at", 0.5)));
    let dist = size * g(o, "far", 1.0) * lens / 18.0 * 1.0;
    let e = look + v(el.cos() * az.sin(), -el.cos() * az.cos(), el.sin()) * dist;
    Ok((s, cam(e, look, v(0., 0., 1.), lens)))
}
pub fn sky(s: &mut Scene, up: f64, cloud: f64, seed: u32, turn: f64) {
    let mut w = Globe::new(v(0., 0., -6.371e6 - 3.0 - up), 6.371e6, Kind::Living, seed);
    w.cloud = cloud;
    w.turn = M::rot(v(0.3, 0.8, 0.5), turn);
    s.far.push(Box::new(Dome(w)))
}
pub struct Dome(pub Globe);
impl Far for Dome {
    fn tell(&self) -> Option<Vec<f64>> {
        self.0.tell()
    }
    fn look(&self, b: &Band, suns: &[Sun], o: V, d: V, far: f64, angle: f64, rough: bool, dice: f64) -> Option<Seen> {
        let mut q = self.0.look(b, suns, o, d, far, angle, rough, dice)?;
        if b.kind == BandKind::Thermal {
            return Some(q);
        }
        for s in suns {
            let (l, _, e) = s.see(o, b);
            let up = l.dot((o - self.0.c).norm());
            let k = 0.030 * step(-0.14, 0.22, up);
            let away = 1.0 - q.through.1.min(1.0);
            let dep = if q.through.max() > 0.0 || far < 1e29 { away.max(0.05) } else { 0.0 };
            q.light += e * V(0.34, 0.62, 1.22) * (k * dep)
        }
        if far > 1e29 && (o - self.0.c).len() < self.0.r + 1.5e5 {
            q.near = 5e29
        }
        if let Some((t, _)) = ball(o, d, self.0.c, self.0.r) {
            if t > 0.0 && t < far {
                q.near = t
            }
        }
        Some(q)
    }
    fn shade(&self, b: &Band, p: V, d: V) -> V {
        self.0.shade(b, p, d)
    }
}
pub fn air_light(s: &Scene, sund: V) -> (V, V) {
    let b = Band::new(BandKind::Visible);
    let sun = s.suns[0].see(V::default(), &b).2;
    let mut t = V::all(1.0);
    for f in &s.far {
        t = t * f.shade(&b, v(0., 0., 300.0), sund)
    }
    let mut sk = V::default();
    let mut r = R::new(5, 5);
    let n = 60;
    for _ in 0..n {
        let d = r.ball();
        let d = v(d.0, d.1, d.2.abs() + 0.05).norm();
        for f in &s.far {
            if let Some(q) = f.look(&b, &s.suns, v(0., 0., 20.0), d, 1e30, 0.01, true, r.u()) {
                sk += q.light / n as f64
            }
        }
    }
    (sun * t, sk)
}

include!("../launch/launch.rs");
include!("../ships/moon.rs");
include!("../over.rs");
include!("../flight/entry.rs");
include!("../launch/stand.rs");
include!("../launch/yard.rs");
include!("../ships/dock.rs");
pub fn row(o: &O) -> Result<(Scene, Cam), crate::request::Fault> {
    let ids: Vec<String> = o["ids"].split('+').map(|s| s.to_string()).collect();
    let crafts: Vec<Option<std::rc::Rc<Craft>>> = ids
        .iter()
        .map(|id| {
            crate::rest::thing(|| try_make(id, &[]))
        })
        .collect::<Result<_, _>>()?;
    let mut s = Scene::new();
    let Some(crafts) = crafts.into_iter().collect::<Option<Vec<_>>>() else { return Ok((s, cam(V::default(), V::default(), V::default(), 1.0))) };
    s.stars = 0.0;
    let mut x = 0.0;
    let mut tall = 0.0f64;
    for c in &crafts {
        let turn = if c.get("wing") > 0.0 { 2.45 } else { 0.0 };
        let rt = M::rot(v(0., 0., 1.), turn);
        let (lo, hi) = {
            let (a, b) = c.bounds();
            if turn != 0.0 {
                let w = (b.0 - a.0).max(b.1 - a.1) * 0.62;
                (v(-w, -w, a.2), v(w, w, b.2))
            } else {
                (a, b)
            }
        };
        let gap = g(o, "gap", 0.10) * (hi.2 - lo.2).max(6.0);
        x += gap - lo.0;
        c.put(&mut s, &T::new(rt, v(x, 0., -lo.2)), &|_| true);
        x += hi.0 + gap;
        tall = tall.max(hi.2 - lo.2)
    }
    for i in 0..3 {
        let mut m = Mesh::new();
        parts::suited(&mut m, &T::ONE, i);
        s.place(m, T::new(M::rot(v(0., 0., 1.), 0.3 * i as f64), v(x * (0.08 + 0.42 * i as f64), -tall * 0.13 - 3.0, 0.)))
    }
    let mut m = Mesh::new();
    let f = 60.0 * tall;
    m.quad(v(-f, -f, 0.), v(f, -f, 0.), v(f, f, 0.), v(-f, f, 0.), K::FLOOR);
    s.place(m, T::ONE);
    if g(o, "grey", 0.0) > 0.0 {
        for q in &mut s.mats {
            if matches!(q.pat, Pat::Lamp) || q.name == "floor" {
                continue;
            }
            let keep = if q.pat == Pat::Ribs { q.pat } else { Pat::Plain };
            *q = Mat { pat: keep, ..m_("grey", [0.42; 8]) }
        }
    }
    let d = v(-0.55, -0.75, 0.62);
    s.suns.push(Sun { rad: crate::constants::SOLAR_RADIUS_M * 4.0, share: 0.055, ..sun(d, 1.0) });
    s.far.push(Box::new(Studio(g(o, "studio", 10.0))));
    let lens = g(o, "lens", 70.0);
    let wide = (x * 1.08).max(tall * 1.22 * 16.0 / 9.0);
    let dist = wide * lens / 36.0;
    let mid = v(x * 0.5, 0., wide * 9.0 / 32.0 - tall * 0.09);
    Ok((s, cam(mid + v(0., -dist, dist * 0.045), mid, v(0., 0., 1.), lens)))
}
fn m_(n: &'static str, r: [f64; 8]) -> Mat {
    super::mats::m(n, r, 0.04, false, 0.7, Pat::Plain, 1.0)
}
pub fn scene(name: &str, o: &O) -> Result<(Scene, Cam), crate::request::Fault> {
    let r = match name {
        "look" => look(o)?,
        "launch" => launch(o)?,
        "moon" => moon(o)?,
        "row" => row(o)?,
        "over" => over(o)?,
        "enter" => enter(o),
        "part" => super::staging::part(o)?,
        "stand" => stand(o)?,
        "yard" => yard(o)?,
        "dock" => dock(o)?,
        _ => return Err(crate::request::Fault::UnknownDesign),
    };
    Ok(r)
}
