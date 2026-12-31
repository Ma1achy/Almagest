use super::super::{grow::Craft, math::*, mats::K, mesh::Mesh, record::J, scenes::make};
use super::{read::Way, region::Region};

fn near(a: f64, b: f64, metres: f64) {
    assert!((a - b).abs() < metres, "{a} m against {b} m")
}
fn reach(c: &Craft, name: &str) -> (V, V) {
    let only = Craft { pieces: c.whole_of(name), ..Default::default() };
    only.bounds()
}
fn area(m: &Mesh) -> f64 {
    m.t.iter()
        .map(|t| {
            let p = t.p.map(|p| v(p[0] as f64, p[1] as f64, p[2] as f64));
            (p[1] - p[0]).cross(p[2] - p[0]).len() * 0.5
        })
        .sum()
}
#[test]
fn the_shuttle_has_the_size_of_its_drawings() {
    // source: HAER TX-116 sheet 3, stack 56.40 m, boosters 45.72 m on 6.36 m, orbiter 37.04 m from nose to fin and 23.80 m across
    let c = make("winged-carrier", &[]);
    let (low, high) = c.bounds();
    near(high.2, 56.40, 0.1);
    near(low.2, 0.0, 0.1);
    let (low, high) = reach(&c, "orbiter");
    near(high.2 - low.2, 37.04, 0.15);
    near(high.0 - low.0, 23.80, 0.1);
    let (low, high) = reach(&c, "booster-left");
    near(high.2 - low.2, 45.72, 0.1);
    near(high.0, 6.36 + 2.64, 0.05);
    near(reach(&c, "booster-right").0 .0, -(6.36 + 2.64), 0.05)
}
#[test]
fn the_moon_rocket_has_the_size_of_its_manual() {
    // source: MSFC-MAN-504 figure 1-2, 363 ft; span over the fins 19.2 m; stages of 33 ft and 21.7 ft
    let c = make("three-to-the-moon", &[]);
    near(c.tall, 110.64, 0.1);
    let (low, high) = reach(&c, "stage0");
    near(high.0 - low.0, 19.2 / 2f64.sqrt(), 0.3);
    let (low, high) = reach(&c, "ring");
    near(high.0 - low.0, 6.604, 0.1);
    assert_eq!(c.fires.iter().filter(|f| f.stage == 0).count(), 5);
    assert_eq!(c.fires.iter().filter(|f| f.stage == 1).count(), 5)
}
#[test]
fn a_mark_changes_the_stuff_and_not_the_form() {
    let mut m = Mesh::new();
    m.turned(&T::ONE, &[(2.0, 0.0), (2.0, 5.0)], 48, 0.0, TAU, 0.3, K::PAINT);
    let whole = area(&m);
    let half = J::read(r#"{"round":[0,45,1,3],"n":4}"#).expect("the mark is JSON");
    let m = Region::read(&half, Way(1.0)).paint(m, K::BLACK);
    assert!((area(&m) / whole - 1.0).abs() < 1e-5);
    let black = m.area(K::BLACK) / whole;
    assert!((black - 0.2).abs() < 2e-3, "{black}")
}
#[test]
fn a_hollow_outline_is_cut_as_it_is_drawn() {
    let mut m = Mesh::new();
    m.quad(v(0., 0., 0.), v(4., 0., 0.), v(4., 4., 0.), v(0., 4., 0.), K::PAINT);
    let l = J::read(r#"{"view":"front","one":1,"ring":[[1,1],[3,1],[3,2],[2,2],[2,3],[1,3]]}"#).expect("the outline is JSON");
    let (inside, outside) = Region::read(&l, Way(1.0)).divide(m);
    assert!((area(&inside) - 3.0).abs() < 1e-4 && (area(&outside) - 13.0).abs() < 1e-4)
}
#[test]
fn equal_engines_are_one_form() {
    let c = make("three-to-the-moon", &[]);
    let forms: Vec<usize> = c.pieces.iter().find(|p| p.name == "stage0").expect("the first stage is there").same.iter().map(|s| s.at.len()).collect();
    assert_eq!(forms, [4, 5])
}
#[test]
fn a_pair_of_engines_points_both_ways() {
    let c = make("winged-carrier", &[]);
    let small: Vec<_> = c.fires.iter().filter(|f| f.small).collect();
    assert_eq!(small.len(), 2);
    assert!((small[0].p.0 + small[1].p.0).abs() < 1e-9 && (small[0].dir.0 + small[1].dir.0).abs() < 1e-9)
}
#[test]
fn the_doors_of_the_hold_open() {
    let open = make("winged-carrier", &[("state.open".into(), "1".into())]);
    let shut = make("winged-carrier", &[]);
    let wide = |c: &Craft| c.pieces.iter().find(|p| p.name == "orbiter").map_or(0.0, |p| p.m.area(K::RAD));
    assert!(wide(&open) > 80.0 && wide(&shut) == 0.0, "{}", wide(&open))
}
#[test]
fn port_and_starboard_are_not_mixed() {
    // source: HAER TX-116-A sheets 4 and 6, the hatch is on the port side alone; TX-116 sheet 3, the oxygen line runs down the starboard side
    let c = make("winged-carrier", &[]);
    let nose = V(0., 0., 1.);
    let back = V(0., 1., 0.);
    let port = -nose.cross(back);
    let sides = |name: &str, k: K, low: f64, high: f64| {
        let p = c.pieces.iter().find(|p| p.name == name).expect("the piece is there");
        let mut sum = [0, 0];
        for t in p.m.t.iter().filter(|t| t.mat == k as u16) {
            let q = p.at.ap(v(t.p[0][0] as f64, t.p[0][1] as f64, t.p[0][2] as f64));
            if q.2 > low && q.2 < high && q.0.abs() > 0.5 {
                sum[usize::from(q.dot(port) < 0.0)] += 1
            }
        }
        sum
    };
    let hatch = sides("orbiter", K::PANE, 56.4 - 16.55 - 7.2, 56.4 - 16.55 - 6.85);
    let line = sides("tank", K::FOAMD, 45.5, 55.0);
    assert!(line[0] == 0 && line[1] > 0, "{line:?}");
    assert!(hatch[0] > hatch[1], "{hatch:?}")
}

#[test]
fn a_rib_goes_into_the_surface_when_the_cells_are_wider() {
    let m = make("three-to-the-moon", &[]).whole();
    let ribs: Vec<&super::super::mesh::Tri> = m.t.iter().filter(|t| (t.mat == K::RIBS as u16 || t.mat == K::RIBK as u16) && t.near != Default::default() && t.p.iter().all(|p| p[2] > 12.0 && p[2] < 26.0)).collect();
    let high = |cell: f64| {
        let r: Vec<f32> = ribs.iter().filter(|t| t.shows(cell)).flat_map(|t| t.p).map(|p| p[0].hypot(p[1])).collect();
        (r.iter().copied().fold(f32::MAX, f32::min), r.iter().copied().fold(0.0, f32::max))
    };
    let (near, far) = (high(0.0), high(0.5));
    assert!(near.1 - near.0 > 0.04, "{near:?}");
    assert!(far.1 - far.0 < 1e-3 && (far.1 - near.1).abs() < 1e-3, "{near:?} {far:?}")
}
#[test]
fn painted_words_are_cut_into_the_skin_and_fade_into_it_far_off() {
    let c = make("three-to-the-moon", &[]);
    let near_red = |cell: f64, seen: &dyn Fn(f64) -> bool| -> f64 {
        c.whole_of("stage0")
            .iter()
            .flat_map(|p| &p.m.t)
            .filter(|t| t.shows(cell) && t.near.over.is_none() && t.mat == K::FLAGRED as u16)
            .filter(|t| seen(t.p.iter().map(|q| q[2] as f64).sum::<f64>() / 3.0))
            .map(|t| area(&Mesh { t: vec![*t] }))
            .sum()
    };
    let word = |z: f64| (12.0..18.0).contains(&z);
    // source: GPN-2000-000630, letters of 1.4 m and strokes of 0.23 m, four times round
    let red = near_red(0.0, &word);
    assert!((6.0..9.5).contains(&red), "{red} m2 of red letters");
    assert_eq!(near_red(1.0, &word), 0.0);
    // source: 624109main, four flags of 3.7 m by 2.35 m, seven stripes of thirteen less the blue field
    let red = near_red(0.0, &|z| (29.0..35.0).contains(&z));
    near(red, 4.0 * 3.7 * 2.35 / 13.0 * (3.0 + 4.0 * 0.6), 1.2)
}
