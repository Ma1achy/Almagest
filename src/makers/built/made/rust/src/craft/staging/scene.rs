use super::super::{fire::*, globe::*, kit::*, math::*, mats::*, scenes::*, trace::*};
use super::flight::*;
use crate::request::Fault;

// source: ESTIMATE, the smoke of a small motor and of a cut joint in thin air; metres a second, and puffs each
const SPREADS: f64 = 9.0;
const PUFFS: usize = 90;

fn smoke(at: V, away: V, wide: f64, since: f64, q: &mut R) -> Vec<Puff> {
    let mut puffs = vec![];
    for _ in 0..PUFFS {
        let a = q.r(0.0, TAU);
        let age = since - 0.4 * q.u();
        if age < 0.0 {
            continue;
        }
        let side = M::look(away, v(0.0, 1.0, 0.0)).ap(round(a));
        puffs.push(Puff {
            p: at + side * (wide * (1.0 + 1.8 * age * q.r(0.6, 1.2))) + away * (0.8 * since + age * SPREADS * q.u()),
            r: wide * (0.25 + 0.9 * age),
            k: 0.10 / (wide * (0.3 + age * age)),
            al: 0.98,
        })
    }
    puffs
}
pub fn part(o: &O) -> Result<(Scene, Cam), Fault> {
    let c = parted(&o.get("id").cloned().unwrap_or("three-to-the-moon".into()), &changes(o))?;
    let f = c.flight.as_ref().ok_or(Fault::InvalidRecord)?;
    let which = g(o, "at", 0.0) as usize;
    let parting = f.parts.get(which).ok_or(Fault::InvalidRecord)?;
    let since = g(o, "t", 2.2);
    let t = parting.at + since;
    let groups = f.all(t);
    let of = |name: &str| groups.iter().find(|g| g.bodies.iter().any(|b| f.bodies[*b].name == name));
    let first = o.get("body").map_or(groups.first(), |n| of(n)).ok_or(Fault::InvalidRecord)?;
    let up = first.p.norm();
    let on = v(0.0, 1.0, 0.0).cross(up).norm();
    let here = |p: V| v(on.dot(p), p.1, up.dot(p));
    let joint = c.joints.get(which).copied();
    let centre = joint.map_or(f.place(first).p, |j| f.place(first).ap(v(0.0, 0.0, j)));
    let placed = |g: &Group| {
        let at = f.place(g);
        T::new(M(here(at.m.0), here(at.m.1), here(at.m.2)), here(at.p - centre))
    };
    let mut s = Scene::new();
    let (se, sa) = (g(o, "sunup", 8.0).to_radians(), g(o, "sunaz", 100.0).to_radians());
    let sd = v(se.cos() * sa.sin(), se.cos() * sa.cos(), se.sin());
    s.suns.push(sun(sd, 1.0));
    let mut w = Globe::new(v(0., 0., -centre.len()), f.air.r, Kind::Living, 4);
    w.cloud = 0.5;
    w.turn = M::rot(v(0.4, 0.7, 0.5), g(o, "turn", 1.3));
    s.far.push(Box::new(Dome(w)));
    let (mut puffs, mut q) = (vec![], R::new(3, 3));
    let mut widest = 0.0f64;
    let air = f.air.press(f.high(first)).max(6.0);
    for group in &groups {
        let at = placed(group);
        let own = |name: &str| group.bodies.iter().any(|b| f.bodies[*b].pieces.iter().any(|p| p == name));
        c.put(&mut s, &at, &own);
        for e in f.engines.iter().filter(|e| group.bodies.contains(&e.on)) {
            let lit = f.share(group, e, t);
            if lit <= 0.0 {
                continue;
            }
            let body = &f.bodies[e.on];
            let mine = |x: &super::super::grow::Fire| x.stage == e.stage && !x.small && body.pieces.contains(&c.pieces[x.piece].name);
            for j in jets(&c, &at, &mine, air, t, lit) {
                j.lamps(&mut s);
                s.far.push(Box::new(j))
            }
        }
        if group.since < parting.at || group.bodies.contains(&0) {
            continue;
        }
        for body in group.bodies.iter().map(|b| &f.bodies[*b]) {
            let wide = 0.35 * (body.front / PI).sqrt();
            widest = widest.max(wide);
            for motor in &body.motors {
                for p in &motor.at {
                    puffs.extend(smoke(at.ap(*p), -at.m.ap(motor.dir), wide, since, &mut q))
                }
            }
            if let Some(j) = joint {
                let wide = (body.front / PI).sqrt();
                widest = widest.max(wide);
                puffs.extend(smoke(at.ap(v(0.0, 0.0, j)), at.m.2, wide, since, &mut q))
            }
        }
    }
    if !puffs.is_empty() {
        let sl = s.suns[0].see(V::default(), &Band::new(BandKind::Visible)).2;
        s.far.push(Box::new(Smoke::new(&puffs, 70, sd, sl, V::all(0.6), &[], -1e9, 5, V::default(), widest * 0.7)))
    }
    let nose = here(first.turned.2);
    let h = c.tall;
    let (az, el) = (g(o, "az", 20.0).to_radians(), g(o, "el", 10.0).to_radians());
    let e = v(el.cos() * az.sin(), -el.cos() * az.cos(), el.sin()) * (h * g(o, "far", 1.7));
    Ok((s, cam(e, nose * (h * g(o, "la", 0.0)), v(0., 0., 1.), g(o, "lens", 40.0))))
}
