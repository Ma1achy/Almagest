//! Plants, coats and odd corners from the conditions of each place: the files of cloud/niches (tools/objects/niches), on those of cloud/planet-climate (../../climate), without what drew them.
#![allow(dead_code, non_snake_case, unused, clippy::all)]
#[path = "../../climate/src/climate.rs"] pub mod climate; #[path = "../../climate/src/delta.rs"] pub mod delta; #[path = "../../climate/src/grid.rs"] pub mod grid; #[path = "../../climate/src/life.rs"] pub mod life;
#[path = "../../climate/src/m.rs"] pub mod m; #[path = "../../climate/src/maps.rs"] pub mod maps; #[path = "../../climate/src/noise.rs"] pub mod noise; #[path = "../../climate/src/optics.rs"] pub mod optics;
#[path = "../../climate/src/planet.rs"] pub mod planet; #[path = "../../climate/src/record.rs"] pub mod record; #[path = "../../climate/src/rivers.rs"] pub mod rivers;
pub mod field; pub mod kinds; pub mod lands; pub mod pattern; pub mod place; pub mod rock; pub mod rule; pub mod scene; pub mod shape; pub mod tint;
#[cfg(feature = "door")] pub mod door;
#[cfg(test)] mod tests;
