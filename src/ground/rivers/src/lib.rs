//! Rivers, falls and lakes. All files but this one, door, lay and alone are those of cloud/rivers-lakes (tools/objects/planet-rivers, with the ground-close and planet-water it was drawn with), as they made its pictures.
//! Its ground-close is older than the one in ../core: every stone lies and looks otherwise, so the files that differ are kept here, and the same ones are read there.
#![allow(non_snake_case, dead_code, unused, clippy::all)]
#[path = "../../core/src/bvh.rs"] pub mod bvh; #[path = "../../core/src/heaven.rs"] pub mod heaven; pub use shared::v32_noise as m; #[path = "../../core/src/scene.rs"] pub mod scene;
pub mod alone; pub mod course; pub mod draw; pub mod fft; pub mod flow; pub mod hydro; pub mod kinds; pub mod land; pub mod paint; pub mod pat; pub mod place; pub mod planet; pub mod ripple; pub mod scenes; pub mod scenes2; #[path = "../../core/src/sky.rs"] pub mod sky; pub mod soil; pub mod stone; pub mod stretch; pub mod planet_water { pub use ::planet_water::*; pub use ::planet_water::river_foam as foam; } pub mod waters;
pub mod door; pub mod lay;
