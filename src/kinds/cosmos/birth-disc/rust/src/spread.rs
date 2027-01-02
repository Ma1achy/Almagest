// source: cloud/discs-systems belts.py opacity, the rows of universe/systems/discs/belts.ts; depths for each au
use crate::field::Field;
use crate::grid::laid;
use crate::many::AUCM;
use crate::noise::disc_value;
use std::f64::consts::TAU;

pub const WIDE: usize = 16;
pub type Belt = [f64; WIDE];

fn belt_at(b: &Belt, x: f64, y: f64, z: f64) -> f64 {
    let [r0, width, height, tilt, node, ecc, peri, tau, halo, clump, count, phase, seed, inner, fan, lump] = *b;
    if tau <= 0.0 {
        return 0.0;
    }
    let (sn, cn) = node.sin_cos();
    let (si, ci) = tilt.sin_cos();
    let (u, v0) = (x * cn + y * sn, -x * sn + y * cn);
    let (v, w) = (v0 * ci + z * si, -v0 * si + z * ci);
    let r = u.hypot(v);
    if r < 1e-6 {
        return 0.0;
    }
    let f = v.atan2(u);
    let a = r0 * (1.0 - ecc * ecc) / (1.0 + ecc * (f - peri + node).cos());
    let d = (r - a) / (width / 2.3548 * a / r0);
    if fan > 0.5 {
        let q = w.abs() / r;
        let g = if q < 0.189 { q * q / (2.0 * 0.189) } else { q - 0.189 / 2.0 };
        return if r > inner {
            tau / (0.35 * r0) * (r / r0).powf(-1.34) * (-4.14 * g.powf(0.942)).exp()
                / (1.0 + (r / (2.2 * r0)).powi(6))
        } else {
            0.0
        };
    }
    let bell = (-0.5 * d * d).exp();
    let mut q = if d >= 0.0 {
        bell * (1.0 - halo) + halo * (r / a).powf(-2.5) * (1.0 - bell)
    } else {
        bell.max(if inner > 0.0 { 0.012 / (1.0 + (inner / r).min(60.0).powi(8)) } else { 0.012 })
    };
    let h = height * r * (1.0 + 0.4 * (r / a - 1.0).max(0.0));
    q *= (-0.5 * (w / h).abs().powf(1.6)).exp();
    if q < 1e-9 {
        return 0.0;
    }
    if clump > 0.0 {
        q *= 1.0 + clump * (count * (f - phase) + 3.0 * (r / a - 1.0)).cos();
    }
    if lump > 0.0 {
        let (way, s) = (20.0 * (r / a).ln(), seed as i64);
        q *= (1.0
            + lump
                * (disc_value(8.0 * r.ln(), f / TAU * 9.0 + way, w / h, 9, s)
                    + 0.6 * disc_value(23.0 * r.ln(), f / TAU * 26.0 + 3.0 * way, 2.0 * w / h, 26, s + 3)))
        .max(0.2);
    }
    tau * q / (2.75 * h)
}

// source: OURS, the dust of a disc that is told by its belts, or else by the laws of `field.rs`, on the same rows as a disc in which planets form.
#[derive(Default)]
pub struct Spread {
    pub shape: [usize; 3],
    pub ends: [f64; 2],
    pub belts: Vec<Belt>,
}
impl Spread {
    pub fn row(&self, field: &Field, j: usize) -> Vec<f32> {
        let [r0, rmax] = self.ends;
        let mut g = vec![0f32; self.shape[0] * self.shape[2] * 4];
        laid(
            self.shape,
            [r0, (rmax / r0).ln() / self.shape[0] as f64],
            j,
            &mut g,
            |_, _| (0.0, 0.0),
            |_, [x, y, z], r| {
                if self.belts.is_empty() {
                    let (s, l) = field.dens(x, y, z);
                    // source: OURS, the cloud goes on outside what is laid here, so its dust fades before the last ring and shows no edge
                    let u = ((r / rmax - 0.55) / 0.45).clamp(0.0, 1.0);
                    let fades = AUCM * (1.0 - u * u * (3.0 - 2.0 * u));
                    (s * fades, l * fades)
                } else {
                    let k = self.belts.iter().map(|b| belt_at(b, x, y, z)).sum();
                    (k, k)
                }
            },
        );
        g
    }
}
