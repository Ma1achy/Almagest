//! source: cloud/ground-close (tools/objects/ground-close)
#![allow(non_snake_case, clippy::all)]
use almagest_math::bvh; #[path = "surface/draw.rs"] mod draw; mod heaven; mod kinds; mod land; use almagest_math::vector; #[path = "surface/paint.rs"] mod paint; mod pat; #[path = "places/place.rs"] mod place; #[path = "places/scenes.rs"] mod scenes; mod sky; #[path = "surface/soil.rs"] mod soil; #[path = "surface/stone.rs"] mod stone;
mod door; #[path = "surface/lay.rs"] mod lay;
#[cfg(test)] mod tests;
