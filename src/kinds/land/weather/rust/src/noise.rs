#[inline(always)]
pub fn hash(x: i32, y: i32, z: i32, s: u32) -> u32 {
    let mut h = (x as u32).wrapping_mul(0x8da6b343)
        ^ (y as u32).wrapping_mul(0xd8163841)
        ^ (z as u32).wrapping_mul(0xcb1ab31f)
        ^ s.wrapping_mul(0x9e3779b9);
    h ^= h >> 15;
    h = h.wrapping_mul(0x2c1b3c6d);
    h ^= h >> 12;
    h = h.wrapping_mul(0x297a2d39);
    h ^ (h >> 15)
}
#[inline(always)]
fn g(h: u32, x: f32, y: f32, z: f32) -> f32 {
    let a = ((h & 1023) as f32) * (2.0 / 1023.0) - 1.0;
    let b = (((h >> 10) & 1023) as f32) * (2.0 / 1023.0) - 1.0;
    let c = (((h >> 20) & 1023) as f32) * (2.0 / 1023.0) - 1.0;
    a * x + b * y + c * z
}
// source: measured variance of noise/fbm (see tests)
pub const VAR: f64 = 0.45;
#[inline]
pub fn noise(p: [f64; 3], s: u32) -> f32 {
    let (fx, fy, fz) = (p[0].floor(), p[1].floor(), p[2].floor());
    let (i, j, k) = (fx as i32, fy as i32, fz as i32);
    let (x, y, z) = ((p[0] - fx) as f32, (p[1] - fy) as f32, (p[2] - fz) as f32);
    let w = |t: f32| t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
    let (u, v, q) = (w(x), w(y), w(z));
    let l = |a: f32, b: f32, t: f32| a + (b - a) * t;
    let c =
        |a: i32, b: i32, d: i32| g(hash(i + a, j + b, k + d, s), x - a as f32, y - b as f32, z - d as f32);
    3.52 * l(
        l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v),
        l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v),
        q,
    )
}
#[inline]
pub fn sc(p: [f64; 3], f: f64) -> [f64; 3] {
    [p[0] * f, p[1] * f, p[2] * f]
}
pub fn fbm(p: [f64; 3], long: f64, short: f64, cut: f64, h: f64, s: u32) -> (f32, f32) {
    let (mut l, mut sum, mut tot, mut lost, mut o) = (long, 0f64, 0f64, 0f64, 0u32);
    let r = 2.03;
    let k = r_pow(r, -h);
    let mut a = 1f64;
    while l >= short {
        tot += a * a;
        let w = ((l / cut - 1.6) / 1.6).clamp(0.0, 1.0);
        if w > 0.0 {
            let q = sc(p, 1.0 / l);
            sum += a
                * w
                * noise([q[0] + 17.3 * o as f64, q[1] - 9.1 * o as f64, q[2] + 4.7 * o as f64], s + o * 131)
                    as f64;
        }
        lost += a * a * (1.0 - w * w);
        a *= k;
        l /= r;
        o += 1;
    }
    let n = tot.max(1e-9);
    ((sum / n.sqrt()) as f32, (lost / n * VAR) as f32)
}
pub fn fbm_rest(long: f64, short: f64, cut: f64, h: f64) -> f32 {
    let (mut l, mut t, mut o, mut a) = (long, 0f64, 0f64, 1f64);
    while l >= short {
        let w = ((l / cut - 1.6) / 1.6).clamp(0.0, 1.0);
        t += a * a;
        o += a * a * (1.0 - w * w);
        a *= r_pow(2.03, -h);
        l /= 2.03;
    }
    (o / t.max(1e-9) * VAR) as f32
}
fn r_pow(r: f64, e: f64) -> f64 {
    (r.ln() * e).exp()
}
pub fn worley(p: [f64; 3], s: u32) -> (f32, f32, u32) {
    let (fx, fy, fz) = (p[0].floor(), p[1].floor(), p[2].floor());
    let (i, j, k) = (fx as i32, fy as i32, fz as i32);
    let (x, y, z) = ((p[0] - fx) as f32, (p[1] - fy) as f32, (p[2] - fz) as f32);
    let (mut a, mut b, mut id) = (9f32, 9f32, 0u32);
    for dz in -1..=1 {
        for dy in -1..=1 {
            for dx in -1..=1 {
                let h = hash(i + dx, j + dy, k + dz, s);
                let u = dx as f32 + (h & 1023) as f32 / 1023.0 - x;
                let v = dy as f32 + ((h >> 10) & 1023) as f32 / 1023.0 - y;
                let w = dz as f32 + ((h >> 20) & 1023) as f32 / 1023.0 - z;
                let d = u * u + v * v + w * w;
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
    (a.sqrt(), b.sqrt(), id)
}
pub fn worley3(p: [f64; 3], s: u32) -> (f32, f32, f32) {
    let f = [p[0].floor(), p[1].floor(), p[2].floor()];
    let (i, j, k) = (f[0] as i32, f[1] as i32, f[2] as i32);
    let (x, y, z) = ((p[0] - f[0]) as f32, (p[1] - f[1]) as f32, (p[2] - f[2]) as f32);
    let mut b = [9f32; 3];
    for dz in -1..=1 {
        for dy in -1..=1 {
            for dx in -1..=1 {
                let h = hash(i + dx, j + dy, k + dz, s);
                let u = dx as f32 + (h & 1023) as f32 / 1023.0 - x;
                let v = dy as f32 + ((h >> 10) & 1023) as f32 / 1023.0 - y;
                let w = dz as f32 + ((h >> 20) & 1023) as f32 / 1023.0 - z;
                let d = u * u + v * v + w * w;
                if d < b[0] {
                    b = [d, b[0], b[1]]
                } else if d < b[1] {
                    b = [b[0], d, b[1]]
                } else if d < b[2] {
                    b[2] = d
                }
            }
        }
    }
    (b[0].sqrt(), b[1].sqrt(), b[2].sqrt())
}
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
            let p = crate::m::P(v.as_mut_ptr() as *mut f32);
            const M: i32 = 16;
            crate::m::par(n, |k| {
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
                                g(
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
