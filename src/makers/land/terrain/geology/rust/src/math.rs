pub use almagest_math::{cos, exp, ln, mix, pow, sin, smooth};

#[derive(Clone, Copy)]
pub struct P(pub *mut f32);
unsafe impl Send for P {}
unsafe impl Sync for P {}
impl P {
    #[inline(always)]
    pub fn slice(&self, o: usize, n: usize) -> &'static mut [f32] {
        unsafe { std::slice::from_raw_parts_mut(self.0.add(o), n) }
    }
}
pub fn par(n: usize, f: impl Fn(usize)) {
    (0..n).for_each(f)
}

pub struct Clock(#[cfg(not(target_arch = "wasm32"))] std::time::Instant);
impl Clock {
    pub fn now() -> Clock {
        Clock(
            #[cfg(not(target_arch = "wasm32"))]
            std::time::Instant::now(),
        )
    }
    pub fn secs(&self) -> f32 {
        #[cfg(not(target_arch = "wasm32"))]
        {
            self.0.elapsed().as_secs_f32()
        }
        #[cfg(target_arch = "wasm32")]
        {
            0.0
        }
    }
}

#[path = "steps.rs"]
pub mod steps;
