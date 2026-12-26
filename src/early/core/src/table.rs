//! What the old solver found (tools/objects/cmb/make-tables.py), as named rows of numbers. Little-endian: count, then name of 8 signs, number of axes, axes, and the numbers in 32 or 64 bits.
use std::collections::HashMap;

pub struct Row { pub dims: Vec<usize>, pub v: Vec<f64> }
#[derive(Default)]
pub struct Tables(HashMap<String, Row>);

impl Tables {
    pub fn read(b: &[u8]) -> Tables {
        let word = |at: usize| u32::from_le_bytes([b[at], b[at + 1], b[at + 2], b[at + 3]]) as usize;
        let (mut at, mut all) = (4, HashMap::new());
        for _ in 0..word(0) {
            let name = String::from_utf8_lossy(&b[at..at + 8]).trim_end_matches('\0').to_string();
            let (wide, axes) = (word(at + 8) == 8, word(at + 12));
            let dims: Vec<usize> = (0..axes).map(|i| word(at + 16 + 4 * i)).collect();
            at += 16 + 4 * axes;
            let n: usize = dims.iter().product();
            let v = if wide { (0..n).map(|i| f64::from_le_bytes(b[at + 8 * i..at + 8 * i + 8].try_into().unwrap())).collect() }
                else { (0..n).map(|i| f32::from_le_bytes(b[at + 4 * i..at + 4 * i + 4].try_into().unwrap()) as f64).collect() };
            at += n * if wide { 8 } else { 4 };
            all.insert(name, Row { dims, v });
        }
        Tables(all)
    }
    pub fn get(&self, name: &str) -> &Row { self.0.get(name).unwrap_or_else(|| panic!("no table {name}")) }
    pub fn has(&self, name: &str) -> bool { self.0.contains_key(name) }
    pub fn one(&self, name: &str, i: usize) -> f64 { self.get(name).v[i] }
}

/// np.interp: x rising, ends held.
pub fn interp(q: f64, x: &[f64], y: &[f64]) -> f64 {
    let n = x.len();
    if q <= x[0] { return y[0]; }
    if q >= x[n - 1] { return y[n - 1]; }
    let i = x.partition_point(|&v| v <= q) - 1;
    y[i] + (y[i + 1] - y[i]) * (q - x[i]) / (x[i + 1] - x[i])
}
/// The same with x falling.
pub fn interp_down(q: f64, x: &[f64], y: &[f64]) -> f64 {
    let n = x.len();
    if q >= x[0] { return y[0]; }
    if q <= x[n - 1] { return y[n - 1]; }
    let i = x.partition_point(|&v| v > q) - 1;
    y[i] + (y[i + 1] - y[i]) * (q - x[i]) / (x[i + 1] - x[i])
}
