use super::body::*;
use crate::{
    alien::{grow::*, life::*, mesh::*},
    core::*,
    dive::light::*,
};
use planet_water::noise::{grad3, hash, unit as frac, Rand};

pub fn hides(l: &mut Life, b: &Bands, k: &Porter, flux: f32, age: f32) -> Skins {
    let f = |d: &[Dye], base: f32, film: f32| flesh(b, d, base, film);
    let tint = [Dye(k.hue[0], 62.0, 0.75 + 0.6 * age), Dye(430.0, 50.0, 0.25 + 0.9 * age)];
    let j = f(&tint, 0.06, 0.5);
    let spots = f(&[Dye(k.hue[0] - 20.0, 70.0, 3.2), Dye(455.0, 60.0, 1.6)], 0.10, 0.5);
    let glow = photons(b, k.light, k.shine, 60.0, flux);
    let plates = f(&[Dye(420.0, 80.0, 0.12 + 0.6 * age)], 0.015 + 0.05 * age, 0.4);
    let dull = f(&[Dye(k.hue[0], 80.0, 0.7)], 0.12, 0.4);
    let red = f(&[Dye(545.0, 48.0, 2.4), Dye(500.0, 45.0, 1.7), Dye(420.0, 40.0, 1.2)], 0.02, 0.35);
    let pale = f(&[Dye(530.0, 60.0, 1.2)], 0.06, 0.4);
    let veil = f(&[Dye(k.hue[1], 55.0, 1.1), Dye(430.0, 45.0, 0.5)], 0.05, 0.22);
    let hem = f(&[Dye(k.hue[1], 60.0, 3.6), Dye(560.0, 40.0, 1.5)], 0.08, 0.35);
    let cup = f(&[Dye(k.hue[0] - 25.0, 65.0, 2.2), Dye(445.0, 60.0, 2.0)], 0.12, 0.45);
    let r = k.r;
    Skins {
        jelly: l.hide(Hide {
            clear: 0.10 + 0.16 * age,
            shine: 0.030,
            width: 0.12,
            marks: Marks::Spots,
            size: 0.16 * r,
            much: 0.32,
            grain: 0.10 * r,
            deep: 0.05,
            soft: 0.8,
            glow,
            ..Hide::new(j, spots)
        }),
        gas: l.hide(Hide {
            shine: 0.24 - 0.12 * age,
            width: 0.30,
            size: 0.35 * r,
            much: 0.25 + 0.4 * age,
            grain: 0.09 * r,
            deep: 0.10,
            glow,
            ..Hide::new(plates, dull)
        }),
        gland: l.hide(Hide {
            shine: 0.03,
            size: 0.03 * r,
            much: 0.35,
            grain: 0.02 * r,
            deep: 0.15,
            soft: 0.6,
            ..Hide::new(red, pale)
        }),
        veil: l.hide(Hide {
            clear: 0.42,
            marks: Marks::Mottle,
            size: 0.10 * r,
            much: 0.35,
            shine: 0.012,
            width: 0.25,
            grain: 0.05 * r,
            deep: 0.08,
            soft: 0.7,
            glow: sk(glow, 0.12),
            ..Hide::new(veil, hem)
        }),
        cup: l.hide(Hide {
            marks: Marks::Mottle,
            size: 0.09 * r,
            much: 0.4,
            shine: 0.035,
            width: 0.22,
            grain: 0.03 * r,
            deep: 0.20,
            soft: 0.6,
            ..Hide::new(cup, veil)
        }),
        line: l.hide(Hide { shine: 0.02, glow, ..Hide::new(pale, j) }),
    }
}
pub struct Rock {
    pub fresh: u16,
    pub rust: u16,
}
pub fn rocks(l: &mut Life, b: &Bands) -> Rock {
    let fresh = flesh(b, &[Dye(430.0, 90.0, 1.6), Dye(660.0, 90.0, 1.1)], 1.9, 0.3);
    let rust = flesh(b, &[Dye(430.0, 80.0, 5.0), Dye(520.0, 50.0, 2.4)], 0.55, 0.3);
    let pale = flesh(b, &[Dye(430.0, 80.0, 0.8)], 0.42, 0.3);
    let dark = flesh(b, &[Dye(450.0, 100.0, 1.4)], 3.0, 0.3);
    let h = |a, c, size: f32, much: f32| Hide {
        size,
        much,
        grain: 0.006,
        deep: 0.75,
        shine: 0.006,
        ..Hide::new(a, c)
    };
    Rock {
        fresh: l.hide(h(fresh, dark, 0.13, 0.4)),
        rust: l.hide(Hide { dust: 0.35, ..h(rust, pale, 0.21, 0.34) }),
    }
}
pub fn stone(h: u16, e: f32, wild: f32, q: &mut Rand) -> Mesh {
    let s = (q.u() * 1e6) as u32;
    let n = ((2.6 / e.max(0.004)).sqrt() * 3.4).clamp(8.0, 260.0) as usize;
    let c: Vec<(V3, f32)> = (0..13).map(|_| (way(q), r(q, 0.55, 0.95))).collect();
    let mut m = Mesh::default();
    m.sheet((n / 2).max(5), n, h, true, &|u, v| {
        let (a, b) = (std::f32::consts::PI * u, std::f32::consts::TAU * v);
        let d = [a.sin() * b.cos(), a.sin() * b.sin(), a.cos()];
        let mut k = 1.25f32;
        let mut k2 = 1.25f32;
        for (w, o) in &c {
            let x = dot(*w, d);
            if x > 0.05 {
                let t = o / x;
                if t < k {
                    k2 = k;
                    k = t;
                } else if t < k2 {
                    k2 = t;
                }
            }
        }
        let edge = smooth(0.10, 0.0, k2 - k);
        let mut p = mul(d, k);
        let mut o = 0.0;
        let (mut l, mut g) = (0.9f32, 0.11 * wild);
        while l > 2.0 * e && l > 0.012 {
            let z = grad3(p[0] / l, p[1] / l, p[2] / l, s + (l * 1e3) as u32);
            o += g * if l < 0.35 { z - 0.5 * z.abs() } else { z };
            l *= 0.48;
            g *= 0.55;
        }
        let pit =
            smooth(0.12, 0.42, grad3(p[0] * 7.0, p[1] * 7.0, p[2] * 7.0, s + 11)) * smooth(0.06, 0.02, e);
        o -= 0.035 * wild * pit;
        let crack = smooth(0.05, 0.0, grad3(p[0] * 1.7, p[1] * 1.7, p[2] * 1.7, s + 12).abs())
            * smooth(0.05, 0.015, e);
        o -= 0.05 * wild * crack;
        let bed =
            (0.5 + 0.5 * ((p[2] + 0.3 * p[0]) * 9.0 + 2.0 * grad3(p[0], p[1], p[2], s + 9)).sin()).powi(6);
        o -= 0.030 * wild * bed;
        p = mul(d, k * (1.0 + o) - 0.05 * edge);
        (p, 0.0, 0.0)
    });
    m
}
pub fn skin_at(m: &Mesh, d: V3) -> Option<(V3, V3)> {
    let o = [0.0; 3];
    let mut best = None;
    m.tree.walk(o, d, 9.0, &mut |i, f| {
        if let Some((t, _, _)) = cut(m, i, o, d) {
            if t < f {
                best = Some((t, i));
                return t;
            }
        }
        f
    });
    best.map(|(t, i)| {
        let [a, b, c] = m.f[i as usize].map(|k| m.p[k as usize]);
        let n = unit(cross(add(b, a, -1.0), add(c, a, -1.0)));
        (mul(d, t), if dot(n, d) < 0.0 { mul(n, -1.0) } else { n })
    })
}
pub fn seats(m: &Mesh, n: usize, seed: u32, room: &dyn Fn(V3, V3, f32) -> f32) -> Vec<(V3, V3, f32, u32)> {
    let mut area: Vec<f32> = Vec::with_capacity(m.f.len());
    let mut all = 0.0;
    for f in &m.f {
        let [a, b, c] = f.map(|k| m.p[k as usize]);
        let x = cross(add(b, a, -1.0), add(c, a, -1.0));
        all += dot(x, x).sqrt();
        area.push(all);
    }
    let mut v: Vec<(V3, V3, f32, u32)> = vec![];
    if all <= 0.0 {
        return v;
    }
    let big = 4.0;
    let mut grid: std::collections::HashMap<[i32; 3], Vec<usize>> = Default::default();
    let mut size = 0f32;
    for i in 0..n {
        let id = hash(i as i32, 5, 1, seed);
        let g = |k: i32| frac(hash(k, 2, 8, id));
        let t = area.partition_point(|a| *a < g(1) * all).min(m.f.len() - 1);
        let f = m.f[t];
        let [a, b, c] = f.map(|k| m.p[k as usize]);
        let (mut x, mut y) = (g(2), g(3));
        if x + y > 1.0 {
            x = 1.0 - x;
            y = 1.0 - y;
        }
        let p = add(add(a, add(b, a, -1.0), x), add(c, a, -1.0), y);
        let nn = f.map(|k| m.n[k as usize]);
        let no = unit(add(add(mul(nn[0], 1.0 - x - y), nn[1], x), nn[2], y));
        let r = room(p, no, g(4));
        if r <= 0.0 {
            continue;
        }
        size = size.max(r);
        let cell = big;
        let key = p.map(|q| (q / cell).floor() as i32);
        let mut ok = true;
        'o: for dz in -1..=1 {
            for dy in -1..=1 {
                for dx in -1..=1 {
                    if let Some(l) = grid.get(&[key[0] + dx, key[1] + dy, key[2] + dz]) {
                        for j in l {
                            let d = add(v[*j].0, p, -1.0);
                            if dot(d, d) < (0.72 * (r + v[*j].2)).powi(2) {
                                ok = false;
                                break 'o;
                            }
                        }
                    }
                }
            }
        }
        if ok {
            grid.entry(key).or_default().push(v.len());
            v.push((p, no, r, id));
        }
    }
    v
}
