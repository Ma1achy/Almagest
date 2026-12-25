//! Light by wavelength. The ground stores what it is made of; a band turns that into reflected and own light here and nowhere else.
//! Reflectance values are PRIOR (typed from memory of published spectra, no library could be opened); the plan's data list names what should replace them.
use crate::m::*;
pub const WAVES: [f32; 8] = [0.45, 0.55, 0.65, 0.86, 1.25, 1.65, 2.2, 10.6];
/// Rows 0..13 follow rock::Kind; then snow, green grass, dry grass, forest, sulphur, SO2 frost, salts on ice, lava glass, varnish.
pub const TABLE: [[f32; 8]; 23] = [
    [0.15, 0.17, 0.19, 0.22, 0.25, 0.26, 0.24, 0.05], [0.19, 0.235, 0.28, 0.33, 0.38, 0.39, 0.36, 0.06], [0.23, 0.29, 0.345, 0.41, 0.47, 0.50, 0.46, 0.10], [0.34, 0.385, 0.42, 0.46, 0.51, 0.52, 0.46, 0.05], [0.19, 0.225, 0.26, 0.31, 0.34, 0.35, 0.33, 0.07],
    [0.062, 0.067, 0.072, 0.08, 0.09, 0.10, 0.10, 0.06], [0.17, 0.195, 0.22, 0.26, 0.30, 0.31, 0.30, 0.06], [0.25, 0.28, 0.30, 0.34, 0.38, 0.39, 0.37, 0.09], [0.17, 0.19, 0.205, 0.24, 0.28, 0.29, 0.28, 0.08], [0.56, 0.59, 0.61, 0.64, 0.66, 0.60, 0.50, 0.05],
    [0.70, 0.71, 0.68, 0.55, 0.30, 0.08, 0.06, 0.03], [0.36, 0.40, 0.42, 0.40, 0.28, 0.12, 0.10, 0.04], [0.085, 0.10, 0.115, 0.14, 0.18, 0.21, 0.22, 0.05], [0.105, 0.15, 0.20, 0.28, 0.35, 0.38, 0.34, 0.05],
    [0.93, 0.93, 0.91, 0.84, 0.55, 0.08, 0.07, 0.01], [0.030, 0.062, 0.043, 0.40, 0.40, 0.24, 0.12, 0.02], [0.11, 0.165, 0.22, 0.36, 0.45, 0.42, 0.32, 0.03], [0.018, 0.034, 0.024, 0.32, 0.30, 0.15, 0.06, 0.015], [0.33, 0.56, 0.64, 0.68, 0.70, 0.70, 0.68, 0.06], [0.70, 0.76, 0.78, 0.80, 0.78, 0.70, 0.60, 0.10],
    [0.15, 0.22, 0.30, 0.36, 0.34, 0.18, 0.13, 0.04], [0.035, 0.036, 0.037, 0.04, 0.045, 0.05, 0.05, 0.10], [0.06, 0.07, 0.085, 0.11, 0.15, 0.17, 0.17, 0.06]];
pub mod id { pub const SNOW: usize = 14; pub const GRASS: usize = 15; pub const STRAW: usize = 16; pub const WOOD: usize = 17; pub const SULPHUR: usize = 18; pub const FROST: usize = 19; pub const STAIN: usize = 20; pub const GLASS: usize = 21; pub const VARNISH: usize = 22; }
/// Rusted iron eats blue and green (haematite edge near 0.55 um, weak band at 0.86; PRIOR).
const RUST: [f32; 8] = [0.45, 0.66, 0.96, 1.02, 1.12, 1.1, 1.05, 1.0];
#[derive(Clone, Copy, PartialEq, Debug)] pub enum Band { Eye, Near, Heat }
#[derive(Clone)] pub struct Nodes { pub wave: [f32; 3], pub r: Vec<[f32; 3]>, pub rust: [f32; 3], pub band: Band, /** star's light at each node against a white card's scale */ pub star: [f32; 3] }
fn read(t: &[f32; 8], w: f32) -> f32 { if w <= WAVES[0] { return t[0] } for k in 0..7 { if w <= WAVES[k + 1] { return mix(t[k], t[k + 1], (w - WAVES[k]) / (WAVES[k + 1] - WAVES[k])) } } t[7] }
impl Nodes {
    /// Screen red, green, blue are: eye 0.65, 0.55, 0.45 um; near infrared 2.2, 1.65, 0.86; heat 10.6 in all three.
    pub fn new(b: Band) -> Nodes { let wave = match b { Band::Eye => [0.65, 0.55, 0.45], Band::Near => [2.2, 1.65, 0.86], Band::Heat => [10.6; 3] }; Nodes { wave, r: TABLE.iter().map(|t| wave.map(|w| read(t, w))).collect(), rust: wave.map(|w| read(&RUST, w)), band: b, star: match b { Band::Heat => [0.0006; 3], _ => [1.0; 3] } } }
}
/// Planck's law at a wavelength (um), W m-2 sr-1 um-1.
pub fn planck(w: f32, t: f32) -> f32 { if t < 5.0 { return 0.0 } 1.191e8 / (w * w * w * w * w) / (exp((14387.8 / (w * t)).min(85.0)) - 1.0) }
/// Own light of the ground on the scale where a white card in the star's light at one astronomical unit is 1 (star: 5772 K, 6.8e-5 sr; PRIOR).
pub fn glow(n: &Nodes, t: f32) -> [f32; 3] { n.wave.map(|w| planck(w, t) / (planck(w, 5772.0) * 6.8e-5 / std::f32::consts::PI)) }

/// Clear air and haze over a round body. depth: at the ground, looking up, for each node.
#[derive(Clone)] pub struct Air { pub r: f64, pub hr: f32, pub hm: f32, pub gas: [f32; 3], pub haze: [f32; 3], pub hazew: [f32; 3], pub g: f32, pub on: bool, pub far: f64 }
impl Air {
    pub fn new(rc: &crate::record::Rec, n: &Nodes, haze: f32) -> Air { let p = rc.air; let col = p / rc.gr(); // gas: 0.098 at 0.55 um for one Earth air, by wavelength^-4 (PRIOR)
        let red = rc.rust > 0.5; let gas = n.wave.map(|w| 0.098 * col * (0.55 / w).powi(4)); let hz = n.wave.map(|w| haze * if red { if w > 3.0 { 0.5 } else { 1.0 } } else { pow(0.55 / w, 1.2) }); let hazew = n.wave.map(|w| if red { if w < 0.5 { 0.72 } else if w < 0.6 { 0.86 } else { 0.95 } } else { 0.96 }); let hr = 8400.0 * (rc.temp / 288.0) / rc.gr() * if red { 1.25 * 0.66 } else { 1.0 }; Air { r: rc.radius, hr, hm: if red { hr } else { 1500.0 }, gas, haze: hz, hazew, g: if red { 0.63 } else { 0.74 }, on: p > 1e-3 && n.band != Band::Heat, far: rc.radius + (hr * 7.5) as f64 } }
    fn chap(x: f32, c: f32) -> f32 { let k = (1.5708 * x).sqrt(); if c >= 0.0 { k / ((k - 1.0) * c + 1.0) } else { let s = (1.0 - c * c).max(0.0).sqrt(); let x0 = s * x; 2.0 * (1.5708 * x0).sqrt() * exp((x - x0).min(60.0)) - k / ((k - 1.0) * -c + 1.0) } }
    /// Optical depth from height h outward along a ray whose rise is c.
    pub fn out(&self, h: f32, c: f32) -> [f32; 3] { let h = h.max(-500.0); let rr = self.r as f32; let a = exp(-h / self.hr) * Self::chap((rr + h) / self.hr, c); let b = exp(-h / self.hm) * Self::chap((rr + h) / self.hm, c); [0, 1, 2].map(|k| self.gas[k] * a + self.haze[k] * b) }
    pub fn sunlight(&self, h: f32, c: f32) -> [f32; 3] { if !self.on { return [1.0; 3] } self.out(h, c).map(|t| exp(-t.min(60.0))) }
    /// Light gathered along a ray (origin from the middle of the body, m) and the share of what lies behind that comes through.
    pub fn along(&self, o: [f64; 3], d: [f64; 3], end: f64, sun: [f64; 3], jit: f64) -> ([f32; 3], [f32; 3]) {
        if !self.on { return ([0.0; 3], [1.0; 3]) } let dot = |a: [f64; 3], b: [f64; 3]| a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; let b = dot(o, d); let c = dot(o, o) - self.far * self.far; let q = b * b - c; if q <= 0.0 { return ([0.0; 3], [1.0; 3]) } let s = q.sqrt(); let t0 = (-b - s).max(0.0); let t1 = (-b + s).min(end); if t1 <= t0 { return ([0.0; 3], [1.0; 3]) }
        let mu = dot(d, sun) as f32; let pr = 0.0596831 * (1.0 + mu * mu); let g = self.g; let pm = 0.0795775 * (1.0 - g * g) / (1.0 + g * g - 2.0 * g * mu).max(1e-4).powf(1.5); let n = 20; let mut lit = [0f32; 3]; let mut tr = [1f32; 3]; let len = t1 - t0; let outside = t0 > 0.0; let mut prev = 0.0;
        for i in 0..n { let f = |x: f64| if outside { x } else { x * x * (0.25 + 0.75 * x) }; let a = f((i + 1) as f64 / n as f64); let t = t0 + len * (prev + (a - prev) * jit); let dt = ((a - prev) * len) as f32; prev = a; let p = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t]; let r = dot(p, p).sqrt(); let h = (r - self.r) as f32; let c = (dot(p, sun) / r) as f32; let (dr, dm) = (exp(-h / self.hr) / self.hr * dt, exp(-h / self.hm) / self.hm * dt); let sl = self.sunlight(h, c);
            let dim = smooth(-0.12, 0.12, c); for k in 0..3 { let (ga, ha) = (self.gas[k] * dr, self.haze[k] * dm); let e = ga + ha; if e < 1e-9 { continue } // later scatterings: an even glow, half as strong as the first for thick air (fit by eye to clear skies; OURS)
                let ms = 0.0795775 * (ga + ha * self.hazew[k]) * dim * (0.35 * (1.0 - exp(-2.5 * (self.gas[k] + self.haze[k])))) * 1.6; let src = (ga * pr + ha * self.hazew[k] * pm) * sl[k] + ms; let x = exp(-e); lit[k] += tr[k] * src * (1.0 - x) / e * 3.14159; tr[k] *= x; } } (lit, tr) }
}
/// Film: straight through the middle, soft shoulder, then the screen's own curve. Input 0.18 = a grey card.
pub fn film(x: [f32; 3]) -> [f32; 3] { let l = 0.25 * x[0] + 0.65 * x[1] + 0.10 * x[2]; let f = |v: f32| { let v = v.max(0.0) * 1.05; (v * (2.51 * v * 0.6 + 0.03 * 0.0 + 0.06)) / (v * (2.43 * v * 0.6 + 0.59) + 0.10) }; let _ = l; x.map(|v| { let y = f(v).clamp(0.0, 1.0); if y < 0.0031308 { 12.92 * y } else { 1.055 * y.powf(1.0 / 2.4) - 0.055 } }) }
