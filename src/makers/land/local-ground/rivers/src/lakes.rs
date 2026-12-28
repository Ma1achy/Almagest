use super::*;

pub(super) fn lake(name: &str, a: &Args, k: Kind) -> Kind {
    let shore = |x: f32, y: f32, r: f32, sd: u32| {
        r * (1.0
            + 0.28 * g2(x / (0.9 * r), y / (0.9 * r), sd)
            + 0.12 * g2(x / (0.3 * r), y / (0.3 * r), sd + 1)
            + 0.05 * g2(x / (0.1 * r), y / (0.1 * r), sd + 2))
            - x.hypot(y)
    };
    match name {
        "lake" | "tarn" => {
            let r = if name == "lake" { 420.0 } else { 60.0 };
            let hill = if name == "lake" { 260.0 } else { 70.0 };
            let f = move |x: f32, y: f32| {
                let e = shore(x, y, r, 101);
                if e > 0.0 {
                    -(0.075 * e + 0.0025 * e * e).min(0.12 * r) + 0.10 * g2(x / 2.9, y / 2.9, 104)
                } else {
                    let o = -e;
                    0.075 * o.min(12.0)
                        + hill
                            * 0.8
                            * (1.0 - (-(o - 12.0).max(0.0) / (3.2 * hill)).exp())
                            * (1.0 + 0.6 * g2(x / 160.0, y / 160.0, 105)).max(0.2)
                            * smooth(0.0, 60.0, o)
                        + smooth(40.0, 500.0, o)
                            * hill
                            * (0.5
                                + 0.9 * g2(x / 420.0, y / 420.0, 106)
                                + 0.35 * rough2(x, y, 190.0, 0.9, 1.0, 107))
                            .max(0.0)
                }
            };
            let st = Stuff { bank: 0.8, mid: 0.05, big: (0.9, 0.05), weed: 0.25, ..stuff() };
            let s = free(st, 101, dull(0.5, 1e-5), true, Box::new(|_, _| 0.0), Box::new(f));
            let mut x = -r * 0.75;
            while f(x, -r * 0.2) < 0.25 {
                x -= 0.5;
            }
            let y = -r * 0.2;
            let e = at(s, x, y, 1.6);
            Kind {
                s,
                water: if name == "lake" {
                    Record { chalk: 2.2, silt: 0.6, chl: 0.2, cdom: 0.03, ..crate::planet_water::LAKE }
                } else {
                    Record { chl: 0.4, silt: 0.1, cdom: 0.8, ..crate::planet_water::LAKE }
                },
                far: 6000.0,
                wind: a.f("wind", 0.55),
                paws: 1.4,
                foam: 0.0,
                light: (170.0, 34.0, 0.10, 0.4),
                spots: vec![
                    ("bank", e, V(e.0 + 30.0, e.1 + 8.0, 0.5), 62.0, (x + 8.0, y), 0.05),
                    (
                        "low",
                        at(s, x + 3.0, y + 0.8, 0.35),
                        V(x + 30.0, y + 8.0, 1.5),
                        60.0,
                        (x + 8.0, y),
                        0.05,
                    ),
                    ("over", V(x - 60.0, y - 40.0, 90.0), V(0.0, 40.0, 0.0), 60.0, (x, y), 0.3),
                ],
                paint: Some(Box::new(move |x, y, fp, g| {
                    let o = -shore(x, y, r, 101);
                    let up = g.z;
                    let on = smooth(8.0, 30.0, o)
                        * smooth(
                            -0.35,
                            0.25,
                            g2(x / 80.0, y / 80.0, 108) + 0.3 * g2(x / 21.0, y / 21.0, 109),
                        )
                        * smooth(0.65 * hill, 0.35 * hill, up);
                    let rock = smooth(0.35 * hill, 0.8 * hill, up + 0.2 * hill * g2(x / 60.0, y / 60.0, 110));
                    g.c =
                        mix(g.c, V(0.20, 0.19, 0.175) * (1.0 + 0.4 * rough2(x, y, 40.0, 0.4, fp, 111)), rock);
                    if fp > 0.03 {
                        wood(x, y, fp, on, V(0.020, 0.032, 0.014), V(0.042, 0.058, 0.022), 12.0, g);
                    }
                })),
                ..k
            }
        }
        "salt" => {
            let f = |x: f32, y: f32| {
                let r = 0.0012 * (x + 14.0 * g2(x / 60.0, y / 60.0, 121))
                    + 0.05 * g2(x / 11.0, y / 11.0, 122)
                    + 0.012 * g2(x / 2.0, y / 2.0, 123);
                r.min(1.5)
                    + 330.0
                        * smooth(1500.0, 5000.0, x.hypot(y) + 300.0 * g2(x / 700.0, y / 700.0, 124))
                        * (0.7 + rough2(x, y, 600.0, 0.9, 2.0, 125)).max(0.0)
            };
            let st = Stuff {
                bank: 0.02,
                mid: 0.002,
                big: (0.0, 0.0),
                green: 0.0,
                weed: 0.0,
                sand: V(0.62, 0.59, 0.54),
                dark: V(0.50, 0.46, 0.40),
                ..stuff()
            };
            let s = free(st, 121, dull(0.5, 1e-5), true, Box::new(|_, _| 0.0), Box::new(f));
            let pl = Plates::new(60.0, 0.9, 6);
            Kind {
                s,
                water: Record { n: 1.38, chl: 2.0, cdom: 0.5, silt: 1.0, ..crate::planet_water::LAKE },
                far: 9000.0,
                wind: 0.10,
                foam: 0.0,
                light: (120.0, 24.0, 0.12, 0.35),
                spots: vec![
                    ("bank", V(6.0, 0.0, 1.5), V(-14.0, 5.0, 0.0), 64.0, (-4.0, 0.0), 0.06),
                    ("low", V(6.0, 0.0, 0.35), V(-4.0, 1.0, 0.05), 60.0, (0.0, 0.0), 0.05),
                ],
                paint: Some(Box::new(move |x, y, fp, g| {
                    let far = smooth(3.0, 14.0, g.z);
                    let c = V(0.76, 0.755, 0.74) * (1.0 + 0.06 * g2(x / 0.8, y / 0.8, 126));
                    let (q, _, u, _) = crate::soil::curl(&pl, x, y, 0.012, -0.045, 0.0, fp, 127);
                    let ridge = (-(u / 0.13).powi(2)).exp();
                    let _ = q;
                    g.z += 0.030
                        * ridge
                        * (0.75
                            + 0.35 * g2(x / 0.23, y / 0.23, 128)
                            + 0.25 * rough2(x, y, 0.05, 0.6, fp, 130))
                        * (1.0 - far)
                        + 0.004 * rough2(x, y, 0.03, 0.5, fp, 129);
                    g.c = mix(mix(g.c, c, 0.9), V(0.24, 0.18, 0.13), far);
                })),
                ..k
            }
        }
        "pond" | "bog" => {
            let pond = name == "pond";
            let r = if pond { 17.0 } else { 11.0 };
            let f = move |x: f32, y: f32| {
                let mut e = shore(x, y, r, 131);
                if !pond {
                    for i in 0..9 {
                        let h = hash(i, 3, 1, 132);
                        let (cx, cy) = (60.0 * (bit(h, 1) - 0.5), 70.0 * (bit(h, 2) - 0.3));
                        e = e.max(shore(x - cx, y - cy, 3.0 + 5.0 * bit(h, 3), 133 + i as u32));
                    }
                }
                let b = 0.09 * g2(x / 1.6, y / 1.6, 134);
                if e > 0.0 {
                    -(0.35 * e).min(1.3) * smooth(-0.4, 0.8, e) + 0.4 * b
                } else {
                    0.32 * (1.0 - (e * 0.8).exp()) + 0.02 * -e * (1.0 + g2(x / 20.0, y / 20.0, 135)) + b
                }
            };
            let st = Stuff {
                bank: 0.3,
                mid: 0.006,
                big: (0.0, 0.0),
                sand: V(0.10, 0.08, 0.05),
                dark: V(0.05, 0.04, 0.025),
                weed: 0.8,
                turf: if pond { V(0.07, 0.09, 0.03) } else { V(0.12, 0.10, 0.04) },
                ..stuff()
            };
            let s = free(st, 131, dull(0.5, 1e-5), true, Box::new(|_, _| 0.0), Box::new(f));
            let mut x = -4.0f32;
            while f(x, -2.0) < 0.12 {
                x -= 0.1;
            }
            let over = move |x: f32, y: f32, fp: f32, d: f32, g: &mut G| {
                if d < 0.03 {
                    return;
                }
                let zone = smooth(-0.05, 0.30, g2(x / 5.0, y / 5.0, 136) + 0.3 * g2(x / 1.7, y / 1.7, 137))
                    * smooth(1.35, 0.7, d + 0.1);
                for l in 0..3 {
                    let sz = [0.27f32, 0.17, 0.06][l];
                    if fp > sz * 0.7 {
                        continue;
                    }
                    let c = cell2(x / sz / 1.02, y / sz / 1.02, 138 + l as u32, 0.7);
                    if bit(c.id, 3) > zone * [0.9, 0.7, 0.35][l] {
                        continue;
                    }
                    let (dx, dy) = (x / sz / 1.02 - c.c.0, y / sz / 1.02 - c.c.1);
                    let q = dx.hypot(dy) / (0.30 + 0.17 * bit(c.id, 4));
                    let th = dy.atan2(dx) - 6.283 * bit(c.id, 5);
                    let th = (th + 9.4248).rem_euclid(6.2831853) - 3.14159;
                    let slit = if l < 2 { th.abs() * q < 0.13 * (0.3 + q) } else { false };
                    if q < 1.0 + 0.03 * (th * 9.0).sin() && !slit {
                        let old = bit(c.id, 6);
                        let col = mix(
                            mix(V(0.050, 0.092, 0.022), V(0.085, 0.125, 0.030), bit(c.id, 7)),
                            V(0.19, 0.13, 0.035),
                            smooth(0.86, 0.97, old),
                        );
                        let vein = 1.0 + 0.22 * smooth(0.80, 1.0, (th * 5.5).cos()) * smooth(1.0, 0.3, q);
                        let rim = smooth(0.86, 1.0, q);
                        g.way = 2;
                        g.q = 1.0;
                        g.c = mix(col * vein, V(0.10, 0.055, 0.03), 0.5 * rim);
                        g.z = 0.004 + 0.007 * rim * bit(c.id, 8) + 0.0015 * (th * 5.5).cos() * q;
                        g.a = 0.0;
                        return;
                    }
                }
            };
            Kind {
                s,
                water: if pond {
                    Record { chl: 9.0, silt: 2.0, cdom: 1.3, ..crate::planet_water::LAKE }
                } else {
                    Record { chl: 1.0, silt: 0.3, cdom: 9.0, ..crate::planet_water::LAKE }
                },
                wind: 0.10,
                paws: 1.2,
                foam: 0.0,
                light: (120.0, if pond { 40.0 } else { 9.0 }, 0.12, 0.35),
                spots: vec![
                    (
                        "bank",
                        V(x - 0.4, -2.0, f(x - 0.4, -2.0) + 1.45),
                        V(x + 9.0, 1.0, -0.4),
                        62.0,
                        (x + 5.0, 0.0),
                        0.04,
                    ),
                    ("hand", V(x + 0.9, -1.4, 0.42), V(x + 1.7, -1.0, 0.0), 52.0, (x + 1.5, -1.0), 0.01),
                ],
                over: if pond { Some(Box::new(over)) } else { None },
                ..k
            }
        }
        _ => {
            let f = move |x: f32, y: f32| {
                let r = 380.0;
                let e = shore(x, y, r, 141);
                let o = -e;
                if e > 0.0 {
                    -(0.35 * e).min(30.0)
                } else {
                    o * 0.55 * (1.0 + 0.3 * g2(x / 40.0, y / 40.0, 142))
                        + 12.0 * smooth(0.0, 60.0, o) * rough2(x, y, 90.0, 0.85, 0.5, 143)
                }
            };
            let st = Stuff {
                bank: 1.0,
                mid: 0.12,
                big: (1.6, 0.25),
                green: 0.1,
                sand: V(0.10, 0.085, 0.075),
                dark: V(0.06, 0.05, 0.045),
                rocks: vec![("basalt", 1.0, 0.05), ("scoria", 0.6, 0.0)],
                lichen: 0.3,
                ..stuff()
            };
            let s = free(st, 141, dull(0.5, 1e-5), true, Box::new(|_, _| 0.0), Box::new(f));
            let mut x = -300.0;
            while f(x, -60.0) < 0.6 {
                x -= 0.4;
            }
            let e = at(s, x, -60.0, 1.6);
            Kind {
                s,
                far: 5000.0,
                water: Record { chl: 0.05, silt: 0.02, cdom: 0.01, ..crate::planet_water::LAKE },
                wind: 0.6,
                foam: 0.0,
                light: (150.0, 48.0, 0.05, 0.2),
                spots: vec![
                    ("bank", e, V(e.0 + 40.0, -30.0, -2.0), 62.0, (x + 6.0, -60.0), 0.05),
                    ("over", V(-700.0, -300.0, 330.0), V(0.0, 0.0, 0.0), 60.0, (0.0, 0.0), 1.0),
                ],
                ..k
            }
        }
    }
}
