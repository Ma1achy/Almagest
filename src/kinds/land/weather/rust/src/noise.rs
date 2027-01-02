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
const CELL_SIDE: usize = 16;
const TEXELS: usize = BN / CELL_SIDE;

fn wrapped(x: i32, y: i32, z: i32) -> usize {
    let w = |a: i32| a.rem_euclid(CELL_SIDE as i32) as usize;
    (w(z) * CELL_SIDE + w(y)) * CELL_SIDE + w(x)
}
fn drawn(seed: u32, of: impl Fn(u32) -> f32) -> Vec<[f32; 3]> {
    let n = CELL_SIDE as i32;
    (0..n * n * n)
        .map(|i| {
            let h = hash(i % n, i / n % n, i / (n * n), seed);
            [h, h >> 10, h >> 20].map(&of)
        })
        .collect()
}

impl Block {
    /// source: cloud/planet-clouds-4; each lattice cell draws its point and its slopes once, for all the texels round it
    pub fn get() -> &'static Block {
        static B: std::sync::OnceLock<Block> = std::sync::OnceLock::new();
        B.get_or_init(|| {
            let n = BN;
            let mut v = vec![[0f32; 4]; n * n * n];
            let p = crate::math::P(v.as_mut_ptr() as *mut f32);
            let points = drawn(900, cell_offset);
            let slopes = [950, 951, 952].map(|seed| drawn(seed, gradient_axis));
            let eased = |t: f32| t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
            let mixed = |a: f32, b: f32, t: f32| a + (b - a) * t;
            crate::math::par(n, |k| {
                let o = p.slice(k * n * n * 4, n * n * 4);
                for j in 0..n {
                    for cell in 0..CELL_SIDE {
                        let c = [cell as i32, (j / TEXELS) as i32, (k / TEXELS) as i32];
                        let (y, z) = (j as f32 / 8.0, k as f32 / 8.0);
                        let (fy, fz) = (y - c[1] as f32, z - c[2] as f32);
                        let near: [[f32; 3]; 27] = std::array::from_fn(|m| {
                            let at = [m % 3, m / 3 % 3, m / 9].map(|d| d as i32 - 1);
                            let of = points[wrapped(c[0] + at[0], c[1] + at[1], c[2] + at[2])];
                            let [px, py, pz] = [0, 1, 2].map(|a| (c[a] + at[a]) as f32 + of[a]);
                            [px, (py - y) * (py - y), (pz - z) * (pz - z)]
                        });
                        let corners: [[[f32; 3]; 8]; 3] = std::array::from_fn(|t| {
                            std::array::from_fn(|m| {
                                let at = [m & 1, m >> 1 & 1, m >> 2];
                                let of = slopes[t][wrapped(c[0] + at[0] as i32, c[1] + at[1] as i32, c[2] + at[2] as i32)];
                                [of[0], of[1] * (fy - at[1] as f32), of[2] * (fz - at[2] as f32)]
                            })
                        });
                        let (v, w) = (eased(fy), eased(fz));
                        for step in 0..TEXELS {
                            let i = cell * TEXELS + step;
                            let x = i as f32 / 8.0;
                            let mut d = 9f32;
                            for [px, yy, zz] in &near {
                                let away = (px - x) * (px - x) + yy + zz;
                                if away < d {
                                    d = away;
                                }
                            }
                            let fx = x - c[0] as f32;
                            let u = eased(fx);
                            let e = (j * n + i) * 4;
                            o[e] = 0.55 - d.sqrt();
                            for (a, corner) in corners.iter().enumerate() {
                                let g = |m: usize| corner[m][0] * (fx - (m & 1) as f32) + corner[m][1] + corner[m][2];
                                o[e + 1 + a] = 3.52
                                    * mixed(
                                        mixed(mixed(g(0), g(1), u), mixed(g(2), g(3), u), v),
                                        mixed(mixed(g(4), g(5), u), mixed(g(6), g(7), u), v),
                                        w,
                                    );
                            }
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

#[test]
fn all_lattice_axes_keep_their_original_rounding() {
    for i in 0..1024 {
        let bits = i | !1023;
        assert_eq!(cell_offset(bits).to_bits(), (i as f32 / 1023.0).to_bits());
        assert_eq!(gradient_axis(bits).to_bits(), (i as f32 * (2.0 / 1023.0) - 1.0).to_bits());
    }
}
