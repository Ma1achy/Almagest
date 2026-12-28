pub fn ln(x: f64) -> f64 {
    if x <= 0.0 {
        return f64::NEG_INFINITY;
    }
    let b = x.to_bits();
    let mut e = ((b >> 52) & 0x7ff) as i64 - 1023;
    let mut m = f64::from_bits((b & 0x000f_ffff_ffff_ffff) | 0x3ff0_0000_0000_0000);
    if m > 1.4142135623730951 {
        m *= 0.5;
        e += 1
    }
    let t = (m - 1.0) / (m + 1.0);
    let q = t * t;
    let mut s = 0.0;
    let mut k = 23;
    while k >= 1 {
        s = s * q + 1.0 / k as f64;
        k -= 2
    }
    2.0 * t * s + e as f64 * 0.6931471805599453
}
pub fn exp(x: f64) -> f64 {
    if x > 700.0 {
        return f64::INFINITY;
    }
    if x < -700.0 {
        return 0.0;
    }
    let k = (x * 1.4426950408889634 + if x >= 0.0 { 0.5 } else { -0.5 }) as i64;
    let r = x - k as f64 * 0.6931471805599453;
    let mut s = 1.0;
    let mut n = 18;
    while n >= 1 {
        s = 1.0 + s * r / n as f64;
        n -= 1
    }
    s * f64::from_bits(((k + 1023) as u64) << 52)
}
pub fn pow(x: f64, p: f64) -> f64 {
    if x <= 0.0 {
        0.0
    } else {
        exp(p * ln(x))
    }
}
pub fn sin(x: f64) -> f64 {
    let t = 6.283185307179586;
    let mut y = x - (x / t).floor() * t;
    let mut s = 1.0;
    if y > 3.141592653589793 {
        y -= 3.141592653589793;
        s = -1.0
    }
    if y > 1.5707963267948966 {
        y = 3.141592653589793 - y
    }
    let q = y * y;
    let mut a = 0.0;
    let mut n = 21;
    while n >= 1 {
        a = 1.0 - a * q / ((n + 1) * (n + 2)) as f64;
        n -= 2
    }
    s * y * a
}
pub fn cos(x: f64) -> f64 {
    sin(x + 1.5707963267948966)
}
