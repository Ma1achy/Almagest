//! Black body light: the colour table by temperature, for any set of bands. No colours are stored, only the law.
use std::f64::consts::PI;
pub const C: f64 = 2.99792458e10;
pub const H: f64 = 6.62607015e-27;
pub const KB: f64 = 1.380649e-16;
pub const SIGMA: f64 = 5.670374e-5;
pub const KEV: f64 = 1.602177e-9;
pub const ROWS: usize = 2048;
/// Range of the table in ln T (300 K to 300 million K).
pub fn range() -> (f64, f64) { (300f64.ln(), 3e8f64.ln()) }

/// Brightness a unit of frequency, erg/s/cm2/Hz/sr.
pub fn planck(nu: f64, t: f64) -> f64 { let x = H * nu / (KB * t); if x < 700.0 { 2.0 * H * nu.powi(3) / (C * C) / x.max(1e-12).exp_m1() } else { 0.0 } }

/// ln of each channel's light against ln T. A channel is a list of (wavelength in um, weight) at the place of the gas's own rest light;
/// the shift is made by reading at g T. Units: erg/s/cm2/Hz/sr times `scale`.
pub fn table(channels: [&[(f64, f64)]; 3], scale: f64) -> Vec<[f32; 4]> {
    let (a, b) = range();
    (0..ROWS).map(|i| {
        let t = (a + (b - a) * i as f64 / (ROWS - 1) as f64).exp(); let mut o = [0f32; 4];
        for (k, ch) in channels.iter().enumerate() { let s: f64 = ch.iter().map(|&(um, w)| w * planck(C / (um * 1e-4), t)).sum::<f64>() * scale; o[k] = s.max(1e-86).ln() as f32; }
        o
    }).collect()
}

/// The eye: brightness in cd/m2 as linear Rec.709, colours redder than the screen's red corner brought to its edge at the same hue.
pub fn eye() -> Vec<[f32; 4]> {
    let (a, b) = range();
    (0..ROWS).map(|i| {
        let t = (a + (b - a) * i as f64 / (ROWS - 1) as f64).exp(); let c = on_screen(xyz(t));
        [c[0].max(1e-86).ln() as f32, c[1].max(1e-86).ln() as f32, c[2].max(1e-86).ln() as f32, 0.0]
    }).collect()
}
/// CIE 1931 colour matching, the fit of Wyman, Sloan and Shirley (2013).
fn cie(um: f64) -> [f64; 3] {
    let w = um * 1000.0; let g = |m: f64, a: f64, b: f64| (-0.5 * ((w - m) * if w < m { a } else { b }).powi(2)).exp();
    [1.056 * g(599.8, 0.0264, 0.0323) + 0.362 * g(442.0, 0.0624, 0.0374) - 0.065 * g(501.1, 0.0490, 0.0382),
     0.821 * g(568.8, 0.0213, 0.0247) + 0.286 * g(530.9, 0.0613, 0.0322), 1.217 * g(437.0, 0.0845, 0.0278) + 0.681 * g(459.0, 0.0385, 0.0725)]
}
pub fn xyz(t: f64) -> [f64; 3] {
    let mut o = [0.0; 3]; if t <= 500.0 { return o; }
    for i in 0..37 { let um = 0.38 + 0.01 * i as f64; let nu = C / (um * 1e-4); let b = planck(nu, t) * nu / um * 0.01 * 683e-3; let c = cie(um); for k in 0..3 { o[k] += b * c[k]; } }
    o
}
type M3 = [[f64; 3]; 3];
const RGB: M3 = [[3.2406, -1.5372, -0.4986], [-0.9689, 1.8758, 0.0415], [0.0557, -0.2040, 1.0570]];
const M1: M3 = [[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]];
const M2: M3 = [[0.2104542553, 0.7936177850, -0.0040720468], [1.9779984951, -2.4285922050, 0.4505937099], [0.0259040371, 0.7827717662, -0.8086757660]];
fn mul(m: &M3, v: [f64; 3]) -> [f64; 3] { let mut o = [0.0; 3]; for i in 0..3 { for j in 0..3 { o[i] += m[i][j] * v[j]; } } o }
fn inverse(m: &M3) -> M3 {
    let c = |i: usize, j: usize| { let (a, b, d, e) = ((i + 1) % 3, (i + 2) % 3, (j + 1) % 3, (j + 2) % 3); m[a][d] * m[b][e] - m[a][e] * m[b][d] };
    let det = m[0][0] * c(0, 0) + m[0][1] * c(0, 1) + m[0][2] * c(0, 2); let mut o = [[0.0; 3]; 3];
    for i in 0..3 { for j in 0..3 { o[j][i] = c(i, j) / det; } } o
}
fn on_screen(x: [f64; 3]) -> [f64; 3] {
    let c = mul(&RGB, x); if c.iter().all(|&v| v >= 0.0) { return c; }
    let y = x[1].max(1e-300); let (i1, i2) = (inverse(&M1), inverse(&M2)); let q = mul(&M2, mul(&M1, c.map(|v| v / y)).map(f64::cbrt));
    let back = |s: f64| mul(&i1, mul(&i2, [q[0], q[1] * s, q[2] * s]).map(|v| v.powi(3)));
    let (mut lo, mut hi) = (0.0, 1.0); for _ in 0..30 { let m = 0.5 * (lo + hi); if back(m).iter().all(|&v| v >= 0.0) { lo = m } else { hi = m } }
    back(lo).map(|v| (v * y).max(0.0))
}
/// Black body light of all colours, erg/s/cm2/sr.
pub fn total(t: f64) -> f64 { SIGMA * t.powi(4) / PI }
