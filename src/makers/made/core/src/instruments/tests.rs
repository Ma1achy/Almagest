use super::{
    clock::*, globe::*, ground::*, grow::*, kit::*, math::*, mats::*, mesh::*, need::*, scenes, sky::*, space, trace::*,
};
use std::collections::BTreeMap;
fn near(a: f64, b: f64, r: f64) {
    assert!((a / b - 1.0).abs() < r, "{a} against {b}")
}
fn p_of(id: &str) -> (Rec, Plan) {
    let r = Rec::load(id);
    let p = plan(&r);
    (r, p)
}
fn opts(s: &str) -> BTreeMap<String, String> {
    s.split_whitespace()
        .map(|k| {
            let (a, b) = k.split_once('=').expect("the test fixture uses key=value options");
            (a.into(), b.into())
        })
        .collect()
}
fn made(r: &Rec, p: &Plan, see: f64) -> Mesh {
    grow(r, p, &pose(r), &Site { see, sun: v(if p.shades > 0 { -0.93 } else { 0.55 }, 0.3, -0.3).norm(), t: 0.0, ground: &flat })
}
#[test]
fn mouth_and_sharpness() {
    near(limit(5.5e-7, 0.0580 * ARC), 2.4, 0.02);
    near(1.02 * 0.036 / (0.2 * ARC), 36.4e3, 0.06)
}
#[test]
fn long_lens_of_the_longest_age() {
    near(colour_length(0.203, 5.5e-7), 45.0, 0.05);
    near(colour_length(0.216, 5.5e-7), 52.0, 0.05)
}
#[test]
fn houses() {
    for (l, d, r) in [(18.8, 5.08, 20.9), (19.5, 10.0, 18.5), (19.3, 1.02, 13.7), (38.3, 39.3, 46.5)] {
        let h = house_for(l, d);
        assert!((h / r - 1.0).abs() < 0.27, "{h} against {r}")
    }
}
#[test]
fn veils_and_cold() {
    assert_eq!(shades(1361.0, 40.0), 5);
    near(cold_enough(28e-6), 40.0, 0.01);
    assert_eq!(shades(1361.0, 0.0), 0)
}
#[test]
fn magnet_boom_and_far_dish() {
    near(boom_for(1.0, 1e-10), 13.0, 0.04);
    let d = send_dish(1.152e5, 7.8e11, 21.0, 0.036, 64.0);
    assert!((1.5..5.5).contains(&d), "{d}")
}
#[test]
fn array_tank_ice_arms() {
    let (_, p) = p_of("three-arm-array");
    assert_eq!(p.n, 27);
    near(p.span, 36.4e3, 0.06);
    let (_, p) = p_of("eye-tank");
    near(p.d, 39.3, 0.01);
    near(p.f, 41.4, 0.01);
    let (_, p) = p_of("ice-strings");
    near(p.n as f64, 86.0, 0.12);
    let (_, p) = p_of("long-arms");
    near(p.span, 4000.0, 1e-9);
    near(p.d, 0.34, 0.1);
    let (_, p) = p_of("three-lights");
    near(p.span, 2.5e9, 1e-9)
}
#[test]
fn giant_mirror_of_small_ones() {
    let (r, p) = p_of("hex-giant");
    near(p.d, 39.0, 0.01);
    let mut m = Mesh::new();
    let n = segments(&mut m, &eyes(&r, 1.0), &p, &pose(&r), K::SILVERED);
    near(n as f64, 798.0, 0.12)
}
#[test]
fn mirror_faces_lie_on_their_bowl() {
    let (r, p) = p_of("hex-ten");
    let mut m = Mesh::new();
    hexes(&mut m, &eyes(&r, 0.02), &T::ONE, p.d, p.f, p.hole, 0.7, 0.004, K::SILVERED, K::DARK);
    let mut n = 0;
    for t in m.t.iter().filter(|t| t.mat == K::SILVERED as u16) {
        for q in t.p {
            let r2 = (q[0] * q[0] + q[1] * q[1]) as f64;
            assert!((q[2] as f64 - r2 / (4.0 * p.f)).abs() < 1e-5);
            n += 1
        }
    }
    assert!(n > 1000)
}
#[test]
fn light_goes_to_the_focus() {
    let (r, p) = p_of("hex-ten");
    let mut m = Mesh::new();
    hexes(&mut m, &eyes(&r, 0.05), &T::ONE, p.d, p.f, p.hole, 0.7, 0.004, K::SILVERED, K::DARK);
    for t in m.t.iter().filter(|t| t.mat == K::SILVERED as u16) {
        let q = v(t.p[0][0] as f64, t.p[0][1] as f64, t.p[0][2] as f64);
        let n = v(t.n[0][0] as f64, t.n[0][1] as f64, t.n[0][2] as f64).norm();
        let d = -Z;
        let o = d - n * (2.0 * d.dot(n));
        let k = -(q.0 * o.0 + q.1 * o.1) / (o.0 * o.0 + o.1 * o.1).max(1e-12);
        let at = q + o * k;
        assert!(v(at.0, at.1, at.2 - p.f).len() < 0.004, "{at:?}")
    }
}
#[test]
fn liquid_bowl_turns_as_it_must() {
    let (r, p) = p_of("spin-pool");
    let w = liquid(&mut Mesh::new(), &eyes(&r, 1.0), &p);
    near(9.81 / (2.0 * w * w), p.f, 1e-9)
}
#[test]
fn faintness_goes_both_ways() {
    for m in [14.0, 20.0, 25.0] {
        let a = area_for(m, 900.0, 0.5, 0.8 * ARC);
        assert!((faintest(a, 900.0, 0.5, 0.8 * ARC) - m).abs() < 1e-6)
    }
}
#[test]
fn cells_and_cold_plates_match_the_budget() {
    for id in ["word-bearer", "radar-plank", "weather-eye", "time-bearer", "warm-map"] {
        let (r, p) = p_of(id);
        let a = made(&r, &p, 0.02).area(K::CELL) * 0.5;
        assert!(a > p.cells * 0.93 && a < p.cells * 1.10, "{id}: {a} against {}", p.cells)
    }
}
#[test]
fn every_record_can_be_met_and_grown() {
    let ids = Rec::all();
    assert!(ids.len() >= 58);
    for id in ids {
        let (r, p) = p_of(&id);
        assert!(p.short.is_empty(), "{id} {:?}", p.short);
        let m = made(&r, &p, 0.3f64.max(p.d * 0.01));
        assert!(m.t.len() > 100, "{id}");
        for t in &m.t {
            for q in t.p.iter().chain(t.n.iter()) {
                assert!(q.iter().all(|x| x.is_finite()), "{id} broken")
            }
        }
    }
}
#[test]
fn four_or_more_of_each() {
    let j = super::record::J::read(&crate::files::read(format!("{}/index.json", Rec::dir())).unwrap()).unwrap();
    let super::record::J::L(l) = j.get("records").unwrap() else { panic!() };
    let mut n: BTreeMap<String, usize> = BTreeMap::new();
    for q in l {
        *n.entry(q.s("group", "?")).or_default() += 1
    }
    assert_eq!(n.len(), 12);
    assert!(n.values().all(|x| *x >= 4), "{n:?}")
}
#[test]
fn every_record_stands_under_a_switch() {
    for id in Rec::all() {
        let r = Rec::load(&id);
        let s = r.raw.s("switch", "");
        let own = r.people != "harbour-city-now";
        assert_eq!(s, if own { "imaginedPeople" } else { "people" }, "{id}")
    }
}
#[test]
fn views_are_plain_records() {
    let j = super::record::J::read(&views()).unwrap();
    for id in Rec::all() {
        let q = j.get(&id).unwrap();
        assert!(q.n("sharpArcsec", -1.0) > 0.0, "{id}");
        let s = q.s("sense", "");
        assert!(!s.is_empty());
        if s == "light" && q.get("eye").is_none() {
            assert!(
                q.n("optics.apertureM", 0.0) > 0.0 && q.n("optics.focalM", 0.0) > 0.0 && q.n("sensor.pixelUm", 0.0) > 0.0,
                "{id}"
            )
        }
    }
}
#[test]
fn finer_eye_more_detail_same_size() {
    for id in ["three-arm-array", "ladder-mirror", "ringed-probe", "gilt-bowl", "horseshoe-mirror"] {
        let (r, p) = p_of(id);
        let a = made(&r, &p, 0.5).done();
        let b = made(&r, &p, 0.01).done();
        assert!(b.t.len() > a.t.len(), "{id}");
        near(width(&a), width(&b), 0.06)
    }
}
#[test]
fn same_seed_same_thing() {
    for id in ["skin-pits", "sight-avenue", "word-bearer"] {
        let (r, p) = p_of(id);
        let (a, b) = (made(&r, &p, 0.05), made(&r, &p, 0.05));
        assert!(a.t.len() == b.t.len() && a.t.iter().zip(&b.t).all(|(x, y)| x.p == y.p && x.n == y.n && x.mat == y.mat))
    }
}
#[test]
fn relatives_mixes_and_drawn_ones_hold() {
    for id in ["gilt-bowl", "three-arm-array", "word-bearer"] {
        let a = Rec::load(id);
        for s in 1..9 {
            let r = relative(&a, s, 0.3).expect("the tested relatives must fit");
            assert!(made(&r, &plan(&r), 1.0).t.len() > 50)
        }
    }
    let (a, b) = (Rec::load("cold-mirror"), Rec::load("silk-veils"));
    let m = mixed(&a, &b, 0.5);
    let p = plan(&m);
    let (pa, pb) = (plan(&a), plan(&b));
    assert!(p.d > pa.d.min(pb.d) * 0.99 && p.d < pa.d.max(pb.d) * 1.01);
    for s in 1..=48 {
        let (r, _) = drawn(s).expect("the tested seeds must fit");
        assert!(plan(&r).short.is_empty())
    }
}
#[test]
fn parts_can_be_lent() {
    let mut r = Rec::load("pole-crown");
    let p = plan(&r);
    let n = made(&r, &p, 0.1).t.len();
    if let super::record::J::O(o) = &mut r.raw {
        o.insert(
            "parts".into(),
            super::record::J::read(
                r#"{"add":[{"part":"horn","at":[0,0,2],"look":[0,0,1],"size":3,"len":5}],"swap":{"grown shell":"oiled oak"}}"#,
            )
            .unwrap(),
        );
    }
    let m = made(&r, &p, 0.1);
    assert!(m.t.len() > n && m.area(K::SHELL) == 0.0 && m.area(K::OAK) > 0.0)
}
#[test]
fn craft_go_round_in_their_time() {
    let o = Orbit { high: 5.5e5, tilt: 0.9, node: 1.0, start: 0.3, plate: 10., dull: 0.1, shine: 0.1, spread: 0.03 };
    let t = TAU / o.rate();
    near(t / 60.0, 95.6, 0.01);
    assert!((o.at(t) - o.at(0.0)).len() < 1.0)
}
#[test]
fn no_craft_shines_in_the_world_s_shade() {
    let sun = X;
    let w = Watcher { lat: 0.0, turn: PI };
    let mut n = 0;
    for o in shell(3, 20, 20, 5.5e5, 0.9) {
        let s = o.seen(0.0, &w, sun);
        let p = o.at(0.0);
        let in_shade = p.0 < 0.0 && (p.1 * p.1 + p.2 * p.2).sqrt() < RE;
        assert_eq!(s.lit, !in_shade);
        if in_shade {
            assert!(s.mag > 90.0);
            n += 1
        }
    }
    assert!(n > 100)
}
#[test]
fn low_craft_show_at_dusk_and_fail_at_midnight() {
    let all = shell(3, 72, 22, 5.5e5, 0.925);
    let w = Watcher { lat: 0.7, turn: 0.6 };
    let (_, e, _, u) = w.frame();
    let lit = |down: f64| {
        all.iter()
            .filter(|o| {
                let s = o.seen(0.0, &w, e * -down.cos() - u * down.sin());
                s.to.2 > 0.35 && s.lit
            })
            .count()
    };
    let (a, b) = (lit(0.17), lit(0.75));
    assert!(a > 8 && b == 0, "{a} {b}")
}
#[test]
fn roofs_open_only_on_clear_nights() {
    let ok = Air { clear: true, wind: 5.0, wet: 0.4 };
    assert_eq!(roof(-10.0, 3e4, &ok), 0.0);
    assert_eq!(roof(300.0, 3e4, &ok), 1.0);
    for a in [Air { clear: false, ..ok }, Air { wind: 19.0, ..ok }, Air { wet: 0.97, ..ok }] {
        assert_eq!(roof(300.0, 3e4, &a), 0.0)
    }
    let n = (0..20000).filter(|k| clear_night(5, *k, 0.7)).count();
    near(n as f64 / 20000.0, 0.7, 0.03)
}
#[test]
fn bowls_turn_as_one_without_a_jump() {
    let f = |t: f64| tracked(9, t, 0.594).d();
    let mut last = f(0.0);
    for i in 1..14400 {
        let d = f(i as f64 * 0.5);
        assert!(d.dot(last).clamp(-1.0, 1.0).acos() < 0.02, "at {}", i as f64 * 0.5);
        last = d
    }
    let a = tracked(9, 5000.25, 0.594);
    let _ = tracked(9, 100.0, 0.594);
    let b = tracked(9, 5000.25, 0.594);
    assert!(a.az.to_bits() == b.az.to_bits() && a.alt.to_bits() == b.alt.to_bits())
}
#[test]
fn sky_by_day_and_after_sunset() {
    let b = Band::new(BandKind::Visible);
    let at = |up: f64| {
        let e = up.to_radians();
        Sky::new(&b, &[scenes::sun(v(e.cos(), 0., e.sin()), 1.0)], 100.0, 1.0, &[0.15; 8])
    };
    let day = at(45.0).shine_down().lum();
    assert!((7.0..28.0).contains(&day), "{day} klx of sky by day");
    let six = at(-6.0).shine_down().lum() * 1e3;
    assert!((1.0..10.0).contains(&six), "{six} lx at 6 degrees down, 3.4 published");
    let z = at(-6.0).far_light(Z);
    assert!(z.2 > z.0 * 1.5, "blue hour is blue {z:?}")
}
#[test]
fn net_lets_its_share_through() {
    let mut s = Scene::new();
    let mut m = Mesh::new();
    m.quad(v(-1., -1., 0.), v(1., -1., 0.), v(1., 1., 0.), v(-1., 1., 0.), K::NET);
    s.place(m, T::ONE);
    s.ready();
    let mut r = R(3);
    let n = 20000;
    let k = (0..n).filter(|_| s.hit(v(r.r(-0.9, 0.9), r.r(-0.9, 0.9), 1.0), -Z, 10.0).is_none()).count();
    near(k as f64 / n as f64, 0.72, 0.02)
}
#[test]
fn petals_leave_the_right_share_open() {
    let mut m = Mesh::new();
    space::petals(&mut m, &G { see: 0.1, hip: 1., step: 0.17, tall: 1.7, seed: 1, loose: 0.0 }, &T::ONE, 20.0, 0.42, 24);
    let mut s = Scene::new();
    s.place(m, T::ONE);
    s.ready();
    let shut = |r: f64| {
        let n = 3000;
        (0..n).filter(|i| s.hit(polar(r, TAU * *i as f64 / n as f64, 5.0), -Z, 10.0).is_some()).count() as f64 / n as f64
    };
    assert!(shut(5.0) > 0.99 && shut(10.0) > 0.85 && shut(19.5) < 0.35 && shut(14.0) > shut(17.0))
}
#[test]
#[ignore]
fn print_twilight() {
    let b = Band::new(BandKind::Visible);
    for up in [45.0f64, 10.0, 0.0, -3.0, -6.0, -9.0, -12.0] {
        let e = up.to_radians();
        let s = Sky::new(&b, &[scenes::sun(v(e.cos(), 0., e.sin()), 1.0)], 100.0, 1.0, &[0.15; 8]);
        let d = s.shine_down();
        println!("{up} {:.4e} lx  zenith {:?}", d.lum() * 1e3, s.far_light(Z))
    }
}
