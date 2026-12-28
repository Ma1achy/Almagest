use crate::planet_water::Record;
use crate::{
    course::*, draw::*, heaven::*, hydro::*, land::G, vector::*, paint::*, pat::*, scenes::Put, scenes2::*,
    stretch::*,
};
type F2 = Box<dyn Fn(f32, f32) -> f32 + Sync>;
fn dull(q: f32, s: f32) -> Course {
    let p: Vec<[f32; 4]> =
        (0..60).map(|i| [(i as f32 - 30.0) * 4.0, 0.0, -s * (i as f32 - 30.0) * 4.0, q]).collect();
    Course::new(&p, &|q, s| Hydro::new(q, s, 0.05, 9.81))
}
fn free(st: Stuff, seed: u32, c: Course, still: bool, level: F2, ground: F2) -> &'static Stretch {
    Box::leak(Box::new(Stretch {
        c,
        st,
        seed,
        g: 9.81,
        land: Box::new(|_, _| 0.0),
        plain: 3.0,
        lakes: vec![],
        r: 1e6,
        free: Some(Free { level, ground, still }),
        stage: 0.0,
    }))
}
fn held(
    p: Vec<[f32; 4]>,
    lakes: Vec<Vec<[f32; 4]>>,
    st: Stuff,
    d84: f32,
    g: f32,
    seed: u32,
    plain: f32,
    land: F2,
    stage: f32,
) -> &'static Stretch {
    let size = move |q: f32, s: f32| Hydro::new(q, s, d84, g);
    let l = lakes.iter().filter(|l| l.len() > 8).map(|l| Course::new(l, &size)).collect();
    Box::leak(Box::new(Stretch {
        c: Course::new(&p, &size),
        st,
        seed,
        g,
        land,
        plain,
        lakes: l,
        r: 1e5,
        free: None,
        stage,
    }))
}
fn roll(amp: f32, len: f32, seed: u32) -> F2 {
    Box::new(move |x, y| {
        amp * (0.6
            + g2(x / len, y / len, seed)
            + 0.5 * g2(x / len * 2.3, y / len * 2.3, seed + 1)
            + 0.25 * g2(x / len * 5.1, y / len * 5.1, seed + 2))
    })
}
fn wood(x: f32, y: f32, fp: f32, on: f32, dark: V, light: V, tall: f32, g: &mut G) {
    if on < 0.01 {
        return;
    }
    let q = cell2(x / 5.5, y / 5.5, 11, 0.9);
    let there = smooth(0.0, 0.25, on - 0.8 * bit(q.id, 4) * (1.0 - on));
    let crown = (1.0 - (q.d1 / 0.62).powi(2)).max(0.0).powf(0.8);
    let h = tall * (0.6 + 0.6 * bit(q.id, 5));
    g.z += there * h * (0.45 + 0.55 * crown) * (1.0 + 0.22 * rough2(x, y, 2.6, 0.5, fp, 14));
    g.c = mix(g.c, mix(dark, light, bit(q.id, 6)) * (0.45 + 0.55 * crown), there);
    g.a = 1.0;
}
fn at(s: &Stretch, x: f32, y: f32, h: f32) -> V {
    V(x, y, s.base(x, y).max(s.level(x, y)) + h)
}
pub const ICE: Record = Record {
    name: "ice",
    n: 1.31,
    chl: 0.0,
    silt: 0.0,
    cdom: 0.0,
    chalk: 0.12,
    ..crate::planet_water::RIVER
};
pub fn kind(name: &str, a: &Args, k: Kind) -> Kind {
    match name {
        "lowland" => {
            let q = a.f("q", 60.0);
            let (p, l) = line(3600.0, 31.0, q, 0.00025, 1.2, 230, 41);
            let st = Stuff {
                bank: 1.4,
                bar: 0.9,
                riffle: 0.3,
                mid: 0.004,
                big: (0.0, 0.0),
                sand: V(0.25, 0.205, 0.145),
                dark: V(0.135, 0.105, 0.07),
                hills: 0.35,
                ..stuff()
            };
            let s = held(p, l, st, 0.01, 9.81, 41, 3.0, roll(2.0, 180.0, 6), a.f("stage", 0.0));
            Kind {
                s,
                water: Record { silt: 22.0, chl: 5.0, cdom: 1.4, ..crate::planet_water::RIVER },
                rough: 0.55,
                wind: 0.15,
                foam: 0.6,
                life: 14.0,
                ..k
            }
        }
        "flood" => {
            let (p, l) = line(3600.0, 31.0, 60.0, 0.00025, 1.2, 230, 41);
            let st = Stuff {
                bank: 1.4,
                bar: 0.9,
                riffle: 0.3,
                mid: 0.004,
                big: (0.0, 0.0),
                sand: V(0.25, 0.205, 0.145),
                dark: V(0.135, 0.105, 0.07),
                hills: 0.35,
                ..stuff()
            };
            let s = held(p, l, st, 0.01, 9.81, 41, 3.0, roll(2.0, 180.0, 6), 2.0);
            Kind { s, water: BROWN, rough: 0.9, wind: 0.1, foam: 1.0, life: 20.0, ..k }
        }
        "braided" => {
            let slope = 0.006;
            let thr: Vec<Course> = (0..9)
                .map(|i| {
                    let q = [26.0, 14.0, 9.0, 18.0, 5.0, 3.0, 7.0, 2.0, 4.0][i];
                    let y0 = [0.0, 34.0, -30.0, -66.0, 62.0, 14.0, -48.0, 84.0, -88.0][i];
                    let p: Vec<[f32; 4]> = (0..240)
                        .map(|j| {
                            let x = (j as f32 - 120.0) * 5.0;
                            [
                                x,
                                y0 + 30.0 * g2(x / 130.0, i as f32 * 7.3, 61)
                                    + 15.0 * g2(x / 47.0, i as f32 * 3.1, 62)
                                    + 5.0 * g2(x / 19.0, i as f32 * 5.1, 63),
                                0.0,
                                q,
                            ]
                        })
                        .collect();
                    Course::new(&p, &|q, _| Hydro::new(q, 0.006, 0.12, 9.81))
                })
                .collect();
            let level = move |x: f32, _: f32| -slope * x;
            let ground = move |x: f32, y: f32| {
                let mut z = 0.42
                    + 0.30 * g2(x / 34.0, y / 13.0, 64)
                    + 0.12 * g2(x / 9.0, y / 5.0, 65)
                    + 0.05 * g2(x / 2.6, y / 1.9, 66);
                for t in &thr {
                    if let Some(a) = t.near(x, y, 60.0) {
                        let w = 1.25 * a.v.w * (1.0 + 0.25 * g2(a.s / 21.0, 1.0, 67));
                        let u = 2.0 * (a.n + 0.06 * w * g2(x / 3.0, y / 3.0, 68)).abs() / w;
                        let d = -1.3 * a.v.d * (1.0 - u.powi(2));
                        let k = 0.35;
                        let e = if u < 1.0 { d } else { 0.55 * (u - 1.0) * a.v.w * 0.09 };
                        let h = (k - (z - e).abs()).max(0.0) / k;
                        z = z.min(e) - h * h * k * 0.25;
                    }
                }
                let side = (y.abs() - 125.0 + 25.0 * g2(x / 140.0, y.signum() * 4.0, 60)).max(0.0);
                -slope * x
                    + z
                    + side * 0.03
                    + (0.0009 * side * side).min(0.75 * side) * (1.0 + 0.45 * g2(x / 210.0, y / 210.0, 59))
                    + smooth(20.0, 400.0, side) * 60.0 * rough2(x, y, 230.0, 0.85, 1.0, 58)
            };
            let st = Stuff {
                bank: 0.7,
                mid: 0.045,
                big: (0.45, 0.06),
                green: 0.0,
                weed: 0.0,
                sand: V(0.33, 0.32, 0.30),
                dark: V(0.24, 0.235, 0.225),
                rocks: vec![
                    ("granite", 0.7, 0.8),
                    ("gneiss", 1.0, 0.75),
                    ("veined greywacke", 1.0, 0.8),
                    ("vein quartz", 0.2, 0.85),
                    ("garnet schist", 0.5, 0.6),
                    ("slate", 0.4, 0.6),
                ],
                ..stuff()
            };
            let s = free(st, 61, dull(30.0, 0.006), false, Box::new(level), Box::new(ground));
            Kind {
                s,
                water: FLOUR,
                foam: 0.8,
                rough: 0.8,
                far: 5000.0,
                spots: vec![
                    ("bank", at(s, -9.0, 9.0, 1.6), at(s, 14.0, 1.0, 0.0), 62.0, (6.0, 4.0), 0.075),
                    ("over", V(-150.0, -75.0, 55.0), V(20.0, 10.0, 0.0), 58.0, (0.0, 0.0), 0.45),
                    ("hand", at(s, 0.0, 2.5, 0.5), at(s, 0.5, 2.1, 0.0), 50.0, (0.4, 2.2), 0.012),
                ],
                light: (150.0, 32.0, 0.06, 0.3),
                paint: Some(Box::new(|x, y, fp, g| {
                    let side = smooth(150.0, 210.0, y.abs() + 30.0 * g2(x / 70.0, y / 70.0, 69));
                    let c = V(0.10, 0.105, 0.045);
                    if side > 0.0 {
                        g.c = mix(g.c, c, side * 0.8);
                        wood(
                            x,
                            y,
                            fp,
                            side * smooth(-0.2, 0.3, g2(x / 90.0, y / 90.0, 70)),
                            V(0.022, 0.034, 0.015),
                            V(0.040, 0.055, 0.022),
                            11.0,
                            g,
                        );
                    }
                })),
                ..k
            }
        }
        "peat" => {
            let c = line(300.0, 5.6, a.f("q", 2.0), 0.012, 1.7, 0, 51);
            let st = Stuff {
                bank: 0.55,
                bar: 0.6,
                mid: 0.07,
                big: (0.9, 0.12),
                steps: (0.6, 2.2),
                sand: V(0.17, 0.125, 0.08),
                dark: V(0.075, 0.05, 0.03),
                turf: V(0.105, 0.088, 0.036),
                hills: 0.6,
                moss: 0.4,
                lichen: 0.3,
                rocks: vec![
                    ("granite", 1.0, 0.7),
                    ("gneiss", 0.6, 0.7),
                    ("garnet schist", 0.5, 0.6),
                    ("vein quartz", 0.12, 0.8),
                ],
                ..stuff()
            };
            let s = held(c.0, vec![], st, 0.16, 9.81, 51, 3.0, roll(5.0, 90.0, 8), 0.0);
            Kind { s, water: PEAT, foam: 1.2, life: 9.0, light: (130.0, 40.0, 0.15, 0.9), ..k }
        }
        "dry" => {
            let c = line(420.0, 14.0, 12.0, 0.004, 1.5, 0, 71);
            let st = Stuff {
                bank: 1.5,
                bar: 0.9,
                mid: 0.03,
                big: (0.6, 0.05),
                sand: V(0.42, 0.32, 0.21),
                dark: V(0.31, 0.225, 0.145),
                green: 0.0,
                hills: 1.2,
                weed: 0.0,
                rocks: vec![
                    ("sandstone", 1.0, 0.75),
                    ("red sandstone", 0.8, 0.75),
                    ("limestone", 0.5, 0.8),
                    ("basalt", 0.4, 0.7),
                ],
                ..stuff()
            };
            let s = held(c.0, vec![], st, 0.1, 9.81, 71, 3.0, roll(5.0, 70.0, 9), -9.0);
            let pl = Plates::new(40.0, 0.34, 5);
            Kind {
                s,
                light: (110.0, 33.0, 0.2, 0.1),
                paint: Some(Box::new(move |x, y, fp, g| {
                    let z = s.base(x, y) - s.level(x, y) - 9.0;
                    let mud = smooth(-0.10, -0.32, z + 0.12 * g2(x / 2.3, y / 2.3, 72));
                    if mud > 0.0 {
                        let (h, cr, _, id) = crate::soil::curl(&pl, x, y, 0.014, 0.05, 0.016, fp, 73);
                        g.z += mud * h;
                        g.c = mix(
                            g.c,
                            V(0.36, 0.29, 0.205) * (0.92 + 0.16 * bit(id, 5)) * (1.0 - 0.75 * cr),
                            mud,
                        );
                    }
                })),
                ..k
            }
        }
        "frozen" => {
            let c = line(500.0, 22.0, 28.0, 0.0022, 1.4, 0, 81);
            let st = Stuff {
                bank: 1.0,
                bar: 0.8,
                mid: 0.05,
                big: (0.8, 0.05),
                green: 0.4,
                turf: V(0.12, 0.10, 0.06),
                ..stuff()
            };
            let s = held(c.0, vec![], st, 0.1, 9.81, 81, 3.0, roll(4.0, 80.0, 10), 0.0);
            let over = move |x: f32, y: f32, fp: f32, _d: f32, g: &mut G| {
                let Some(b) = s.c.near(x, y, 60.0) else { return };
                let u = (2.0 * b.n / b.v.w).abs();
                let edge = 0.60
                    + 0.24 * g2(b.s / 13.0, b.n.signum() * 3.0, 82)
                    + 0.10 * g2(x / 3.0, y / 3.0, 83)
                    + 0.03 * g2(x / 0.7, y / 0.7, 84);
                let lv = s.level(x, y);
                let mut on = smooth(edge - 0.004 - fp * 0.1, edge + 0.004 + fp * 0.1, u);
                let mut snow = smooth(0.0, 0.16, u - edge + 0.05 * g2(x / 1.1, y / 1.1, 85));
                let mut top = 0.05 + 0.10 * snow + 0.03 * snow * rough2(x, y, 1.3, 0.7, fp, 86);
                if on < 1.0 {
                    let sp = 1.0 * now();
                    let (p, q) = (b.s - sp, b.n);
                    let c = cell2(
                        p / 2.1 + 0.35 * g2(p / 1.9, q / 1.9, 87),
                        q / 2.1 + 0.35 * g2(p / 1.9, q / 1.9 + 5.0, 87),
                        88,
                        0.95,
                    );
                    let r = 0.10 + 0.34 * bit(c.id, 3);
                    if bit(c.id, 4) < 0.5 && u < edge - 0.05 {
                        let e = smooth(r + 0.6 * fp, r - 0.02 - 0.6 * fp, c.d1);
                        if e > on {
                            on = e;
                            let rim = smooth(r - 0.10, r - 0.02, c.d1);
                            snow = 0.55 + 0.45 * rim;
                            top = 0.05 + 0.07 * rim + 0.02 * rough2(x, y, 0.5, 0.7, fp, 89);
                        }
                    }
                }
                if on > 0.02 {
                    g.way = if on > 0.5 { 1 } else { 0 };
                    g.z = lv + top * on - 0.02 * (1.0 - on);
                    if g.way == 0 {
                        return;
                    }
                    g.c = V(0.94 * snow.min(1.0), 0.0, 2e-4);
                    g.a = 0.5 * rough2(x, y, 0.3, 0.5, fp, 90);
                    g.q = 0.55;
                }
            };
            Kind {
                s,
                water: Record { silt: 0.4, chl: 0.1, cdom: 0.15, ..CLEAR },
                light: (100.0, 13.0, 0.10, 0.2),
                over: Some(Box::new(over)),
                ice: Some(ICE),
                foam: 0.7,
                paint: Some(Box::new(move |x, y, fp, g| {
                    let up = s.base(x, y) - s.level(x, y);
                    let k = smooth(0.0, 0.16, up + 0.06 * g2(x / 0.8, y / 0.8, 91));
                    g.c = mix(g.c, V(0.84, 0.86, 0.89), k);
                    g.z += k * (0.22 + 0.10 * rough2(x, y, 2.2, 0.8, fp, 92)) * smooth(0.0, 0.5, up);
                    g.a = 1.0;
                })),
                weather: Weather { rime: 0.9, ..DRY },
                ..k
            }
        }
        "lake" | "tarn" | "salt" | "crater" | "pond" | "bog" => lake(name, a, k),
        "plunge" | "curtain" | "cascade" | "stepped" => falls(name, a, k),
        "titan" | "mars" | "hot" | "canyon" | "delta" | "marsh" => worlds(name, a, k),
        _ => unreachable!("every water in the river site table has a design: {name}"),
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn falling_water_is_followed_from_the_lip() {
        let d = Drop { x: 0.0, y: 0.0, half: 6.0, z1: 20.0, z0: 0.0, u: 1.6, q: 1.0, g: 9.81 };
        let open = |f: f32| {
            let mut n = 0;
            let mut on = 0;
            for i in 0..400 {
                let y = (i % 40) as f32 * 0.25 - 5.0;
                let t = (i / 40) as f32 * 0.37;
                let x = d.u * (2.0 * f / d.g).sqrt();
                let mut m = 0.0f32;
                for k in -8..9 {
                    m = m.max(d.at(V(x + k as f32 * 0.1, y, 20.0 - f), t, &|_| 0.0).0);
                }
                n += 1;
                if m > 2.0 {
                    on += 1;
                }
            }
            on as f32 / n as f32
        };
        assert!(open(1.0) > 0.85, "{}", open(1.0));
        assert!(open(16.0) < 0.8 * open(1.0), "{} {}", open(16.0), open(1.0));
        let mut same = 0.0;
        let mut other = 0.0;
        for i in 0..200 {
            let y = i as f32 * 0.05 - 5.0;
            let at = |f: f32, t: f32| {
                let mut m = 0.0f32;
                for k in -8..9 {
                    m = m.max(
                        d.at(V(d.u * (2.0 * f / d.g).sqrt() + k as f32 * 0.1, y, 20.0 - f), t, &|_| 0.0).0,
                    );
                }
                m
            };
            let (f0, f1) = (5.0f32, 6.0f32);
            let dt = (2.0 * f1 / 9.81).sqrt() - (2.0 * f0 / 9.81).sqrt();
            same += (at(f0, 3.0) - at(f1, 3.0 + dt)).abs();
            other += (at(f0, 3.0) - at(f1, 3.0)).abs();
        }
        assert!(same < 0.6 * other, "{same} {other}");
    }
    #[test]
    fn weaker_pull_makes_a_slower_wider_stream() {
        let e = Hydro::new(40.0, 0.0022, 0.12, 9.81);
        let t = Hydro::new(40.0, 0.0022, 0.12, 1.352);
        assert!(t.w / e.w > 1.4 && t.w / e.w < 1.8);
        assert!(t.moves(0.75) > e.moves(1.65));
    }
}
#[cfg(test)]
mod milky {
    use super::*;
    #[test]
    fn bubbles_never_darken_water() {
        for r in [FLOUR, CLEAR, BROWN, PEAT, crate::planet_water::METHANE] {
            let o = r.optics(5778.0);
            let a = o.bubbles(0.0);
            for d in [0.1, 0.3, 0.6, 1.0] {
                let b = o.bubbles(d);
                println!("{} {d} {a:?} {b:?}", r.name);
                assert!(
                    b.iter().zip(&a).all(|(b, a)| b.is_finite() && *b > 0.7 * a),
                    "{} {d}: {a:?} {b:?}",
                    r.name
                );
            }
        }
    }
}

#[path = "lakes.rs"]
mod lakes;
use lakes::lake;
#[path = "falls.rs"]
mod falls;
use falls::falls;
pub use falls::Drop;
#[path = "worlds.rs"]
mod worlds;
use worlds::worlds;
#[path = "delta.rs"]
mod delta;
use delta::delta;
