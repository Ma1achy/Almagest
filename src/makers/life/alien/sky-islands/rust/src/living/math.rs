use std::ops::*;
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct V(pub f32, pub f32, pub f32);
impl Add for V {
    type Output = V;
    #[inline(always)]
    fn add(self, o: V) -> V {
        V(self.0 + o.0, self.1 + o.1, self.2 + o.2)
    }
}
impl Sub for V {
    type Output = V;
    #[inline(always)]
    fn sub(self, o: V) -> V {
        V(self.0 - o.0, self.1 - o.1, self.2 - o.2)
    }
}
impl Mul<f32> for V {
    type Output = V;
    #[inline(always)]
    fn mul(self, s: f32) -> V {
        V(self.0 * s, self.1 * s, self.2 * s)
    }
}
impl Mul<V> for V {
    type Output = V;
    #[inline(always)]
    fn mul(self, o: V) -> V {
        V(self.0 * o.0, self.1 * o.1, self.2 * o.2)
    }
}
impl Neg for V {
    type Output = V;
    #[inline(always)]
    fn neg(self) -> V {
        V(-self.0, -self.1, -self.2)
    }
}
impl AddAssign for V {
    #[inline(always)]
    fn add_assign(&mut self, o: V) {
        *self = *self + o
    }
}
impl Index<usize> for V {
    type Output = f32;
    #[inline(always)]
    fn index(&self, i: usize) -> &f32 {
        match i {
            0 => &self.0,
            1 => &self.1,
            _ => &self.2,
        }
    }
}
impl V {
    #[inline(always)]
    pub fn dot(self, o: V) -> f32 {
        self.0 * o.0 + self.1 * o.1 + self.2 * o.2
    }
    #[inline(always)]
    pub fn cross(self, o: V) -> V {
        V(self.1 * o.2 - self.2 * o.1, self.2 * o.0 - self.0 * o.2, self.0 * o.1 - self.1 * o.0)
    }
    #[inline(always)]
    pub fn len(self) -> f32 {
        self.dot(self).sqrt()
    }
    #[inline(always)]
    pub fn unit(self) -> V {
        self * (1.0 / self.len().max(1e-20))
    }
    #[inline(always)]
    pub fn min(self, o: V) -> V {
        V(self.0.min(o.0), self.1.min(o.1), self.2.min(o.2))
    }
    #[inline(always)]
    pub fn max(self, o: V) -> V {
        V(self.0.max(o.0), self.1.max(o.1), self.2.max(o.2))
    }
    #[inline(always)]
    pub fn lum(self) -> f32 {
        0.2126 * self.0 + 0.7152 * self.1 + 0.0722 * self.2
    }
    pub fn exp(self) -> V {
        V(self.0.exp(), self.1.exp(), self.2.exp())
    }
    pub fn all(x: f32) -> V {
        V(x, x, x)
    }
}
#[inline(always)]
pub fn mix(a: V, b: V, t: f32) -> V {
    a * (1.0 - t) + b * t
}
#[inline(always)]
pub fn sat(x: f32) -> f32 {
    x.max(0.0).min(1.0)
}
#[inline(always)]
pub fn smooth(a: f32, b: f32, x: f32) -> f32 {
    let t = sat((x - a) / (b - a));
    t * t * (3.0 - 2.0 * t)
}
#[inline(always)]
pub fn basis(n: V) -> (V, V) {
    let s = if n.2 >= 0.0 { 1.0 } else { -1.0 };
    let a = -1.0 / (s + n.2);
    let b = n.0 * n.1 * a;
    (V(1.0 + s * n.0 * n.0 * a, s * b, -s * n.0), V(b, s + n.1 * n.1 * a, -n.1))
}
#[derive(Clone, Copy, Debug)]
pub struct M(pub [f32; 12]);
impl M {
    #[inline(always)]
    pub fn pt(&self, p: V) -> V {
        let m = &self.0;
        V(
            m[0] * p.0 + m[1] * p.1 + m[2] * p.2 + m[3],
            m[4] * p.0 + m[5] * p.1 + m[6] * p.2 + m[7],
            m[8] * p.0 + m[9] * p.1 + m[10] * p.2 + m[11],
        )
    }
    #[inline(always)]
    pub fn dir(&self, p: V) -> V {
        let m = &self.0;
        V(
            m[0] * p.0 + m[1] * p.1 + m[2] * p.2,
            m[4] * p.0 + m[5] * p.1 + m[6] * p.2,
            m[8] * p.0 + m[9] * p.1 + m[10] * p.2,
        )
    }
    #[inline(always)]
    pub fn tdir(&self, p: V) -> V {
        let m = &self.0;
        V(
            m[0] * p.0 + m[4] * p.1 + m[8] * p.2,
            m[1] * p.0 + m[5] * p.1 + m[9] * p.2,
            m[2] * p.0 + m[6] * p.1 + m[10] * p.2,
        )
    }
    pub fn inv(&self) -> M {
        let m = &self.0;
        let (a, b, c) = (V(m[0], m[4], m[8]), V(m[1], m[5], m[9]), V(m[2], m[6], m[10]));
        let bc = b.cross(c);
        let d = 1.0 / a.dot(bc);
        let (r0, r1, r2) = (bc * d, c.cross(a) * d, a.cross(b) * d);
        let t = V(m[3], m[7], m[11]);
        M([r0.0, r0.1, r0.2, -r0.dot(t), r1.0, r1.1, r1.2, -r1.dot(t), r2.0, r2.1, r2.2, -r2.dot(t)])
    }
}
pub struct Rng(pub u64);
impl Rng {
    pub fn new(a: u64, b: u64) -> Rng {
        let mut r =
            Rng(a.wrapping_mul(0x9E3779B97F4A7C15) ^ b.wrapping_mul(0xD1B54A32D192ED03) ^ 0x2545F4914F6CDD1D);
        r.u();
        r.u();
        r
    }
    #[inline(always)]
    pub fn u(&mut self) -> f32 {
        self.0 = self.0.wrapping_add(0x9E3779B97F4A7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58476D1CE4E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D049BB133111EB);
        ((z ^ (z >> 31)) >> 40) as f32 * (1.0 / 16777216.0)
    }
}
fn h3(x: i32, y: i32, z: i32) -> f32 {
    let mut h = (x as u32).wrapping_mul(0x8da6b343)
        ^ (y as u32).wrapping_mul(0xd8163841)
        ^ (z as u32).wrapping_mul(0xcb1ab31f);
    h = (h ^ (h >> 15)).wrapping_mul(0x2c1b3c6d);
    h = (h ^ (h >> 12)).wrapping_mul(0x297a2d39);
    ((h ^ (h >> 15)) & 0xffffff) as f32 / 8388608.0 - 1.0
}

pub fn noise(p: V) -> f32 {
    let (i, j, k) = (p.0.floor(), p.1.floor(), p.2.floor());
    let q = |t: f32| t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
    let (u, v, w) = (q(p.0 - i), q(p.1 - j), q(p.2 - k));
    let (i, j, k) = (i as i32, j as i32, k as i32);
    let l = |a: f32, b: f32, t: f32| a + (b - a) * t;
    let f = |k: i32| l(l(h3(i, j, k), h3(i + 1, j, k), u), l(h3(i, j + 1, k), h3(i + 1, j + 1, k), u), v);
    l(f(k), f(k + 1), w)
}
pub fn fbm(mut p: V, n: i32) -> f32 {
    let (mut a, mut s) = (0.5, 0.0);
    for _ in 0..n {
        s += a * noise(p);
        a *= 0.5;
        p = V(p.0 * 1.6 + p.1 * 1.2 + 3.7, p.1 * 1.6 - p.0 * 1.2 + 1.3, p.2 * 2.0 + 5.1);
    }
    s
}
