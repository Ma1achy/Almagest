use small_animals::{
    build::{self, *},
    json::J,
    life::*,
    m::*,
    motion::*,
    trace::Scene,
};
const ALL: [&str; 11] =
    ["rose-chafer", "peacock", "bumblebee", "dragonfly", "spider", "ant", "grasshopper", "crab", "snail", "millipede", "moth"];
fn grown(name: &str, seed: u64) -> (J, Body, Scene) {
    let rec = build::read(name);
    let mut s = Scene::default();
    let mut p = Pose::new(M::ONE, seed);
    p.error_mm = rec.n("length", 10.0) / 150.0;
    p.hair = 0.05;
    let b = grow(&mut s, &rec, &p);
    (rec, b, s)
}
#[test]
fn every_record_grows_and_stays_near_its_length() {
    for n in ALL {
        let (rec, _, s) = grown(n, 1);
        let m = &s.models[0];
        let len = m.all.b.0 - m.all.a.0;
        let l = rec.n("length", 0.0);
        assert!(len > 0.6 * l && len < 2.7 * l, "{n}: {len} for {l}");
        for v in m.v.iter() {
            assert!(v.p.0.is_finite() && v.n.len() > 0.5 && v.n.len() < 1.5, "{n}");
        }
    }
}
#[test]
fn the_same_seed_gives_the_same_body() {
    let (_, _, a) = grown("ant", 7);
    let (_, _, b) = grown("ant", 7);
    let (_, _, c) = grown("ant", 8);
    let p = |s: &Scene| s.models[0].rod.iter().take(50).map(|r| r.b.0).collect::<Vec<_>>();
    assert_eq!(p(&a), p(&b));
    assert_ne!(p(&a), p(&c));
}
#[test]
fn left_and_right_match() {
    let (_, b, _) = grown("rose-chafer", 1);
    for k in ["fore", "mid", "hind", "feeler"] {
        let (l, r) = (&b.joints[&format!("{k}+")], &b.joints[&format!("{k}-")]);
        for (p, q) in l.iter().zip(r) {
            assert!((p.0 - q.0).abs() < 1e-3 && (p.1 + q.1).abs() < 1e-3 && (p.2 - q.2).abs() < 1e-3, "{k}");
        }
    }
}
#[test]
fn stiff_pieces_keep_their_length_in_any_pose() {
    let rec = build::read("grasshopper");
    let mut s = Scene::default();
    let up = |p: V, d: V| {
        if d.2 < -0.01 {
            let z = -3.4 + 0.5 * (p.0 * 0.4).sin();
            Some((p + d * ((z - p.2) / d.2), Z))
        } else {
            None
        }
    };
    let mut p = Pose::new(M::ONE, 1);
    p.error_mm = 0.2;
    p.hair = 0.0;
    p.ground = Some(&up);
    let b = grow(&mut s, &rec, &p);
    for a in rec.l("axes").iter().filter(|a| a.s("does") == "bear") {
        let q = &b.joints[&format!("{}+", a.s("id"))];
        for (i, w) in a.l("pieces").iter().enumerate() {
            if i > 0 {
                let l = (q[i + 1] - q[i]).len();
                assert!((l - w.nums()[0]).abs() < 0.02 * w.nums()[0] + b.short, "{} {i}: {l}", a.s("id"));
            }
        }
    }
}
#[test]
fn standing_feet_do_not_slide_and_enough_are_down() {
    let (rec, b, _) = grown("ant", 1);
    let w = Walk::new(20.0, legs(&rec, &b.joints, &M::ONE));
    assert_eq!(w.legs.len(), 6);
    let g = |p: V, d: V| {
        if d.2 < 0.0 {
            let z = 0.2 * (p.0 * 0.9).sin();
            Some((V(p.0, p.1, z), Z))
        } else {
            None
        }
    };
    let path = |s: f32| (V(s, 0.3 * (s * 0.2).sin(), 0.0), 0.06 * (s * 0.2).cos());
    let mut was = w.at(0.0, &path, &g, 1.0);
    for i in 1..600 {
        let n = w.at(i as f32 / 600.0, &path, &g, 1.0);
        let up = n.down.iter().filter(|d| **d).count();
        assert!(up >= 3, "{up} down at {i}");
        for (k, l) in w.legs.iter().enumerate() {
            if n.down[k] && was.down[k] {
                let d = (n.feet[&l.key].0 - was.feet[&l.key].0).len();
                assert!(d < 1e-3 || d > 0.3, "{d}");
            }
        }
        was = n;
    }
}
#[test]
fn many_legs_run_in_waves() {
    let (rec, b, _) = grown("millipede", 1);
    let l = legs(&rec, &b.joints, &M::ONE);
    assert_eq!(l.len(), 164);
    let w = Walk::new(15.0, l);
    let g = |p: V, _: V| Some((V(p.0, p.1, 0.0), Z));
    let s = w.at(0.31, &|s| (V(s, 0.0, 0.0), 0.0), &g, 1.7);
    let n = s.down.iter().filter(|d| **d).count() as f32 / 164.0;
    assert!((n - w.duty).abs() < 0.12, "{n} {}", w.duty);
}
#[test]
fn bees_and_butterflies_beat_as_measured() {
    let b = beats(0.2, 105.0, 25.0, 1.0, 1.0);
    let p = beats(0.25, 1650.0, 66.0, 1.0, 1.0);
    assert!((b - 150.0).abs() < 1.0);
    assert!(p > 8.0 && p < 25.0, "{p}");
}
#[test]
fn need_decides_who_is_there() {
    let k = |n: &str| KINDS.iter().find(|k| k.name == n).unwrap();
    let day = Spot::mild();
    let bee = k("bumblebee");
    assert!(bee.density(&day) > 0.001);
    assert_eq!(bee.density(&Spot { flowers: &[], ..day }), 0.0);
    assert!(k("peacock").density(&Spot { wind: 9.0, ..day }) < 0.25 * k("peacock").density(&day));
    assert!(k("peacock").density(&Spot { sun: 0.0, t: 14.0, ..day }) < 0.2 * k("peacock").density(&day));
    let dusk = Spot { high: 1.0, hour: 21.0, t: 17.0, sun: 0.0, water: 3.0, wind: 0.4, ..day };
    assert!(k("mayfly").density(&dusk) > 50.0 * k("mayfly").density(&Spot { high: 50.0, ..dusk }));
    assert!(k("mayfly").density(&dusk) > 50.0 * k("mayfly").density(&Spot { water: 500.0, ..dusk }));
    assert!(
        k("yellow underwing").density(&Spot { high: -12.0, t: 15.0, sun: 0.0, ..day }) > 0.0
            && k("yellow underwing").density(&day) < 1e-6
    );
    for q in KINDS {
        assert_eq!(q.density(&Spot { oxygen: 2.0, ..day }), 0.0, "{}", q.name);
    }
}
#[test]
fn numbers_on_the_ground_follow_the_density() {
    let s = Spot::mild();
    for (k, q) in KINDS.iter().enumerate() {
        let d = q.density(&s);
        let mut n = 0;
        for i in 0..150 {
            for j in 0..150 {
                n += cell(5, i, j, &s).iter().filter(|o| o.kind == k).count();
            }
        }
        let e = d * 22500.0;
        assert!((n as f32 - e).abs() < 5.0 * e.sqrt() + 3.0 + if d > 5.0 { 0.03 * e } else { 0.0 }, "{}: {n} for {e}", q.name);
    }
    assert_eq!(cell(9, 3, 4, &s).len(), cell(9, 3, 4, &s).len());
}
#[test]
fn size_follows_air_and_pull() {
    assert!((largest(21.0, 1.0) - 1.0).abs() < 1e-6);
    assert!(largest(33.0, 1.0) < 1.01);
    assert!(largest(33.0, 0.4) > 1.5 && largest(21.0, 0.4) < 1.01);
    assert!(leg_for(0.3) > 1.7);
}

#[test]
fn every_picture_is_given() {
    let one = std::env::var("ONE").ok();
    for n in [
        "bee",
        "chafer",
        "peacock",
        "dragonfly",
        "grasshopper",
        "snail",
        "millipede",
        "ants",
        "crab",
        "spider",
        "moth",
        "hearthback",
        "shoalwing",
        "lenswright",
        "reedwalker",
        "emberling",
        "stages",
        "uv",
        "meadow1",
        "walk",
        "hover",
        "swarm",
        "build",
    ] {
        if one.as_ref().is_some_and(|o| o != n) {
            continue;
        }
        let t = std::time::Instant::now();
        let k = small_animals::Args::read("");
        let q = small_animals::cast::stage(n, &k);
        let mut z = small_animals::give::Out::default();
        small_animals::give::scene(&q.near, &mut z);
        small_animals::give::scene(&q.far, &mut z);
        let (mut c, mut f, mut d) = (0, 0, 0);
        for m in &z.meshes {
            assert_eq!(m.p.len(), m.code.len());
            assert_eq!(m.f.len(), m.m.len());
            assert!(m.p.iter().all(|p| p.0.is_finite() && p.1.is_finite() && p.2.is_finite()), "{n}");
            assert!(m.f.iter().flatten().all(|i| (*i as usize) < m.p.len()));
            let mut s = m.m.clone();
            s.sort();
            s.dedup();
            assert!(s.len() <= 6);
            c += m.p.len();
            f += m.f.len();
            d += m.data.len();
        }
        println!("{n}\t{} meshes {} mats {} copies\t{:.2} M corners {:.2} M triangles {:.2} M words of wing\teye {:?} fov {:.2}\t{:.1} s", z.meshes.len(), z.mats.len(), z.copies.len(), c as f32 / 1e6, f as f32 / 1e6, d as f32 / 1e6, q.view.eye, q.view.fov, t.elapsed().as_secs_f32());
    }
}
#[test]
fn a_wing_is_told_scale_by_scale() {
    let (_, _, s) = grown("peacock", 1);
    let mut o = vec![];
    s.wings[0].table(None, &mut o);
    let (rows, at) = (o[20] as usize, o[21] as usize);
    let mut n = 0;
    for j in 0..rows {
        let (many, w) = (o[at + 3 * j + 1] as usize, o[at + 3 * j + 2] as usize);
        n += many;
        if many > 0 {
            assert!(w + 2 * many <= o.len());
        }
    }
    println!("{n} scales a side, {} words", o.len());
    assert!(n > 20000);
}
#[test]
fn the_plants_they_visit_exist() {
    let t = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../../../ground/niches/kinds.tsv")).unwrap();
    for k in KINDS {
        if let Food::Flowers(l) = k.food {
            for f in l {
                assert!(t.lines().any(|x| x.split('\t').next() == Some(*f)), "{f} for {}", k.name);
            }
        }
    }
}
