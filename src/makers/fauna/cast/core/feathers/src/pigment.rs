//! What colours a feather. Only amounts are stored; light of any wavelength is worked out from them.
//!
//! A vane is a thin layer that scatters and absorbs: Kubelka and Munk's closed form for a layer of finite thickness gives
//! what it sends back and what it lets through, and the two never add up to more than one.
use crate::m::*;

/// Wavelengths of the three channels, nm.
#[derive(Clone, Copy, Debug)]
pub struct Bands(pub [f32; 3]);
pub const VISIBLE: Bands = Bands([610.0, 550.0, 465.0]);
pub const NEAR_IR: Bands = Bands([1050.0, 900.0, 780.0]);
pub const ULTRAVIOLET: Bands = Bands([390.0, 365.0, 340.0]);

/// What lies in one place on one feather. Amounts are absorption at 550 nm over scattering, for one vane.
#[derive(Clone, Copy, Debug, Default)]
pub struct Dose {
    /// Black-brown melanin.
    pub eu: f32,
    /// Rust melanin.
    pub ph: f32,
    /// Yellow and red carotenoids.
    pub yellow: f32,
    pub red: f32,
    /// Ordered sponge in the barbs: strength and peak wavelength (nm).
    pub blue: f32,
    pub peak: f32,
    /// Stack of melanin rods in the barbules: strength and the peak seen square on (nm).
    pub film: f32,
    pub film_peak: f32,
    /// Extra polish of the cortex, 0..1.
    pub gloss: f32,
}
impl Dose {
    pub fn eu(x: f32) -> Dose { Dose { eu: x, ..Default::default() } }
    pub fn mel(eu: f32, ph: f32) -> Dose { Dose { eu, ph, ..Default::default() } }
    /// Mixed in amounts, not in colours. Melanin spans decades, so it is mixed by its square root: halfway looks halfway.
    pub fn mix(self, o: Dose, t: f32) -> Dose {
        let t = sat(t);
        let l = |a: f32, b: f32| a + (b - a) * t;
        let q = |a: f32, b: f32| l(a.sqrt(), b.sqrt()).powi(2);
        let peak = |a: f32, sa: f32, b: f32, sb: f32| if sa <= 0.0 { b } else if sb <= 0.0 { a } else { l(a, b) };
        Dose {
            eu: q(self.eu, o.eu), ph: q(self.ph, o.ph), yellow: q(self.yellow, o.yellow), red: q(self.red, o.red),
            blue: l(self.blue, o.blue), peak: peak(self.peak, self.blue, o.peak, o.blue),
            film: l(self.film, o.film), film_peak: peak(self.film_peak, self.film, o.film_peak, o.film), gloss: l(self.gloss, o.gloss),
        }
    }
    pub fn times(mut self, k: f32) -> Dose { self.eu *= k; self.ph *= k; self.yellow *= k; self.red *= k; self }
}
/// Scattering power of one vane (S times thickness): a single white feather sends back a little over half.
pub const WHITE_SX: f32 = 1.45;
/// Absorption of each pigment against 550 nm. Slopes PRIOR (melanin falls as an exponential, SEARCH).
pub fn absorb(d: &Dose, nm: f32) -> f32 {
    let eu = d.eu * (-(nm - 550.0) * 0.0028).exp();
    let ph = d.ph * (-(nm - 550.0) * 0.0125).exp().min(9.0);
    let edge = |at: f32, w: f32| 1.0 / (1.0 + ((nm - at) / w).exp());
    // keratin itself takes a little in the ultraviolet
    let keratin = 0.010 + 0.35 * edge(335.0, 14.0);
    eu + ph + d.yellow * 2.2 * edge(512.0, 13.0) + d.red * 2.2 * edge(578.0, 13.0) + keratin
}
/// Reflected and let through, for a layer with absorption over scattering `ks` and scattering power `sx`.
pub fn layer(ks: f32, sx: f32) -> (f32, f32) {
    let a = 1.0 + ks;
    let b = (a * a - 1.0).max(1e-9).sqrt();
    let x = (b * sx).min(30.0);
    let (s, c) = (x.sinh(), x.cosh());
    let d = a * s + b * c;
    (s / d, b / d)
}
/// A bell of the given width as one channel sees it (each channel takes in about 70 nm).
fn bell(nm: f32, peak: f32, width: f32) -> f32 {
    let mut s = 0.0;
    for k in -2..=2 { let x = (nm + 17.0 * k as f32 - peak) / width; s += (-0.5 * x * x).exp(); }
    s / 5.0
}
#[derive(Clone, Copy, Debug)]
pub struct Look { pub back: V, pub through: V, /** Mirror strength of the stack at this angle. */ pub film: V, pub gloss: f32 }
/// `wet` 0..1: water fills the gaps between barbs, so less light is scattered and more is taken in.
/// `cos` is the angle between light or eye and the normal, inside the pair's half vector.
pub fn look(d: &Dose, bands: Bands, cos: f32, wet: f32) -> Look {
    let sx = WHITE_SX * (1.0 - 0.60 * wet);
    let (mut r, mut t, mut f) = ([0.0f32; 3], [0.0f32; 3], [0.0f32; 3]);
    let sin2 = 1.0 - cos * cos;
    for i in 0..3 {
        let nm = bands.0[i];
        let (a, b) = layer(absorb(d, nm) * (1.0 + 1.3 * wet), sx);
        r[i] = a; t[i] = b;
        if d.blue > 0.0 {
            // coherent scattering turns only a little with angle: the sponge has order at short range alone
            let p = d.peak * (1.0 - 0.05 * sin2);
            let q = (d.blue * bell(nm, p, 48.0)).min(0.85) * (1.0 - 0.35 * wet);
            r[i] = r[i] + q * (1.0 - r[i]); t[i] *= 1.0 - q;
            let left = 1.0 - r[i]; t[i] = t[i].min(left);
        }
        if d.film > 0.0 {
            // stack of period p and mean index 1.75: peak at 2 p sqrt(n2 - sin2), so it moves to the blue when seen aslant
            let p = d.film_peak * (1.0 - sin2 / (1.75 * 1.75)).sqrt();
            // the second order of the same stack lies in the ultraviolet and shows as violet at a slant
            f[i] = (d.film * (bell(nm, p, 34.0) + 0.35 * bell(nm, p * 0.70, 26.0))).min(1.0);
        }
    }
    Look { back: V(r[0], r[1], r[2]), through: V(t[0], t[1], t[2]), film: V(f[0], f[1], f[2]), gloss: sat(d.gloss + 0.5 * wet) }
}
