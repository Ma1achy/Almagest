use crate::m::*;
#[inline(always)]
pub fn hash(a: i32, b: i32, c: i32, s: u32) -> u32 {
    let mut h = (a as u32).wrapping_mul(0x8da6b343)
        ^ (b as u32).wrapping_mul(0xd8163841)
        ^ (c as u32).wrapping_mul(0xcb1ab31f)
        ^ s.wrapping_mul(0x9e3779b9);
    h = (h ^ (h >> 15)).wrapping_mul(0x2c1b3c6d);
    h = (h ^ (h >> 12)).wrapping_mul(0x297a2d39);
    h ^ (h >> 15)
}

#[inline(always)]
pub fn bit(h: u32, k: u32) -> f32 {
    let mut x = h ^ k.wrapping_mul(0x9e3779b9).wrapping_add(0x7f4a7c15);
    x = (x ^ (x >> 16)).wrapping_mul(0x45d9f3b);
    x = (x ^ (x >> 16)).wrapping_mul(0x45d9f3b);
    ((x ^ (x >> 16)) >> 8) as f32 * (1.0 / 16777216.0)
}
#[inline(always)]
pub fn bell(h: u32, k: u32) -> f32 {
    (bit(h, k) + bit(h, k + 101) + bit(h, k + 202) + bit(h, k + 303) - 2.0) * 1.732
}
#[inline(always)]
fn grad(h: u32, x: f32, y: f32, z: f32) -> f32 {
    match h & 15 {
        0 => x + y,
        1 => y - x,
        2 => x - y,
        3 => -x - y,
        4 => x + z,
        5 => z - x,
        6 => x - z,
        7 => -x - z,
        8 => y + z,
        9 => z - y,
        10 => y - z,
        11 => -y - z,
        12 => x + y,
        13 => y - x,
        14 => z - y,
        _ => -y - z,
    }
}
#[cfg(test)]
thread_local! { pub static WORK: std::cell::Cell<[u64; 2]> = const { std::cell::Cell::new([0; 2]) }; }
#[cfg(test)]
fn count(i: usize) {
    WORK.with(|w| {
        let mut v = w.get();
        v[i] += 1;
        w.set(v);
    });
}

pub fn gn(p: V, s: u32) -> f32 {
    #[cfg(test)]
    count(0);
    let (i, j, k) = (p.0.floor(), p.1.floor(), p.2.floor());
    let (x, y, z) = (p.0 - i, p.1 - j, p.2 - k);
    let q = |t: f32| t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
    let (u, v, w) = (q(x), q(y), q(z));
    let (i, j, k) = (i as i32, j as i32, k as i32);
    let g = |a: i32, b: i32, c: i32| {
        grad(hash(i + a, j + b, k + c, s) >> 7, x - a as f32, y - b as f32, z - c as f32)
    };
    let l = |a: f32, b: f32, t: f32| a + (b - a) * t;
    l(
        l(l(g(0, 0, 0), g(1, 0, 0), u), l(g(0, 1, 0), g(1, 1, 0), u), v),
        l(l(g(0, 0, 1), g(1, 0, 1), u), l(g(0, 1, 1), g(1, 1, 1), u), v),
        w,
    )
}
#[inline(always)]
fn turn(p: V) -> V {
    V(p.0 * 1.62 + p.1 * 1.17 + 3.71, p.1 * 1.62 - p.0 * 1.17 + 1.37, p.2 * 2.0 + 5.13)
}
pub fn fbm(mut p: V, h: f32, fp: f32, s: u32) -> f32 {
    let (mut a, mut l, mut o) = (1.0f32, 1.0f32, 0.0f32);
    for k in 0..14 {
        if l < 2.0 * fp {
            break;
        }
        let w = sat(l / (2.0 * fp) - 1.0).min(1.0);
        o += a * w * gn(p, s + k);
        a *= h;
        l *= 0.5;
        p = turn(p);
    }
    o
}

pub fn grain(p: V, big: f32, fp: f32, s: u32) -> f32 {
    0.62 * fbm(p * (1.0 / big), 0.90, 0.6 * fp / big, s)
}

pub fn ridge(mut p: V, h: f32, n: u32, s: u32) -> f32 {
    let (mut a, mut o, mut t) = (1.0f32, 0.0f32, 0.0f32);
    let mut w = 1.0;
    for k in 0..n {
        let r = 1.0 - (gn(p, s + k).powi(2) + 0.006).sqrt() * 1.6;
        let r = r.max(0.0).powi(2);
        o += a * r * w;
        t += a;
        w = sat(r * 1.6);
        a *= h;
        p = turn(p);
    }
    o / t
}
pub fn cell2(x: f32, y: f32, jit: f32, s: u32) -> (f32, f32, u32, f32, f32) {
    let (i, j) = (x.floor() as i32, y.floor() as i32);
    let mut b = (9.0f32, 0u32, 0.0f32, 0.0f32);
    let mut c = [(0.0f32, 0.0f32); 25];
    let mut n = 0;
    for dj in -2..=2 {
        for di in -2..=2 {
            let h = hash(i + di, j + dj, 0, s);
            let px = (i + di) as f32 + 0.5 + jit * (bit(h, 1) - 0.5) - x;
            let py = (j + dj) as f32 + 0.5 + jit * (bit(h, 2) - 0.5) - y;
            let d = px * px + py * py;
            c[n] = (px, py);
            n += 1;
            if d < b.0 {
                b = (d, h, px, py);
            }
        }
    }
    let mut e = 9.0f32;
    for q in &c {
        let (dx, dy) = (q.0 - b.2, q.1 - b.3);
        let l = dx * dx + dy * dy;
        if l < 1e-9 {
            continue;
        }
        let v = 0.5 * ((q.0 + b.2) * dx + (q.1 + b.3) * dy) / l.sqrt();
        e = e.min(v);
    }
    (b.0.sqrt(), e, b.1, b.2, b.3)
}

pub fn facet(p: V, tilt: f32, s: u32) -> f32 {
    #[cfg(test)]
    count(1);
    let (i, j, k) = (p.0.floor() as i32, p.1.floor() as i32, p.2.floor() as i32);
    let (mut b, mut o) = (9.0f32, 0.0f32);
    for c in -1..=1 {
        for q in -1..=1 {
            for a in -1..=1 {
                let h = hash(i + a, j + q, k + c, s);
                let d = V(
                    p.0 - (i + a) as f32 - 0.1 - 0.8 * bit(h, 1),
                    p.1 - (j + q) as f32 - 0.1 - 0.8 * bit(h, 2),
                    p.2 - (k + c) as f32 - 0.1 - 0.8 * bit(h, 3),
                );
                let l = d.dot(d);
                if l < b {
                    b = l;
                    o = (bit(h, 4) - 0.5)
                        + tilt
                            * (d.0 * (bit(h, 5) - 0.5) + d.1 * (bit(h, 6) - 0.5) + d.2 * (bit(h, 7) - 0.5))
                            * 2.0;
                }
            }
        }
    }
    o
}
pub fn crest2(x: f32, y: f32, s: u32) -> f32 {
    let (i, j) = (x.floor() as i32, y.floor() as i32);
    let mut b = 9.0f32;
    for q in -2..=2 {
        for a in -2..=2 {
            let h = hash(i + a, j + q, 3, s);
            let (dx, dy) = ((i + a) as f32 + bit(h, 1) - x, (j + q) as f32 + bit(h, 2) - y);
            b = b.min(dx * dx + dy * dy + 0.45 * bit(h, 3));
        }
    }
    (b - 0.2).max(0.0).min(1.2)
}
