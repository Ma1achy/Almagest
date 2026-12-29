//! Living bodies for the engine: a form (skin, hard parts, coat, bones that carry them) at a level, and a clip (all bones at even moments of a loop). Plain numbers in, words out.
#![allow(clippy::all)]
#[path = "../../../core/stream.rs"] pub mod stream;
#[cfg(feature = "birds")] pub mod bird; pub mod body; pub mod clip; pub mod coat; pub mod form; pub mod go;
/// Records that ship with the engine.
pub fn record(name: &str) -> &'static str { match name { "red-deer" => include_str!("../records/red-deer.body"), "hoofed" => include_str!("../records/hoofed.body"), _ => panic!("no record {name}") } }
pub fn coat_of(name: &str) -> &'static str { match name { "red-deer" => include_str!("../records/red-deer.coat"), _ => panic!("no coat {name}") } }
pub const KINDS: [&str; 1] = ["red-deer"];
pub fn grow(kind: usize, who: body::Who) -> body::Body { body::Body::grow(record(KINDS[kind]), &|n| record(n).to_string(), who) }

/// What the page's worker calls. One answer is held until the next question: `at(i)` and `size(i)` say where its lists lie, in words.
#[cfg(target_arch = "wasm32")]
pub mod door {
    #![allow(dead_code, unused_imports)]
    use crate::{body::Who, *}; static mut HELD: Vec<Vec<u32>> = Vec::new(); /** The last skin that was pulled tight, and whose: a finer level goes on from it. */ static mut TIGHT: Option<(String, body::mesh::Mesh)> = None;
    fn hold(v: Vec<Vec<u32>>) { unsafe { *std::ptr::addr_of_mut!(HELD) = v } } fn held() -> &'static Vec<Vec<u32>> { unsafe { &*std::ptr::addr_of!(HELD) } }
    #[cfg(feature = "hoofed")] fn who(seed: u32, male: f32, age: f32, cond: f32, winter: f32, rut: f32) -> Who { Who { seed: seed as u64, male, age, cond, winter, rut, ..Who::default() } }
    #[no_mangle] pub extern "C" fn at(i: usize) -> *const u32 { held()[i].as_ptr() } #[no_mangle] pub extern "C" fn size(i: usize) -> usize { held()[i].len() }
    #[cfg(feature = "hoofed")] #[no_mangle] pub extern "C" fn form(kind: usize, seed: u32, male: f32, age: f32, cond: f32, winter: f32, rut: f32, fine: f32, splits: usize, tufts: usize) { let b = grow(kind, who(seed, male, age, cond, winter, rut)); let key = format!("{kind} {:?} {fine}", b.who); let kept = unsafe { (*std::ptr::addr_of_mut!(TIGHT)).take() }; let m = match kept { Some((k, m)) if k == key => m, _ => b.tight(fine) }; let s = b.settled(m.clone(), splits); unsafe { *std::ptr::addr_of_mut!(TIGHT) = Some((key, m)) }
        let f = form::covered(&b, s, coat_of(KINDS[kind]), fine, splits, tufts); hold(vec![f.words, f.index, f.hair]) }
    #[cfg(feature = "hoofed")] #[no_mangle] pub extern "C" fn clip(kind: usize, seed: u32, male: f32, age: f32, cond: f32, winter: f32, rut: f32, g: f32, day: u32, hz: f32) { let b = grow(kind, who(seed, male, age, cond, winter, rut)); let c = clip::graze(&b, g as f64, day as u64, hz as f64); hold(vec![c.words, vec![c.frames as u32, c.bones as u32, c.reach.to_bits()]]) }
    /// Lists: corners' own words, still places, moving places, feathers, net, then frames and half the width of the box that the places are shares of.
    #[cfg(feature = "birds")] #[no_mangle] pub extern "C" fn bird(kind: usize, seed: u32, hen: u32, how: usize, frames: usize, detail: f32) { let b = crate::bird::made::made(kind, seed, hen > 0, how, frames, detail); hold(vec![b.uv, b.still, b.moving, b.rec, b.index, vec![b.frames as u32, b.half.to_bits()]]) }
}
