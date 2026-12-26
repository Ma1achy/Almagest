//! Own arithmetic, so that the same record and seed give the same bits on every machine: only + - * / sqrt and
//! integer work, which IEEE 754 and WebAssembly fix exactly. No fused operations, no system library functions.
#[inline(always)] pub fn exp(x: f32) -> f32 {
    let x = x.clamp(-87.0, 87.0); let n = (x * 1.442_695_f32 + if x < 0.0 { -0.5 } else { 0.5 }) as i32; let r = x - n as f32 * 0.693_359_4 + n as f32 * 2.121_944_4e-4;
    let p = 1.0 + r * (1.0 + r * (0.5 + r * (0.166_666_67 + r * (0.041_666_67 + r * (0.008_333_42 + r * 0.001_394)))));
    p * f32::from_bits(((n + 127) << 23) as u32)
}
#[inline(always)] pub fn ln(x: f32) -> f32 {
    let b = x.max(1e-37).to_bits() as i32; let e = (b - 0x3f3504f3) >> 23; let m = f32::from_bits((b - (e << 23)) as u32); let s = (m - 1.0) / (m + 1.0); let z = s * s;
    e as f32 * 0.693_147_2 + 2.0 * s * (1.0 + z * (0.333_333_34 + z * (0.2 + z * (0.142_857_15 + z * 0.111_1))))
}
#[inline(always)] pub fn pow(x: f32, y: f32) -> f32 { exp(y * ln(x)) }
pub fn sin(x: f64) -> f64 {
    let k = (x / std::f64::consts::PI + if x < 0.0 { -0.5 } else { 0.5 }) as i64; let r = x - k as f64 * std::f64::consts::PI; let z = r * r;
    let s = r * (1.0 + z * (-1.0 / 6.0 + z * (1.0 / 120.0 + z * (-1.0 / 5040.0 + z * (1.0 / 362880.0 + z * (-1.0 / 39916800.0 + z * (1.0 / 6227020800.0 - z / 1307674368000.0))))))); if k & 1 == 0 { s } else { -s }
}
pub fn cos(x: f64) -> f64 { sin(x + std::f64::consts::FRAC_PI_2) }
#[inline(always)] pub fn smooth(a: f32, b: f32, x: f32) -> f32 { let t = ((x - a) / (b - a)).clamp(0.0, 1.0); t * t * (3.0 - 2.0 * t) }
#[inline(always)] pub fn mix(a: f32, b: f32, t: f32) -> f32 { a + (b - a) * t }

#[derive(Clone, Copy)] pub struct P(pub *mut f32);
unsafe impl Send for P {} unsafe impl Sync for P {}
impl P { #[inline(always)] pub fn slice(&self, o: usize, n: usize) -> &'static mut [f32] { unsafe { std::slice::from_raw_parts_mut(self.0.add(o), n) } } }
pub fn threads() -> usize { if cfg!(target_arch = "wasm32") { return 1 } std::env::var("THREADS").ok().and_then(|v| v.parse().ok()).unwrap_or(4) }
/// Work items 0..n over the threads. Each writes only its own output, so thread order cannot matter.
pub fn par<F: Fn(usize) + Sync>(n: usize, f: F) {
    let th = threads().min(n.max(1)); if th <= 1 { for i in 0..n { f(i) } return }
    let next = std::sync::atomic::AtomicUsize::new(0);
    std::thread::scope(|s| for _ in 0..th { s.spawn(|| loop { let i = next.fetch_add(1, std::sync::atomic::Ordering::Relaxed); if i >= n { break } f(i) }); });
}
