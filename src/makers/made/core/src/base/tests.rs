use super::{budget::*, far::*, globe::*, great, math::*, mats::*, mesh::*, places, record::*, scenes, trace::*};
use std::collections::BTreeMap;
fn near(a: f64, b: f64, r: f64) {
    assert!((a / b - 1.0).abs() < r, "{a} against {b}")
}
fn opts(s: &str) -> BTreeMap<String, String> {
    s.split_whitespace()
        .map(|k| {
            let (a, b) = k.split_once('=').expect("the test fixture uses key=value options");
            (a.into(), b.into())
        })
        .collect()
}
fn area(s: &Scene, k: K) -> f64 {
    s.inst
        .iter()
        .map(|i| {
            let sc = i.t.m.0.len().powi(2);
            s.meshes[i.mesh]
                .t
                .iter()
                .filter(|t| t.mat == k as u16)
                .map(|t| {
                    let g = |j: usize| v(t.p[j][0] as f64, t.p[j][1] as f64, t.p[j][2] as f64);
                    (g(1) - g(0)).cross(g(2) - g(0)).len() * 0.5 * sc
                })
                .sum::<f64>()
        })
        .sum()
}
#[test]
fn planck_sums_to_the_fourth_power() {
    for t in [77.0, 300.0, 331.0, 5772.0] {
        let n = 20000;
        let mut s = 0.0;
        for i in 0..n {
            let x = ((i as f64 + 0.5) / n as f64 * 14.0 - 6.0).exp() * 2898.0 / t;
            s += planck(x, t) * x * 1e-6 * 14.0 / n as f64
        }
        near(s * PI, SIGMA * t.powi(4), 1e-3)
    }
}
#[test]
fn sunlight_at_home() {
    let b = Band::new(BandKind::Visible);
    near(b.body(5772.0).lum() * SUN_SR, 133.0, 0.02);
    let n = scenes::sun(v(1., 0., 0.), 1.0);
    near(n.see(V::default(), &b).2 .1, 133.0, 0.01)
}
#[test]
fn plate_at_one_au() {
    let t = plate(LSUN, AU, 2.0, 0.0);
    assert!((t - 331.0).abs() < 1.5, "{t}");
    near(plate(LSUN, 4.0 * AU, 2.0, 0.0), t / 2.0, 1e-9)
}
#[test]
fn swarm_loses_no_light() {
    for f in [0.0, 0.02, 0.35, 0.95] {
        let l = swarm(LSUN, 5772.0, f, AU);
        let n = 40000;
        let mut s = 0.0;
        for i in 0..n {
            let x = ((i as f64 + 0.5) / n as f64 * 14.0 - 5.0).exp();
            s += l(x) * x * 1e-6 * 14.0 / n as f64
        }
        near(s, LSUN, 0.003)
    }
}
#[test]
fn ring_of_the_brief() {
    let w = spin(9.81, 5e6);
    near(TAU / w / 60.0, 74.8, 0.01);
    near(hoop(7850.0, w, 5e6), 3.85e11, 0.01)
}
#[test]
fn every_record_holds() {
    for id in ["station-now", "station-water", "station-wing", "station-cold", "pole-base", "sea-base", "drum-city", "great-ring"]
    {
        let r = Rec::load(id);
        let b = budget(&r);
        assert!(b.radiate > 0.0 && b.collect > 0.0 && b.margin > 0.999, "{id} {b:?}");
        near(2.0 * b.radiate * b.flux, b.power, 1e-9);
        if r.gravity > 0.0 {
            assert!(r.radius * b.spin * b.spin - r.gravity < 1e-6)
        }
    }
}
#[test]
fn sea_door_stays_open() {
    let r = Rec::load("sea-base");
    near(1.013e5 + 1025.0 * 9.81 * 34.1, r.pressure, 0.02)
}
#[test]
fn strand_balance_and_taper() {
    let s = great::worlds();
    let b = s.balance();
    assert!(s.pull(b).abs() < 1e-9 && s.pull(b - 1e5) < 0.0 && s.pull(b + 1e5) > 0.0);
    let t = s.taper(b, 1.3e9 / 2.0, 1300.0);
    assert!(t > 1.2 && t < 4.0, "{t}")
}
#[test]
fn station_built_to_its_budget() {
    let r = Rec::load("station-now");
    let b = budget(&r);
    let mut s = Scene::new();
    scenes::bolted(&mut s, &r, v(0.3, 0.8, 0.5).norm());
    let c = area(&s, K::CELL);
    assert!(c > b.collect && c < b.collect * 1.16, "{c} {}", b.collect);
    let k = area(&s, K::RAD) / 2.0;
    near(k, b.radiate, 0.06)
}
#[test]
fn others_built_to_their_budget() {
    for (w, tol) in [("water", 0.12), ("wing", 0.10), ("cold", 0.10)] {
        let (s, _) = places::kin(&opts(&format!("who={w} guest=0")));
        let b = budget(&Rec::load(&format!("station-{w}")));
        let c = area(&s, K::CELL);
        near(c, b.collect, tol + 0.02);
        let faces = if w == "wing" { 2.0 } else { 1.0 };
        near(area(&s, K::RAD) / faces, b.radiate, 0.35)
    }
}
#[test]
fn city_fins_reject_its_heat() {
    let (s, _) = great::city(&opts("w=1"));
    let b = budget(&Rec::load("drum-city"));
    near(area(&s, K::RAD) / 2.0, b.radiate * 1.25, 0.10)
}
#[test]
fn swarm_takes_the_share_asked() {
    let (s, _) = great::swarm(&opts("fill=0.05 near=0"));
    let sun = &s.suns[0];
    let b = Band::new(BandKind::Thermal);
    let mut r = R(4);
    let n = 60000;
    let mut hit = 0.0;
    for _ in 0..n {
        let d = r.ball();
        if let Some(q) = s.far[0].look(&b, &s.suns, sun.at, d, 1e13, 1e-9, false, 0.5) {
            hit += 1.0 - q.through.1
        }
    }
    near(hit / n as f64, 0.05, 0.12)
}
#[test]
fn ring_ground_is_met_and_the_arch_stands_over() {
    let g = Globe::new(V::default(), 6.36e6, Kind::Living, 3);
    let r = Ring { c: v(0., 0., 5e6), axis: v(0., 1., 0.), r: 5e6, w: 3e5, wall: 1e5, land: g, hole: None };
    let b = Band::new(BandKind::Visible);
    let su = [scenes::sun(v(0.9, 0.0, 0.43), 1.0)];
    let up = r.look(&b, &su, v(0., 0., 10.), v(0., 0.001, 1.).norm(), 1e30, 1e-3, false, 0.5).unwrap();
    assert_eq!(up.through, V::default());
    assert_eq!(r.shade(&b, v(0., 0., 10.), v(0., 0., -1.)), V::default());
    assert_eq!(r.shade(&b, v(0., 0., 10.), v(0., 0., 1.)), V::default());
    assert!(r.shade(&b, v(0., 0., 10.), v(0., 0.8, 0.6).norm()).1 > 0.5)
}
#[test]
fn flat_air_agrees_with_the_marched_one() {
    let g = Globe::new(V::default(), 6.36e6, Kind::Living, 3);
    let b = Band::new(BandKind::Visible);
    let r = Ring { c: v(0., 0., 5e6), axis: v(0., 1., 0.), r: 5e6, w: 3e5, wall: 1e5, land: g, hole: None };
    let _ = b;
    let at = |m: f64| r.air(v(0., 0., 10.), v((1.0f64 - m * m).sqrt(), 0., m));
    let (x, y) = (at(0.299), at(0.301));
    near(x[0], y[0], 0.06);
    near(x[1], y[1], 0.12);
    near(at(0.2)[0], 43961.0, 0.06)
}
#[test]
fn warm_box_vanishes() {
    let b = Band::new(BandKind::Thermal);
    for m in super::mats::table() {
        let r = b.rho(&m.rho);
        let e = V::all(1.0) - r;
        let l = e * b.body(290.0) + r * b.body(290.0);
        near(l.1, b.body(290.0).1, 1e-9)
    }
}
#[test]
fn city_mirror_brings_its_day_and_its_power() {
    let (s, _) = great::city(&opts("w=1"));
    let r = Rec::load("drum-city");
    let b = budget(&r);
    let tilt = 0.5f64.sqrt();
    let day = area(&s, K::MIRROR) / 2.0 * tilt * 1361.0 * 0.9;
    assert!(day > 2.95e9 && day < 3.6e9, "{day}");
    near(area(&s, K::SAILCELL) / 2.0 * tilt, b.collect, 0.15)
}
#[test]
fn dials_are_off_and_only_add() {
    use super::dials::*;
    let off = Dials::default();
    assert!((0..20000).all(|a| at(7, a, a as f64 * 0.01, 3.8e26, &off).is_none()));
    let d = |s| Dials { people: None, imagined: Some(Imagined { share: s, level: 1.2, spread: 0.4 }) };
    let few: Vec<_> = (0..20000).filter_map(|a| at(7, a, 1e3, 3.8e26, &d(0.01)).map(|b| (a, b))).collect();
    assert!(few.len() > 120 && few.len() < 280);
    assert!(few.iter().all(|(a, b)| at(7, *a, 1e3, 3.8e26, &d(0.2)) == Some(*b)));
    let p = Dials { people: Some(People { reach: 30.0, share: 0.5 }), imagined: None };
    assert!((0..5000).all(|a| at(7, a, 30.1, 3.8e26, &p).is_none()) && (0..5000).any(|a| at(7, a, 4.0, 3.8e26, &p).is_some()))
}
#[test]
fn radiators_run_warm() {
    let (s, _) = scenes::scene("station", &opts("w=1")).expect("station is a registered design");
    let r = Rec::load("station-now");
    assert_eq!(s.mats[K::RAD as usize].temp, r.trad)
}
#[test]
fn relatives_and_mixes_hold() {
    for id in ["now", "water", "wing", "cold"] {
        let r = Rec::load(&format!("station-{id}"));
        for k in 1..=8 {
            let q = r.relative(k);
            let b = budget(&q);
            assert!(b.radiate > 0.0 && b.margin > 0.999 && q.id != r.id, "{b:?}");
            assert_eq!(q.seed, r.relative(k).seed)
        }
        for w in ["now", "water", "wing", "cold"] {
            let m = Rec::mix(&r, &Rec::load(&format!("station-{w}")), 0.5, 5);
            let b = budget(&m);
            assert!(b.radiate > 0.0 && b.margin > 0.999, "{} {b:?}", m.id)
        }
    }
}
#[test]
fn led_in_sunlight_is_sunlight_in_every_band() {
    let v = Band::new(BandKind::Visible);
    let n = Band::new(BandKind::Near);
    let k = v.lamp(10.0, 5772.0);
    let q = n.lamp(10.0, 5772.0);
    near(k.1, 10.0, 0.02);
    near(q.1, 10.0, 0.02);
    assert_eq!(n.lamp(10.0, 4000.0).1, 0.0)
}
#[test]
fn plates_of_the_swarm_are_warm_on_both_faces() {
    let (s, _) = great::swarm(&opts("near=0"));
    for k in [K::SAILCELL, K::SAILBACK] {
        assert!((s.mats[k as usize].temp - 331.0).abs() < 1.5)
    }
}
