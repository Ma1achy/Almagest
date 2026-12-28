use crate::{fft::*, hydro::rate2, vector::*, pat::*};
pub const N: usize = 256;
pub const BANDS: usize = 4;
pub const SIDE: [f32; BANDS] = [9.6, 2.05, 0.44, 0.094];
pub struct Tiles {
    pub side: [f32; BANDS],
    map: Vec<Vec<[f32; 3]>>,
    pub t: f32,
    pub life: [f32; BANDS],
    pub seed: u32,
    pub trim: f32,
}
pub static READS: [std::sync::atomic::AtomicU64; 4] = [const { std::sync::atomic::AtomicU64::new(0) }; 4];
pub static COUNT: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
pub fn tally(k: usize, n: u64) {
    if COUNT.load(std::sync::atomic::Ordering::Relaxed) {
        READS[k].fetch_add(n, std::sync::atomic::Ordering::Relaxed);
    }
}
#[derive(Clone, Copy, Default, Debug)]
pub struct Rip {
    pub h: f32,
    pub sx: f32,
    pub sy: f32,
}
impl Tiles {
    pub fn new(t: f32, speed: f32, depth: f32, g: f32, tension: f32, seed: u32) -> Tiles {
        let k = (9.81 / g).powf(0.5) * (tension / 7.4e-5).sqrt();
        let side = SIDE.map(|s| s * k.clamp(0.5, 4.0));
        let mut map = vec![];
        let mut life = [0.0; BANDS];
        for b in 0..BANDS {
            let l = side[b];
            let mut z = vec![(0f32, 0f32); N * N];
            let mut e = 0f64;
            let mut sp: Vec<(usize, usize, f32, f32, f32, f32)> = vec![];
            for j in 0..N {
                for i in 0..N {
                    let (kx, ky) = (num(i, N, l), num(j, N, l));
                    let k = kx.hypot(ky);
                    let c = k * l / 6.2831853;
                    if c < 4.0 || c >= 18.86 {
                        continue;
                    }
                    let mut r = Rng::new((j * N + i) as u64, (seed + b as u32 * 977) as u64);
                    let a = (-2.0 * r.u().max(1e-6).ln()).sqrt() / (k * k);
                    let p = 6.2831853 * r.u();
                    sp.push((i, j, k, a, p, (rate2(k, depth, g, tension)).sqrt()));
                    e += (a as f64 * k as f64).powi(2) * 0.5;
                }
            }
            let q = (1.0 / e.sqrt()) as f32;
            for (i, j, _, a, p, w) in sp {
                let f = p - w * t;
                z[j * N + i] = (a * q * f.cos(), a * q * f.sin());
            }
            let slope = |z: &Vec<C>, x: bool| {
                let mut d: Vec<C> = (0..N * N)
                    .map(|i| {
                        let k = if x { num(i % N, N, l) } else { num(i / N, N, l) };
                        (-z[i].1 * k, z[i].0 * k)
                    })
                    .collect();
                plane(&mut d, N, true);
                d
            };
            let (gx, gy) = (slope(&z, true), slope(&z, false));
            plane(&mut z, N, true);
            map.push((0..N * N).map(|i| [z[i].0, gx[i].0, gy[i].0]).collect());
            life[b] = (1.1 * 0.62 * l / speed.max(0.05)).clamp(0.35, 9.0);
        }
        Tiles { side, map, t, life, seed, trim: 0.0 }
    }
    pub fn waves(
        speed: f32,
        depth: f32,
        g: f32,
        tension: f32,
        seed: u32,
    ) -> ([f32; BANDS], [f32; BANDS], Vec<[f32; 6]>) {
        let k = (9.81 / g).powf(0.5) * (tension / 7.4e-5).sqrt();
        let side = SIDE.map(|s| s * k.clamp(0.5, 4.0));
        let mut life = [0.0; BANDS];
        let mut out: Vec<[f32; 6]> = vec![];
        let turns = |i: usize| if i <= N / 2 { i as f32 } else { i as f32 - N as f32 };
        for b in 0..BANDS {
            let l = side[b];
            let mut e = 0f64;
            let first = out.len();
            for j in 0..N {
                for i in 0..N {
                    let (kx, ky) = (num(i, N, l), num(j, N, l));
                    let k = kx.hypot(ky);
                    let c = k * l / 6.2831853;
                    if c < 4.0 || c >= 18.86 {
                        continue;
                    }
                    let mut r = Rng::new((j * N + i) as u64, (seed + b as u32 * 977) as u64);
                    let a = (-2.0 * r.u().max(1e-6).ln()).sqrt() / (k * k);
                    let p = 6.2831853 * r.u();
                    out.push([b as f32, turns(i), turns(j), a, p, (rate2(k, depth, g, tension)).sqrt()]);
                    e += (a as f64 * k as f64).powi(2) * 0.5;
                }
            }
            let q = (1.0 / e.sqrt()) as f32;
            for w in &mut out[first..] {
                w[3] *= q;
            }
            life[b] = (1.1 * 0.62 * l / speed.max(0.05)).clamp(0.35, 9.0);
        }
        (side, life, out)
    }
    fn read(&self, b: usize, x: f32, y: f32) -> [f32; 3] {
        let l = self.side[b];
        let (x, y) = (x / l * N as f32, y / l * N as f32);
        let (i, j) = (x.floor(), y.floor());
        let (p, q) = (x - i, y - j);
        let m = N as i32 - 1;
        let (i, j) = (i as i32, j as i32);
        let g = |a: i32, c: i32| &self.map[b][((j + c & m) as usize) * N + (i + a & m) as usize];
        let (a, c, d, e) = (g(0, 0), g(1, 0), g(0, 1), g(1, 1));
        let mut o = [0.0; 3];
        for k in 0..3 {
            o[k] = (a[k] * (1.0 - p) + c[k] * p) * (1.0 - q) + (d[k] * (1.0 - p) + e[k] * p) * q;
        }
        o
    }
    pub fn patches(
        &self,
        x: f32,
        y: f32,
        space: f32,
        life: f32,
        seed: u32,
        flow: &dyn Fn(f32, f32) -> (f32, f32),
        mut f: impl FnMut(f32, f32, f32, f32, f32, u32),
    ) {
        let (a, b, c) = (x / space, y / space, self.t / life);
        let s = (a + b + c) / 3.0;
        let (i, j, k) = ((a + s).floor(), (b + s).floor(), (c + s).floor());
        let u = (i + j + k) / 6.0;
        let (p, q, r) = (a - i + u, b - j + u, c - k + u);
        let (o1, o2) = if p >= q {
            if q >= r {
                ([1, 0, 0], [1, 1, 0])
            } else if p >= r {
                ([1, 0, 0], [1, 0, 1])
            } else {
                ([0, 0, 1], [1, 0, 1])
            }
        } else if q < r {
            ([0, 0, 1], [0, 1, 1])
        } else if p < r {
            ([0, 1, 0], [0, 1, 1])
        } else {
            ([0, 1, 0], [1, 1, 0])
        };
        for (n, o) in [[0, 0, 0], o1, o2, [1, 1, 1]].iter().enumerate() {
            let e = n as f32 / 6.0;
            let (dx, dy, dt) = (p - o[0] as f32 + e, q - o[1] as f32 + e, r - o[2] as f32 + e);
            let w = 0.5 - dx * dx - dy * dy - dt * dt;
            if w <= 0.0 {
                continue;
            }
            let w = w * w * w * 8.0 - self.trim;
            if w <= 0.0 {
                continue;
            }
            let h = hash(i as i32 + o[0], j as i32 + o[1], k as i32 + o[2], seed);
            let (cx, cy) = (x - dx * space, y - dy * space);
            let v = flow(cx, cy);
            let tau = dt * life;
            f(w, dx * space - v.0 * tau, dy * space - v.1 * tau, 6.2831853 * bit(h, 1), 1.0, h);
        }
    }
    pub fn at(&self, b: usize, x: f32, y: f32, flow: &dyn Fn(f32, f32) -> (f32, f32)) -> Rip {
        let l = self.side[b];
        let mut o = Rip::default();
        let mut s = 1e-12;
        self.patches(x, y, 0.62 * l, self.life[b], self.seed + b as u32 * 131, flow, |w, u, v, a, _, h| {
            tally(0, 1);
            let (c, q) = (a.cos(), a.sin());
            let r = self.read(b, u * c + v * q + l * bit(h, 2), v * c - u * q + l * bit(h, 3));
            o.h += w * r[0];
            o.sx += w * (r[1] * c - r[2] * q);
            o.sy += w * (r[1] * q + r[2] * c);
            s += w * w;
        });
        let k = 1.0 / s.sqrt();
        Rip { h: o.h * k, sx: o.sx * k, sy: o.sy * k }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn slopes_have_unit_spread_everywhere() {
        let t = Tiles::new(3.3, 1.0, 1.0, 9.81, 7.4e-5, 5);
        for b in 0..BANDS {
            let mut s = 0.0;
            let n = 40000;
            for i in 0..n {
                let r = t.at(
                    b,
                    (i % 200) as f32 * 0.317 * t.side[b],
                    (i / 200) as f32 * 0.271 * t.side[b],
                    &|_, _| (1.0, 0.2),
                );
                s += r.sx * r.sx + r.sy * r.sy;
            }
            let v = s / n as f32;
            assert!((v - 1.0).abs() < 0.15, "band {b}: {v}");
        }
    }
    #[test]
    fn carried_without_reset() {
        let v = 1.3f32;
        let f = |_: f32, _: f32| (v, 0.0);
        let mk = |t: f32| Tiles::new(t, v, 1.0, 9.81, 7.4e-5, 5);
        let dt = 0.04;
        for b in [0usize, 1] {
            let mut worst = 0.0f32;
            for q in 0..12 {
                let t0 = 2.0 + q as f32 * 0.31;
                let (a, c) = (mk(t0), mk(t0 + dt));
                let (mut on, mut off, mut n0) = (0.0, 0.0, 0.0);
                for i in 0..900 {
                    let (x, y) = ((i % 30) as f32 * 0.21, (i / 30) as f32 * 0.19);
                    let p = a.at(b, x, y, &f).h;
                    let m = c.at(b, x + v * dt, y, &f).h;
                    let s = c.at(b, x, y, &f).h;
                    on += (p - m).powi(2);
                    off += (p - s).powi(2);
                    n0 += p * p;
                }
                assert!(on < off, "band {b} {on} {off}");
                worst = worst.max(on / n0);
            }
            assert!(worst < [0.35, 0.8][b], "band {b}: {worst}");
        }
        for w in [0.002f32, 0.0005] {
            let mut m = 0.0f32;
            let mut e = 0.0f32;
            for q in 0..60 {
                let t0 = 1.0 + q as f32 * 0.107;
                let (a, c) = (mk(t0), mk(t0 + w));
                for i in 0..40 {
                    let (x, y) = (i as f32 * 0.37, i as f32 * 0.11);
                    let d = (a.at(1, x, y, &f).h - c.at(1, x, y, &f).h).abs();
                    m = m.max(d);
                    e += d * d / 2400.0;
                }
            }
            println!("step {w}: worst {m} rms {}", e.sqrt());
            assert!(m < 9.0 * e.sqrt() && e.sqrt() < 1.2 * w);
        }
    }
}
