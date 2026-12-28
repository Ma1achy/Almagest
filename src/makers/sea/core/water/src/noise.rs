#[inline]
pub fn hash(x: i32, y: i32, z: i32, s: u32) -> u32 {
    let mut h = (x as u32).wrapping_mul(0x9E3779B1)
        ^ (y as u32).wrapping_mul(0x85EBCA77).rotate_left(13)
        ^ (z as u32).wrapping_mul(0xC2B2AE3D).rotate_left(7)
        ^ s.wrapping_mul(0x27D4EB2F);
    h ^= h >> 15;
    h = h.wrapping_mul(0x2C1B3C6D);
    h ^= h >> 12;
    h = h.wrapping_mul(0x297A2D39);
    h ^ (h >> 15)
}
#[inline]
pub fn unit(h: u32) -> f32 {
    (h >> 8) as f32 * (1.0 / 16777216.0)
}
#[inline]
fn fade(t: f32) -> f32 {
    t * t * t * (t * (t * 6.0 - 15.0) + 10.0)
}
#[inline]
pub fn floor(x: f32) -> i32 {
    let i = x as i32;
    if (i as f32) > x {
        i - 1
    } else {
        i
    }
}
const G2: [(f32, f32); 16] = [
    (1.0, 0.0),
    (0.9239, 0.3827),
    (0.7071, 0.7071),
    (0.3827, 0.9239),
    (0.0, 1.0),
    (-0.3827, 0.9239),
    (-0.7071, 0.7071),
    (-0.9239, 0.3827),
    (-1.0, 0.0),
    (-0.9239, -0.3827),
    (-0.7071, -0.7071),
    (-0.3827, -0.9239),
    (0.0, -1.0),
    (0.3827, -0.9239),
    (0.7071, -0.7071),
    (0.9239, -0.3827),
];

#[inline]
pub fn grad2w(x: f32, y: f32, s: u32, wrap: i32) -> f32 {
    let (i, j) = (floor(x), floor(y));
    let (f, g) = (x - i as f32, y - j as f32);
    let (u, v) = (fade(f), fade(g));
    let c = |a: i32, b: i32, p: f32, q: f32| {
        let (mut m, mut n) = (i + a, j + b);
        if wrap > 0 {
            m = m.rem_euclid(wrap);
            n = n.rem_euclid(wrap);
        }
        let d = G2[(hash(m, n, 0, s) >> 28) as usize];
        d.0 * p + d.1 * q
    };
    let a = c(0, 0, f, g);
    let b = c(1, 0, f - 1.0, g);
    let d = c(0, 1, f, g - 1.0);
    let e = c(1, 1, f - 1.0, g - 1.0);
    let p = a + (b - a) * u;
    1.45 * (p + (d + (e - d) * u - p) * v)
}
#[inline]
pub fn grad2(x: f32, y: f32, s: u32) -> f32 {
    grad2w(x, y, s, 0)
}

#[inline]
pub fn grad3(x: f32, y: f32, z: f32, s: u32) -> f32 {
    let (i, j, k) = (floor(x), floor(y), floor(z));
    let (f, g, h) = (x - i as f32, y - j as f32, z - k as f32);
    let (u, v, w) = (fade(f), fade(g), fade(h));
    let mut r = 0.0;
    for q in 0..8 {
        let (a, b, c) = (q & 1, q >> 1 & 1, q >> 2);
        let n = hash(i + a, j + b, k + c, s) >> 28;
        let (p, t, e) = (f - a as f32, g - b as f32, h - c as f32);
        let d = match n {
            0 | 12 => p + t,
            1 | 13 => -p + t,
            2 => p - t,
            3 => -p - t,
            4 => p + e,
            5 => -p + e,
            6 => p - e,
            7 => -p - e,
            8 | 14 => t + e,
            9 => -t + e,
            10 | 15 => t - e,
            _ => -t - e,
        };
        r += (if a == 1 { u } else { 1.0 - u })
            * (if b == 1 { v } else { 1.0 - v })
            * (if c == 1 { w } else { 1.0 - w })
            * d;
    }
    r * 0.97
}
#[inline]
pub fn cells(x: f32, y: f32, s: u32, wrap: i32) -> (f32, f32, u32) {
    let (i, j) = (floor(x), floor(y));
    let (mut a, mut b, mut id) = (9.0f32, 9.0f32, 0);
    for m in -1..=1 {
        for n in -1..=1 {
            let (mut p, mut q) = (i + n, j + m);
            if wrap > 0 {
                p = p.rem_euclid(wrap);
                q = q.rem_euclid(wrap);
            }
            let h = hash(p, q, 1, s);
            let (dx, dy) = (
                (i + n) as f32 + (h & 0xffff) as f32 / 65536.0 - x,
                (j + m) as f32 + (h >> 16) as f32 / 65536.0 - y,
            );
            let d = dx * dx + dy * dy;
            if d < a {
                b = a;
                a = d;
                id = h;
            } else if d < b {
                b = d;
            }
        }
    }
    (a.sqrt(), b.sqrt(), id)
}
pub struct Rand(pub u64);
impl Rand {
    pub fn u(&mut self) -> f64 {
        self.0 = self.0.wrapping_add(0x9E3779B97F4A7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58476D1CE4E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D049BB133111EB);
        ((z ^ (z >> 31)) >> 11) as f64 / (1u64 << 53) as f64
    }
    pub fn n(&mut self) -> f64 {
        let a = self.u().max(1e-300);
        let b = self.u();
        (-2.0 * a.ln()).sqrt() * (std::f64::consts::TAU * b).cos()
    }
}
