//! Light in any natural liquid, for sea, lake and river alike. Everything takes a `Record` of physical values; nothing here
//! knows the name of a place. Colours are linear sRGB with the star as white. Spectra are summed over 31 bands, 400 to 700 nm.
//!
//! | Part | State |
//! |---|---|
//! | mirror (Fresnel), refraction, critical angle | exact |
//! | absorption and scattering of pure water, pigment, silt, dissolved matter | published fits, typed from memory (PRIOR) |
//! | colour of deep liquid | two-flow approximation |
//! | foam: share kept as holes open, lace pattern | pattern is ours; the share is exact at every footprint |
pub mod foam;
/// Foam of rivers and falls, on another lace and another law of cover than the sea's: the rivers were accepted on it.
pub mod river_foam;
pub mod noise;
pub type V3 = [f32; 3];

/// What a liquid is made of. SI units.
#[derive(Clone, Debug)]
pub struct Record {
    pub name: &'static str,
    /// Refractive index in the visible.
    pub n: f32,
    /// Surface tension over density, m3/s2.
    pub tension: f32,
    /// Kinematic viscosity, m2/s.
    pub viscosity: f32,
    /// Liquid density, kg/m3.
    pub density: f32,
    /// Which pure-liquid absorption: water, or a clear hydrocarbon.
    pub base: Base,
    /// Pigment, mg/m3 of chlorophyll.
    pub chl: f32,
    /// Silt, g/m3.
    pub silt: f32,
    /// Chalk plates or glacier flour: white scatterers, 1/m of scattering.
    pub chalk: f32,
    /// Dissolved brown matter: absorption at 440 nm, 1/m.
    pub cdom: f32,
    /// Its own temperature if it glows, K; 0 if cold.
    pub heat: f32,
    /// How long old foam lasts against clean sea water (1); fresh water about 0.4, none in methane.
    pub foam_life: f32,
}
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Base { Water, Hydrocarbon { haze: f32 }, Opaque }

pub const SEA: Record = Record { name: "sea", n: 1.34, tension: 7.2e-5, viscosity: 1.05e-6, density: 1025.0, base: Base::Water, chl: 0.12, silt: 0.0, chalk: 0.0, cdom: 0.0, heat: 0.0, foam_life: 1.0 };
pub const LAKE: Record = Record { name: "lake", n: 1.333, tension: 7.4e-5, viscosity: 1.1e-6, density: 999.0, base: Base::Water, chl: 1.5, silt: 0.3, chalk: 0.0, cdom: 0.25, heat: 0.0, foam_life: 0.4 };
pub const RIVER: Record = Record { name: "river", n: 1.333, tension: 7.4e-5, viscosity: 1.2e-6, density: 999.0, base: Base::Water, chl: 1.0, silt: 6.0, chalk: 0.0, cdom: 0.5, heat: 0.0, foam_life: 0.4 };
/// Titan's seas: methane with ethane and nitrogen (PRIOR). Tar-like solutes make it brownish over metres.
pub const METHANE: Record = Record { name: "methane", n: 1.28, tension: 3.3e-5, viscosity: 4.0e-7, density: 550.0, base: Base::Hydrocarbon { haze: 0.05 }, chl: 0.0, silt: 0.0, chalk: 0.0, cdom: 0.0, heat: 0.0, foam_life: 0.15 };
/// Basalt melt: opaque, thick, heavy (PRIOR).
pub const LAVA: Record = Record { name: "lava", n: 1.6, tension: 1.35e-4, viscosity: 0.03, density: 2650.0, base: Base::Opaque, chl: 0.0, silt: 0.0, chalk: 0.0, cdom: 0.0, heat: 1420.0, foam_life: 0.0 };

// Pure water absorption, 1/m, every 10 nm from 400 (after Pope and Fry 1997; PRIOR, read to two or three figures).
const AW: [f32; 31] = [0.0066, 0.0047, 0.0045, 0.0050, 0.0064, 0.0092, 0.0098, 0.0106, 0.0127, 0.0150, 0.0204, 0.0325, 0.0409, 0.0434, 0.0474, 0.0565, 0.0619, 0.0695, 0.0896, 0.1351, 0.2224, 0.2644, 0.2755, 0.2916, 0.3108, 0.340, 0.410, 0.439, 0.465, 0.516, 0.624];
// Pigment absorption shape, 1 at 440 nm (after Morel; PRIOR).
const AP: [f32; 31] = [0.687, 0.828, 0.913, 0.973, 1.0, 0.944, 0.917, 0.870, 0.798, 0.750, 0.668, 0.618, 0.528, 0.474, 0.416, 0.357, 0.294, 0.276, 0.291, 0.282, 0.236, 0.252, 0.276, 0.317, 0.334, 0.356, 0.441, 0.595, 0.502, 0.329, 0.215];
pub const BANDS: usize = 31;
pub fn lambda(i: usize) -> f32 { 400.0 + 10.0 * i as f32 }

/// Weights that turn a spectrum given relative to the star into linear sRGB, the star itself being (1, 1, 1).
pub fn eye(star_kelvin: f32) -> [[f32; BANDS]; 3] {
    let g = |x: f32, m: f32, a: f32, b: f32| { let t = (x - m) * if x < m { a } else { b }; (-0.5 * t * t).exp() };
    let mut w = [[0f32; BANDS]; 3];
    let mut sum = [0f32; 3];
    for i in 0..BANDS {
        let l = lambda(i);
        // Colour matching after Wyman, Sloan and Shirley 2013 (sums of Gaussians)
        let x = 1.056 * g(l, 599.8, 0.0264, 0.0323) + 0.362 * g(l, 442.0, 0.0624, 0.0374) - 0.065 * g(l, 501.1, 0.0490, 0.0382);
        let y = 0.821 * g(l, 568.8, 0.0213, 0.0247) + 0.286 * g(l, 530.9, 0.0613, 0.0322);
        let z = 1.217 * g(l, 437.0, 0.0845, 0.0278) + 0.681 * g(l, 459.0, 0.0385, 0.0725);
        let um = l * 1e-3;
        let p = um.powi(-5) / ((14387.77 / (um * star_kelvin)).exp() - 1.0);
        let c = [3.2406 * x - 1.5372 * y - 0.4986 * z, -0.9689 * x + 1.8758 * y + 0.0415 * z, 0.0557 * x - 0.2040 * y + 1.0570 * z];
        for q in 0..3 { w[q][i] = c[q] * p; sum[q] += c[q] * p; }
    }
    for q in 0..3 { for i in 0..BANDS { w[q][i] /= sum[q]; } }
    w
}
/// Colour of a black body of `kelvin` seen by an eye set for a star of `white` kelvin, brightness 1.
pub fn body_colour(kelvin: f32, white: f32) -> V3 { let w = eye(white); let p = |l: f32, t: f32| { let um = l * 1e-3; um.powi(-5) / ((14387.77 / (um * t)).exp() - 1.0) }; let mut c = [0.0; 3]; for q in 0..3 { for i in 0..BANDS { c[q] += w[q][i] * p(lambda(i), kelvin) / p(lambda(i), white); } } let c = gamut(c); let y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; [c[0] / y, c[1] / y, c[2] / y] }
/// Luminance of a black body, cd/m2 (Planck's law over a Gaussian fit of the eye's response).
pub fn body_light(kelvin: f32) -> f32 { let mut s = 0.0f64; for i in 0..BANDS { let l = lambda(i) as f64 * 1e-9; let y = (-0.5 * ((lambda(i) as f64 - 556.0) / 42.0).powi(2)).exp(); s += 1.191043e-16 / l.powi(5) / ((0.01438777 / (l * kelvin as f64)).exp() - 1.0) * y * 1e-8; } (683.0 * s) as f32 }
/// The faintest light whose colour is kept true. Living light in dark seas is a billionth of sunlight, so their maker asks for `faint`.
const LEAST: f32 = if cfg!(feature = "faint") { 1e-30 } else { 1e-12 };
/// Pulls a colour outside the screen's range toward grey of the same brightness, instead of cutting channels off.
pub fn gamut(v: V3) -> V3 {
    let y = (0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]).max(0.0);
    let m = v[0].min(v[1]).min(v[2]);
    if m >= 0.0 { return v; }
    let k = y / (y - m).max(LEAST);
    [y + (v[0] - y) * k, y + (v[1] - y) * k, y + (v[2] - y) * k]
}

const NT: usize = 256;
/// A record worked out for one star: what the renderer reads. 4 kB as tables.
#[derive(Clone)]
pub struct Optics {
    pub n: f32,
    pub opaque: bool,
    /// Light through a length of liquid, by L / (L + 4 m).
    trans: Vec<V3>,
    /// Sunlight scattered into view per metre and per steradian, near the forward direction left out: rgb of the scattering coefficient.
    pub scatter: V3,
    /// Diffuse reflectance of deep liquid, just above the surface.
    pub deep: V3,
    /// The same with a plume of bubbles in it, by bubble density 0..1 in 16 steps.
    plume: Vec<V3>,
    /// Mean absorption, rgb, 1/m, over the first 3 m.
    pub a: V3,
}
impl Record {
    /// Absorption, scattering and back-scattering, 1/m, in band i.
    pub fn abb(&self, i: usize) -> (f32, f32, f32) {
        let l = lambda(i);
        let (mut a, bw) = match self.base {
            Base::Water => (AW[i], 1.93e-3 * (550.0 / l).powf(4.32)),
            Base::Hydrocarbon { haze } => (0.004 + 0.35 * haze * (-0.012 * (l - 440.0)).exp(), 2.5e-3 * (550.0 / l).powf(4.0)),
            Base::Opaque => (400.0, 0.0),
        };
        if self.chl > 0.0 { a += 0.06 * AP[i] * self.chl.powf(0.65) * (1.0 + 0.2 * (-0.014 * (l - 440.0)).exp()); }
        a += self.cdom * (-0.014 * (l - 440.0)).exp() + self.silt * 0.036 * (-0.0115 * (l - 440.0)).exp();
        let bp = if self.chl > 0.0 { 0.30 * self.chl.powf(0.62) } else { 0.0 };
        let r = if self.chl > 0.0 { 0.002 + 0.02 * (0.5 - 0.25 * self.chl.log10()).clamp(0.0, 1.0) * (550.0 / l) } else { 0.0 };
        let bs = 0.5 * self.silt;
        (a, bw + bp + bs + self.chalk, 0.5 * bw + r * bp + 0.019 * bs + 0.020 * self.chalk * 550.0 / l)
    }
    pub fn optics(&self, star_kelvin: f32) -> Optics { self.optics_by(&eye(star_kelvin), true) }
    /// The same through any three channels: `w` has each one's share of every band. `screen`: they are red, green and blue of a screen, which holds no colour below zero.
    pub fn optics_by(&self, w: &[[f32; BANDS]; 3], screen: bool) -> Optics {
        let rgb = |f: &dyn Fn(usize) -> f32| -> V3 { let mut c = [0.0; 3]; for i in 0..BANDS { let v = f(i); for q in 0..3 { c[q] += w[q][i] * v; } } if screen { gamut(c) } else { c } };
        let refl = |a: f32, bb: f32| { let r = 0.33 * bb / (a + bb); 0.52 * r / (1.0 - 0.48 * r) };
        let t: Vec<V3> = (0..NT).map(|k| { let u = k as f32 / NT as f32; let l = 4.0 * u / (1.0 - u); rgb(&|i| { let (a, _, bb) = self.abb(i); (-(a + bb) * l).exp() }) }).collect();
        let at = |l: f32| rgb(&|i| { let (a, _, bb) = self.abb(i); (-(a + bb) * l).exp() });
        let t3 = at(3.0);
        // bubbles scatter all colours alike; what is lost on the way through the water between them gives the green-blue
        let plume = (0..16).map(|k| { let d = k as f32 / 15.0; let b = 0.8 * d * d; rgb(&|i| { let (a, _, bb) = self.abb(i); let x = bb + b; let y = a * 1.6 + 0.02 * d; let q = ((y + x) * (y + x) - x * x).max(1e-12).sqrt(); let r = x / (y + x + q); // a plume is 1 to 2 m thick, not endless
            let gone = (-2.0 * q * (0.4 + 1.4 * d)).exp(); refl(a, bb) + 0.52 * r * (1.0 - gone) / (1.0 - r * r * gone) }) }).collect();
        Optics { n: self.n, opaque: self.base == Base::Opaque, trans: t, scatter: rgb(&|i| self.abb(i).1), deep: rgb(&|i| { let (a, _, bb) = self.abb(i); refl(a, bb) }), plume, a: [0, 1, 2].map(|q| -(t3[q].clamp(1e-5, 0.9999)).ln() / 3.0) }
    }
}
impl Optics {
    /// For the shader (door.rs): what a plume of bubbles sends back, in 16 steps of its density.
    pub fn plumes(&self) -> &[V3] { &self.plume }
    /// Share of light left after l metres.
    #[inline] pub fn through(&self, l: f32) -> V3 {
        let u = (l / (l + 4.0)).clamp(0.0, 0.9999) * NT as f32; let i = (u as usize).min(NT - 2); let f = (u - i as f32).min(1.0);
        let (a, b) = (self.trans[i], self.trans[i + 1]); [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]
    }
    /// Diffuse reflectance with bubbles of density d, 0..1.
    #[inline] pub fn bubbles(&self, d: f32) -> V3 { let u = d.clamp(0.0, 0.9999) * 15.0; let i = u as usize; let f = u - i as f32; let (a, b) = (self.plume[i], self.plume[i + 1]); [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f] }
}
/// Share mirrored at a surface where light meets it with cosine c, from outside; `n` inside over outside. Below 1 it is the view from under water.
#[inline] pub fn mirror(c: f32, n: f32) -> f32 {
    let c = c.clamp(0.0, 1.0); let g2 = n * n - 1.0 + c * c; if g2 <= 0.0 { return 1.0; }
    let g = g2.sqrt(); let a = (g - c) / (g + c); let b = (c * (g + c) - 1.0) / (c * (g - c) + 1.0); 0.5 * a * a * (1.0 + b * b)
}
/// Direction after passing the surface; d points along the light, nrm against it. None when all is mirrored.
#[inline] pub fn refract(d: V3, nrm: V3, eta: f32) -> Option<V3> {
    let c = -(d[0] * nrm[0] + d[1] * nrm[1] + d[2] * nrm[2]); let k = 1.0 - eta * eta * (1.0 - c * c); if k < 0.0 { return None; }
    let m = eta * c - k.sqrt(); Some([eta * d[0] + m * nrm[0], eta * d[1] + m * nrm[1], eta * d[2] + m * nrm[2]])
}
/// Scattering by particles in water: strongly forward (sum of two Henyey-Greenstein lobes near Petzold's shape). Per steradian.
#[inline] pub fn phase(c: f32) -> f32 { let h = |g: f32| (1.0 - g * g) / (12.566371 * (1.0 + g * g - 2.0 * g * c).max(1e-4).powf(1.5)); 0.62 * h(0.90) + 0.34 * h(0.55) + 0.04 / 12.566371 }

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn mirror_limits() { assert!((mirror(1.0, 1.34) - (0.34f32 / 2.34).powi(2)).abs() < 1e-5); assert!(mirror(0.0, 1.34) > 0.999); assert_eq!(mirror(0.5, 1.0 / 1.34), 1.0); }
    #[test] fn bending_obeys_snell() { let s = 0.6f32; let d = [s, 0.0, -(1.0 - s * s).sqrt()]; let r = refract(d, [0.0, 0.0, 1.0], 1.0 / 1.34).unwrap(); assert!((r[0] * 1.34 - s).abs() < 1e-5); assert!((r[0] * r[0] + r[2] * r[2] - 1.0).abs() < 1e-4); }
    #[test] fn clear_sea_is_blue_and_silt_is_brown() { let o = SEA.optics(5778.0); assert!(o.deep[2] > 2.0 * o.deep[1] && o.deep[1] > o.deep[0]); let r = Record { silt: 60.0, ..RIVER }.optics(5778.0); assert!(r.deep[0] > r.deep[2], "{:?}", r.deep); }
    #[test] fn depth_takes_red_first() { let o = SEA.optics(5778.0); let t = o.through(8.0); assert!(t[0] < 0.25 && t[2] > 0.7, "{t:?}"); let a = o.through(0.0); assert!((a[1] - 1.0).abs() < 1e-3); }
    #[test] fn hot_bodies() { let l = body_light(2042.0) / 6.0e5; assert!(l > 0.8 && l < 1.25, "platinum point {l}"); let c = body_colour(3050.0, 5778.0); assert!(c[0] > 1.2 && c[2] < 0.6, "{c:?}"); }
    #[test] fn phase_is_whole() { let n = 20000; let s: f32 = (0..n).map(|i| { let c = -1.0 + 2.0 * (i as f32 + 0.5) / n as f32; phase(c) * 6.2831853 * 2.0 / n as f32 }).sum(); assert!((s - 1.0).abs() < 0.01, "{s}"); }
}
