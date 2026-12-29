//! Fungi: one builder, its places and what it stands in. All files but door.rs are those of cloud/fungi (tools/objects/fungi) as they made its pictures; door.rs gives what they made to the engine.
//! Changed in them: threads and AVX2, which a browser has not; `Scene.land`, `Bed::twin` and `Bed::face`, so that the pages can ask for the soil too; `make` can be asked from outside.
#![allow(dead_code, unused, clippy::all)]
mod alien; mod body; mod bvh; mod calm; mod earth; mod g; mod ground; mod light; mod mesh; mod place; pub mod scenes; mod trace;
pub mod door;
#[cfg(test)] mod tests;
