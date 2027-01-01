use super::super::{grow::Craft, math::*, size::*};
use super::flight::*;

impl Flight {
    pub fn of_design(c: &Craft, d: &Design) -> Flight {
        let (log, _) = d.fly();
        let ends = |i: usize| log.iter().filter(|g| g.stage == i).map(|g| g.t).last().unwrap_or(0.0);
        let begins = |i: usize| if i == 0 { 0.0 } else { ends(i - 1) };
        let centre = |names: &[String]| {
            let (lo, hi) = c.bounds_of(&|n| names.iter().any(|p| p == n));
            ((lo + hi) * 0.5, hi - lo)
        };
        let named = |names: Vec<String>| c.pieces.iter().map(|p| p.name.clone()).filter(|n| names.contains(n)).collect::<Vec<_>>();
        let sides = d.stages.first().map_or(0, |s| s.side);
        let (mut bodies, mut engines, mut parts, mut taken): (Vec<Body>, Vec<Engine>, Vec<Parting>, Vec<String>) = (vec![], vec![], vec![], vec![]);
        let last = d.stages.len() - 1;
        let mut body = |bodies: &mut Vec<Body>, pieces: Vec<String>, dry: f64, fuel: f64| {
            let (at, wide) = centre(&pieces);
            let (across, long) = (wide.0.max(wide.1), wide.2);
            bodies.push(Body {
                name: pieces.first().cloned().unwrap_or_default(),
                pieces,
                dry: dry.max(1.0),
                fuel,
                at,
                fuel_at: at,
                front: 0.25 * PI * across * across,
                side: across * long,
                motors: vec![],
                chutes: vec![],
                // source: ESTIMATE, a dropped stage turns over once in some minutes
                spin: v(0.03, 0.01, 0.0),
                leads: 0.0,
                hidden_by: vec![],
            });
            bodies.len() - 1
        };
        for (i, s) in d.stages.iter().enumerate().take(last) {
            let groups: Vec<Vec<String>> = if s.side > 0 {
                (0..s.side).map(|q| named(vec![format!("side{q}")])).collect()
            } else {
                vec![named(vec![format!("stage{i}"), format!("inter{i}")])]
            };
            let n = groups.len() as f64;
            let held = s.prop + if s.side > 0 { d.moved } else if i == 1 && sides > 0 { -d.moved } else { 0.0 };
            let mut leaves = vec![];
            for pieces in groups {
                taken.extend(pieces.clone());
                let on = body(&mut bodies, pieces, s.dry / n, held / n);
                let side = bodies[on].at;
                let way = if s.side > 0 { v(side.0, side.1, 0.0) } else { v(0.0, 0.0, -1.0) };
                engines.push(Engine { on, from: on, stage: i, thrust: s.thrust / n * s.fuel.vac / s.fuel.sea.max(1.0), sea: s.thrust / n, isp: s.isp.max(1.0), share: vec![(begins(i), 1.0), (ends(i), 1.0)] });
                // source: ESTIMATE, springs and small motors part two stages at a few metres each second
                leaves.push(Leaving { bodies: vec![on], way, speed: 3.0 })
            }
            parts.push(Parting { at: ends(i), leaves })
        }
        let rest: Vec<String> = c.pieces.iter().map(|p| p.name.clone()).filter(|n| !taken.contains(n)).collect();
        let s = &d.stages[last];
        let on = body(&mut bodies, rest, s.dry + d.load, s.prop);
        engines.push(Engine { on, from: on, stage: last, thrust: s.thrust, sea: s.thrust * s.fuel.sea / s.fuel.vac.max(1.0), isp: s.isp.max(1.0), share: vec![(begins(last), 1.0), (ends(last), 1.0)] });
        let lead = bodies.len() - 1;
        let swap = |i: usize| if i == 0 { lead } else if i == lead { 0 } else { i };
        bodies.swap(0, lead);
        engines.iter_mut().for_each(|e| (e.on, e.from) = (swap(e.on), swap(e.from)));
        parts.iter_mut().flat_map(|p| &mut p.leaves).for_each(|l| l.bodies.iter_mut().for_each(|b| *b = swap(*b)));
        let nose = log.iter().map(|g| (g.t, g.nose.to_degrees())).collect();
        Flight { air: d.world, bodies, engines, parts, nose, roll: 0.0, lit: 0.0, low: c.bounds().0.2 }
    }
}
