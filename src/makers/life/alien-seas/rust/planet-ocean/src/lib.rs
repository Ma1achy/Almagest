#![allow(dead_code)]
#[path = "../../../../../../core/physics/constants.gen.rs"]
mod constants;
pub use sea::core;
use sea::{air, spectrum, tiles, wind};
pub mod alien;
pub mod camera;
pub mod dive;
pub mod isle;
pub mod porter;
mod sky;


#[repr(i32)]
#[derive(Clone, Copy, Debug)]
pub enum Fault {
    UnknownDesign = -1,
    MissingInput = -2,
    InvalidRecord = -4,
    MissingFormation = -5,
}
