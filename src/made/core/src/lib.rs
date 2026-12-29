//! Made things. `base`: stations, great works and the places in them (cloud/space-builders 1179f9db2 and cloud/space-stations 7a5b5cf50, joined); `craft`: cloud/spacecraft 502619821;
//! `instruments`: cloud/instruments 439ac00bb; `finds`: small things, b7fe9eed5. The makers' texts are as they were but for the names of modules, the files they read and the threads.
//! Shapes, stuffs, lamps and suns come out through door.rs; the engine draws them.
#![allow(clippy::all, dead_code, unused_imports, unused_variables, unexpected_cfgs)]
pub mod files; pub mod par; pub mod less; pub mod door; pub mod sea; pub mod fume;
pub mod base { pub mod math; pub mod mesh; pub mod bvh; pub mod mats; pub mod skin; pub mod globe; pub mod trace; pub mod record; pub mod land; pub mod budget; pub mod parts; pub mod far; pub mod great; pub mod places; pub mod scenes; pub mod homes; pub mod hollow; pub mod wheel; pub mod holds; pub mod kinds; pub mod cycler; pub mod vault; pub mod bag; pub mod raft; pub mod country; pub mod pair; pub mod dials; #[cfg(test)] mod tests; }
/// Has stuffs of its own, so it takes the shared texts anew with them.
pub mod craft {
    #[path = "../base/record.rs"] pub mod record; #[path = "../base/math.rs"] pub mod math; #[path = "../base/mesh.rs"] pub mod mesh; #[path = "../base/bvh.rs"] pub mod bvh; #[path = "../base/globe.rs"] pub mod globe;
    #[path = "../base/trace.rs"] pub mod trace; pub mod parts; #[path = "../base/land.rs"] pub mod land; #[path = "../base/budget.rs"] pub mod budget;
    pub mod det; pub mod size; pub mod mats; pub mod skin; pub mod kit; pub mod fire; pub mod pad; pub mod grow; pub mod ship; pub mod shaped; pub mod small; pub mod traffic; pub mod scenes; pub mod berths; pub mod mix; pub mod dress; pub mod mary; pub mod blip; pub mod table; #[cfg(test)] mod tests;
}
pub mod instruments { pub use super::base::{math, bvh, mesh, mats, skin, globe, trace, record, land}; pub mod grow; pub mod ground; pub mod kit; pub mod need; pub mod others; pub mod scenes; pub mod sky; pub mod space; pub mod clock; #[cfg(test)] mod tests; }
/// cloud/little-system 9f693bd6c: its places and its figures. The figures are grown by the shared body builder, where the animals' core has it.
#[path = "../../../fauna/core/src/body/mod.rs"] pub mod body;
pub mod little { pub use super::base::{math, bvh, mesh, mats, skin, globe, trace}; pub mod fume; pub mod land; pub mod orb; pub mod scenes; pub mod stuff; }
/// cloud/green-engineers ccf862f2e: the crew that took the place of the first one.
pub mod green { pub use super::base::{math, bvh, mesh, mats, skin, globe, trace}; pub use super::little::stuff; pub mod face; pub mod figure; pub mod gear; pub mod paint; pub mod places; pub mod work; }
pub mod finds { pub use super::base::{math, bvh, mesh, mats, skin, globe, trace, land}; pub mod kit; pub mod shapes; pub mod well; pub mod small; }
