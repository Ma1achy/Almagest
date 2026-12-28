use std::f64::consts::{FRAC_PI_2, LN_2, PI, TAU};
fn whole(x: f64) -> f64 {
    (x + 0.5).floor()
}
pub fn sin_cos(x: f64) -> (f64, f64) {
    let q = whole(x / FRAC_PI_2);
    let r = x - q * FRAC_PI_2;
    let r2 = r * r;
    let (mut s, mut c, mut ts, mut tc) = (r, 1.0, r, 1.0);
    for i in 1..11 {
        let i = i as f64;
        tc *= -r2 / ((2.0 * i - 1.0) * 2.0 * i);
        ts *= -r2 / (2.0 * i * (2.0 * i + 1.0));
        s += ts;
        c += tc;
    }
    match (q as i64).rem_euclid(4) {
        0 => (s, c),
        1 => (c, -s),
        2 => (-s, -c),
        _ => (-c, s),
    }
}
pub fn sin(x: f64) -> f64 {
    sin_cos(x).0
}
pub fn cos(x: f64) -> f64 {
    sin_cos(x).1
}
pub fn exp(x: f64) -> f64 {
    if x < -700.0 {
        return 0.0;
    }
    let x = x.min(700.0);
    let n = whole(x / LN_2);
    let r = x - n * LN_2;
    let (mut s, mut t) = (1.0, 1.0);
    for i in 1..18 {
        t *= r / i as f64;
        s += t;
    }
    s * f64::from_bits(((1023 + n as i64) as u64) << 52)
}
pub fn ln(x: f64) -> f64 {
    let b = x.max(1e-300).to_bits();
    let mut e = ((b >> 52) & 2047) as i64 - 1023;
    let mut m = f64::from_bits((b & ((1 << 52) - 1)) | (1023 << 52));
    if m > 1.4142135623730951 {
        m *= 0.5;
        e += 1;
    }
    let z = (m - 1.0) / (m + 1.0);
    let z2 = z * z;
    let (mut s, mut t) = (0.0, z);
    for i in 0..20 {
        s += t / (2 * i + 1) as f64;
        t *= z2;
    }
    2.0 * s + e as f64 * LN_2
}
pub fn pow(x: f64, y: f64) -> f64 {
    if x <= 0.0 {
        0.0
    } else {
        exp(y * ln(x))
    }
}
pub fn tanh(x: f64) -> f64 {
    if x > 20.0 {
        return 1.0;
    }
    let e = exp(-2.0 * x);
    (1.0 - e) / (1.0 + e)
}
pub fn atan2(y: f64, x: f64) -> f64 {
    let (a, b) = (x.abs(), y.abs());
    if a == 0.0 && b == 0.0 {
        return 0.0;
    }
    let (mut z, swap) = if b > a { (a / b, true) } else { (b / a, false) };
    let mut k = 1.0;
    for _ in 0..3 {
        z /= 1.0 + (1.0 + z * z).sqrt();
        k *= 2.0;
    }
    let z2 = z * z;
    let (mut s, mut t) = (0.0, z);
    for i in 0..12 {
        s += t / (2 * i + 1) as f64;
        t *= -z2;
    }
    let mut r = s * k;
    if swap {
        r = FRAC_PI_2 - r;
    }
    if x < 0.0 {
        r = PI - r;
    }
    if y < 0.0 {
        -r
    } else {
        r
    }
}
pub fn number(w: f64, d: f64, g: f64) -> f64 {
    let mut k = w * w / g / tanh(w * w * d / g).max(1e-9).sqrt();
    for _ in 0..6 {
        let t = tanh(k * d);
        k -= (g * k * t - w * w) / (g * t + g * k * d * (1.0 - t * t));
    }
    k
}
pub fn group(k: f64, d: f64) -> f64 {
    let x = 2.0 * k * d;
    if x > 40.0 {
        return 0.5;
    }
    let e = exp(x);
    0.5 * (1.0 + 2.0 * x / (e - 1.0 / e))
}
pub fn wrap(a: f64) -> f64 {
    a - TAU * whole(a / TAU)
}
pub trait Same {
    fn hyp(self, o: f32) -> f32;
    fn xp(self) -> f32;
    fn pw(self, y: f32) -> f32;
    fn sn(self) -> f32;
    fn cs(self) -> f32;
    fn snc(self) -> (f32, f32);
}
impl Same for f32 {
    fn hyp(self, o: f32) -> f32 {
        (self * self + o * o).sqrt()
    }
    fn xp(self) -> f32 {
        exp(self as f64) as f32
    }
    fn pw(self, y: f32) -> f32 {
        pow(self as f64, y as f64) as f32
    }
    fn sn(self) -> f32 {
        sin(self as f64) as f32
    }
    fn cs(self) -> f32 {
        cos(self as f64) as f32
    }
    fn snc(self) -> (f32, f32) {
        let v = sin_cos(self as f64);
        (v.0 as f32, v.1 as f32)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn agree_with_the_library() {
        for i in -400..400 {
            let x = i as f64 * 0.137;
            assert!((sin(x) - x.sin()).abs() < 1e-12 && (cos(x) - x.cos()).abs() < 1e-12);
            assert!((exp(x * 0.2) / (x * 0.2).exp() - 1.0).abs() < 1e-12);
            if x > 0.0 {
                assert!((ln(x) - x.ln()).abs() < 1e-12);
                assert!((tanh(x) - x.tanh()).abs() < 1e-12);
            }
            assert!(
                (atan2(x, 1.7) - x.atan2(1.7)).abs() < 1e-12
                    && (atan2(x, -0.3) - x.atan2(-0.3)).abs() < 1e-12
            );
        }
    }
    #[test]
    fn no_library_functions_in_the_map() {
        for (n, t) in [
            ("map", include_str!("map.rs")),
            ("site", include_str!("site.rs")),
            ("mass", include_str!("mass.rs")),
            ("relief", include_str!("relief.rs")),
            ("noise", include_str!("noise.rs")),
            ("brick", include_str!("brick.rs")),
        ] {
            for f in ["hypot", "sin", "cos", "sin_cos", "exp", "ln", "powf", "tanh", "atan2", "cbrt"] {
                assert!(!t.contains(&format!(".{f}(")), "{n} calls {f}");
            }
        }
    }
    #[test]
    fn waves_obey_their_law() {
        for d in [0.3, 3.0, 30.0, 300.0] {
            let k = number(0.6, d, 9.81);
            assert!((9.81 * k * tanh(k * d) - 0.36).abs() < 1e-9);
        }
    }
}
