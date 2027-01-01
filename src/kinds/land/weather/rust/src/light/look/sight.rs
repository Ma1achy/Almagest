// source: planet-air view.rs, dispersed rays and wavelength-dependent limb darkening
use crate::{base::*, field::Scene};

pub(super) fn discs(sc: &Scene, eye_km: V, ray: V, cloud: f32, transmission: B, light: &mut B) {
    let Some(air) = &sc.sky.solved else { return };
    let up = sc.sky.up(eye_km);
    let height_m = sc.sky.alt(eye_km).max(0.) as f64 * 1e3;
    let elevation = dot(up, ray).clamp(-1., 1.).asin();
    let flat = mad(ray, up, -dot(up, ray));
    for sun in &sc.suns {
        let radius = sun.radius_rad;
        if radius <= 0. || dot(ray, sun.d) <= 0. {
            continue;
        }
        let lateral = dot(cross(ray, sun.d), up);
        if lateral.abs() > radius {
            continue;
        }
        for b in 0..4 {
            let (direction, through) = if height_m < air.top && dot(flat, flat) > 0. {
                let Some((bend, depth, peak, _)) = air.bent(height_m, elevation as f64, b, true) else {
                    continue;
                };
                let (s, c) = (elevation - bend as f32).sin_cos();
                (mad(mul(up, s), unit(flat), c), (-depth[b] - peak[b]).exp())
            } else {
                (ray, transmission[b])
            };
            let offset = cross(direction, sun.d);
            let r2 = dot(offset, offset) / radius.powi(2);
            if r2 < 1. && dot(direction, sun.d) > 0. {
                let dark = 0.93 - 0.55 * (air.lam[b] - 0.39) / 0.31;
                let intensity = (1. - dark + dark * (1. - r2).sqrt()) / (1. - dark / 3.);
                light[b] += cloud * through * sun.e[b] * intensity / (PI * radius.powi(2));
            }
        }
    }
}
