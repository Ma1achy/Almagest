//! source: cloud/crags, cloud/photo-real
#![allow(non_snake_case, clippy::all)]
use glacial::{contact, vector, noise, rock};
use almagest_math::bvh;
mod crag;
mod door;
#[path = "land/lake.rs"] mod lake;
mod mass;
mod net;
#[path = "land/places.rs"] mod places;
#[path = "land/plant.rs"] mod plant;
#[path = "land/relief.rs"] mod relief;
mod scene;
mod stone;
#[path = "land/valley.rs"] mod valley;
