// source: cloud/planet-clouds-4
// source: cloud/whole-weather c5066c406
#![allow(clippy::all)]
#[path = "clouds/anvil.rs"] mod anvil;
mod clouds;
#[path = "clouds/cyclone.rs"] mod cyclone;
mod door;
mod gcm;
mod ground;
mod grow;
mod kinds;
mod math;
mod noise;
mod shapes;
mod state;
mod tell;
mod weather;
// source: cloud/sky-light via cloud/whole-weather c5066c406
#[path = "light/air.rs"]
mod air;
#[path = "light/base.rs"]
mod base;
#[path = "light/field.rs"]
mod field;
#[path = "light/glow.rs"]
mod glow;
#[path = "light/grid.rs"]
mod grid;
#[path = "light/kept.rs"]
mod kept;
mod lamp;
#[path = "light/look.rs"]
mod look;
#[path = "light/phase.rs"]
mod phase;
#[path = "light/tables.rs"]
mod tables;
#[path = "light/truth.rs"]
mod truth;
