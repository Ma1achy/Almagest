//! Sources of the tables: absorption of pure water, Pope and Fry 1997 (380 to 725 nm) and Mason et al. 2016 (300 to 390 nm); scattering
//! by angle, Petzold 1972; pigment, Bricaud et al. 1995. All READ in the transcriptions of the open data package `jerlov` 1.45. Above 725 nm PRIOR.
use crate::core::*;
use planet_water::{eye, gamut, lambda, Base, Record, BANDS};
pub const N: usize = 8;
pub type S = [f32; N];
#[inline]
pub fn each(f: impl Fn(usize) -> f32) -> S {
    let mut r = [0.0; N];
    for i in 0..N {
        r[i] = f(i);
    }
    r
}
#[inline]
pub fn sm(a: S, b: S) -> S {
    each(|i| a[i] * b[i])
}
#[inline]
pub fn sk(a: S, k: f32) -> S {
    each(|i| a[i] * k)
}
#[inline]
pub fn sa(a: S, b: S, k: f32) -> S {
    each(|i| a[i] + b[i] * k)
}
#[inline]
pub fn smix(a: S, b: S, t: f32) -> S {
    each(|i| a[i] + (b[i] - a[i]) * t)
}
#[inline]
pub fn fade(a: S, l: f32) -> S {
    each(|i| exp(-(a[i] * l).min(60.0)))
}
#[inline]
pub fn exp(x: f32) -> f32 {
    let y = x.clamp(-80.0, 80.0) * std::f32::consts::LOG2_E;
    let i = y.floor();
    let f = y - i;
    let p = 1.0 + f * (0.693_147 + f * (0.240_227 + f * (0.055_504 + f * (0.009_618 + f * 0.001_504))));
    p * f32::from_bits(((i as i32 + 127) as u32) << 23)
}
#[derive(Clone)]
pub struct Bands {
    pub name: &'static str,
    pub lo: f32,
    pub hi: f32,
    to: [S; 3],
    ln: S,
    law: Vec<[f32; 2]>,
}
impl Bands {
    pub fn new(name: &str, star: f32) -> Bands {
        let (name, lo, hi) = match name {
            "nir" => ("nir", 700.0, 900.0),
            "uv" => ("uv", 300.0, 400.0),
            _ => ("visible", 400.0, 700.0),
        };
        let mut to = [[0.0; N]; 3];
        if name == "visible" {
            let w = eye(star);
            for q in 0..3 {
                for i in 0..BANDS {
                    let u = ((lambda(i) - lo) / (hi - lo) * N as f32 - 0.5).clamp(0.0, N as f32 - 1.0);
                    let j = (u as usize).min(N - 2);
                    let f = u - j as f32;
                    to[q][j] += w[q][i] * (1.0 - f);
                    to[q][j + 1] += w[q][i] * f;
                }
            }
        } else {
            for q in 0..3 {
                for i in 0..N {
                    let u = (i as f32 + 0.5) / N as f32;
                    let m = [0.83, 0.5, 0.17][q];
                    to[q][i] = (1.0 - ((u - m) / 0.33).abs()).max(0.0);
                }
                let s: f32 = to[q].iter().sum();
                for v in to[q].iter_mut() {
                    *v /= s;
                }
            }
        }
        let ln = each(|i| ((lo + (hi - lo) * (i as f32 + 0.5) / N as f32).max(400.0) / 550.0).ln());
        let mut b = Bands { name, lo, hi, to, ln, law: vec![] };
        let v = if name == "visible" { None } else { Some(Bands::new("visible", star)) };
        let v = v.as_ref().unwrap_or(&b);
        let law = (0..73)
            .map(|i| {
                let p = -9.0 + 0.25 * i as f32;
                let c = v.rgb(&each(|k| exp(-p * v.ln[k])));
                [(c[2].max(1e-4) / c[0].max(1e-4)).ln(), lum(c)]
            })
            .collect();
        b.law = law;
        b
    }
    pub fn nm(&self, i: usize) -> f32 {
        self.lo + (self.hi - self.lo) * (i as f32 + 0.5) / N as f32
    }
    pub fn mean(&self, f: impl Fn(f32) -> f32) -> S {
        let w = (self.hi - self.lo) / N as f32;
        each(|i| (0..5).map(|k| f(self.lo + w * (i as f32 + (k as f32 + 0.5) / 5.0))).sum::<f32>() / 5.0)
    }
    #[inline]
    pub fn rgb(&self, s: &S) -> V3 {
        let mut c = [0.0; 3];
        for q in 0..3 {
            for i in 0..N {
                c[q] += self.to[q][i] * s[i];
            }
        }
        gamut(c)
    }
    #[inline]
    pub fn lift(&self, c: V3) -> S {
        let y = lum(c);
        if y <= 0.0 {
            return [0.0; N];
        }
        let q = (c[2].max(1e-3 * y) / c[0].max(1e-3 * y)).ln();
        let t = &self.law;
        let (mut a, mut b) = (0, t.len() - 1);
        while b - a > 1 {
            let m = (a + b) / 2;
            if t[m][0] <= q {
                a = m;
            } else {
                b = m;
            }
        }
        let f = sat((q - t[a][0]) / (t[b][0] - t[a][0]).max(1e-6));
        let p = -9.0 + 0.25 * (a as f32 + f);
        let k = y / mix(t[a][1], t[b][1], f);
        each(|i| k * exp(-p * self.ln[i]))
    }
}
const AW: [f32; 43] = [
    0.00467, 0.00236, 0.00147, 0.00107, 0.00085, 0.00089, 0.00106, 0.00124, 0.00143, 0.00170, 0.0045,
    0.00473, 0.00454, 0.00495, 0.00635, 0.00922, 0.00979, 0.0106, 0.0127, 0.0150, 0.0204, 0.0325, 0.0409,
    0.0434, 0.0474, 0.0565, 0.0619, 0.0695, 0.0896, 0.1351, 0.2224, 0.2644, 0.2755, 0.2916, 0.3108, 0.340,
    0.410, 0.439, 0.465, 0.516, 0.624, 0.827, 1.231,
];
const AW_NIR: [(f32, f32); 8] = [
    (720.0, 1.231),
    (740.0, 2.38),
    (760.0, 2.60),
    (800.0, 2.10),
    (840.0, 3.9),
    (880.0, 5.6),
    (900.0, 6.8),
    (950.0, 39.0),
];
const AP: [(f32, f32, f32); 16] = [
    (400.0, 0.0263, 0.282),
    (420.0, 0.0356, 0.299),
    (440.0, 0.0403, 0.332),
    (460.0, 0.0350, 0.365),
    (480.0, 0.0301, 0.377),
    (500.0, 0.0230, 0.321),
    (520.0, 0.0143, 0.196),
    (540.0, 0.0097, 0.090),
    (560.0, 0.0062, 0.016),
    (580.0, 0.0053, 0.035),
    (600.0, 0.0054, 0.092),
    (620.0, 0.0065, 0.064),
    (640.0, 0.0077, 0.098),
    (660.0, 0.0115, 0.121),
    (680.0, 0.0182, 0.155),
    (700.0, 0.0030, -0.034),
];

pub fn pure(nm: f32) -> f32 {
    if nm < 720.0 {
        let u = ((nm - 300.0) / 10.0).clamp(0.0, 41.999);
        let i = u as usize;
        mix(AW[i], AW[i + 1], u - i as f32)
    } else {
        line(&AW_NIR, nm)
    }
}
pub fn line(t: &[(f32, f32)], x: f32) -> f32 {
    if x <= t[0].0 {
        return t[0].1;
    }
    for w in t.windows(2) {
        if x <= w[1].0 {
            return mix(w[0].1, w[1].1, (x - w[0].0) / (w[1].0 - w[0].0));
        }
    }
    t[t.len() - 1].1
}

pub fn pigment(nm: f32, chl: f32) -> f32 {
    if chl <= 0.0 {
        return 0.0;
    }
    let u = ((nm - 400.0) / 20.0).clamp(0.0, 14.999);
    let i = u as usize;
    let f = |k: usize| AP[k].1 * chl.powf(1.0 - AP[k].2);
    let v = mix(f(i), f(i + 1), u - i as f32);
    if nm > 700.0 {
        v * smooth(740.0, 700.0, nm)
    } else {
        v
    }
}
/// source: Petzold (Catalina Channel, 530 nm), per sr
const PET: [(f32, f32, f32); 26] = [
    (0.1, 2983.0, 0.1254),
    (0.2, 1028.0, 0.1717),
    (0.5, 245.2, 0.2610),
    (1.0, 75.9, 0.3522),
    (2.0, 21.69, 0.4601),
    (5.0, 3.736, 0.6188),
    (10.0, 0.9842, 0.7462),
    (15.0, 0.4239, 0.8221),
    (20.0, 0.2021, 0.8700),
    (30.0, 0.0660, 0.9223),
    (45.0, 0.01892, 0.9573),
    (60.0, 0.00793, 0.9731),
    (75.0, 0.00401, 0.9817),
    (85.0, 0.002756, 0.9853),
    (90.0, 0.002393, 0.9867),
    (100.0, 0.001992, 0.9890),
    (110.0, 0.00186, 0.9910),
    (120.0, 0.001814, 0.9929),
    (130.0, 0.001859, 0.9945),
    (140.0, 0.002036, 0.9960),
    (150.0, 0.002389, 0.9974),
    (160.0, 0.003043, 0.9986),
    (165.0, 0.003572, 0.9991),
    (170.0, 0.004289, 0.9996),
    (175.0, 0.004497, 0.9999),
    (180.0, 0.004704, 1.0),
];
pub const CUT: f32 = 7.0;
pub fn petzold(deg: f32) -> f32 {
    let d = deg.max(0.1);
    for w in PET.windows(2) {
        if d <= w[1].0 {
            let t = (d / w[0].0).ln() / (w[1].0 / w[0].0).ln();
            return (mix(w[0].1.ln(), w[1].1.ln(), t)).exp();
        }
    }
    PET[25].1
}
pub fn inside(deg: f32) -> f32 {
    let d = deg.max(0.1);
    for w in PET.windows(2) {
        if d <= w[1].0 {
            return mix(w[0].2, w[1].2, (d / w[0].0).ln() / (w[1].0 / w[0].0).ln());
        }
    }
    1.0
}
#[derive(Clone)]
pub struct Phase {
    t: Vec<f32>,
    pub cut: f32,
}
impl Phase {
    pub fn new() -> Phase {
        let n = 512;
        Phase {
            cut: inside(CUT) - petzold(CUT) * 2.0 * std::f32::consts::PI * (1.0 - CUT.to_radians().cos()),
            t: (0..n)
                .map(|i| {
                    let u = i as f32 / (n - 1) as f32;
                    petzold((180.0 * u * u).max(CUT))
                })
                .collect(),
        }
    }
    #[inline]
    pub fn dust(&self, c: f32) -> f32 {
        let a = c.clamp(-1.0, 1.0).acos() / std::f32::consts::PI;
        let u = a.sqrt() * (self.t.len() - 1) as f32;
        let i = (u as usize).min(self.t.len() - 2);
        mix(self.t[i], self.t[i + 1], u - i as f32)
    }
}
/// Water's own molecules (Morel 1974).
#[inline]
pub fn molecular(c: f32) -> f32 {
    0.06225 * (1.0 + 0.835 * c * c)
}

#[derive(Clone)]
pub struct Water {
    pub n: f32,
    pub a: S,
    pub bm: S,
    pub bp: S,
    pub c: S,
    pub k: S,
    pub phase: Phase,
    pub bands: Bands,
    pub name: &'static str,
}
impl Water {
    pub fn new(r: &Record, bands: &Bands) -> Water {
        let a = bands.mean(|l| match r.base { Base::Water => pure(l), Base::Hydrocarbon { haze } => 0.004 + 0.35 * haze * (-0.012 * (l - 440.0)).exp() + if l > 700.0 { 0.12 * (-((l - 890.0) / 22.0).powi(2)).exp() + 0.03 * (-((l - 725.0) / 12.0).powi(2)).exp() } else { 0.0 }, Base::Opaque => 400.0 } + pigment(l, r.chl) + 0.012 * r.chl.max(0.0).powf(0.65) * (-0.014 * (l - 440.0)).exp() + r.cdom * (-0.014 * (l - 440.0)).exp() + r.silt * 0.036 * (-0.0115 * (l - 440.0)).exp());
        let bm = bands.mean(|l| 1.93e-3 * (550.0 / l).powf(4.32));
        let p = if r.chl > 0.0 { 0.30 * r.chl.powf(0.62) } else { 0.0 };
        let bp = bands.mean(|l| p * 550.0 / l + 0.5 * r.silt * (550.0 / l).powf(0.3) + r.chalk);
        let phase = Phase::new();
        let c = each(|i| a[i] + bm[i] + bp[i]);
        let k = each(|i| a[i] + bm[i] + bp[i] * (1.0 - phase.cut));
        Water { n: r.n, a, bm, bp, c, k, phase, bands: bands.clone(), name: r.name }
    }

    #[inline]
    pub fn turn(&self, c: f32) -> S {
        let (m, p) = (molecular(c), self.phase.dust(c));
        each(|i| self.bm[i] * m + self.bp[i] * p)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    use planet_water::SEA;
    pub fn vis() -> Bands {
        Bands::new("visible", 5778.0)
    }
    #[test]
    fn exp_is_close() {
        for i in -4000..1000 {
            let x = i as f32 * 0.02;
            assert!((exp(x) / x.exp() - 1.0).abs() < 2e-4, "{x}");
        }
    }
    #[test]
    fn white_stays_white() {
        let c = vis().rgb(&[1.0; N]);
        for q in c {
            assert!((q - 1.0).abs() < 1e-3, "{c:?}");
        }
    }
    #[test]
    fn lifted_colour_comes_back() {
        let b = vis();
        for c in
            [[0.0047f32, 0.0088, 0.0199], [0.0197, 0.0319, 0.0501], [0.5, 0.5, 0.5], [0.767, 0.703, 0.505]]
        {
            let d = b.rgb(&b.lift(c));
            for q in 0..3 {
                assert!((d[q] / c[q] - 1.0).abs() < 0.10, "{c:?} {d:?}");
            }
        }
    }
    #[test]
    fn scattering_is_whole() {
        let p = Phase::new();
        let n = 40000;
        let (mut s, mut m) = (0.0f64, 0.0f64);
        for i in 0..n {
            let c = -1.0 + 2.0 * (i as f32 + 0.5) / n as f32;
            s += (p.dust(c) as f64) * 4.0 * std::f64::consts::PI / n as f64;
            m += molecular(c) as f64 * 4.0 * std::f64::consts::PI / n as f64;
        }
        assert!((s + p.cut as f64 - 1.0).abs() < 0.03, "{s} {}", p.cut);
        assert!((m - 1.0).abs() < 0.01);
    }
    /// Against Solonenko and Mobley 2015 at 450, 500, 550 nm, types I to 3C: absorption of the mixtures used in the pictures.
    #[test]
    fn water_types_are_in_the_measured_range() {
        let at = |r: &Record, l: f32| pure(l) + pigment(l, r.chl) + r.cdom * (-0.014f32 * (l - 440.0)).exp();
        let clear = Record { chl: 0.05, ..SEA };
        for (l, a) in [(450.0, 0.0205), (500.0, 0.0275), (550.0, 0.062)] {
            let v = at(&clear, l);
            assert!(v / a > 0.6 && v / a < 1.35, "{l} {v} {a}");
        }
        let coast = Record { chl: 1.6, cdom: 0.06, ..SEA };
        for (l, a) in [(450.0, 0.13), (500.0, 0.072), (550.0, 0.079)] {
            let v = at(&coast, l);
            assert!(v / a > 0.6 && v / a < 1.6, "{l} {v} {a}");
        }
    }
}
