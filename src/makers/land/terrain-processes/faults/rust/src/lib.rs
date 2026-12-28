//! source: cloud/faults-and-fire, cloud/planet-geology
#![allow(clippy::needless_range_loop, clippy::too_many_arguments, clippy::type_complexity)]
#[path = "../../../geology/rust/src/craters.rs"] mod craters;
#[path = "../../../geology/rust/src/forms.rs"] mod forms;
#[path = "../../../geology/rust/src/globe.rs"] mod globe;
#[path = "../../../geology/rust/src/grid.rs"] mod grid;
#[path = "../../../geology/rust/src/ice.rs"] mod ice;
#[path = "../../../geology/rust/src/math.rs"] mod m;
#[path = "../../../geology/rust/src/noise.rs"] mod noise;
#[path = "../../../geology/rust/src/optics.rs"] mod optics;
#[path = "../../../geology/rust/src/patch.rs"] mod patch;
#[path = "../../../geology/rust/src/place.rs"] mod place;
#[path = "../../../geology/rust/src/plates.rs"] mod plates;
#[path = "../../../geology/rust/src/record.rs"] mod record;
#[path = "../../../geology/rust/src/rock.rs"] mod rock;
#[path = "../../../geology/rust/src/solve.rs"] mod solve;
mod base; mod blocks; mod cause; mod door; mod draw; mod faults; mod fire; mod gas; mod laws; mod matter; mod scenes; mod scenes2; mod sheet; mod shots; mod work;
