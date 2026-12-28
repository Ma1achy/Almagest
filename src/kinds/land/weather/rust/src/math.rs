pub use almagest_math::{cos, exp, ln, mix, pow, sin, smooth};

#[derive(Clone, Copy)]
pub struct P(pub *mut f32);
impl P {
    #[inline(always)]
    pub fn slice(&self, o: usize, n: usize) -> &'static mut [f32] {
        unsafe { std::slice::from_raw_parts_mut(self.0.add(o), n) }
    }
}
pub fn par(n: usize, apply: impl Fn(usize)) {
    for i in 0..n {
        apply(i);
    }
}
