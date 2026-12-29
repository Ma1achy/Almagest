//! faults-and-fire (branch cloud/faults-and-fire), whole, over planet-geology's own source; `door` is what the engine's workers call. Left out: its command line, its files on disk, its reports and its pictures.
#![allow(clippy::needless_range_loop, clippy::too_many_arguments, clippy::type_complexity, dead_code, unused)]
#[path = "../../../geology/core/src/craters.rs"] pub mod craters;
#[path = "../../../geology/core/src/forms.rs"] pub mod forms;
#[path = "../../../geology/core/src/globe.rs"] pub mod globe;
#[path = "../../../geology/core/src/grid.rs"] pub mod grid;
#[path = "../../../geology/core/src/ice.rs"] pub mod ice;
#[path = "../../../geology/core/src/m.rs"] pub mod m;
#[path = "../../../geology/core/src/noise.rs"] pub mod noise;
#[path = "../../../geology/core/src/optics.rs"] pub mod optics;
#[path = "../../../geology/core/src/patch.rs"] pub mod patch;
#[path = "../../../geology/core/src/place.rs"] pub mod place;
#[path = "../../../geology/core/src/plates.rs"] pub mod plates;
#[path = "../../../geology/core/src/record.rs"] pub mod record;
#[path = "../../../geology/core/src/rock.rs"] pub mod rock;
#[path = "../../../geology/core/src/solve.rs"] pub mod solve;
pub mod base; pub mod blocks; pub mod cause; pub mod door; pub mod draw; pub mod faults; pub mod fire; pub mod gas; pub mod laws; pub mod matter; pub mod scenes; pub mod scenes2; pub mod sheet; pub mod shots; pub mod work;
