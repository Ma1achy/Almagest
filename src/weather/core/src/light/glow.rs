//! The night's own light: thin shells of glowing gas high up. Heights and widths after satellite limb measurements, strengths in rayleigh (planet-air.md, section 13).
use crate::air::{dot, P3}; use crate::noise::noise;
/// Height km, half thickness km below and above, colour in linear sRGB with luminance 1, cd/m2 straight up.
pub struct Shell { pub z: f64, pub lo: f64, pub hi: f64, pub rgb: [f32; 3], pub up: f32 }
pub const EARTH: [Shell; 5] = [
    Shell { z: 96.5, lo: 4.2, hi: 5.5, rgb: [0.36, 1.36, -0.40], up: 4.8e-5 },      // oxygen, 557.7 nm, 250 R
    Shell { z: 90.0, lo: 3.8, hi: 4.0, rgb: [2.05, 0.80, -0.20], up: 0.9e-5 },      // sodium, 589 nm, 60 R
    Shell { z: 88.0, lo: 4.0, hi: 4.5, rgb: [3.60, 0.37, -0.10], up: 0.35e-5 },     // hydroxyl's bands in the red, the little the eye gets of them
    Shell { z: 95.0, lo: 4.5, hi: 6.5, rgb: [0.95, 0.98, 1.35], up: 3.0e-5 },       // oxygen molecules and the grey-green continuum
    Shell { z: 262., lo: 38., hi: 62., rgb: [4.10, 0.12, -0.05], up: 0.45e-5 }];    // oxygen, 630 nm, 100 R: deep red, broad
/// Light along a ray up to `end`, by colour. Waves of air from below cross the layer: its brightness changes by a third over 40 to 500 km.
pub fn along(r: f64, o: P3, d: P3, end: f64) -> [f32; 3] {
    let od = dot(o, d); let b2 = dot(o, o) - od * od; let mut g = [0f32; 3];
    for s in &EARTH { let n = 13; let mut w = 0f64; for i in 0..n { let x = (i as f64 + 0.5) / n as f64 * 5.2 - 2.6; let h = if x < 0. { s.lo } else { s.hi }; let z = (s.z + x * h) * 1e3; let dz = 5.2 / n as f64 * h * 1e3; let k = (-0.5 * x * x).exp(); let ball = |q: f64| (q * q - b2).max(0.).sqrt(); let (a, b) = (ball(r + z - 0.5 * dz), ball(r + z + 0.5 * dz)); if b <= 0. { continue }
            for (t0, t1) in [(-od - b, -od - a), (-od + a, -od + b)] { let (t0, t1) = (t0.max(0.), t1.min(end)); if t1 <= t0 { continue } let tm = 0.5 * (t0 + t1); let p = [o[0] + d[0] * tm, o[1] + d[1] * tm, o[2] + d[2] * tm]; let q = |l: f64, s: u32| noise([p[0] / l, p[1] / l, p[2] / l * 2.2], s) as f64; let wave = (0.30 * q(6e5, 1) + 0.34 * q(1.7e5, 2) + 0.22 * q(5.5e4, 3) + 0.25 * (q(9e5, 4) * 9. + p[0] / 2.2e4 * 0.6 + p[2] / 3.1e4).sin() * q(8e5, 5).max(0.)).exp(); w += k * (t1 - t0) * wave } }
        let k = (w / (1.2533e3 * (s.lo + s.hi))) as f32 * s.up; for c in 0..3 { g[c] += k * s.rgb[c] } }
    // colours outside the screen's triangle are pulled in by the grey of the continuum, keeping the light
    let y = 0.2126 * g[0] + 0.7152 * g[1] + 0.0722 * g[2]; let m = g[0].min(g[1]).min(g[2]); if m < 0. { let k = y / (y - m).max(1e-12); for c in 0..3 { g[c] = y + (g[c] - y) * k } } g
}
