//! Motion for everything alive or loose, from form, world, seed and time. See `README.md` and `photoreal/docs/objects/motion.md`.
pub mod det;
pub mod m;
pub mod alive;
pub mod late;
pub mod limb;
pub mod walk;
pub mod sample;
pub mod wind;
pub mod plant;
pub mod fly;
pub mod group;
pub mod swim;
pub mod loose;
pub mod detail;
#[cfg(target_arch = "wasm32")] pub mod bind;
