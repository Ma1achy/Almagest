use crate::{alien, body::*, earth, geometry::*, light::Sky, mesh::*};
const M0: Mats = Mats { cap: 0, gill: 1, stem: 2, veil: 3 };
fn one(seed: u64, age: f32) -> One {
    One { seed, age, fine: 1.0, ..One::default() }
}
#[test]
fn same_seed_same_body_other_seed_other_body() {
    let r = earth::kind("fly-agaric");
    let f = |s| build(&r, M0, one(s, 0.5)).0.v.iter().map(|v| v.p.0.to_bits() as u64).fold(0u64, |a, b| a.rotate_left(5) ^ b);
    assert_eq!(f(3), f(3));
    assert_ne!(f(3), f(4))
}
#[test]
fn every_kind_grows_at_every_age() {
    for k in earth::TWELVE {
        let r = earth::kind(k);
        for a in [0.05, 0.3, 0.5, 0.8, 1.0] {
            let (m, _) = build(&r, M0, One { fine: 1.5, ..one(2, a) });
            assert!(m.t.len() > 100, "{k} {a}");
            assert!(m.v.iter().all(|v| v.p.0.is_finite() && v.p.1.is_finite() && v.p.2.is_finite()), "{k} {a}")
        }
    }
}
#[test]
fn bodies_are_shut() {
    for k in ["fly-agaric", "cep", "coral", "elf-cup", "morel"] {
        let (m, _) = build(&earth::kind(k), M0, One { fine: 2.0, ..one(1, 0.5) });
        let key = |i: u32| {
            let p = m.v[i as usize].p;
            ((p.0 * 2e3).round() as i64, (p.1 * 2e3).round() as i64, (p.2 * 2e3).round() as i64)
        };
        let mut e = std::collections::HashMap::new();
        for t in &m.t {
            for j in 0..3 {
                let (a, b) = (key(t[j]), key(t[(j + 1) % 3]));
                if a == b {
                    continue;
                }
                *e.entry((a, b)).or_insert(0i32) += 1;
                *e.entry((b, a)).or_insert(0) -= 1
            }
        }
        let bad = e.values().filter(|v| **v > 0).count();
        assert!((bad as f32) < 0.004 * e.len() as f32, "{k}: {bad} of {}", e.len())
    }
}
#[test]
fn cap_unrolls_and_stem_runs_first() {
    let r = earth::kind("fly-agaric");
    let (a, b) = (growth(&r, 0.25), growth(&r, 0.55));
    assert!(a.1 / b.1 > a.0 / b.0 * 0.9 && a.3 > b.3 + 30.0);
    let w = |age| {
        let (m, _) = build(&r, M0, one(1, age));
        let (l, h) = m.bounds();
        h.0 - l.0
    };
    assert!(w(0.55) > 1.8 * w(0.15))
}
#[test]
fn gaps_between_gills_stay_near_the_wanted() {
    let r = earth::kind("fly-agaric");
    let Under::Gills { full, gap, .. } = r.under else { panic!() };
    let tiers = ((TAU * r.r * 0.95 / (gap * full as f32)).log2().ceil() as i32).clamp(0, 5);
    let at_rim = TAU * r.r * 0.95 / ((full << tiers) as f32);
    assert!(at_rim > 0.45 * gap && at_rim <= gap * 1.01, "{at_rim}")
}
#[test]
fn imagined_life_is_off_by_default() {
    assert!(alien::allowed(Default::default()).is_empty());
    assert_eq!(alien::allowed(alien::Setting { imagined_life: true }).len(), 6);
    assert_eq!(alien::thirty().len(), 30)
}
/// source: Greenhill buckling limit; ESTIMATE E = 50 MPa, 350 kg/m^3
#[test]
fn the_vault_can_stand() {
    let r = alien::kind("vault");
    let top = 1.25 * (50e6f32 * (r.sr * 1e-3).powi(2) / (350.0 * 9.81)).powf(1.0 / 3.0);
    assert!(r.h * 1e-3 < 0.67 * top, "{top}")
}
#[test]
fn a_clear_day_is_white_and_evening_is_warm() {
    let q = |el: f32| {
        let s = Sky::new(el, 0.0, 0.10, 0.0, 1.0);
        let u = |b: usize| s.e[b] * s.sun.2;
        (u(3), u(1))
    };
    let (r, b) = q(45.0);
    assert!((r / b) > 0.8 && (r / b) < 1.4, "{}", r / b);
    let (r2, b2) = q(6.0);
    assert!(r2 / b2 > 2.0 * r / b)
}
