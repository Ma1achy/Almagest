//! source: cloud/ocean-2, cloud/buildings sea-list
#![allow(dead_code)]
pub mod core;
pub mod spectrum;
pub mod water;
use self::water::SEA;
use spectrum::*;
fn chance(s: &mut u64) -> f32 {
    *s = s.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
    let x = ((*s >> 18) ^ *s) >> 27;
    ((x as u32).rotate_right((*s >> 59) as u32)) as f32 / 4294967296.0
}
pub fn list(a: &[f32]) -> String {
    use std::fmt::Write;
    let mut said = String::new();
    let st = State { liquid: SEA, gas: AIR, g: 9.81, u: a[0], fetch: a[1], hours: a[2], depth: a[3] };
    let sh = Shape::new(&st);
    let mut s = 0x9e37_79b9u64 ^ ((a[5] as u64) << 20);
    for _ in 0..8 {
        chance(&mut s);
    }
    let tau = std::f32::consts::TAU;
    let mut swells = vec![];
    for w in a[6..].chunks_exact(3) {
        swells.push(Swell { hs: w[0], l: w[1], dir: w[2].to_radians(), spread: 0.14, width: 0.11 });
    }
    let dir = a[4].to_radians();
    let (nk, na) = (34usize, 11usize);
    let (k0, k1) = (sh.kp * 0.55, tau / 0.35);
    let d = (k1 / k0).ln() / nk as f32;
    writeln!(said, "{} {} {}", sh.height(), sh.kp, sh.band(k1, k1 * 200.0).0).expect("writing to a String is infallible");
    for i in 0..nk {
        let half = (1.6 / sh.beta(k0 * ((i as f32 + 0.5) * d).exp())).clamp(0.5, 2.6);
        for j in 0..na {
            let k = k0 * ((i as f32 + chance(&mut s)) * d).exp();
            let th = -half + 2.0 * half * (j as f32 + chance(&mut s)) / na as f32;
            let amp = (2.0 * sh.b(k) / (k * k) * sh.spread(k, th) * d * 2.0 * half / na as f32).sqrt();
            let ph = tau * chance(&mut s);
            if amp > 1e-5 {
                writeln!(said, "{} {} {} {} {}", k * (th + dir).cos(), k * (th + dir).sin(), omega(&st, k), amp, ph)
                    .expect("writing to a String is infallible");
            }
        }
    }
    for w in &swells {
        for i in 0..5 {
            for j in 0..5 {
                let l = (i as f32 + chance(&mut s)) / 5.0 * 5.0 - 2.5;
                let q = (j as f32 + chance(&mut s)) / 5.0 * 5.0 - 2.5;
                let k = tau / w.l * (l * w.width).exp();
                let th = w.dir + q * w.spread;
                let amp = (2.0 * swell_b(w, k, th) / (k * k) * w.width * w.spread).sqrt();
                let ph = tau * chance(&mut s);
                writeln!(said, "{} {} {} {} {}", k * th.cos(), k * th.sin(), omega(&st, k), amp, ph)
                    .expect("writing to a String is infallible");
            }
        }
    }
    said
}
