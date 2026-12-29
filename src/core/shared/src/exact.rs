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
/// One where the page's workers run it: they have no threads of their own. Elsewhere four, or `THREADS` of the environment; no result may depend on it.
pub fn threads() -> usize { if cfg!(target_arch = "wasm32") { return 1 } static T: std::sync::OnceLock<usize> = std::sync::OnceLock::new(); *T.get_or_init(|| std::env::var("THREADS").ok().and_then(|v| v.parse().ok()).unwrap_or(4)) }
use std::sync::{atomic::{AtomicUsize, Ordering::*}, Condvar, Mutex};
struct Job { f: *const (dyn Fn(usize) + Sync), n: usize } unsafe impl Send for Job {} unsafe impl Sync for Job {}
struct Pool { job: Mutex<(usize, Option<Job>)>, wake: Condvar, epoch: AtomicUsize, next: AtomicUsize, busy: AtomicUsize }
static POOL: Pool = Pool { job: Mutex::new((0, None)), wake: Condvar::new(), epoch: AtomicUsize::new(0), next: AtomicUsize::new(0), busy: AtomicUsize::new(0) };
thread_local! { static INSIDE: std::cell::Cell<bool> = const { std::cell::Cell::new(false) }; }
fn helper() { INSIDE.with(|c| c.set(true)); let mut seen = 0; loop {
    let mut spin = 0; while POOL.epoch.load(Acquire) == seen && spin < 4000 { std::hint::spin_loop(); spin += 1 }
    let (f, n) = { let mut g = POOL.job.lock().unwrap(); while g.0 == seen { g = POOL.wake.wait(g).unwrap() } seen = g.0; match &g.1 { Some(j) => { POOL.busy.fetch_add(1, AcqRel); (j.f, j.n) } None => continue } };
    let f = unsafe { &*f }; loop { let i = POOL.next.fetch_add(1, Relaxed); if i >= n { break } f(i) } POOL.busy.fetch_sub(1, AcqRel); } }
/// Work items 0..n over a few standing threads. Each item writes only its own output, so thread order cannot matter. Asked from inside another item, it runs in place.
pub fn par<F: Fn(usize) + Sync>(n: usize, f: F) {
    let th = threads().min(n.max(1)); if th <= 1 || INSIDE.with(|c| c.get()) { for i in 0..n { f(i) } return }
    static START: std::sync::Once = std::sync::Once::new(); START.call_once(|| for _ in 1..threads() { std::thread::spawn(helper); });
    static ONE: Mutex<()> = Mutex::new(()); let one = ONE.lock().unwrap(); INSIDE.with(|c| c.set(true));
    let r: &(dyn Fn(usize) + Sync) = &f; let p: *const (dyn Fn(usize) + Sync) = unsafe { std::mem::transmute(r) };
    { let mut g = POOL.job.lock().unwrap(); POOL.next.store(0, Release); g.0 += 1; g.1 = Some(Job { f: p, n }); POOL.epoch.store(g.0, Release); POOL.wake.notify_all(); }
    loop { let i = POOL.next.fetch_add(1, Relaxed); if i >= n { break } f(i) }
    // close the job before waiting, so that a late helper cannot pick it up after we return
    { POOL.job.lock().unwrap().1 = None; } while POOL.busy.load(Acquire) > 0 { std::hint::spin_loop() } INSIDE.with(|c| c.set(false)); drop(one);
}
/// Seconds since it was made; none where there is no clock.
pub struct Clock(#[cfg(not(target_arch = "wasm32"))] std::time::Instant);
impl Clock { pub fn now() -> Clock { Clock(#[cfg(not(target_arch = "wasm32"))] std::time::Instant::now()) } pub fn secs(&self) -> f32 { #[cfg(not(target_arch = "wasm32"))] { self.0.elapsed().as_secs_f32() } #[cfg(target_arch = "wasm32")] { 0.0 } } }
