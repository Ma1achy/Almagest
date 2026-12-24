//! The shared body builder: a record in; skeleton, muscles, fat, skin, landmarks out (cloud/animals-2 540087f4c, with the later `place=`, plates, outlines and quicker drafts of cloud/dinosaurs).
pub mod body; pub mod bones; pub mod flesh; pub mod m; pub mod mesh; pub mod parts; pub mod record; pub mod skin;
pub use body::{Body, Skin, Who};
/// f over 0..n, in order; on all cores where there are threads.
#[cfg(target_arch = "wasm32")] pub fn par<T: Send, F: Fn(usize) -> T + Sync>(n: usize, f: F) -> Vec<T> { (0..n).map(f).collect() }
#[cfg(not(target_arch = "wasm32"))]
pub fn par<T: Send, F: Fn(usize) -> T + Sync>(n: usize, f: F) -> Vec<T> {
    if std::env::var("ONE").is_ok() { return (0..n).map(f).collect(); }
    let k = std::thread::available_parallelism().map(|x| x.get()).unwrap_or(4).min(4); let step = (n / (k * 8)).max(64); let next = std::sync::atomic::AtomicUsize::new(0);
    let mut out: Vec<(usize, Vec<T>)> = std::thread::scope(|s| { let h: Vec<_> = (0..k).map(|_| s.spawn(|| { let mut o = vec![]; loop { let a = next.fetch_add(step, std::sync::atomic::Ordering::Relaxed); if a >= n { return o; } o.push((a, (a..(a + step).min(n)).map(&f).collect())); } })).collect(); h.into_iter().flat_map(|h| h.join().unwrap()).collect() });
    out.sort_by_key(|x| x.0); out.into_iter().flat_map(|x| x.1).collect()
}
