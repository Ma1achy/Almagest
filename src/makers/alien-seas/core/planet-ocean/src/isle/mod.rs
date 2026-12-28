pub mod air;
pub mod float;
pub mod give;
pub mod grow;
pub mod plan;
pub mod see;
pub mod skin;
pub mod views;
use crate::core::*;
fn salt() -> (f32, f32) {
    let w = crate::alien::world::world("anadyne");
    (w.density(), w.g)
}
