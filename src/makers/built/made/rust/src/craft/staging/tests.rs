use super::super::{math::*, measured::list, scenes::load};
use super::flight::*;

fn flight(id: &str) -> (Flight, Vec<super::super::record::J>) {
    let (j, _) = load(id, &[]);
    (Flight::read(&j, World::of(&j)).expect("the record holds a flight"), list(&j, "measured.flight.seen"))
}
fn drift(f: &Flight, all: &[Group]) -> V {
    all.iter().fold(V::default(), |s, g| s + g.v * f.mass(g))
}
#[test]
fn a_parting_keeps_mass_and_momentum() {
    for id in ["winged-carrier", "three-to-the-moon"] {
        let (f, _) = flight(id);
        for parting in &f.parts {
            let before = f.all(parting.at - 1e-9).into_iter().find(|g| g.bodies.contains(&0)).expect("the first body flies on");
            let whole = f.carry(before, parting.at);
            let after = f.part(&whole, parting);
            assert!(after.len() > 1, "{id}");
            let mass: f64 = after.iter().map(|g| f.mass(g)).sum();
            assert!((mass / f.mass(&whole) - 1.0).abs() < 1e-12, "{id} {mass}");
            let (a, b) = (whole.v * f.mass(&whole), drift(&f, &after));
            assert!((a - b).len() / a.len() < 1e-12, "{id}");
            let centre = after.iter().fold(V::default(), |s, g| s + g.p * f.mass(g)) * (1.0 / mass);
            assert!((centre - whole.p).len() < 1e-3, "{id}")
        }
    }
}
#[test]
fn the_same_time_gives_the_same_bits() {
    let (f, _) = flight("winged-carrier");
    for t in [40.0, 125.0, 126.3, 333.33, 540.0] {
        let first = f.all(t);
        f.all(t + 77.7);
        assert_eq!(first, f.all(t))
    }
}
#[test]
fn each_booster_is_a_body_of_its_own() {
    let (f, _) = flight("winged-carrier");
    let all = f.all(126.5);
    let of = |name: &str| all.iter().find(|g| g.bodies.iter().any(|b| f.bodies[*b].name == name)).expect("every body is somewhere");
    let (left, right) = (of("booster-left"), of("booster-right"));
    assert!(left.bodies.len() == 1 && right.bodies.len() == 1);
    assert!((left.p - right.p).len() > 13.5, "{}", (left.p - right.p).len());
    assert!((left.p.1 + right.p.1).abs() < 1e-3);
    assert!(f.all(400.0).iter().filter(|g| g.down.is_some()).count() == 2 || f.all(480.0).iter().filter(|g| g.down.is_some()).count() == 2)
}
#[test]
fn heights_and_speeds_are_those_of_the_real_flights() {
    for id in ["winged-carrier", "three-to-the-moon"] {
        let (f, seen) = flight(id);
        assert!(!seen.is_empty());
        for e in seen {
            let t = e.n("t", 0.0);
            let who = e.s("body", &f.bodies[0].name);
            let all = f.all(t);
            let g = all.iter().find(|g| g.bodies.iter().any(|b| f.bodies[*b].name == who)).expect("every body is somewhere");
            let fast = if e.n("air", 0.0) > 0.0 { f.air_speed(g) } else { g.v }.len();
            let (high, along) = (e.n("high", f.high(g)), e.n("along", fast));
            assert!((f.high(g) / high - 1.0).abs() < 0.08 && (fast / along - 1.0).abs() < 0.05, "{id} {who} {t}: {} of {high} m, {fast} of {along} m/s", f.high(g))
        }
    }
}
