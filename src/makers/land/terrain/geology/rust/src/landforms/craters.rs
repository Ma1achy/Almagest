use crate::{grid::*, math::*, terrain_noise::hash, plates::*, record::Rec, solve::Net};

/// source: Neukum lunar NPF (a0-a2 search, rest ESTIMATE; km, Gyr)
pub fn npf(d: f32) -> f32 {
    const A: [f32; 12] = [
        -3.0876, -3.557528, 0.781027, 1.021521, -0.156012, -0.444058, 0.019977, 0.086850, -0.005874,
        -0.006809, 8.25e-4, 5.54e-5,
    ];
    let f = |d: f32| {
        let x = ln(d) / std::f32::consts::LN_10;
        let mut s = 0.0;
        for a in A.iter().rev() {
            s = s * x + a
        }
        exp(s * std::f32::consts::LN_10)
    };
    if d > 300.0 {
        f(300.0) * pow(d / 300.0, -1.8)
    } else if d < 0.01 {
        f(0.01) * pow(d / 0.01, -3.0)
    } else {
        f(d)
    }
}
/// source: Neukum et al. 2001 (search; km^-2, Gyr)
pub fn chron(t: f32) -> f32 {
    5.44e-14 * (exp(6.93 * t) - 1.0) + 8.38e-4 * t
}
fn unchron(n: f32) -> f32 {
    let (mut a, mut b) = (0.0f32, 4.6f32);
    for _ in 0..24 {
        let c = 0.5 * (a + b);
        if chron(c) < n {
            a = c
        } else {
            b = c
        }
    }
    0.5 * (a + b)
}
/// Old ground stops filling: new craters wipe out as many as they make. Count held at 5 % of close packing, 1.54 d^-2 (Gault 1970, PRIOR).
pub fn full(d: f32) -> f32 {
    0.05 * 1.54 / (d * d)
}

#[derive(Clone, Copy, Debug)]
pub struct Crater {
    pub d: D3,
    pub wide: f32,
    pub age: f32,
    pub id: u32,
}
/// source: Moon 15 km / g scaling (search: 10.6-18 km Moon, 3-8 Mars)
pub fn turn_over(rc: &Rec) -> f32 {
    1.5e4 * 1.62 / rc.g * if rc.ice > 0.5 { 0.35 } else { 1.0 }
}
pub fn list(rc: &Rec, c: D3, cap: f64, w0: f32, w1: f32, ground: &dyn Fn(V) -> f32) -> Vec<Crater> {
    let mut out = vec![];
    let top = rc.age.min(4.4);
    if chron(top) * rc.impacts <= 0.0 {
        return out;
    }
    let mut w = 2f32.powf(w1.log2().ceil() - 1.0);
    let mut ages = [0f32; 65];
    for k in 0..65 {
        ages[k] = unchron(chron(top) * k as f32 / 64.0)
    }
    while w * 2.0 > w0 {
        let km = w * 1e-3;
        let dens = (npf(km) - npf(2.0 * km)) * chron(top) / chron(1.0) * rc.impacts;
        let cap_n = full(km) - full(2.0 * km);
        let held = dens.min(cap_n);
        if w * 2.0 <= 14.0 {
            break;
        }
        let share = held / dens;
        let nf = ((std::f64::consts::PI * 0.5 * rc.radius / (6.0 * w as f64)).max(1.0) as usize)
            .next_power_of_two()
            .min(1 << 22);
        let ang = 1.5708 / nf as f64;
        let reach = cap + 2.5 * w as f64 / rc.radius + 1.5 * ang;
        let mut cell = |f: usize, i: usize, j: usize| {
            let m = d3(chart(f, i as f64 + 0.5, j as f64 + 0.5, nf));
            if ddot(m, c) < cos(reach.min(3.14159)) {
                return;
            }
            let a = (ang * rc.radius * 1e-3) as f32;
            let m0 = m;
            let sk = {
                let q = m0[0].abs().max(m0[1].abs()).max(m0[2].abs()) as f32;
                0.72 + 0.28 * q
            };
            let mean = held * a * a * sk;
            let seed = rc.seed.wrapping_mul(31) ^ (w.to_bits() >> 20).wrapping_mul(977);
            let mut h = hash(f as i32 * 7919 + i as i32, j as i32, 17, seed);
            let mut r = || {
                h = h.wrapping_mul(0x2c1b3c6d) ^ (h >> 13);
                h = h.wrapping_mul(0x297a2d39).wrapping_add(0x9e3779b9);
                h ^= h >> 16;
                (h >> 8) as f32 / 16777216.0
            };
            let mut p = r();
            let mut n = 0;
            let l = exp(-mean);
            let mut acc = l;
            let mut term = l;
            while p > acc && n < 40 {
                n += 1;
                term *= mean / n as f32;
                acc += term
            }
            p = 0.0;
            let _ = p;
            for _ in 0..n {
                let (x, y) = (i as f64 + r() as f64, j as f64 + r() as f64);
                let u = r();
                let e = u * share * 64.0;
                let k = (e as usize).min(63);
                let age = mix(ages[k], ages[k + 1], e - k as f32);
                let v = r();
                let wide = w * pow(1.0 - v * (1.0 - pow(2.0, -2.2)), -1.0 / 2.2);
                let id = (r() * 4.0e9) as u32;
                if wide < w0 || wide >= w1 {
                    continue;
                }
                let d = d3(chart(f, x, y, nf));
                if ddot(d, c) < cos((cap + 2.5 * wide as f64 / rc.radius).min(3.14159)) {
                    continue;
                }
                if age < ground(f3(d)) {
                    out.push(Crater { d, wide, age, id })
                }
            }
        };
        for f in 0..6 {
            if cap > 1.0 || nf <= 16 {
                for j in 0..nf {
                    for i in 0..nf {
                        cell(f, i, j)
                    }
                }
            } else {
                let q = place_on(f, c);
                if let Some((u, v)) = q {
                    let s = (reach / ang * 1.45) as i64 + 2;
                    let (ci, cj) = ((u * nf as f64) as i64, (v * nf as f64) as i64);
                    for j in (cj - s).max(0)..(cj + s).min(nf as i64) {
                        for i in (ci - s).max(0)..(ci + s).min(nf as i64) {
                            cell(f, i as usize, j as usize)
                        }
                    }
                }
            }
        }
        w *= 0.5;
        if w < 1e-3 {
            break;
        }
    }
    out.sort_by(|a, b| b.age.total_cmp(&a.age).then(a.id.cmp(&b.id)));
    out
}

fn place_on(f: usize, d: D3) -> Option<(f64, f64)> {
    let k = f / 2;
    let w = if f & 1 == 1 { -d[k] } else { d[k] };
    if w < 0.2 {
        return None;
    }
    let t = |x: f64| x.atan() * (2.0 / std::f64::consts::PI) + 0.5;
    Some((t(d[(k + 1) % 3] / w), t(d[(k + 2) % 3] / w)))
}

pub fn shape(rc: &Rec, w: f32, x: f32, age: f32, a: [f32; 2], id: u32) -> (f32, f32) {
    let t = turn_over(rc);
    let km = w * 1e-3;
    let soft = 1.0 - 0.45 * (age / 4.0).min(1.0) - 0.25 * rc.air.min(0.02) / 0.02 * (age / 3.0).min(1.0);
    // simple: depth 0.2 of the width, rim 0.04 (Pike 1977, SEARCH). complex: 1.044 d^0.301 km on the Moon, shallower by gravity; rim 0.236 d^0.399 (PRIOR)
    let cplx = smooth(0.7 * t, 1.6 * t, w);
    let gk = pow(1.62 / rc.g, 0.35) * if rc.ice > 0.5 { 0.45 } else { 1.0 };
    let ds = 0.2 * w;
    let dc = (1044.0 * pow(km, 0.301) * gk).min(0.2 * w);
    let deep = mix(ds, dc, cplx) * soft;
    let rim = mix(0.036 * w, (236.0 * pow(km, 0.399) * gk).min(0.036 * w), cplx) * soft;
    let e = |v: f32| exp(-v * v);
    if x < 1.0 {
        let bowl = x * x * (0.55 + 0.45 * x);
        let floor = mix(0.02, 0.62 + 0.1 * smooth(5.0 * t, 20.0 * t, w), cplx);
        let y = ((x - floor) / (1.0 - floor)).max(0.0);
        let steps = {
            let k = 3.0 + (id & 1) as f32;
            let s = y * k + 0.35 * a[0];
            let f = s - s.floor();
            ((s.floor() + smooth(0.45, 1.0, f)) / k - 0.35 * a[0] / k).clamp(0.0, 1.0)
        };
        let wall = mix(y * y * (1.6 - 0.6 * y), 0.45 * steps + 0.55 * pow(y.max(1e-4), 1.25), cplx * 0.8);
        let peak =
            cplx * smooth(12.0 * t, 5.0 * t, w) * 0.32 * deep * (e(x / 0.13) * (0.75 + 0.5 * a[1])).max(0.0);
        let ring = smooth(6.0 * t, 14.0 * t, w) * 0.16 * deep * e((x - 0.5 - 0.03 * a[0]) / 0.07);
        let hum = cplx * 0.025 * deep * a[1] * (1.0 - y);
        let z = mix(-deep + deep * bowl, -deep + deep * wall, cplx)
            + peak
            + ring
            + hum
            + rim * mix(x * x * x, smooth(0.72, 1.0, x), cplx);
        (0.0, z)
    } else {
        let r3 = 1.0 / (x * x * x);
        let ray = 1.0 + 0.35 * a[1] * smooth(1.0, 1.4, x);
        let fade = smooth(2.5, 1.8, x);
        (1.0, rim * r3 * ray * fade)
    }
}
pub fn stamp(
    rc: &Rec,
    list: &[Crater],
    h: &mut [f32],
    dir: &dyn Fn(usize) -> D3,
    near: &dyn Fn(&Crater, f64) -> Vec<u32>,
    fresh: &mut [f32],
    small: f32,
) {
    for c in list {
        let r = 0.5 * c.wide;
        let ang = (r as f64 / rc.radius).min(1.2);
        let cells = near(c, ang * 2.5);
        if cells.is_empty() {
            continue;
        }
        let e = dunit(dcross(if c.d[2].abs() < 0.9 { [0.0, 0.0, 1.0] } else { [1.0, 0.0, 0.0] }, c.d));
        let n = dcross(c.d, e);
        let mut q = Vec::with_capacity(cells.len());
        let (mut s, mut m) = (0f64, 0f64);
        for &i in &cells {
            let d = dir(i as usize);
            let (a, b) = (ddot(d, e), ddot(d, n));
            let k = (a * a + b * b).sqrt();
            let mut x = (if ddot(d, c.d) > 0.0 { k.min(1.0).asin() } else { 3.14159 - k.min(1.0).asin() }
                / ang) as f32;
            if x > 2.6 {
                continue;
            }
            let (u, v) = ((a / k.max(1e-12)) * 1.0, (b / k.max(1e-12)) * 1.0);
            let f = |s: f64, o: u32| {
                crate::terrain_noise::noise([u * s + 5.0, v * s, x as f64 * 0.8 + (c.id & 255) as f64], c.id ^ o)
            };
            let l = f(1.3, 1);
            let m1 = f(5.0, 2);
            x *= 1.0 + 0.055 * l + 0.022 * m1;
            let a = [m1, crate::terrain_noise::noise([a / ang * 5.0, b / ang * 5.0, (c.id & 1023) as f64], c.id ^ 9)];
            q.push((i, x, a));
            if x > 0.8 && x < 1.5 {
                s += h[i as usize] as f64;
                m += 1.0
            }
        }
        if m < 1.0 {
            for &(i, _, _) in &q {
                s += h[i as usize] as f64;
                m += 1.0
            }
            if m < 1.0 {
                continue;
            }
        }
        let base = (s / m) as f32;
        let fade = smooth(1.0, 2.2, c.wide / small);
        for (i, x, a) in q {
            let i = i as usize;
            let (keep, add) = shape(rc, c.wide, x, c.age, a, c.id);
            let inner = smooth(1.0, 0.82, x);
            let old = h[i];
            let ground = mix(old, base, if keep > 0.5 { 0.0 } else { 0.75 * inner });
            h[i] = mix(old, ground + add, fade);
            if x < 2.4 {
                fresh[i] = fresh[i].max(exp(-c.age * 3.0) * smooth(2.4, 1.0, x) * fade)
            }
        }
    }
}
pub fn disc(
    net: &Net,
    start: u32,
    c: D3,
    ang: f64,
    dir: &dyn Fn(usize) -> D3,
    mark: &std::cell::RefCell<(Vec<u32>, u32)>,
) -> Vec<u32> {
    let mut m = mark.borrow_mut();
    m.1 += 1;
    let t = m.1;
    let lim = cos(ang.min(3.1));
    let mut out = vec![start];
    m.0[start as usize] = t;
    let mut k = 0;
    while k < out.len() {
        let i = out[k] as usize;
        k += 1;
        for q in net.nb[i] {
            if q == u32::MAX || m.0[q as usize] == t {
                continue;
            }
            m.0[q as usize] = t;
            if ddot(dir(q as usize), c) >= lim {
                out.push(q)
            }
        }
    }
    out
}
