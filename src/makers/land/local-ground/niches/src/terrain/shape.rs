use crate::almagest_math::*;
pub const DIRS: usize = 16;
include!("map.rs");
pub fn suns(lat: f32, tilt: f32, warm: &[f32; 12]) -> Vec<([f32; 3], f32)> {
    let d = std::f64::consts::PI / 180.0;
    let (sl, cl) = (sin(lat as f64 * d), cos(lat as f64 * d));
    let mut o = vec![];
    for m in 0..12 {
        if warm[m] <= 0.0 {
            continue;
        }
        let dec = tilt as f64 * d * sin((m as f64 + 0.5) / 12.0 * 2.0 * std::f64::consts::PI);
        let (sd, cd) = (sin(dec), cos(dec));
        for h in 0..16 {
            let a = (h as f64 + 0.5) / 16.0 * 2.0 * std::f64::consts::PI - std::f64::consts::PI;
            let up = sl * sd + cl * cd * cos(a);
            if up < 0.03 {
                continue;
            }
            let e = -cd * sin(a);
            let n = cl * sd - sl * cd * cos(a);
            let air = exp((-0.28 / up) as f32);
            o.push(([e as f32, n as f32, up as f32], warm[m] * air))
        }
    }
    o
}
pub struct Shape {
    pub h: Map,
    pub gx: Vec<f32>,
    pub gy: Vec<f32>,
    pub hor: Vec<[f32; DIRS]>,
    pub sky: Map,
    pub sun: Map,
    pub cold: Map,
    pub area: Map,
    pub pond: Map,
    pub brim: Map,
    pub lee: Map,
    pub fill: Map,
    pub fall: Map,
    pub order: Vec<u32>,
    pub full: Vec<f32>,
}
#[inline]
fn wrap(a: f32) -> f32 {
    let t = 2.0 * std::f32::consts::PI;
    a - (a / t).floor() * t
}
impl Shape {
    pub fn new(h: Map, wind: [f32; 2], sun: &[([f32; 3], f32)], out: Option<&Shape>, keep: f32) -> Shape {
        let n = h.n;
        let dx = h.dx;
        let nn = n * n;
        let v = &h.v;
        let mut gx = vec![0f32; nn];
        let mut gy = vec![0f32; nn];
        for j in 0..n {
            for i in 0..n {
                let (a, b, c, d) = (i.saturating_sub(1), (i + 1).min(n - 1), j.saturating_sub(1), (j + 1).min(n - 1));
                gx[j * n + i] = (v[j * n + b] - v[j * n + a]) / ((b - a) as f32 * dx);
                gy[j * n + i] = (v[d * n + i] - v[c * n + i]) / ((d - c) as f32 * dx)
            }
        }
        let mut hor = vec![[0f32; DIRS]; nn];
        let ring: Vec<[f32; 2]> = (0..DIRS)
            .map(|k| {
                let a = k as f64 / DIRS as f64 * 2.0 * std::f64::consts::PI;
                [cos(a) as f32, sin(a) as f32]
            })
            .collect();
        for j in 0..n {
            for i in 0..n {
                let h0 = v[j * n + i];
                let mut o = [0f32; DIRS];
                let far = out.map(|s| s.horizon(h.x0 + (i as f64 + 0.5) * dx as f64, h.y0 + (j as f64 + 0.5) * dx as f64));
                for (k, d) in ring.iter().enumerate() {
                    let mut t = 1.0f32;
                    let mut best = 0f32;
                    let mut q = 1.0f32;
                    loop {
                        let (a, b) = (i as f32 + d[0] * t, j as f32 + d[1] * t);
                        if a < 0.0 || b < 0.0 || a > n as f32 - 1.001 || b > n as f32 - 1.001 {
                            break;
                        }
                        let (x, y) = (a as usize, b as usize);
                        let (f, g) = (a - x as f32, b - y as f32);
                        let c = y * n + x;
                        let z = (v[c] * (1.0 - f) + v[c + 1] * f) * (1.0 - g) + (v[c + n] * (1.0 - f) + v[c + n + 1] * f) * g;
                        best = best.max((z - h0) / (t * dx));
                        q = (q * 1.32).max(1.0);
                        t += q
                    }
                    let mut a = best.atan();
                    if let Some(f) = &far {
                        a = a.max(f[k])
                    }
                    o[k] = a
                }
                hor[j * n + i] = o;
            }
        }
        let tot: f32 = sun.iter().map(|s| s.1 * s.0[2]).sum::<f32>().max(1e-6);
        let each = |f: &dyn Fn(usize) -> f32| -> Vec<f32> { (0..nn).map(f).collect() };
        let sky = each(&|k| {
            hor[k]
                .iter()
                .map(|a| {
                    let c = a.cos();
                    c * c
                })
                .sum::<f32>()
                / DIRS as f32
        });
        let lit = each(&|k| {
            let l = 1.0 / (1.0 + gx[k] * gx[k] + gy[k] * gy[k]).sqrt();
            let nv = [-gx[k] * l, -gy[k] * l, l];
            let mut s = 0.0;
            for (d, w) in sun {
                let c = nv[0] * d[0] + nv[1] * d[1] + nv[2] * d[2];
                if c <= 0.0 {
                    continue;
                }
                let a = wrap(d[1].atan2(d[0])) / (2.0 * std::f32::consts::PI) * DIRS as f32;
                let i = a as usize % DIRS;
                let f = a - a.floor();
                let up = hor[k][i] * (1.0 - f) + hor[k][(i + 1) % DIRS] * f;
                let e = d[2].clamp(-1.0, 1.0).asin();
                s += c * w * smooth(-0.05, 0.05, e - up)
            }
            0.76 * s / tot + 0.24 * sky[k]
        });
        let sky = h.like(sky);
        let sun = h.like(lit);
        let (full, order) = flood(v, n, dx);
        let pond: Vec<f32> = full.iter().zip(v).map(|(a, b)| (a - b).max(0.0)).collect();
        let wide = n as f32 * dx;
        let mut low = vec![0f32; nn];
        for r in [30.0f32, 90.0, 270.0] {
            if r > wide * 0.3 || r < dx * 1.5 {
                continue;
            }
            let b = h.blur(r);
            for k in 0..nn {
                low[k] = low[k].max(b.v[k] - v[k])
            }
        }
        // source: Peter Sinks cold-pool measurements (~5-22 K / 100 m)
        let cold = each(&|k| {
            let a = 8.0 * (1.0 - exp(-low[k] / 60.0));
            let b = 16.0 * (1.0 - exp(-pond[k] / 45.0));
            let (x, y) = h.xy(k);
            (a + b * smooth(1.0, 6.0, pond[k])).max(out.map_or(0.0, |s| s.cold.at(x, y)))
        });
        let mut area = drain(v, &full, &order, n, dx);
        let mut brim = lakes(v, &pond, &area, n, dx, keep);
        if let Some(s) = out {
            for k in 0..nn {
                let (x, y) = h.xy(k);
                area[k] = area[k].max(s.area.at(x, y));
                let z = |t: f64, o: f64| (((t - o) / s.h.dx as f64) as isize).clamp(0, s.h.n as isize - 1) as usize;
                let j = z(y, s.h.y0) * s.h.n + z(x, s.h.x0);
                let q = s.brim.v[j];
                if q < 60.0 {
                    brim[k] = brim[k].min(v[k] - (s.h.v[j] - q))
                }
            }
        }
        let up = wrap((-wind[1]).atan2(-wind[0])) / (2.0 * std::f32::consts::PI) * DIRS as f32;
        let b = h.blur((dx * 6.0).max(1.0));
        let c = h.blur((dx * 24.0).max(3.0));
        let lee = each(&|k| {
            let mut s = 0.0;
            for q in -1i32..=1 {
                s += hor[k][((up.round() as i32 + q).rem_euclid(DIRS as i32)) as usize] * if q == 0 { 0.5 } else { 0.25 }
            }
            let face = -(gx[k] * -wind[0] + gy[k] * -wind[1]);
            s - 0.35 * face.clamp(-0.6, 1.0).max(0.0) - 0.9 * ((v[k] - c.v[k]) / (dx * 24.0).max(3.0)).clamp(-0.1, 0.35)
        });
        let fill = each(&|k| ((b.v[k] - v[k]) / (dx * 6.0).max(1.0) * 3.0).clamp(-1.0, 1.0));
        let wide = h.blur(6.0f32.max(dx));
        let q = ((6.0 / dx) as usize).clamp(1, n / 4);
        let fall = each(&|k| {
            let (i, j) = (k % n, k / n);
            let g = |a: usize, b: usize| wide.v[b * n + a];
            let (a, b, c, d) = (i.saturating_sub(q), (i + q).min(n - 1), j.saturating_sub(q), (j + q).min(n - 1));
            let (x, y) = ((g(b, j) - g(a, j)) / ((b - a) as f32 * dx), (g(i, d) - g(i, c)) / ((d - c) as f32 * dx));
            (x * x + y * y).sqrt()
        });
        let fall = if let Some(s) = out {
            let mut f = fall;
            for k in 0..nn {
                if dx < 0.4 {
                    let (x, y) = h.xy(k);
                    f[k] = s.fall.at(x, y)
                }
            }
            f
        } else {
            fall
        };
        Shape {
            fall: h.like(fall),
            gx,
            gy,
            hor,
            sky,
            sun,
            cold: h.like(cold),
            area: h.like(area),
            pond: h.like(pond),
            brim: h.like(brim),
            lee: h.like(lee),
            fill: h.like(fill),
            order,
            full,
            h,
        }
    }
    fn horizon(&self, x: f64, y: f64) -> [f32; DIRS] {
        let n = self.h.n;
        let q = |t: f64| ((t / self.h.dx as f64) as isize).clamp(0, n as isize - 1) as usize;
        self.hor[q(y - self.h.y0) * n + q(x - self.h.x0)]
    }
    pub fn slope(&self, x: f64, y: f64) -> (f32, f32) {
        let e = self.h.dx as f64;
        (
            (self.h.at(x + e, y) - self.h.at(x - e, y)) / (2.0 * e as f32),
            (self.h.at(x, y + e) - self.h.at(x, y - e)) / (2.0 * e as f32),
        )
    }
}

include!("water.rs");
