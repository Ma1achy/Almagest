//! source: cloud/small-green tools/objects/small-green
#![allow(dead_code, unused, clippy::all)]
#[path = "../../fungi/src/body.rs"]
mod body;
#[path = "../../fungi/src/bvh.rs"]
mod bvh;
mod coat;
#[path = "../../fungi/src/door.rs"]
pub mod door;
#[path = "../../fungi/src/geometry.rs"]
mod geometry;
#[path = "../../fungi/src/sites/ground.rs"]
mod ground;
mod land;
mod law;
#[path = "../../fungi/src/light.rs"]
mod light;
#[path = "../../fungi/src/mesh.rs"]
mod mesh;
pub mod scenes;
mod shoot;
mod shore;
mod skin;
mod stone;
#[cfg(test)]
mod tests;
#[path = "../../fungi/src/trace.rs"]
mod trace;
mod weed;

#[path = "../../fungi/src/request.rs"]
mod request;
