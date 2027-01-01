pub const NL: usize = 4;
pub type V = [f32; NL];
pub const ZERO: V = [0.; NL];
pub type P3 = [f64; 3];
pub fn dot(a: P3, b: P3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
pub fn add(a: P3, b: P3, k: f64) -> P3 {
    [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
}
#[inline(always)]
pub fn expm(x: &V) -> V {
    let mut o = ZERO;
    for i in 0..NL {
        let y = (-x[i]).max(-80.) * 1.442695;
        let f = y.floor();
        let g = (y - f) * 0.6931472;
        let p =
            1. + g * (1. + g * (0.5 + g * (0.16666667 + g * (0.04166667 + g * (0.0083333 + g * 0.0014)))));
        o[i] = f32::from_bits((((f as i32) + 127) << 23) as u32) * p
    }
    o
}
#[inline(always)]
pub fn halves(d: f32, e: f32) -> (f32, f32) {
    let far = if d < 2e-2 { 0.5 - d / 3. + d * d / 8. } else { ((1. - e) / d - e) / d };
    let all = if d < 2e-2 { 1. - 0.5 * d + d * d / 6. } else { (1. - e) / d };
    (all - far, far)
}
pub use crate::math::par;
pub struct Out<T>(*mut T);
unsafe impl<T> Sync for Out<T> {}
impl<T> Out<T> {
    pub fn new(v: &mut [T]) -> Self {
        Out(v.as_mut_ptr())
    }
    pub unsafe fn set(&self, i: usize, v: T) {
        *self.0.add(i) = v
    }
}

#[path = "air_peak.rs"]
mod air_peak;
#[path = "air_solve.rs"]
mod air_solve;
pub use air_solve::Solving;

pub struct Scat {
    pub eddington: [bool; NL],
    pub prof: Vec<f32>,
    pub sca: V,
    pub abs: V,
    pub phase: Vec<V>,
    pub chi: Vec<V>,
    pub peak: V,
}
pub struct Opt {
    pub nodes_mu: usize,
    pub ups: usize,
    pub around: usize,
    pub order: usize,
    pub bend: bool,
    pub delta: f32,
    pub beta: f32,
    pub quality: f32,
    pub few_rays: bool,
}
pub struct Air {
    pub r: f64,
    pub top: f64,
    pub sun: f64,
    pub oxygen_cd_m2: f32,
    pub lam: V,
    pub e: V,
    pub albedo: V,
    pub refr: V,
    pub dens: Vec<f32>,
    pub zn: Vec<f32>,
    pub rgb: [V; 3],
    pub absorb: Vec<(Vec<f32>, V)>,
    pub scat: Vec<Scat>,
    pub nz: usize,
    pub hs: Vec<f32>,
    pub n: usize,
    pub nc: usize,
    pub quality: f32,
    pub few_rays: bool,
    pub tz: usize,
    pub tm: usize,
    pub emin: Vec<f32>,
    pub tsun: Vec<V>,
    pub tglow: Vec<V>,
    pub twhole: Vec<V>,
    pub beta: f32,
    pub halo: (f32, f32),
    pub ax: Vec<f32>,
    lut: Vec<u16>,
    pub a: Vec<V>,
    pub gd: Vec<V>,
    pub sweeps: usize,
    pub residual: f64,
}
pub struct Local {
    pub peak: V,
    pub ext: V,
    pub kept: V,
    pub sca: [f32; 8],
}

impl Air {
    pub fn load(path: &str) -> Air {
        let words = crate::tables::floats(path);
        let u = |i: usize| words[i].to_bits() as usize;
        let (nl, nz, nt, ns, na, nn) = (u(0), u(1), u(2), u(3), u(4), u(5));

        let f = &words[6..];
        let mut p = 0;
        let mut take = |n: usize| {
            p += n;
            f[p - n..p].to_vec()
        };
        let v = |x: Vec<f32>| -> V { std::array::from_fn(|i| x[i]) };
        let h = take(4);
        let lam = v(take(nl));
        let e = v(take(nl));
        let albedo = v(take(nl));
        let refr = v(take(nl));
        let dens = take(nz);
        let zn = take(nn);
        let m = take(3 * nl);
        let mut rgb = [ZERO; 3];
        for i in 0..NL {
            for c in 0..3 {
                rgb[c][i] = m[i * 3 + c] * (nl / NL) as f32
            }
        }
        let absorb = (0..na).map(|_| (take(nz), v(take(nl)))).collect();
        let scat = (0..ns)
            .map(|_| {
                let prof = take(nz);
                let sca = v(take(nl));
                let abs = v(take(nl));
                let ph = take(nt * nl);
                Scat {
                    prof,
                    sca,
                    abs,
                    phase: ph.chunks_exact(nl).map(|row| std::array::from_fn(|i| row[i])).collect(),
                    chi: vec![],
                    eddington: [false; NL],
                    peak: ZERO,
                }
            })
            .collect();
        let mut a = Air {
            r: h[0] as f64,
            top: h[1] as f64,
            sun: h[2] as f64,
            oxygen_cd_m2: h[3],
            lam,
            e,
            albedo,
            refr,
            dens,
            zn,
            rgb,
            absorb,
            scat,
            nz,
            hs: vec![],
            n: 0,
            nc: 0,
            quality: 1.,
            few_rays: false,
            tz: 0,
            tm: 0,
            emin: vec![],
            tsun: vec![],
            tglow: vec![],
            twhole: vec![],
            beta: 0.,
            halo: (5., 2.),
            ax: vec![],
            lut: vec![],
            a: vec![],
            gd: vec![],
            sweeps: 0,
            residual: 0.,
        };
        let ext: Vec<f32> = (0..nz)
            .map(|i| {
                let l = a.local_i(i);
                l[3].max(l[0])
            })
            .collect();
        let z = |i: usize| (a.top as f32) * (i as f32 / (nz - 1) as f32).powi(2);
        let mut hs = vec![0f32; nz];
        for i in 0..nz {
            let (p, q) = (i.saturating_sub(1), (i + 1).min(nz - 1));
            let g = (ext[q] - ext[p]).abs() / (z(q) - z(p));
            hs[i] = (0.22 * ext[i] / g.max(1e-30))
                .min(0.35 / ext[i].max(1e-30))
                .clamp(a.top as f32 / 2500., a.top as f32 / 25.)
        }
        let c = hs.clone();
        for i in 0..nz {
            for k in 0..8 {
                hs[i] = hs[i].min(c[(i + k).min(nz - 1)]).min(c[i.saturating_sub(k)])
            }
        }
        a.hs = hs;
        a.across(96);
        a
    }
    pub fn across(&mut self, rows: usize) {
        (self.tz, self.tm) = (rows, rows * 8 / 3);
    }
    fn local_i(&self, i: usize) -> V {
        let mut e = ZERO;
        for (p, s) in &self.absorb {
            for l in 0..NL {
                e[l] += p[i] * s[l]
            }
        }
        for c in &self.scat {
            for l in 0..NL {
                e[l] += c.prof[i] * (c.sca[l] + c.abs[l])
            }
        }
        e
    }
    #[inline(always)]
    pub fn at(&self, z: f32) -> (usize, f32) {
        let u = (z.max(0.) / self.top as f32).min(1.).sqrt() * (self.nz - 1) as f32;
        let i = (u as usize).min(self.nz - 2);
        (i, u - i as f32)
    }
    #[inline(always)]
    pub fn local(&self, z: f32) -> Local {
        let (i, f) = self.at(z);
        let mut o = Local { peak: ZERO, ext: ZERO, kept: ZERO, sca: [0.; 8] };
        for (p, s) in &self.absorb {
            let d = p[i] + f * (p[i + 1] - p[i]);
            for l in 0..NL {
                o.ext[l] += d * s[l]
            }
        }
        for (k, c) in self.scat.iter().enumerate() {
            let d = c.prof[i] + f * (c.prof[i + 1] - c.prof[i]);
            o.sca[k] = d;
            for l in 0..NL {
                o.ext[l] += d * (c.sca[l] + c.abs[l]);
                o.peak[l] += d * c.peak[l];
                if !c.eddington[l] {
                    o.kept[l] += d * c.peak[l]
                }
            }
        }
        o
    }
    pub fn index(&self, z: f64) -> (f64, f64) {
        let (i, f) = self.at(z as f32);
        let d = self.dens[i] + f * (self.dens[i + 1] - self.dens[i]);
        let g = |k: usize| self.top * (k as f64 / (self.nz - 1) as f64).powi(2);
        (d as f64, (self.dens[i + 1] - self.dens[i]) as f64 / (g(i + 1) - g(i)))
    }
    #[inline(always)]
    pub fn step(&self, z: f64, m: f64) -> f64 {
        let (i, _) = self.at(z as f32);
        let h = self.hs[i] as f64 / self.quality as f64;
        (h / m.abs().max(1e-9)).min((2. * self.r * h).sqrt()).min(self.top / 4. + 0. * m)
    }
    #[inline(always)]
    pub fn phases(&self, c: f64) -> [V; 8] {
        let mut o = [ZERO; 8];
        let n = self.scat[0].phase.len();
        let u = (c.clamp(-1., 1.).acos() / std::f64::consts::PI).sqrt() as f32 * (n - 1) as f32;
        let i = (u as usize).min(n - 2);
        let f = u - i as f32;
        for (k, s) in self.scat.iter().enumerate() {
            let (a, b) = (&s.phase[i], &s.phase[i + 1]);
            for l in 0..NL {
                o[k][l] = (a[l] + f * (b[l] - a[l])) * s.sca[l] / (4. * std::f32::consts::PI)
            }
        }
        o
    }

    fn blunt(&self, c: f64) -> [V; 8] {
        let mut o = [ZERO; 8];
        for (k, s) in self.scat.iter().enumerate() {
            let (mut a, mut b) = (1f32, c as f32);
            for l in 0..=self.n {
                for x in 0..NL {
                    o[k][x] += (2 * l + 1) as f32 * s.chi[l][x] * a * s.sca[x] / (4. * std::f32::consts::PI)
                }
                let t = ((2 * l + 3) as f32 * c as f32 * b - (l + 1) as f32 * a) / (l + 2) as f32;
                a = b;
                b = t
            }
        }
        o
    }

    pub fn bent(&self, z0: f64, a0: f64, lam: usize, bend: bool) -> Option<(f64, V, V, V)> {
        let (mut t2, mut t3) = (ZERO, ZERO);
        let (mut r, mut a, mut t, mut turned) = (self.r + z0, a0, ZERO, 0f64);
        let mut steps = 0;
        let clear = self.r + self.top;
        let n0 = if bend { self.refr[lam] as f64 } else { 0. };
        let stride = if self.few_rays { 2. } else { 0.5 };
        loop {
            steps += 1;
            if steps > 6000 || t[NL - 1] > 60. || a < -0.5 && r < clear && z0 < 1. {
                return None;
            }
            let z = r - self.r;
            let h = (self.step(z, a.sin()) * stride).min(3000. + 0.03 * z).min(self.r * 0.02);
            let l = self.local(z as f32);
            let (d, g) = self.index(z);
            let k1 = a.cos() * (1. / r + n0 * g / (1. + n0 * d));
            let am = a + 0.5 * h * k1;
            let rm = r + 0.5 * h * a.sin();
            let (d, g) = self.index(rm - self.r);
            let b = n0 * g / (1. + n0 * d);
            a += h * am.cos() * (1. / rm + b);
            turned -= h * am.cos() * b;
            r += h * am.sin();
            let l2 = self.local((r - self.r).max(0.) as f32);
            for i in 0..NL {
                t[i] += 0.5 * h as f32 * (l.ext[i] + l2.ext[i]);
                t2[i] += 0.5 * h as f32 * (l.peak[i] + l2.peak[i]);
                t3[i] += 0.5 * h as f32 * (l.kept[i] + l2.kept[i])
            }
            if r < self.r {
                return None;
            }
            if r > self.r + self.top {
                return Some((turned, t, t2, t3));
            }
        }
    }
    pub fn lit_as(&mut self, solved: &Air) {
        self.emin = solved.emin.clone();
        self.tsun = solved.twhole.clone();
        self.tglow = solved.twhole.clone();
    }
    pub fn sunlight(&mut self, bend: bool) {
        let (tz, tm) = (self.tz, self.tm);
        self.emin = vec![0.; tz];
        self.tsun = vec![ZERO; tz * tm];
        let hp = std::f64::consts::FRAC_PI_2;
        let mut rows = Vec::with_capacity(tz);
        let me: &Air = self;
        // source: ESTIMATE, a quarter of the heights and a third of the rays for an air that stands until the whole one is there
        let (every, n) = if me.few_rays { (4, 90) } else { (1, 260) };
        for i in (0..tz).step_by(every).chain((every > 1).then_some(tz - 1)) {
            let z = me.top * (i as f64 / (tz - 1) as f64).powi(2);
            let z = z.min(me.top * 0.99999);
            let mut lo = -(me.r / (me.r + z)).acos() - 0.02;
            let mut hi = 0.02;
            if i == 0 {
                lo = -1e-9;
                hi = 1e-7
            }
            for _ in 0..40 {
                let m = 0.5 * (lo + hi);
                if me.bent(z, m, 3, bend).is_some() {
                    hi = m
                } else {
                    lo = m
                }
            }
            let mut s: Vec<(f64, f64, V, V, V)> = (0..n)
                .map(|k| {
                    let a = hi + (hp - hi) * (k as f64 / (n - 1) as f64).powf(3.);
                    let (b, t, t2, t3) = me.bent(z, a, 3, bend).unwrap_or((0., [60.; NL], ZERO, ZERO));
                    (a - b, a, t, t2, t3)
                })
                .collect();
            s.sort_by(|a, b| a.0.total_cmp(&b.0));
            let q = me.sun.max(1e-5);
            let e0 = s[0].0 - q;
            let val = |e: f64| -> (V, V, V) {
                if e < s[0].0 {
                    return (ZERO, ZERO, ZERO);
                }
                let k = s.partition_point(|p| p.0 <= e).clamp(1, n - 1);
                let (a, b) = (&s[k - 1], &s[k]);
                let w = (b.0 - a.0).max(1e-12);
                let f = ((e - a.0) / w).min(1.) as f32;
                let thin = ((b.1 - a.1) / w).clamp(0., 1.) as f32;
                let (mut t, mut u, mut x) = (ZERO, ZERO, ZERO);
                for l in 0..NL {
                    t[l] = a.2[l] + f * (b.2[l] - a.2[l]);
                    u[l] = t[l] + me.beta * (a.3[l] + f * (b.3[l] - a.3[l]));
                    let (p, q) = (a.2[l] + a.4[l], b.2[l] + b.4[l]);
                    x[l] = p + f * (q - p)
                }
                let (mut o, mut g, mut y) = (expm(&t), expm(&u), expm(&x));
                for l in 0..NL {
                    o[l] *= thin;
                    g[l] *= thin;
                    y[l] *= thin
                }
                (o, g, y)
            };
            let row: Vec<(V, V, V)> = (0..tm)
                .map(|k| {
                    let e = e0 + (hp - e0) * (k as f64 / (tm - 1) as f64).powi(2);
                    let (mut o, mut g, mut y) = (ZERO, ZERO, ZERO);
                    let mut ws = 0f32;
                    for j in 0..15 {
                        let x = (j as f64 + 0.5) / 7.5 - 1.;
                        let w = (1. - x * x).sqrt() as f32;
                        let v = val((e + q * x).min(hp));
                        ws += w;
                        for l in 0..NL {
                            o[l] += w * v.0[l];
                            g[l] += w * v.1[l];
                            y[l] += w * v.2[l]
                        }
                    }
                    for l in 0..NL {
                        o[l] /= ws;
                        g[l] /= ws;
                        y[l] /= ws
                    }
                    (o, g, y)
                })
                .collect();
            rows.push((i, e0, row));
        }
        self.tglow = vec![ZERO; tz * tm];
        self.twhole = vec![ZERO; tz * tm];
        for (i, e0, row) in rows {
            self.emin[i] = e0 as f32;
            for (k, r) in row.iter().enumerate() {
                self.tsun[i * tm + k] = r.0;
                self.tglow[i * tm + k] = r.1;
                self.twhole[i * tm + k] = r.2
            }
        }
        for i in (0..tz - 1).filter(|i| i % every > 0) {
            let (from, to) = (i - i % every, (i - i % every + every).min(tz - 1));
            let f = (i - from) as f32 / (to - from) as f32;
            self.emin[i] = self.emin[from] + f * (self.emin[to] - self.emin[from]);
            for table in [&mut self.tsun, &mut self.tglow, &mut self.twhole] {
                for k in 0..tm {
                    let (a, b) = (table[from * tm + k], table[to * tm + k]);
                    table[i * tm + k] = std::array::from_fn(|l| a[l] + f * (b[l] - a[l]))
                }
            }
        }
    }
    #[inline(always)]
    pub fn lit(&self, z: f64, ms: f64) -> V {
        self.seen(&self.tsun, z, ms)
    }
    #[inline(always)]
    pub fn glow(&self, z: f64, ms: f64) -> V {
        self.seen(&self.tglow, z, ms)
    }
    // source: fitted in check.py
    pub fn glowing(&self, cs: f64) -> f32 {
        let a = cs.clamp(-1., 1.).acos().to_degrees() as f32;
        let (n, w) = self.halo;
        1. / (1. + (a / n).powf(w)) * (a < 60.) as u8 as f32
    }
    #[inline(always)]
    fn seen(&self, t: &[V], z: f64, ms: f64) -> V {
        let u = ((z / self.top).clamp(0., 1.).sqrt() as f32) * (self.tz - 1) as f32;
        let i = (u as usize).min(self.tz - 2);
        let f = u - i as f32;
        let e0 = self.emin[i] + f * (self.emin[i + 1] - self.emin[i]);
        let e = (ms as f32).clamp(-1., 1.).asin();
        if e <= e0 {
            return ZERO;
        }
        let x = ((e - e0) / (std::f32::consts::FRAC_PI_2 - e0)).min(1.).sqrt() * (self.tm - 1) as f32;
        let j = (x as usize).min(self.tm - 2);
        let g = x - j as f32;
        let k = i * self.tm + j;
        let (a, b, c, d) = (&t[k], &t[k + 1], &t[k + self.tm], &t[k + self.tm + 1]);
        let mut o = ZERO;
        let (p, q, r, s) = ((1. - f) * (1. - g), (1. - f) * g, f * (1. - g), f * g);
        for l in 0..NL {
            o[l] = p * a[l] + q * b[l] + r * c[l] + s * d[l]
        }
        o
    }

    #[inline(always)]
    fn basis(&self, m: f32, cosp: f32, b: &mut [f32]) {
        let n = self.n;
        let s = (1. - m * m).max(0.).sqrt();
        let (mut c0, mut c1) = (1f32, cosp);
        let mut pmm = 1f32;
        let mut k = 0;
        for q in 0..=n {
            let cq = if q == 0 { 1. } else { c1 };
            if q > 0 {
                pmm *= s * (((2 * q - 1) as f32) / ((2 * q) as f32)).sqrt();
                if q > 1 {
                    let t = 2. * cosp * c1 - c0;
                    c0 = c1;
                    c1 = t
                }
            }
            let cq = if q > 1 { c1 } else { cq };
            let w = if q == 0 { 1. } else { std::f32::consts::SQRT_2 } * cq;
            let (mut p0, mut p1) = (0f32, pmm);
            for l in q..=n {
                b[k] = p1 * w;
                k += 1;
                let (lf, qf) = (l as f32, q as f32);
                let d = ((lf + 1.) * (lf + 1.) - qf * qf).sqrt();
                let t = ((2. * lf + 1.) * m * p1 - (lf * lf - qf * qf).sqrt() * p0) / d;
                p0 = p1;
                p1 = t
            }
        }
    }
    pub fn setup(&mut self, o: &Opt) {
        self.n = o.order;
        self.nc = (o.order + 1) * (o.order + 2) / 2;
        self.quality = o.quality;
        self.few_rays = o.few_rays;
        self.beta = o.beta;
        let n = o.order;
        let nt = 4096;
        for (index, s) in self.scat.iter_mut().enumerate() {
            let mut chi = vec![ZERO; n + 2];
            let np = s.phase.len();
            let mut tot = ZERO;
            for k in 0..nt {
                let th = std::f32::consts::PI * ((k as f32 + 0.5) / nt as f32).powi(2);
                let dth = std::f32::consts::PI * 2. * (k as f32 + 0.5) / (nt * nt) as f32;
                let u = ((k as f32 + 0.5) / nt as f32) * (np - 1) as f32;
                let i = (u as usize).min(np - 2);
                let f = u - i as f32;
                let mu = th.cos();
                let w = 0.5 * th.sin() * dth;
                let (mut a, mut b) = (1f32, mu);
                for l in 0..n + 2 {
                    for q in 0..NL {
                        chi[l][q] += w * a * (s.phase[i][q] + f * (s.phase[i + 1][q] - s.phase[i][q]))
                    }
                    let t = ((2 * l + 3) as f32 * mu * b - (l + 1) as f32 * a) / (l + 2) as f32;
                    a = b;
                    b = t
                }
            }
            for q in 0..NL {
                tot[q] = chi[0][q]
            }
            for l in 0..n + 2 {
                for q in 0..NL {
                    chi[l][q] /= tot[q]
                }
            }
            if o.delta > 0. {
                air_peak::scale_peak(s, &mut chi, n, o.delta, self.top as f32, index > 0);
            }
            s.chi = chi
        }
        let mut e: Vec<f64> = vec![-90., -60., -45., -35., -28.];
        let nm = o.nodes_mu;
        for k in 0..nm {
            e.push(-24. + 27. * k as f64 / nm as f64)
        }
        let nd = nm / 3;
        for k in 0..=nd {
            let x = k as f64 / nd as f64;
            e.push(3. + 87. * (0.35 * x + 0.65 * x * x))
        }
        self.ax = e.iter().map(|d| d.to_radians().sin() as f32).collect();
        let m = self.ax.len();
        self.lut = (0..8192)
            .map(|i| {
                let x = i as f32 / 8191. * 2. - 1.;
                (self.ax.partition_point(|a| *a <= x).clamp(1, m - 1) - 1) as u16
            })
            .collect();
    }
    #[inline(always)]
    pub fn mu_at(&self, ms: f32) -> (usize, f32) {
        let mut j = self.lut[((ms + 1.) * 0.5 * 8191.).clamp(0., 8191.) as usize] as usize;
        while j + 2 < self.ax.len() && self.ax[j + 1] < ms {
            j += 1
        }
        while j > 0 && self.ax[j] > ms {
            j -= 1
        }
        (j, ((ms - self.ax[j]) / (self.ax[j + 1] - self.ax[j])).clamp(0., 1.))
    }
    #[inline(always)]
    pub fn z_at(&self, z: f32) -> (usize, f32) {
        let n = self.zn.len();
        let i = self.zn.partition_point(|a| *a <= z).clamp(1, n - 1) - 1;
        (i, ((z - self.zn[i]) / (self.zn[i + 1] - self.zn[i])).clamp(0., 1.))
    }
    #[inline(always)]
    pub fn later(&self, a: &[V], z: f32, loc: &Local, up: f32, ms: f32, cosp: f32) -> V {
        let (i, f) = self.z_at(z);
        let (j, g) = self.mu_at(ms);
        let m = self.ax.len();
        let nc = self.nc;
        let mut b = [0f32; 91];
        self.basis(up, cosp, &mut b);
        let base = |i: usize, j: usize| (i * m + j) * nc;
        let (p, q, r, s) = ((1. - f) * (1. - g), (1. - f) * g, f * (1. - g), f * g);
        let (a0, a1, a2, a3) = (
            &a[base(i, j)..][..nc],
            &a[base(i, j + 1)..][..nc],
            &a[base(i + 1, j)..][..nc],
            &a[base(i + 1, j + 1)..][..nc],
        );
        let mut per = [ZERO; 14];
        let mut k = 0;
        for q0 in 0..=self.n {
            for l in q0..=self.n {
                let w = b[k];
                for x in 0..NL {
                    per[l][x] += w * (p * a0[k][x] + q * a1[k][x] + r * a2[k][x] + s * a3[k][x])
                }
                k += 1
            }
        }
        let mut o = ZERO;
        for (c, sc) in self.scat.iter().enumerate() {
            let d = loc.sca[c];
            if d < 1e-20 {
                continue;
            }
            for l in 0..=self.n {
                let w = d * (2 * l + 1) as f32;
                let ch = &sc.chi[l];
                for x in 0..NL {
                    o[x] += w * ch[x] * sc.sca[x] * per[l][x]
                }
            }
        }
        for x in 0..NL {
            o[x] = o[x].max(0.)
        }
        o
    }
    pub fn ground_sky(&self, ms: f32) -> V {
        let (j, g) = self.mu_at(ms);
        let mut o = ZERO;
        for l in 0..NL {
            o[l] = self.gd[j][l] * (1. - g) + self.gd[j + 1][l] * g
        }
        o
    }

    pub fn solve_kept(&mut self, o: &Opt, path: &str) {
        let key = format!(
            "{path}.{}-{}-{}-{}-{}-{}-{}-{}.tab2",
            o.nodes_mu, o.ups, o.around, o.order, o.bend, o.delta, o.beta, o.quality
        );
        if let Some(f) = crate::tables::given(&key) {
            self.setup(o);
            let v = |f: &[f32]| -> Vec<V> {
                f.chunks_exact(4).map(|c| std::array::from_fn(|i| c[i % 4])).collect()
            };
            let p = self.tz;
            let n = 4 * self.tz * self.tm;
            let m = 4 * self.ax.len();
            self.emin = f[..p].to_vec();
            self.tsun = v(&f[p..p + n]);
            self.tglow = v(&f[p + n..p + 2 * n]);
            self.gd = v(&f[p + 2 * n..p + 2 * n + m]);
            self.a = v(&f[p + 2 * n + m..]);
            return;
        }
        self.solve(o);
    }
    pub fn solve(&mut self, o: &Opt) {
        let mut work = Solving::begin(self, o);
        while !work.sweep(self) {}
    }
    pub fn walk<F: FnMut(f64, f64, V, Local)>(&self, z0: f64, m: f64, mut f: F) -> Option<(f64, V)> {
        let r0 = self.r + z0;
        let b2 = r0 * r0 * (1. - m * m);
        let hits = m < 0. && b2 < self.r * self.r;
        let tend = if hits {
            -r0 * m - (self.r * self.r - b2).sqrt()
        } else {
            -r0 * m + ((self.r + self.top).powi(2) - b2).max(0.).sqrt()
        };
        if tend <= 0. {
            return if hits { Some((0., [1.; NL])) } else { None };
        }
        let zed = |t: f64| ((r0 * r0 + 2. * r0 * t * m + t * t).sqrt() - self.r).clamp(0., self.top);
        let mut t = 0.;
        let mut z = z0;
        let mut loc = self.local(z as f32);
        let mut tau = ZERO;
        let mut tr = [1f32; NL];
        let mut near = ZERO;
        loop {
            let sl = (r0 * m + t) / (self.r + z);
            let mut h = self.step(z, sl);
            let mut last = false;
            if t + h * 1.3 >= tend {
                h = tend - t;
                last = true
            }
            let t1 = t + h;
            let z1 = zed(t1);
            let l1 = self.local(z1 as f32);
            let mut d = ZERO;
            let mut w1 = ZERO;
            let mut w = ZERO;
            let hf = h as f32;
            for i in 0..NL {
                d[i] = 0.5 * hf * (loc.ext[i] + l1.ext[i])
            }
            let e = expm(&d);
            for i in 0..NL {
                let (a, b) = halves(d[i], e[i]);
                w[i] = near[i] + tr[i] * hf * a;
                w1[i] = tr[i] * hf * b;
                tau[i] += d[i];
                tr[i] *= e[i]
            }
            f(t, z, w, loc);
            near = w1;
            t = t1;
            z = z1;
            loc = l1;
            let dark = tr.iter().all(|x| *x < 3e-4);
            if last || dark {
                f(t, z, near, loc);
                return if hits && !dark { Some((tend, tr)) } else { None };
            }
        }
    }
    pub fn ray(&self, o: P3, d: P3, s: P3, single: bool, multi: bool) -> (V, V) {
        let mut o = o;
        let r = dot(o, o).sqrt();
        let mut l = ZERO;
        if r > self.r + self.top {
            let b = dot(o, d);
            let q = b * b - r * r + (self.r + self.top).powi(2);
            if q <= 0. || b >= 0. {
                return (l, [1.; NL]);
            }
            o = add(o, d, -b - q.sqrt() + 1e-6 * self.top)
        }
        let r = dot(o, o).sqrt().min(self.r + self.top).max(self.r);
        let m = dot(o, d) / r;
        let ms = dot(o, s) / r;
        let cs = dot(d, s);
        let ph = self.phases(cs);
        let gl = self.glowing(cs);
        let mut tau2 = ZERO;
        let mut pk0 = self.local((r - self.r) as f32).peak;
        let mut tau = [0f32; NL];
        let mut pz = (0., self.local((r - self.r) as f32).ext);
        let end = self.walk(r - self.r, m, |t, z, w, loc| {
            let rr = self.r + z;
            let sm = ((r * ms + t * cs) / rr).clamp(-1., 1.);
            let h = (t - pz.0) as f32 * 0.5;
            for x in 0..NL {
                tau[x] += h * (pz.1[x] + loc.ext[x])
            }
            for x in 0..NL {
                tau2[x] += h * (pk0[x] + loc.peak[x]) * self.beta
            }
            pk0 = loc.peak;
            pz = (t, loc.ext);
            if single {
                let mut e = self.lit(z, sm);
                if gl > 0. {
                    let g = self.glow(z, sm);
                    let q = expm(&tau2);
                    for x in 0..NL {
                        e[x] += gl * (g[x] * q[x] - e[x])
                    }
                }
                for c in 0..self.scat.len() {
                    for x in 0..NL {
                        l[x] += w[x] * loc.sca[c] * ph[c][x] * e[x]
                    }
                }
            }
            if multi && sm > -0.42 {
                let up = (r * m + t) / rr;
                let den = ((1. - sm * sm) * (1. - up * up)).max(1e-12).sqrt();
                let v = self.later(
                    &self.a,
                    z as f32,
                    &loc,
                    up as f32,
                    sm as f32,
                    ((cs - sm * up) / den).clamp(-1., 1.) as f32,
                );
                for x in 0..NL {
                    l[x] += w[x] * v[x]
                }
            }
        });
        let mut tr = expm(&tau);
        if let Some((t, w)) = end {
            let sm = ((r * ms + t * cs) / self.r).clamp(-1., 1.);
            let mut e = if multi { self.ground_sky(sm as f32) } else { ZERO };
            if single {
                let q = self.lit(0., sm);
                for x in 0..NL {
                    e[x] += q[x] * sm.max(0.) as f32
                }
            }
            for x in 0..NL {
                l[x] += w[x] * self.albedo[x] / std::f32::consts::PI * e[x]
            }
            tr = ZERO
        }
        (l, tr)
    }
}
fn sub(a: &V, b: &V) -> V {
    let mut o = *a;
    for i in 0..NL {
        o[i] -= b[i]
    }
    o
}
fn gaussj(mut g: Vec<Vec<f64>>) -> Option<Vec<f64>> {
    let n = g.len();
    for i in 0..n {
        let p = (i..n).max_by(|a, b| g[*a][i].abs().total_cmp(&g[*b][i].abs()))?;
        g.swap(i, p);
        if g[i][i].abs() < 1e-300 {
            return None;
        }
        for r in 0..n {
            if r != i {
                let k = g[r][i] / g[i][i];
                for c in i..=n {
                    let v = g[i][c];
                    g[r][c] -= k * v
                }
            }
        }
    }
    Some((0..n).map(|i| g[i][n] / g[i][i]).collect())
}
pub fn gauss(n: usize) -> (Vec<f64>, Vec<f64>) {
    let mut x = vec![];
    let mut w = vec![];
    for i in 0..n {
        let mut z = (std::f64::consts::PI * (i as f64 + 0.75) / (n as f64 + 0.5)).cos();
        let mut d = 0.;
        for _ in 0..60 {
            let (mut a, mut b) = (1., 0.);
            for j in 0..n {
                let c = b;
                b = a;
                a = ((2 * j + 1) as f64 * z * b - j as f64 * c) / (j + 1) as f64
            }
            d = n as f64 * (z * a - b) / (z * z - 1.);
            z -= a / d
        }
        x.push(z);
        w.push(2. / ((1. - z * z) * d * d))
    }
    (x, w)
}
