use crate::{kin::*, rig::*, sheet::*, world::*, *};
use ::body::vector::V;
use motion::math::sat;
pub const W: usize = 120;
pub const H: usize = 90;
pub fn shape(s: &[pic::Sheet], front: bool) -> Vec<bool> {
    let (lo, hi) = bounds(s);
    let f = |p: V| if front { p.1 } else { p.0 };
    let (a, b) = (f(lo), f(hi));
    let k = ((W as f32 - 4.0) / (b - a).max(1e-6)).min((H as f32 - 4.0) / (hi.2 - lo.2).max(1e-6));
    let mut m = vec![false; W * H];
    let at = |p: V| ((f(p) - 0.5 * (a + b)) * k + W as f32 * 0.5, H as f32 - 2.0 - (p.2 - lo.2) * k);
    for s in s {
        for t in &s.t {
            let q = t.map(|i| at(s.p[i as usize]));
            let (x0, x1) = (q.iter().map(|q| q.0).fold(1e9f32, f32::min), q.iter().map(|q| q.0).fold(-1e9f32, f32::max));
            let (y0, y1) = (q.iter().map(|q| q.1).fold(1e9f32, f32::min), q.iter().map(|q| q.1).fold(-1e9f32, f32::max));
            let mut put = |x: i32, y: i32| {
                if x >= 0 && y >= 0 && (x as usize) < W && (y as usize) < H {
                    m[y as usize * W + x as usize] = true;
                }
            };
            for q in &q {
                put(q.0 as i32, q.1 as i32);
            }
            for y in y0.floor() as i32..=y1.ceil() as i32 {
                for x in x0.floor() as i32..=x1.ceil() as i32 {
                    let c = (x as f32 + 0.5, y as f32 + 0.5);
                    let e = |i: usize, j: usize| (q[j].0 - q[i].0) * (c.1 - q[i].1) - (q[j].1 - q[i].1) * (c.0 - q[i].0);
                    let (u, v, w) = (e(0, 1), e(1, 2), e(2, 0));
                    if (u >= 0.0 && v >= 0.0 && w >= 0.0) || (u <= 0.0 && v <= 0.0 && w <= 0.0) {
                        put(x, y);
                    }
                }
            }
        }
    }
    m
}
fn depth(m: &[bool]) -> Vec<f32> {
    let mut d: Vec<f32> = m.iter().map(|b| if *b { 1e6 } else { 0.0 }).collect();
    let g = |d: &[f32], x: i32, y: i32| {
        if x < 0 || y < 0 || x >= W as i32 || y >= H as i32 {
            0.0
        } else {
            d[y as usize * W + x as usize]
        }
    };
    for y in 0..H as i32 {
        for x in 0..W as i32 {
            let i = y as usize * W + x as usize;
            d[i] = d[i]
                .min(g(&d, x - 1, y) + 1.0)
                .min(g(&d, x, y - 1) + 1.0)
                .min(g(&d, x - 1, y - 1) + 1.414)
                .min(g(&d, x + 1, y - 1) + 1.414);
        }
    }
    for y in (0..H as i32).rev() {
        for x in (0..W as i32).rev() {
            let i = y as usize * W + x as usize;
            d[i] = d[i]
                .min(g(&d, x + 1, y) + 1.0)
                .min(g(&d, x, y + 1) + 1.0)
                .min(g(&d, x + 1, y + 1) + 1.414)
                .min(g(&d, x - 1, y + 1) + 1.414);
        }
    }
    d
}
fn pieces(m: &[bool]) -> Vec<usize> {
    let mut seen = vec![false; m.len()];
    let mut o = vec![];
    for s in 0..m.len() {
        if !m[s] || seen[s] {
            continue;
        }
        let mut st = vec![s];
        seen[s] = true;
        let mut n = 0;
        while let Some(i) = st.pop() {
            n += 1;
            let (x, y) = ((i % W) as i32, (i / W) as i32);
            for (a, b) in [(1, 0), (-1, 0), (0, 1), (0, -1)] {
                let (p, q) = (x + a, y + b);
                if p >= 0 && q >= 0 && p < W as i32 && q < H as i32 {
                    let k = q as usize * W + p as usize;
                    if m[k] && !seen[k] {
                        seen[k] = true;
                        st.push(k);
                    }
                }
            }
        }
        o.push(n);
    }
    o.sort_by(|a, b| b.cmp(a));
    o
}
pub const NAMES: [&str; 9] = ["fill", "parts", "chief", "crumbs", "thick", "holes", "rough", "stance", "apart"];
#[derive(Clone, Debug)]
pub struct Mark {
    pub x: [f64; 9],
    pub thumb: Vec<f32>,
    pub fault: Option<String>,
}
fn thumb(m: &[bool]) -> Vec<f32> {
    let (a, b) = (W / 20, H / 15);
    let mut o = vec![];
    for y in 0..15 {
        for x in 0..20 {
            let mut n = 0;
            for j in 0..b {
                for i in 0..a {
                    n += m[(y * b + j) * W + x * a + i] as usize;
                }
            }
            o.push(n as f32 / (a * b) as f32);
        }
    }
    o
}
pub fn unlike(a: &[f32], b: &[f32]) -> f64 {
    let d: f32 = a.iter().zip(b).map(|(x, y)| (x - y).abs()).sum();
    let s: f32 = a.iter().zip(b).map(|(x, y)| x.max(*y)).sum();
    (d / s.max(1e-6)) as f64
}
pub fn read(s: &[pic::Sheet], near: &[Vec<f32>]) -> Mark {
    let m = shape(s, false);
    let area = m.iter().filter(|b| **b).count() as f64;
    let d = depth(&m);
    let top = d.iter().fold(0f32, |a, b| a.max(*b));
    let box_ = {
        let (mut x0, mut x1, mut y0, mut y1) = (W, 0, H, 0);
        for (i, b) in m.iter().enumerate() {
            if *b {
                x0 = x0.min(i % W);
                x1 = x1.max(i % W);
                y0 = y0.min(i / W);
                y1 = y1.max(i / W);
            }
        }
        ((x1 + 1 - x0) * (y1 + 1 - y0)) as f64
    };
    let r = 0.45 * top;
    let core: Vec<bool> = d.iter().map(|x| *x > r).collect();
    let inv: Vec<bool> = core.iter().map(|b| !b).collect();
    let grow = depth(&inv);
    let rest: Vec<bool> = (0..W * H).map(|i| m[i] && grow[i] > r + 1.0).collect();
    let p = pieces(&rest);
    let big: Vec<usize> = p.iter().copied().filter(|n| *n as f64 > 0.018 * area).collect();
    let sum: f64 = p.iter().sum::<usize>() as f64;
    let crumbs = p.iter().filter(|n| **n > 1 && (**n as f64) <= 0.018 * area).count();
    let edge = (0..W * H).filter(|&i| m[i] && d[i] < 1.2).count() as f64;
    let holes = {
        let w: Vec<bool> = m.iter().map(|b| !b).collect();
        let q = pieces(&w);
        q.iter().skip(1).filter(|n| **n > 3).count() as f64
    };
    let f = shape(s, true);
    let fa = f.iter().filter(|b| **b).count() as f64;
    let t = thumb(&m);
    let apart = near.iter().map(|n| unlike(n, &t)).fold(1.0f64, f64::min);
    Mark {
        x: [
            area / box_,
            big.len() as f64 / 8.0,
            big.first().map(|n| *n as f64 / sum.max(1.0)).unwrap_or(0.0),
            sat(crumbs as f64 / 10.0),
            (top as f64) * 2.0 / area.sqrt().max(1.0),
            sat(holes / 6.0),
            sat(edge / (area.sqrt() * 14.0)),
            fa / (W * H) as f64,
            apart,
        ],
        thumb: t,
        fault: None,
    }
}
fn near(a: V, b: V, c: V, d: V) -> f32 {
    let (u, v, w) = (b - a, d - c, a - c);
    let (aa, bb, cc, dd, ee) = (u.dot(u), u.dot(v), v.dot(v), u.dot(w), v.dot(w));
    let den = aa * cc - bb * bb;
    let mut s = if den > 1e-12 { ((bb * ee - cc * dd) / den).clamp(0.0, 1.0) } else { 0.5 };
    let mut t = 0.5;
    for _ in 0..3 {
        t = ((bb * s + ee) / cc.max(1e-12)).clamp(0.0, 1.0);
        s = ((bb * t - dd) / aa.max(1e-12)).clamp(0.0, 1.0);
    }
    (a + u * s - c - v * t).len()
}
pub fn tangle(a: &Animal, k: &Kind, way: &Way, land: Land) -> f64 {
    tangled(&a.b, &a.rig, k, way, land)
}
fn tangled(body: &::body::body::Body, r: &Rig, k: &Kind, way: &Way, land: Land) -> f64 {
    let hz = r.gaits.at(r.stroll()).hz.max(0.05);
    let n = 16;
    let mut hits = 0;
    let thick: Vec<f32> = r
        .limbs
        .iter()
        .map(|l| {
            let i = l.name.bytes().nth(9).map(|c| (c - b'a') as usize).unwrap_or(0);
            k.form.limbs.get(i).map(|q| q.r as f32).unwrap_or(0.01)
        })
        .collect();
    let beef: Vec<f32> = r
        .limbs
        .iter()
        .map(|l| {
            let i = l.name.bytes().nth(9).map(|c| (c - b'a') as usize).unwrap_or(0);
            k.form.limbs.get(i).map(|q| q.beef as f32).unwrap_or(1.0)
        })
        .collect();
    for i in 0..n {
        let p = r.pose(body, way, 0.4 + i as f64 / n as f64 / hz, land);
        let seg = |l: usize| -> Vec<(V, V, f32)> {
            let q = &r.limbs[l];
            let m = q.ids.len();
            q.ids
                .iter()
                .enumerate()
                .map(|(j, &b)| {
                    let len = body.bones.b[b].len;
                    let f = &p.fr[b];
                    let s = if j == 0 { 0.62 } else { 0.0 };
                    let big = 1.0 + (beef[l] - 1.0) * (1.0 - j as f32 / (m - 1).max(1) as f32).powf(1.7) * 0.42;
                    (f.at(len * s, 0.0, 0.0), f.at(len * if j + 1 == m { 0.8 } else { 1.0 }, 0.0, 0.0), thick[l] * big)
                })
                .collect()
        };
        let s: Vec<_> = (0..r.limbs.len()).map(seg).collect();
        let mut hit = false;
        for x in 0..s.len() {
            for y in 0..x {
                for q in &s[x] {
                    for w in &s[y] {
                        if near(q.0, q.1, w.0, w.1) < 0.88 * (q.2 + w.2) {
                            hit = true;
                        }
                    }
                }
            }
        }
        if hit {
            hits += 1;
        }
    }
    hits as f64 / n as f64
}
pub fn clear(k: &Kind, g: f64) -> f64 {
    let f = &k.form;
    let b =
        ::body::body::Body::grow(&f.record(), &crate::shelf, ::body::body::Who { seed: f.seed & 0xffff, ..Default::default() });
    let feet = b.marks.iter().filter(|m| m.name.starts_with("foot")).count();
    if feet < 2 {
        return 0.0;
    }
    let x = f.middle();
    let r = Rig::new(
        &b,
        motion::math::V(x, 0.0, f.chest * 0.8 * if f.build == crate::form::Build::Hung { -1.0 } else { 1.0 }),
        k.mass,
        g,
        f.seed & 0xffff,
    );
    if r.limbs.is_empty() || r.mode.flies() {
        return 0.0;
    }
    let flat = |_: f64, _: f64| 0.0;
    let way = r.way(vec![Act { t: 0.0, speed: r.stroll(), yaw: 0.0, over: 1.0, bow: 0.0 }], 0.0, 0.0, 4.0, &flat);
    tangled(&b, &r, k, &way, &flat)
}
pub fn fault(a: &Animal, k: &Kind, w: &World) -> Option<String> {
    let r = &a.rig;
    let q = r.mass / k.mass;
    if !(0.45..2.2).contains(&q) {
        return Some(format!("weighs {q:.2} of what it should: something is missing or merged"));
    }
    if k.mass > law::heaviest(w) {
        return Some("too heavy for its legs in this pull".into());
    }
    if !r.limbs.is_empty() && !r.mode.flies() {
        let feet: Vec<motion::math::V> =
            r.limbs.iter().map(|l| *l.rest.last().expect("every limb starts with its root joint")).collect();
        let (lo, hi) = feet.iter().fold((1e9f64, -1e9f64), |q, p| (q.0.min(p.0), q.1.max(p.0)));
        let room = 0.16 * r.hip + 0.03 * k.form.len;
        if r.com.0 < lo - room || r.com.0 > hi + room {
            return Some(format!("tips over: mass {:.2} m outside its feet", (lo - r.com.0).max(r.com.0 - hi)));
        }
        let flat = |_: f64, _: f64| 0.0;
        let v = r.stroll();
        let way = r.way(vec![Act { t: 0.0, speed: v, yaw: 0.0, over: 1.0, bow: 0.0 }], 0.0, 0.0, 3.0, &flat);
        let j = judge::walk(a, &way, 0.0, 2.0, 24.0, &flat);
        if j.slide > 0.02 * r.hip {
            return Some(format!("feet slide {:.0} mm", j.slide * 1e3));
        }
        if j.short > 0.04 * r.hip {
            return Some("legs too short for its own stride".into());
        }
        let c = tangle(a, k, &way, &flat);
        if c > 0.20 {
            return Some(format!("legs run into each other for {:.0} % of a stride", c * 100.0));
        }
        if j.joint > 12.0 {
            return Some(format!("{} bends {:.0} degrees too far", j.worst_joint, j.joint));
        }
    }
    if let (Life::Grazer | Life::Sifter | Life::Tank | Life::Wader, Some(h)) = (k.life, &k.form.head) {
        let f = &k.form;
        let long = f.neck + h.len + f.arch.abs() * 0.0;
        let arms = f.limbs.iter().any(|l| matches!(l.job, form::Use::Hand(_)));
        if long + 0.35 * f.deep + 0.25 * f.len < f.chest * 0.92 && !arms {
            return Some(format!("mouth cannot reach the ground: {:.2} m of neck and head at {:.2} m", long, f.chest));
        }
    }
    if k.life == Life::Browser && k.form.chest + k.form.neck < 0.5 * w.tall.min(2.0) {
        return Some("cannot reach leaves".into());
    }
    None
}
pub const LEARNED: ([f64; 9], [f64; 9], f64) = (
    [-4.263, -0.568, -1.414, -3.141, -5.597, -3.140, -0.822, 1.134, 0.0],
    [7.129, -2.301, -0.195, 2.830, 1.260, -7.781, 1.132, -2.678, 0.0],
    5.811 + 2.2,
);
pub fn score(m: &Mark) -> f64 {
    let (a, b, c) = LEARNED;
    m.x.iter().enumerate().map(|(i, x)| a[i] * x + b[i] * x * x).sum::<f64>() + c
}
