use crate::{
    field::*,
    kinds::*,
    life::{self, Clim},
    almagest_math::*,
    pattern::*,
    place::*,
    rock::{Rock, STONES},
    rule::*,
    scene,
    shape::*,
};
pub fn clim(t: f32, sw: f32, p: f32, e: f32, hum: f32, one: f32, peak: f32) -> Clim {
    let mut c = Clim { t: [0.0; 12], p: [0.0; 12], e: [0.0; 12], hum, gust: 0.5, h0: 0.0, lapse: 0.0065, ice: 0.0 };
    for i in 0..12 {
        let a = (i as f32 + 0.5) / 12.0 * 6.2832;
        c.t[i] = 273.15 + t + sw * a.sin();
        c.p[i] = p / 12.0 * (1.0 + one * (a - peak / 12.0 * 6.2832).cos());
        c.e[i] = e / 12.0 * (1.0 + (0.75f32).min(sw / 14.0) * a.sin()).max(0.05)
    }
    c
}
pub fn site(c: Clim, lat: f32) -> Site {
    Site {
        clim: c,
        lat,
        wind: [1.0, 0.0],
        fog: [0.0, 0.0, 0.0],
        month: 3.5,
        graze: 0.5,
        spark: 1.0,
        sea: 0.0,
        world: World::EARTH,
        pool: 0,
    }
}
pub fn list(m: &Mix, l: Layer, n: usize) -> String {
    let ks = all();
    let mut v: Vec<(f32, &str)> =
        ks.iter().enumerate().filter(|(_, k)| k.layer == l).map(|(i, k)| (m.share[i], k.name.as_str())).collect();
    v.sort_by(|a, b| b.0.total_cmp(&a.0));
    v.iter().take(n).filter(|x| x.0 > 0.02).map(|x| format!("{} {:.0}", x.1, x.0 * 100.0)).collect::<Vec<_>>().join(", ")
}
pub fn ask(s: &Site, q: &Spot) -> (Place, Mix) {
    let (p, v) = place(s, q, &Back::default());
    let b = Back { shade: v.tree, wood: v.tree, needle: v.needle * v.tree, nurse: v.tree, sponge: v.moss };
    let (p, v) = {
        let _ = p;
        place(s, q, &b)
    };
    let m = grow(s, &p, &v, 1.0, &|_| 1.0);
    (p, m)
}
pub fn floor_of(s: &Site, q: &Spot) -> Mix {
    let (_, m) = ask(s, q);
    let (_, v) = place(s, q, &Back::default());
    let b = Back { shade: v.tree, wood: v.tree, needle: v.needle * v.tree, nurse: v.tree, sponge: v.moss };
    let (p, v) = place(s, q, &b);
    grow(s, &p, &v, m.floor / p.light, &|_| 1.0)
}
#[test]
fn show() {
    let rows: Vec<(&str, Clim, f32)> = vec![
        ("rainforest", clim(26.0, 1.0, 2800.0, 1450.0, 0.82, 0.2, 3.0), 3.0),
        ("savanna", clim(25.0, 3.0, 800.0, 1750.0, 0.55, 0.95, 4.0), 12.0),
        ("hot desert", clim(23.0, 8.0, 60.0, 2100.0, 0.25, 0.3, 4.0), 25.0),
        ("sonora", clim(21.0, 9.0, 260.0, 1900.0, 0.32, 0.4, 4.0), 32.0),
        ("mediterranean", clim(16.0, 7.0, 620.0, 1250.0, 0.62, 0.85, 9.0), 38.0),
        ("oak country", clim(10.0, 7.0, 750.0, 650.0, 0.77, 0.1, 3.0), 51.0),
        ("beech hills", clim(8.0, 9.0, 950.0, 620.0, 0.78, 0.2, 3.0), 50.0),
        ("steppe", clim(7.0, 14.0, 360.0, 850.0, 0.55, 0.5, 3.0), 48.0),
        ("taiga", clim(-1.0, 16.0, 520.0, 420.0, 0.72, 0.4, 4.0), 62.0),
        ("tundra", clim(-10.0, 15.0, 250.0, 200.0, 0.78, 0.4, 4.0), 71.0),
        ("alpine", clim(-1.0, 7.5, 1700.0, 380.0, 0.75, 0.1, 3.0), 46.5),
        ("redwood coast", clim(12.5, 3.0, 1500.0, 700.0, 0.84, 0.75, 9.0), 41.0),
        ("cloud wood", clim(15.0, 1.5, 2600.0, 900.0, 0.9, 0.2, 3.0), 10.0),
    ];
    for (n, c, lat) in rows {
        let s = site(c, lat);
        let (p, m) = ask(&s, &Spot::FLAT);
        let c = &m.cov;
        println!("== {n}: T {:.0} F {:.1} R {:.1} N {:.1} soil {:.2} hum {:.2} fire {:.2} snow {:.1} npp {:.0} | tree {:.2} shrub {:.2} herb {:.2} moss {:.2} | floor {:.3} under {:.2?} sit {:.2}\n   {} | {}\n   {} | {}\n   {} | {} | {}", p.t, p.f, p.r, p.n, p.soil, p.hum, p.fire, p.snow, p.npp, c.tree, c.shrub, c.herb, c.moss, m.floor, m.under, m.sit, list(&m, Layer::Tree, 5), list(&m, Layer::Shrub, 4), list(&m, Layer::Herb, 9), list(&m, Layer::Moss, 3), list(&m, Layer::Fungus, 3), list(&m, Layer::Sitter, 3), list(&m, Layer::Film, 3));
        let f = floor_of(&s, &Spot::FLAT);
        println!("   under trees: {} | {} | {}", list(&f, Layer::Shrub, 3), list(&f, Layer::Herb, 6), list(&f, Layer::Moss, 3))
    }
    for r in STONES.iter() {
        let mut q = Spot::FLAT;
        q.rock = Rock::of(r);
        q.loose = 0.0;
        q.gx = 0.25;
        let (p, m) = ask(&site(clim(10.0, 7.0, 900.0, 650.0, 0.77, 0.1, 3.0), 50.0), &q);
        println!("{}: ph {:.1} food {:.2} | F {:.1} R {:.1} N {:.1} soil {:.2} | tree {:.2} shrub {:.2} herb {:.2} moss {:.2} coat {:.2} | {} | {} | {}", r.name, q.rock.ph, q.rock.food, p.f, p.r, p.n, p.soil, m.cov.tree, m.cov.shrub, m.cov.herb, m.cov.moss, m.coat, list(&m, Layer::Tree, 3), list(&m, Layer::Shrub, 3), list(&m, Layer::Herb, 5))
    }
}
#[test]
fn cost_of_a_square() {
    let l = crate::lands::Pavement;
    use crate::lands::Land;
    let s = l.site();
    let n = 4000;
    let t = std::time::Instant::now();
    let mut a = 0f32;
    let mut q = Spot::FLAT;
    for i in 0..n {
        l.fill(&mut q, i as f64 * 0.37, 3.0, 0.8);
        a += q.age
    }
    let t1 = t.elapsed().as_secs_f64();
    for i in 0..n {
        q.fill = i as f32 / n as f32;
        a += place(&s, &q, &Back::default()).0.f
    }
    let t2 = t.elapsed().as_secs_f64();
    let (p, v) = place(&s, &q, &Back::default());
    for i in 0..n {
        a += grow(&s, &p, &v, 1.0, &|k| clump(k, i as f64, 2.0, 3, 0.8)).floor
    }
    let t3 = t.elapsed().as_secs_f64();
    for _ in 0..n {
        a += grow(&s, &p, &v, 1.0, &|_| 1.0).floor
    }
    let t4 = t.elapsed().as_secs_f64();
    let k = 1e6 / n as f64;
    println!(
        "us: land {:.1} place {:.1} grow {:.1} without clumps {:.1} ({a})",
        t1 * k,
        (t2 - t1) * k,
        (t3 - t2) * k,
        (t4 - t3) * k
    )
}

fn spot(rock: &str) -> Spot {
    let mut q = Spot::FLAT;
    q.rock = Rock::named(rock);
    q
}
fn has(m: &Mix, n: &str) -> f32 {
    m.share[id(n)]
}
fn oak() -> Clim {
    clim(10.0, 7.0, 750.0, 650.0, 0.77, 0.1, 3.0)
}
include!("tests/biome_tests.rs");
include!("tests/scale_tests.rs");
include!("tests/rock_tests.rs");
include!("tests/habitat_tests.rs");
#[test]
fn same_seed_same_place() {
    let (a, b) = (small("tufa", 0.25), small("tufa", 0.25));
    assert_eq!(a.plants.len(), b.plants.len());
    assert!(a.plants.iter().zip(&b.plants).all(|(x, y)| x.iter().zip(y).all(|(p, q)| p.to_bits() == q.to_bits())))
}

#[test]
fn no_jump_as_rain_rises() {
    let tree = |r: f32| scene::built(&crate::lands::Change { rain: r, warm: 15.5 }, 0.3, true).lv[0].mean(|c| c.cov.tree);
    let v: Vec<f32> = (0..16).map(|i| tree(500.0 + 20.0 * i as f32)).collect();
    let big = v.windows(2).map(|w| (w[1] - w[0]).abs()).fold(0.0, f32::max);
    println!("trees {:.2} to {:.2}, largest change in 20 mm {big:.3}", v[0], v[15]);
    assert!(big < 0.10)
}
