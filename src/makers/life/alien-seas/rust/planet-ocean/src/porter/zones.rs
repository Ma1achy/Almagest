use super::{body::kind, body::pick, colony::island, give::Set, kit::*, plants::*, skin::*, study::quiet};
use crate::{
    alien::{grow::*, life::*, mesh::*, seas::lampstalk},
    core::*,
    dive::light::*,
    isle::{
        air::Weather,
        see::Smoke,
        views::{self, View},
    },
    spectrum::Swell,
};
use planet_water::{
    noise::{grad2, grad3, hash, unit as frac, Rand},
    Record, SEA,
};
use std::f32::consts::{PI, TAU};
pub fn sw(h: f32, l: f32, d: f32) -> Swell {
    Swell { hs: h, l, dir: d, spread: 0.25, width: 0.15 }
}
pub const NAMES: &[&str] = &[
    "eaves",
    "keel",
    "keel-night",
    "alone",
    "calm",
    "dawn",
    "rise",
    "break",
    "fall",
    "quarry",
    "drowned",
    "roof",
    "icefront",
    "bench",
    "rains",
    "dusk",
    "still",
];
const FLAT: Place = Place { x: [1.0, 0.0, 0.0], y: [0.0, 1.0, 0.0], z: [0.0, 0.0, 1.0], s: 1.0, o: [0.0; 3] };
fn w(chl: f32, cdom: f32) -> Record {
    Record { chl, cdom, ..SEA }
}
pub fn view(name: &str) -> View {
    let c =
        Weather { cover: -0.10, base: 900.0, top: 2600.0, thick: 0.022, scale: 1400.0, seed: 5, range: 60.0 };
    let d = View {
        crew: Some([1.0, 1.0]),
        own: vec![
            island("first", 46, 62.0, 40.0, 13.0),
            island("second", 47, 96.0, 58.0, 24.0),
            island("third", 91, 34.0, 25.0, 8.0),
            island("fourth", 122, 48.0, 30.0, 17.0),
            {
                let mut p = island("young", 58, 19.0, 13.0, 8.5);
                p.shelf = 3.0;
                p.lip = 3.0;
                p.pond = [0.0; 3];
                p.cliff = 6.0;
                p.hang = 3.0;
                p.crust = 3.0;
                p.quill = 9.0;
                p
            },
            {
                let mut p = island("old", 133, 56.0, 36.0, 15.0);
                p.age = 1.0;
                p
            },
        ],
        isles: vec![("first", [0.0, 0.0], 0.0)],
        steps: 20,
        air: c.clone(),
        ..quiet()
    };
    let deep = View {
        isles: vec![],
        water: w(0.03, 0.010),
        deep: 1500.0,
        el: 60.0,
        steps: 26,
        film: "zone=-0.9",
        ..d.clone()
    };
    match name {
        "keel" => View {
            water: w(0.018, 0.005),
            eye: [2.0, -47.0, -33.0],
            az: 82.0,
            pitch: 27.0,
            fov: 86.0,
            el: 58.0,
            sun: 262.0,
            near: 60.0,
            film: "zone=-1.0",
            ..d
        },
        "eaves" => View {
            water: w(0.012, 0.004),
            eye: [2.0, -74.0, -50.0],
            az: 92.0,
            pitch: 27.0,
            fov: 98.0,
            el: 70.0,
            sun: 100.0,
            near: 70.0,
            film: "zone=-0.9",
            ..d
        },
        "keel-night" => View {
            water: w(0.016, 0.005),
            eye: [24.0, -59.0, -31.0],
            az: 116.0,
            pitch: 16.0,
            fov: 84.0,
            el: 44.0,
            sun: 200.0,
            near: 60.0,
            gain: 3.0e-7,
            film: "zone=-1.3",
            ..d
        },
        "alone" => View {
            eye: [-2100.0, -900.0, 900.0],
            az: 23.5,
            pitch: -17.0,
            fov: 44.0,
            el: 9.0,
            sun: 70.0,
            u: 7.0,
            swells: vec![sw(1.4, 160.0, 0.2)],
            air: Weather { cover: -0.02, range: 34.0, seed: 17, ..c },
            film: "zone=-0.3",
            ..d
        },
        "calm" => View {
            isles: vec![("third", [120.0, 34.0], 0.0)],
            eye: [0.0, 0.0, 1.5],
            az: 14.0,
            pitch: -4.0,
            fov: 62.0,
            el: 13.0,
            sun: 66.0,
            u: 0.9,
            swells: vec![sw(0.10, 60.0, 0.1)],
            air: Weather { cover: -0.16, range: 40.0, seed: 23, ..c },
            moons: vec![(4.0, 12.0)],
            film: "zone=0.4",
            ..d
        },
        "dawn" => View {
            isles: vec![
                ("first", [0.0, 0.0], 0.0),
                ("second", [260.0, 170.0], 0.1),
                ("third", [90.0, -110.0], 0.3),
                ("fourth", [520.0, 40.0], -0.2),
            ],
            eye: [-190.0, -170.0, 30.0],
            az: 31.0,
            pitch: -2.5,
            fov: 48.0,
            el: 7.0,
            sun: 104.0,
            u: 4.0,
            swells: vec![sw(0.6, 90.0, 0.15)],
            air: Weather { cover: -0.14, range: 40.0, seed: 12, ..c },
            film: "zone=0.1",
            moons: vec![(24.0, 13.0), (50.0, 20.0)],
            flyers: 22,
            ..d
        },
        "rise" => View {
            isles: vec![],
            water: w(0.024, 0.010),
            eye: [0.0, 0.0, -78.0],
            az: 0.0,
            pitch: 14.0,
            fov: 62.0,
            el: 50.0,
            sun: 148.0,
            near: 60.0,
            film: "zone=-0.6",
            ..d
        },
        "break" => View {
            isles: vec![("young", [0.0, 0.0], 0.0)],
            many: 0.012,
            eye: [-27.0, -31.0, 2.4],
            az: 49.0,
            pitch: 4.0,
            fov: 56.0,
            el: 9.0,
            sun: 128.0,
            u: 9.0,
            swells: vec![sw(1.9, 110.0, 0.2)],
            air: Weather { cover: 0.10, range: 26.0, seed: 9, ..c },
            film: "zone=-0.2",
            cell: 0.3,
            ..d
        },
        "fall" => View {
            isles: vec![("old", [0.0, 0.0], 0.0)],
            crew: Some([0.75, 0.42]),
            sink: [30.0, 0.34, 0.12],
            water: w(0.016, 0.004),
            eye: [-26.0, -58.0, -56.0],
            az: 66.0,
            pitch: 26.0,
            fov: 88.0,
            el: 62.0,
            sun: 75.0,
            near: 60.0,
            film: "zone=-0.2",
            ..d
        },
        "quarry" => View {
            eye: [0.0, 0.0, -2797.0],
            az: 0.0,
            pitch: 3.0,
            fov: 72.0,
            torch: 4.0e-5,
            film: "zone=-0.8",
            ..deep
        },
        "drowned" => View {
            isles: vec![("old", [0.0, 0.0], 0.4)],
            crew: Some([0.0, 0.0]),
            sink: [5588.0, 0.10, -0.06],
            eye: [-74.0, -62.0, -5593.0],
            az: 41.0,
            pitch: 6.0,
            fov: 72.0,
            torch: 0.0,
            film: "zone=-0.9",
            ..deep
        },
        "roof" => View {
            isles: vec![],
            water: w(0.015, 0.004),
            eye: [0.0, 0.0, -9.0],
            az: 0.0,
            pitch: 15.0,
            fov: 78.0,
            el: 38.0,
            sun: 12.0,
            u: 0.5,
            swells: vec![],
            near: 40.0,
            film: "zone=-0.3",
            ..d
        },
        "icefront" => View {
            isles: vec![],
            eye: [0.0, 0.0, 5.0],
            az: 0.0,
            pitch: 11.0,
            fov: 72.0,
            el: 31.0,
            sun: 132.0,
            gain: 6.0e-8,
            u: 3.0,
            swells: vec![sw(0.3, 80.0, 0.2)],
            air: Weather { cover: -0.6, range: 90.0, ..c },
            moons: vec![],
            film: "zone=-0.5",
            ..d
        },
        "bench" => View {
            isles: vec![],
            water: w(0.03, 0.006),
            eye: [0.0, 0.0, -22.0],
            az: 0.0,
            pitch: 10.0,
            fov: 78.0,
            el: 52.0,
            sun: 62.0,
            near: 40.0,
            film: "zone=-0.2",
            ..d
        },
        "rains" => View {
            rain: 22.0,
            isles: vec![],
            eye: [86.0, -62.0, 7.5],
            az: 78.0,
            pitch: -1.0,
            fov: 58.0,
            el: 17.0,
            sun: 128.0,
            u: 19.0,
            fetch: 3e6,
            swells: vec![sw(8.5, 230.0, 0.3)],
            air: Weather {
                cover: 0.26,
                base: 420.0,
                top: 3600.0,
                thick: 0.030,
                scale: 1500.0,
                seed: 33,
                range: 9.0,
            },
            film: "zone=-0.8",
            ..d
        },
        "dusk" => View {
            isles: vec![],
            water: w(0.03, 0.016),
            deep: 700.0,
            eye: [0.0, 0.0, -330.0],
            az: 0.0,
            pitch: 22.0,
            fov: 70.0,
            el: 60.0,
            gain: 0.011,
            film: "zone=-0.9",
            ..d
        },
        "still" => View {
            eye: [0.0, 0.0, -1800.0],
            az: 0.0,
            pitch: 6.0,
            fov: 62.0,
            torch: 1.2e-7,
            film: "zone=-0.6",
            ..deep
        },
        _ => return views::view(name),
    }
}
fn bubbles(k: &mut Kit, at: V3, high: f32, n: usize, r0: f32, seed: u32) {
    let h = {
        let a = k.m.flesh(&[], 0.03, 0.4);
        k.m.life.hide(Hide { shine: 0.30, width: 0.10, clear: 0.5, ..Hide::new(a, a) })
    };
    let m = {
        let mut m = Mesh::default();
        m.ball([0.0; 3], [1.0, 1.0, 0.62], 18, h, 0.2);
        k.m.life.shape(m)
    };
    for i in 0..n {
        let g = |j: i32| frac(hash(i as i32, j, 6, seed));
        let u = (i as f32 + g(1)) / n as f32;
        let wob = 0.05 * high * u.sqrt();
        let z = (u + 0.35 * k.t / high).fract() * high;
        let p = add(
            at,
            [
                wob * (g(2) - 0.5) * 3.0 + 0.25 * grad2(z * 0.6, 1.0, seed) * z.sqrt(),
                wob * (g(3) - 0.5) * 3.0 + 0.25 * grad2(z * 0.6, 9.0, seed) * z.sqrt(),
                z,
            ],
            1.0,
        );
        let r = r0 * (0.25 + 1.2 * g(4).powi(3));
        k.m.life.put(m, Place { o: p, s: r, ..FLAT }, i as u32);
    }
}
fn chimney(k: &mut Kit, at: V3, high: f32, h: u16, seed: u32) {
    let e = k.e(at);
    let mut m = Mesh::default();
    let n = ((high / (2.5 * e)) as usize).clamp(24, 200);
    m.lathe([0.0; 3], [0.03, 0.02, 1.0], n, 72, h, 0.0, &|u, a| {
        let z = u * high;
        let g = |l: f32, s: u32| grad3(a.cos() * 0.9 / l, a.sin() * 0.9 / l, z / l, seed + s);
        let r = high
            * (0.17 * (1.0 - u).powf(1.4) + 0.05)
            * (1.0 + 0.5 * g(1.4, 1) + 0.30 * g(0.5, 2) + 0.16 * g(0.2, 3) + 0.08 * g(0.08, 4))
            * (1.0 - smooth(0.985, 1.0, u));
        (r.max(0.0), z)
    });
    let m = k.m.life.shape(m);
    k.m.life.put(m, Place { o: at, ..FLAT }, seed);
}
fn glowing(k: &mut Kit, p: V3, rate: f32, nm: f32, r: f32, seen: bool) {
    let i = k.m.glow(rate, nm);
    k.m.life.embers.push(Ember { p, i, r, seen });
}
pub fn extra(name: &str, s: &mut Set, k: f32, err: f32) {
    if !s.world.grows() {
        return;
    }
    let world = s.world.clone();
    let d = water_of(s, k);
    let t = s.st.t;
    let eye = s.st.at;
    let mut kit = Kit::new(&world, &d, s, k, err, t);
    let q = &mut kit;
    let mut smoke = vec![];
    let rk = rocks(&mut q.m.life, &d.water.bands);
    match name {
        "keel" | "keel-night" | "eaves" => {
            q.school("rinser", 34, [4.0, -37.0, -29.0], 2.6, 0.02, 3);
            q.school("glim", 380, [26.0, -46.0, -14.0], 0.4, 0.03, 4);
            q.one("prybar", [6.5, -38.0, -31.0], [0.75, 0.62, 0.22], 1.0, 0.2, 0.1, 8);
            if name != "keel-night" {
                q.one("undertow", [-24.0, -34.0, -46.0], [-0.92, 0.10, 0.08], 1.0, 0.35, 0.05, 9);
            } else {
                q.one("undertow", [9.0, -44.5, -33.0], [-0.90, -0.30, 0.10], 0.8, 0.35, 0.06, 9);
            }
        }
        "rise" => {
            let p = [18.0, 0.4, -75.4];
            let l = q.stone(p, 1.65, &["sheaf porter", "apron porter", "stair porter"], 400, 0.72, 7);
            println!("lift over weight {l:.2}");
            for i in 0..4 {
                let a = 1.6 * i as f32 + 0.4;
                q.one(
                    "stairling",
                    add(p, [3.6 * a.cos(), 3.6 * a.sin(), 1.8 * (a * 1.3).sin()], 1.0),
                    [-a.sin(), a.cos(), 0.35],
                    1.1,
                    0.3 * i as f32,
                    0.35,
                    40 + i,
                );
            }
            bubbles(q, add(p, [0.5, -1.5, 8.0], 1.0), 34.0, 300, 0.13, 5);
            bubbles(q, add(p, [-1.0, 1.9, 8.5], 1.0), 30.0, 200, 0.09, 6);
            q.school("glim", 460, [30.0, 13.0, -64.0], 3.0, 0.03, 11);
            q.one("prybar", [15.0, -5.2, -75.6], [0.55, 0.80, 0.18], 1.0, 0.4, 0.12, 12);
            for (x, y, z, r, sd) in [(50.0f32, 21.0f32, -56.0f32, 1.7f32, 9u32)] {
                q.stone([x, y, z], r, &["sheaf porter", "apron porter", "stair porter"], 160, 0.85, sd);
            }
        }
        "break" => {
            q.school("glim", 60, [10.0, -20.0, -3.0], 0.4, 0.03, 4);
        }
        "fall" => {
            for i in 0..26u32 {
                let g = |j: i32| frac(hash(i as i32, j, 8, 61));
                let p = [-22.0 + 60.0 * g(1), -58.0 + 46.0 * g(2), -54.0 + 34.0 * g(3)];
                let kd = kind(["apron porter", "sheaf porter", "stair porter"][(g(4) * 2.99) as usize]);
                free(q, &kd, p, 0.6 + 0.5 * g(5), i);
            }
            for i in 0..5 {
                bubbles(
                    q,
                    [-26.0 + 13.0 * i as f32, -34.0 + 4.0 * (i % 2) as f32, -52.0],
                    48.0,
                    420,
                    0.24,
                    70 + i,
                );
            }
            for i in 0..46u32 {
                let g = |j: i32| frac(hash(i as i32, j, 8, 62));
                let m = stone(if i % 2 == 0 { rk.fresh } else { rk.rust }, 0.03, 1.0, &mut Rand(i as u64));
                let m = q.m.life.shape(m);
                let r = 0.05 + 0.22 * g(4).powi(4);
                q.m.life.put(
                    m,
                    Place::new(
                        [-30.0 + 56.0 * g(1), -50.0 + 30.0 * g(2), -92.0 + 46.0 * g(3)],
                        [g(5) - 0.5, g(6) - 0.5, 0.5],
                        6.0 * g(7),
                        r,
                    ),
                    i,
                );
            }
            q.one("undertow", [40.0, 10.0, -84.0], [0.9, -0.4, 0.05], 1.0, 0.3, 0.05, 9);
            q.school("rinser", 30, [-14.0, -52.0, -58.0], 1.2, 0.02, 3);
        }
        "quarry" => {
            let deep = -2800.0;
            let h = q.hide(
                &[Dye(430.0, 80.0, 1.6), Dye(510.0, 50.0, 0.6)],
                0.22,
                &[Dye(430.0, 90.0, 1.2), Dye(660.0, 90.0, 0.8)],
                2.2,
                |h| Hide { size: 1.1, much: 0.45, grain: 0.02, deep: 0.45, ..h },
            );
            let ground = |x: f32, y: f32| {
                deep + 0.5 * mud(x, y, 5)
                    + 0.10 * (x - 9.0).max(0.0)
                    + 0.9 * (0.5 - grad2(x / 7.0, y / 7.0, 9).abs() * 2.0).max(0.0).powi(2)
            };
            q.floor(h, 130.0, &ground);
            let ore = q.hide(
                &[Dye(430.0, 70.0, 4.0), Dye(520.0, 45.0, 1.6)],
                0.35,
                &[Dye(450.0, 120.0, 1.0)],
                2.4,
                |h| Hide { size: 0.4, much: 0.5, grain: 0.03, deep: 0.9, ..h },
            );
            for (i, (x, y, z)) in [
                (27.0f32, 13.0f32, 11.0f32),
                (31.0, 9.0, 7.0),
                (24.0, 17.5, 5.5),
                (46.0, -17.0, 15.0),
                (52.0, -11.0, 9.0),
                (12.0, 9.5, 2.4),
            ]
            .iter()
            .enumerate()
            {
                let g = ground(*x, *y) - 0.4;
                chimney(q, [*x, *y, g], *z, ore, 300 + i as u32);
                smoke.push(Smoke {
                    at: [*x + 0.03 * z, *y + 0.02 * z, g + 0.98 * z],
                    r: 0.05 * z + 0.15,
                    rise: 34.0,
                    lean: [0.10, 0.22],
                    thick: 2.4,
                    pale: 0.35,
                });
            }
            for (x, y, r, n, sd) in [
                (15.0f32, -1.6f32, 2.4f32, 260usize, 21u32),
                (30.0, -9.0, 3.6, 420, 24),
                (9.0, -6.2, 1.3, 90, 27),
                (40.0, 4.0, 3.4, 260, 31),
                (8.2, 5.2, 0.9, 40, 33),
            ] {
                let l = q.stone(
                    [x, y, ground(x, y) + 0.45 * r],
                    r,
                    &["stair porter", "sheaf porter", "hand porter"],
                    n,
                    0.55,
                    sd,
                );
                println!("stone of {r} m: lift over weight {l:.2}");
            }
            let l = q.stone(
                [21.0, 2.8, -2792.8],
                1.3,
                &["sheaf porter", "apron porter", "stair porter"],
                200,
                0.65,
                35,
            );
            println!("the one that left: {l:.2}");
            q.strew(900, [22.0, 0.0], 30.0, 51, &mut |q, x, y, id| {
                let r = 0.05 + 0.75 * pick(id, 1).powi(5);
                let p = [x, y, ground(x, y) + 0.2 * r];
                if (x * x + y * y) < 4.0 {
                    return;
                }
                let h = if id % 3 == 0 { rk.fresh } else { rk.rust };
                let m = q.m.shape(2600 + id % 2, id % 9, p, r, &|e, g| stone(h, e, 1.0, g));
                q.m.life.put(
                    m,
                    Place::new(p, [pick(id, 3) - 0.5, pick(id, 4) - 0.5, 1.0], 6.0 * pick(id, 5), r),
                    id,
                );
            });
            let reed = {
                let c = [Dye(545.0, 45.0, 4.6), Dye(500.0, 45.0, 3.0)];
                let mut a = q.m.builder(&[Dye(430.0, 60.0, 0.7)], 0.05, 9);
                let b = q.m.builder(&c, 0.05, 10);
                a.tip = b.stem;
                a.blade = b.blade;
                a
            };
            q.strew(300, [26.0, 10.0], 9.0, 52, &mut |q, x, y, id| {
                let l = 0.5 + 1.1 * pick(id, 2);
                let p = [x, y, ground(x, y) - 0.05];
                if grad2(x / 3.0, y / 3.0, 8) < 0.05 {
                    return;
                }
                let m = q.m.shape(2610, id % 6, p, l, &|e, g| tubes(1.0, 9, reed, e, g));
                q.m.life.put(m, Place::new(p, [0.1, 0.1, 1.0], 6.0 * frac(id), l), id);
            });
            for i in 0..4 {
                let (x, y) = [(12.4, -3.2), (17.8, 1.2), (9.0, 2.0), (26.0, -6.0)][i];
                q.one(
                    "picklock",
                    [x, y, ground(x, y) + 0.42],
                    [[-0.8, 0.5, 0.1], [0.3, -0.9, 0.0], [0.6, 0.7, 0.05], [-0.9, 0.2, 0.0]][i],
                    1.0,
                    0.2 * i as f32,
                    0.1,
                    80 + i as u32,
                );
            }
            for (x, y, z, w) in
                [(28.0f32, 8.0f32, 9.0f32, 9.0e15f32), (30.0, -8.0, 6.0, 3.0e15), (15.0, -1.0, 4.0, 1.5e15)]
            {
                glowing(q, [x, y, deep + z], w, 492.0, 1.5, false);
            }
        }
        "drowned" => {
            let deep = -5600.0;
            let h = q.hide(&[Dye(430.0, 90.0, 0.35)], 0.34, &[Dye(430.0, 90.0, 0.9)], 0.8, |h| Hide {
                size: 2.0,
                much: 0.3,
                grain: 0.012,
                deep: 0.2,
                ..h
            });
            let ground = |x: f32, y: f32| deep + 0.7 * mud(x, y, 15);
            q.floor(h, 190.0, &ground);
            let lamp = {
                let g = q.m.glow(1.0, 505.0);
                let c = q.m.flesh(&[Dye(430.0, 60.0, 0.5)], 0.06, 0.4);
                let b = q.m.flesh(&[Dye(560.0, 50.0, 1.0)], 0.06, 0.4);
                let st = q.m.life.hide(Hide::new(c, b));
                let bu = q.m.life.hide(Hide { glow: g, shine: 0.03, ..Hide::new(b, c) });
                Parts { stem: st, blade: st, bulb: bu, tip: bu }
            };
            let on: Vec<(V3, V3, u32)> = (0..9000u32)
                .filter_map(|i| {
                    let id = hash(i as i32, 3, 3, 97);
                    let (x, y) = (-78.0 + 150.0 * frac(id), -62.0 + 120.0 * pick(id, 0x55aa));
                    let bed = grad2(x / 11.0, y / 11.0, 3) + 0.5 * grad2(x / 3.1, y / 3.1, 4);
                    if bed < 0.10 || (x - eye[0]).hypot(y - eye[1]) < 9.0 {
                        return None;
                    }
                    match s.st.hit([x, y, deep + 60.0], [0.0, 0.0, -1.0], 90.0) {
                        Some((t, _, h)) if deep + 60.0 - t > ground(x, y) + 0.1 => {
                            Some(([x, y, deep + 60.0 - t], h.n, id))
                        }
                        _ => {
                            if bed > 0.33 {
                                Some(([x, y, ground(x, y)], [0.0, 0.0, 1.0], id))
                            } else {
                                None
                            }
                        }
                    }
                })
                .collect();
            println!("fall-lamps {}", on.len());
            for (p, n, id) in on {
                let l = 0.35 + 1.3 * pick(id, 2).powi(2);
                let m = q.m.shape(2620, id % 6, p, l, &|e, g| lampstalk(lamp, e, g));
                let r0 = 0.05 * l;
                let rate = 9.0e13 * (0.12 + pick(id, 7).powi(3));
                let up = unit(add(n, [0.0, 0.0, 1.0], 1.0));
                let i = q.m.life.put(m, Place::new(add(p, n, -0.03), up, 6.0 * frac(id), l), id);
                i.glow = rate / (4.0 * PI * r0 * r0);
                let nm = if grad2(p[0] / 17.0, p[1] / 17.0, 6) > 0.12 { 575.0 } else { 498.0 };
                glowing(q, add(p, up, 0.95 * l), rate, nm, r0, true);
            }
            q.one(
                "mourner",
                [-68.5, -59.0, ground(-68.5, -59.0) + 0.75],
                [0.35, 0.9, -0.05],
                1.0,
                0.2,
                0.1,
                90,
            );
            q.one(
                "mourner",
                [-68.0, -60.0, ground(-68.0, -60.0) + 0.8],
                [-0.9, 0.1, 0.0],
                1.0,
                0.5,
                -0.1,
                91,
            );
            for (x, y, z) in [
                (-54.0, -52.0, 6.5),
                (-46.0, -54.0, 12.0),
                (-58.0, -34.0, 15.0),
                (-30.0, -52.0, 19.0),
                (0.0, -22.0, 27.0),
                (-34.0, 14.0, 26.0),
            ] {
                q.one("drape", [x, y, deep + z], [0.2, 0.3, 0.1], 1.0, 0.3, 0.0, (x.abs() * 7.0) as u32);
                if let Some(i) = q.m.life.inst.last_mut() {
                    i.glow *= 0.06;
                }
                glowing(q, [x, y, deep + z], 6.0e12, 484.0, 0.6, false);
            }
            for (x, y, z, w) in [(-40.0, -20.0, 26.0, 1.2e14)] {
                glowing(q, [x, y, deep + z], w, 490.0, 2.0, false);
            }
        }
        "roof" => {
            let ice = q.m.flesh(&[Dye(690.0, 90.0, 0.10)], 0.03, 0.9);
            let blue = q.m.flesh(&[Dye(680.0, 120.0, 0.6)], 0.05, 0.9);
            let h = q.m.life.hide(Hide {
                size: 3.0,
                much: 0.5,
                grain: 0.06,
                deep: 0.10,
                shine: 0.02,
                width: 0.3,
                thru: sk(ice.1, 0.95),
                soft: 0.8,
                ..Hide::new(ice, blue)
            });
            let lead =
                |x: f32, y: f32| smooth(1.5, 0.6, (y + 5.0 + 5.0 * grad2(x / 21.0, 2.0, 5) - 0.10 * x).abs());
            let under = |x: f32, y: f32| {
                let r = 1.0 - grad2(x / 13.0 + 0.4 * grad2(x / 5.0, y / 5.0, 7), y / 13.0, 6).abs() * 3.2;
                -1.7 - 1.3 * grad2(x / 19.0, y / 19.0, 3)
                    - 0.35 * grad2(x / 3.1, y / 3.1, 4)
                    - 0.10 * grad2(x / 0.7, y / 0.7, 5)
                    - 3.4 * smooth(-0.5, 1.0, r).powi(2)
                    + 6.0 * lead(x, y)
            };
            let was = q.err;
            q.err = 0.45 * was;
            q.sheet(h, 150.0, &|x, y| {
                let z = under(x, y);
                let c = grad2(x / 8.0 + 0.7 * grad2(x / 3.0, y / 3.0, 21), y / 8.0, 22).abs();
                (z, (0.95 * (0.42 * (z + 0.4)).exp() + 0.5 * smooth(0.03, 0.0, c)).clamp(0.03, 1.0))
            });
            q.err = was;
            let brine = q.m.life.hide(Hide {
                size: 0.3,
                much: 0.4,
                grain: 0.03,
                deep: 0.5,
                shine: 0.03,
                thru: sk(ice.1, 0.5),
                clear: 0.0,
                ..Hide::new(ice, ice)
            });
            for i in 0..15u32 {
                let g = |j: i32| frac(hash(i as i32, j, 4, 71));
                let p = [7.0 + 32.0 * g(1), -14.0 + 28.0 * g(2), 0.0];
                let p = [p[0], p[1], under(p[0], p[1]) + 0.9];
                if lead(p[0], p[1]) > 0.0 {
                    continue;
                }
                let l = 1.6 + 5.0 * g(3);
                let path = wander(p, [0.05, 0.0, -1.0], l, 26, [0.05, 0.0, -1.0], 0.5, &mut Rand(i as u64));
                let mut m = Mesh::default();
                let sd = i;
                m.tube(&path, &|u| 0.26 * (1.0 - u).powf(0.6) + 0.05, 22, brine, 1.0, 0.7, &|u, a| {
                    1.0 + 0.5 * grad3(a.cos(), a.sin(), u * l * 1.6, sd)
                        + 0.3 * grad3(a.cos() * 3.0, a.sin() * 3.0, u * l * 5.0, sd + 1)
                });
                let m = q.m.life.shape(m);
                q.m.life.put(m, FLAT, i);
            }
            let (p1, _) = q.m.plant(4.0, 3);
            let gold = q.m.builder(&[Dye(445.0, 60.0, 5.0), Dye(500.0, 38.0, 2.2)], 0.05, 12);
            q.strew(1500, [16.0, 0.0], 26.0, 92, &mut |q, x, y, id| {
                let b = grad2(x / 6.0, y / 6.0, 13) + 0.4 * grad2(x / 1.8, y / 1.8, 14);
                if b < 0.10 || lead(x, y) > 0.0 {
                    return;
                }
                let p = [x, y, under(x, y) + 0.04];
                if (x - eye[0]).hypot(y - eye[1]) < 1.6 {
                    return;
                }
                let l = 0.4 + 2.2 * pick(id, 2).powi(2) * smooth(0.1, 0.3, b);
                if id % 3 == 0 {
                    let m = q.m.shape(2630, id % 6, p, l, &|e, g| {
                        curtain(
                            1.0,
                            0.4,
                            [0.12, 0.0, 0.0],
                            Parts { stem: p1.stem, blade: p1.blade, bulb: gold.bulb, tip: gold.bulb },
                            e,
                            g,
                        )
                    });
                    q.m.life.put(m, Place { o: p, s: l, ..FLAT }, id);
                } else {
                    let l = 0.5 * l;
                    let m = q.m.shape(2631, id % 6, p, l, &|e, g| {
                        tuft(1.0, 16, 0.08, [0.15, 0.0, -1.2], p1.blade, e, g)
                    });
                    q.m.life.put(m, Place::new(p, [0.1, 0.0, -1.0], 6.0 * frac(id), l), id);
                }
            });
            for i in 0..14u32 {
                let g = |j: i32| frac(hash(i as i32, j, 4, 73));
                let (x, y) = (3.0 + 10.0 * g(1), -4.0 + 9.0 * g(2));
                q.one(
                    "combrower",
                    [x, y, under(x, y) - 0.16],
                    [g(3) - 0.5, g(4) - 0.5, 0.0],
                    0.8 + 0.5 * g(5),
                    g(6),
                    0.05,
                    700 + i,
                );
            }
            q.school("glim", 300, [15.0, 4.0, -8.0], 2.0, 0.03, 21);
            q.one("undertow", [36.0, 14.0, -15.0], [-0.6, -0.8, 0.05], 0.8, 0.6, -0.05, 22);
        }
        "icefront" => {
            let snow = q.m.flesh(&[Dye(700.0, 90.0, 0.02)], 0.004, 0.9);
            let blue = q.m.flesh(&[Dye(650.0, 110.0, 0.30), Dye(560.0, 60.0, 0.05)], 0.004, 0.9);
            let h = q.m.life.hide(Hide {
                size: 11.0,
                much: 0.5,
                grain: 0.4,
                deep: 0.10,
                shine: 0.015,
                width: 0.35,
                soft: 0.8,
                ..Hide::new(snow, blue)
            });
            let mut m = Mesh::default();
            let front = |v: f32| {
                let y = (v - 0.5) * 900.0;
                let x = 170.0
                    + 55.0 * grad2(y / 160.0, 0.5, 3)
                    + 16.0 * grad2(y / 41.0, 1.5, 4)
                    + 7.0 * (grad2(y / 13.0, 2.5, 5) * 5.0).clamp(-1.0, 1.0);
                (x, y)
            };
            m.sheet(200, 2600, h, false, &|u, v| {
                let (x, y) = front(v);
                let top = 34.0 + 12.0 * grad2(y / 90.0, 7.0, 6) + 4.0 * grad2(y / 21.0, 7.0, 7);
                if u < 0.6 {
                    let z = mix(-14.0, top, u / 0.6);
                    let crack = 3.0 * (0.5 - grad2(y / 9.0, z / 60.0, 8).abs() * 3.0).max(0.0);
                    let cut = 5.0 * (-(z / 2.2).powi(2)).exp();
                    (
                        [
                            x + cut
                                + crack
                                + 2.4 * grad2(y / 6.0, z / 15.0, 9)
                                + 0.8 * grad2(y / 1.7, z / 4.0, 10)
                                - 0.10 * z,
                            y,
                            z,
                        ],
                        0.0,
                        0.0,
                    )
                } else {
                    let w = (u - 0.6) / 0.4;
                    (
                        [
                            x - 0.1 * top + 420.0 * w * w,
                            y,
                            top + 16.0 * w + 2.0 * grad2(w * 30.0, y / 18.0, 11),
                        ],
                        0.0,
                        0.0,
                    )
                }
            });
            let m = q.m.life.shape(m);
            q.m.life.put(m, FLAT, 1).tone = 1.0;
            for i in 0..46u32 {
                let g = |j: i32| frac(hash(i as i32, j, 4, 75));
                let r = 0.6 + 9.0 * g(1).powi(5);
                let p = [18.0 + 130.0 * g(2), -80.0 + 160.0 * g(3), 0.0];
                let m = q.m.shape(2640, i % 7, p, r, &|e, g| stone(h, e.max(0.01), 0.7, g));
                q.m.life.put(
                    m,
                    Place::new(
                        [p[0], p[1], 0.10 * r],
                        [0.2 * (g(4) - 0.5), 0.2 * (g(5) - 0.5), 1.0],
                        6.0 * g(6),
                        r,
                    ),
                    i,
                );
            }
        }
        "bench" => {
            let deep = -31.0;
            let c = [Dye(430.0, 90.0, 1.6)];
            let h = q.hide(&c, 0.5, &[Dye(500.0, 50.0, 2.6), Dye(440.0, 60.0, 2.0)], 0.3, |h| Hide {
                size: 0.9,
                much: 0.4,
                grain: 0.02,
                deep: 0.5,
                ..h
            });
            let ground = |x: f32, y: f32| {
                deep + 0.6 * mud(x, y, 25) + 2.2 * (grad2(x / 11.0, y / 11.0, 7) * 3.0).clamp(-0.6, 1.0)
                    - 0.02 * (x * x + y * y) / 22.0
            };
            q.floor(h, 90.0, &ground);
            let (p1, _) = q.m.plant(5.0, 1);
            let (p2, _) = q.m.plant(14.0, 2);
            q.strew(230, [18.0, 0.0], 34.0, 93, &mut |q, x, y, id| {
                if grad2(x / 12.0, y / 12.0, 17) < -0.08 || (x - eye[0]).hypot(y - eye[1]) < 2.8 {
                    return;
                }
                let g = ground(x, y);
                let p = [x, y, g];
                let hi = (-g) * (0.85 + 0.25 * pick(id, 3));
                let sk = Stalk {
                    high: hi,
                    thick: 0.045,
                    gap: [0.9, 0.3],
                    blades: [1.0, 2.2],
                    blade: [0.95, 0.16],
                    float: 0.055,
                    lean: 0.20,
                    trail: 3.0,
                    ruffle: 0.22,
                    bare: 0.12,
                };
                let m = q.m.shape(2650 + (hi / 3.0) as u32, id % 4, [x, y, 0.5 * g], 1.0, &|e, r| {
                    stalk(&sk, -g, [0.32, 0.10, 0.0], p1, e, r)
                });
                q.m.life.put(m, Place { o: p, ..FLAT }, id);
            });
            q.strew(1300, [9.0, 0.0], 17.0, 94, &mut |q, x, y, id| {
                let p = [x, y, ground(x, y) - 0.02];
                if grad2(x / 4.0, y / 4.0, 19) < -0.02 {
                    return;
                }
                let l = 0.2 + 0.8 * pick(id, 4).powi(2);
                let m = if id % 4 == 0 {
                    q.m.shape(2660, id % 5, p, l, &|e, g| dome(1.0, 0.6, p2, e, g))
                } else {
                    q.m.shape(2661, id % 6, p, l, &|e, g| {
                        tuft(1.0, 18, 0.07, [0.3, 0.1, 0.0], p2.blade, e, g)
                    })
                };
                q.m.life.put(m, Place::new(p, [0.0, 0.0, 1.0], 0.4, l), id);
            });
            q.school("glim", 420, [13.0, -4.0, -17.0], 1.0, 0.03, 23);
            q.school("rinser", 14, [8.0, 3.0, -22.0], 2.4, 0.03, 24);
            q.one("prybar", [17.0, 6.0, -24.0], [0.3, -0.95, 0.05], 0.9, 0.3, 0.12, 25);
        }
        "rains" => {
            let c = [Dye(480.0, 58.0, 2.6), Dye(425.0, 50.0, 2.4), Dye(676.0, 14.0, 0.8)];
            let a = q.m.flesh(&c, 0.10, 0.30);
            let v = q.m.flesh(&c.map(|d| Dye(d.0, d.1, d.2 * 0.3)), 0.25, 0.5);
            let b = q.m.life.hide(Hide {
                marks: Marks::Bands,
                size: 0.09,
                much: 0.35,
                shine: 0.05,
                width: 0.2,
                grain: 0.02,
                deep: 0.1,
                soft: 0.5,
                ..Hide::new(a, v)
            });
            let st = q.m.life.hide(Hide { shine: 0.04, width: 0.2, ..Hide::new(v, a) });
            let pr = Parts { stem: st, blade: b, bulb: st, tip: b };
            let mut rd = s.st.waves.reader();
            for i in 0..64u32 {
                let g = |j: i32| frac(hash(i as i32, j, 4, 77));
                let x = 20.0 + 230.0 * g(1).powf(1.2);
                let y = (g(2) - 0.5) * 1.25 * x + 0.12 * x;
                let z = s.st.waves.height(&mut rd, x, y, 0.1);
                let zx = (s.st.waves.height(&mut rd, x + 1.5, y, 0.2) - z) / 1.5;
                let l = 2.0 + 4.6 * g(3) * g(6);
                let m = q.m.shape(2670, i % 7, [x, y, z], l, &|e, r_| {
                    stormkite(14.0, 0.75 + 0.35 * r_.u() as f32, pr, e, r_)
                });
                let up = unit([0.24 - zx, 0.05 * (g(4) - 0.5), 1.0]);
                let a = 0.3 * (g(5) - 0.5);
                let xx = unit(add([a.cos(), a.sin(), 0.0], up, -dot([a.cos(), a.sin(), 0.0], up)));
                q.m.life.put(m, Place { x: xx, y: cross(up, xx), z: up, s: l, o: [x, y, z] }, i);
            }
        }
        "calm" => {
            let c = [Dye(480.0, 58.0, 3.0), Dye(425.0, 50.0, 2.6), Dye(676.0, 14.0, 0.9)];
            let a = q.m.flesh(&c, 0.10, 0.30);
            let v = q.m.flesh(&c.map(|d| Dye(d.0, d.1, d.2 * 0.35)), 0.20, 0.5);
            let b = q.m.life.hide(Hide {
                size: 0.30,
                much: 0.35,
                shine: 0.05,
                width: 0.18,
                grain: 0.02,
                deep: 0.12,
                soft: 0.5,
                ..Hide::new(a, v)
            });
            let st = q.m.life.hide(Hide { shine: 0.03, ..Hide::new(v, a) });
            let pr = Parts { stem: st, blade: b, bulb: st, tip: b };
            let mut rd = s.st.waves.reader();
            let mut kept: std::collections::HashMap<(i32, i32), Vec<[f32; 3]>> = Default::default();
            for (class, tries, big, small) in
                [(0i32, 5200i32, 1.15f32, 0.80f32), (1, 14000, 0.70, 0.42), (2, 26000, 0.36, 0.14)]
            {
                for i in 0..tries {
                    let id = hash(i, class, 4, 81);
                    let x = 150.0 * pick(id, 1).powf(0.75);
                    let y = (2.0 * pick(id, 2) - 1.0) * (0.75 * x + 3.0).min(104.0);
                    if x.hypot(y) < 1.9 || (class == 2 && x > 45.0) {
                        continue;
                    }
                    let lane = grad2(x / 14.0, y / 5.0, 31)
                        + 0.35 * grad2(x / 4.0, y / 2.0, 32)
                        + 0.22 * grad2(x / 1.3, y / 1.3, 33);
                    if lane > 0.15 {
                        continue;
                    }
                    let r = small + (big - small) * pick(id, 3).powi(2);
                    let (cx, cy) = ((x / 2.4).floor() as i32, (y / 2.4).floor() as i32);
                    if (-1..=1).any(|a| {
                        (-1..=1).any(|b| {
                            kept.get(&(cx + a, cy + b)).map_or(false, |v| {
                                v.iter().any(|k| (k[0] - x).hypot(k[1] - y) < 0.95 * (k[2] + r))
                            })
                        })
                    }) {
                        continue;
                    }
                    kept.entry((cx, cy)).or_default().push([x, y, r]);
                    let z = s.st.waves.height(&mut rd, x, y, 0.3);
                    let m = q.m.shape(2690, id % 14, [x, y, z], r, &|e, g| tile(pr, e, g));
                    q.m.life.put(
                        m,
                        Place::new(
                            [x, y, z - 0.01],
                            [0.02 * (pick(id, 4) - 0.5), 0.02 * (pick(id, 5) - 0.5), 1.0],
                            TAU * pick(id, 6),
                            r,
                        ),
                        id,
                    );
                }
            }
        }
        "dusk" => {
            for i in 0..70u32 {
                let g = |j: i32| frac(hash(i as i32, j, 4, 79));
                let x = 4.0 + 46.0 * g(1);
                let y = (g(2) - 0.5) * 1.3 * x;
                let z = eye[2] + x * (0.40 + 1.0 * (g(3) - 0.5));
                q.one(
                    "hourbell",
                    [x, y, z],
                    [0.15 * (g(4) - 0.5), 0.15 * (g(5) - 0.5), 0.3],
                    0.7 + 0.9 * g(6),
                    g(7),
                    0.0,
                    800 + i,
                );
                glowing(q, [x, y, z], 2.0e14 * (0.2 + g(8)), 485.0, 0.15, false);
            }
            let p = [27.0, -5.0, eye[2] + 13.0];
            q.stone(p, 1.7, &["sheaf porter", "apron porter", "stair porter"], 200, 0.7, 41);
            q.school("glim", 300, [18.0, 7.0, eye[2] + 9.0], 2.2, 0.03, 26);
            q.one("sounder", [34.0, 11.0, eye[2] + 6.0], [-0.5, -0.85, 0.12], 1.0, 0.4, 0.05, 27);
        }
        "still" => {
            q.one("sounder", [11.5, 1.2, eye[2] + 0.4], [0.30, -0.95, 0.10], 1.0, 0.3, 0.10, 30);
            let p = [19.0, -3.4, eye[2] + 5.0];
            q.stone(p, 1.35, &["sheaf porter", "apron porter", "stair porter"], 170, 0.62, 43);
            q.one("stairling", [14.5, 3.0, eye[2] + 3.6], [0.3, -0.9, 0.3], 1.0, 0.2, 0.3, 31);
            for (x, y, z) in [(20.0, -8.0, 5.0), (30.0, -2.0, -6.0), (26.0, 9.0, -3.0)] {
                q.one("drape", [x, y, eye[2] + z], [0.1, 0.2, 0.2], 1.0, 0.2, 0.0, 32);
                glowing(q, [x, y, eye[2] + z], 4.0e13, 484.0, 0.6, false);
            }
            q.one("drape", [12.6, 5.6, eye[2] + 5.6], [0.1, 0.2, 0.2], 0.9, 0.5, 0.0, 33);
            glowing(q, [12.6, 5.0, eye[2] + 4.9], 4.0e15, 486.0, 0.6, false);
            glowing(q, [9.0, 4.2, eye[2] - 3.4], 8.0e15, 486.0, 0.6, false);
        }
        _ => {}
    }
    let l = kit.m.life;
    s.st.free.join(l);
    if s.st.at[2] < -200.0 {
        s.st.free.reach = 30.0;
    }
    s.st.free.stand(&s.st.water);
    s.st.smoke = smoke;
}
fn free(q: &mut Kit, k: &super::body::Porter, p: V3, size: f32, id: u32) {
    let mut k = super::body::own(k, id + 90);
    k.press = false;
    k.r *= size;
    let b = q.m.b.clone();
    let h = hides(&mut q.m.life, &b, &k, q.m.flux, 0.4);
    let e = q.e(p);
    let (m, _) = super::body::porter(
        &k,
        0.9,
        q.t + id as f32,
        [0.0, 0.0, 1.0],
        [0.05, 0.05, -0.8],
        h,
        e,
        &mut Rand(id as u64),
    );
    let m = q.m.life.shape(m);
    let g = |j: i32| frac(hash(id as i32, j, 8, 63)) - 0.5;
    q.m.life.put(m, Place::new(p, [0.5 * g(1), 0.5 * g(2), 1.0], TAU * g(3), 1.0), id).glow = 0.4;
}
