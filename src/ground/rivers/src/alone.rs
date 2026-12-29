//! One worker of the page has no threads and no clock: what the old program gave to four is done here one after another. A native build keeps the real ones.
#[cfg(target_arch = "wasm32")] pub struct Scope; #[cfg(target_arch = "wasm32")] impl Scope { pub fn spawn(&self, f: impl FnOnce()) { f(); } } #[cfg(target_arch = "wasm32")] pub fn scope(f: impl FnOnce(&Scope)) { f(&Scope); }
#[cfg(target_arch = "wasm32")] pub struct Instant; #[cfg(target_arch = "wasm32")] impl Instant { pub fn now() -> Instant { Instant } pub fn elapsed(&self) -> Instant { Instant } pub fn as_secs_f32(&self) -> f32 { 0.0 } }
#[cfg(not(target_arch = "wasm32"))] pub use std::{thread::scope, time::Instant};
