use crate::m::*;
#[inline(always)]
pub fn hash(x: i32, y: i32, z: i32, s: u32) -> u32 {
    let mut h = (x as u32).wrapping_mul(0x8da6b343)
        ^ (y as u32).wrapping_mul(0xd8163841)
        ^ (z as u32).wrapping_mul(0xcb1ab31f)
        ^ s.wrapping_mul(0x9e3779b1);
    h = (h ^ (h >> 15)).wrapping_mul(0x2c1b3c6d);
    h = (h ^ (h >> 12)).wrapping_mul(0x297a2d39);
    h ^ (h >> 15)
}

#[inline(always)]
pub fn bit(h: u32, k: u32) -> f32 {
    let q = (h ^ k.wrapping_mul(0x9e3779b9)).wrapping_mul(0x85ebca6b);
    let q = (q ^ (q >> 13)).wrapping_mul(0xc2b2ae35);
    ((q ^ (q >> 16)) >> 8) as f32 * (1.0 / 16777216.0)
}
#[inline(always)]
fn grad(h: u32, x: f32, y: f32, z: f32) -> f32 {
    let (u, v) = match h & 3 {
        0 => (x, y),
        1 => (y, z),
        2 => (z, x),
        _ => (x + 0.3 * z, y - 0.3 * z),
    };
    (if h & 4 > 0 { u } else { -u }) + (if h & 8 > 0 { v } else { -v })
}
#[inline(always)]
fn quint(t: f32) -> f32 {
    t * t * t * (t * (t * 6.0 - 15.0) + 10.0)
}

pub fn gn(p: V, s: u32) -> f32 {
    let (fx, fy, fz) = (p.0.floor(), p.1.floor(), p.2.floor());
    let (x, y, z) = (p.0 - fx, p.1 - fy, p.2 - fz);
    let (i, j, k) = (fx as i32, fy as i32, fz as i32);
    let (u, v, w) = (quint(x), quint(y), quint(z));
    let l = |a: f32, b: f32, t: f32| a + (b - a) * t;
    let g =
        |a: i32, b: i32, c: i32| grad(hash(i + a, j + b, k + c, s), x - a as f32, y - b as f32, z - c as f32);
    l(
        l(l(g(0, 0, 0), g(1, 0, 0), u), l(g(0, 1, 0), g(1, 1, 0), u), v),
        l(l(g(0, 0, 1), g(1, 0, 1), u), l(g(0, 1, 1), g(1, 1, 1), u), v),
        w,
    )
}
pub fn g2(x: f32, y: f32, s: u32) -> f32 {
    let (fx, fy) = (x.floor(), y.floor());
    let (a, b) = (x - fx, y - fy);
    let (i, j) = (fx as i32, fy as i32);
    let (u, v) = (quint(a), quint(b));
    let g = |p: i32, q: i32| {
        let t = hash(i + p, j + q, 0, s);
        let (x, y) = (a - p as f32, b - q as f32);
        match t & 7 {
            0 => x + 0.4 * y,
            1 => -x + 0.4 * y,
            2 => y - 0.4 * x,
            3 => -y - 0.4 * x,
            4 => 0.8 * (x + y),
            5 => 0.8 * (x - y),
            6 => 0.8 * (-x - y),
            _ => 0.8 * (y - x),
        }
    };
    let l = |a: f32, b: f32, t: f32| a + (b - a) * t;
    1.25 * l(l(g(0, 0), g(1, 0), u), l(g(0, 1), g(1, 1), u), v)
}
pub fn rough3(p: V, l: f32, hur: f32, fp: f32, s: u32) -> f32 {
    let (mut o, mut a, mut l, mut k) = (0.0, 1.0, l, 0);
    let q = 0.5f32.powf(hur);
    while l > 2.0 * fp && k < 12 {
        let f = smooth(2.0, 4.0, l / fp);
        let c = k as f32 * 1.7;
        o += f * a * gn(V(p.0 / l + c, p.1 / l - c, p.2 / l + 0.5 * c), s + k);
        a *= q;
        l *= 0.5;
        k += 1;
    }
    o
}
pub fn rough2(x: f32, y: f32, l: f32, hur: f32, fp: f32, s: u32) -> f32 {
    let (mut o, mut a, mut l, mut k) = (0.0, 1.0, l, 0u32);
    let q = 0.5f32.powf(hur);
    let (mut x, mut y) = (x, y);
    while l > 2.0 * fp && k < 14 {
        let f = smooth(2.0, 4.0, l / fp);
        o += f * a * g2(x / l, y / l, s + k);
        a *= q;
        l *= 0.5;
        k += 1;
        let t = 0.8 * x - 0.6 * y;
        y = 0.6 * x + 0.8 * y;
        x = t;
    }
    o
}
#[derive(Clone, Copy)]
pub struct Cell {
    pub d1: f32,
    pub d2: f32,
    pub e: f32,
    pub id: u32,
    pub c: V,
}
pub fn cell2(x: f32, y: f32, s: u32, jit: f32) -> Cell {
    let (i, j) = (x.floor() as i32, y.floor() as i32);
    let mut r = [(9.0f32, 0u32, V::default()); 2];
    for b in -1..2 {
        for a in -1..2 {
            let h = hash(i + a, j + b, 7, s);
            let c = V(
                (i + a) as f32 + 0.5 + jit * (bit(h, 1) - 0.5),
                (j + b) as f32 + 0.5 + jit * (bit(h, 2) - 0.5),
                0.0,
            );
            let d = (c.0 - x) * (c.0 - x) + (c.1 - y) * (c.1 - y);
            if d < r[0].0 {
                r[1] = r[0];
                r[0] = (d, h, c);
            } else if d < r[1].0 {
                r[1] = (d, h, c);
            }
        }
    }
    Cell {
        d1: r[0].0.sqrt(),
        d2: r[1].0.sqrt(),
        e: (r[1].0 - r[0].0) / (2.0 * (r[1].2 - r[0].2).len().max(1e-6)),
        id: r[0].1,
        c: r[0].2,
    }
}
pub fn cell3(p: V, s: u32) -> Cell {
    let (i, j, k) = (p.0.floor() as i32, p.1.floor() as i32, p.2.floor() as i32);
    let mut r = [(9.0f32, 0u32, V::default()); 2];
    for c in -1..2 {
        for b in -1..2 {
            for a in -1..2 {
                let h = hash(i + a, j + b, k + c, s);
                let q = V((i + a) as f32 + bit(h, 1), (j + b) as f32 + bit(h, 2), (k + c) as f32 + bit(h, 3));
                let d = (q - p).dot(q - p);
                if d < r[0].0 {
                    r[1] = r[0];
                    r[0] = (d, h, q);
                } else if d < r[1].0 {
                    r[1] = (d, h, q);
                }
            }
        }
    }
    Cell {
        d1: r[0].0.sqrt(),
        d2: r[1].0.sqrt(),
        e: (r[1].0 - r[0].0) / (2.0 * (r[1].2 - r[0].2).len().max(1e-6)),
        id: r[0].1,
        c: r[0].2,
    }
}
/// source: Tricard et al. 2019 phasor noise (phase 0..1)
pub fn waves(x: f32, y: f32, dir: f32, spread: f32, s: u32) -> (f32, f32) {
    let w = 2.6;
    let (i, j) = ((x / w).floor() as i32, (y / w).floor() as i32);
    let (mut re, mut im, mut sum) = (0.0f32, 0.0f32, 0.0f32);
    for b in -1..2 {
        for a in -1..2 {
            let h = hash(i + a, j + b, 11, s);
            let (px, py) = (((i + a) as f32 + bit(h, 1)) * w - x, ((j + b) as f32 + bit(h, 2)) * w - y);
            let d = (px * px + py * py) / (w * w);
            let g = (1.0 - d).max(0.0);
            let g = g * g * g;
            if g <= 0.0 {
                continue;
            }
            let t = dir + spread * (bit(h, 3) - 0.5);
            let f = 1.0 + 0.24 * (bit(h, 4) - 0.5);
            let k = 6.2831853 * f;
            let base = 6.2831853 * ((x + px) * dir.cos() + (y + py) * dir.sin());
            let ph = -(px * t.cos() + py * t.sin()) * k + base + 0.9 * (bit(h, 5) - 0.5);
            re += g * ph.cos();
            im += g * ph.sin();
            sum += g;
        }
    }
    let a = im.atan2(re) / 6.2831853;
    (a - a.floor(), (re * re + im * im).sqrt() / sum.max(1e-6))
}
pub struct Plates {
    polys: Vec<Vec<(f32, f32)>>,
    grid: Vec<Vec<u32>>,
    n: usize,
    size: f32,
    pub width: f32,
}
impl Plates {
    pub fn new(size: f32, width: f32, seed: u64) -> Plates {
        let mut r = Rng::new(seed, 77);
        let mut todo = vec![vec![(0.0, 0.0), (size, 0.0), (size, size), (0.0, size)]];
        let mut done: Vec<Vec<(f32, f32)>> = vec![];
        while let Some(p) = todo.pop() {
            let area = {
                let mut a = 0.0;
                for k in 0..p.len() {
                    let (b, c) = (p[k], p[(k + 1) % p.len()]);
                    a += b.0 * c.1 - c.0 * b.1;
                }
                a.abs() * 0.5
            };
            let goal = width * width * (0.35 + 1.5 * r.u() * r.u());
            if area < goal.max(1e-9) || p.len() < 3 {
                done.push(p);
                continue;
            }
            let mut e = 0;
            let mut l = 0.0;
            for k in 0..p.len() {
                let (b, c) = (p[k], p[(k + 1) % p.len()]);
                let q = (b.0 - c.0).hypot(b.1 - c.1);
                if q > l {
                    l = q;
                    e = k;
                }
            }
            let (b, c) = (p[e], p[(e + 1) % p.len()]);
            let t = 0.5 + 0.42 * (r.u() - 0.5);
            let at = (b.0 + (c.0 - b.0) * t, b.1 + (c.1 - b.1) * t);
            let a = ((c.1 - b.1).atan2(c.0 - b.0)) + 1.5708 + 0.34 * (r.u() - 0.5);
            let nrm = (-(a.sin()), a.cos());
            let side = |q: (f32, f32)| (q.0 - at.0) * nrm.0 + (q.1 - at.1) * nrm.1;
            let (mut u, mut v) = (vec![], vec![]);
            for k in 0..p.len() {
                let (b, c) = (p[k], p[(k + 1) % p.len()]);
                let (sb, sc) = (side(b), side(c));
                if sb >= 0.0 {
                    u.push(b);
                } else {
                    v.push(b);
                }
                if (sb >= 0.0) != (sc >= 0.0) {
                    let t = sb / (sb - sc);
                    let m = (b.0 + (c.0 - b.0) * t, b.1 + (c.1 - b.1) * t);
                    u.push(m);
                    v.push(m);
                }
            }
            if u.len() < 3 || v.len() < 3 {
                done.push(p);
                continue;
            }
            todo.push(u);
            todo.push(v);
        }
        let n = ((size / width) as usize).max(1);
        let mut grid = vec![vec![]; n * n];
        for (k, p) in done.iter().enumerate() {
            let (mut a, mut b, mut c, mut d) = (1e9f32, 1e9f32, -1e9f32, -1e9f32);
            for q in p {
                a = a.min(q.0);
                b = b.min(q.1);
                c = c.max(q.0);
                d = d.max(q.1);
            }
            let f = |x: f32| ((x / size * n as f32) as usize).min(n - 1);
            for j in f(b)..=f(d) {
                for i in f(a)..=f(c) {
                    grid[j * n + i].push(k as u32);
                }
            }
        }
        Plates { polys: done, grid, n, size, width }
    }

    pub fn at(&self, x: f32, y: f32) -> (f32, u32) {
        let f = |v: f32| {
            let q = (v / self.size + 0.5).rem_euclid(2.0);
            (if q > 1.0 { 2.0 - q } else { q }) * self.size * 0.99999
        };
        let (x, y) = (f(x), f(y));
        let (i, j) = (
            ((x / self.size * self.n as f32) as usize).min(self.n - 1),
            ((y / self.size * self.n as f32) as usize).min(self.n - 1),
        );
        let mut best = (-1e9, 0);
        for &k in &self.grid[j * self.n + i] {
            let p = &self.polys[k as usize];
            let mut e = 1e9f32;
            for q in 0..p.len() {
                let (b, c) = (p[q], p[(q + 1) % p.len()]);
                let l = (c.0 - b.0).hypot(c.1 - b.1).max(1e-9);
                e = e.min(((c.0 - b.0) * (y - b.1) - (c.1 - b.1) * (x - b.0)) / l);
            }
            if e > best.0 {
                best = (e, k);
            }
        }
        best
    }
}
