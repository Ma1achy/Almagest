//! source: cloud/space-builders 1179f9db2, space-stations 7a5b5cf50, spacecraft 502619821, instruments 439ac00bb, finds b7fe9eed5
#![allow(clippy::all, dead_code, unused_imports, unused_variables, unexpected_cfgs)]
#[path = "../../../../../core/physics/constants.gen.rs"]
mod constants;
mod band;
mod finish;
pub mod skin;
pub mod door;
pub mod files;
pub mod fume;
pub mod less;
mod request;
mod rest;
pub mod sea;
pub mod base {
    #[path = "balloons/bag.rs"] pub mod bag;
    pub mod budget;
    pub mod bvh;
    #[path = "settlements/country.rs"] pub mod country;
    #[path = "cycler/cycler.rs"] pub mod cycler;
    #[path = "building/dials.rs"] pub mod dials;
    #[path = "world/far.rs"] pub mod far;
    #[path = "globes/globe.rs"] pub mod globe;
    #[path = "building/great.rs"] pub mod great;
    #[cfg(test)]
    pub mod holds;
    #[path = "globes/hollow.rs"] pub mod hollow;
    #[path = "settlements/homes.rs"] pub mod homes;
    #[path = "building/kinds.rs"] pub mod kinds;
    #[path = "world/land.rs"] pub mod land;
    pub mod math;
    pub mod mats;
    pub mod mesh;
    #[path = "stations/pair.rs"] pub mod pair;
    #[path = "building/parts.rs"] pub mod parts;
    #[path = "world/places.rs"] pub mod places;
    #[path = "shelter/raft.rs"] pub mod raft;
    pub mod record;
    #[path = "world/scenes.rs"] pub mod scenes;
    pub use crate::skin;
    #[cfg(test)]
    mod tests;
    pub mod trace;
    #[path = "shelter/vault.rs"] pub mod vault;
    #[path = "stations/wheel.rs"] pub mod wheel;
}
pub mod craft {
    #[path = "../base/budget.rs"]
    pub mod budget;
    #[path = "../base/bvh.rs"]
    pub mod bvh;
    #[path = "flight/det.rs"] pub mod det;
    #[path = "engines/fire.rs"] pub mod fire;
    #[path = "../base/globes/globe.rs"]
    pub mod globe;
    #[path = "assembly/grow.rs"] pub mod grow;
    pub mod kit;
    #[path = "../base/world/land.rs"]
    pub mod land;
    pub use crate::base::math;
    pub mod mats;
    #[path = "../base/mesh.rs"]
    pub mod mesh;
    #[cfg(test)]
    pub mod mix;
    #[path = "launch/pad.rs"] pub mod pad;
    #[path = "assembly/parts.rs"] pub mod parts;
    #[path = "../base/record.rs"]
    pub mod record;
    #[path = "views/scenes.rs"] pub mod scenes;
    #[path = "ships/ship.rs"] pub mod ship;
    pub mod size;
    pub use crate::skin;
    #[path = "ships/small.rs"] pub mod small;
    #[cfg(test)]
    pub mod table;
    #[cfg(test)]
    mod tests;
    pub mod measured;
    pub mod staging;
    #[path = "../base/trace.rs"]
    pub mod trace;
    #[path = "views/traffic.rs"] pub mod traffic;
}
pub mod instruments {
    pub use super::base::{bvh, globe, land, math, mats, mesh, record, skin, trace};
    pub mod clock;
    #[path = "observatories/ground.rs"] pub mod ground;
    pub mod grow;
    pub mod kit;
    pub mod need;
    pub mod others;
    pub mod scenes;
    #[path = "flight/sky.rs"] pub mod sky;
    #[path = "flight/space.rs"] pub mod space;
    #[cfg(test)]
    mod tests;
}
/// source: cloud/little-system 9f693bd6c
pub use ::body;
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
    #[path = "figure/face.rs"] pub mod face;
    pub mod figure;
    #[path = "figure/gear.rs"] pub mod gear;
    pub mod paint;
    pub mod places;
    pub mod work;
}
pub mod finds {
    pub use super::base::{bvh, globe, land, math, mats, mesh, skin, trace};
    pub mod kit;
    pub mod shapes;
    pub mod small;
    #[path = "sites/well.rs"] pub mod well;
}
