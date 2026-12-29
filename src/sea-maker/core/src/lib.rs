//! The sea of cloud/ocean-2 (planet-ocean/src), its files as they were; `core.rs` alone knows that there may be one thread. `door.rs` is how the engine asks.
#![allow(dead_code, clippy::all)]
pub mod air; pub mod camera; pub mod core; pub mod flow; pub mod foam; pub mod ice; pub mod render; pub mod shore; pub mod sky; pub mod spectrum; pub mod tiles; pub mod under; pub mod wind;
pub mod door;
pub mod coast;
