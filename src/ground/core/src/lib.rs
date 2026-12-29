//! The ground close by. All files but this one and door.rs are those of cloud/ground-close (tools/objects/ground-close), as they made its pictures.
#![allow(non_snake_case, dead_code, clippy::all)]
pub use shared::v32_noise as m;
pub mod bvh; pub mod draw; pub mod heaven; pub mod kinds; pub mod land; pub mod paint; pub mod pat; pub mod place; pub mod scene; pub mod scenes; pub mod sky; pub mod soil; pub mod stone;
pub mod door; pub mod lay;
#[cfg(test)] mod tests;
