use crate::{course::*, hydro::*, land::G, vector::*, pat::*, stretch::*};
pub struct Grid {
    pub n: usize,
    pub d: f32,
    pub h: Vec<f32>,
}
impl Grid {
    fn at(&self, x: f32, y: f32) -> (f32, f32) {
        let c = 0.5 * (self.n - 1) as f32;
        let (u, v) = (x / self.d + c, y / self.d + c);
        let m = (self.n - 1) as f32;
        if !(u > 1.0 && v > 1.0 && u < m - 1.0 && v < m - 1.0) {
            return (0.0, 0.0);
        }
        let (i, j) = (u as usize, v as usize);
        let w = |t: f32| {
            [
                (1.0 - t).powi(3) / 6.0,
                (3.0 * t * t * t - 6.0 * t * t + 4.0) / 6.0,
                (-3.0 * t * t * t + 3.0 * t * t + 3.0 * t + 1.0) / 6.0,
                t * t * t / 6.0,
            ]
        };
        let (a, b) = (w(u - i as f32), w(v - j as f32));
        let mut s = 0.0;
        for q in 0..4 {
            for p in 0..4 {
                s += a[p] * b[q] * self.h[(j + q - 1) * self.n + i + p - 1];
            }
        }
        (s, smooth(1.0, 0.10 * m, u.min(v).min(m - u).min(m - v)))
    }
}
pub struct Threads {
    s: Vec<[f32; 6]>,
    cell: f32,
    map: std::collections::HashMap<(i32, i32), Vec<u32>>,
}
impl Threads {
    fn new(s: Vec<[f32; 6]>, cell: f32) -> Threads {
        let mut map: std::collections::HashMap<(i32, i32), Vec<u32>> = Default::default();
        for (k, q) in s.iter().enumerate() {
            let f = |x: f32| (x / cell).floor() as i32;
            for j in f(q[1].min(q[3]))..=f(q[1].max(q[3])) {
                for i in f(q[0].min(q[2]))..=f(q[0].max(q[2])) {
                    map.entry((i, j)).or_default().push(k as u32);
                }
            }
        }
        Threads { s, cell, map }
    }
    pub fn share(&self, x: f32, y: f32, fp: f32) -> f32 {
        let (x, y) = (
            x + 75.0 * g2(x / 330.0, y / 330.0, 14) + 22.0 * g2(x / 95.0, y / 95.0, 15),
            y + 75.0 * g2(x / 330.0, y / 330.0, 16) + 22.0 * g2(x / 95.0, y / 95.0, 17),
        );
        let r = 0.5 * fp + 20.0;
        let f = |x: f32| (x / self.cell).floor() as i32;
        let mut o = 0.0f32;
        for j in f(y - r)..=f(y + r) {
            for i in f(x - r)..=f(x + r) {
                if let Some(v) = self.map.get(&(i, j)) {
                    for &k in v {
                        let q = &self.s[k as usize];
                        let (ex, ey) = (q[2] - q[0], q[3] - q[1]);
                        let t = (((x - q[0]) * ex + (y - q[1]) * ey) / (ex * ex + ey * ey).max(1e-9))
                            .clamp(0.0, 1.0);
                        let d = (q[0] + t * ex - x).hypot(q[1] + t * ey - y);
                        let h = 0.5 * (q[4] + (q[5] - q[4]) * t);
                        o = o.max(((h.min(d + 0.5 * fp) - (-h).max(d - 0.5 * fp)).max(0.0) / fp).min(1.0));
                    }
                }
            }
        }
        o
    }
}
pub struct Planet {
    pub grids: Vec<Grid>,
    pub small: Threads,
    pub q: f32,
}
impl Planet {
    pub fn height(&self, x: f32, y: f32) -> f32 {
        let mut z = 0.0;
        let mut left = 1.0;
        for g in &self.grids {
            let (h, w) = g.at(x, y);
            if w > 0.0 {
                z += left * w * h;
                left *= 1.0 - w;
                if left <= 0.0 {
                    break;
                }
            }
        }
        z / (1.0 - left).max(1e-6) - (x * x + y * y) / (2.0 * R)
    }
    /// source: ESTIMATE, planet-land reflectances
    pub fn cover(&self, x: f32, y: f32, fp: f32, near_river: f32, wild: f32, g: &mut G) {
        let e = fp.max(12.0);
        let h = self.height(x, y) + (x * x + y * y) / (2.0 * R);
        let sl = ((self.height(x + e, y) - self.height(x - e, y))
            .hypot(self.height(x, y + e) - self.height(x, y - e)))
            / (2.0 * e);
        let n = 0.6 * g2(x / 420.0, y / 420.0, 5)
            + 0.35 * g2(x / 130.0, y / 130.0, 6)
            + 0.25 * g2(x / 41.0, y / 41.0, 7);
        if h < 0.0 {
            return;
        }
        let wood = smooth(0.0, 0.16, n + 0.55 * smooth(0.06, 0.3, sl) - 0.10)
            * smooth(2050.0, 1700.0, h + 260.0 * n)
            * smooth(1.15, 0.75, sl)
            * smooth(0.5, 1.2, near_river + 0.4 * n)
            * wild;
        let rock = smooth(0.62, 1.0, sl + 0.25 * n);
        let snow = smooth(2850.0, 3350.0, h + 350.0 * n - 500.0 * sl) * smooth(1.2, 0.7, sl);
        let grass = mix(
            V(0.075, 0.098, 0.034),
            V(0.135, 0.125, 0.058),
            sat(0.45 + 0.9 * g2(x / 260.0, y / 260.0, 9) + (h - 900.0) / 2500.0),
        );
        let mut c = mix(grass, V(0.19, 0.175, 0.155) * (1.0 + 0.3 * g2(x / 50.0, y / 50.0, 8)), rock);
        let mut lift = 0.0;
        if wood > 0.01 {
            let q = cell2(x / 7.5, y / 7.5, 11, 0.9);
            let there = smooth(0.0, 0.25, wood - 0.75 * bit(q.id, 4) * (1.0 - wood));
            let crown = (1.0 - (q.d1 / 0.62).powi(2)).max(0.0).powf(0.8);
            let fine = smooth(9.0, 2.5, fp);
            let tall = 9.0 + 9.0 * bit(q.id, 5);
            lift = there
                * (fine * tall * (0.40 + 0.60 * crown) * (1.0 + 0.20 * rough2(x, y, 3.2, 0.5, fp, 14))
                    + (1.0 - fine) * 9.0 * wood)
                + there * 1.6 * rough2(x, y, 2.4, 0.5, fp, 12);
            let tree = mix(V(0.036, 0.056, 0.018), V(0.066, 0.088, 0.028), bit(q.id, 6));
            let gap = 1.0 - 0.6 * fine * (1.0 - crown);
            c = mix(c, mix(V(0.036, 0.050, 0.018), tree * gap, fine), there);
        }
        c = mix(c, V(0.78, 0.80, 0.82), snow);
        g.c = c * (1.0 + 0.10 * n);
        g.z += lift;
        g.a = 1.0;
    }
}

pub const R: f32 = 6.371e6;
pub struct Land {
    pub grids: Vec<Grid>,
    pub segs: Vec<[f32; 6]>,
    pub line: Vec<[f32; 4]>,
    pub q: f32,
}

const STEPS: [f32; 4] = [0.002, 0.005, 0.05, 0.5];
pub const PLACE: f32 = 0.25;
pub const WIDTH: f32 = 1.0 / 64.0;
pub fn guess(h: &[i32], n: usize, k: usize) -> i32 {
    let (i, j) = (k % n, k / n);
    match (i > 0, j > 0) {
        (true, true) => h[k - 1].wrapping_add(h[k - n]).wrapping_sub(h[k - n - 1]),
        (true, false) => h[k - 1],
        (false, true) => h[k - n],
        _ => 0,
    }
}
#[cfg(test)]
pub fn pack(l: &Land) -> Vec<u8> {
    let mut o: Vec<u8> = vec![];
    fn int(o: &mut Vec<u8>, v: i32) {
        let mut u = ((v << 1) ^ (v >> 31)) as u32;
        while u > 127 {
            o.push(u as u8 | 128);
            u >>= 7;
        }
        o.push(u as u8);
    }
    let word = |o: &mut Vec<u8>, v: u32| o.extend(v.to_le_bytes());
    word(&mut o, l.grids.len() as u32);
    for (g, step) in l.grids.iter().zip(STEPS) {
        word(&mut o, g.n as u32);
        word(&mut o, g.d.to_bits());
        word(&mut o, step.to_bits());
        let h: Vec<i32> = g.h.iter().map(|x| (x / step).round() as i32).collect();
        for k in 0..h.len() {
            int(&mut o, h[k] - guess(&h, g.n, k));
        }
    }
    word(&mut o, l.segs.len() as u32);
    let mut last = [0i32; 2];
    let r = |x: f32, s: f32| (x / s).round() as i32;
    for s in &l.segs {
        let (a, b) = ([r(s[0], PLACE), r(s[1], PLACE)], [r(s[2], PLACE), r(s[3], PLACE)]);
        for v in [a[0] - last[0], a[1] - last[1], b[0] - a[0], b[1] - a[1], r(s[4], WIDTH), r(s[5], WIDTH)] {
            int(&mut o, v);
        }
        last = a;
    }
    word(&mut o, l.q.to_bits());
    word(&mut o, l.line.len() as u32);
    for p in &l.line {
        for v in p {
            word(&mut o, v.to_bits());
        }
    }
    o
}
#[cfg(test)]
pub fn read_old(path: &str) -> Land {
    let d = std::fs::read(path).unwrap();
    let u = |o: usize| u32::from_le_bytes(d[o..o + 4].try_into().unwrap());
    let f = |o: usize| f32::from_bits(u(o));
    let mut o = 4;
    let mut grids = vec![];
    for _ in 0..u(0) {
        let n = u(o) as usize;
        let c = f(o + 4);
        o += 8;
        let h: Vec<f32> = (0..n * n).map(|k| f(o + 4 * k)).collect();
        o += 12 * n * n;
        grids.push(Grid { n, d: c, h });
    }
    let mut segs = vec![];
    let mut reach9 = vec![];
    for lev in 0..2 {
        let n = u(o + 4) as usize;
        o += 8;
        let p: Vec<[f32; 4]> = (0..n)
            .map(|k| [f(o + 16 * k), f(o + 16 * k + 4), f(o + 16 * k + 8), f(o + 16 * k + 12)])
            .collect();
        o += 16 * n;
        for k in 0..n {
            let r = u(o + 4 * k) as i32;
            if r < 0 {
                continue;
            }
            let (a, b) = (p[k], p[r as usize]);
            if (a[0] - b[0]).hypot(a[1] - b[1]) > 1500.0 {
                continue;
            }
            let w = |q: f32| 4.0 * q.sqrt();
            segs.push([a[0], a[1], b[0], b[1], w(a[3]), w(b[3])]);
            if lev == 1 {
                reach9.push((a[0], a[1]));
            }
        }
        o += 4 * n;
    }
    let n = u(o) as usize;
    o += 4;
    let mut p: Vec<[f32; 4]> =
        (0..n).map(|k| [f(o + 16 * k), f(o + 16 * k + 4), f(o + 16 * k + 8), f(o + 16 * k + 12)]).collect();
    p.reverse();
    for i in 1..p.len() {
        p[i][2] = p[i][2].min(p[i - 1][2]);
        p[i][3] = p[i][3].max(p[i - 1][3]);
    }
    ease(&mut p, 12);
    let land = Planet { grids, small: Threads::new(vec![], 1.0), q: p[p.len() / 2][3] };
    let hold = |x: f32, y: f32| {
        let e = 160.0;
        let l = &land;
        let z = l.height(x, y);
        let rise = [(e, 0.0), (-e, 0.0), (0.0, e), (0.0, -e)]
            .iter()
            .map(|q| (l.height(x + q.0, y + q.1) - z).max(0.0))
            .fold(0.0, f32::max);
        smooth(45.0, 8.0, rise)
    };
    let w0 = 62.0;
    let (mut p, lakes) = bends(p, w0, 170, 0.22, &hold, 5);
    let _ = (lakes, reach9);
    let q = land.q;
    Land { grids: land.grids, segs, line: p, q }
}
pub fn load(l: Land) -> (&'static Planet, &'static Stretch) {
    let (mut p, segs) = (l.line, l.segs);
    let land = Planet { grids: l.grids, small: Threads::new(vec![], 1.0), q: l.q };
    for q in p.iter_mut() {
        q[2] -= (q[0] * q[0] + q[1] * q[1]) / (2.0 * R);
    }
    for i in 1..p.len() {
        p[i][2] = p[i][2].min(p[i - 1][2] - 0.02);
    }
    let size = |q: f32, s: f32| {
        let h = Hydro::new(q, s.max(2e-4), 0.06 + 6.0 * s, 9.81);
        h
    };
    let c = Course::new(&p, &size);
    let segs: Vec<[f32; 6]> = segs
        .into_iter()
        .filter(|s| {
            c.near(0.5 * (s[0] + s[2]), 0.5 * (s[1] + s[3]), 520.0)
                .map_or(true, |a| s[4] < 0.55 * a.v.w && a.n.abs() > 60.0)
        })
        .collect();
    let land: &'static Planet = Box::leak(Box::new(Planet { small: Threads::new(segs, 700.0), ..land }));
    let st = Stuff {
        bank: 1.7,
        bar: 1.0,
        riffle: 0.3,
        mid: 0.045,
        big: (0.7, 0.03),
        hills: 0.5,
        ..crate::scenes2::stuff()
    };
    (
        land,
        Box::leak(Box::new(Stretch {
            c,
            st,
            seed: 91,
            g: 9.81,
            land: Box::new(move |x, y| land.height(x, y)),
            plain: 5.0,
            lakes: vec![],
            r: 520.0,
            free: None,
            stage: 0.0,
        })),
    )
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn packs_the_land() {
        let Ok(old) = std::env::var("RIVER_OLD") else { return };
        let l = read_old(&old);
        let b = pack(&l);
        let m = crate::packed::unpack(&b).unwrap();
        println!(
            "{} bytes; {} lesser streams, {} points of the main one",
            b.len(),
            m.segs.len(),
            m.line.len()
        );
        for (a, c) in l.grids.iter().zip(&m.grids) {
            println!(
                "grid of {} m: off by at most {} m",
                a.d,
                a.h.iter().zip(&c.h).map(|(x, y)| (x - y).abs()).fold(0.0, f32::max)
            );
        }
        assert_eq!(l.line, m.line);
        for (a, c) in l.segs.iter().zip(&m.segs) {
            for k in 0..6 {
                assert!((a[k] - c[k]).abs() < 0.13);
            }
        }
        std::fs::write(std::env::var("RIVER_LAND").unwrap(), b).unwrap();
    }
    #[test]
    fn distance_to_the_river_has_no_steps() {
        let Ok(f) = std::env::var("RIVER_LAND") else { return };
        let (_, s) = load(crate::packed::unpack(&std::fs::read(f).unwrap()).unwrap());
        let m = s.c.near(0.0, 0.0, 1e6).unwrap();
        let mut r = Rng::new(5, 5);
        for _ in 0..60 {
            let (x, y) = (m.v.x + 900.0 * (r.u() - 0.5), m.v.y + 900.0 * (r.u() - 0.5));
            let a = 6.28 * r.u();
            let mut last: Option<At> = None;
            for i in 0..400 {
                let (px, py) = (x + a.cos() * i as f32, y + a.sin() * i as f32);
                let q = s.c.near(px, py, 520.0);
                if let (Some(a), Some(b)) = (last, q) {
                    assert!(
                        (a.n.abs() - b.n.abs()).abs() < 1.5,
                        "at {px} {py}: {} {} (s {} {}), cell {}",
                        a.n,
                        b.n,
                        a.s,
                        b.s,
                        0
                    );
                }
                last = q;
            }
        }
    }
}
