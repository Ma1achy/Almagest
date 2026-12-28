#![allow(dead_code)]
mod air;
pub mod alien;
pub mod camera;
pub mod core;
pub mod dive;
pub mod isle;
pub mod porter;
mod sky;
mod spectrum;
mod tiles;
mod wind;

#[repr(i32)]
#[derive(Clone, Copy, Debug)]
pub enum Fault {
    UnknownDesign = -1,
    MissingInput = -2,
    InvalidRecord = -4,
    MissingFormation = -5,
}
