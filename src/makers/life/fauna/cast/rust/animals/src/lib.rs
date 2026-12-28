#![allow(clippy::all, non_snake_case)]
pub mod anatomy;
#[path = "birds/bird.rs"] pub mod bird;
pub mod body;
pub mod cast;
#[path = "features/coat.rs"] pub mod coat;
pub mod deer;
pub mod fish;
#[path = "birds/flock.rs"] pub mod flock;
pub mod gait;
#[path = "features/head.rs"] pub mod head;
pub mod life;
#[path = "birds/loft.rs"] pub mod loft;
pub use almagest_math::vector;
pub mod more;
pub mod out;
pub mod sea;
#[path = "features/skin.rs"] pub mod skin;
