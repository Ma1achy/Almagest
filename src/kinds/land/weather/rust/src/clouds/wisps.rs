// source: cloud/planet-clouds-4 fog.rs, Fog::ext, km and hours. The dated column supplies the remaining depth and extinction.
use crate::{
    math::{mix, smooth},
    noise::{sc, Block},
    weather::{add, dot, frame, unit, V},
};

pub fn wisps(surface: V, up: f32, foot: f32, clock: f64, h: f32, wind: [f32; 2], seed: u32) -> f32 {
    if h <= 0.0008 || up < 0.0 { return 0.0; }
    let d = unit(surface);
    let (e, n) = frame(d);
    let p = add(surface, d, up as f64);
    let [a, b] = wind;
    let speed = a.hypot(b);
    let dir = if speed > 0.3 { unit(add(sc(e, a as f64), n, b as f64)) } else { e };
    let size = (h * 2.4).clamp(0.035, 1.0) as f64;
    let life = 0.075;
    let age = clock / life;
    let (mut t, mut wisp, mut lost) = (0f32, 0f32, 0f32);
    for offset in [0.0, 0.5] {
        let phase = (age + offset).fract();
        let weight = 1.0 - (2.0 * phase - 1.0).abs();
        if weight < 0.02 { continue; }
        let id = ((age + offset).floor() * 0.37 + offset + (seed & 0xffff) as f64 / 65536.0).fract();
        let m = -(phase - 0.5) * life * 3.6;
        let q0 = add(add(p, e, a as f64 * m), n, b as f64 * m);
        let w = weight.sqrt() as f32;
        let mut s = 1.1f64;
        let mut am = 1f32;
        for o in 0..9 {
            let fit = smooth(2.2, 0.9, (s / size) as f32);
            if fit <= 0.0 { s /= 2.1; continue; }
            let k = ((s / foot as f64 - 1.6) / 2.4).clamp(0.0, 1.0) as f32 * fit;
            if k <= 0.0 {
                lost += w * w * am * am;
            } else {
                let stretch = if s > 0.3 * size { 0.35 } else { -0.45 } * smooth(0.5, 4.0, speed) as f64;
                let q = add(q0, dir, dot(q0, dir) * stretch);
                let r = Block::get().read([
                    (q[0] * 0.8 + q[1] * 0.6) / s + 7.3 * o as f64 + 11.0 * id,
                    (q[1] * 0.8 - q[0] * 0.6) / s, q[2] / s + 3.1 * o as f64,
                ]);
                let big = smooth(0.12, 0.4, (s / size) as f32);
                t += w * k * am * mix(r[1] * 1.1, r[0] * 1.9, big);
                wisp += w * k * am * r[2] * (1.0 - big);
            }
            s /= 2.1;
            am *= mix(1.0, 0.60, fit);
        }
    }
    let top = h * (1.0 + 0.27 * t * (0.6 + 0.5 * smooth(0.4, 4.0, speed))) - 0.004;
    let soft = 0.045 * h + 0.004 + foot * 0.5 + 0.12 * h * lost.sqrt();
    let roof = smooth(-soft, soft * 0.5, top - up);
    let thick = smooth(0.004, 0.055, h);
    let tear = (1.0 + 1.5 * (wisp + 0.5 * t) * smooth(0.15, 1.0, up / h)).clamp(0.03, 2.2);
    (0.10 + 0.90 * thick) * roof * tear * (0.62 + 0.55 * (up / h).clamp(0.0, 1.0))
}
