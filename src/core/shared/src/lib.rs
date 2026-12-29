//! Maths, chance and noise that the makers of land, sea, life and weather have in common: one copy of each, taken by path.
//! Where two makers were tuned on different laws both stand here under names of their own; README.md says in what they differ.
#![allow(non_snake_case, clippy::all)]
pub mod v32; pub mod v32_noise;
pub mod exact; pub mod grid;
pub mod planet_noise; pub mod stone_noise;
pub mod bvh; pub mod contact; pub mod rock; pub mod tint;
