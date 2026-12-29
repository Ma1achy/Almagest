//! Weather and clouds of a planet. All files but this one and door.rs are those of cloud/planet-clouds-4 (tools/objects/planet-clouds), as they made its pictures;
//! changed in them: `Model::load` hands its files to `Model::made`, there are no threads in wasm, and a heap's seed carries the lobes of its foot (`grow::Feet`).
//! state, kinds, shapes and ground are those of cloud/whole-weather c5066c406: every kind of cloud from one column of air. Changed in them: `Plan2::new` uses the threads of m.rs. tell.rs says them as numbers.
#![allow(dead_code, clippy::all)]
pub mod m; pub mod gcm; pub mod noise; pub mod weather; pub mod clouds; pub mod cyclone; pub mod sunvol; pub mod relief; pub mod fog; pub mod grow; pub mod stock; pub mod word; pub mod anvil; pub mod state; pub mod kinds; pub mod shapes; pub mod shine; pub mod ground; pub mod tell; pub mod door;
/// The light of whole-weather's clouds: cloud/sky-light as cloud/whole-weather c5066c406 used it (sky-light/src, planet-air/src/air.rs, planet-air/edge/src/glow.rs). Changed in them: files may be given
/// as bytes (`base::give`), threads are those of m.rs, and no clock is read. `truth` is its tracer, for tests. The first Earth has a law of its own (march/march.wgsl) and uses none of this.
#[allow(warnings)] #[path = "light/base.rs"] pub mod base; #[allow(warnings)] #[path = "light/air.rs"] pub mod air; #[allow(warnings)] #[path = "light/glow.rs"] pub mod glow; #[allow(warnings)] #[path = "light/phase.rs"] pub mod phase; #[allow(warnings)] #[path = "light/field.rs"] pub mod field;
#[allow(warnings)] #[path = "light/truth.rs"] pub mod truth; #[allow(warnings)] #[path = "light/grid.rs"] pub mod grid; #[allow(warnings)] #[path = "light/look.rs"] pub mod look; pub mod lamp;
pub fn writef(p: &str, d: &[f32]) { let b: Vec<u8> = d.iter().flat_map(|x| x.to_le_bytes()).collect(); std::fs::write(p, b).unwrap() }
