//! What pressure, gas, grip and rock allow. Every shape and every date in this folder starts from these sums. SI units; depth in m, down positive.
use crate::alien::world::World;
use std::f32::consts::PI;
pub const R: f32 = 8.314;
/// Room the molecules of hydrogen themselves take, m3/mol: gives Z = 1.19 at 300 bar and 1.45 at 700 bar, 25 C, as tabled.
pub const SELF: f32 = 1.58e-5;
/// Oxygen the same way is poor above some 500 bar; it is here only for the comparison.
pub fn pressure(w: &World, z: f32) -> f32 { w.p0 + w.density() * w.g * z.max(0.0) }
/// mol of hydrogen in a m3 of chamber at depth z.
pub fn moles(w: &World, z: f32) -> f32 { 1.0 / (R * (w.warm_at(z) + 273.15) / pressure(w, z) + SELF) }
/// kg one m3 of hydrogen carries at depth z.
pub fn lift(w: &World, z: f32) -> f32 { w.density() - moles(w, z) * 2.016e-3 }
/// mol of hydrogen that hold up 1 kg of rock of density `rho` under water at depth z.
pub fn need(w: &World, z: f32, rho: f32) -> f32 { (1.0 - w.density() / rho) / lift(w, z) * moles(w, z) }
/// Most hydrogen a kg of fresh mantle rock can give as water rusts its iron: 8 % FeO by weight, two thirds of it to magnetite, one H2 for each three iron.
pub const FROM_ROCK: f32 = 0.08 / 0.07184 / 3.0;
/// J to press one mol of gas from the water, where it is held at `from` Pa, into a chamber at depth z.
pub fn press(w: &World, z: f32, from: f32) -> f32 { let p = pressure(w, z); R * (w.warm_at(z) + 273.15) * (p / from).ln().max(0.0) + SELF * (p - from).max(0.0) }
/// J given by burning a mol of hydrogen with oxygen.
pub const BURN: f32 = 237e3;
/// Pull a sucker holds for good, Pa: limpets hold 1 to 2e5 at their peak, clingfish 2 to 5e4 on rough stone; half of 1e5 is kept in hand (OURS).
pub const GRIP: f32 = 5.0e4;
/// Widest gas chamber (radius, m) that a sucker `cup` times as wide can hold against its own lift: grip grows as r2, lift as r3. Above this it must press from below or be many.
pub fn largest(w: &World, cup: f32) -> f32 { 3.0 * GRIP * cup * cup / (4.0 * w.density() * w.g) }
/// Note of a gas body of radius r at depth z, Hz (Minnaert 1933).
pub fn note(w: &World, z: f32, r: f32) -> f32 { (3.0 * 1.40 * pressure(w, z) / w.density()).sqrt() / (2.0 * PI * r) }
/// How fast a body with `over` times its weight in excess falls, m/s: `tall` m of it along the way, drag 1.
pub fn falls(w: &World, over: f32, tall: f32) -> f32 { (2.0 * over.max(0.0) * w.g * tall).sqrt() }
#[cfg(test)] mod tests { use super::*; use crate::alien::world::world;
    fn w() -> World { world("all-sea") }
    #[test] fn hydrogen_is_as_dense_as_tabled() { let z = |p: f32| p * (1.0 / (1.0 / (R * 298.0 / p + SELF))) / (R * 298.0); assert!((z(3e7) - 1.19).abs() < 0.02 && (z(7e7) - 1.45).abs() < 0.03); let d = 2.016e-3 / (R * 298.0 / 7e7 + SELF); assert!((d - 39.2).abs() < 1.5, "{d}"); }
    #[test] fn it_lifts_at_every_depth() { let w = w(); assert!(lift(&w, 5600.0) > 0.95 * w.density()); }
    #[test] fn rock_alone_lifts_only_near_the_top() { let w = w(); assert!(need(&w, 20.0, 3250.0) < FROM_ROCK); assert!(need(&w, 3000.0, 3250.0) > 10.0 * FROM_ROCK); }
    #[test] fn pressing_costs_little() { let w = w(); assert!(press(&w, 3000.0, 1e5) < 0.1 * BURN); }
    #[test] fn a_metre_is_the_most() { let r = largest(&w(), 0.5); assert!(r > 0.6 && r < 1.4, "{r}"); }
}
