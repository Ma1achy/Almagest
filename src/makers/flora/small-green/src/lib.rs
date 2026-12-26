//! Small green: moss, lichen, algae, weeds of the shore, and what fills their places in the desert and on snow. The files of cloud/small-green (tools/objects/small-green) as they were;
//! mesh, rays, ground, body and the door to the engine are those of ../../fungi, as its own program took them from there. Changed: `make`, `told` and `soil_alone` in scenes.rs are new doors to its views.
#![allow(dead_code, unused, clippy::all)]
#[path = "../../fungi/src/body.rs"] mod body; #[path = "../../fungi/src/bvh.rs"] mod bvh; #[path = "../../fungi/src/calm.rs"] mod calm; #[path = "../../fungi/src/g.rs"] mod g; #[path = "../../fungi/src/ground.rs"] mod ground;
#[path = "../../fungi/src/light.rs"] mod light; #[path = "../../fungi/src/mesh.rs"] mod mesh; #[path = "../../fungi/src/trace.rs"] mod trace;
mod coat; mod land; mod law; pub mod scenes; mod shoot; mod shore; mod skin; mod stone; mod weed;
#[path = "../../fungi/src/door.rs"] pub mod door;
#[cfg(test)] mod tests;
