use super::super::{
    math::*,
    measured::{list, pairs, point, row, Way},
    record::J,
};
use super::flight::*;

fn names(j: &J, path: &str) -> Vec<String> {
    list(j, path).into_iter().filter_map(|x| if let J::S(s) = x { Some(s) } else { None }).collect()
}
impl Flight {
    pub fn read(j: &J, air: World) -> Option<Flight> {
        j.get("measured.flight")?;
        let all = list(j, "measured.flight.bodies");
        let called = |name: &str| all.iter().position(|b| b.s("name", "") == name);
        let at = |b: &J, path: &str| point(b, path, Way(1.0));
        let bodies = all
            .iter()
            .map(|b| {
                let own = at(b, "at");
                Body {
                    name: b.s("name", ""),
                    pieces: names(b, "pieces"),
                    dry: b.n("dry", 1.0),
                    fuel: b.n("fuel", 0.0),
                    at: own,
                    fuel_at: if b.get("fuel_at").is_some() { at(b, "fuel_at") } else { own },
                    front: b.n("front", 1.0),
                    side: b.n("side", 1.0),
                    motors: list(b, "motors")
                        .iter()
                        .map(|m| Motor {
                            at: super::super::measured::rows(m, "at").iter().map(|q| Way(1.0).point(q)).collect(),
                            dir: at(m, "dir").norm(),
                            thrust: m.n("thrust", 0.0),
                            burns: m.n("burns", 1.0),
                        })
                        .collect(),
                    chutes: list(b, "chutes").iter().map(|c| Chute { below: c.n("below", 0.0), drag: c.n("drag", 0.0), fills: c.n("fills", 1.0) }).collect(),
                    spin: at(b, "spin"),
                    leads: b.n("leads", 0.0),
                    hidden_by: names(b, "hidden_by").iter().filter_map(|n| called(n)).collect(),
                }
            })
            .collect();
        let engines = list(j, "measured.flight.engines")
            .iter()
            .filter_map(|e| {
                Some(Engine {
                    on: called(&e.s("on", ""))?,
                    from: called(&e.s("from", &e.s("on", "")))?,
                    stage: e.n("stage", 0.0) as usize,
                    thrust: e.n("thrust", 0.0),
                    sea: e.n("sea", 0.0),
                    isp: e.n("isp", 300.0),
                    share: pairs(e, "share"),
                })
            })
            .collect();
        let parts = list(j, "measured.flight.parts")
            .iter()
            .map(|p| Parting {
                at: p.n("at", 0.0),
                leaves: list(p, "leaves")
                    .iter()
                    .map(|l| Leaving { bodies: names(l, "bodies").iter().filter_map(|n| called(n)).collect(), way: at(l, "way"), speed: l.n("speed", 0.0) })
                    .collect(),
            })
            .collect();
        Some(Flight {
            air,
            bodies,
            engines,
            parts,
            nose: pairs(j, "measured.flight.nose"),
            roll: j.n("measured.flight.roll", 0.0).to_radians(),
            lit: j.n("measured.flight.lit.at", 0.0),
            low: row(j, "measured.flight.low").first().copied().unwrap_or(0.0),
        })
    }
}
