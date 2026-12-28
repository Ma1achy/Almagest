use super::{
    kit::*,
    math::*,
    mats::*,
    mesh::*,
    parts::{self, Hand},
    record::{Rec, J},
    size::{self, *},
    trace::Scene,
};
pub struct Piece {
    pub name: String,
    pub m: Mesh,
    pub at: T,
    pub wear: Wear,
}
#[derive(Clone, Copy, Debug)]
pub struct Fire {
    pub p: V,
    pub dir: V,
    pub re: f64,
    pub burn: Burn,
    pub thrust: f64,
    pub piece: usize,
    pub stage: usize,
    pub eps: f64,
    pub pc: f64,
    pub small: bool,
}
#[derive(Default)]
pub struct Craft {
    pub id: String,
    pub pieces: Vec<Piece>,
    pub fires: Vec<Fire>,
    pub tall: f64,
    pub wide: f64,
    pub design: Option<Design>,
    pub facts: Vec<(String, f64)>,
    pub joints: Vec<f64>,
    pub lamps: Vec<(V, f64, f64, f64)>,
    pub native: bool,
    pub style: Option<Style>,
}
impl Craft {
    pub fn piece(&mut self, name: &str, m: Mesh, wear: Wear) -> usize {
        self.pieces.push(Piece { name: name.into(), m, at: T::ONE, wear });
        self.pieces.len() - 1
    }
    pub fn fact(&mut self, k: &str, x: f64) {
        self.facts.push((k.into(), x))
    }
    pub fn get(&self, k: &str) -> f64 {
        self.facts.iter().find(|f| f.0 == k).map_or(0.0, |f| f.1)
    }
    pub fn put(&self, s: &mut Scene, t: &T, keep: &dyn Fn(&str) -> bool) {
        for p in &self.pieces {
            if !keep(&p.name) || p.m.t.is_empty() {
                continue;
            }
            let w = &p.wear;
            let (lo, hi) = self.bounds();
            let ext = (hi - lo).len();
            let plain = ext < 250.0 && w.soot <= 0.0 && w.frost <= 0.0 && w.char_ <= 0.0 && w.age <= 0.0 && w.blue <= 0.0;
            let mut m = Mesh::new();
            m.t = p.m.t.clone();
            if !plain {
                let mut seen = std::collections::BTreeMap::new();
                for t in m.t.iter_mut() {
                    let k = t.mat;
                    let n = *seen.entry(k).or_insert_with(|| {
                        let mut q = s.mats[k as usize];
                        let cloth = matches!(q.pat, Pat::Glass | Pat::Lamp | Pat::Windows);
                        if !cloth {
                            if ext >= 250.0
                                && matches!(
                                    q.pat,
                                    Pat::Scales
                                        | Pat::Shell
                                        | Pat::Veins
                                        | Pat::Printed
                                        | Pat::Panel
                                        | Pat::Blanket
                                        | Pat::Rock
                                        | Pat::Weave
                                )
                            {
                                q.size = q.size.max(ext / if matches!(q.pat, Pat::Scales) { 300.0 } else { 110.0 })
                            }
                            if ext >= 250.0 && q.pat == Pat::Radiator {
                                q.size = q.size.max(ext / 900.0)
                            }
                            q.wear = *w;
                            q.worn = (q.worn + 0.5 * w.age).min(1.0)
                        }
                        s.mats.push(q);
                        s.mats.len() - 1
                    });
                    t.mat = n as u16
                }
            }
            let i = s.mesh(m);
            s.put(i, t.then(&p.at), hash2(i as u64, 77));
            if p.name == "cabins" && s.loose {
                let at = t.then(&p.at);
                let k = s.inst.len() - 1;
                s.spins.push((k, at.p, at.m.ap(v(0., 0., 1.)).norm(), self.get("spin") / TAU))
            }
        }
    }
    pub fn whole(&self) -> Mesh {
        let mut m = Mesh::new();
        for p in &self.pieces {
            m.add(&p.m, &p.at)
        }
        m
    }
    pub fn bounds(&self) -> (V, V) {
        let (mut lo, mut hi) = (V::all(1e30), V::all(-1e30));
        for p in &self.pieces {
            for t in &p.m.t {
                for q in t.p {
                    let q = p.at.ap(v(q[0] as f64, q[1] as f64, q[2] as f64));
                    lo = v(lo.0.min(q.0), lo.1.min(q.1), lo.2.min(q.2));
                    hi = v(hi.0.max(q.0), hi.1.max(q.1), hi.2.max(q.2))
                }
            }
        }
        (lo, hi)
    }
}
pub fn by(s: &str) -> K {
    match s {
        "white" => K::PAINT,
        "black" => K::BLACK,
        "steel" => K::WELD,
        "olive" => K::OLIVE,
        "grey" => K::GREYP,
        "foam" => K::TANK,
        "wound" => K::WOUND,
        "straw" => K::KEVLAR,
        "scale" => K::SCALE,
        "nacre" => K::NACRE,
        "skin" => K::SKINV,
        "slag" => K::SLAG,
        "brass" => K::BRASS,
        "blue" => K::BLUEM,
        "ribs" => K::RIBS,
        "ribg" => K::RIBG,
        "ribk" => K::RIBK,
        "alu" => K::ALU,
        "titan" => K::TITAN,
        "silk" => K::SILK,
        "shell" => K::SHELL,
        "gold" => K::GOLD,
        "foil" => K::FOIL,
        "carbon" => K::CARBON,
        "sinter" => K::SINTER,
        "amber" => K::AMBER,
        "hull" => K::HULL,
        "zinc" => K::WHITE,
        "ice" => K::ICE,
        "tile" => K::BTILE,
        "quilt" => K::QUILT,
        "dark" => K::DARK,
        _ => K::PAINT,
    }
}
pub fn style(j: &J, r: &Rec, level: f64) -> Style {
    let look = |k: &str, d: &str| by(&j.s(&format!("look.{k}"), d));
    let (a, b, c, d) = match r.join.as_str() {
        "spun" => ("straw", "silk", "wound", "silk"),
        "grown" => ("scale", "shell", "nacre", "shell"),
        "cast" => ("slag", "sinter", "slag", "brass"),
        _ => {
            if level < 1950.0 {
                ("olive", "ribg", "olive", "alu")
            } else if level > 2022.0 {
                ("steel", "steel", "steel", "steel")
            } else {
                ("white", "ribs", "white", "alu")
            }
        }
    };
    Style {
        join: r.join.clone(),
        tank: look("tank", a),
        skirt: look("skirt", b),
        nose: look("nose", c),
        frame: look("frame", d),
        band: look("band", "black"),
        shield: look("shield", if level > 2020.0 { "tile" } else { "carbon" }),
        sym: j.n("craft.sym", 4.0) as usize,
        eyes: r.sight > 0.3,
        seg: 96,
        roll: j.n("look.roll", 0.0) as usize,
        pipes: j.n("craft.pipes", 0.0) as usize,
    }
}
pub fn spots(n: usize, re: f64, r: f64) -> Vec<V> {
    let gap = 1.06;
    let ring = |k: usize, rr: f64, a0: f64| (0..k).map(move |i| round(a0 + TAU * i as f64 / k as f64) * rr).collect::<Vec<_>>();
    let out = r - re * 0.85;
    let tight = |k: usize| (re * gap / (PI / k as f64).sin()).max(if k > 1 { out.min(re * 4.2) } else { 0.0 });
    match n {
        1 => vec![V::default()],
        2..=4 => ring(n, tight(n), if n == 4 { PI * 0.25 } else { PI * 0.5 }),
        5..=9 => {
            let mut o = vec![V::default()];
            o.extend(ring(n - 1, tight(n - 1).max(re * 2.0 * gap), PI * 0.25));
            o
        }
        10..=13 => {
            let mut o = ring(3, re * 1.25, 0.3);
            o.extend(ring(n - 3, tight(n - 3).max(re * 3.3), 0.0));
            o
        }
        14..=21 => {
            let mut o = vec![V::default()];
            let a = (n - 1) / 3;
            o.extend(ring(a, (re * 2.1 * gap).max(re * gap / (PI / a as f64).sin()), 0.2));
            let b = n - 1 - a;
            o.extend(ring(b, (re * gap / (PI / b as f64).sin()).max(re * 4.3), 0.0));
            o
        }
        _ => {
            let mut o = ring(3, re * 1.25, 0.3);
            o.extend(ring(10, (re * gap / (PI / 10.0).sin()).max(re * 3.4), 0.0));
            let b = n - 13;
            o.extend(ring(b, (re * gap / (PI / b as f64).sin()).max(re * 5.6), 0.0));
            o
        }
    }
}
struct Laid {
    z1: f64,
    frost: (f64, f64),
    he: f64,
    tank0: f64,
    mid: (f64, f64),
}
include!("../launch/stage.rs");
include!("../launch/rocket.rs");
pub fn pow3(x: f64) -> f64 {
    x.max(0.0).powf(1.0 / 3.0)
}
pub fn service(m: &mut Mesh, t: &T, r: f64, h: f64, st: &Style, bell_: bool, seed: u64) {
    m.turned(
        t,
        &[(0.0, 0.0), (r * 0.97, 0.0), (r, 0.03 * r), (r, h - 0.03 * r), (r * 0.95, h)],
        st.seg,
        0.0,
        TAU,
        0.4,
        if st.join == "bolt" || st.join == "weld" { K::ALU } else { st.skirt },
    );
    let n = 6;
    for i in 0..n {
        if i % 3 == 2 {
            continue;
        }
        let a = TAU * i as f64 / n as f64;
        m.turned(t, &[(r * 1.004, h * 0.12), (r * 1.004, h * 0.55)], 14, a + 0.08, a + TAU / n as f64 - 0.08, 0.3, K::RAD)
    }
    for i in 0..4 {
        let a = TAU * (i as f64 + 0.5) / 4.0;
        quad(m, &t.then(&face(round(a) * r + v(0., 0., h * 0.72), round(a), v(0., 0., 1.))), r * 0.26, st.nose)
    }
    if bell_ {
        let re = r * 0.62;
        engine(m, &t.then(&tt(v(0., 0., -re * 2.4))), re, re / 7.6, Burn::Storable, 1968.0, st, seed);
    }
}
include!("../flight/orbiter.rs");
include!("../ships/ship_top.rs");
include!("../flight/lander.rs");
