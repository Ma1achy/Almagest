//! source: cloud/rivers-lakes (tools/objects/planet-rivers)
#![allow(non_snake_case, clippy::all)]
#[path = "water/course.rs"] mod course;
mod door;
#[path = "surface/draw.rs"] mod draw;
mod fft;
#[path = "water/flow.rs"] mod flow;
#[path = "../../rust/src/heaven.rs"]
mod heaven;
#[path = "waves/hydro.rs"] mod hydro;
mod kinds;
mod land;
#[path = "surface/lay.rs"] mod lay;
use almagest_math::vector;
mod packed;
#[path = "surface/paint.rs"] mod paint;
mod pat;
mod place;
mod planet;
use planet_water;
#[path = "water/foam.rs"]
mod foam;
#[path = "waves/ripple.rs"] mod ripple;
#[path = "surface/rows.rs"] mod rows;
#[path = "surface/scenes.rs"] mod scenes;
#[path = "surface/scenes2.rs"] mod scenes2;
#[path = "../../rust/src/sky.rs"]
mod sky;
mod soil;
mod stone;
#[path = "water/stretch.rs"] mod stretch;
#[path = "water/waters.rs"] mod waters;
