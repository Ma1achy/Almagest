use crate::{air::*, vector::*, noise::*, skin::par};
use rosse_motion::{math::V as W, wind::Wind};
#[derive(Clone, Copy, Debug)]
pub struct Fall {
    pub lip: V,
    pub out: V,
    pub half: f32,
    pub q: f32,
    pub high: f32,
    pub seed: u32,
}

fn steady(d: f32, g: f32, air: f32) -> f32 {
    let k = (g / 9.81 / air).sqrt();
    (if d < 1e-3 { 4.0e3 * d } else { (9.0 * (1.0 - (-(d * 1e3) / 1.9).exp())).max(4.0) }) * k
}
pub fn fall(
    f: &Fall,
    t: f32,
    g: f32,
    air: f32,
    wind: &Wind,
    cell: f32,
    solid: &(dyn Fn(V) -> bool + Sync),
) -> Grid {
    let last = (f.high / (5.0 * (g / 9.81 / air).sqrt())).min(75.0);
    let heads = ((f.high / cell * 9.0) as usize).clamp(300, 3200);
    let shed = 44usize;
    let side = V(-f.out.1, f.out.0, 0.0);
    let blow = |p: V, t: f32| {
        let w = wind.at(W(p.0 as f64, p.1 as f64, 0.0), 40.0, t as f64);
        V(w.0 as f32, w.1 as f32, 0.0)
    };
    let parts: Vec<(V, V, f32, f32)> = par(heads, |k| {
        let h = hash(k as i32, 2, 2, f.seed);
        let age = last * (k as f32 + bit(h, 1)) / heads as f32;
        let born = t - age;
        let pulse = (0.55
            + 1.1 * gn(V(born * 0.85, 0.5, 0.5), f.seed + 1)
            + 0.7 * gn(V(born * 2.7, 4.5, 0.5), f.seed + 2))
        .max(0.04);
        let u = bell(h, 2) * 0.52;
        let mass = f.q * last / heads as f32 * pulse / 0.65;
        let mut o = vec![];
        let dt = 0.08f32;
        let speed = 1.5 + 1.1 * f.q.powf(0.25);
        let mut p = f.lip + side * (u * f.half) + f.out * (0.1 * bit(h, 3));
        let mut v = f.out * (speed * (0.75 + 0.5 * bit(h, 4)))
            + side * (0.25 * bell(h, 5))
            + V(0.0, 0.0, 0.3 * bell(h, 6));
        let fast = (15.0 + 12.0 * bit(h, 7)) * (g / 9.81 / air).sqrt();
        let life = 2.2 + 5.5 * bit(h, 8) * f.q.powf(0.12);
        let mut s = 0.0;
        let mut left = mass;
        let part = 0.55 + 0.5 * f.q.powf(0.3);
        let mut kids: Vec<(V, V, f32, f32, f32)> = vec![];
        let mut due = 0.0;
        let rate = shed as f32 / (3.0 * life);
        while s < age && s < 3.0 * life {
            let e = (s / life).min(3.0);
            let vt = fast * (1.0 - 0.28 * e);
            let drag = g / (vt * vt);
            let w = blow(p, born + s) * 0.12;
            let r = v - w;
            let a = V(0.0, 0.0, -g) - r * (drag * r.len());
            v += a * dt;
            p += v * dt;
            s += dt;
            if s < part {
                continue;
            }
            due += rate * dt;
            while due > 1.0 {
                due -= 1.0;
                let q = kids.len() as u32;
                let hh = hash(k as i32, q as i32, 3, f.seed);
                let m = mass * 0.92 / shed as f32;
                left -= m;
                let d = 1e-3 * (0.35 + 4.2 * bit(hh, 1).powf(1.4) * (1.0 - s / (3.4 * life)));
                let kick = 0.8;
                kids.push((
                    p,
                    v + V(kick * bell(hh, 2), kick * bell(hh, 3), 0.7 * bell(hh, 4)),
                    born + s,
                    d,
                    m,
                ));
            }
        }
        if s >= age {
            let d = 0.012 - 0.0025 * (age / life).min(3.0);
            o.push((
                p,
                v,
                1.5 * left.max(0.08 * mass) / d,
                0.10 + 0.055 * age.powf(1.1) * (1.0 + 0.1 * f.half),
            ));
        }
        for (q, (p0, v0, b, d, m)) in kids.into_iter().enumerate() {
            let mut p = p0;
            let mut v = v0;
            let vt = steady(d, g, air).max(0.8);
            let tau = vt / g;
            let a = t - b;
            let mut s = 0.0;
            let hh = hash(k as i32, q as i32, 5, f.seed);
            let own = V(bell(hh, 1), bell(hh, 2), 0.4 * bell(hh, 3));
            let mut lost = false;
            while s < a {
                let h = (0.10 + 0.05 * s).min(a - s).max(0.01);
                let e = V(
                    gn(p * 0.055 + V(0.0, 0.0, 0.10 * (b + s)), f.seed + 5),
                    gn(p * 0.055 + V(9.5, 0.0, 0.10 * (b + s)), f.seed + 5),
                    0.5 * gn(p * 0.055 + V(0.0, 7.5, 0.10 * (b + s)), f.seed + 5),
                ) * (0.25 + 1.25 * (s / 10.0).min(1.0));
                let w = blow(p, b + s) * (0.12 + 0.55 * (s / 14.0).min(1.0)) + e + own * 0.16;
                let k = 1.0 - (-h / tau).exp();
                let goal = V(w.0, w.1, w.2 - vt);
                v = v + (goal - v) * k;
                p += v * h;
                s += h;
                if p.2 < f.lip.2 - f.high {
                    lost = true;
                    break;
                }
            }
            if !lost {
                o.push((p, v, 1.5 * m / d * (-a / 22.0).exp(), 0.16 + 0.13 * a.powf(0.85)));
            }
        }
        o
    })
    .concat();
    let mut lo = V::all(1e9);
    let mut hi = V::all(-1e9);
    for (p, _, _, r) in &parts {
        lo = lo.min(*p - V::all(2.0 * r));
        hi = hi.max(*p + V::all(2.0 * r));
    }
    let lo = lo - V::all(cell);
    let hi = hi + V::all(cell);
    let d = hi - lo;
    let mut c = cell;
    while d.0 / c * d.1 / c * d.2 / c > 3.6e7 {
        c *= 1.15;
    }
    let n = [(d.0 / c) as usize + 2, (d.1 / c) as usize + 2, (d.2 / c) as usize + 2];
    let mut o = Grid::new(lo, c, n, Stuff::Fall);
    for (p, v, area, r) in &parts {
        let r = r.max(0.62 * c);
        let l = (v.len() * 0.05).min(6.0) + r;
        let steps = ((l / r) as usize).clamp(1, 14);
        let dir = v.unit();
        for k in 0..steps {
            let q = *p + dir * (l * ((k as f32 + 0.5) / steps as f32 - 0.5));
            o.deposit_area(q, r, area / steps as f32);
        }
    }
    let _ = solid;
    o.bound();
    o
}
