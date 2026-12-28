pub use almagest_math::vector::{basis, mix, noise, sat, smooth, M, Rng, V};
pub use almagest_math::vector::axes::{turn, O, X, Y, Z};
pub use almagest_math::mix as lerp;

pub fn list(l: &[f32], t: f32) -> f32 {
    if l.is_empty() {
        return 1.0;
    }
    if l.len() < 2 {
        return l[0];
    }
    let x = sat(t) * (l.len() - 1) as f32;
    let i = (x as usize).min(l.len() - 2);
    let f = x - i as f32;
    let q = |k: i32| l[k.max(0).min(l.len() as i32 - 1) as usize];
    let i = i as i32;
    let (a, b) = (q(i), q(i + 1));
    let lim = |m: f32, s: f32| if m * s <= 0.0 { 0.0 } else { m.abs().min(3.0 * s.abs()) * m.signum() };
    let d = b - a;
    let m = |p: f32, q: f32| if p * q <= 0.0 { 0.0 } else { 2.0 * p * q / (p + q) };
    let m0 = if i == 0 { d } else { lim(m(a - q(i - 1), d), d) };
    let m1 = if i + 2 > l.len() as i32 - 1 { d } else { lim(m(d, q(i + 2) - b), d) };
    let (f2, f3) = (f * f, f * f * f);
    (2.0 * f3 - 3.0 * f2 + 1.0) * a + (f3 - 2.0 * f2 + f) * m0 + (3.0 * f2 - 2.0 * f3) * b + (f3 - f2) * m1
}
