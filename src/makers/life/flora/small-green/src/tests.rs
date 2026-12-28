use crate::{geometry::*, law::*};
fn flat(p: V) -> f32 {
    p.2
}
fn sheet(k: &[Kind], s: u32, lo: (f32, f32), hi: (f32, f32), t: f64, h: Here) -> Patch {
    Patch::new(k, s, V(lo.0, lo.1, -1.0), V(hi.0, hi.1, 1.0), Time::years(t), &flat, &move |_, _| h)
}
fn stone(bare: f64) -> Here {
    Here {
        wet: 0.26,
        light: 0.9,
        ph: 5.2,
        food: 0.3,
        salt: 0.0,
        drown: 0.0,
        blow: 0.0,
        wall: 0.4,
        cold: -4.0,
        soil: 0.0,
        bare: Time::years(bare),
    }
}
#[test]
fn a_spot_does_not_depend_on_the_cut() {
    let k = earth();
    let h = stone(-260.0);
    let a = sheet(&k, 5, (0.0, 0.0), (600.0, 600.0), 0.0, h);
    let b = sheet(&k, 5, (250.0, 180.0), (420.0, 400.0), 0.0, h);
    let mut held = 0;
    for i in 0..60 {
        for j in 0..60 {
            let p = V(255.0 + i as f32 * 2.7, 185.0 + j as f32 * 3.5, 0.0);
            let f = |h: Hold| (h.id, h.age.to_bits(), h.foe.to_bits());
            assert_eq!(a.at(p).map(f), b.at(p).map(f));
            held += a.at(p).is_some() as i32
        }
    }
    assert!(held > 600, "{held}")
}
fn near_and_far(age: f64, seed: u32) {
    let k = earth();
    let h = stone(-age);
    let m = mean(&k, &h, Time::years(0.0));
    let mut c = vec![0f32; k.len() + 1];
    let mut n = 0.0;
    for s in 0..4 {
        let p = sheet(&k, seed * 100 + s, (0.0, 0.0), (2400.0, 2400.0), 0.0, h);
        for i in 0..110 {
            for j in 0..110 {
                c[p.at(V(i as f32 * 21.0 + 3.0, j as f32 * 21.0 + 7.0, 0.0)).map_or(k.len(), |h| h.kind as usize)] += 1.0;
                n += 1.0
            }
        }
    }
    let bare = c[k.len()] / n;
    println!("age {age}: bare {bare:.3} near, {:.3} far", m[k.len()]);
    assert!((bare - m[k.len()]).abs() < 0.06, "bare {bare} against {}", m[k.len()]);
    for q in 0..k.len() {
        assert!((c[q] / n - m[q]).abs() < 0.12, "{} {} {}", k[q].name, c[q] / n, m[q])
    }
}
#[test]
fn far_is_the_mean_of_near_young() {
    near_and_far(50.0, 1)
}
#[test]
fn far_is_the_mean_of_near_middle() {
    near_and_far(110.0, 2)
}
#[test]
fn far_is_the_mean_of_near_old() {
    near_and_far(300.0, 3)
}
#[test]
fn a_wall_gets_as_many_as_a_floor() {
    let k = earth();
    let h = stone(-100.0);
    let s = 0.70710677f32;
    let tilt = move |p: V| (p.2 + p.0) * s;
    let a = sheet(&k, 7, (0.0, 0.0), (3000.0, 3000.0), 0.0, h)
        .col
        .iter()
        .filter(|c| c.at.0.min(c.at.1) > 0.0 && c.at.0.max(c.at.1) < 3000.0)
        .count() as f32;
    let q = 3000.0 * s;
    let b = Patch::new(&k, 7, V(0.0, 0.0, -q), V(q, 3000.0, 0.0), Time::years(0.0), &tilt, &move |_, _| h)
        .col
        .iter()
        .filter(|c| c.at.0 > 0.0 && c.at.0 < q && c.at.1 > 0.0 && c.at.1 < 3000.0)
        .count() as f32;
    assert!((a / b - 1.0).abs() < 0.15, "{a} {b}")
}
#[test]
fn nothing_grows_without_means() {
    let k = earth();
    let now = Time::years(0.0);
    for h in [Here { blow: 1.2, ..stone(-500.0) }, Here { wet: 0.0, light: 0.0, ..stone(-500.0) }, stone(1.0)] {
        assert!(mean(&k, &h, now)[k.len()] > 0.995, "{:?}", mean(&k, &h, now))
    }
}
#[test]
fn largest_ring_tells_the_age() {
    let k = earth();
    let n = k.iter().position(|x| x.name == "map-lichen").unwrap();
    let r = |a: f64| {
        sheet(&k, 9, (0.0, 0.0), (3000.0, 3000.0), 0.0, stone(-a))
            .col
            .iter()
            .filter(|c| c.kind as usize == n)
            .map(|c| c.r)
            .fold(0.0, f32::max)
    };
    let (a, b, c) = (r(40.0), r(120.0), r(300.0));
    assert!(a < b && b < c, "{a} {b} {c}");
    assert!(b > 18.0 && b < 0.42 * 108.0, "{b}")
}
#[test]
fn age_only_adds_until_it_ends() {
    let k: Vec<Kind> = earth().into_iter().filter(|k| k.span == 0.0).collect();
    let h = stone(-200.0);
    let a = sheet(&k, 3, (0.0, 0.0), (400.0, 400.0), -50.0, h);
    let b = sheet(&k, 3, (0.0, 0.0), (400.0, 400.0), 0.0, h);
    for c in &a.col {
        assert!(b.col.iter().any(|d| d.id == c.id && d.r >= c.r))
    }
}
#[test]
fn the_tide_sorts_the_shore() {
    let k = earth();
    let who = |z: f32| {
        let (u, w) = tide(z, 1.6, 0.8);
        let h = Here {
            wet: w,
            drown: u,
            salt: (0.2 + w).min(1.0) * if z > 9.0 { 0.0 } else { 1.0 },
            light: 0.9,
            ph: 7.0,
            food: 0.6,
            wall: 0.8,
            blow: 0.3,
            ..stone(-300.0)
        };
        let m = mean(&k, &h, Time::years(0.0));
        let q = (0..k.len()).max_by(|a, b| m[*a].total_cmp(&m[*b])).unwrap();
        (k[q].name.clone(), m[q])
    };
    for z in [-1.0f32, 0.2, 1.0, 1.7, 2.3, 4.0] {
        println!("{z} m: {:?}", who(z))
    }
    assert!(who(1.7).0 == "sea-tar");
    assert!(who(-0.2).0.contains("wrack"));
    assert!(who(4.0).0 != "sea-tar")
}
#[test]
fn wet_moss_dries() {
    assert!(soaked(0.0, 2.0, 0.2) > 0.99);
    assert!(soaked(24.0, 2.0, 0.2) < 0.05);
    let mut l = 2.0;
    for i in 0..50 {
        let s = soaked(i as f32, 2.0, 0.2);
        assert!(s <= l);
        l = s
    }
}
#[test]
fn windows_run_backward_too() {
    let t = Time::years(-3.2);
    let (n, s) = t.window(YEAR);
    assert_eq!(n, -4);
    assert!((s - 0.8).abs() < 1e-3);
    assert!((Time::years(100.0).since(Time::years(-100.0)) - 200.0).abs() < 1e-6)
}
