//! source: cloud/fungi tools/objects/fungi
#![allow(dead_code, unused, clippy::all)]
mod alien;
mod body;
mod bvh;
pub mod door;
mod earth;
#[path = "geometry.rs"] mod g;
mod ground;
mod light;
mod mesh;
mod place;
pub mod scenes;
#[cfg(test)]
mod tests;
mod trace;

mod request;
