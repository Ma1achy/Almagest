use super::{det, fire::*, globe::*, grow::*, math::*, mats::*, mesh::Mesh, record::J, scenes::*, ship, size::*, table, traffic};
fn near(a: f64, b: f64, r: f64) {
    assert!((a / b - 1.0).abs() < r, "{a} against {b}")
}
fn quick(s: &str) -> J {
    J::read(s).expect("the fixture is a JSON record")
}
#[test]
fn own_functions_agree_with_the_library() {
    for i in 1..400 {
        let x = i as f64 * 0.137;
        near(det::ln(x), x.ln() + 0.0, if (x - 1.0).abs() < 0.2 { 1e-9 } else { 1e-13 });
        near(det::exp(x * 0.3), (x * 0.3).exp(), 1e-13);
        assert!((det::sin(x) - x.sin()).abs() < 1e-13);
        assert!((det::cos(-x) - x.cos()).abs() < 1e-13)
    }
}
#[test]
fn one_stage_obeys_the_rocket_equation() {
    let w = World::of(&quick("{}"));
    let t = tech(1968.0);
    let f = [fuel(Burn::Hydrogen)];
    let (s, m) = stack(&f, &[1.0], 4000.0, 1e4, &World { p: 0.0, ..w }, &t, Back::No, 0.8, 4, 8.0, 0.0).unwrap();
    let q = &s[0];
    near((m / (m - q.prop)).ln() * q.isp * G0, 4000.0, 1e-6);
    near(m, q.prop + q.dry + 1e4, 1e-9)
}
#[test]
fn round_speed_and_escape() {
    let w = World::of(&quick("{}"));
    near(w.round(), 7800.0, 0.01);
    let m = World::of(&quick(r#"{"place":{"g":1.62,"r":1737000,"air":0,"p":0}}"#));
    near(m.round(), 1680.0, 0.01)
}
#[test]
fn the_year_chooses_the_craft() {
    let at = |y: f64| design(&quick(&format!(r#"{{"when":{y},"need":{{"load":5000}}}}"#)));
    let (a, b, c) = (at(1958.0), at(1970.0), at(2020.0));
    assert!(a.stages.iter().all(|s| s.fuel.b != Burn::Hydrogen));
    assert!(b.stages.iter().skip(1).any(|s| s.fuel.b == Burn::Hydrogen));
    assert!(a.gross > b.gross && b.gross > c.gross, "{} {} {}", a.gross, b.gross, c.gross)
}
#[test]
fn near_the_real_ones() {
    // source: published craft masses & sizes (search)
    let m = make("three-to-the-moon", &[]);
    let d = m.design.as_ref().unwrap();
    assert_eq!(d.stages.len(), 3);
    assert!(d.stages[0].fuel.b == Burn::Kero && d.stages[1].fuel.b == Burn::Hydrogen);
    near(d.gross, 2.9e6, 0.40);
    near(m.tall, 110.6, 0.15);
    let w = make("winged-carrier", &[]);
    near(w.design.as_ref().unwrap().gross, 2.03e6, 0.15);
    near(w.get("span"), 23.8, 0.10);
    near(w.get("long"), 32.8, 0.12);
    let l = make("moon-lander", &[]);
    near(l.get("mass"), 15.2e3, 0.32);
    let a = make("tall-fins", &[]);
    near(a.get("mass"), 12.8e3, 0.25);
    near(a.tall, 14.0, 0.25)
}
#[test]
fn engine_mouths_match() {
    let (re, rt) = bell(6.77e6, 7e6, 16.0);
    near(re, 1.8, 0.05);
    near(rt, 0.45, 0.07)
}
#[test]
fn every_ride_to_orbit_closes() {
    for (id, _) in table::ids() {
        let (j, _) = load(&id, &[]);
        if j.s("kind", "") != "rocket" || j.s("need.to", "orbit") == "high" {
            continue;
        }
        let d = design(&j);
        let (ride, left) = d.fly();
        assert!(left >= 0.0, "{id} {left}");
        assert!(ride.last().unwrap().h > 0.5 * d.world.low(), "{id}");
        for s in &d.stages {
            assert!(s.use_ < 1.15, "{id} wall loaded to {}", s.use_)
        }
    }
}
#[test]
fn ships_shed_their_heat_and_close() {
    for (id, _) in table::ids() {
        let (j, r) = load(&id, &[]);
        let d = j.s("craft.drive", "");
        if j.s("kind", "") != "ship" || ["bent", "sail", "beam"].contains(&d.as_str()) {
            continue;
        }
        let s = ship::work(&j, &r);
        assert!(s.closes, "{id}");
        near(s.cool * 2.0 * super::budget::face(s.tcool, r.sink), s.waste, 1e-9);
        near(s.ve * s.ratio.ln(), s.speed, 1e-9);
        near(s.jet, 0.5 * s.push * s.ve, 1e-9);
        if r.gravity > 0.0 {
            near(s.arm * s.spin * s.spin, r.gravity, 1e-9)
        }
    }
}
#[test]
fn sail_push_is_light_over_c() {
    let c = make("sun-sail", &[]);
    near(1.88 * 1361.0 / crate::constants::LIGHT_SPEED_M_S * c.get("area") / c.get("mass"), c.get("push"), 1e-6);
    assert!(make("beam-disc", &[]).get("hot") < 700.0)
}
#[test]
fn same_record_same_bits() {
    for id in ["three-to-the-moon", "seed-of-many", "five-down"] {
        let (a, b) = (make(id, &[]), make(id, &[]));
        let (x, y) = (a.whole(), b.whole());
        assert_eq!(x.t.len(), y.t.len());
        assert!(x.t.iter().zip(&y.t).all(|(p, q)| p.p == q.p && p.mat == q.mat))
    }
    let d = design(&quick(r#"{"when":1968,"need":{"load":35000,"crew":3,"days":10,"more":3150}}"#));
    let e = design(&quick(r#"{"when":1968,"need":{"load":35000,"crew":3,"days":10,"more":3150}}"#));
    assert_eq!(d.gross.to_bits(), e.gross.to_bits())
}
#[test]
fn bodies_shape_the_craft() {
    let (a, b) = (make("moon-lander", &[]), make("five-down", &[]));
    let pads = |c: &Craft| {
        let mut n = std::collections::BTreeSet::new();
        for t in &c.pieces[0].m.t {
            let p = t.p[0];
            let r = (p[0] * p[0] + p[1] * p[1]).sqrt();
            if (r as f64) > c.wide * 0.93 {
                n.insert(((p[1].atan2(p[0]) + 3.3) * 4.0) as i32);
            }
        }
        n
    };
    assert!(pads(&a).len() < pads(&b).len())
}
#[test]
fn plume_by_pressure() {
    let f = Fire {
        p: V::default(),
        dir: v(0., 0., -1.),
        re: 1.8,
        burn: Burn::Kero,
        thrust: 7e6,
        piece: 0,
        stage: 0,
        eps: 16.0,
        pc: 7e6,
        small: false,
    };
    let (a, b, c) =
        (Jet::new(&[f], 1.013e5, 0.0, 1968.0, 1.0), Jet::new(&[f], 1e4, 0.0, 1968.0, 1.0), Jet::new(&[f], 1.0, 0.0, 1968.0, 1.0));
    assert!(a.over > 0.3 && a.over < 1.6, "{}", a.over);
    assert!(a.edge(8.0) < b.edge(8.0) && b.edge(8.0) < c.edge(8.0));
    near(a.rho * a.speed * PI * f.re * f.re, f.thrust / a.speed, 1e-9)
}
#[test]
fn flames_are_hot_grit() {
    let b = Band::new(BandKind::Visible);
    let mk = |burn: Burn| {
        Jet::new(
            &[Fire {
                p: V::default(),
                dir: v(0., 0., -1.),
                re: 1.8,
                burn,
                thrust: 7e6,
                piece: 0,
                stage: 0,
                eps: 16.0,
                pc: 7e6,
                small: false,
            }],
            1.013e5,
            0.0,
            2020.0,
            1.0,
        )
    };
    let see = |j: &Jet| j.look(&b, &[], v(60., 0., -14.), v(-1., 0., 0.), 1e30, 1e-3, false, 0.5).map_or(0.0, |s| s.light.lum());
    let (k, h) = (see(&mk(Burn::Kero)), see(&mk(Burn::Hydrogen)));
    assert!(k > b.body(1500.0).lum() && k < b.body(2900.0).lum(), "{k}");
    assert!(h < 0.35 * k, "{h} {k}")
}
#[test]
fn smoke_loses_light_by_depth() {
    let p = Puff { p: V::default(), r: 10.0, k: 0.2, al: 0.99 };
    let s = Smoke::new(&[p], 40, v(0., 0., 1.), V::all(100.0), V::all(1.0), &[], -1e9, 3, V::default(), 4.0);
    let b = Band::new(BandKind::Visible);
    let d = v(0., 0., 1.);
    let (a, c) = (s.shade(&b, v(0., 0., -11.), d).1, s.shade(&b, v(0., 0., 11.9), d).1);
    assert!(a < 0.4 && c > 0.95, "{a} {c}");
    assert!(s.shade(&b, v(50., 0., 0.), d).1 > 0.999)
}
#[test]
fn shield_heat() {
    let (q, t) = Entry::heat(4.7, 11000.0, 1.0e-4);
    assert!(q > 5e5 && q < 5e6, "{q}");
    assert!(t > 1800.0 && t < 3200.0, "{t}")
}
#[test]
fn traffic_by_formula() {
    let f = traffic::flow(2025.0, 8.2e9, 1e4);
    near(f.up, 325.0, 1e-6);
    assert_eq!(traffic::flow(1950.0, 8.2e9, 1e4).up, 0.0);
    let k = traffic::flier(9, 77, 9.81, 6.371e6, 86164.0);
    let r = |t: f64| {
        let p = k.at(t);
        (p.0 * p.0 + p.1 * p.1 + p.2 * p.2).sqrt()
    };
    near(r(0.0), k.a, 1e-9);
    near(r(1e6), k.a, 1e-9);
    let hi = traffic::shells(9.81, 6.371e6, 86164.0)[4].2 * 6.371e6;
    near(hi, 3.579e7, 0.01);
    let n: usize = (0..365).map(|w| traffic::leaves(3, w, 1.0, 325.0).len()).sum();
    near(n as f64, 325.0, 0.12);
    assert_eq!(traffic::leaves(3, 200, 1.0, 325.0), traffic::leaves(3, 200, 1.0, 325.0))
}
#[test]
fn standing_craft_do_not_tip() {
    for id in ["moon-lander", "five-down", "moon-hauler"] {
        let c = make(id, &[]);
        assert!(c.wide / (c.tall * 0.55) > 0.8, "{id}")
    }
}
#[test]
fn parts_have_no_bad_faces() {
    for (id, _, c) in table::all() {
        let m: Mesh = c.whole();
        assert!(m.t.iter().all(|t| t.p.iter().flatten().chain(t.n.iter().flatten()).all(|x| x.is_finite())), "{id}")
    }
}
#[test]
fn kin_are_steady_and_differ() {
    let a = super::mix::fresh(4);
    let b = super::mix::fresh(4);
    assert_eq!(a.0, b.0);
    assert_eq!(a.1.whole().t.len(), b.1.whole().t.len());
    let m = |s: u64| {
        let (j, _) = super::mix::kin("three-to-the-moon", s);
        design(&j).gross
    };
    assert!((m(1) / m(2) - 1.0).abs() > 0.02)
}
#[test]
fn lent_things_change_only_what_they_name() {
    let l = super::mix::lend("three-to-the-moon", "float-up", "skin");
    let (j, _) = load("three-to-the-moon", &l);
    assert_eq!(j.s("look.tank", ""), "blue");
    assert_eq!(j.n("need.load", 0.0), 35000.0);
    assert_eq!(design(&j).gross, design(&load("three-to-the-moon", &[]).0).gross)
}
#[test]
fn the_search_is_wide() {
    let d = design(&load("three-to-the-moon", &[]).0);
    assert!(d.tried > 5000, "{}", d.tried);
    eprintln!("tried {}", d.tried)
}
#[test]
fn first_seconds_follow_the_push() {
    for id in ["float-up", "three-to-the-moon", "winged-carrier"] {
        let d = design(&load(id, &[]).0);
        let (r, _) = d.fly();
        let k = r.iter().position(|g| g.t >= 3.0).unwrap();
        let want = 0.5 * d.world.g * (d.need.lift - 1.0) * 9.0;
        let g = &r[k];
        assert!((g.h / want) > 0.7 && (g.h / want) < 1.5, "{id} at {} s {} m, wanted about {want}", g.t, g.h)
    }
}
#[test]
fn cabin_height_is_known() {
    let c = make("three-to-the-moon", &[]);
    let (lo, hi) = c.bounds();
    let z = c
        .pieces
        .iter()
        .find(|p| p.name == "cabin")
        .unwrap()
        .m
        .t
        .iter()
        .flat_map(|t| t.p.iter())
        .map(|p| p[2] as f64)
        .fold((1e9f64, -1e9f64), |a, z| (a.0.min(z), a.1.max(z)));
    eprintln!("cabin {:.4} {:.4}", (z.0 - lo.2) / (hi.2 - lo.2), (z.1 - lo.2) / (hi.2 - lo.2));
    assert!(z.0 > 0.7 * hi.2)
}
#[test]
fn puffs_are_born_once() {
    let path = |t: f64| (v(0., 0., 5.0 * t * t), v(0., 0., -1.));
    let at = |t: f64| crate::craft::pad::clouds(t, 2e7, Burn::Solid, &path, 3.0, 15.0, 7, V::default(), 1.0);
    let (a, b) = (at(6.0), at(6.0 + 1.0 / 24.0));
    assert!(b.len() >= a.len());
    let n = a.iter().zip(&b).filter(|(p, q)| (p.p - q.p).len() < 12.0 && (q.r / p.r - 1.0).abs() < 0.25).count();
    assert!(n as f64 > 0.60 * a.len() as f64, "{n} of {}", a.len());
    assert_eq!(at(6.0).len(), a.len())
}
