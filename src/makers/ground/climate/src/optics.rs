//! Shares of substances to light sent back, at eight wavelengths. This is the only file that knows how anything looks; the maps and rules never do.
//! Values are typical field spectra (soils, rocks, leaves, snow) as remembered from the USGS and ECOSTRESS libraries: PRIOR, to be replaced by the
//! libraries themselves (planet-architecture.md 9.1). Thermal and radio light follow from `Cover.temp` and wetness.
use crate::{life::*, m::*};
pub const L: usize = 8;
/// nm. The first three make the eye-like picture.
pub const WAVE: [f32; L] = [610.0, 550.0, 465.0, 680.0, 850.0, 1250.0, 1650.0, 2200.0];
pub type S = [f32; L];
#[inline(always)] pub fn mixs(a: S, b: S, t: f32) -> S { let mut o = a; for i in 0..L { o[i] += (b[i] - a[i]) * t } o }
#[inline(always)] fn add(o: &mut S, a: S, w: f32) { for i in 0..L { o[i] += a[i] * w } }
#[inline(always)] fn mul(a: S, k: f32) -> S { a.map(|x| x * k) }
//                                610    550    465    680    850   1250   1650   2200
pub const ROCK: S =            [0.235, 0.215, 0.180, 0.245, 0.270, 0.300, 0.320, 0.300]; const DARK: S = [0.095, 0.090, 0.080, 0.097, 0.110, 0.130, 0.150, 0.150];
const TAN: S =                 [0.385, 0.305, 0.205, 0.420, 0.480, 0.560, 0.590, 0.520]; const RED: S =  [0.325, 0.200, 0.116, 0.400, 0.460, 0.550, 0.580, 0.500];
const LOAM: S =                [0.165, 0.125, 0.082, 0.190, 0.260, 0.340, 0.370, 0.310]; const BLACK: S = [0.050, 0.041, 0.031, 0.060, 0.110, 0.180, 0.210, 0.170]; const LATERITE: S = [0.205, 0.122, 0.074, 0.250, 0.330, 0.430, 0.460, 0.380];
const SALT: S =                [0.640, 0.615, 0.560, 0.650, 0.660, 0.600, 0.480, 0.380];
const SNOW: S =                [0.930, 0.940, 0.950, 0.920, 0.830, 0.420, 0.100, 0.060]; const ICE: S =  [0.560, 0.660, 0.735, 0.480, 0.300, 0.050, 0.020, 0.010]; const CHAR: S = [0.036, 0.034, 0.031, 0.040, 0.075, 0.120, 0.160, 0.170];
// whole stands, shade between crowns included
const BROAD: S =               [0.024, 0.041, 0.018, 0.021, 0.400, 0.390, 0.200, 0.085]; const RAIN: S = [0.020, 0.036, 0.016, 0.018, 0.360, 0.330, 0.160, 0.065]; const NEEDLE: S = [0.017, 0.025, 0.014, 0.017, 0.220, 0.190, 0.090, 0.040]; const TWIGS: S = [0.112, 0.090, 0.062, 0.110, 0.210, 0.260, 0.230, 0.170]; const AUTUMN: S = [0.150, 0.075, 0.026, 0.180, 0.400, 0.390, 0.230, 0.110];
/// Dry stems and dead leaves lying about.
pub const LITTER: S = [0.255, 0.195, 0.120, 0.290, 0.380, 0.430, 0.380, 0.270];
const GRASS: S =               [0.066, 0.084, 0.034, 0.048, 0.420, 0.420, 0.240, 0.110]; const STRAW: S = [0.290, 0.225, 0.125, 0.330, 0.420, 0.480, 0.420, 0.300]; const SCRUB: S = [0.082, 0.084, 0.052, 0.090, 0.270, 0.310, 0.240, 0.160]; const MOSS: S = [0.108, 0.104, 0.062, 0.115, 0.270, 0.300, 0.230, 0.150];
/// Leaves under another star. THEORY (after Kiang and others 2007, ABSTRACT): pigments take the light that is there. `red` 0 for a Sun, 1 for a red dwarf: visible light is used up too, so leaves are near black with a faint warm cast, and still bright past the edge of what they use, which moves out to about 1.1 um.
fn other(a: S, red: f32) -> S { let r = red.clamp(0.0, 1.0); let g = (a[0] + a[1] + a[2]) / 3.0; let k: S = [g * 0.62, g * 0.40, g * 0.46, g * 0.6, a[4] * 0.45, a[5], a[6], a[7]]; mixs(a, k, r) }
/// Wet ground is darker: water in the pores sends light onward into the ground (Lekner & Dorf 1988, PRIOR), more in the infrared where water itself absorbs.
fn damp(a: S, w: f32) -> S { let mut o = a; for i in 0..L { let d = [0.50, 0.50, 0.52, 0.50, 0.47, 0.38, 0.22, 0.18][i]; o[i] *= mix(1.0, d + 0.25 * a[i], w) } o }
/// kind of country rock 0..1: pale to dark; q: soil field for variety
pub fn ground(c: &Cover, dark: f32, q: f32, arid: f32) -> S { let rock = mixs(ROCK, DARK, dark); let rock = mixs(rock, mixs(RED, TAN, 0.45), arid * (1.0 - dark) * (0.45 + 0.3 * q.clamp(-1.0, 1.0))); let base = mixs(LOAM, mixs(TAN, mixs(LOAM, RED, 0.45), (dark * 1.25).min(1.0)), arid * 0.85); let soil = mixs(mixs(base, LATERITE, c.rust), BLACK, c.humus * 0.8); let sand = mixs(TAN, RED, (0.36 + 0.13 * q).clamp(0.0, 1.0));
    let bare = (c.rock + c.sand + c.bare + c.salt).max(1e-4); let mut o = [0f32; L]; let w = smooth(0.15, 0.9, c.wet); add(&mut o, damp(rock, w * 0.5), c.rock / bare); add(&mut o, damp(soil, w), c.bare / bare); add(&mut o, damp(sand, w), c.sand / bare); add(&mut o, damp(SALT, w * 0.5), c.salt / bare); o }
/// Light sent back by a crown layer now.
pub fn wood(c: &Cover, red: f32) -> S { let full = mixs(mixs(BROAD, RAIN, smooth(1200.0, 2200.0, c.npp)), NEEDLE, c.needle); let full = other(full, red); let full = mixs(full, AUTUMN, c.turn * (1.0 - c.needle) * 0.85); mixs(TWIGS, full, c.leaf) }
pub fn herbs(c: &Cover, red: f32) -> S { mixs(STRAW, other(GRASS, red), c.green) }
pub fn shrubs(c: &Cover, red: f32) -> S { mixs(mixs(SCRUB, STRAW, 0.25), other(mixs(SCRUB, BROAD, 0.35), red), 0.35 + 0.65 * c.green) } pub fn mosses(c: &Cover, red: f32, q: f32) -> S { let _ = c; mixs(other(MOSS, red), TWIGS, (0.3 + 0.3 * q).clamp(0.0, 0.8)) }
pub fn white(c: &Cover) -> S { mixs(SNOW, mul(SNOW, 0.86), smooth(271.0, 275.0, c.temp)) } pub fn glacier() -> S { ICE } pub fn soot() -> S { CHAR }
/// The whole place as one flat patch, for pixels that cannot see its parts. `low`: sine of the star's height, for the shade tall wood throws.
pub fn all(c: &Cover, red: f32, dark: f32, q: f32, arid: f32) -> S {
    let mut o = [0f32; L]; let bare = c.rock + c.sand + c.bare + c.salt; let g = ground(c, dark, q, arid); add(&mut o, g, bare); add(&mut o, herbs(c, red), c.herb); add(&mut o, shrubs(c, red), c.shrub); add(&mut o, mosses(c, red, q), c.moss);
    // the floor under the crowns: dead leaves, seen where the crowns are thin or bare; snow lies there too, and on needles in the cold. The parts add up to the whole ground
    let sn = c.snow; let w = wood(c, red); let hold = 0.30 * smooth(272.5, 266.0, c.temp) * c.needle; let through = mix(0.12, 0.45, 1.0 - c.leaf); let open = (1.0 - c.tree).max(1e-4); let low = mixs(mul(o, 1.0 / (bare + c.herb + c.shrub + c.moss).max(1e-4)), CHAR, c.char_ * 0.9); let low = mixs(low, white(c), sn); let floor = mixs(mixs(mixs(LITTER, LOAM, 0.35), CHAR, c.char_ * 0.9), white(c), sn);
    let t = mixs(w, white(c), sn * (hold + through * 0.6)); let t = mixs(t, CHAR, c.char_ * 0.35); let wood = mixs(floor, t, mix(0.42, 1.0, c.leaf)); let o = mixs(wood, low, open); mixs(o, mixs(ICE, white(c), 0.25 + 0.75 * sn), c.ice)
}
/// Three numbers for a screen from three wavelengths, sRGB coding.
pub fn srgb(x: f32) -> u8 { let x = x.clamp(0.0, 1.0); (255.0 * if x < 0.0031308 { 12.92 * x } else { 1.055 * x.powf(1.0 / 2.4) - 0.055 } + 0.5) as u8 }
