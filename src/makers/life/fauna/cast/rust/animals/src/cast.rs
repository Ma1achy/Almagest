use crate::vector::Rng;
pub fn four(seed: f32, k: i32) -> [f32; 4] {
    let mut r = Rng::new((seed * 977.0) as i64 as u64, k as i64 as u64);
    [r.u(), r.u(), r.u(), r.u()]
}
