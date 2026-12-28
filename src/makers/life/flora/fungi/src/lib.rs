//! source: cloud/fungi tools/objects/fungi
#![allow(dead_code, unused, clippy::all)]
#[path = "sites/alien.rs"] mod alien;
mod body;
mod bvh;
pub mod door;
#[path = "sites/earth.rs"] mod earth;
mod geometry;
#[path = "sites/ground.rs"] mod ground;
mod light;
mod mesh;
#[path = "sites/place.rs"] mod place;
pub mod scenes;
#[cfg(test)]
#[path = "tests/tests.rs"] mod tests;
mod trace;

mod request;
