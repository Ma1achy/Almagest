use crate::core::*;
use planet_water::{eye, lambda, BANDS};
#[derive(Clone, Debug)]
pub struct AirSpec {
    pub radius: f32,
    pub top: f32,
    pub ray: f32,
    pub hr: f32,
    pub mie: f32,
    pub hm: f32,
    pub slope: f32,
    pub ssa: [f32; 2],
    pub g: f32,
    pub ozone: f32,
    pub star: f32,
}
pub const EARTH: AirSpec = AirSpec {
    radius: 6.371e6,
    top: 9e4,
    ray: 1.16e-5,
    hr: 8000.0,
    mie: 1.1e-5,
    hm: 1500.0,
    slope: 1.1,
    ssa: [0.96, 0.95],
    g: 0.76,
    ozone: 1.0,
    star: 5778.0,
};
pub const TITAN: AirSpec = AirSpec {
    radius: 2.575e6,
    top: 2.2e5,
    ray: 1.2e-6,
    hr: 2e4,
    mie: 4.5e-5,
    hm: 5.5e4,
    slope: 1.4,
    ssa: [0.60, 0.97],
    g: 0.62,
    ozone: 0.0,
    star: 5778.0,
};
const M: usize = 10;
pub struct Air {
    pub s: AirSpec,
    pub sun: V3,
    w: [[f32; M]; 3],
    br: [f32; M],
    bm: [f32; M],
    sm: [f32; M],
    oz: [f32; M],
    pub e: V3,
    pub sky: V3,
    many: [f32; M],
}
impl Air {
    pub fn new(s: AirSpec, sun: V3) -> Air {
        let full = eye(s.star);
        let mut a = Air {
            sun,
            w: [[0.0; M]; 3],
            br: [0.0; M],
            bm: [0.0; M],
            sm: [0.0; M],
            oz: [0.0; M],
            e: [0.0; 3],
            sky: [0.0; 3],
            many: [0.0; M],
            s,
        };
        for m in 0..M {
            let i0 = m * BANDS / M;
            let i1 = (m + 1) * BANDS / M;
            let l = lambda((i0 + i1) / 2);
            for q in 0..3 {
                for i in i0..i1 {
                    a.w[q][m] += full[q][i];
                }
            }
            a.br[m] = a.s.ray * (550.0 / l).powf(4.08);
            a.bm[m] = a.s.mie * (550.0 / l).powf(a.s.slope);
            a.sm[m] = mix(a.s.ssa[0], a.s.ssa[1], sat((l - 450.0) / 200.0));
            a.oz[m] = a.s.ozone * 1.9e-6 * ((-((l - 602.0) / 62.0).powi(2)).exp() * 1.05 + 0.02);
        }
        let t = a.shade(2.0, sun[2]);
        a.e = a.rgb(&t);
        for m in 0..M {
            let od = a.br[m] * a.s.hr + a.bm[m] * a.s.hm;
            let mu = sun[2].max(0.02);
            let one = 1.0 - (-od / mu).exp();
            a.many[m] =
                0.5 * one * mu * a.sm[m].powf(1.0 + od) * (1.0 - (-od * 1.6).exp()) / std::f32::consts::PI;
        }
        let (na, ne) = (12, 8);
        let mut e = [0.0; 3];
        for j in 0..ne {
            let el = (j as f32 + 0.5) / ne as f32 * 1.5708;
            for i in 0..na {
                let z = (i as f32 + 0.5) / na as f32 * 6.2832;
                let d = [el.cos() * z.cos(), el.cos() * z.sin(), el.sin()];
                let l = a.segment(2.0, d, 1e9, 24).0;
                e = add(e, l, el.sin() * el.cos() * 1.5708 / ne as f32 * 6.2832 / na as f32);
            }
        }
        a.sky = e;
        a
    }
    fn rgb(&self, v: &[f32; M]) -> V3 {
        let mut c = [0.0; 3];
        for q in 0..3 {
            for m in 0..M {
                c[q] += self.w[q][m] * v[m];
            }
        }
        planet_water::gamut(c)
    }

    fn columns(&self, z: f32, mu: f32) -> (f32, f32, f32) {
        let ch = |h: f32| {
            let x = (self.s.radius + z) / h;
            let c = (1.5708 * x).sqrt();
            let d = (-z / h).exp() * h;
            if mu >= 0.0 {
                d * c / ((c - 1.0) * mu + 1.0)
            } else {
                let sn = (1.0 - mu * mu).sqrt();
                let low = (self.s.radius + z) * sn - self.s.radius;
                if low < 0.0 {
                    return 1e9;
                }
                2.0 * c * h * (-low / h).exp().min(1e6) - d * c / ((c - 1.0) * -mu + 1.0)
            }
        };
        let mz = mu.max(0.0);
        let r = self.s.radius + 22000.0;
        let oz = 15000.0 / (1.0 - ((self.s.radius + z) / r).powi(2) * (1.0 - mz * mz)).max(1e-3).sqrt();
        (ch(self.s.hr), ch(self.s.hm), if self.s.ozone > 0.0 { oz } else { 0.0 })
    }
    fn shade(&self, z: f32, mu: f32) -> [f32; M] {
        let (r, m, o) = self.columns(z, mu);
        let mut t = [0.0; M];
        for q in 0..M {
            t[q] = (-(self.br[q] * r + self.bm[q] * m + self.oz[q] * o)).exp();
        }
        t
    }
    pub fn beam(&self, z: f32) -> V3 {
        let t = self.shade(z, self.sun[2]);
        self.rgb(&t)
    }
    pub fn segment(&self, z: f32, d: V3, tmax: f32, n: usize) -> (V3, V3) {
        let r = self.s.radius;
        let b = (r + z) * d[2];
        let hit = |h: f32| {
            let c = (r + z) * (r + z) - (r + h) * (r + h);
            b * b - c
        };
        let dt = hit(self.s.top);
        if dt < 0.0 {
            return ([0.0; 3], [1.0; 3]);
        }
        let mut t0 = (-b - dt.sqrt()).max(0.0);
        let mut t1 = -b + dt.sqrt();
        let dg = hit(0.0);
        if d[2] < 0.0 && dg > 0.0 {
            t1 = -b - dg.sqrt();
        }
        t1 = t1.min(tmax);
        if t1 <= t0 {
            return ([0.0; 3], [1.0; 3]);
        }
        let cs = dot(d, self.sun);
        let pr = 0.0596831 * (1.0 + cs * cs);
        let g = self.s.g;
        let pm = 0.1193662 * (1.0 - g * g) * (1.0 + cs * cs)
            / ((2.0 + g * g) * (1.0 + g * g - 2.0 * g * cs).powf(1.5));
        let (mut l, mut tr) = ([0f32; M], [1f32; M]);
        let first = t0;
        let span = t1 - t0;
        let pw = if z < 2.0 * self.s.hr { 2.2 } else { 1.0 };
        for i in 0..n {
            let e = first + span * ((i + 1) as f32 / n as f32).powf(pw);
            let h = e - t0;
            let m = 0.5 * (e + t0);
            t0 = e;
            let q = ((r + z) as f64, m as f64);
            let hh = ((q.0 * q.0 + q.1 * q.1 + 2.0 * q.0 * q.1 * d[2] as f64).sqrt() - r as f64) as f32;
            let hh = hh.max(0.0);
            let mu = ((r + z) * self.sun[2] + m * cs) / (r + hh);
            let (dr, dm) = ((-hh / self.s.hr).exp(), (-hh / self.s.hm).exp());
            let oz = if self.s.ozone > 0.0 { (1.0 - (hh - 25000.0).abs() / 15000.0).max(0.0) } else { 0.0 };
            let s = self.shade(hh, mu);
            for k in 0..M {
                let (a, b) = (self.br[k] * dr, self.bm[k] * dm);
                let x = a + b + self.oz[k] * oz;
                let src = s[k] * (a * pr + b * self.sm[k] * pm) + self.many[k] * (a + b * self.sm[k]);
                let t = (-x * h).exp();
                l[k] += tr[k] * src * if x * h > 1e-5 { (1.0 - t) / x } else { h };
                tr[k] *= t;
            }
        }
        (self.rgb(&l), self.rgb(&tr))
    }
}
