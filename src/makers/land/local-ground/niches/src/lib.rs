//! source: cloud/niches (tools/objects/niches) on cloud/planet-climate
#![allow(dead_code, non_snake_case, unused, clippy::all)]
#[path = "../../climate/temperature.rs"]
pub mod temperature;
#[cfg(feature = "door")]
pub mod door;
pub mod field;
pub mod kinds;
pub mod lands;
#[path = "../../climate/life.rs"]
pub mod life;
pub use almagest_math;
pub use terrain_noise;
pub mod pattern;
pub mod place;
#[path = "../../climate/record.rs"]
pub mod record;
#[path = "terrain/rock.rs"] pub mod rock;
#[path = "growth/rule.rs"] pub mod rule;
pub mod scene;
#[path = "terrain/shape.rs"] pub mod shape;
#[cfg(test)]
mod tests;
pub mod tint;
