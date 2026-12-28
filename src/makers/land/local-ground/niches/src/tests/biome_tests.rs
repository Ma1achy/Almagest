#[test]
fn known_biomes_in_the_right_climates() {
    for (c, lat, w) in [
        (clim(26.0, 1.0, 2800.0, 1450.0, 0.82, 0.2, 3.0), 3.0, vec!["rain forest"]),
        (clim(25.0, 3.0, 800.0, 1750.0, 0.55, 0.95, 4.0), 12.0, vec!["savanna", "dry forest, savanna wood"]),
        (clim(23.0, 8.0, 60.0, 2100.0, 0.25, 0.3, 4.0), 25.0, vec!["desert"]),
        (oak(), 51.0, vec!["leaf-shedding forest", "warm wet forest"]),
        (clim(7.0, 14.0, 330.0, 850.0, 0.55, 0.5, 3.0), 48.0, vec!["grassland"]),
        (clim(-1.0, 16.0, 520.0, 420.0, 0.72, 0.4, 4.0), 62.0, vec!["northern forest"]),
        (clim(-10.0, 15.0, 250.0, 200.0, 0.78, 0.4, 4.0), 71.0, vec!["tundra", "alpine meadow"]),
    ] {
        let (p, m) = ask(&site(c, lat), &Spot::FLAT);
        let got = life::WORDS[life::word(&m.cov, p.t + 273.15)];
        assert!(w.contains(&got), "{got} where {w:?} was due")
    }
}
#[test]
fn leading_kinds_are_the_expected_ones() {
    let lead = |c: Clim, l: Layer, under: bool| {
        let s = site(c, 45.0);
        let m = if under { floor_of(&s, &Spot::FLAT) } else { ask(&s, &Spot::FLAT).1 };
        list(&m, l, 4)
    };
    let any = |s: &str, n: &[&str]| assert!(n.iter().any(|x| s.contains(x)), "{s} holds none of {n:?}");
    any(&lead(clim(26.0, 1.0, 2800.0, 1450.0, 0.82, 0.2, 3.0), Layer::Tree, false), &["kapok", "mahogany", "fig"]);
    any(&lead(clim(-1.0, 16.0, 520.0, 420.0, 0.72, 0.4, 4.0), Layer::Tree, false), &["spruce"]);
    any(&lead(oak(), Layer::Tree, false), &["oak", "beech"]);
    any(&lead(oak(), Layer::Herb, true), &["fern", "bluebell"]);
    any(&lead(clim(25.0, 3.0, 800.0, 1750.0, 0.55, 0.95, 4.0), Layer::Tree, false), &["acacia", "baobab"]);
    any(&lead(clim(-1.0, 16.0, 520.0, 420.0, 0.72, 0.4, 4.0), Layer::Shrub, true), &["bilberry"]);
    any(&lead(clim(12.5, 3.0, 1500.0, 700.0, 0.84, 0.75, 9.0), Layer::Tree, false), &["redwood"])
}
#[test]
fn totals_are_covers_own() {
    for c in [
        oak(),
        clim(25.0, 3.0, 800.0, 1750.0, 0.55, 0.95, 4.0),
        clim(-1.0, 16.0, 520.0, 420.0, 0.72, 0.4, 4.0),
        clim(7.0, 14.0, 360.0, 850.0, 0.55, 0.5, 3.0),
    ] {
        let s = site(c, 45.0);
        let mut q = Spot::FLAT;
        q.age = 2e5;
        let (p, v) = place(&s, &q, &Back::default());
        let m = grow(&s, &p, &v, 1.0, &|_| 1.0);
        for (a, b) in [(m.cov.tree, v.tree), (m.cov.shrub, v.shrub), (m.cov.herb, v.herb)] {
            assert!((a - b).abs() < 0.012, "{a} {b}")
        }
        let sum = m.cov.tree + m.cov.shrub + m.cov.herb + m.cov.moss + m.cov.rock + m.cov.sand + m.cov.salt + m.cov.bare;
        assert!((sum - 1.0).abs() < 2e-3, "{sum}")
    }
}
#[test]
fn each_layer_sums_to_one() {
    let (_, m) = ask(&site(oak(), 50.0), &spot("limestone"));
    for l in [Layer::Tree, Layer::Shrub, Layer::Herb, Layer::Moss, Layer::Film, Layer::Fungus] {
        let s: f32 = of(l).iter().map(|k| m.share[*k]).sum();
        assert!((s - 1.0).abs() < 1e-3, "{l:?} {s}")
    }
}
#[test]
fn lime_plants_keep_off_sour_rock() {
    let s = site(clim(9.0, 7.0, 800.0, 600.0, 0.76, 0.1, 3.0), 50.0);
    let (_, a) = ask(&s, &spot("limestone"));
    let (_, b) = ask(&s, &spot("sandstone"));
    for n in ["cowslip", "scabious", "hartstongue", "green-spleenwort", "white-lichen", "hawthorn"] {
        let (x, y) = (has(&a, n), has(&b, n));
        assert!(x > 8.0 * y.max(1e-6), "{n}: lime {x} sand {y}")
    }
    for n in ["heather", "bilberry", "bracken", "rhododendron", "foxglove"] {
        let (x, y) = (has(&a, n), has(&b, n));
        assert!(y > 8.0 * x.max(1e-6), "{n}: lime {x} sand {y}")
    }
}
#[test]
fn rock_alone_changes_the_plants() {
    let s = site(clim(11.0, 7.5, 760.0, 720.0, 0.72, 0.25, 9.0), 44.0);
    let r = ["granite", "limestone", "serpentine", "basalt"].map(|r| {
        let mut q = spot(r);
        q.loose = 0.25;
        q.gy = 0.3;
        q.age = 15000.0;
        ask(&s, &q).1
    });
    for i in 0..4 {
        for j in 0..i {
            let mut d = 0.0;
            for l in [Layer::Shrub, Layer::Herb] {
                d += of(l).iter().map(|k| (r[i].share[*k] - r[j].share[*k]).abs()).sum::<f32>() / 4.0
            }
            println!("rocks {i} {j}: {d:.2}");
            assert!(d > 0.25, "{i} {j} {d}")
        }
    }
    assert!(r[2].cov.tree < 0.35 * r[0].cov.tree)
}
#[test]
fn sunny_and_shaded_slopes_differ_and_swap() {
    let face = |lat: f32, to: f32| {
        let c = clim(9.0, 9.0, 460.0, 780.0, 0.62, 0.2, 4.0);
        let mut s = site(c, lat);
        if lat < 0.0 {
            for i in 0..12 {
                let j = (i + 6) % 12;
                s.clim.t[i] = c.t[j];
                s.clim.e[i] = c.e[j];
                s.clim.p[i] = c.p[j]
            }
        }
        let n = 48;
        let h: Vec<f32> = (0..n * n).map(|k| (k / n) as f32 * 10.0 * 0.577 * to).collect();
        let warm = std::array::from_fn(|i| smooth(0.0, 6.0, s.clim.t[i] - 273.15));
        let q = Shape::new(Map::new(n, 10.0, 0.0, 0.0, h), [1.0, 0.0], &suns(lat, 23.44, &warm), None, 1.0);
        let x = Spot { rock: Rock::named("till"), age: 1e4, ..Spot::read(&q, 240.0, 240.0) };
        let (p, m) = ask(&s, &x);
        (p.f, p.light, m)
    };
    let (nf, nl, n) = face(47.0, -1.0);
    let (sf, sl, s) = face(47.0, 1.0);
    println!(
        "north side: water {nf:.1} light {nl:.2} tree {:.2}; south side: water {sf:.1} light {sl:.2} tree {:.2}",
        n.cov.tree, s.cov.tree
    );
    assert!(sl > 1.25 * nl && nf > sf + 0.3 && n.cov.tree > s.cov.tree + 0.05);
    let (nf2, _, n2) = face(-47.0, -1.0);
    let (sf2, _, s2) = face(-47.0, 1.0);
    assert!(sf2 > nf2 + 0.3 && s2.cov.tree > n2.cov.tree + 0.05);
    assert!((nf - sf2).abs() < 0.15 && (sf - nf2).abs() < 0.15, "the hemispheres mirror: {nf} {sf2} {sf} {nf2}")
}
#[test]
fn no_line_between_kinds_of_country() {
    let mut last: Option<Mix> = None;
    let mut worst = 0f32;
    for i in 0..=400 {
        let t = i as f32 / 400.0;
        let c = clim(-6.0 + 32.0 * t, 14.0 - 12.0 * t, 350.0 + 1400.0 * t, 250.0 + 1150.0 * t, 0.7, 0.3, 3.0);
        let mut q = Spot::FLAT;
        q.rock = Rock::mix(&Rock::named("limestone"), &Rock::named("granite"), t);
        let (_, m) = ask(&site(c, 60.0 - 50.0 * t), &q);
        if let Some(l) = &last {
            let mut d = (m.cov.tree - l.cov.tree).abs().max((m.cov.herb - l.cov.herb).abs());
            for k in 0..all().len() {
                if matches!(all()[k].layer, Layer::Tree | Layer::Herb | Layer::Shrub) {
                    d = d.max((m.share[k] - l.share[k]).abs())
                }
            }
            worst = worst.max(d)
        }
        last = Some(m)
    }
    println!("largest step in 1/400 of the way from taiga to tropics: {worst:.3}");
    assert!(worst < 0.06, "{worst}")
}
#[test]
fn richness_is_near_the_counts() {
    let count = |c: Clim, r: &str| {
        let s = site(c, 45.0);
        let (_, m) = ask(&s, &spot(r));
        let f = floor_of(&s, &spot(r));
        let mut n = 0;
        for (i, k) in all().iter().enumerate() {
            let a = match k.layer {
                Layer::Tree => m.cov.tree * m.share[i],
                Layer::Shrub => (1.0 - m.cov.tree) * m.cov.shrub * m.share[i] + m.cov.tree * m.under[0] * f.share[i],
                Layer::Herb => m.cov.herb * m.share[i] + m.cov.tree * m.under[1] * f.share[i],
                _ => 0.0,
            };
            if a * 400.0 / (3.14 * k.rad * k.rad) > 1.0 {
                n += 1
            }
        }
        n
    };
    let hay = count(clim(9.5, 7.0, 560.0, 760.0, 0.72, 0.1, 3.0), "limestone");
    let wood = count(oak(), "till");
    let des = count(clim(23.0, 8.0, 60.0, 2100.0, 0.25, 0.3, 4.0), "granite");
    let tun = count(clim(-10.0, 15.0, 250.0, 200.0, 0.78, 0.4, 4.0), "granite");
    println!("kinds in 400 m2: open lime land {hay}, oak wood {wood}, tundra {tun}, desert {des}");
    assert!(hay > wood && hay >= 20 && hay <= 70 && des < 12 && tun < hay)
}
#[test]
fn no_life_without_leave() {
    let mut s = site(oak(), 50.0);
    s.world.life = false;
    let m = ask(&s, &Spot::FLAT).1;
    assert_eq!(m.cov.tree + m.cov.shrub + m.cov.herb + m.cov.moss + m.coat, 0.0);
    let mut s = site(oak(), 50.0);
    s.world.star = 3100.0;
    assert_eq!(ask(&s, &Spot::FLAT).1.cov.tree, 0.0);
    s.world.imagined = true;
    let m = ask(&s, &Spot::FLAT).1;
    assert!(m.cov.tree > 0.3 && list(&m, Layer::Tree, 3).contains("dusk"));
    for (i, k) in all().iter().enumerate() {
        if k.layer == Layer::Tree && k.src != 'I' {
            assert_eq!(m.share[i], 0.0, "{}", k.name)
        }
    }
}
