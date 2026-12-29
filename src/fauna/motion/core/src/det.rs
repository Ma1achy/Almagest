//! Sine, exponential, logarithm and their kin from + - * / and square root alone, so that every machine gives the same bits.
//! The system's own versions differ between builds of the same program: `f64::sin` calls one library natively and another in WebAssembly.
//! Same series as `src/universe/det.ts`, with its constants written out. Relative error near 1e-15; tested against the system's.
use std::f64::consts::{FRAC_PI_2, PI, TAU};
const LN2_A: f64 = 0.693147180369123816490;
const LN2_B: f64 = 1.90821492927058770002e-10;

fn two(k: i64) -> f64 { f64::from_bits(((k + 1023) as u64) << 52) }

pub fn exp(x: f64) -> f64 {
    if x < -700.0 { return 0.0; }
    if x > 709.0 { return f64::INFINITY; }
    let k = (x * 1.4426950408889634 + 0.5).floor();
    let r = (x - k * LN2_A) - k * LN2_B;
    const C: [f64; 14] = [1.0, 1.0, 1.0 / 2.0, 1.0 / 6.0, 1.0 / 24.0, 1.0 / 120.0, 1.0 / 720.0, 1.0 / 5040.0, 1.0 / 40320.0, 1.0 / 362880.0, 1.0 / 3628800.0, 1.0 / 39916800.0, 1.0 / 479001600.0, 1.0 / 6227020800.0];
    let mut s = C[13];
    for i in (0..13).rev() { s = s * r + C[i]; }
    let k = k as i64;
    if k > 1000 { s * two(k - 100) * two(100) } else { s * two(k) }
}
pub fn ln(x: f64) -> f64 {
    if !(x > 0.0) { return if x == 0.0 { f64::NEG_INFINITY } else { f64::NAN }; }
    if x < 1e-300 { return ln(x * 1.8014398509481984e16) - 54.0 * (LN2_A + LN2_B); }
    let b = x.to_bits();
    let mut k = (b >> 52) as i64 - 1023;
    let mut m = f64::from_bits((b & 0x000f_ffff_ffff_ffff) | 0x3ff0_0000_0000_0000);
    if m > 1.4142135623730951 { m *= 0.5; k += 1; }
    let s = (m - 1.0) / (m + 1.0);
    let z = s * s;
    const C: [f64; 11] = [1.0, 1.0 / 3.0, 1.0 / 5.0, 1.0 / 7.0, 1.0 / 9.0, 1.0 / 11.0, 1.0 / 13.0, 1.0 / 15.0, 1.0 / 17.0, 1.0 / 19.0, 1.0 / 21.0];
    let mut p = C[10];
    for i in (0..10).rev() { p = p * z + C[i]; }
    k as f64 * LN2_A + (2.0 * s * p + k as f64 * LN2_B)
}
pub fn sin_cos(x: f64) -> (f64, f64) {
    let t = x / TAU;
    let t = t - t.floor();
    let q = (t * 4.0 + 0.5).floor();
    let x = (t - q * 0.25) * TAU;
    let z = x * x;
    const S: [f64; 9] = [1.0, -1.0 / 6.0, 1.0 / 120.0, -1.0 / 5040.0, 1.0 / 362880.0, -1.0 / 39916800.0, 1.0 / 6227020800.0, -1.0 / 1307674368000.0, 1.0 / 355687428096000.0];
    const C: [f64; 9] = [1.0, -1.0 / 2.0, 1.0 / 24.0, -1.0 / 720.0, 1.0 / 40320.0, -1.0 / 3628800.0, 1.0 / 479001600.0, -1.0 / 87178291200.0, 1.0 / 20922789888000.0];
    let (mut s, mut c) = (S[8], C[8]);
    for i in (0..8).rev() { s = s * z + S[i]; c = c * z + C[i]; }
    s *= x;
    match q as i64 & 3 { 0 => (s, c), 1 => (c, -s), 2 => (-s, -c), _ => (-c, s) }
}
pub fn atan(x: f64) -> f64 {
    let a = x.abs();
    let (mut y, over) = if a > 1.0 { (1.0 / a, true) } else { (a, false) };
    for _ in 0..3 { y = y / (1.0 + (1.0 + y * y).sqrt()); }
    let z = y * y;
    const C: [f64; 9] = [1.0, -1.0 / 3.0, 1.0 / 5.0, -1.0 / 7.0, 1.0 / 9.0, -1.0 / 11.0, 1.0 / 13.0, -1.0 / 15.0, 1.0 / 17.0];
    let mut p = C[8];
    for i in (0..8).rev() { p = p * z + C[i]; }
    let r = 8.0 * y * p;
    let r = if over { FRAC_PI_2 - r } else { r };
    if x < 0.0 { -r } else { r }
}
pub fn atan2(y: f64, x: f64) -> f64 {
    if x == 0.0 && y == 0.0 { return 0.0; }
    if x.abs() >= y.abs() { let r = atan(y / x); if x > 0.0 { r } else if y >= 0.0 { r + PI } else { r - PI } }
    else { let r = atan(x / y); if y > 0.0 { FRAC_PI_2 - r } else { -FRAC_PI_2 - r } }
}
/// The same as methods, named apart from the system's so that a slip shows. `tests/exact.rs` fails if a system one is used in this folder.
pub trait Det: Sized {
    fn dsin(self) -> f64; fn dcos(self) -> f64; fn dsin_cos(self) -> (f64, f64); fn dtan(self) -> f64;
    fn datan(self) -> f64; fn datan2(self, x: f64) -> f64; fn dasin(self) -> f64;
    fn dexp(self) -> f64; fn dln(self) -> f64; fn dpowf(self, y: f64) -> f64; fn dpowi(self, n: i32) -> f64;
    fn dtanh(self) -> f64; fn dcbrt(self) -> f64;
}
impl Det for f64 {
    fn dsin(self) -> f64 { sin_cos(self).0 }
    fn dcos(self) -> f64 { sin_cos(self).1 }
    fn dsin_cos(self) -> (f64, f64) { sin_cos(self) }
    fn dtan(self) -> f64 { let (s, c) = sin_cos(self); s / c }
    fn datan(self) -> f64 { atan(self) }
    fn datan2(self, x: f64) -> f64 { atan2(self, x) }
    fn dasin(self) -> f64 { atan2(self, (1.0 - self * self).max(0.0).sqrt()) }
    fn dexp(self) -> f64 { exp(self) }
    fn dln(self) -> f64 { ln(self) }
    fn dpowf(self, y: f64) -> f64 { if self == 0.0 { if y == 0.0 { 1.0 } else { 0.0 } } else { exp(y * ln(self)) } }
    fn dpowi(self, n: i32) -> f64 { let mut r = 1.0; let mut b = self; let mut k = n.unsigned_abs(); while k > 0 { if k & 1 == 1 { r *= b; } b *= b; k >>= 1; } if n < 0 { 1.0 / r } else { r } }
    fn dtanh(self) -> f64 { if self.abs() < 1e-3 { let z = self * self; self * (1.0 - z / 3.0 + 2.0 * z * z / 15.0) } else { let a = self.abs(); let e = exp(-2.0 * a); let r = (1.0 - e) / (1.0 + e); if self < 0.0 { -r } else { r } } }
    fn dcbrt(self) -> f64 { if self == 0.0 { 0.0 } else { let r = exp(ln(self.abs()) / 3.0); if self < 0.0 { -r } else { r } } }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn close_to_the_systems_own() {
        let mut worst = [0.0f64; 8];
        for i in 0..200_000 {
            let u = i as f64 / 200_000.0;
            let x = (u - 0.5) * 60.0;
            let y = u * 40.0 + 1e-3;
            let e = [x.dsin() - x.sin(), x.dcos() - x.cos(), x.dexp() / x.exp() - 1.0, y.dln() - y.ln(), x.datan() - x.atan(), x.datan2(3.0 - y) - x.atan2(3.0 - y), (x * 0.1).dtanh() - (x * 0.1).tanh(), y.dpowf(1.7) / y.powf(1.7) - 1.0];
            for k in 0..8 { worst[k] = worst[k].max(e[k].abs()); }
        }
        println!("{worst:?}");
        assert!(worst.iter().all(|e| *e < 5e-14), "{worst:?}");
        assert_eq!(2.0f64.dpowi(-2), 0.25);
        assert!((0.5f64.dasin() - 0.5f64.asin()).abs() < 1e-15);
    }
}
