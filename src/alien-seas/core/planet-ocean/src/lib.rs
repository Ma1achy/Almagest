//! The sea of any world: CPU reference of the design in `photoreal/docs/objects/planet-ocean.md`.
#![allow(dead_code)]
pub mod alien; pub mod dive; mod foam; pub mod isle; pub mod porter; mod render; mod shore; mod sky; mod under; mod views; mod wind;
// The sea of ../../../sea-maker, the same files; its wind is not.
#[path = "../../../../sea-maker/core/src/air.rs"] mod air; #[path = "../../../../sea-maker/core/src/camera.rs"] pub mod camera;
#[path = "../../../../sea-maker/core/src/core.rs"] pub mod core; #[path = "../../../../sea-maker/core/src/flow.rs"] mod flow;
#[path = "../../../../sea-maker/core/src/ice.rs"] mod ice; #[path = "../../../../sea-maker/core/src/spectrum.rs"] mod spectrum;
#[path = "../../../../sea-maker/core/src/tiles.rs"] mod tiles;
