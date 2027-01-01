use super::super::{
    fire::{jets, Jet},
    grow::Fire,
    math::*,
    scenes::{load, parted},
    size::Burn,
    trace::Scene,
};
use super::flight::*;

pub struct Pressed {
    pub pa: f64,
    pub jet: Jet,
    pub klm: f64,
    pub middle: f64,
}
pub struct Burner {
    pub body: usize,
    pub pressed: Vec<Pressed>,
    pub burns: Vec<[f64; 3]>,
}
// source: OURS, pressures at which the form of a plume is kept, four to a tenfold, from the ground to where only its own gas is left
const FROM_PA: f64 = 1.05e5;
const TENTHS: usize = 4;
const TENFOLDS: usize = 9;
const EVERY_S: f64 = 2.0;
// source: ESTIMATE, from memory, not yet looked up: the separation motors of the Shuttle's boosters, 97 kN each from a mouth some 0.19 m across
const MOUTH_PA: f64 = 3.4e6;

fn lit(jet: &Jet) -> (f64, f64) {
    let mut s = Scene::new();
    let all = jet.lamps(&mut s);
    let middle = s.lamps.iter().map(|l| (l.p - jet.p).dot(jet.dir) * l.flow).sum::<f64>();
    (all, if all > 0.0 { middle / all } else { 0.0 })
}
fn pressed(form: &dyn Fn(f64) -> Jet) -> Vec<Pressed> {
    (0..=TENTHS * TENFOLDS)
        .map(|i| {
            let pa = FROM_PA * 10f64.powf(-(i as f64) / TENTHS as f64);
            let jet = form(pa);
            let (klm, middle) = lit(&jet);
            Pressed { pa, jet, klm, middle }
        })
        .collect()
}
pub fn burners_of(id: &str) -> Option<Vec<Burner>> {
    let (j, _) = load(id, &[]);
    let f = Flight::read(&j, World::of(&j))?;
    let c = parted(id, &[]).ok()?;
    let mut out = vec![];
    for e in &f.engines {
        let pieces = &f.bodies[e.on].pieces;
        let mine = |x: &Fire| x.stage == e.stage && !x.small && pieces.contains(&c.pieces[x.piece].name);
        let (Some(first), Some(last)) = (e.share.first(), e.share.last()) else { continue };
        let many = ((last.0 - first.0) / EVERY_S).ceil().max(1.0) as usize;
        let mut times: Vec<f64> = (0..=many).map(|i| mix(first.0, last.0, i as f64 / many as f64)).chain(e.share.iter().map(|s| s.0)).collect();
        times.sort_by(f64::total_cmp);
        times.dedup_by(|a, b| (*a - *b).abs() < 1e-6);
        let burns = times
            .iter()
            .filter_map(|t| f.all(*t).iter().find(|g| g.bodies.contains(&e.on)).map(|g| [*t, f.share(g, e, *t), f.air.press(f.high(g))]))
            .collect::<Vec<_>>();
        for n in 0..jets(&c, &T::ONE, &mine, FROM_PA, 0.0, 1.0).len() {
            let form = |pa: f64| jets(&c, &T::ONE, &mine, pa, 0.0, 1.0).swap_remove(n);
            out.push(Burner { body: e.on, pressed: pressed(&form), burns: burns.clone() })
        }
    }
    for parting in &f.parts {
        for (i, body) in f.bodies.iter().enumerate().filter(|(i, _)| parting.leaves.iter().any(|l| l.bodies.contains(i))) {
            for motor in &body.motors {
                let thrust = motor.thrust / motor.at.len() as f64;
                let pa = f.all(parting.at).iter().find(|g| g.bodies.contains(&i)).map_or(0.0, |g| f.air.press(f.high(g)));
                for p in &motor.at {
                    let fire = Fire { p: *p, dir: -motor.dir.norm(), re: (thrust / (PI * MOUTH_PA)).sqrt(), burn: Burn::Solid, thrust, piece: 0, stage: 0, eps: 6.0, pc: 1e7, small: true };
                    let burns = vec![[parting.at, 1.0, pa], [parting.at + motor.burns, 1.0, pa]];
                    out.push(Burner { body: i, pressed: pressed(&|pa| Jet::new(&[fire], pa, 0.0, c.level, 1.0)), burns })
                }
            }
        }
    }
    Some(out)
}
