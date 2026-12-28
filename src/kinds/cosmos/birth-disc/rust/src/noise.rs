// source: photoreal/tools/objects/planet-discs-2/volume.py
use std::f64::consts::PI;
pub const TAU: f64 = 2.0 * PI;
pub const LATK: f64 = 0.42;

include!("noise.twin.rs");
pub use self::{disc_layers as fbm, disc_sample as gnoise};

pub fn lat_of(j: usize, nt: usize) -> f64 {
    let u = 2.0 * (j as f64 + 0.5) / nt as f64 - 1.0;
    PI / 2.0 * (LATK * u + (1.0 - LATK) * u * u * u)
}

pub struct Map {
    pub n: usize,
    pub m: usize,
    pub v: Vec<f32>,
}
pub fn map_at(q: &Map, lr: f64, phi: f64) -> f64 {
    let (n, m) = (q.n, q.m);
    let mut a = (lr + 1.6094379) / 3.2188758 * n as f64 - 0.5;
    let mut f = (phi / TAU).rem_euclid(1.0) * m as f64 - 0.5;
    if a <= 0.0 || a >= n as f64 - 1.0 {
        return 1.0;
    }
    let i = a as usize;
    let j = f.floor();
    a -= i as f64;
    f -= j;
    let j0 = (j as i64).rem_euclid(m as i64) as usize;
    let j1 = (j as i64 + 1).rem_euclid(m as i64) as usize;
    let g = |i: usize, j: usize| q.v[i * m + j] as f64;
    (1.0 - a) * ((1.0 - f) * g(i, j0) + f * g(i, j1)) + a * ((1.0 - f) * g(i + 1, j0) + f * g(i + 1, j1))
}

#[test]
fn field_wraps_at_the_angular_seam() {
    // source: field.rs at bf8640b00, sampled on both sides of a twelve-cell turn.
    for y in [-15.75, -3.75, 8.25] {
        assert_eq!(disc_value(0.25, y, 8.5, 12, 7).to_bits(), 0xbfc8_582e_1025_47a0);
    }
}
