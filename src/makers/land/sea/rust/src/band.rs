use super::*;

impl Band {
    pub(super) fn new(
        n: usize,
        side: f32,
        k0: f32,
        k1: f32,
        patch: f32,
        swell: Option<usize>,
        seed: u32,
    ) -> Band {
        Band {
            n,
            side,
            k0,
            k1,
            patch,
            swell,
            seed,
            quick: 0.0,
            up: 0.0,
            cross: 0.0,
            lv: vec![],
            gain: vec![],
            amp: vec![],
            om: vec![],
        }
    }
    pub(super) fn amplitudes(&mut self, s: &Shape, sw: &[Swell]) {
        let n = self.n;
        let dk = std::f32::consts::TAU / self.side;
        let mut r = Rand(self.seed as u64);
        self.amp = vec![[0.0; 2]; n * n];
        self.om = vec![0.0; n * n];
        for j in 0..n {
            for i in 0..n {
                let (g1, g2) = (r.n() as f32, r.n() as f32);
                let (kx, ky) = (
                    dk * if i < n / 2 { i as f32 } else { i as f32 - n as f32 },
                    dk * if j < n / 2 { j as f32 } else { j as f32 - n as f32 },
                );
                let k = kx.hypot(ky);
                self.om[j * n + i] = omega(&s.s, k.max(1e-9));
                if k < self.k0 || k >= self.k1 {
                    continue;
                }
                let th = ky.atan2(kx);
                let b = match self.swell {
                    None => s.b(k) * s.spread(k, th),
                    Some(q) => swell_b(&sw[q], k, th),
                };
                let sd = (b / k.powi(4)).sqrt() * dk;
                self.amp[j * n + i] = [sd * g1, sd * g2];
            }
        }
    }
    pub(super) fn fill(&mut self, t: f64, lam: f32, depth: f32) {
        let n = self.n;
        let dk = std::f32::consts::TAU / self.side;
        let mut p: Vec<Vec<[f32; 2]>> = vec![vec![[0.0; 2]; n * n]; 4];
        for j in 0..n {
            for i in 0..n {
                let o = j * n + i;
                let m = ((n - j) % n) * n + (n - i) % n;
                let (a, c) = (self.amp[o], self.amp[m]);
                if a[0] == 0.0 && c[0] == 0.0 {
                    continue;
                }
                let (kx, ky) = (
                    dk * if i < n / 2 { i as f32 } else { i as f32 - n as f32 },
                    dk * if j < n / 2 { j as f32 } else { j as f32 - n as f32 },
                );
                let k = kx.hypot(ky);
                let (d, co) = {
                    let q = (self.om[o] as f64 * t) % std::f64::consts::TAU;
                    ((q.sin()) as f32, q.cos() as f32)
                };
                let hr = 0.5 * (a[0] * co + a[1] * d + c[0] * co + c[1] * d);
                let hi = 0.5 * (a[1] * co - a[0] * d - c[1] * co + c[0] * d);
                let e = lam * (1.0 - 0.55 * smooth(1.5, 14.0, k)) / (k * (k * depth).min(20.0).tanh());
                let mut put = |q: usize, xr: f32, xi: f32, yr: f32, yi: f32| p[q][o] = [xr - yi, xi + yr];
                put(0, hr, hi, -kx * e * hi, kx * e * hr);
                put(1, -ky * e * hi, ky * e * hr, -kx * hi, kx * hr);
                put(2, -ky * hi, ky * hr, -kx * kx * e * hr, -kx * kx * e * hi);
                put(3, -ky * ky * e * hr, -ky * ky * e * hi, -kx * ky * e * hr, -kx * ky * e * hi);
            }
        }
        for q in p.iter_mut() {
            fft2(q, n);
        }
        let mut a: Vec<Texel> = (0..n * n)
            .map(|o| {
                let (sx, sy) = (p[1][o][1], p[2][o][0]);
                [
                    p[0][o][0],
                    p[0][o][1],
                    p[1][o][0],
                    sx,
                    sy,
                    p[2][o][1],
                    p[3][o][0],
                    p[3][o][1],
                    sx * sx,
                    sx * sy,
                    sy * sy,
                    0.0,
                ]
            })
            .collect();
        self.lv.clear();
        let mut n = n;
        loop {
            let m = n / 2;
            let b: Vec<Texel> = if n > 8 {
                (0..m * m)
                    .map(|q| {
                        let (i, j) = (q % m * 2, q / m * 2);
                        let (a0, a1, a2, a3) =
                            (&a[j * n + i], &a[j * n + i + 1], &a[(j + 1) * n + i], &a[(j + 1) * n + i + 1]);
                        let mut r = [0.0; 12];
                        for c in 0..12 {
                            r[c] = 0.25 * (a0[c] + a1[c] + a2[c] + a3[c]);
                        }
                        r
                    })
                    .collect()
            } else {
                vec![]
            };
            self.lv.push((n, a));
            if n <= 8 {
                break;
            }
            a = b;
            n = m;
        }
        let l = &self.lv.last().expect("fill pushes a level before testing its size").1;
        self.up = l.iter().map(|x| x[8]).sum::<f32>() / l.len() as f32;
        self.cross = l.iter().map(|x| x[10]).sum::<f32>() / l.len() as f32;
    }
    #[inline]
    pub(super) fn sample(&self, tu: f32, tv: f32, l0: usize, f: f32) -> Texel {
        let mut r = [0.0; 12];
        for z in 0..2 {
            let wz = if z == 1 { f } else { 1.0 - f };
            if wz <= 0.0 {
                continue;
            }
            let (n, d) = &self.lv[l0 + z];
            let n = *n;
            let m = n as i32 - 1;
            let lv = l0 + z;
            let sh = 0.5 - 0.5 / (1u32 << lv) as f32;
            let px = (tu - tu.floor()) * n as f32 - sh;
            let py = (tv - tv.floor()) * n as f32 - sh;
            let (i, j) = (floor(px), floor(py));
            let (p, q) = (px - i as f32, py - j as f32);
            let (i0, i1) = ((i & m) as usize, ((i + 1) & m) as usize);
            let (j0, j1) = ((j & m) as usize * n, ((j + 1) & m) as usize * n);
            let (a, b, c, e) = (&d[j0 + i0], &d[j0 + i1], &d[j1 + i0], &d[j1 + i1]);
            let (wa, wb, wc, wd) =
                (wz * (1.0 - p) * (1.0 - q), wz * p * (1.0 - q), wz * (1.0 - p) * q, wz * p * q);
            for t in 0..12 {
                r[t] += a[t] * wa + b[t] * wb + c[t] * wc + e[t] * wd;
            }
        }
        r
    }
}
impl Band {
    pub fn filled(&self) -> bool {
        !self.lv.is_empty()
    }
    pub fn slopes(&self) -> impl Iterator<Item = [f32; 4]> + '_ {
        self.lv.iter().flat_map(|(_, level)| level).map(|x| [x[3], x[4], x[8] + x[10], x[5] + x[6]])
    }
    pub fn made_of(&self) -> (u32, &[f32], &[[f32; 2]]) {
        (self.seed, &self.gain, &self.amp)
    }
}
