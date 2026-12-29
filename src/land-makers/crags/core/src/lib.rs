//! The mountain lake and the walls of rock of cloud/crags, whole: crag, mass, net, places and relief are its files, the others those of cloud/photo-real which it reads. `door` is what the engine's workers call. Left out: what drew the pictures.
#![allow(non_snake_case, dead_code, unused, clippy::all)]
pub use shared::{contact, rock, stone_noise as noise, tint, v32 as m};
pub mod air; pub mod bvh; pub mod cache; pub mod clock; pub mod crag; pub mod door; pub mod draw; pub mod lake; pub mod mass; pub mod net; pub mod places; pub mod plant; pub mod relief; pub mod scene; pub mod stone; pub mod valley;
