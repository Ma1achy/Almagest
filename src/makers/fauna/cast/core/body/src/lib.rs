//! The shared body builder: one record in; skeleton, muscles, fat, skin, landmarks out. See README.md.
#[path = "../../living-ground/draw/src/bvh.rs"] pub mod bvh;
#[path = "../../living-ground/draw/src/m.rs"] pub mod m;
pub mod bones; pub mod body; pub mod film; pub mod flesh; pub mod mesh; pub mod out; pub mod parts; pub mod record; pub mod skin; pub mod view;
pub use body::{Body, Skin, Who};
/// Runs f over 0..n in blocks on all cores and joins what it gives, in order.
pub fn par<T: Send, F: Fn(usize) -> T + Sync>(n: usize, f: F) -> Vec<T> {
    if cfg!(target_arch = "wasm32") { return (0..n).map(f).collect(); }
    let k = std::thread::available_parallelism().map(|x| x.get()).unwrap_or(4); let step = (n / (k * 8)).max(64); let next = std::sync::atomic::AtomicUsize::new(0);
    let mut out: Vec<(usize, Vec<T>)> = std::thread::scope(|s| { let h: Vec<_> = (0..k).map(|_| s.spawn(|| { let mut o = vec![]; loop { let a = next.fetch_add(step, std::sync::atomic::Ordering::Relaxed); if a >= n { return o; } o.push((a, (a..(a + step).min(n)).map(&f).collect())); } })).collect(); h.into_iter().flat_map(|h| h.join().unwrap()).collect() });
    out.sort_by_key(|x| x.0); out.into_iter().flat_map(|x| x.1).collect()
}
/// Text files by name, given by whoever builds these makers into one: there is no folder to read from there.
pub static FILES: std::sync::OnceLock<fn(&str) -> Option<&'static str>> = std::sync::OnceLock::new();
pub fn file(n: &str) -> Option<String> { FILES.get().and_then(|f| f(n.rsplit('/').next().unwrap())).map(|t| t.to_string()) }
