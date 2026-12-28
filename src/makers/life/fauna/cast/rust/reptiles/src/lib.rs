#![allow(clippy::all)]
#[cfg(test)]
#[path = "../../../../../../../core/physics/constants.gen.rs"]
mod constants;
pub use almagest_math::bvh;
#[cfg(test)]
mod clip;
#[cfg(test)]
mod coil;
#[cfg(test)]
mod cover;
#[cfg(test)]
mod frog;
pub mod geo;
#[cfg(test)]
mod habits;
pub mod kit;
pub use almagest_math::vector;
pub mod scales;
pub mod shade;
mod skins;

#[cfg(test)]
mod rest;
