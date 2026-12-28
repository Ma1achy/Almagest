//! source: cloud/faults-and-fire, cloud/planet-geology
#![allow(clippy::needless_range_loop, clippy::too_many_arguments, clippy::type_complexity)]
#[path = "../../../geology/core/src/craters.rs"] mod craters;
#[path = "../../../geology/core/src/forms.rs"] mod forms;
#[path = "../../../geology/core/src/globe.rs"] mod globe;
#[path = "../../../geology/core/src/grid.rs"] mod grid;
#[path = "../../../geology/core/src/ice.rs"] mod ice;
#[path = "../../../geology/core/src/m.rs"] mod m;
#[path = "../../../geology/core/src/noise.rs"] mod noise;
#[path = "../../../geology/core/src/optics.rs"] mod optics;
#[path = "../../../geology/core/src/patch.rs"] mod patch;
#[path = "../../../geology/core/src/place.rs"] mod place;
#[path = "../../../geology/core/src/plates.rs"] mod plates;
#[path = "../../../geology/core/src/record.rs"] mod record;
#[path = "../../../geology/core/src/rock.rs"] mod rock;
#[path = "../../../geology/core/src/solve.rs"] mod solve;
mod base; mod blocks; mod cause; mod door; mod draw; mod faults; mod fire; mod gas; mod laws; mod matter; mod scenes; mod scenes2; mod sheet; mod shots; mod work;
