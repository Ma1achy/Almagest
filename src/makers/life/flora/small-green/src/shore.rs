use crate::{
    coat::{self, *},
    geometry::*,
    law::{Kind, *},
    light::Sky,
    mesh::{Mesh, Scene, Vert},
    scenes::*,
    skin::*,
    trace::*,
    weed::{self, *},
};
pub fn sea_salt(z_m: f32, w: f32) -> f32 {
    (1.15 - 0.10 * (z_m - 1.0).max(0.0) / (0.4 + 0.5 * w)).clamp(0.0, 1.0)
}
pub fn pool(o: &Opt, w: usize, h: usize) -> View {
    let mut sc = Scene::default();
    let pal = Pal::new(&mut sc);
    let life = o.f("life", 1.0) > 0.0;
    let ks: Vec<Kind> = earth();
    let sd = o.f("seed", 2.0);
    let level = 0.0f32;
    let t = o.f("t", 0.0);
    let f = move |p: V| -> f32 {
        let q = V(p.0, p.1, 0.0);
        let r = ((p.0 / 620.0).powi(2) + (p.1 / 430.0).powi(2)).sqrt()
            * (1.0 + 0.30 * noise(q * 0.0030 + V(sd, 0.0, 0.0)) + 0.14 * noise(q * 0.0085 + V(sd, 5.0, 0.0)));
        let bowl = -210.0 * smooth(1.12, 0.35, r)
            + 46.0 * smooth(0.95, 1.5, r)
            + 120.0 * smooth(1.3, 2.6, r) * (0.4 + noise(q * 0.0016 + V(9.0, sd, 0.0)));
        let u = p + V(noise(q * 0.004), noise(q * 0.004 + V(4.0, 4.0, 4.0)), 0.0) * 60.0;
        let c = (u.0 * 0.92 + u.1 * 0.39, -u.0 * 0.39 + u.1 * 0.92);
        let step = |x: f32, s: f32| {
            let k = x / s;
            let i = k.floor();
            let e = k - i;
            (i, e.min(1.0 - e) * s)
        };
        let (i, e1) = step(c.0, 330.0);
        let (j, e2) = step(c.1, 210.0);
        let up = 30.0 * (hu(i as i32, j as i32, 3, 5) - 0.5);
        let crack = -26.0 * smooth(9.0, 0.0, e1.min(e2));
        let g = bowl
            + (up * smooth(0.0, 14.0, e1.min(e2)) + crack) * smooth(-0.25, 0.25, noise(q * 0.0045 + V(2.0, 8.0, 0.0)) + 0.1)
            + 16.0 * fbm(q * 0.006 + V(1.0, sd, 0.0), 4)
            + 9.0 * (ridge(V(p.0 * 0.011, p.1 * 0.011, sd), 3) - 0.6);
        (p.2 - g) * 0.75
    };
    let mut stones = vec![];
    let mut g = Rng::new(sd as u64, 9);
    for i in 0..34 {
        let a = g.r(0.0, TAU);
        let q = g.u().sqrt() * 330.0;
        let r = 14.0 * (0.8 * g.g()).exp().clamp(0.5, 3.4);
        let (x, y) = (a.cos() * q, a.sin() * q * 0.7);
        let z = land(&f, V(x, y, -140.0)).2;
        stones.push(crate::stone::Stone::new(700 + i, V(x, y, z + r * 0.25), V(r, r * g.r(0.6, 0.95), r * g.r(0.4, 0.7)), 0.85))
    }
    let st = stones.clone();
    let all = move |p: V| {
        st.iter().fold(f(p), |a, s| if (p - s.at).len() > 160.0 { a.min((p - s.at).len() - 100.0) } else { a.min(s.dist(p)) })
    };
    let to = V(o.f("ax", 10.0), o.f("ay", 40.0), o.f("az", -40.0));
    let el = o.f("el", 37.0).to_radians();
    let az = o.f("azim", -78.0).to_radians();
    let eye = to + V(az.cos() * el.cos(), az.sin() * el.cos(), el.sin()) * o.f("dist", 980.0);
    let cam = Cam { eye, to, lens_mm: o.f("lens", 30.0), stop: o.f("stop", 11.0), sharp: to + V(0.0, -40.0, 20.0), roll: 0.0 };
    let base = o.f("shore", 0.75);
    let here = |p: V, n: V| -> Here {
        let z = base + (p.2 - level) * 1e-3 * 2.2;
        let (u, s) = tide(z, 1.6, 0.5);
        let inpool = smooth(4.0, -12.0, p.2 - level);
        let q = fbm(p * 0.005, 3);
        let hid = pit(&all, p, n, 40.0);
        let deep = ((level - p.2) / 200.0).clamp(0.0, 1.0);
        Here {
            wet: mix(s, 1.0, inpool),
            drown: mix(u, 1.0, inpool),
            light: (0.95 - 0.45 * hid - 0.35 * deep - 0.35 * (1.0 - n.2).max(0.0) + 0.5 * q).clamp(0.05, 1.1),
            ph: 7.9,
            food: 0.65 + 0.2 * q,
            salt: 1.0,
            blow: (0.22
                + 0.55 * q
                + 1.0 * smooth(-105.0, -165.0, p.2 + 40.0 * fbm(p * 0.01, 3)) * smooth(0.86, 0.96, n.2)
                + 0.5 * smooth(0.1, 0.35, fbm(p * 0.011 + V(5.0, 5.0, 0.0), 3)) * inpool)
                .clamp(0.0, 1.0),
            wall: (1.0 - n.2).clamp(0.0, 1.5),
            cold: 5.0,
            soil: 0.0,
            bare: Time::years(-40.0),
        }
    };
    let r = 1500.0;
    let patch = Patch::new(&ks, 21, V(-r, -r * 0.7, -400.0), V(r, r * 1.4, 400.0), Time::years(0.0), &all, &here);
    let ground = |p: V, n: V, px: f32| {
        let sand = smooth(0.86, 0.96, n.2) * smooth(-105.0, -165.0, p.2 + 40.0 * fbm(p * 0.01, 3));
        if sand > 0.5 {
            let g = coat::plates(p, 1.6, 4);
            let z = (g.2 & 255) as f32 / 255.0;
            return Dab {
                h: 1.2 * noise(p * 0.03) + 0.5 * smooth(1.2, 3.0, 1.6 / px) * (0.6 - g.1),
                mat: pal.soil,
                a: [0.35 + 0.5 * z, 0.15 + if z > 0.86 { 1.0 } else { 0.35 * z }, 0.05, 0.9],
            };
        }
        let mut d = bare(&pal, p, px, 77.0, if p.2 < level { 0.9 } else { 0.35 * smooth(80.0, 0.0, p.2) + 0.2 });
        d.a[0] *= 0.5;
        d.a[1] += 0.35;
        d
    };
    let c = Coated { f: &all, ks: &ks, patch: &patch, ground: &ground, wet: 0.8, pal: &pal, life, here: &here };
    let lens = Lens::new(&cam, h as f32 / w as f32);
    let skin = seen(&lens, w, o.f("step", 1.0), 9000.0, 0.7, &all, &|p, n, px| c.dab(p, n, px));
    if life {
        let holds = |form: Form, p: V| patch.at(warp(p)).is_some_and(|h| ks[h.kind as usize].form == form && h.edge > 1.0);
        let named = |s: &str, p: V| patch.at(warp(p)).is_some_and(|h| ks[h.kind as usize].name == s);
        let q = 0.8 * (TAU * t / 6.0).sin();
        let sea = |p: V| weed::Water { level: level - 3.0, push: V(q + 0.4 * noise(p * 0.004), 0.3 * q, 0.0) };
        let fine = 900.0 / w as f32;
        let a =
            plant(&mut sc, &skin, &lens, &all, 62.0, 4000.0, 1, &|p, h| named("bladder-wrack", p) && unit(h) < 0.75, &|p, h| {
                weed(&BLADDER, h as u64, p, &all, sea(p), pal.wrack, &pal, 1.0)
            });
        let b = plant(&mut sc, &skin, &lens, &all, 34.0, 3000.0, 2, &|p, _| named("channel-wrack", p), &|p, h| {
            weed(&CHANNEL, h as u64, p, &all, sea(p), pal.wrack, &pal, 1.0)
        });
        let d = plant(&mut sc, &skin, &lens, &all, 30.0, 3000.0, 3, &|p, _| holds(Form::Sheet, p), &|p, h| {
            weed(&LETTUCE, h as u64, p, &all, sea(p), pal.sheet, &pal, 1.0)
        });
        let e = plant(&mut sc, &skin, &lens, &all, 11.0, 3000.0, 4, &|p, h| holds(Form::Hair, p) && unit(h) < 0.7, &|p, h| {
            weed(&GUT, h as u64, p, &all, sea(p), pal.sheet, &pal, 1.6)
        });
        println!("wrack {a}, channel wrack {b}, lettuce {d}, gut weed {e}; fine {fine}");
        let bar: Vec<u32> = (0..10)
            .map(|i| {
                let m = barnacle(i, &pal);
                sc.add(m)
            })
            .collect();
        let lim: Vec<u32> = (0..6)
            .map(|i| {
                let m = weed::shell(i, &pal);
                sc.add(m)
            })
            .collect();
        let free = |p: V| patch.at(warp(p)).is_none_or(|h| matches!(ks[h.kind as usize].form, Form::Film | Form::Tar));
        let nb = dot(&mut sc, &skin, &lens, &all, &bar, 5.0, 2500.0, 5, &|p, _, h| {
            let z = p.2;
            if z < 2.0 || !free(p) || fbm(p * 0.012, 3) < -0.02 + 0.3 * smooth(60.0, 160.0, z) {
                0.0
            } else {
                mix(2.5, 7.5, unit(h).powi(2))
            }
        });
        let nl = dot(&mut sc, &skin, &lens, &all, &lim, 95.0, 4000.0, 6, &|p, _, h| {
            if unit(h) < 0.45 && p.2 > -150.0 {
                mix(13.0, 34.0, unit(h ^ 0x5555))
            } else {
                0.0
            }
        });
        println!("{nb} barnacles, {nl} limpets")
    }
    let mut held = std::collections::HashMap::new();
    for v in skin.v.iter().step_by(97) {
        let p = land(&all, v.p);
        *held.entry(patch.at(warp(p)).map_or("bare".to_string(), |h| ks[h.kind as usize].name.clone())).or_insert(0) += 1
    }
    println!("{held:?}");
    sc.once(skin, M::ID);
    let back = whole(&all, V(-2600.0, -1800.0, -420.0), V(2600.0, 3400.0, 500.0), 170, 14.0, pal.rock, [0.2, 0.8, 0.4, 0.3]);
    sc.once(back, M::ID);
    let mut wa = Mesh::default();
    let n = 420;
    wa.wide(n, n, false, false, pal.water, |i, j| {
        let (x, y) = ((i as f32 / (n - 1) as f32 - 0.5) * 2600.0, (j as f32 / (n - 1) as f32 - 0.5) * 2200.0);
        let q = V(x, y, t * 90.0);
        let k = o.f("ripple", 1.0);
        (
            V(x, y, level + k * (0.55 * noise(q * 0.014) + 0.22 * noise(q * 0.045 + V(3.0, 1.0, 0.0)) + 0.08 * noise(q * 0.13))),
            [0.0; 4],
        )
    });
    if wa.t.first().is_some() {
        let t = wa.t[0].map(|i| wa.v[i as usize].p);
        if (t[1] - t[0]).cross(t[2] - t[0]).2 < 0.0 {
            for t in &mut wa.t {
                t.swap(1, 2)
            }
        }
    }
    sc.once(wa, M::ID);
    View {
        sc,
        sky: Sky::new(o.f("sunel", 33.0), o.f("sunaz", 300.0), 0.12, o.f("cloudy", 0.0), 1.0),
        cam,
        cloud: None,
        air: 12.0,
    }
}

pub fn band(o: &Opt, w: usize, h: usize) -> View {
    let mut sc = Scene::default();
    let pal = Pal::new(&mut sc);
    let life = o.f("life", 1.0) > 0.0;
    let ks: Vec<Kind> = earth();
    let sd = o.f("seed", 3.0);
    let f = move |p: V| -> f32 {
        let q = V(p.0, 0.0, sd * 400.0);
        let tilt = 0.10;
        let bz = p.2 + tilt * p.0 + 500.0 * noise(V(p.0, p.1, 0.0) * 0.00012);
        let line = 1900.0 * noise(q * 0.00011)
            + 800.0 * noise(q * 0.00037 + V(3.0, 0.0, 0.0))
            + 3000.0 * smooth(0.12, 0.42, noise(V(p.0 * 0.00021, 4.0, sd)));
        let lean = 0.20 * p.2;
        let k = bz / 620.0 + 0.45 * noise(V(0.0, 2.0, bz * 0.0007));
        let b = k.floor();
        let e = k - b;
        let hb = hu(b as i32, 0, 0, 7);
        let (jx, jz) = (380.0 + 900.0 * hu(b as i32, 1, 0, 7), 300.0 * hu(b as i32, 2, 0, 7));
        let c = (p.0 + jz + 160.0 * noise(p * 0.0012)) / jx;
        let i = c.floor();
        let ce = c - i;
        let block = hu(i as i32, b as i32, 5, 9);
        let gone = 520.0 * (block * block) + 240.0 * hb;
        let edge = ((ce.min(1.0 - ce)) * jx).min(e.min(1.0 - e) * 620.0);
        let y = line + lean + gone - 130.0 * smooth(38.0, 0.0, edge) * -1.0;
        let foot = -900.0 + 380.0 * noise(V(p.0, p.1, 9.0) * 0.0009) + 150.0 * noise(V(p.0, p.1, 9.0) * 0.004) + 0.10 * p.1;
        let wall = y - p.1 - 120.0 * fbm(p * 0.0021, 4) - 26.0 * (ridge(p * 0.009, 3) - 0.6);
        let top = p.2 - (9800.0 + 900.0 * noise(V(p.0, p.1, 2.0) * 0.0003) + 0.16 * p.1);
        let rock = wall.max(top);
        rock.min(p.2 - foot) * 0.55
    };
    let to = V(0.0, 2500.0, o.f("az", 2900.0));
    let eye = V(o.f("ex", -7200.0), o.f("ey", -10500.0), o.f("ez", 1900.0));
    let cam = Cam { eye, to, lens_mm: o.f("lens", 34.0), stop: 11.0, sharp: to, roll: 0.0 };
    let wave = o.f("swell", 0.7);
    let here = |p: V, n: V| -> Here {
        let q = fbm(p * 0.0011, 4);
        let hid = pit(&f, p, n, 260.0);
        let z = p.2 * 1e-3 + 0.7 * q - 0.35 * hid;
        let (u, s) = tide(z, 1.6, wave);
        let salt = sea_salt(z, wave);
        let up = n.2;
        let brow = smooth(8600.0, 9900.0, p.2 + 900.0 * q) * smooth(0.35, 0.8, up);
        let ledge = smooth(0.5, 0.85, up) * smooth(4200.0, 6500.0, p.2);
        let drip = smooth(0.18, 0.42, fbm(V(p.0 * 0.0013, 7.0, p.2 * 0.00012), 3)) * smooth(3500.0, 6000.0, p.2);
        Here {
            wet: (s + 0.26 + 0.12 * q + 0.35 * ledge + 0.45 * drip).min(1.0),
            drown: u,
            light: (0.9 - 0.4 * hid + 0.2 * up).clamp(0.05, 1.1),
            ph: 6.6,
            food: (0.55 + 0.5 * q + 0.25 * ledge).clamp(0.0, 1.0),
            salt: salt * (1.0 - 0.6 * smooth(6000.0, 9500.0, p.2)),
            blow: (0.30 + 0.25 * q).clamp(0.0, 1.0),
            wall: (1.0 - up).clamp(0.0, 1.5),
            cold: 4.0,
            soil: brow.max(0.6 * ledge),
            bare: Time::years(if chance((p.0 / 1300.0).floor() as i32, 0, (p.2 / 900.0).floor() as i32, 0, 5, 5) % 13 == 0 {
                -12.0
            } else {
                -300.0
            }),
        }
    };
    let patch = Patch::new(&ks, 33, V(-1.0, -1.0, 0.0), V(1.0, 1.0, 1.0), Time::years(0.0), &f, &here);
    let wetz = 900.0;
    let ground = |p: V, n: V, px: f32| {
        let mut d = bare(&pal, p, px, 12.0, 0.5 * smooth(wetz + 500.0, wetz - 300.0, p.2));
        let bz = p.2 + 0.10 * p.0;
        d.a[1] += 0.12 + 0.20 * noise(V(0.0, 5.0, bz * 0.004)) + 0.25 * fbm(p * 0.0012, 3);
        d.a[0] += 0.28 + 0.4 * noise(V(0.0, 1.0, bz * 0.0016));
        d.h = d.h.max(-6.0) + 14.0 * fbm(p * 0.03, 3) * smooth(1.0, 8.0, 40.0 / px);
        let _ = n;
        d
    };
    let c = Coated { f: &f, ks: &ks, patch: &patch, ground: &ground, wet: 0.5, pal: &pal, life, here: &here };
    let lens = Lens::new(&cam, h as f32 / w as f32);
    let mut skin = seen(&lens, w, o.f("step", 1.0), 60000.0, 0.8, &f, &|p, n, px| {
        let mut d = c.dab(p, n, px);
        if d.mat == pal.tar || p.2 < 300.0 {
            d.a[3] = d.a[3].max(0.5)
        }
        d
    });
    let _ = &mut skin;
    if life {
        let named = |s: &str, p: V| {
            let n = facing(&f, p, 30.0);
            let hh = here(p, n);
            let m = mean(&ks, &hh, patch.now);
            ks.iter().position(|k| k.name == s).map_or(0.0, |i| m[i])
        };
        let sea = weed::Water { level: -200.0, push: V(0.4, 0.2, 0.0) };
        let a = plant(
            &mut sc,
            &skin,
            &lens,
            &f,
            170.0,
            19000.0,
            1,
            &|p, h| p.2 < 1700.0 && named("bladder-wrack", p) > unit(h),
            &|p, h| {
                let k = Weed { long: 420.0, wide: 24.0, fork: 78.0, ..BLADDER };
                weed(&k, h as u64, p, &f, sea, pal.wrack, &pal, 1.6)
            },
        );
        let b = plant(
            &mut sc,
            &skin,
            &lens,
            &f,
            120.0,
            17000.0,
            2,
            &|p, h| p.2 < 2400.0 && named("channel-wrack", p) > unit(h),
            &|p, h| {
                let k = Weed { long: 150.0, wide: 11.0, fork: 34.0, ..CHANNEL };
                weed(&k, h as u64, p, &f, sea, pal.wrack, &pal, 2.2)
            },
        );
        println!("{a} wracks, {b} channel wracks")
    }
    sc.once(skin, M::ID);
    let back = whole(&f, V(-24000.0, -6000.0, -1600.0), V(24000.0, 18000.0, 12500.0), 220, 160.0, pal.rock, [0.5, 0.6, 0.4, 0.0]);
    sc.once(back, M::ID);
    let mut wa = Mesh::default();
    let n = 900;
    let tide_now = o.f("low", -260.0);
    wa.wide(n, n, false, false, pal.water, |i, j| {
        let (u, v) = (i as f32 / (n - 1) as f32 * 2.0 - 1.0, j as f32 / (n - 1) as f32);
        let (x, y) = (eye.0 + u * (3000.0 + 40000.0 * v), eye.1 - 3000.0 + v * v * 40000.0);
        let q = V(x, y, 0.0);
        (
            V(
                x,
                y,
                tide_now
                    + 120.0 * noise(q * 0.0006)
                    + 55.0 * noise(q * 0.0021 + V(5.0, 2.0, 0.0))
                    + 18.0 * noise(q * 0.007)
                    + 5.0 * noise(q * 0.022),
            ),
            [0.0; 4],
        )
    });
    let q = wa.t[0].map(|i| wa.v[i as usize].p);
    if (q[1] - q[0]).cross(q[2] - q[0]).2 < 0.0 {
        for t in &mut wa.t {
            t.swap(1, 2)
        }
    }
    sc.once(wa, M::ID);
    let mut bed = Mesh::default();
    bed.grid(2, 2, false, false, pal.tar, |i, j| {
        (V((i as f32 - 0.5) * 4e5, (j as f32 - 0.5) * 4e5, -2600.0), [1.5, 0.8, 0.0, 0.0])
    });
    sc.once(bed, M::ID);
    View {
        sc,
        sky: Sky::new(o.f("sunel", 24.0), o.f("sunaz", 262.0), 0.14, o.f("cloudy", 0.25), 1.0),
        cam,
        cloud: None,
        air: 11.0,
    }
}
