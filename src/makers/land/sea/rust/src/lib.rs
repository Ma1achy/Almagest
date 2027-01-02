//! source: cloud/ocean-2 planet-ocean/src
#![allow(clippy::all)]
pub use planet_water;
#[cfg(feature = "surface")]
pub mod air;
#[cfg(feature = "bindings")]
mod coast;
#[cfg(feature = "surface")]
pub mod core;
#[cfg(feature = "bindings")]
pub mod door;
#[cfg(feature = "bindings")]
#[path = "waves/foam.rs"] mod foam;
#[cfg(feature = "bindings")]
mod render;
#[cfg(feature = "bindings")]
mod shore;
#[cfg(feature = "surface")]
pub mod sky;
#[cfg(feature = "bindings")]
#[path = "waves/octave.rs"] mod octave;
#[path = "waves/spectrum.rs"] pub mod spectrum;
#[cfg(feature = "surface")]
pub mod tiles;
#[cfg(feature = "surface")]
#[path = "waves/wind.rs"] pub mod wind;
