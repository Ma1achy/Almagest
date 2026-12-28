//! source: cloud/space-builders 1179f9db2, space-stations 7a5b5cf50, spacecraft 502619821, instruments 439ac00bb, finds b7fe9eed5
#![allow(clippy::all, dead_code, unused_imports, unused_variables, unexpected_cfgs)]
pub mod door;
pub mod files;
pub mod fume;
pub mod less;
mod request;
pub mod sea;
pub mod base {
    pub mod bag;
    pub mod budget;
    pub mod bvh;
    pub mod country;
    pub mod cycler;
    pub mod dials;
    pub mod far;
    pub mod globe;
    pub mod great;
    #[cfg(test)]
    pub mod holds;
    pub mod hollow;
    pub mod homes;
    pub mod kinds;
    pub mod land;
    pub mod math;
    pub mod mats;
    pub mod mesh;
    pub mod pair;
    pub mod parts;
    pub mod places;
    pub mod raft;
    pub mod record;
    pub mod scenes;
    pub mod skin;
    #[cfg(test)]
    mod tests;
    pub mod trace;
    pub mod vault;
    pub mod wheel;
}
pub mod craft {
    #[path = "../base/budget.rs"]
    pub mod budget;
    #[path = "../base/bvh.rs"]
    pub mod bvh;
    pub mod det;
    pub mod fire;
    #[path = "../base/globe.rs"]
    pub mod globe;
    pub mod grow;
    pub mod kit;
    #[path = "../base/land.rs"]
    pub mod land;
    #[path = "../base/math.rs"]
    pub mod math;
    pub mod mats;
    #[path = "../base/mesh.rs"]
    pub mod mesh;
    #[cfg(test)]
    pub mod mix;
    pub mod pad;
    pub mod parts;
    #[path = "../base/record.rs"]
    pub mod record;
    pub mod scenes;
    pub mod ship;
    pub mod size;
    pub mod skin;
    pub mod small;
    #[cfg(test)]
    pub mod table;
    #[cfg(test)]
    mod tests;
    #[path = "../base/trace.rs"]
    pub mod trace;
    pub mod traffic;
}
pub mod instruments {
    pub use super::base::{bvh, globe, land, math, mats, mesh, record, skin, trace};
    pub mod clock;
    pub mod ground;
    pub mod grow;
    pub mod kit;
    pub mod need;
    pub mod others;
    pub mod scenes;
    pub mod sky;
    pub mod space;
    #[cfg(test)]
    mod tests;
}
/// source: cloud/little-system 9f693bd6c
#[path = "../../../../life/fauna/rust/src/body/mod.rs"]
pub mod body;
pub mod little {
    pub use super::base::{bvh, globe, math, mats, mesh, skin, trace};
    pub mod fume;
    pub mod land;
    pub mod orb;
    pub mod scenes;
    pub mod stuff;
}
/// source: cloud/green-engineers ccf862f2e
pub mod green {
    pub use super::base::{bvh, globe, math, mats, mesh, skin, trace};
    pub use super::little::stuff;
    pub mod face;
    pub mod figure;
    pub mod gear;
    pub mod paint;
    pub mod places;
    pub mod work;
}
pub mod finds {
    pub use super::base::{bvh, globe, land, math, mats, mesh, skin, trace};
    pub mod kit;
    pub mod shapes;
    pub mod small;
    pub mod well;
}
