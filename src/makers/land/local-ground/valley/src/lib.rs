//! source: cloud/photo-real (tools/objects/photo-real)
#![allow(non_snake_case, clippy::all)]
pub mod contact;
pub mod vector {
    pub use almagest_math::vector::{basis, mix, sat, smooth, M, Rng, V};
}
pub mod noise;
pub mod rock;
mod tint;
pub mod valley;
#[cfg(feature = "door")]
mod door;
#[cfg(feature = "door")]
mod plant;
#[cfg(feature = "door")]
mod scene;
#[cfg(feature = "door")]
mod stone;
#[cfg(feature = "door")]
mod things;
#[cfg(feature = "door")]
mod wood;
