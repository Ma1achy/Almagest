use super::*;

fn planck(nu: f64, t: f64) -> f64 {
    let x = 6.62607015e-34 / 1.380649e-23 * nu / t;
    if x > 500.0 {
        0.0
    } else {
        1.4745e-47 * nu * nu * nu / x.exp_m1()
    }
}
fn below(v: &[f64], x: f64) -> usize {
    v.partition_point(|&a| a < x)
}
pub struct Heat {
    grid: Coarse,
    kabs: [Vec<f64>; 2],
    ksca: [Vec<f64>; 2],
    g: [Vec<f64>; 2],
    star: Vec<f64>,
    t: Vec<f64>,
    em: [Vec<f64>; 2],
    cdf: [Vec<Vec<f64>>; 2],
    lum: f64,
}
impl Heat {
    pub fn cells(&self) -> usize {
        self.grid.nr * self.grid.nt
    }
    pub fn new(grid: Coarse, um: &[f64], opt: &[f64], lum: f64, teff: f64) -> Heat {
        let n = um.len();
        let nu: Vec<f64> = um.iter().map(|u| 2.99792458e8 * 1e6 / u).collect();
        let d: Vec<f64> = (0..n)
            .map(|i| {
                (if i == 0 {
                    nu[1] - nu[0]
                } else if i == n - 1 {
                    nu[i] - nu[i - 1]
                } else {
                    (nu[i + 1] - nu[i - 1]) / 2.0
                })
                .abs()
            })
            .collect();
        let take = |k: usize| [0, 1].map(|p| (0..n).map(|i| opt[i * 6 + p * 3 + k]).collect::<Vec<f64>>());
        let (kabs, ksca, g) = (take(0), take(1), take(2));
        let t: Vec<f64> = (0..260).map(|i| 2.7 * (2000f64 / 2.7).powf(i as f64 / 259.0)).collect();
        let run = |v: Vec<f64>| {
            let mut s = 0.0;
            v.iter()
                .map(|x| {
                    s += x;
                    s
                })
                .collect::<Vec<f64>>()
        };
        let sums = [0, 1].map(|p| {
            t.iter()
                .map(|&t| run((0..n).map(|i| planck(nu[i], t) * kabs[p][i] * d[i]).collect()))
                .collect::<Vec<Vec<f64>>>()
        });
        let em = [0, 1].map(|p: usize| sums[p].iter().map(|c| 4.0 * PI * c[n - 1]).collect::<Vec<f64>>());
        let cdf =
            [0, 1].map(|p: usize| sums[p].iter().map(|c| c.iter().map(|x| x / c[n - 1]).collect()).collect());
        let s = run((0..n).map(|i| planck(nu[i], teff) * d[i]).collect());
        let star = s.iter().map(|x| x / s[n - 1]).collect();
        Heat { grid, kabs, ksca, g, star, t, em, cdf, lum }
    }
    pub fn fly(&self, t0: &[f64], packets: usize, seed: u32) -> Vec<f64> {
        let c = &self.grid;
        let (nr, nt) = (c.nr as i64, c.nt);
        let nn = self.star.len();
        let mut out = vec![0.0; 2 * c.nr * nt];
        let mut m = Mt::new(seed);
        for _ in 0..packets {
            let mu = 2.0 * m.f() - 1.0;
            let s = (1.0 - mu * mu).sqrt();
            let f = 2.0 * PI * m.f();
            let (mut dx, mut dy, mut dz) = (s * f.cos(), s * f.sin(), mu);
            let e = c.r[0] * 1.0000001;
            let (mut x, mut y, mut z) = (e * dx, e * dy, e * dz);
            let mut a = c.locate(x, y, z);
            let mut u = below(&self.star, m.f()).min(nn - 1);
            let mut need = -m.f().ln();
            let mut hops = 0;
            while hops < 20000 {
                let o = a.0 as usize * nt + a.1;
                let (es, el) = (c.rho[o * 2] * AUCM, c.rho[o * 2 + 1] * AUCM);
                let ka = es * self.kabs[0][u] + el * self.kabs[1][u];
                let ks = es * self.ksca[0][u] + el * self.ksca[1][u];
                let kt = ka + ks;
                let (mut t, b) = c.walk(x, y, z, dx, dy, dz, a);
                let hit = kt * t >= need;
                if hit {
                    t = need / kt;
                }
                out[o] += ka * t;
                out[c.nr * nt + o] += 1.0;
                x += t * dx;
                y += t * dy;
                z += t * dz;
                if hit {
                    hops += 1;
                    if m.f() * kt < ka {
                        let it = below(&self.t, t0[o]).max(1).min(self.t.len() - 1) - 1;
                        let p = usize::from(
                            !(m.f() * (es * self.em[0][it] + el * self.em[1][it]) < es * self.em[0][it]),
                        );
                        u = below(&self.cdf[p][it], m.f()).min(nn - 1);
                        (dx, dy, dz) = turn(dx, dy, dz, 0.0, &mut m);
                    } else {
                        let g = if m.f() * ks < es * self.ksca[0][u] { self.g[0][u] } else { self.g[1][u] };
                        (dx, dy, dz) = turn(dx, dy, dz, g, &mut m);
                    }
                    need = -m.f().ln();
                } else {
                    need -= kt * t;
                    a = b;
                    if a.0 >= nr {
                        break;
                    }
                    if a.0 < 0 {
                        let bb = x * dx + y * dy + z * dz;
                        let t = -2.0 * bb;
                        x += t * dx;
                        y += t * dy;
                        z += t * dz;
                        let q = 1.0000001 * c.r[0] / (x * x + y * y + z * z).sqrt();
                        x *= q;
                        y *= q;
                        z *= q;
                        a = c.locate(x, y, z);
                    }
                }
            }
        }
        out
    }
    pub fn end(&self, flown: &[f64], packets: usize, least: f64) -> Vec<f64> {
        let c = &self.grid;
        let (nr, nt) = (c.nr, c.nt);
        let lum = self.lum * 3.828e33 / packets as f64;
        let mut out = vec![0.0; nr * nt];
        let hits = &flown[nr * nt..];
        for i in 0..nr {
            for j in 0..nt {
                let o = i * nt + j;
                let v = 2.0 * PI * (c.r[i + 1].powi(3) - c.r[i].powi(3)) / 3.0
                    * (c.th[j].cos() - c.th[j + 1].cos())
                    * AUCM.powi(3);
                let (a, b) = (c.rho[o * 2], c.rho[o * 2 + 1]);
                if a + b <= 0.0 {
                    continue;
                }
                let want = flown[o] * lum / v;
                let l = |m: usize| a * self.em[0][m] + b * self.em[1][m];
                let (mut lo, mut hi) = (0, self.t.len() - 1);
                while hi - lo > 1 {
                    let m = (lo + hi) / 2;
                    if l(m) < want {
                        lo = m;
                    } else {
                        hi = m;
                    }
                }
                let f = ((want - l(lo)) / (l(hi) - l(lo))).max(0.0).min(1.0);
                out[o] = self.t[lo] * (self.t[hi] / self.t[lo]).powf(f);
            }
        }
        for i in 0..nr {
            let o = i * nt;
            for j in 1..nt / 2 {
                if hits[o + j] < 60.0 {
                    out[o + j] = out[o + j - 1];
                }
                if hits[o + nt - 1 - j] < 60.0 {
                    out[o + nt - 1 - j] = out[o + nt - j];
                }
            }
        }
        for x in &mut out {
            *x = x.max(least);
        }
        out
    }
    pub fn start(&self) -> Vec<f64> {
        let c = &self.grid;
        (0..c.nr)
            .flat_map(|i| {
                let t = (200.0 * self.lum.powf(0.25) * (c.r[i + 1] * c.r[i]).sqrt().powf(-0.5))
                    .max(10.0)
                    .min(1500.0);
                std::iter::repeat(t).take(c.nt)
            })
            .collect()
    }
}
