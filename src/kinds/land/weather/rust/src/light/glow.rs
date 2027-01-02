// source: planet-air.md section 13 (satellite limb measurements); Swenson & Gardner (1998), J. Geophys. Res. 103, 6271; Hickey et al. (1993), J. Geophys. Res. 98, 13717; Lindzen (1981), J. Geophys. Res. 86, 9707.
use crate::air::{dot, P3};
use crate::noise::noise;
#[path = "../../../../../../core/physics/light/gas/airglow.gen.rs"]
mod airglow;

#[derive(Clone, Copy)]
pub struct Shell {
    pub z: f64,
    pub lo: f64,
    pub hi: f64,
    pub rgb: [f32; 3],
    pub up: f32,
    pub scale_km: f64,
    pub alpha_t: f64,
    pub beta_rho: f64,
    pub delta_n: f64,
    pub wave_amp_km: f64,
}

// source: Swenson & Gardner (1998) Table 1 & section 2-3 (OH*, Na D); Hickey et al. (1993) (O(1S) 557.7 nm, O2(b)); Link & Cogger (1988) (O(1D) 630 nm).
pub const EARTH: [Shell; 5] = [
    Shell {
        z: 96.5, lo: 4.2, hi: 5.5, rgb: [0.36, 1.36, -0.40], up: 4.8e-5,
        scale_km: 6.0, alpha_t: -2.1, beta_rho: 2.6, delta_n: 2.8, wave_amp_km: 0.22,
    },
    Shell {
        z: 90.0, lo: 3.8, hi: 4.0, rgb: [2.05, 0.80, -0.20], up: 0.9e-5,
        scale_km: 5.6, alpha_t: -2.4, beta_rho: 1.8, delta_n: 1.0, wave_amp_km: 0.18,
    },
    Shell {
        z: 88.0, lo: 4.0, hi: 4.5, rgb: [3.60, 0.37, -0.10], up: 0.35e-5,
        scale_km: 5.6, alpha_t: -2.4, beta_rho: 2.0, delta_n: 1.0, wave_amp_km: 0.18,
    },
    Shell {
        z: 95.0, lo: 4.5, hi: 6.5, rgb: [0.95, 0.98, 1.35], up: 3.0e-5,
        scale_km: 5.9, alpha_t: -2.0, beta_rho: 2.2, delta_n: 2.0, wave_amp_km: 0.20,
    },
    Shell {
        z: 262., lo: 38., hi: 62., rgb: [4.10, 0.12, -0.05], up: 0.45e-5,
        scale_km: 52.0, alpha_t: -0.8, beta_rho: 1.0, delta_n: 1.0, wave_amp_km: 3.2,
    },
];

pub struct WaveState {
    pub dt_over_t: f64,
    pub drho_over_rho: f64,
    pub dn_over_n: f64,
    pub emission_ratio: f64,
}

// source: Swenson & Gardner (1998) Eqs. 5-8 & 12-17; adiabatic gravity-wave polarization and minor-species continuity.
pub fn photochemical_response(s: &Shell, z_km: f64, zeta_km: f64) -> WaveState {
    if zeta_km == 0.0 || s.scale_km <= 0.0 {
        return WaveState {
            dt_over_t: 0.0,
            drho_over_rho: 0.0,
            dn_over_n: 0.0,
            emission_ratio: 1.0,
        };
    }
    let gamma = s.gamma();
    let width_km = if z_km < s.z { s.lo } else { s.hi };
    let density = airglow::glowDensity(zeta_km, s.scale_km, gamma);
    let species = airglow::glowSpecies(zeta_km, s.scale_km, gamma, z_km - s.z, width_km);
    WaveState {
        dt_over_t: -density,
        drho_over_rho: density,
        dn_over_n: species,
        emission_ratio: airglow::glowRatio(density, species, s.alpha_t, s.beta_rho, s.delta_n),
    }
}

// source: Swenson & Gardner (1998) MLT gravity-wave horizontal (48-340 km) and vertical (18-48 km) wavelengths.
const MODES: [(f64, f64, f64, [f64; 3], f64, u32); 4] = [
    (340.0, 44.0, 0.42, [0.82, 0.49, 0.29], 0.4, 11),
    (165.0, 30.0, 0.34, [-0.36, 0.79, 0.50], 1.7, 23),
    (82.0, 22.0, 0.26, [0.45, -0.62, 0.64], 2.9, 37),
    (48.0, 18.0, 0.18, [-0.71, -0.25, 0.66], 4.1, 53),
];

pub struct Mode {
    pub axis: P3,
    pub seed: u32,
    pub horizontal_rad_km: f64,
    pub vertical_rad_km: f64,
    pub packet_km: f64,
    pub phase_rad: f64,
    pub amplitude_km: f64,
    pub saturation_km: f64,
}

impl Shell {
    // source: Swenson & Gardner (1998), diatomic gas below the atomic oxygen layer.
    pub fn gamma(&self) -> f64 {
        if self.z > 180.0 { 5.0 / 3.0 } else { 1.40 }
    }

    // source: Hines (1960) & Lindzen (1981), gravity wave packet and saturation displacement.
    pub fn modes(&self) -> [Mode; MODES.len()] {
        let ratio = (self.scale_km / 6.0).max(0.5);
        let tau = std::f64::consts::TAU;
        MODES.map(|(horizontal, vertical, weight, axis, phase_rad, seed)| Mode {
            axis, phase_rad, seed,
            horizontal_rad_km: tau / (horizontal * ratio),
            vertical_rad_km: tau / (vertical * ratio),
            packet_km: horizontal * ratio * 3.8,
            amplitude_km: self.wave_amp_km * weight,
            saturation_km: 0.25 * vertical * ratio / tau,
        })
    }
}

pub fn gravity_wave_displacement_km(s: &Shell, r: f64, p: P3) -> f64 {
    if s.wave_amp_km <= 0.0 || s.scale_km <= 0.0 {
        return 0.0;
    }
    let rad = dot(p, p).sqrt().max(1.0);
    let height_km = (rad - r) * 1e-3 - s.z;
    let up = p.map(|x| x / rad);
    let mut lift_km = 0.0;
    for mode in s.modes() {
        let envelope = noise(p.map(|x| x * 1e-3 / mode.packet_km), mode.seed);
        let horizontal_km = airglow::glowHorizontalKm(r * 1e-3, dot(up, mode.axis));
        let phase = airglow::glowPhaseRad(horizontal_km, height_km, mode.horizontal_rad_km, mode.vertical_rad_km, mode.phase_rad);
        lift_km += airglow::glowModeKm(height_km, s.scale_km, mode.amplitude_km, mode.saturation_km, phase, envelope as f64);
    }
    airglow::glowDisplacementKm(lift_km, s.scale_km)
}

pub fn along(shells: &[Shell], r: f64, o: P3, d: P3, end: f64) -> [f32; 3] {
    let od = dot(o, d);
    let b2 = dot(o, o) - od * od;
    let mut g = [0f32; 3];
    for s in shells {
        let n = 13;
        let mut w = 0f64;
        for i in 0..n {
            let x = (i as f64 + 0.5) / n as f64 * 5.2 - 2.6;
            let h = if x < 0. { s.lo } else { s.hi };
            let z_km = s.z + x * h;
            let z = z_km * 1e3;
            let dz = 5.2 / n as f64 * h * 1e3;
            let k = (-0.5 * x * x).exp();
            let ball = |q: f64| (q * q - b2).max(0.).sqrt();
            let (a, b) = (ball(r + z - 0.5 * dz), ball(r + z + 0.5 * dz));
            if b <= 0. {
                continue;
            }
            for (t0, t1) in [(-od - b, -od - a), (-od + a, -od + b)] {
                let (t0, t1) = (t0.max(0.), t1.min(end));
                if t1 <= t0 {
                    continue;
                }
                let tm = 0.5 * (t0 + t1);
                let p = [o[0] + d[0] * tm, o[1] + d[1] * tm, o[2] + d[2] * tm];
                let zeta_km = gravity_wave_displacement_km(s, r, p);
                let resp = photochemical_response(s, z_km, zeta_km);
                w += k * (t1 - t0) * resp.emission_ratio;
            }
        }
        let k = (w / (1.2533e3 * (s.lo + s.hi))) as f32 * s.up;
        for c in 0..3 {
            g[c] += k * s.rgb[c]
        }
    }
    let y = 0.2126 * g[0] + 0.7152 * g[1] + 0.0722 * g[2];
    let m = g[0].min(g[1]).min(g[2]);
    if m < 0. {
        let k = y / (y - m).max(1e-12);
        for c in 0..3 {
            g[c] = y + (g[c] - y) * k
        }
    }
    g
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn swenson_gardner_photochemical_response_and_limb_brightening() {
        let oh = EARTH[2];
        let east = airglow::glowHorizontalKm(6371., 0.5);
        let west = airglow::glowHorizontalKm(6371., -0.5);
        assert_eq!(east - west, 6371.);
        let zero = photochemical_response(&oh, 88.0, 0.0);
        assert_eq!(zero.emission_ratio, 1.0);
        let lift = photochemical_response(&oh, 88.0, 0.25);
        assert!(lift.dt_over_t < 0.0);
        assert!((lift.drho_over_rho + lift.dt_over_t).abs() < 1e-12);
        let krassovsky = ((lift.emission_ratio - 1.0) / lift.dt_over_t).abs();
        assert!(krassovsky > 2.0 && krassovsky < 6.0);

        let oi = EARTH[0];
        let bot = photochemical_response(&oi, 92.0, -0.25);
        let top = photochemical_response(&oi, 101.0, -0.25);
        assert!(bot.dn_over_n > 0.0 && top.dn_over_n < 0.0);
        assert!(bot.emission_ratio > top.emission_ratio);

        let quiet = Shell { wave_amp_km: 0.0, ..oi };
        let r = 6_371_000.0;
        let qz = along(&[quiet], r, [0.0, 0.0, r], [0.0, 0.0, 1.0], 1e12);
        let ql = along(&[quiet], r, [0.0, 0.0, r + 400_000.0], [1.0, 0.0, -0.305], 1e12);
        let wl = along(&[oi], r, [0.0, 0.0, r + 400_000.0], [1.0, 0.0, -0.305], 1e12);
        let lum = |c: [f32; 3]| 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
        assert!(lum(ql) > lum(qz) * 20.0);
        let rel = (lum(wl) - lum(ql)).abs() / lum(ql).max(1e-12);
        assert!(rel > 0.002 && rel < 0.5);
    }
}
