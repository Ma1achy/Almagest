pub mod alive;
#[cfg(all(target_arch = "wasm32", feature = "bindings"))]
mod bind;
pub mod detail;
#[path = "movement/fly.rs"] pub mod fly;
#[path = "movement/group.rs"] pub mod group;
pub mod late;
pub mod limb;
#[path = "movement/loose.rs"] pub mod loose;
pub mod math;
pub mod plant;
pub mod sample;
#[path = "movement/swim.rs"] pub mod swim;
#[path = "movement/walk.rs"] pub mod walk;
pub mod wind;
