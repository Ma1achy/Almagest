//! source: cloud/space-builders 1179f9db2, space-stations 7a5b5cf50, spacecraft 502619821, instruments 439ac00bb, finds b7fe9eed5
#![allow(clippy::all, dead_code, unused_imports, unused_variables, unexpected_cfgs)]
pub mod files; pub mod par; pub mod less; pub mod door; pub mod sea; pub mod fume;
pub mod base { pub mod math; pub mod mesh; pub mod bvh; pub mod mats; pub mod skin; pub mod globe; pub mod trace; pub mod record; pub mod land; pub mod budget; pub mod parts; pub mod far; pub mod great; pub mod places; pub mod scenes; pub mod homes; pub mod hollow; pub mod wheel; pub mod holds; pub mod kinds; pub mod cycler; pub mod vault; pub mod bag; pub mod raft; pub mod country; pub mod pair; pub mod dials; #[cfg(test)] mod tests; }
pub mod craft {
    #[path = "../base/record.rs"] pub mod record; #[path = "../base/math.rs"] pub mod math; #[path = "../base/mesh.rs"] pub mod mesh; #[path = "../base/bvh.rs"] pub mod bvh; #[path = "../base/globe.rs"] pub mod globe;
    #[path = "../base/trace.rs"] pub mod trace; pub mod parts; #[path = "../base/land.rs"] pub mod land; #[path = "../base/budget.rs"] pub mod budget;
    pub mod det; pub mod size; pub mod mats; pub mod skin; pub mod kit; pub mod fire; pub mod pad; pub mod grow; pub mod ship; pub mod small; pub mod traffic; pub mod scenes; pub mod mix; pub mod table; #[cfg(test)] mod tests;
}
pub mod instruments { pub use super::base::{math, bvh, mesh, mats, skin, globe, trace, record, land}; pub mod grow; pub mod ground; pub mod kit; pub mod need; pub mod others; pub mod scenes; pub mod sky; pub mod space; pub mod clock; #[cfg(test)] mod tests; }
/// source: cloud/little-system 9f693bd6c
#[path = "../../../fauna/core/src/body/mod.rs"] pub mod body;
pub mod little { pub use super::base::{math, bvh, mesh, mats, skin, globe, trace}; pub mod fume; pub mod land; pub mod orb; pub mod scenes; pub mod stuff; }
/// source: cloud/green-engineers ccf862f2e
pub mod green { pub use super::base::{math, bvh, mesh, mats, skin, globe, trace}; pub use super::little::stuff; pub mod face; pub mod figure; pub mod gear; pub mod paint; pub mod places; pub mod work; }
pub mod finds { pub use super::base::{math, bvh, mesh, mats, skin, globe, trace, land}; pub mod kit; pub mod shapes; pub mod well; pub mod small; }
