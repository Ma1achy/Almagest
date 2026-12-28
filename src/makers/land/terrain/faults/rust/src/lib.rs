//! source: cloud/faults-and-fire, cloud/planet-geology
#![allow(clippy::needless_range_loop, clippy::too_many_arguments, clippy::type_complexity)]
#[path = "../../../geology/rust/src/landforms/craters.rs"] mod craters;
#[path = "../../../geology/rust/src/landforms/forms.rs"] mod forms;
#[path = "../../../geology/rust/src/globe/mod.rs"] mod globe;
#[path = "../../../geology/rust/src/grid.rs"] mod grid;
#[path = "../../../geology/rust/src/landforms/ice.rs"] mod ice;
#[path = "../../../geology/rust/src/math.rs"] mod math;
use terrain_noise;
#[path = "../../../geology/rust/src/optics.rs"] mod optics;
#[path = "../../../geology/rust/src/patch.rs"] mod patch;
#[path = "../../../geology/rust/src/place.rs"] mod place;
#[path = "../../../geology/rust/src/landforms/plates.rs"] mod plates;
#[path = "../../../geology/rust/src/record.rs"] mod record;
#[path = "../../../geology/rust/src/rock.rs"] mod rock;
#[path = "../../../geology/rust/src/solve.rs"] mod solve;
mod base; mod blocks; mod cause; mod door; #[path = "views/draw.rs"] mod draw; mod faults; mod fire; mod gas; mod laws; mod matter; #[path = "views/scenes.rs"] mod scenes; #[path = "views/scenes2.rs"] mod scenes2; mod sheet; #[path = "views/shots.rs"] mod shots; mod work;
