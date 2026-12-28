pub mod alive;
#[cfg(all(target_arch = "wasm32", feature = "bindings"))]
mod bind;
pub mod detail;
pub mod fly;
pub mod group;
pub mod late;
pub mod limb;
pub mod loose;
#[path = "math.rs"] pub mod m;
pub mod plant;
pub mod sample;
pub mod swim;
pub mod walk;
pub mod wind;
