// source: cloud/early-universe noise.py, cloud/cmb foreground.py
include!("noise.twin.rs");

pub fn fbm(x: f64, y: f64, z: f64, s: i64, octaves: f64, gain: f64) -> f64 {
    early_layers(x, y, z, s, octaves, gain, false)
}

pub fn ridge(x: f64, y: f64, z: f64, s: i64, octaves: f64, gain: f64) -> f64 {
    early_layers(x, y, z, s, octaves, gain, true)
}
