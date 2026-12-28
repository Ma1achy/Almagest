pub use terrain_noise::*;
#[inline]
pub fn cdf(x: f32) -> f32 {
    1.0 / (1.0 + (-1.5976 * x - 0.07056 * x * x * x).exp())
}
pub fn quantile(p: f32) -> f32 {
    let p = p.clamp(0.001, 0.999);
    let (q, s) = if p < 0.5 { (p, -1.0) } else { (1.0 - p, 1.0) };
    let t = (-2.0 * q.ln()).sqrt();
    s * (t - (2.30753 + 0.27061 * t) / (1.0 + 0.99229 * t + 0.04481 * t * t))
}
#[inline]
pub fn soft(a: f32, v: f32) -> f32 {
    if v < 1e-6 {
        return a.max(0.0);
    }
    let s = v.sqrt();
    let x = a / s;
    if x > 5.0 {
        return a;
    }
    if x < -5.0 {
        return 0.0;
    }
    s * (0.398_942_3 * (-0.5 * x * x).exp()) + a * cdf(x)
}

pub struct Block(Vec<[f32; 4]>);
pub const BN: usize = 128;
impl Block {
    pub fn get() -> &'static Block {
        static B: std::sync::OnceLock<Block> = std::sync::OnceLock::new();
        B.get_or_init(|| {
            let n = BN;
            let mut v = vec![[0f32; 4]; n * n * n];
            let p = crate::math::P(v.as_mut_ptr() as *mut f32);
            const M: i32 = 16;
            crate::math::par(n, |k| {
                let o = p.slice(k * n * n * 4, n * n * 4);
                let w = |a: i32| a.rem_euclid(M);
                for j in 0..n {
                    for i in 0..n {
                        let q = [i as f32 / 8.0, j as f32 / 8.0, k as f32 / 8.0];
                        let c = [q[0] as i32, q[1] as i32, q[2] as i32];
                        let mut d = 9f32;
                        for dz in -1..=1 {
                            for dy in -1..=1 {
                                for dx in -1..=1 {
                                    let h = hash(w(c[0] + dx), w(c[1] + dy), w(c[2] + dz), 900);
                                    let u = (c[0] + dx) as f32 + (h & 1023) as f32 / 1023.0 - q[0];
                                    let v = (c[1] + dy) as f32 + ((h >> 10) & 1023) as f32 / 1023.0 - q[1];
                                    let z = (c[2] + dz) as f32 + ((h >> 20) & 1023) as f32 / 1023.0 - q[2];
                                    d = d.min(u * u + v * v + z * z);
                                }
                            }
                        }
                        let t = [0.0, 1.0, 2.0];
                        let f = [q[0] - c[0] as f32, q[1] - c[1] as f32, q[2] - c[2] as f32];
                        let s = |t: f32| t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
                        let l = |a: f32, b: f32, t: f32| a + (b - a) * t;
                        let e = (j * n + i) * 4;
                        o[e] = 0.55 - d.sqrt();
                        for a in 0..3 {
                            let z = t[a] as u32;
                            let gv = |x: i32, y: i32, zz: i32| {
                                gradient(
                                    hash(w(c[0] + x), w(c[1] + y), w(c[2] + zz), 950 + z),
                                    f[0] - x as f32,
                                    f[1] - y as f32,
                                    f[2] - zz as f32,
                                )
                            };
                            let (u, v, q_) = (s(f[0]), s(f[1]), s(f[2]));
                            o[e + 1 + a] = 3.52
                                * l(
                                    l(l(gv(0, 0, 0), gv(1, 0, 0), u), l(gv(0, 1, 0), gv(1, 1, 0), u), v),
                                    l(l(gv(0, 0, 1), gv(1, 0, 1), u), l(gv(0, 1, 1), gv(1, 1, 1), u), v),
                                    q_,
                                );
                        }
                    }
                }
            });
            Block(v)
        })
    }
    #[inline]
    pub fn read(&self, p: [f64; 3]) -> [f32; 4] {
        let q = [p[0] * 8.0, p[1] * 8.0, p[2] * 8.0];
        let f = [q[0].floor(), q[1].floor(), q[2].floor()];
        let t = [(q[0] - f[0]) as f32, (q[1] - f[1]) as f32, (q[2] - f[2]) as f32];
        let m = BN as i64 - 1;
        let c = |a: usize, o: i64| ((f[a] as i64 + o) & m) as usize;
        let (x0, x1, y0, y1, z0, z1) =
            (c(0, 0), c(0, 1), c(1, 0) * BN, c(1, 1) * BN, c(2, 0) * BN * BN, c(2, 1) * BN * BN);
        let v = &self.0;
        let (a, b, d, e, g, h, i, j) = (
            &v[z0 + y0 + x0],
            &v[z0 + y0 + x1],
            &v[z0 + y1 + x0],
            &v[z0 + y1 + x1],
            &v[z1 + y0 + x0],
            &v[z1 + y0 + x1],
            &v[z1 + y1 + x0],
            &v[z1 + y1 + x1],
        );
        let mut o = [0f32; 4];
        let (u, v_, w) = (1.0 - t[0], 1.0 - t[1], 1.0 - t[2]);
        for k in 0..4 {
            o[k] = ((a[k] * u + b[k] * t[0]) * v_ + (d[k] * u + e[k] * t[0]) * t[1]) * w
                + ((g[k] * u + h[k] * t[0]) * v_ + (i[k] * u + j[k] * t[0]) * t[1]) * t[2];
        }
        o
    }
}
