use crate::vector::V;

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
impl Rng {
    pub fn g(&mut self) -> f32 {
        let a = (-2.0 * self.u().max(1e-9).ln()).sqrt();
        a * (6.2831853 * self.u()).cos()
    }
    pub fn r(&mut self, a: f32, b: f32) -> f32 {
        a + (b - a) * self.u()
    }
}

#[path = "lattice.twin.rs"]
mod lattice;

fn h3(x: i32, y: i32, z: i32) -> f32 {
    let word = lattice::lattice_star(x as u32, y as u32, z as u32, 0);
    (word & 0xffffff) as f32 / 8388608.0 - 1.0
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
