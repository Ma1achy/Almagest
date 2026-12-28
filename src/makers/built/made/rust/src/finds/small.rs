use super::{
    kit::*,
    well::{sea, Breath},
};
pub const ALL: &[(&str, fn(&O) -> Made)] = &[
    ("nines", nines),
    ("red-stone", red_stone),
    ("uneven-steps", uneven_steps),
    ("ranks", ranks),
    ("five-spots", five_spots),
    ("sorting", sorting),
    ("pegs", pegs),
    ("low-stone", low_stone),
    ("fair-race", fair_race),
    ("slice", slice),
    ("far-garden", far_garden),
    ("helmet", helmet),
    ("hexes", hexes),
    ("long-table", long_table),
    ("two-fell", two_fell),
    ("eighty-one", eighty_one),
    ("square-paths", square_paths),
    ("crossing", crossing),
    ("all-the-way", all_the_way),
    ("five-worlds", five_worlds),
    ("lines-not-there", lines_not_there),
    ("slow-stones", slow_stones),
    ("low-wall", low_wall),
    ("fallen-wood", fallen_wood),
];
fn earth(s: &mut Scene, r: [f64; 8]) {
    stuff(s, K::SAND, m("ground", r, 0.02, false, 0.85, Pat::Road, 1.0))
}
fn turf(
    s: &mut Scene,
    seed: u64,
    n: usize,
    at: V,
    r1: f64,
    tall: f64,
    k: K,
    f: &dyn Fn(f64, f64) -> f64,
    how: &dyn Fn(f64, f64) -> f64,
) {
    let ms: Vec<usize> = (0..5)
        .map(|j| {
            let mut m = Mesh::new();
            let mut q = R::new(seed, j);
            for _ in 0..42 {
                let a = q.r(0., TAU);
                let r = 0.16 * q.u().sqrt();
                let b = v(r * a.cos(), r * a.sin(), 0.);
                let h = q.r(0.5, 1.0);
                let l = q.r(0., TAU);
                let e = b + v(l.cos() * 0.35 * h, l.sin() * 0.35 * h, h);
                let c = b.mix(e, 0.5) + v(0., 0., 0.12 * h);
                let w = v(-l.sin(), l.cos(), 0.) * 0.012;
                m.quad(b - w, b + w, c + w * 0.8, c - w * 0.8, k);
                m.tri(c - w * 0.8, c + w * 0.8, e, None, k)
            }
            s.mesh(m)
        })
        .collect();
    let mut q = R::new(seed, 50);
    for i in 0..n {
        let a = q.r(0., TAU);
        let d = 0.6 * (r1 / 0.6f64).powf(q.u().powf(0.75));
        let (x, y) = (at.0 + d * a.cos(), at.1 + d * a.sin());
        let t = how(x, y);
        if t < 0.05 {
            continue;
        }
        let z = tall * t * q.r(0.6, 1.25) * (1.0 + d / 90.0);
        s.put(ms[i % 5], T::new(M::rot(Z, q.r(0., TAU)).scale(z), v(x, y, f(x, y) - 0.02)), i as u64)
    }
}
const LAWN: [f64; 8] = [0.02, 0.035, 0.09, 0.06, 0.45, 0.25, 0.1, 0.03];
fn fine(s: &mut Scene, r: [f64; 8]) {
    stuff(s, K::SAND, m("fine ground", r, 0.02, false, 0.85, Pat::Plain, 1.0))
}
fn nines(o: &O) -> Made {
    let mut s = Scene::new();
    s.suns.push(sun(g(o, "az", 300.0), g(o, "up", 11.0)));
    sky(&mut s, 1.0, LAWN, 4.0);
    let eye = v(-9.0, -25.0, 9.5);
    let look = v(0.3, 1.0, 0.4);
    let hf = |x: f64, y: f64| {
        let d = (x * x + y * y).sqrt();
        0.5 * fbm(v(x / 30.0, y / 30.0, 0.0), 4, 0.5, 0.0, 4) * step(5.0, 40.0, d)
            + 0.04 * fbm(v(x, y, 0.0), 4, 0.6, 0.0, 5)
            + 90.0 * step(200.0, 2500.0, d) * (0.35 + fbm(v(x / 900.0, y / 900.0, 0.0), 5, 0.5, 0.0, 7)).max(0.0)
    };
    ground(&mut s, eye, look, 1.5, 2e4, 42.0, (900, 900), &hf, &|_, _| K::GRASS);
    for j in 0..9 {
        for i in 0..6 {
            let k = (j * 6 + i) as u64;
            let mut r = R::new(8, k);
            let (x, y) = ((i as f64 - 2.5) * 2.6 + r.r(-0.1, 0.1), (j as f64 - 4.0) * 2.6 + r.r(-0.1, 0.1));
            let q = upright(r.r(0.65, 0.85), r.r(0.4, 0.5), r.r(1.3, 1.6), 0.65, k as u32, K::ROCK);
            let t = T::new(
                M::rot(v(r.r(-1., 1.), r.r(-1., 1.), 0.), r.r(0., 0.10)).mul(&M::rot(Z, r.r(-0.3, 0.3))),
                v(x, y, hf(x, y) - 0.15),
            );
            s.place(q, t)
        }
    }
    stuff(&mut s, K::ROCK, m("standing stone", GREY, 0.03, false, 0.85, Pat::Rock, 0.7));
    turf(&mut s, 3, 60000, eye + v(4.0, 12.0, 0.), 60.0, 0.22, K::LEAF, &hf, &|x, y| 0.6 + noise(v(x / 4.0, y / 4.0, 0.), 3));
    stuff(&mut s, K::LEAF, m("grass", LAWN, 0.03, false, 0.5, Pat::Leaf, 0.3));
    (s, cam(eye, look, 30.0))
}
fn red_stone(o: &O) -> Made {
    let mut s = Scene::new();
    s.suns.push(star(way(g(o, "az", 245.0), g(o, "up", 13.0)), 0.45, 4600.0, 0.9));
    sky(&mut s, 0.8, SAND, 4.0);
    earth(&mut s, [0.07, 0.12, 0.17, 0.24, 0.3, 0.35, 0.3, 0.06]);
    let eye = v(0.4, -9.5, 1.5);
    let look = v(0.5, 0., 1.15);
    let hf = |x: f64, y: f64| {
        0.18 * fbm(v(x / 5.0, y / 5.0, 0.0), 5, 0.5, 0.0, 3)
            + 0.03 * fbm(v(x * 2.0, y * 2.0, 0.), 4, 0.6, 0.0, 4)
            + step(40.0, 260.0, y) * 60.0 * (0.05 + fbm(v(x / 130.0, y / 130.0, 0.0), 6, 0.55, 0.0, 9)).max(0.0)
    };
    ground(&mut s, eye, look, 0.8, 2e4, 42.0, (1100, 1100), &hf, &|_, _| K::SAND);
    strew(&mut s, 2, 700, eye, 2.5, 60.0, 0.55, K::SPUNROCK, &hf, &|_, _| true);
    stuff(&mut s, K::SPUNROCK, m("pebble", [0.05, 0.08, 0.11, 0.16, 0.2, 0.25, 0.2, 0.1], 0.03, false, 0.8, Pat::Rock, 0.4));
    stuff(&mut s, K::TANK, m("yellow ochre", [0.05, 0.09, 0.22, 0.33, 0.4, 0.45, 0.4, 0.1], 0.03, false, 0.8, Pat::Rock, 0.8));
    stuff(&mut s, K::HULL, m("azurite", [0.08, 0.19, 0.13, 0.08, 0.09, 0.2, 0.2, 0.1], 0.03, false, 0.7, Pat::Rock, 0.8));
    stuff(&mut s, K::ROOF, m("cinnabar", [0.03, 0.04, 0.055, 0.29, 0.4, 0.45, 0.4, 0.1], 0.04, false, 0.7, Pat::Rock, 0.8));
    for (i, (x, y, k, h)) in
        [(-2.7, 0.5, K::HULL, 2.3), (-1.2, -0.1, K::TANK, 2.0), (0.4, 0.7, K::HULL, 1.95), (3.9, 0.4, K::TANK, 2.2)]
            .into_iter()
            .enumerate()
    {
        let q = upright(0.72, 0.5, h, 0.55, 40 + i as u32, k);
        s.place(q, T::new(M::rot(v(0.3, 1., 0.), 0.05 * (i as f64 - 1.5)).mul(&M::rot(Z, i as f64)), v(x, y, hf(x, y) - 0.12)))
    }
    let q = upright(0.72, 0.5, 2.1, 0.5, 47, K::ROOF);
    s.place(q, T::new(M::rot(v(0.45, 1.0, 0.), PI * 0.5 - 0.03).mul(&M::rot(Z, 0.3)), v(1.2, -1.2, hf(2.0, -1.4) + 0.20)));
    (s, cam(eye, look, 36.0))
}
fn dune(x: f64, y: f64) -> f64 {
    let w = 9.0 * noise(v(x / 60.0, y / 60.0, 0.), 3) + 0.25 * y;
    let u = (x + w) / 46.0;
    let f = u - u.floor();
    let r = if f < 0.72 { (f / 0.72).powf(1.4) } else { 1.0 - ((f - 0.72) / 0.28) };
    r * 7.0 * (0.8 + 0.5 * noise(v(x / 90.0, y / 70.0, 5.0), 4))
}
fn uneven_steps(o: &O) -> Made {
    let mut s = Scene::new();
    s.suns.push(sun(g(o, "az", 285.0), g(o, "up", 9.0)));
    sky(&mut s, 1.0, SAND, 9.0);
    fine(&mut s, SAND);
    let ox = g(o, "ox", 0.0);
    let mut r = R::new(11, 1);
    let mut p = vec![];
    let (mut a, mut side) = (0.0, 1.0);
    while a < 60.0 {
        let kind = r.u();
        a += if kind < 0.25 {
            0.22
        } else if kind < 0.5 {
            0.95
        } else {
            r.r(0.4, 0.75)
        };
        let drag = r.u() < 0.28;
        let skip = r.u() < 0.2;
        if !skip {
            side = -side
        }
        p.push((0.9 + 0.35 * (a / 5.0f64).sin() + 0.10 * a - side * 0.13, -9.0 + a, if drag { 0.42 } else { 0.15 }))
    }
    let hf = move |x: f64, y: f64| {
        let mut z = dune(x + ox, y)
            + 0.0065
                * ((x * 1.0 + 0.6 * noise(v(x * 0.8, y * 0.5, 0.), 6)) * 38.0 + 3.0 * noise(v(x / 2.0, y / 2.0, 1.), 7)).sin()
                * (1.0 - step(25.0, 60.0, (x * x + y * y).sqrt()));
        for q in &p {
            let (dx, dy) = ((x - q.0) / 0.085, (y - q.1) / q.2);
            let d = dx * dx + dy * dy;
            if d < 5.0 {
                z += if d < 1.0 { -0.10 * (1.0 - d * d) } else { 0.026 * (5.0 - d) / 4.0 }
            }
        }
        z
    };
    let ez = hf(0.0, -12.5) + 1.7;
    let eye = v(0.0, -12.5, ez);
    let look = v(1.5, 0.0, ez - 1.7);
    ground(&mut s, eye, look, 1.0, 9e3, 40.0, (2000, 1600), &hf, &|_, _| K::SAND);
    (s, cam(eye, look, 30.0))
}
include!("ranks.rs");
include!("pegs.rs");
include!("slice.rs");
include!("helmet.rs");
include!("sites/long_table.rs");
include!("sites/crossing.rs");
include!("lines_not_there.rs");
include!("sites/low_wall.rs");
