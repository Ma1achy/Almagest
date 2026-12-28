include!("ground_draw.rs");
use crate::planet_water::refract;
pub struct Net {
    pub n: usize,
    pub dx: f32,
    pub x0: f32,
    pub y0: f32,
    pub a: Vec<f32>,
}
impl Net {
    pub fn new(
        at: (f32, f32),
        n: usize,
        dx: f32,
        sun: V,
        eta: f32,
        z: &(dyn Fn(f32, f32) -> f32 + Sync),
        deep: &(dyn Fn(f32, f32) -> f32 + Sync),
    ) -> Net {
        let (x0, y0) = (at.0 - 0.5 * n as f32 * dx, at.1 - 0.5 * n as f32 * dx);
        let mut h = vec![0f32; n * n];
        crate::rows::rows(&mut h, n, &|j, row| {
            for (i, value) in row.iter_mut().enumerate() {
                *value = z(x0 + i as f32 * dx, y0 + j as f32 * dx);
            }
        });
        let mut a = vec![0f32; n * n];
        let flat = refract([-sun.0, -sun.1, -sun.2], [0.0, 0.0, 1.0], 1.0 / eta)
            .expect("light entering denser water from air always refracts");
        for j in 1..n - 1 {
            for i in 1..n - 1 {
                let k = j * n + i;
                let (x, y) = (x0 + i as f32 * dx, y0 + j as f32 * dx);
                let d = deep(x, y);
                if d <= 0.0 {
                    a[k] += 1.0;
                    continue;
                }
                let m =
                    V(-(h[k + 1] - h[k - 1]) / (2.0 * dx), -(h[k + n] - h[k - n]) / (2.0 * dx), 1.0).unit();
                let Some(r) = refract([-sun.0, -sun.1, -sun.2], [m.0, m.1, m.2], 1.0 / eta) else { continue };
                if r[2] > -0.1 {
                    continue;
                }
                let (u, v) = (
                    i as f32 + d * (r[0] / -r[2] - flat[0] / -flat[2]) / dx,
                    j as f32 + d * (r[1] / -r[2] - flat[1] / -flat[2]) / dx,
                );
                if u < 0.0 || v < 0.0 || u >= n as f32 - 1.0 || v >= n as f32 - 1.0 {
                    continue;
                }
                let (p, q) = (u as usize, v as usize);
                let (e, f) = (u - p as f32, v - q as f32);
                let o = q * n + p;
                a[o] += (1.0 - e) * (1.0 - f);
                a[o + 1] += e * (1.0 - f);
                a[o + n] += (1.0 - e) * f;
                a[o + n + 1] += e * f;
            }
        }
        for _ in 0..2 {
            let b = a.clone();
            for j in 1..n - 1 {
                for i in 1..n - 1 {
                    let k = j * n + i;
                    a[k] = 0.25 * b[k]
                        + 0.125 * (b[k - 1] + b[k + 1] + b[k - n] + b[k + n])
                        + 0.0625 * (b[k - n - 1] + b[k - n + 1] + b[k + n - 1] + b[k + n + 1]);
                }
            }
        }
        Net { n, dx, x0, y0, a }
    }
}
pub struct Spray {
    pub lo: V,
    pub hi: V,
    pub f: Box<dyn Fn(V, f32) -> (f32, f32) + Sync>,
    pub step: f32,
    pub bow: f32,
}
