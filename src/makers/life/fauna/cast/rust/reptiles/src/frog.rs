use crate::{kit::Beast, vector::*};
#[derive(Clone, Copy)]
pub struct Hold {
    pub at: V,
    pub tilt: f32,
    pub head: (f32, f32),
    pub ext: [f32; 2],
    pub arms: [f32; 2],
    pub free: bool,
    pub turn: f32,
}
pub fn chain(b: &Beast, e: f32) -> [V; 4] {
    let l = |n: &str| b.len(b.id(n));
    let k = |a: f32, c: f32| a + (c - a) * e;
    let d = |az: f32, up: f32| {
        let (a, u) = (az.to_radians(), up.to_radians());
        V(a.cos() * u.cos(), a.sin() * u.cos(), u.sin())
    };
    let a = d(k(30.0, 163.0), k(7.0, -4.0)) * l("femur.l");
    let t = a + d(k(177.0, 183.0), k(-15.0, -6.0)) * l("tibia.l");
    let s = t + d(k(20.0, 178.0), k(-3.0, -10.0)) * l("tarsus.l");
    [a, t, s, s + d(k(17.0, 180.0), k(-3.0, -14.0)) * l("foot.l")]
}
