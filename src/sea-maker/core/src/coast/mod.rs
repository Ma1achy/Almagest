//! How the sea meets the land. Design, laws and numbers: `photoreal/docs/objects/living-coast.md`.
pub use shared::{stone_noise as noise, v32 as m};
pub mod det; pub mod relief; pub mod mass; pub mod map; pub mod brick; pub mod site; pub mod sea; pub mod spray; pub mod draw; pub mod shots;
pub fn main(a: &[String]) { shots::main(a) }
/// Pages that never change for a shot are kept on disk by the name of what made them (nothing is kept without a folder). `VER` is raised when their makers change.
const VER: u32 = 19; const ROCK: u32 = 6;
pub fn kept<T: Copy>(out: &str, name: &str, key: String, make: impl FnOnce() -> Vec<T>) -> Vec<T> { if out.is_empty() { return make(); } let mut k = 0xcbf29ce484222325u64; for b in format!("{} {key}", if name.starts_with("brick") { ROCK } else { VER }).bytes() { k = (k ^ b as u64).wrapping_mul(0x100000001b3); } let d = format!("{out}/kept"); std::fs::create_dir_all(&d).unwrap(); let p = format!("{d}/{name}-{k:016x}"); let z = std::mem::size_of::<T>(); if let Ok(b) = std::fs::read(&p) { let n = b.len() / z; let mut v: Vec<T> = Vec::with_capacity(n); /* plain numbers only */ unsafe { std::ptr::copy_nonoverlapping(b.as_ptr(), v.as_mut_ptr() as *mut u8, n * z); v.set_len(n); } return v; } let v = make(); std::fs::write(&p, unsafe { std::slice::from_raw_parts(v.as_ptr() as *const u8, v.len() * z) }).unwrap(); v }
