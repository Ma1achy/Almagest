//! Many hands where there are any. In the browser one after the other: the makers' parts do not wait for one another, so the outcome is the same.
#[cfg(not(target_arch = "wasm32"))] pub use std::thread::scope;
#[cfg(target_arch = "wasm32")] pub struct Scope;
#[cfg(target_arch = "wasm32")] impl Scope { pub fn spawn<F: FnOnce() -> T, T>(&self, f: F) { f(); } }
#[cfg(target_arch = "wasm32")] pub fn scope<T>(f: impl FnOnce(&Scope) -> T) -> T { f(&Scope) }
pub fn many() -> usize { #[cfg(not(target_arch = "wasm32"))] { std::thread::available_parallelism().map_or(4, |n| n.get()) } #[cfg(target_arch = "wasm32")] { 1 } }
