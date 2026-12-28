// source: discs-systems/transfer.py, planet-discs-3/light.py (NumPy MT19937)
use crate::grid::blur1;
use crate::noise::LATK;
use std::f64::consts::PI;
pub const AUCM: f64 = 1.495978707e13;

pub struct Mt {
    s: [u32; 624],
    i: usize,
}
impl Mt {
    pub fn new(seed: u32) -> Mt {
        let mut s = [0u32; 624];
        let mut q = seed;
        for (i, x) in s.iter_mut().enumerate() {
            *x = q;
            q = (q ^ (q >> 30)).wrapping_mul(1812433253).wrapping_add(i as u32 + 1);
        }
        Mt { s, i: 624 }
    }
    fn word(&mut self) -> u32 {
        if self.i == 624 {
            for k in 0..624 {
                let y = (self.s[k] & 0x8000_0000) | (self.s[(k + 1) % 624] & 0x7fff_ffff);
                self.s[k] = self.s[(k + 397) % 624] ^ (y >> 1) ^ if y & 1 == 1 { 0x9908_b0df } else { 0 };
            }
            self.i = 0;
        }
        let mut y = self.s[self.i];
        self.i += 1;
        y ^= y >> 11;
        y ^= (y << 7) & 0x9d2c_5680;
        y ^= (y << 15) & 0xefc6_0000;
        y ^ (y >> 18)
    }
    pub fn f(&mut self) -> f64 {
        let (a, b) = (self.word() >> 5, self.word() >> 6);
        (a as f64 * 67108864.0 + b as f64) / 9007199254740992.0
    }
}

pub struct Coarse {
    pub nr: usize,
    pub nt: usize,
    pub nf: usize,
    pub r: Vec<f64>,
    pub th: Vec<f64>,
    ph: Vec<f64>,
    ct2: Vec<f64>,
    edge: Vec<(f64, f64)>,
    pub rho: Vec<f64>,
}
pub type At = (i64, usize, usize);
pub type Opt = [[f64; 3]; 2];

fn first_not_below(v: &[f64], x: f64) -> usize {
    v.partition_point(|&a| a < x)
}
impl Coarse {
    pub fn new(shape: [usize; 3], by: [usize; 3], r0: f64, dl: f64, sums: &[f64]) -> Coarse {
        let (nr, nt, nf) = (shape[0] / by[0], shape[1] / by[1], shape[2] / by[2]);
        let [fr, ft, ff] = by;
        let row = nr * nf * 2 + nf;
        let r: Vec<f64> = (0..=nr).map(|i| r0 * (dl * fr as f64 * i as f64).exp()).collect();
        let mut th = vec![0.0; nt + 1];
        th[nt] = PI;
        for (j, t) in th.iter_mut().enumerate().take(nt).skip(1) {
            let u = 1.0 - 2.0 * j as f64 / nt as f64;
            *t = PI / 2.0 - PI / 2.0 * (LATK * u + (1.0 - LATK) * u * u * u);
        }
        let ph: Vec<f64> = (0..=nf).map(|k| 2.0 * PI * k as f64 / nf as f64).collect();
        let mut rho = vec![0.0; nr * nt * nf * 2];
        for j in 0..nt {
            let low = nt - 1 - j;
            let s = &sums[low * row..(low + 1) * row];
            let w: f64 = (0..ft).map(|q| crate::noise::lat_of(low * ft + q, nt * ft).cos()).sum::<f64>()
                * (fr * ff) as f64;
            for i in 0..nr {
                for k in 0..nf {
                    for c in 0..2 {
                        rho[((i * nt + j) * nf + k) * 2 + c] = s[(i * nf + k) * 2 + c] / w / AUCM;
                    }
                }
            }
            for k in 0..nf {
                rho[(j * nf + k) * 2] += s[nr * nf * 2 + k] / (ft * ff) as f64 / ((r[1] - r[0]) * AUCM);
            }
        }
        let ct2 = th.iter().map(|t| t.cos() * t.cos().abs()).collect();
        let edge = ph.iter().map(|p| (p.cos(), p.sin())).collect();
        Coarse { nr, nt, nf, r, th, ph, ct2, edge, rho }
    }

    pub fn of(r: Vec<f64>, th: Vec<f64>, nf: usize, rho: Vec<f64>) -> Coarse {
        let ph: Vec<f64> = (0..=nf).map(|k| 2.0 * PI * k as f64 / nf as f64).collect();
        let ct2 = th.iter().map(|t| t.cos() * t.cos().abs()).collect();
        let edge = ph.iter().map(|p| (p.cos(), p.sin())).collect();
        Coarse { nr: r.len() - 1, nt: th.len() - 1, nf, r, th, ph, ct2, edge, rho }
    }
    #[inline(always)]
    pub fn walk(&self, x: f64, y: f64, z: f64, dx: f64, dy: f64, dz: f64, c0: At) -> (f64, At) {
        let (i, j, k) = c0;
        let ii = i as usize;
        let r = &self.r;
        let b = x * dx + y * dy + z * dz;
        let rr = x * x + y * y + z * z;
        let mut best = 1e30;
        let mut n = c0;
        let c = rr - r[ii + 1] * r[ii + 1];
        let d = b * b - c;
        if d > 0.0 {
            let t = -b + d.sqrt();
            if t < best && t > 0.0 {
                best = t;
                n = (i + 1, j, k);
            }
        }
        if b < 0.0 {
            let c = rr - r[ii] * r[ii];
            let d = b * b - c;
            if d > 0.0 {
                let t = -b - d.sqrt();
                if 0.0 < t && t < best {
                    best = t;
                    n = (i - 1, j, k);
                }
            }
        }
        for s in 0..2 {
            let jj = j + s;
            if jj == 0 || jj == self.nt {
                continue;
            }
            let w = self.ct2[jj];
            let to = if s == 1 { j + 1 } else { j.wrapping_sub(1) };
            if w.abs() < 1e-12 {
                if dz != 0.0 {
                    let t = -z / dz;
                    if 1e-13 * r[ii + 1] < t && t < best {
                        best = t;
                        n = (i, to, k);
                    }
                }
                continue;
            }
            let m = w.abs();
            let a = dz * dz - m;
            let bb = z * dz - m * b;
            let q = z * z - m * rr;
            let d = bb * bb - a * q;
            if d < 0.0 || a == 0.0 {
                continue;
            }
            let d = d.sqrt();
            for sg in 0..2 {
                let t = (-bb + if sg == 1 { d } else { -d }) / a;
                if 1e-12 * r[ii + 1] < t && t < best && (z + t * dz) * w > 0.0 {
                    best = t;
                    n = (i, to, k);
                }
            }
        }
        if self.nf > 1 {
            for s in 0..2 {
                let (cs, sn) = self.edge[k + s];
                let de = dy * cs - dx * sn;
                if de != 0.0 {
                    let t = (x * sn - y * cs) / de;
                    if 1e-12 * r[ii + 1] < t && t < best && (x + t * dx) * cs + (y + t * dy) * sn > 0.0 {
                        best = t;
                        n = (i, j, if s == 1 { (k + 1) % self.nf } else { (k + self.nf - 1) % self.nf });
                    }
                }
            }
        }
        (best, n)
    }
    pub fn locate(&self, x: f64, y: f64, z: f64) -> At {
        let rr = (x * x + y * y + z * z).sqrt();
        let i = first_not_below(&self.r, rr) as i64 - 1;
        let j = first_not_below(&self.th, (z / rr).min(1.0).max(-1.0).acos()) as i64 - 1;
        let k = (y.atan2(x).rem_euclid(2.0 * PI) / (2.0 * PI) * (self.ph.len() - 1) as f64) as usize;
        (
            i.max(0).min(self.r.len() as i64 - 2),
            j.max(0).min(self.th.len() as i64 - 2) as usize,
            k.min(self.ph.len() - 2),
        )
    }
}

#[path = "many/scatter.rs"]
mod scatter;
pub use scatter::turn;
#[path = "many/finish.rs"]
mod finish;
pub use finish::finish;
