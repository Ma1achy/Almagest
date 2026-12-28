use super::*;

pub(super) fn worlds(name: &str, a: &Args, k: Kind) -> Kind {
    match name {
        "titan" => {
            let (p, l) = line(900.0, 30.0, 40.0, 0.0022, 1.5, 0, 161);
            let st = Stuff {
                bank: 1.0,
                bar: 1.0,
                mid: 0.075,
                big: (0.7, 0.10),
                green: 0.0,
                weed: 0.0,
                sand: V(0.200, 0.120, 0.052),
                dark: V(0.100, 0.060, 0.026),
                hills: 1.6,
                rocks: vec![("tholin ice", 1.0, 0.92), ("tholin ice", 0.6, 0.8), ("water ice", 0.05, 0.9)],
                ..stuff()
            };
            let s = held(p, l, st, 0.12, 1.352, 161, 3.0, roll(14.0, 160.0, 12), a.f("stage", 0.0));
            Kind {
                s,
                water: crate::planet_water::METHANE,
                liquid: (1.352, 3.3e-5 / 1.0),
                rough: 0.55,
                foam: 0.35,
                life: 0.8,
                far: 3000.0,
                stain: V(0.46, 0.52, 0.70),
                weather: Weather { dust: 0.5, dust_c: V(0.15, 0.105, 0.062), ..DRY },
                heaven: Some(Box::new(|a| {
                    let e = V(0.050, 0.037, 0.019);
                    Heaven::other(
                        a.f("az", 120.0),
                        a.f("el", 38.0),
                        e,
                        Dome::Dusty {
                            top: V(0.150, 0.108, 0.056),
                            low: V(0.112, 0.078, 0.039),
                            glow: V(0.03, 0.021, 0.011),
                            haze: 0.00035,
                            hue: V(0.8, 1.0, 1.5),
                        },
                        0.05,
                    )
                })),
                paint: Some(Box::new(|_, _, _, g| {
                    g.c = g.c * V(0.55, 0.62, 0.80);
                })),
                ..k
            }
        }
        "mars" => {
            let (p, l) = line(1500.0, 40.0, 80.0, 0.004, 1.4, 60, 171);
            let st = Stuff {
                bank: 2.6,
                bar: 1.0,
                mid: 0.045,
                big: (1.1, 0.10),
                green: 0.0,
                weed: 0.0,
                sand: V(0.330, 0.185, 0.090),
                dark: V(0.235, 0.130, 0.066),
                hills: 1.2,
                rocks: vec![
                    ("mars basalt", 1.0, 0.55),
                    ("mars mudstone", 0.7, 0.35),
                    ("mars basalt", 0.6, 0.8),
                ],
                ..stuff()
            };
            let s = held(p, l, st, 0.15, 3.71, 171, 4.0, roll(16.0, 170.0, 13), -60.0);
            Kind {
                s,
                weather: Weather { dust: 0.5, dust_c: V(0.36, 0.205, 0.10), ..DRY },
                heaven: Some(Box::new(|a| {
                    Heaven::other(
                        a.f("az", 130.0),
                        a.f("el", 24.0),
                        V(6.2, 5.3, 4.2),
                        Dome::Dusty {
                            top: V(0.42, 0.33, 0.235),
                            low: V(0.66, 0.50, 0.345),
                            glow: V(0.45, 0.50, 0.58),
                            haze: 0.00008,
                            hue: V(1.0, 1.02, 1.08),
                        },
                        0.0033,
                    )
                })),
                paint: Some(Box::new(move |x, y, fp, g| {
                    let e = s.c.near(x, y, 300.0).map_or(9.0, |a| (2.0 * a.n / a.v.w).abs());
                    let (h, c) = crate::soil::ripples(x, y, 0.75, 0.10, 0.9, fp, 172);
                    let d = smooth(0.0, 0.35, g2(x / 9.0, y / 5.0, 173) + 0.25) * smooth(1.05, 0.6, e);
                    g.z += d * h * 1.4;
                    g.c = mix(g.c, V(0.30, 0.165, 0.080) * (0.88 + 0.22 * c), 0.8 * d);
                })),
                ..k
            }
        }
        "hot" => {
            let hill = |x: f32, y: f32| {
                -(0.17 * x
                    + 0.9 * g2(x / 9.0, y / 14.0, 181)
                    + 0.42 * g2(x / 3.4, y / 4.4, 182)
                    + 0.16 * g2(x / 1.3, y / 1.5, 183)
                    + 0.05 * g2(x / 0.45, y / 0.45, 184))
            };
            let step = 0.42f32;
            let part = move |x: f32, y: f32| {
                let q = hill(x, y) / step;
                let f = q.floor();
                (f, q - f)
            };
            let level = move |x: f32, y: f32| {
                let (f, t) = part(x, y);
                f * step + if t < 0.0 { 0.0 } else { 0.0 }
            };
            let ground = move |x: f32, y: f32| {
                let (f, t) = part(x, y);
                let grain = 0.010 * g2(x / 0.11, y / 0.11, 185) + 0.004 * g2(x / 0.035, y / 0.035, 186);
                let wall = 0.27;
                f * step
                    + if t > 1.0 - wall {
                        let u = (t - 1.0 + wall) / wall;
                        -0.02 + (step + 0.035) * smooth(0.0, 0.9, u) + 0.013 * smooth(0.9, 1.0, u)
                    } else if t < 0.06 {
                        0.028 * smooth(0.06, 0.02, t) - 0.0 + 0.0
                    } else {
                        let u = (t - 0.06) / (0.94 - wall);
                        -0.26 * smooth(0.0, 0.25, u) * smooth(1.0, 0.7, u) - 0.02
                    }
                    + grain
            };
            let st = Stuff {
                bank: 0.05,
                mid: 0.002,
                big: (0.0, 0.0),
                green: 0.0,
                weed: 0.0,
                sand: V(0.66, 0.62, 0.55),
                dark: V(0.55, 0.49, 0.41),
                ..stuff()
            };
            let s = free(st, 181, dull(0.4, 0.1), true, Box::new(level), Box::new(ground));
            let e = V(8.5, -1.5, s.base(8.5, -1.5).max(s.level(8.5, -1.5)) + 1.6);
            Kind {
                s,
                water: Record { chalk: 5.0, cdom: 0.0, chl: 0.0, silt: 0.0, ..crate::planet_water::LAKE },
                wind: 0.05,
                foam: 0.0,
                light: (0.0, 0.0, 0.12, 0.3),
                heaven: Some(Box::new(|a| sky(a, a.f("sunaz", 75.0), a.f("sunel", 36.0), 0.12, 0.3))),
                spots: vec![
                    ("bank", e, V(-3.0, 1.0, s.level(-3.0, 1.0)), 62.0, (2.0, 0.0), 0.05),
                    (
                        "hand",
                        V(3.0, 0.0, s.level(3.0, 0.0) + 0.7),
                        V(2.0, 0.4, s.level(2.0, 0.4)),
                        52.0,
                        (2.0, 0.2),
                        0.012,
                    ),
                ],
                paint: Some(Box::new(move |x, y, fp, g| {
                    let (_, t) = part(x, y);
                    let warm = 0.5 + 0.9 * g2(x / 6.0, y / 9.0, 187) + 0.4 * g2(x / 1.7, y / 2.6, 188);
                    let lime = V(0.70, 0.675, 0.62);
                    let mats = mix(V(0.50, 0.30, 0.11), V(0.34, 0.165, 0.065), sat(warm));
                    let run = smooth(0.80, 0.98, t);
                    let drip = 0.5
                        + 0.35 * g2((y + 0.4 * x) / 0.11 + 0.8 * g2(x / 0.3, y / 0.3, 191), x / 0.9, 189)
                        + 0.25 * g2(y / 0.035, x / 0.5, 192);
                    let m = smooth(0.25, 0.8, warm + 0.4 * drip * run) * (0.25 + 0.6 * run);
                    g.c = mix(lime * (1.0 + 0.10 * g2(x / 0.3, y / 0.3, 190)), mats, m)
                        * (1.0 - 0.10 * drip * run);
                    g.a = 0.8;
                    g.z += 0.012 * run * drip * smooth(0.03, 0.01, fp);
                })),
                ..k
            }
        }
        "canyon" => {
            let (p, l) = line(6000.0, 52.0, 170.0, 0.0012, 2.6, 0, 191);
            let c2 = Course::new(&p, &|q, s| Hydro::new(q, s, 0.2, 9.81));
            let bed = |h: f32| {
                let mut z = 0.0f32;
                let mut run = 0.0f32;
                for i in 0..14 {
                    let q = hash(i, 1, 1, 192);
                    let th = 9.0 + 34.0 * bit(q, 1);
                    let hard = bit(q, 2) > 0.45;
                    let w = th * if hard { 0.10 } else { 1.15 };
                    if h < run + w {
                        return z + th * (h - run) / w;
                    }
                    run += w;
                    z += th;
                }
                z + 0.02 * (h - run)
            };
            let land: F2 = Box::new(move |x, y| {
                let Some(a) = c2.near(x, y, 2600.0) else { return 300.0 };
                let e = (a.n.abs() - 0.5 * a.v.w - 14.0
                    + 22.0 * g2(x / 90.0, y / 90.0, 193)
                    + 9.0 * g2(x / 26.0, y / 26.0, 194)
                    + 60.0 * (g2(x / 310.0, y / 310.0, 195)).min(0.0))
                .max(0.0);
                a.v.z
                    + bed(e)
                    + 0.03 * e.min(30.0)
                    + 0.7 * rough2(x, y, 9.0, 0.7, 0.3, 196) * smooth(0.0, 6.0, e)
            });
            let st = Stuff {
                bank: 2.2,
                bar: 0.8,
                mid: 0.07,
                big: (1.8, 0.14),
                green: 0.25,
                turf: V(0.13, 0.13, 0.055),
                sand: V(0.42, 0.28, 0.175),
                dark: V(0.30, 0.185, 0.11),
                hills: 0.4,
                rocks: vec![
                    ("red sandstone", 1.0, 0.6),
                    ("sandstone", 0.7, 0.6),
                    ("limestone", 0.4, 0.7),
                    ("basalt", 0.3, 0.75),
                ],
                ..stuff()
            };
            let s = held(p, l, st, 0.2, 9.81, 191, 1.6, land, 0.0);
            Kind {
                s,
                water: Record { silt: 9.0, chl: 2.5, cdom: 0.3, ..crate::planet_water::RIVER },
                rough: 0.9,
                far: 5000.0,
                life: 5.0,
                light: (62.0, 36.0, 0.08, 0.15),
                paint: Some(Box::new(move |x, y, fp, g| {
                    let Some(a) = s.c.near(x, y, 2600.0) else { return };
                    let up = g.z - a.v.z;
                    let k = smooth(4.0, 9.0, up);
                    if k > 0.0 {
                        let t = up + 1.3 * g2(x / 40.0, y / 40.0, 197);
                        let q = cell2(t / 7.5, 0.5, 198, 0.9);
                        let q2 = cell2(t / 1.6, 0.5, 199, 0.9);
                        let c = mix(
                            V(0.40, 0.215, 0.125),
                            mix(V(0.52, 0.37, 0.25), V(0.30, 0.125, 0.075), bit(q.id, 4)),
                            bit(q.id, 3),
                        ) * (0.82 + 0.3 * bit(q2.id, 3));
                        let stain = 1.0
                            - 0.35
                                * smooth(
                                    0.2,
                                    0.7,
                                    g2((x + y) / 3.0, (x - y) / 3.0, 200) + 0.4 * g2(x / 0.9, y / 0.9, 201),
                                );
                        g.c = mix(g.c, c * stain, k);
                        g.z += k * 0.5 * rough2(x, y, 3.5, 0.6, fp, 202);
                    }
                })),
                ..k
            }
        }
        "delta" => delta(a, k),
        "marsh" => {
            let f = |x: f32, y: f32| {
                let (u, v) = (
                    x + 14.0 * g2(x / 45.0, y / 45.0, 211) + 5.0 * g2(x / 16.0, y / 16.0, 212),
                    y + 14.0 * g2(x / 45.0, y / 45.0, 213) + 5.0 * g2(x / 16.0, y / 16.0, 214),
                );
                let a = g2(u / 60.0, v / 38.0, 215).abs() * 60.0;
                let b = g2(u / 23.0, v / 19.0, 216).abs() * 23.0 + 1.5;
                let e = (a / 5.5).min(b / 2.0);
                0.32 + 0.08 * g2(x / 7.0, y / 7.0, 217) - 1.7 * (1.0 - smooth(0.0, 1.35, e))
                    + 0.05 * (-((e - 1.7) / 0.5).powi(2)).exp()
            };
            let st = Stuff {
                bank: 0.35,
                mid: 0.002,
                big: (0.0, 0.0),
                sand: V(0.150, 0.125, 0.090),
                dark: V(0.085, 0.068, 0.046),
                turf: V(0.120, 0.128, 0.046),
                green: 1.0,
                weed: 0.0,
                ..stuff()
            };
            let s = free(st, 211, dull(3.0, 0.0002), false, Box::new(|_, _| 0.0), Box::new(f));
            let mut x = 0.0f32;
            while f(x, 0.0) < 0.3 || f(x + 3.0, 0.0) > -0.6 {
                x += 0.25;
                if x > 200.0 {
                    break;
                }
            }
            Kind {
                s,
                water: Record { silt: 26.0, chl: 3.0, cdom: 0.9, ..crate::planet_water::RIVER },
                rough: 0.35,
                wind: 0.35,
                paws: 1.0,
                foam: 0.3,
                life: 12.0,
                light: (120.0, 17.0, 0.18, 0.3),
                spots: vec![
                    ("bank", V(x, 0.0, f(x, 0.0) + 1.9), V(x + 9.0, 3.0, 0.2), 62.0, (x + 5.0, 0.0), 0.05),
                    ("over", V(x - 60.0, -60.0, 60.0), V(x + 20.0, 20.0, 0.0), 60.0, (x, 0.0), 0.4),
                ],
                ..k
            }
        }
        _ => k,
    }
}
