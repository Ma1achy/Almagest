use std::ops::*;
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct V(pub f64, pub f64, pub f64);
pub const fn v(x: f64, y: f64, z: f64) -> V {
    V(x, y, z)
}
pub const PI: f64 = std::f64::consts::PI;
pub const TAU: f64 = 2.0 * PI;
impl Add for V {
    type Output = V;
    #[inline]
    fn add(self, o: V) -> V {
        V(self.0 + o.0, self.1 + o.1, self.2 + o.2)
    }
}
impl Sub for V {
    type Output = V;
    #[inline]
    fn sub(self, o: V) -> V {
        V(self.0 - o.0, self.1 - o.1, self.2 - o.2)
    }
}
impl Mul<f64> for V {
    type Output = V;
    #[inline]
    fn mul(self, k: f64) -> V {
        V(self.0 * k, self.1 * k, self.2 * k)
    }
}
impl Mul<V> for V {
    type Output = V;
    #[inline]
    fn mul(self, o: V) -> V {
        V(self.0 * o.0, self.1 * o.1, self.2 * o.2)
    }
}
impl Div<f64> for V {
    type Output = V;
    #[inline]
    fn div(self, k: f64) -> V {
        self * (1.0 / k)
    }
}
impl Neg for V {
    type Output = V;
    #[inline]
    fn neg(self) -> V {
        V(-self.0, -self.1, -self.2)
    }
}
impl AddAssign for V {
    #[inline]
    fn add_assign(&mut self, o: V) {
        *self = *self + o
    }
}
impl MulAssign<f64> for V {
    #[inline]
    fn mul_assign(&mut self, k: f64) {
        *self = *self * k
    }
}
impl V {
    #[inline]
    pub fn dot(self, o: V) -> f64 {
        self.0 * o.0 + self.1 * o.1 + self.2 * o.2
    }
    #[inline]
    pub fn cross(self, o: V) -> V {
        V(self.1 * o.2 - self.2 * o.1, self.2 * o.0 - self.0 * o.2, self.0 * o.1 - self.1 * o.0)
    }
    #[inline]
    pub fn len(self) -> f64 {
        self.dot(self).sqrt()
    }
    #[inline]
    pub fn norm(self) -> V {
        self / self.len().max(1e-300)
    }
    #[inline]
    pub fn max(self) -> f64 {
        self.0.max(self.1).max(self.2)
    }
    #[inline]
    pub fn map(self, f: impl Fn(f64) -> f64) -> V {
        V(f(self.0), f(self.1), f(self.2))
    }
    #[inline]
    pub fn at(self, i: usize) -> f64 {
        [self.0, self.1, self.2][i]
    }
    #[inline]
    pub fn mix(self, o: V, t: f64) -> V {
        self * (1.0 - t) + o * t
    }
    pub fn all(k: f64) -> V {
        V(k, k, k)
    }
    pub fn lum(self) -> f64 {
        0.2126 * self.0 + 0.7152 * self.1 + 0.0722 * self.2
    }
}
pub fn mix(a: f64, b: f64, t: f64) -> f64 {
    a + (b - a) * t
}
pub fn clamp(x: f64, a: f64, b: f64) -> f64 {
    x.max(a).min(b)
}
pub fn step(a: f64, b: f64, x: f64) -> f64 {
    let t = clamp((x - a) / (b - a), 0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}
// source: Henyey & Greenstein (1941), ApJ 93, 70; Cornette & Shanks (1992), Appl. Opt. 31, 3152
#[inline]
fn phase_span(cos_theta: f64, g: f64) -> f64 {
    let least = 1.0 - g.abs();
    ((1.0 - g) * (1.0 - g) + 2.0 * g * (1.0 - cos_theta)).max((least * least).max(1e-12))
}
#[inline]
pub fn phase_hg(cos_theta: f64, g: f64) -> f64 {
    let g2 = g * g;
    let d = phase_span(cos_theta, g);
    (1.0 - g2) / (4.0 * core::f64::consts::PI * d * d.sqrt())
}
#[inline]
pub fn phase_cs(cos_theta: f64, g: f64) -> f64 {
    let g2 = g * g;
    let d = phase_span(cos_theta, g);
    3.0 * (1.0 - g2) * (1.0 + cos_theta * cos_theta) / (8.0 * core::f64::consts::PI * (2.0 + g2) * d * d.sqrt())
}
#[inline]
pub fn frame(n: V) -> (V, V) {
    let s = if n.2 >= 0.0 { 1.0 } else { -1.0 };
    let a = -1.0 / (s + n.2);
    let b = n.0 * n.1 * a;
    (V(1.0 + s * n.0 * n.0 * a, s * b, -s * n.0), V(b, s + n.1 * n.1 * a, -n.1))
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct M(pub V, pub V, pub V);
impl M {
    pub const ONE: M = M(V(1., 0., 0.), V(0., 1., 0.), V(0., 0., 1.));
    #[inline]
    pub fn ap(&self, p: V) -> V {
        self.0 * p.0 + self.1 * p.1 + self.2 * p.2
    }
    #[inline]
    pub fn tr(&self, p: V) -> V {
        V(self.0.dot(p), self.1.dot(p), self.2.dot(p))
    }
    pub fn mul(&self, o: &M) -> M {
        M(self.ap(o.0), self.ap(o.1), self.ap(o.2))
    }
    pub fn scale(&self, k: f64) -> M {
        M(self.0 * k, self.1 * k, self.2 * k)
    }
    pub fn rot(axis: V, a: f64) -> M {
        let u = axis.norm();
        let (s, c) = a.sin_cos();
        let f = |p: V| p * c + u.cross(p) * s + u * (u.dot(p) * (1.0 - c));
        M(f(v(1., 0., 0.)), f(v(0., 1., 0.)), f(v(0., 0., 1.)))
    }
    pub fn look(z: V, x: V) -> M {
        let z = z.norm();
        let mut a = x - z * x.dot(z);
        if a.len() < 1e-9 {
            a = frame(z).0
        }
        let a = a.norm();
        M(a, z.cross(a), z)
    }
}
#[derive(Clone, Copy, Debug)]
pub struct T {
    pub m: M,
    pub p: V,
}
impl T {
    pub const ONE: T = T { m: M::ONE, p: V(0., 0., 0.) };
    pub fn new(m: M, p: V) -> T {
        T { m, p }
    }
    pub fn at(p: V) -> T {
        T { m: M::ONE, p }
    }
    #[inline]
    pub fn ap(&self, q: V) -> V {
        self.m.ap(q) + self.p
    }
    pub fn then(&self, o: &T) -> T {
        T { m: self.m.mul(&o.m), p: self.ap(o.p) }
    }
}
#[inline]
pub fn hash(a: u64) -> u64 {
    let mut z = a.wrapping_add(0x9e3779b97f4a7c15);
    z = (z ^ (z >> 30)).wrapping_mul(0xbf58476d1ce4e5b9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94d049bb133111eb);
    z ^ (z >> 31)
}
#[inline]
pub fn hash2(a: u64, b: u64) -> u64 {
    hash(hash(a) ^ b.wrapping_mul(0xd6e8feb86659fd93))
}
#[inline]
pub fn unit(h: u64) -> f64 {
    (h >> 11) as f64 / (1u64 << 53) as f64
}
pub struct R(pub u64);
impl R {
    pub fn new(seed: u64, k: u64) -> R {
        R(hash2(seed, k))
    }
    #[inline]
    pub fn u(&mut self) -> f64 {
        self.0 = self.0.wrapping_add(0x9e3779b97f4a7c15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58476d1ce4e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d049bb133111eb);
        unit(z ^ (z >> 31))
    }
    pub fn r(&mut self, a: f64, b: f64) -> f64 {
        a + (b - a) * self.u()
    }
    pub fn n(&mut self) -> f64 {
        let a = self.u().max(1e-300);
        let b = self.u();
        (-2.0 * a.ln()).sqrt() * (TAU * b).cos()
    }
    pub fn i(&mut self, n: usize) -> usize {
        ((self.u() * n as f64) as usize).min(n - 1)
    }
    pub fn ball(&mut self) -> V {
        let z = self.r(-1., 1.);
        let a = self.r(0., TAU);
        let s = (1.0 - z * z).sqrt();
        v(s * a.cos(), s * a.sin(), z)
    }
}
#[path = "../../../../../../core/random/lattice.twin.rs"]
mod lattice;
#[inline]
fn grad(i: i64, j: i64, k: i64, s: u32) -> u32 {
    lattice::lattice_skin(i as u32, j as u32, k as u32, s)
}

pub fn noise(p: V, s: u32) -> f64 {
    let (fx, fy, fz) = (p.0.floor(), p.1.floor(), p.2.floor());
    let (i, j, k) = (fx as i64, fy as i64, fz as i64);
    let (x, y, z) = (p.0 - fx, p.1 - fy, p.2 - fz);
    let q = |t: f64| t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
    let (a, b, c) = (q(x), q(y), q(z));
    let g = |di: i64, dj: i64, dk: i64| -> f64 {
        let h = grad(i + di, j + dj, k + dk, s);
        let (x, y, z) = (x - di as f64, y - dj as f64, z - dk as f64);
        let u = if h & 8 == 0 { x } else { y };
        let w = if h & 4 == 0 {
            y
        } else if h & 2 == 0 {
            x
        } else {
            z
        };
        let w = if h & 12 == 0 { z } else { w };
        (if h & 1 == 0 { u } else { -u }) + (if h & 16 == 0 { w } else { -w })
    };
    let l = mix;
    l(
        l(l(g(0, 0, 0), g(1, 0, 0), a), l(g(0, 1, 0), g(1, 1, 0), a), b),
        l(l(g(0, 0, 1), g(1, 0, 1), a), l(g(0, 1, 1), g(1, 1, 1), a), b),
        c,
    )
}
pub fn fbm(p: V, oct: u32, gain: f64, foot: f64, s: u32) -> f64 {
    let (mut a, mut f, mut r) = (1.0, 1.0, 0.0);
    for o in 0..oct {
        let k = 1.0 - step(0.25, 0.6, foot * f);
        if k <= 0.0 {
            break;
        }
        r += a * k * noise(p * f + V::all(o as f64 * 17.13), s + o);
        a *= gain;
        f *= 2.03
    }
    r
}
pub fn cells(p: V, s: u32) -> (f64, f64, u32) {
    let (i, j, k) = (p.0.floor() as i64, p.1.floor() as i64, p.2.floor() as i64);
    let (mut a, mut b, mut id) = (9.0, 9.0, 0);
    for di in -1..=1 {
        for dj in -1..=1 {
            for dk in -1..=1 {
                let h = grad(i + di, j + dj, k + dk, s);
                let q = v(
                    (i + di) as f64 + (h & 1023) as f64 / 1023.0,
                    (j + dj) as f64 + (h >> 10 & 1023) as f64 / 1023.0,
                    (k + dk) as f64 + (h >> 20 & 1023) as f64 / 1023.0,
                );
                let d = (q - p).len();
                if d < a {
                    b = a;
                    a = d;
                    id = h
                } else if d < b {
                    b = d
                }
            }
        }
    }
    (a, b, id)
}
