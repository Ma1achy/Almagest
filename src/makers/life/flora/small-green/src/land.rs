use crate::{
    body::tube,
    coat::*,
    geometry::*,
    law::*,
    light::Sky,
    mesh::{Mat, Mesh, Scene, B5},
    scenes::*,
    shoot::{self, SCREW},
    skin::*,
    stone::{Heap, Stone},
    trace::*,
};
fn strew_stones(
    seed: u64,
    n: usize,
    r: (f32, f32),
    z: &dyn Fn(f32, f32) -> f32,
    clear: &dyn Fn(f32, f32) -> bool,
    reach: f32,
) -> Vec<Stone> {
    let mut g = Rng::new(seed, 40);
    (0..n)
        .filter_map(|i| {
            let (x, y) = (g.r(-reach, reach), g.r(-reach, reach));
            let s = r.0 * (r.1 / r.0).powf(g.u().powi(3));
            let t = g.r(0.5, 0.8);
            if !clear(x, y) {
                return None;
            }
            Some(Stone::new(seed * 1000 + i as u64, V(x, y, z(x, y) + s * 0.12), V(s, s * g.r(0.6, 1.0), s * t), g.r(0.15, 0.5)))
        })
        .collect()
}
pub fn desert(o: &Opt, w: usize, h: usize) -> View {
    let mut sc = Scene::default();
    let pal = Pal::new(&mut sc);
    let life = o.f("life", 1.0) > 0.0;
    let ks = earth();
    let wash = |x: f32, y: f32| -> f32 {
        let c = x - 380.0 - 0.42 * y - 260.0 * noise(V(x * 0.0004, y * 0.0011, 3.0));
        (c / 260.0).abs()
    };
    let z = move |x: f32, y: f32| -> f32 {
        let q = V(x, y, 0.0);
        let far = (x * x + y * y).sqrt();
        34.0 * noise(q * 0.0019)
            + 10.0 * noise(q * 0.0062)
            + 420.0 * noise(q * 0.00012 + V(5.0, 0.0, 0.0)) * smooth(1500.0, 9000.0, far)
            - 42.0 * smooth(1.25, 0.5, wash(x, y))
            + 2.2 * noise(V(x * 0.05, y * 0.018, 2.0)) * smooth(1.1, 0.4, wash(x, y))
    };
    let ledge = |p: V| -> f32 {
        let q = V(p.0, p.1, 0.0) * 0.00042;
        let e = (p.1 - 2300.0 + 0.25 * p.0 + 700.0 * noise(q * 1.5) + 240.0 * noise(q * 5.0)) * 0.7;
        let n = (p.2 / 95.0 + 0.5 * noise(V(p.0, p.1, 0.0) * 0.0012)).floor();
        let back = n * 210.0 * (0.4 + hu(n as i32, 1, 1, 3));
        let top = p.2 - 330.0 - 80.0 * noise(q * 2.0);
        ((-e + back + 26.0 * fbm(p * 0.006, 3)) * 0.8).max(top) * 0.8
    };
    let butte = |p: V| -> f32 {
        let mut d = 1e9f32;
        for (x, y, r, t) in
            [(-9.0e6f32, 3.4e7f32, 2.2e6f32, 3.6e6f32), (4.5e6, 3.9e7, 3.6e6, 4.1e6), (1.3e7, 3.2e7, 1.1e6, 3.3e6)]
        {
            let q = ((p.0 - x).powi(2) + (p.1 - y).powi(2)).sqrt()
                * (1.0
                    + 0.22 * noise(V((p.0 - x) / r, (p.1 - y) / r, 1.0) * 1.7)
                    + 0.05 * noise(V((p.0 - x) / r, (p.1 - y) / r, p.2 / t * 0.4) * 9.0));
            let k = p.2 / t;
            let wall = if k > 0.55 { r } else { r + (0.55 - k) * t * 1.35 };
            d = d.min((q - wall).max(p.2 - t) * 0.6)
        }
        d
    };
    let st = Heap::new(
        strew_stones(5, 260, (7.0, 95.0), &z, &|x, y| x * x + (y + 700.0).powi(2) > 9e4 && wash(x, y) > 0.2, 3400.0),
        260.0,
    );
    let f = |p: V| -> f32 {
        let g = (p.2 - if p.1 < 2e5 { z(p.0, p.1) } else { 0.0 }) * 0.85;
        let g = if p.1 > 1500.0 && p.1 < 6000.0 && p.2 < 900.0 { g.min(ledge(p)) } else { g };
        let g = if p.1.abs() < 4500.0 && p.0.abs() < 4500.0 {
            if g < 200.0 {
                g.min(st.dist(p, 130.0))
            } else {
                g - 70.0
            }
        } else {
            g
        };
        if p.1 > 1e6 {
            g.min(butte(p))
        } else {
            g
        }
    };
    let eye = V(o.f("ex", -60.0), o.f("ey", -1050.0), z(-60.0, -1050.0) + o.f("up", 330.0));
    let to = V(o.f("tx", -40.0), 100.0, o.f("tz", 30.0));
    let cam = Cam { eye, to, lens_mm: o.f("lens", 26.0), stop: o.f("stop", 16.0), sharp: V(-60.0, -350.0, 0.0), roll: 0.0 };
    let here = |p: V, n: V| -> Here {
        let q = fbm(p * 0.0021, 4);
        let run = smooth(1.35, 0.75, wash(p.0, p.1));
        let ground = p.2 - z(p.0, p.1) < 14.0 || p.1 > 2e5;
        let shade = pit(&f, p, n, 90.0);
        Here {
            wet: (0.10 + 0.07 * shade + 0.05 * q + if ground { 0.0 } else { 0.06 }).max(0.03),
            light: (1.15 - 0.55 * shade).max(0.05),
            ph: 7.9,
            food: 0.25,
            salt: 0.0,
            drown: 0.0,
            blow: (0.10 + 0.9 * run + 0.25 * q).clamp(0.0, 1.0),
            wall: (1.0 - n.2).max(0.0),
            cold: -3.0,
            soil: if ground { 1.0 } else { 0.0 },
            bare: Time::years(-o.f("age", 160.0) as f64),
        }
    };
    let r = 3600.0;
    let patch = Patch::new(&ks, 51, V(-r, -1500.0, -400.0), V(r, r * 1.2, 700.0), Time::years(0.0), &f, &here);
    let ground = |p: V, n: V, px: f32| -> Dab {
        if p.1 > 1e6 {
            return Dab { h: 0.0, mat: pal.soil, a: [0.85 + 0.25 * noise(V(0.0, 0.0, p.2 * 2e-6)), 0.10, 0.0, 0.0] };
        }
        let g = plates(p, 1.1, 4);
        let zz = (g.2 & 255) as f32 / 255.0;
        let soil = p.2 - z(p.0, p.1) < 9.0 && n.2 > 0.6;
        let k = smooth(1.0, 2.6, 1.1 / px);
        if soil {
            let big = plates(p, 4.5, 6);
            let grit = if (big.2 & 255) < 26 { smooth(0.42, 0.2, big.1) } else { 0.0 };
            Dab {
                h: 1.1 * fbm(p * 0.09, 4) + 0.45 * k * (0.6 - g.1) + 1.6 * grit * smooth(1.0, 3.0, 4.5 / px),
                mat: pal.soil,
                a: [
                    0.88 + 0.22 * k * (zz - 0.5) + 0.15 * fbm(p * 0.004, 3) - 0.4 * grit,
                    0.06 + 0.25 * grit * zz + 0.10 * k * zz,
                    0.0,
                    0.0,
                ],
            }
        } else {
            let bed = noise(V(p.0 * 0.0012, p.1 * 0.0012, p.2 * 0.09));
            Dab {
                h: 1.8 * fbm(p * 0.05, 4) + 0.9 * bed + 0.3 * k * (0.6 - g.1),
                mat: pal.soil,
                a: [
                    0.72 + 0.22 * bed + 0.15 * fbm(p * 0.01, 3),
                    0.10 + 0.10 * k * zz + 0.35 * smooth(0.1, 0.4, fbm(p * 0.006 + V(3.0, 0.0, 0.0), 3)),
                    0.0,
                    0.0,
                ],
            }
        }
    };
    let c = Coated { f: &f, ks: &ks, patch: &patch, ground: &ground, wet: 0.1, pal: &pal, life, here: &here };
    let lens = Lens::new(&cam, h as f32 / w as f32);
    let skin = seen(&lens, w, o.f("step", 1.0), 9e7, 0.85, &f, &|p, n, px| c.dab(p, n, px));
    if life {
        let mut g = Grow { sc: &mut sc, pal: &pal, lens: &lens, w, f: &f, near: &skin, wet: 0.15, seed: 12 };
        let n = g.moss(&SCREW, 1.6, 2200.0, &|p| c.top(Form::Turf, p));
        println!("{n} screw moss shoots")
    }
    let grass: Vec<u32> = (0..5)
        .map(|i| {
            let mut g = Rng::new(i, 41);
            let mut m = Mesh::default();
            for _ in 0..70 {
                let (a, l) = (g.r(0.0, TAU), g.r(120.0, 260.0));
                let b = g.r(0.1, 0.55);
                let foot = V(g.g() * 14.0, g.g() * 14.0, -4.0);
                let dry = g.r(0.3, 1.2);
                tube(
                    &mut m,
                    9,
                    6,
                    pal.wood,
                    |t| foot + V(a.cos(), a.sin(), 0.0) * (l * b * t * t) + V(0.0, 0.0, l * t * (1.0 - 0.35 * b * t)),
                    |t, _| 0.75 * (1.0 - 0.85 * t),
                    |_, _, _| [0.35 * dry, 0.0, 0.12, 0.1],
                )
            }
            sc.add(m)
        })
        .collect();
    let mut g = Rng::new(3, 42);
    for _ in 0..90 {
        let (x, y) = (g.r(-3500.0, 3500.0), g.r(-300.0, 5200.0));
        if wash(x, y) < 1.4 || x * x + (y + 500.0).powi(2) < 3e5 || g.u() > 0.75 {
            continue;
        }
        let k = grass[(g.n() % 5) as usize];
        sc.put(k, M::stand(V(x, y, z(x, y)), UP, g.r(0.0, TAU), g.r(0.6, 1.3)), g.r(0.7, 1.3))
    }
    sc.once(skin, M::ID);
    let back = whole(&f, V(-7000.0, -3500.0, -700.0), V(7000.0, 7000.0, 900.0), 200, 40.0, pal.soil, [0.8, 0.1, 0.0, 0.0]);
    sc.once(back, M::ID);
    let mut sky = Sky::new(o.f("sunel", 11.0), o.f("sunaz", 285.0), 0.07, o.f("cloudy", 0.0), 1.0);
    sky.mist = 0.0;
    View { sc, sky, cam, cloud: None, air: 24.0 }
}
pub fn red(melt: f32, dish: f32, drift: f32) -> f32 {
    let start = smooth(0.35, 0.75, melt);
    let grow = rules::almagest_math::exp(3.4 * (melt - 0.9)).min(1.0);
    start * grow * (0.35 + 0.9 * dish) * smooth(-0.12, 0.38, drift)
}
pub fn snow(o: &Opt, w: usize, h: usize) -> View {
    let mut sc = Scene::default();
    let pal = Pal::new(&mut sc);
    let life = o.f("life", 1.0) > 0.0;
    const ALGA: B5 = [0.9, 1.15, 1.0, 0.13, 0.0];
    let sn = sc.mat(Mat::solid([0.90, 0.955, 0.945, 0.915, 0.72], 0.75).pig(0, ALGA).pig(1, SOOT).pig(2, EARTH).bump(0.16, 1.6));
    let slope = |x: f32, y: f32| -> f32 {
        let q = V(x, y, 0.0);
        0.13 * y.min(26000.0) + 900.0 * noise(q * 0.00011 + V(2.0, 7.0, 0.0)) + 260.0 * noise(q * 0.0004)
            - 700.0 * smooth(2600.0, 0.0, (x - 1500.0 - 0.35 * y - 1200.0 * noise(V(0.0, y * 0.00013, 4.0))).abs())
    };
    let cup = |x: f32, y: f32| -> f32 {
        let q = V(x * 0.0021 + 0.25 * noise(V(x, y, 0.0) * 0.002), y * 0.0015 + 0.25 * noise(V(y, x, 5.0) * 0.002), 0.0);
        let (d, _, id) = cells(q.0, q.1, 17, 0.85);
        let z = (id & 255) as f32 / 255.0;
        (d * d * (1.3 - 0.4 * z)).min(0.75)
    };
    let z = |x: f32, y: f32| slope(x, y) + 120.0 * cup(x, y) + 9.0 * fbm(V(x, y, 0.0) * 0.007, 3);
    let st = Heap::new(
        {
            let mut g = Rng::new(12, 44);
            (0..26)
                .map(|i| {
                    let (x, y) = (g.r(-9000.0, 11000.0), g.r(500.0, 19000.0));
                    let r = 260.0 * (0.7 * g.g()).exp().clamp(0.35, 5.0);
                    Stone::new(900 + i, V(x, y, slope(x, y) + r * 0.05), V(r, r * g.r(0.6, 1.0), r * g.r(0.5, 0.9)), 0.12)
                })
                .collect()
        },
        2600.0,
    );
    let peak = |p: V| -> f32 {
        let q = V(p.0, p.1, 0.0) * 1e-6;
        let hgt = -3.0e5 + (p.1 - 2.5e5).max(0.0) * 0.52 + 2.6e5 * ridge(q * 3.4 + V(1.0, 0.0, 0.0), 6) - 0.9e5
            + 1.2e4 * ridge(q * 40.0, 4);
        (p.2 - hgt.min(6.2e5 + 2.2e5 * noise(q * 5.0) + 1.2e5 * ridge(q * 11.0, 4))) * 0.42
    };
    let f = |p: V| -> f32 {
        if p.1 > 60000.0 {
            return peak(p).min((p.2 - 0.13 * 26000.0 + (p.1 - 26000.0) * 0.05) * 0.7);
        }
        let g = (p.2 - z(p.0, p.1) + (p.1 - 26000.0).max(0.0) * 0.06) * 0.62;
        (if g < 3500.0 { g.min(st.dist(p, 1300.0)) } else { g - 2200.0 }).min(if p.1 > 30000.0 {
            peak(p).max(0.5 * (90000.0 - p.1))
        } else {
            1e9
        })
    };
    let eye = V(0.0, -3800.0, z(0.0, -3800.0) + o.f("up", 1500.0));
    let to = V(o.f("tx", 900.0), 6000.0, o.f("tz", 1150.0));
    let cam = Cam { eye, to, lens_mm: o.f("lens", 28.0), stop: 11.0, sharp: V(300.0, 800.0, 200.0), roll: 0.0 };
    let season = o.f("melt", 0.92);
    let ground = |p: V, n: V, px: f32| -> Dab {
        let rocky = p.1 < 60000.0 && st.near(p).any(|s| s.dist(p) < 6.0);
        if p.1 > 60000.0 {
            let lies = smooth(0.62, 0.74, n.2 + 0.18 * fbm(p * 2e-5, 4));
            if lies > 0.5 {
                return Dab { h: 0.0, mat: sn, a: [0.0, 0.03, 0.03, 0.0] };
            }
            return Dab { h: 0.0, mat: pal.rock, a: [0.35 + 0.3 * noise(p * 1e-5), 0.55, 0.45, 0.0] };
        }
        if rocky {
            let mut d = bare(&pal, p, px, 5.0, 0.15);
            d.a[1] += 0.35;
            return d;
        }
        let q = V(p.0, p.1, 0.0);
        let c = cup(p.0, p.1);
        let drift = fbm(q * 0.00024 + V(3.0, 1.0, 0.0), 4) + 0.35 * fbm(V(p.0 * 0.0011, p.1 * 0.00032, 6.0), 3);
        let warm = season
            + 0.22 * noise(q * 0.00013)
            + 0.12 * smooth(2600.0, 400.0, st.near(p).map(|s| (p - s.at).len() - s.r.max()).fold(9e9, f32::min))
            - 0.05 * (p.1 / 26000.0);
        let red =
            if life { 1.7 * red(warm, smooth(0.40, 0.02, c), drift) * (0.75 + 0.6 * fbm(q * 0.004, 3)).max(0.0) } else { 0.0 };
        let dirt =
            0.05 + 0.18 * smooth(0.25, 0.0, c) * (0.5 + fbm(q * 0.0017, 3)).max(0.0) + 0.05 * smooth(0.5, 0.8, noise(q * 0.03));
        Dab { h: 2.6 * fbm(q * 0.035, 3) * smooth(1.0, 6.0, 40.0 / px), mat: sn, a: [red, 0.35 * dirt, dirt, 0.0] }
    };
    let lens = Lens::new(&cam, h as f32 / w as f32);
    let skin = seen(&lens, w, o.f("step", 1.0), 4e6, 0.9, &f, &ground);
    sc.once(skin, M::ID);
    let back = whole(&f, V(-16000.0, -9000.0, -4000.0), V(16000.0, 26000.0, 7000.0), 220, 130.0, sn, [0.1, 0.05, 0.05, 0.0]);
    sc.once(back, M::ID);
    let _ = shoot::CUSHION;
    View { sc, sky: Sky::new(o.f("sunel", 20.0), o.f("sunaz", 300.0), 0.05, o.f("cloudy", 0.0), 1.0), cam, cloud: None, air: 4.0 }
}
