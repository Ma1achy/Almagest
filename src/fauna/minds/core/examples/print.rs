//! Fingerprints for `web.mjs` to compare with those of the same code in WebAssembly.
use rosse_exact_minds::{digest::*, time::*};
fn main() { for kind in 0..5usize { for (seed, year) in [(9u64, 3i64), (9, 1_000_000_000), (21, -1_000_000_007)] { let w = World::new(seed); let t = moment(&w, kind, year); let a = show(&w, kind, &[t], 6); println!("{kind} {year} {seed} {a:016x}"); let _ = T::secs(0); } } }
