//! What a worker of the page asks: one land, solved as the old program `niches land NAME` did it, and held until another is asked for.
use crate::{lands, scene};
static mut OUT: Vec<u32> = vec![]; static mut ROOM: Vec<u32> = vec![]; static mut HEAD: String = String::new();
fn hold(v: Vec<u32>) { unsafe { *std::ptr::addr_of_mut!(OUT) = v } }
fn room_() -> &'static mut Vec<u32> { unsafe { &mut *std::ptr::addr_of_mut!(ROOM) } }
#[no_mangle] pub extern "C" fn at() -> *const u32 { unsafe { (*std::ptr::addr_of!(OUT)).as_ptr() } }
#[no_mangle] pub extern "C" fn size() -> usize { unsafe { (*std::ptr::addr_of!(OUT)).len() } }
#[no_mangle] pub extern "C" fn room(n: usize) -> *mut u32 { let r = room_(); r.resize(n, 0); r.as_mut_ptr() }
/// Solves the land whose name stands in the room, a letter a word. Words of the answer: those of the file dress.ts read (scene.rs `told`).
#[no_mangle] pub extern "C" fn land() { let name: String = room_().iter().map(|c| *c as u8 as char).collect(); let l = lands::named(&name); let (b, h) = scene::told(&*l, &scene::build(&*l, 1.0)); unsafe { *std::ptr::addr_of_mut!(HEAD) = h } hold(b.chunks_exact(4).map(|b| u32::from_le_bytes(b.try_into().unwrap())).collect()) }
/// What those numbers are: the view, the star and the kinds, as JSON, a letter a word.
#[no_mangle] pub extern "C" fn head() { hold(unsafe { &*std::ptr::addr_of!(HEAD) }.bytes().map(|b| b as u32).collect()) }
#[cfg(test)] mod tests { use super::*;
    /// LAND="gorge pan": how large and how long.
    #[test] fn told() { let Ok(names) = std::env::var("LAND") else { return }; for n in names.split(' ') { let t = std::time::Instant::now(); let l = lands::named(n); let o = scene::build(&*l, 1.0); let (b, _) = scene::told(&*l, &o); eprintln!("{n}: {:.1} s, {:.0} MB, {} plants, levels {:?}, view {:?}", t.elapsed().as_secs_f32(), b.len() as f32 / 1e6, o.plants.len(), o.lv.iter().map(|f| (f.shape.h.n, f.shape.h.dx)).collect::<Vec<_>>(), l.view()) } }
}
