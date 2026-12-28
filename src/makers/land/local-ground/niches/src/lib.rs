//! source: cloud/niches (tools/objects/niches) on cloud/planet-climate
#![allow(dead_code, non_snake_case, unused, clippy::all)]
#[path = "../../climate/src/climate.rs"]
pub mod climate;
#[cfg(feature = "door")]
pub mod door;
pub mod field;
pub mod kinds;
pub mod lands;
#[path = "../../climate/src/life.rs"]
pub mod life;
#[path = "../../climate/src/math.rs"]
pub mod m;
#[path = "../../climate/src/noise.rs"]
pub mod noise;
pub mod pattern;
pub mod place;
#[path = "../../climate/src/record.rs"]
pub mod record;
pub mod rock;
pub mod rule;
pub mod scene;
pub mod shape;
#[cfg(test)]
mod tests;
pub mod tint;
