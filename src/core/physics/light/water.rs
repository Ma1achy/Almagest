#[path = "planck.rs"]
mod planck;
type V3 = [f32; 3];
#[path = "cie.gen.rs"]
mod cie;
pub const BANDS: usize = 31;
pub fn lambda(i: usize) -> f32 {
    400.0 + 10.0 * i as f32
}

pub fn eye(star_kelvin: f32) -> [[f32; BANDS]; 3] {
    let mut w = [[0f32; BANDS]; 3];
    let mut sum = [0f32; 3];
    for i in 0..BANDS {
        let l = lambda(i);
        let um = l * 1e-3;
        let p = planck::weight(um, star_kelvin);
        let c = cie::WATER_RGB[i];
        for q in 0..3 {
            w[q][i] = c[q] * p;
            sum[q] += c[q] * p;
        }
    }
    for q in 0..3 {
        for i in 0..BANDS {
            w[q][i] /= sum[q];
        }
    }
    w
}
pub fn body_colour(kelvin: f32, white: f32) -> V3 {
    let w = eye(white);
    let p = |l: f32, t: f32| {
        let um = l * 1e-3;
        planck::weight(um, t)
    };
    let mut c = [0.0; 3];
    for q in 0..3 {
        for i in 0..BANDS {
            c[q] += w[q][i] * p(lambda(i), kelvin) / p(lambda(i), white);
        }
    }
    let c = gamut(c);
    let y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    [c[0] / y, c[1] / y, c[2] / y]
}

pub fn body_light(kelvin: f32) -> f32 {
    let mut sum = 0.0f64;
    for &[um, weight] in &cie::PHOTOPIC {
        sum += weight * planck::per_um(um, kelvin as f64);
    }
    sum as f32
}
pub fn gamut(v: V3) -> V3 {
    let y = (0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]).max(0.0);
    let m = v[0].min(v[1]).min(v[2]);
    if m >= 0.0 {
        return v;
    }
    let k = y / (y - m);
    [y + (v[0] - y) * k, y + (v[1] - y) * k, y + (v[2] - y) * k]
}
