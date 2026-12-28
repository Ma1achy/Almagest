fn h01(h: u32, k: u32) -> f64 {
    let x = h.wrapping_mul(0x9e3779b1).wrapping_add(k.wrapping_mul(0x85ebca6b));
    let x = (x ^ (x >> 15)).wrapping_mul(0x2c1b3c6d);
    let x = (x ^ (x >> 13)).wrapping_mul(0x297a2d39);
    ((x ^ (x >> 16)) >> 8) as f64 / 16777216.0
}
/// source: ESTIMATE, fairy-ring growth 20-30 cm/yr
pub fn ring(x: f64, y: f64, seed: u32) -> (f32, f32, f32) {
    let g = 26.0;
    let (i, j) = ((x / g).floor() as i32, (y / g).floor() as i32);
    let (mut a, mut b, mut c) = (0f32, 0f32, 0f32);
    for q in -1..=1 {
        for p in -1..=1 {
            let h = hash(i + p, j + q, 9, seed + 71);
            let (cx, cy) = (((i + p) as f64 + h01(h, 1)) * g, ((j + q) as f64 + h01(h, 2)) * g);
            let r = 0.22 * (6.0 + 46.0 * h01(h, 3));
            let d = ((x - cx).powi(2) + (y - cy).powi(2)).sqrt();
            let w = (y - cy).atan2(x - cx);
            let r = r * (1.0 + 0.09 * noise([w.cos() * 1.3 + cx, w.sin() * 1.3 + cy, 0.5], seed + 72) as f64);
            let live = smooth(-0.35, 0.05, noise([w.cos() * 1.1 + cx * 3.0, w.sin() * 1.1 - cy, 3.5], seed + 73));
            let e = (d - r) as f32;
            a = a.max(live * smooth(-0.10, 0.12, e) * smooth(0.75, 0.35, e));
            b = b.max(live * smooth(-0.62, -0.25, e) * smooth(0.02, -0.12, e));
            c = c.max(live * smooth(-0.20, -0.04, e) * smooth(0.22, 0.08, e))
        }
    }
    (a, b, c)
}
