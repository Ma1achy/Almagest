//! source: cloud/planet-geology
#![allow(clippy::needless_range_loop, clippy::too_many_arguments, clippy::type_complexity)]
#[path = "landforms/craters.rs"] mod craters;
mod crust;
mod door;
#[path = "landforms/forms.rs"] mod forms;
mod globe;
mod grid;
#[path = "landforms/ice.rs"] mod ice;
mod math;
use terrain_noise;
mod optics;
mod patch;
#[path = "landforms/plates.rs"] mod plates;
mod record;
mod rock;
mod solve;
mod view;
