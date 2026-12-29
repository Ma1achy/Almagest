//! Skin from what lies under it: the maker of cloud/aliens-2 (life-core/flesh), whole. One surface over many tapering strands (bones, muscles, fat, organs); for every point which
//! strands it lies on, where along and round them, which bones carry it and which way the skin runs. The words of the question are written by ../anatomy.ts.
mod skin;
pub use skin::{run, REC};
/// The same work by as many hands as there are. In a page's worker there is one, and the points come in the order of their blocks.
pub(crate) fn workers<T: Send>(f: impl Fn() -> T + Sync) -> Vec<T> {
    if cfg!(target_arch = "wasm32") { return vec![f()]; }
    let f = &f; std::thread::scope(|sc| { let h: Vec<_> = (0..std::thread::available_parallelism().map_or(4, |n| n.get())).map(|_| sc.spawn(move || f())).collect(); h.into_iter().map(|h| h.join().unwrap()).collect() })
}
/// What the page's worker calls: room for a question, the answer, where it lies.
#[cfg(target_arch = "wasm32")]
pub mod door {
    static mut ASKED: Vec<f32> = Vec::new(); static mut MADE: Vec<f32> = Vec::new();
    fn asked() -> &'static mut Vec<f32> { unsafe { &mut *std::ptr::addr_of_mut!(ASKED) } } fn made() -> &'static mut Vec<f32> { unsafe { &mut *std::ptr::addr_of_mut!(MADE) } }
    #[no_mangle] pub extern "C" fn room(n: usize) -> *mut f32 { *asked() = vec![0.0; n]; asked().as_mut_ptr() }
    #[no_mangle] pub extern "C" fn skin() -> usize { *made() = crate::run(asked()); *asked() = Vec::new(); made().len() }
    #[no_mangle] pub extern "C" fn at() -> *const f32 { made().as_ptr() }
}
