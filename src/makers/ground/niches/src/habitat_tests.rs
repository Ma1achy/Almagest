#[test]
fn corner_hot_spring_bands() {
    let o = small("springs", 0.7);
    let f = &o.lv[2];
    let at = |n: &str| {
        let (mut s, mut w) = (0.0, 0.0);
        for c in &f.cells {
            let g = part(c, Layer::Film, &[n]) * c.coat;
            s += g * c.p.heat;
            w += g
        }
        (s / f32::max(w, 1e-6), w)
    };
    let v = ["mat-yellow", "mat-orange", "mat-brown", "mat-green"].map(at);
    println!("mats at {:?} C", v.map(|x| x.0 as i32));
    assert!(v.iter().all(|x| x.1 > 5.0));
    assert!(v.windows(2).all(|w| w[0].0 > w[1].0 + 6.0));
    let (hot, _) = over(f, |c| c.p.heat > 78.0, |c| c.coat);
    assert!(hot < 0.25, "over 78 C nothing that lives by light: {hot}")
}
#[test]
fn corner_cave_mouth() {
    let o = small("cave", 0.6);
    let f = &o.lv[2];
    let g = |lo: f32, hi: f32| {
        (
            over(f, |c| c.p.light > lo && c.p.light < hi, |c| c.cov.herb).0,
            over(f, |c| c.p.light > lo && c.p.light < hi, |c| c.cov.moss).0,
            over(
                f,
                |c| c.p.light > lo && c.p.light < hi,
                |c| part(c, Layer::Moss, &["cave-moss"]) + part(c, Layer::Herb, &["cave-fern", "filmy-fern"]),
            )
            .0,
        )
    };
    let (a, b, c) = (g(0.08, 0.5), g(0.01, 0.04), g(0.0, 0.006));
    println!(
        "herbs {:.2} at the lip, {:.2} in dusk, {:.2} far in; moss {:.2}, {:.2}, {:.2}; kinds of the dark {:.2}, {:.2}, {:.2}",
        a.0, b.0, c.0, a.1, b.1, c.1, a.2, b.2, c.2
    );
    assert!(a.0 > 0.9 * b.0 && b.0 > c.0 + 0.05 && c.0 < 0.02 && c.1 > a.1 && c.2 > a.2 + 0.2)
}
#[test]
fn corner_fairy_rings() {
    let o = small("pasture", 0.5);
    let k = id("ring-mushroom");
    let l = crate::lands::named("pasture").expect("the test names a built-in land");
    let v: Vec<&[f32; 12]> = o.plants.iter().filter(|p| p[0] as usize == k).collect();
    let on = v.iter().filter(|p| scene::ring(p[1] as f64, p[2] as f64, l.seed()).2 > 0.05).count();
    println!("{} ring mushrooms, {on} on a front", v.len());
    assert!(v.len() > 5 && on as f32 > 0.95 * v.len() as f32)
}
#[test]
fn corner_tree_islands() {
    let o = small("line", 0.5);
    let f = &o.lv[1];
    let (t, _) = over(f, |_| true, |c| c.cov.tree);
    let islands = f.cells.iter().filter(|c| c.cov.tree > 0.55).count() as f32 / f.cells.len() as f32;
    let gaps = f.cells.iter().filter(|c| c.cov.tree < 0.08).count() as f32 / f.cells.len() as f32;
    println!("tree cover {t:.2}: {islands:.2} of the slope in islands, {gaps:.2} open");
    assert!(islands > 0.03 && gaps > 0.3)
}
#[test]
fn corner_bog_pools() {
    let o = small("bog", 0.5);
    let f = &o.lv[2];
    let wet = |c: &Cell| part(c, Layer::Moss, &["sphagnum", "bog-lawn-moss"]);
    let pool = f.cells.iter().filter(|c| c.p.pond > 0.04).count() as f32 / f.cells.len() as f32;
    let (dry, n) = over(f, |c| c.p.f < 7.6, |c| part(c, Layer::Shrub, &["heather", "bilberry", "dwarf-birch"]));
    let (w, m) = over(f, |c| c.p.f > 9.0, wet);
    let (r, _) = over(f, |_| true, |c| c.p.r);
    println!("pools {pool:.2} of the bog; heath on hummocks {dry:.2} ({n}), bog moss in the wet {w:.2} ({m}); reaction {r:.1}");
    assert!(pool > 0.03 && pool < 0.6 && dry > 0.5 && w > 0.5 && r < 3.2)
}
#[test]
fn corner_tufa_garden() {
    let o = small("tufa", 0.6);
    let f = &o.lv[2];
    let (a, n) = over(f, |c| c.p.seep > 0.4, |c| part(c, Layer::Moss, &["tufa-moss"]) * c.cov.moss.max(c.under[2]));
    let (b, _) = over(f, |c| c.p.seep < 0.02, |c| part(c, Layer::Moss, &["tufa-moss"]) * c.cov.moss);
    println!("lime-loving moss {a:.2} in the flow ({n}), {b:.2} beside");
    assert!(n > 100 && a > 0.12 && a > 4.0 * b)
}
#[test]
fn corner_varnish_and_shaded_lichen() {
    let o = small("boulders", 0.6);
    let f = &o.lv[2];
    let sun = |c: &Cell| c.p.rock > 0.6 && c.p.light > 0.95;
    let dim = |c: &Cell| c.p.rock > 0.6 && c.p.light < 0.45;
    let sh = ["shade-lichen", "lichen", "white-lichen", "map-lichen"];
    let (a, _) = over(f, sun, |c| part(c, Layer::Film, &["varnish"]) * c.coat);
    let (b, _) = over(f, dim, |c| part(c, Layer::Film, &["varnish"]) * c.coat);
    let (x, _) = over(f, sun, |c| part(c, Layer::Film, &sh) * c.coat);
    let (y, n) = over(f, dim, |c| part(c, Layer::Film, &sh) * c.coat);
    println!("varnish {a:.2} in the sun, {b:.2} in the shade; lichen {x:.2} and {y:.2} ({n})");
    assert!(n > 50 && a > 1.3 * b && y / (y + b) > 1.5 * x / (x + a))
}
#[test]
fn corner_snow_beds_and_red_snow() {
    let o = small("drifts", 0.5);
    let f = &o.lv[1];
    let (a, n) = over(
        f,
        |c| c.p.snow > 9.3,
        |c| part(c, Layer::Moss, &["snowbed-moss", "haircap"]) + part(c, Layer::Herb, &["snowbed-willow"]),
    );
    let (b, m) = over(
        f,
        |c| c.p.snow < 7.5,
        |c| part(c, Layer::Moss, &["snowbed-moss", "haircap"]) + part(c, Layer::Herb, &["snowbed-willow"]),
    );
    let red = f.cells.iter().map(|c| c.bloom).fold(0.0, f32::max);
    println!("snow-bed kinds {a:.2} where snow lies long ({n}), {b:.2} where it goes early ({m}); reddest snow {red:.2}");
    assert!(n > 20 && a > b && red > 0.3)
}
#[test]
fn corner_lava_to_old_wood() {
    let o = small("flows", 0.4);
    let f = &o.lv[0];
    let g = |lo: f32, hi: f32, z: &dyn Fn(&Cell) -> f32| over(f, |c| c.p.age > lo && c.p.age < hi, z).0;
    let tree = |c: &Cell| c.cov.tree;
    let v = [g(0.0, 8.0, &tree), g(30.0, 100.0, &tree), g(200.0, 700.0, &tree), g(2500.0, 2e4, &tree)];
    let (l0, l1) = (g(3.0, 9.0, &|c| c.coat), g(0.0, 2.0, &|c| c.coat));
    let green = [g(0.0, 5.0, &|c| c.cov.herb + c.cov.moss), g(20.0, 90.0, &|c| c.cov.herb + c.cov.moss + c.cov.shrub)];
    println!("wood by age {v:.2?}; crusts after some 5 years {l0:.2}, in the first two {l1:.2}; low plants {green:.2?}");
    assert!(v[0] < 0.03 && v[3] > 0.6 && v.windows(2).all(|w| w[1] >= w[0]) && l0 > l1 && green[1] > green[0])
}
#[test]
fn corner_plants_on_branches() {
    let a = small("clouds", 0.3);
    let (wet, _) = over(&a.lv[1], |_| true, |c| c.sit);
    let dry = ask(&site(clim(17.0, 1.0, 700.0, 1300.0, 0.55, 0.6, 3.0), 6.0), &Spot::FLAT).1.sit;
    println!("bark hidden: {wet:.2} in the cloud wood, {dry:.2} in a dry one");
    assert!(wet > 0.5 && dry < 0.05)
}
#[test]
fn corner_cushions_on_the_ridge() {
    let c = clim(-2.5, 7.0, 900.0, 380.0, 0.62, 0.1, 3.0);
    let mut s = site(c, 46.0);
    s.clim.gust = 1.0;
    let mut q = spot("granite");
    q.loose = 0.3;
    q.age = 9000.0;
    q.gx = 0.3;
    let mut e = q;
    e.lee = -0.35;
    e.fill = -0.2;
    let mut h = q;
    h.lee = 0.45;
    h.fill = 0.4;
    let m = |x: &Spot| {
        let m = ask(&s, x).1;
        ["cushion", "saxifrage", "edelweiss", "arctic-poppy", "gentian", "aster"].iter().map(|n| has(&m, n)).sum::<f32>()
    };
    let (a, b) = (m(&e), m(&h));
    println!("cushions and their like: {a:.2} on the crest, {b:.2} in the hollow");
    assert!(a > 0.25 && a > 1.5 * b)
}
#[test]
fn corner_gorge_sides() {
    let o = small("gorge", 0.5);
    let f = &o.lv[1];
    let damp = |c: &Cell| part(c, Layer::Herb, &FERNS) + part(c, Layer::Moss, &["moss", "feather-moss", "cave-moss"]);
    let steep = |c: &Cell| c.p.slope > 0.9;
    let (a, _) = over(f, |c| steep(c) && c.p.beam < 0.4, |c| c.p.f);
    let (b, _) = over(f, |c| steep(c) && c.p.beam > 0.9, |c| c.p.f);
    let (x, _) = over(f, |c| steep(c) && c.p.beam < 0.4, damp);
    let (y, _) = over(f, |c| steep(c) && c.p.beam > 0.9, damp);
    println!("shaded wall: water {a:.1}, ferns and moss {x:.2}; sunny wall: {b:.1}, {y:.2}");
    assert!(a > b + 0.8 && x > y + 0.2)
}
