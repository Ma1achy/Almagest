//! source: cloud/aliens-2 life-core/flesh
mod cells;
mod hide;
mod skin;
#[cfg(target_arch = "wasm32")]
pub mod door {
    static mut ASKED: Vec<f32> = Vec::new(); static mut MADE: Vec<f32> = Vec::new();
    fn asked() -> &'static mut Vec<f32> { unsafe { &mut *std::ptr::addr_of_mut!(ASKED) } } fn made() -> &'static mut Vec<f32> { unsafe { &mut *std::ptr::addr_of_mut!(MADE) } }
    #[no_mangle] pub extern "C" fn room(n: usize) -> *mut f32 { *asked() = vec![0.0; n]; asked().as_mut_ptr() }
    #[no_mangle] pub extern "C" fn skin() -> usize { *made() = crate::skin::run(asked()); *asked() = Vec::new(); made().len() }
    #[no_mangle] pub extern "C" fn at() -> *const f32 { made().as_ptr() }
}
